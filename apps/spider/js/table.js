'use strict';
/* Стол: раскладка и движение карт. Карта — один элемент на всё время: при новом показе меняется только место, остальное делает transition.
 * Показ — { cols, down, done, left }: сама партия или стол за миг до ухода собранного ряда. */
const root = $('spider'), layer = $('cards'), sprites = new Map(), slots = [];
for (let c = 0; c < Spider.COLS; c++) { const e = document.createElement('i'); e.className = 'slot'; layer.append(e); slots.push(e); }
let L = null, shown = null, landing = 0;

/** Размеры. p — стоя: счёт сверху, кнопки снизу; l (телефон лёжа) и d (большой экран) — всё по бокам, столбцам — полная высота. */
function measure() {
  const W = root.clientWidth, H = root.clientHeight, m = H > W ? 'p' : H < 520 ? 'l' : 'd'; if (!W || !H) return null;
  const wide = m === 'd' ? 1 : 0, gap = m === 'p' ? (W < 500 ? 2 : 8) : wide ? 12 : 7, left = m === 'p' ? (W < 500 ? 4 : 14) : wide ? 150 : 74, right = m === 'p' ? left : wide ? 170 : 82;
  const w = Math.floor(Math.min((W - left - right - gap * 9) / 10, m === 'p' ? 96 : wide ? Math.min(112, H * .13) : H * .17)), h = Math.round(w * 1.4), bar = Math.max(52, h) + 16;
  const x0 = left + (W - left - right - w * 10 - gap * 9) / 2, small = w < 54;
  root.className = m; root.style.setProperty('--w', w + 'px'); document.documentElement.style.setProperty('--bar', (m === 'p' ? bar : 4) + 'px');
  const side = m === 'p' ? { done: { x: 6, y: H - bar + (bar - h) / 2, dx: Math.min(w * .26, 14), dy: 0 }, stock: { x: W - 8 - w, y: H - bar + (bar - h) / 2, dx: -Math.min(w * .13, 8), dy: 0 } }
    : { done: { x: (left - w) / 2, y: H - 10 - h, dx: 0, dy: -(wide ? 14 : 7) }, stock: { x: W - (right + w) / 2, y: H - 10 - h, dx: 0, dy: -(wide ? 8 : 4) } };
  return { W, H, m, w, h, gap, x0, small, top: m === 'p' ? 66 : wide ? 22 : 8, bot: m === 'p' ? H - bar - 4 : H - 8, band: w * (small ? .44 : .34), ...side };
}
const colX = c => L.x0 + c * (L.w + L.gap);
/** Шаги столбца: сколько видно от закрытой и от открытой карты. Длинный столбец сжимается, пока не поместится. */
function pitch(n, down) {
  const room = L.bot - L.top - L.h, open = Math.max(0, n - 1 - down), few = Math.min(down, n - 1); let a = L.w * (L.small ? .3 : .22), b = L.w * (L.small ? .86 : .42);
  if (few * a + open * b > room) b = open ? Math.max(L.band * 1.05, (room - few * a) / open) : b;
  if (few * a + open * b > room) a = few ? Math.max(4, (room - open * b) / few) : a;
  if (few * a + open * b > room) b = (room - few * a) / Math.max(1, open);
  return { a, b };
}
/** Места карт столбца; k — во сколько сжать значение, чтобы оно поместилось в видимую полоску. */
function places(v, c) {
  const n = v.cols[c].length, { a, b } = pitch(n, v.down[c]), k = Math.min(1, b / L.band); let y = L.top;
  return v.cols[c].map((_, i) => { const p = { x: colX(c), y, k }; y += i < v.down[c] ? a : b; return p; });
}
const pile = (at, i) => ({ x: at.x + at.dx * i, y: at.y + at.dy * i });
const put = (e, p) => { e.style.transform = `translate(${p.x}px,${p.y}px)`; };

function sprite(id, from) {
  let e = sprites.get(id); if (e) return e;
  e = document.createElement('div'); e.className = 'card'; e.dataset.c = id; e.innerHTML = '<span></span>'; if (from) put(e, from); layer.append(e); sprites.set(id, e); void e.offsetWidth; return e;
}
/** Лицо или рубашка. Перевернулась — короткий поворот. */
function dress(e, id, up) {
  const r = Spider.rank(id), s = Spider.suit(G.S, id), key = up ? `${r}.${s}.${L.small}` : 'back'; if (e._f === key) return;
  const turn = e._f && (e._f === 'back') !== (key === 'back'); e._f = key; e.classList.toggle('shut', !up); e.firstChild.innerHTML = up ? Card.face(r, s, L.small) : Card.back();
  e.classList.remove('turn'); if (turn && !calm()) { void e.offsetWidth; e.classList.add('turn'); }
}
/** Показать стол. o.delay(столбец, место, карта) — задержка вылета, мс; o.still — без движения. */
function paint(v, o = {}) {
  if (!L || !G) return; shown = v; const live = new Set(), stock = pile(L.stock, Math.max(0, v.left)), still = o.still || calm(); let most = 0, order = 0;
  layer.classList.toggle('still', !!still);
  const set = (id, p, z, up, from, late) => {
    const e = sprite(id, from), wait = still ? 0 : late || 0; live.add(id); dress(e, id, up); e._z = z; e.style.setProperty('--k', p.k || 1); e.style.transitionDelay = wait + 'ms'; most = Math.max(most, wait);
    const at = `${p.x.toFixed(1)},${p.y.toFixed(1)}`, moves = e._at !== at; e._at = at; e.style.zIndex = moves && !still ? 1000 + order++ : z; put(e, p); return e;
  };
  for (let c = 0; c < v.cols.length; c++) {
    const pl = places(v, c); put(slots[c], { x: colX(c), y: L.top });
    v.cols[c].forEach((id, i) => {
      const up = i >= v.down[c], e = set(id, pl[i], i + 1, up, o.home || stock, o.delay && o.delay(c, i, id)); e._c = c; e._i = i;
      if (up) { e.setAttribute('role', 'button'); e.setAttribute('aria-label', `${Card.name(Spider.rank(id), Spider.suit(G.S, id))}, столбец ${c + 1}`); e.tabIndex = -1; } else { e.removeAttribute('role'); e.removeAttribute('aria-label'); e.removeAttribute('tabindex'); }
    });
  }
  // собранный ряд слетается в стопку: сверху остаётся король, остальные под ним убираются, когда долетят
  v.done.forEach((row, k) => { const p = pile(L.done, k); row.forEach((id, i) => { if (i && !sprites.has(id)) return; const e = set(id, p, 20 + k * 14 + (i ? 0 : 13), true, p, i ? (12 - i) * 28 : 340); e._c = -1; e.removeAttribute('role'); e.removeAttribute('tabindex'); e.removeAttribute('aria-label'); }); });
  for (const [id, e] of sprites) if (!live.has(id)) { sprites.delete(id); e.style.transitionDelay = '0ms'; put(e, stock); setTimeout(() => e.remove(), still ? 0 : 260); }
  clearTimeout(landing); landing = setTimeout(land, still ? 0 : most + 300); if (still) land();
}
/** Карты долетели: порядок слоёв обычный, лишнее убрано. */
function land() {
  clearTimeout(landing); if (!shown) return; const under = new Set(shown.done.flatMap(r => r.slice(1)));
  for (const [id, e] of sprites) { if (under.has(id)) { sprites.delete(id); e.remove(); } else if (!e.classList.contains('drag')) { e.style.zIndex = e._z; e.style.transitionDelay = ''; } }
}
function clearTable() { clearTimeout(landing); sprites.forEach(e => e.remove()); sprites.clear(); shown = null; }
