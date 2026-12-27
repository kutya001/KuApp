'use strict';
/* Стол: раскладка и движение карт. Карта — один элемент на всё время: при новом показе меняется только место, остальное делает transition.
 * Показ V: { F, me, names, bot, off } — F как в rules.js; чужие руки могут быть заполнены −1 (по сети их не знаем), рисуется только число карт. */
const root = $('durak'), layer = $('cards'), sprites = new Map();
let L = null, V = null, sel = null, held = null;

function measure() {
  const W = root.clientWidth, H = root.clientHeight, m = H > W ? 'p' : H < 520 ? 'l' : 'd'; if (!W || !H) return null;
  root.className = m + (H < 700 && m === 'p' ? ' tight' : '');
  const cw = Math.round(m === 'p' ? Math.min(W * .21, H * .118, 96) : m === 'l' ? Math.min(H * .2, 84) : Math.min(H * .15, 112)), ch = Math.round(cw * 1.4);
  const x0 = m === 'l' ? 66 : 10, x1 = m === 'p' ? W - 10 : W - (m === 'l' ? 158 : 210), hy = H - 8 - ch, rowUp = Math.round(ch * .46);
  const act = m === 'p' ? hy - rowUp - 62 : hy, top = m === 'p' ? (H < 700 ? 138 : 158) : m === 'l' ? 70 : 150;
  return { W, H, m, cw, ch, x0, x1: m === 'd' ? W - 210 : x1, hx: m === 'd' ? 210 : x0, hy, rowUp, act, top, bot: (m === 'p' ? act - 6 : hy - (m === 'l' ? 10 : rowUp + 8)), tw: Math.round(cw * (m === 'p' ? .86 : m === 'l' ? .8 : .95)) };
}
/** Места карт в руке: больше девяти — в два ряда. */
function handPlace(n) {
  const max = L.m === 'p' ? 9 : L.m === 'l' ? 14 : 13, rows = n > max ? 2 : 1, out = [], w = L.x1 - L.hx;
  for (let i = 0; i < n; i++) {
    const back = rows === 2 && i < Math.floor(n / 2), k = rows === 1 ? n : back ? Math.floor(n / 2) : Math.ceil(n / 2), j = rows === 1 || back ? i : i - Math.floor(n / 2), step = k > 1 ? Math.min(L.cw * .74, (w - L.cw) / (k - 1)) : 0, mid = L.hx + w / 2;
    const t = k > 1 ? j - (k - 1) / 2 : 0; out.push({ x: mid + t * step, y: L.hy + L.ch / 2 - (back ? L.rowUp : 0) + (rows === 1 ? Math.abs(t) ** 1.7 * .5 : 0), r: rows === 1 ? t * .9 : 0, z: 100 + i + (back ? 0 : 40), step });
  }
  return out;
}
/** Места пар на столе. */
function pairPlace(n) {
  const x0 = L.m === 'p' ? L.tw * 1.22 : L.m === 'l' ? 190 : 250, x1 = L.W - (L.m === 'p' ? 8 : L.m === 'l' ? 72 : 120), th = L.tw * 1.4, h = L.bot - L.top, per = L.m === 'p' || h > th * 2.7 ? 3 : 6, rows = Math.ceil(n / per), out = [];
  const pw = Math.min(L.tw * 1.62, (x1 - x0) / Math.min(per, Math.max(n, L.m === 'p' ? 3 : 1))), ph = Math.min(th * 1.3, h / Math.max(1, rows));
  for (let i = 0; i < n; i++) { const r = i / per | 0, k = Math.min(per, n - r * per), c = i % per; out.push({ x: (x0 + x1) / 2 + (c - (k - 1) / 2) * pw, y: (L.top + L.bot) / 2 + (r - (rows - 1) / 2) * ph, dx: Math.min(L.tw * .3, pw * .2), dy: Math.min(th * .16, Math.max(0, (ph - th) * .8)) }); }
  return out;
}
const deckAt = () => L.m === 'p' ? { x: L.tw * .28, y: (L.top + L.bot) / 2 } : { x: L.m === 'l' ? 120 : 130, y: (L.top + L.bot) / 2 }, binAt = () => ({ x: L.W + L.tw, y: (L.top + L.bot) / 2 - 20, r: 40 });
/** Где сидит игрок: я — внизу, остальные по кругу слева направо. */
function seatAt(s) {
  if (!V || s === V.me) return { x: (L.hx + L.x1) / 2, y: L.H + L.ch };
  const e = $('seats').querySelector(`[data-s="${s}"]`); if (!e) return { x: L.W / 2, y: 0 }; const r = e.getBoundingClientRect(), o = root.getBoundingClientRect(); return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2 };
}
const put = (e, p, w) => { e.style.setProperty('--w', w + 'px'); e.style.zIndex = p.z || 1; e.style.transform = `translate(${p.x - w / 2}px,${p.y - w * .7}px) rotate(${p.r || 0}deg) scale(${p.k || 1})`; e.style.opacity = p.o === undefined ? 1 : p.o; };
function sprite(key, c, from, w) {
  let e = sprites.get(key); if (e) return e;
  e = document.createElement('div'); e.className = 'card'; e.innerHTML = c < 0 ? Card.back() : Card.face(c); if (c >= 0) e.dataset.c = c; put(e, { ...from, z: 90 }, w); layer.append(e); sprites.set(key, e); void e.offsetWidth; return e;
}
const seatsKey = v => v.names.join('|') + v.me + v.F.n;
let seatsWas = '';
function drawSeats() {
  const F = V.F, box = $('seats'), order = []; for (let k = 1; k < F.n; k++) order.push((V.me + k) % F.n);
  if (seatsWas !== seatsKey(V)) {
    seatsWas = seatsKey(V); box.innerHTML = '';
    for (const s of order) { const d = document.createElement('div'); d.className = 'seat'; d.dataset.s = s; d.innerHTML = '<span class="av"><i></i></span><span class="who"><b></b><small></small></span><span class="fan" aria-hidden="true"></span><em></em>'; d.querySelector('b').textContent = V.names[s]; box.append(d); }
    box.dataset.n = order.length;
  }
  for (const d of box.children) {
    const s = +d.dataset.s, n = F.hands[s].length, out = F.out.includes(s), robot = V.bot[s] || V.off[s], role = F.ph === 'over' ? (F.fool === s ? 'дурак' : out ? 'вышел' : '') : out ? 'вышел' : s === F.def ? F.take ? 'берёт' : 'отбивается' : s === F.att ? 'ходит' : F.pass[s] ? 'пас' : '';
    d.className = 'seat' + (F.ph === 'play' && F.turn === s ? ' now' : '') + (out ? ' out' : '') + (robot ? ' robot' : '') + (s === F.def && F.ph === 'play' ? ' def' : ''); d.querySelector('i').innerHTML = robot ? '<svg viewBox="0 0 24 24"><path d="M12 3v3M6 7h12v11H6zM9.5 12v1.500M14.5 12v1.500M3.5 11v4M20.5 11v4M9 21h6"/></svg>' : ''; if (!robot) d.querySelector('i').textContent = V.names[s].trim().slice(0, 1).toUpperCase();
    d.querySelector('small').textContent = role || (V.off[s] ? 'за него компьютер' : ''); const fan = d.querySelector('.fan'); fan.innerHTML = `<i></i>`.repeat(Math.min(6, n)); d.querySelector('.fan').dataset.n = n; d.setAttribute('aria-label', `${V.names[s]}: карт ${n}${role ? ', ' + role : ''}`);
    d.style.setProperty('--n', n); d.querySelector('.fan').title = ''; d.dataset.cards = n;
  }
}
/** Реплика над игроком: «Беру», «Бито». */
function speak(s, text) {
  const e = s === V.me ? null : $('seats').querySelector(`[data-s="${s}"] em`); if (!e) return; e.textContent = text; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 1500);
}
/** Показать стол. was — прошлый показ: по нему видно, откуда прилетели и куда улетели карты. */
function paint(v) {
  const was = V && V.F, F = v.F; V = v; if (!L) L = measure(); if (!L) return; drawSeats();
  const live = new Set(), dk = deckAt(), mine = Durak.sorted(F, F.hands[v.me].filter(c => c >= 0)), hp = handPlace(mine.length), pp = pairPlace(F.tbl.length), tw = L.tw, took = was && F.disc === was.disc && was.tbl.length && !F.tbl.length;
  const from = c => was && was.tbl.flat().includes(c) ? null : dk;
  if (F.stock.length) {
    const t = sprite('trump', F.trump, dk, tw); live.add('trump'); t.className = 'card trump'; put(t, { x: dk.x + tw * (L.m === 'p' ? .26 : .34), y: dk.y, r: 90, z: 1 }, tw);
    if (F.stock.length > 1) for (let i = 0; i < Math.min(3, Math.ceil((F.stock.length - 1) / 8)); i++) { const e = sprite('deck' + i, -1, dk, tw); live.add('deck' + i); e.className = 'card'; put(e, { x: dk.x - i * 1.5, y: dk.y - i * 2, z: 2 + i }, tw); }
  }
  $('stock').hidden = $('suit').hidden = false; $('stock').textContent = F.stock.length || ''; $('stock').style.transform = `translate(${dk.x}px,${dk.y + tw * .7 + 4}px) translate(-50%,0)`; if (L.m === 'p') $('stock').style.transform = `translate(6px,${dk.y + tw * .7 + 5}px)`;
  $('suit').innerHTML = Card.sign(Durak.suit(F.trump)); $('suit').setAttribute('aria-label', 'Козырь: ' + Card.suitName(F.trump)); $('suit').hidden = !!F.stock.length; $('suit').style.transform = L.m === 'p' ? `translate(8px,${dk.y - 20}px)` : `translate(${dk.x - 20}px,${dk.y - 20}px)`;
  F.tbl.forEach((p, i) => p.forEach((c, j) => {
    if (c === null) return; const owner = lastBy(v, c), e = sprite('c' + c, c, owner === v.me ? { x: (L.hx + L.x1) / 2, y: L.hy } : owner === null ? dk : seatAt(owner), tw), q = pp[i]; live.add('c' + c);
    e.className = 'card tb' + (j ? '' : p[1] === null ? ' open' : ''); e.dataset.i = i; e.removeAttribute('role'); e.removeAttribute('tabindex'); e.removeAttribute('aria-label'); put(e, { x: q.x + (j ? q.dx : -q.dx) / 2, y: q.y + (j ? q.dy : -q.dy) / 2, r: j ? 9 : -4, z: 10 + i * 2 + j }, tw);
  }));
  mine.forEach((c, i) => {
    const e = sprite('c' + c, c, from(c) || dk, tw); live.add('c' + c); e.className = 'card hand'; delete e.dataset.i; e.setAttribute('role', 'button'); e.tabIndex = -1; e.setAttribute('aria-label', Card.name(c)); e._p = hp[i]; e._n = i; put(e, hp[i], L.cw); if (was && !was.hands[v.me].includes(c) && !calm()) { e.style.transitionDelay = Math.min(i, 8) * 35 + 'ms'; setTimeout(() => { e.style.transitionDelay = ''; }, 600); }
  });
  if (F.ph === 'over' && F.fool >= 0 && F.fool !== v.me) F.hands[F.fool].filter(c => c >= 0).slice(0, 12).forEach((c, i, a) => { const e = sprite('c' + c, c, seatAt(F.fool), tw * .8), st = Math.min(tw * .5, (L.W - 40 - tw) / a.length); live.add('c' + c); e.className = 'card tb'; put(e, { x: L.W / 2 + (i - (a.length - 1) / 2) * st, y: (L.top + L.bot) / 2, z: 10 + i }, tw * .8); });      // чем остался дурак
  for (const [k, e] of sprites) if (!live.has(k)) { sprites.delete(k); const c = +e.dataset.c, on = k[0] === 'c'; put(e, on && took ? { ...seatAt(was.def), z: 60, o: 0, k: .6 } : on ? { ...binAt(), z: 60 } : { ...dk, z: 1, o: 0 }, tw); setTimeout(() => e.remove(), calm() ? 0 : 420); }
  mark();
}
/** Кто положил карту: по прошлому показу и последнему ходу. */
const lastBy = (v, c) => v.mv && v.mv.c === c ? v.by : null;
/** Подсветка: какими картами можно ходить, что выбрано. */
function mark() {
  if (!V) return; const F = V.F, my = V.ready, can = my ? new Set(Durak.legal(F, V.me).filter(m => m.c !== undefined).map(m => m.c)) : null;
  for (const e of layer.children) if (e.classList.contains('hand') && sprites.get('c' + e.dataset.c) === e) {
    const c = +e.dataset.c, p = e._p, up = c === sel || c === held; e.classList.toggle('no', !!my && !can.has(c)); e.classList.toggle('yes', !!my && can.has(c)); e.classList.toggle('up', up); e.tabIndex = my && can.has(c) ? 0 : -1; e.setAttribute('aria-disabled', !(my && can.has(c)));
    put(e, up ? { ...p, y: p.y - L.ch * .2, r: 0, k: c === held ? 1.12 : 1.05, z: 250 } : p, L.cw);
  } else if (e.classList.contains('tb')) e.classList.toggle('aim', sel !== null && Durak.canBeat(F, V.me, sel, +e.dataset.i) && +e.dataset.c === (F.tbl[e.dataset.i] || [])[0]);
}
function clearTable() { sprites.forEach(e => e.remove()); sprites.clear(); layer.innerHTML = ''; $('seats').innerHTML = ''; seatsWas = ''; V = null; sel = held = null; $('stock').hidden = $('suit').hidden = true; }
