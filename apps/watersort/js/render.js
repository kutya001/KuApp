'use strict';
/* ═══ Отрисовка ═══ */
/* Жидкость в каждой пробирке рисуется на своём маленьком холсте: в наклонённой пробирке поверхность остаётся
 * горизонтальной, слои перетекают плавно, у границ — объёмные «мениски». Холст перерисовывается, только когда
 * что-то меняется. Картина (VIS) отстаёт от модели на время анимации и на правила не влияет. */
const mixHex = (c, to, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.substr(i, 2), 16) * (1 - k) + parseInt(to.substr(i, 2), 16) * k).toString(16).padStart(2, '0')).join('');
const TOPC = COLORS.map(c => mixHex(c, '#ffffff', 0.42));
const LDPR = Math.min(2, window.devicePixelRatio || 1);
const HEAD = 0.09;                    // доля высоты пробирки над полным столбом жидкости
let VIS = [];                         // по пробиркам: { lay: [{ c, v, rev }], tilt, sl: качание, rip: рябь }
let TW = 44, TH = 150;                // размер пробирки, считает layoutTubes()
const visOf = (tube, hidN) => ({ lay: tube.map((c, k) => ({ c, v: 1, rev: k < hidN ? 0 : 1 })), tilt: 0, sl: null, rip: 0 });
const liqGeom = (tw, th, cap) => { const ph = th - 3, head = ph * HEAD; return { w: tw - 9, head, h: ph - head - 3, u: (ph - head - 3) / cap, H: ph - 3 }; };

// Часть многоугольника ниже прямой s·x + c·y = L (в осях пробирки; «низ» — направление тяжести)
function below(poly, s, c, L) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], a = s * p[0] + c * p[1] - L, b = s * q[0] + c * q[1] - L;
    if (a >= 0) out.push(p);
    if (a * b < 0) { const k = a / (a - b); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
  }
  return out;
}
function area(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2; }
const box = g => [[0, 0], [g.w, 0], [g.w, g.H], [0, g.H]];
// Уровень поверхности для объёма v (в порциях) при наклоне ang
function levelFor(g, v, s, c) {
  if (Math.abs(s) < 1e-4) return g.H - v * g.u;
  const B = box(g), need = v * g.u * g.w, ds = B.map(p => s * p[0] + c * p[1]);
  let lo = Math.min(...ds), hi = Math.max(...ds);
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (area(below(B, s, c, m)) > need) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// Наклон, при котором объём v подходит ровно к горлышку: дальше жидкость начинает литься
function spillAngle(g, v) {
  let lo = 0.05, hi = 1.5;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2, s = Math.sin(m), c = Math.cos(m); if (area(below(box(g), s, c, s * g.w)) > v * g.u * g.w) lo = m; else hi = m; }
  return lo;
}
function pathPoly(x, p) { p.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.closePath(); }
// Эллипс по линии уровня внутри пробирки: край слоя, видимый чуть сверху
function chord(x, g, s, c, L, e, front) {
  const P = [], B = box(g);
  for (let i = 0; i < 4; i++) {
    const p = B[i], q = B[(i + 1) % 4], a = s * p[0] + c * p[1] - L, b = s * q[0] + c * q[1] - L;
    if ((a >= 0) !== (b >= 0)) { const k = a / (a - b); P.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
  }
  if (P.length < 2) return false;
  const [p, q] = P, len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  x.ellipse((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, len / 2, Math.min(e, len * 0.12), Math.atan2(q[1] - p[1], q[0] - p[0]), 0, front ? Math.PI : 7, front && q[0] < p[0]);
  return true;
}
// Скрытый слой «?»: полосы и знак внутри своего многоугольника
const HIDCS = { neon: '#282c50', original: '#59656f' };
let HIDC = HIDCS[KuTheme.art()];
function drawHidden(x, g, poly, y, al) {
  x.save(); x.globalAlpha = al; x.beginPath(); pathPoly(x, poly); x.clip();
  x.fillStyle = HIDC; x.fillRect(0, 0, g.w, g.H);
  x.strokeStyle = 'rgba(136,150,230,.15)'; x.lineWidth = 5; x.beginPath();
  for (let i = -g.H; i < g.w; i += 14) { x.moveTo(i, g.H); x.lineTo(i + g.H, 0); }
  x.stroke();
  x.fillStyle = 'rgba(222,228,255,.75)'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = Math.round(Math.min(g.w * 0.5, g.u * 0.6)) + 'px ' + dispFont();
  x.fillText('?', g.w / 2, y + 1);
  x.restore();
}
let dispF = '';
const dispFont = () => dispF || (dispF = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif');
function paintLiq(cv, vis, tw, th, cap) {
  const g = liqGeom(tw, th, cap), W = Math.round(g.w * LDPR), H = Math.round(g.H * LDPR);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = g.w + 'px'; cv.style.height = g.H + 'px'; }
  const x = cv.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H); x.setTransform(LDPR, 0, 0, LDPR, 0, 0);
  if (!vis.lay.length) return;
  const ang = vis.tilt + (vis.sl ? vis.sl.a : 0), s = Math.sin(ang), c = Math.cos(ang), flat = Math.abs(ang) < 0.004;
  const e = g.w * 0.085, R = g.w / 2 - 0.5;
  x.save(); x.beginPath();
  if (x.roundRect) x.roundRect(0, -2, g.w, g.H + 2, [0, 0, R, R]); else x.rect(0, 0, g.w, g.H);
  x.clip();
  let v = 0, prev = Math.max(...box(g).map(p => s * p[0] + c * p[1])) + 1, last = null, lastL = 0;
  const mids = [];
  for (const l of vis.lay) {
    if (l.v <= 0.002) continue;
    v += l.v;
    const L = levelFor(g, v, s, c);
    x.fillStyle = l.rev === 0 ? HIDC : COLORS[l.c] || '#888888';
    const poly = below(below(box(g), s, c, L), -s, -c, -prev - 0.6), mid = ((L + prev) / 2 - s * g.w / 2) / (c || 1);
    if (poly.length > 2) { x.beginPath(); pathPoly(x, poly); x.fill(); }
    if (l.rev < 1 && poly.length > 2) drawHidden(x, g, poly, mid, 1 - l.rev);
    if (last) {                                                // край слоя прогибается вниз
      x.beginPath();
      if (l.rev > 0 && l.rev < 1) x.fillStyle = mixHex(HIDC, COLORS[l.c], l.rev);
      if (chord(x, g, s, c, prev, e)) { x.fill(); if (l.rev === 0) { x.strokeStyle = 'rgba(150,164,240,.28)'; x.lineWidth = 1; x.beginPath(); chord(x, g, s, c, prev, e, true); x.stroke(); } }
    }
    mids.push([l, mid]);
    prev = L; last = l; lastL = L;
  }
  if (!last) { x.restore(); return; }
  // объём: блик слева, тень справа, дно темнее — одним проходом по нарисованной жидкости
  x.beginPath(); if (chord(x, g, s, c, lastL, e)) { x.fillStyle = COLORS[last.c]; x.fill(); }
  x.globalCompositeOperation = 'source-atop';
  let gr = x.createLinearGradient(0, 0, g.w, 0);
  gr.addColorStop(0, 'rgba(0,0,20,.16)'); gr.addColorStop(0.1, 'rgba(255,255,255,.06)'); gr.addColorStop(0.24, 'rgba(255,255,255,.34)');
  gr.addColorStop(0.42, 'rgba(255,255,255,.04)'); gr.addColorStop(0.68, 'rgba(0,0,20,0)'); gr.addColorStop(1, 'rgba(0,0,20,.34)');
  x.fillStyle = gr; x.fillRect(0, 0, g.w, g.H);
  gr = x.createLinearGradient(0, g.H - g.w * 0.8, 0, g.H);
  gr.addColorStop(0, 'rgba(0,0,20,0)'); gr.addColorStop(1, 'rgba(0,0,20,.24)');
  x.fillStyle = gr; x.fillRect(0, g.H - g.w * 0.8, g.w, g.w * 0.8);
  x.globalCompositeOperation = 'source-over';
  for (const [l, mid] of mids) {
    if (settings.symbols && l.rev > 0.5 && l.v > 0.6) {
      x.save(); x.globalAlpha = l.v; x.fillStyle = DARK[l.c] ? 'rgba(255,255,255,.8)' : 'rgba(5,8,24,.58)';
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = Math.round(Math.min(g.w * 0.42, g.u * 0.62)) + 'px system-ui,sans-serif';
      x.fillText(SYMBOLS[l.c] || '', g.w / 2, mid + 1); x.restore();
    }
  }
  // поверхность верхнего слоя — светлый овал, при струе по нему бежит рябь
  if (last.rev >= 1 || !flat) {
    x.beginPath(); if (chord(x, g, s, c, lastL, e)) { x.fillStyle = TOPC[last.c]; x.fill(); x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 1; x.stroke(); }
    if (vis.rip > 0 && flat) for (let i = 0; i < 2; i++) {
      const k = (vis.rip * 2.4 + i * 0.5) % 1;
      x.strokeStyle = 'rgba(255,255,255,' + (0.75 * (1 - k)).toFixed(2) + ')'; x.beginPath(); x.ellipse(g.w / 2, lastL, g.w * 0.46 * k + 1, e * 0.9 * k + 0.5, 0, 0, 7); x.stroke();
    }
  }
  x.restore();
}
function tubeLabel(i) {
  const t = G.P.tubes[i], h = G.P.hid[i] | 0;
  if (!t.length) return `Пробирка ${i + 1}: пустая`;
  return `Пробирка ${i + 1}, снизу вверх: ` + t.map((c, k) => k < h && !WSE.isComplete(t, G.P.cap) ? 'скрыто' : COLOR_NAMES[c]).join(', ') + (WSE.isComplete(t, G.P.cap) ? ' — собрана' : '');
}
// Пробирка: постоянная часть. Состояние (пробка, выбор, подсказка) накладывает dressTube — элементы не пересоздаются,
// поэтому подъём, спуск и свечение идут плавно
function tubeEl(i) {
  const outer = document.createElement('div');
  outer.className = 'tube-outer';
  if (i !== undefined) { outer.dataset.i = i; outer.setAttribute('role', 'button'); }
  const div = document.createElement('div');
  div.className = 'tube';
  const liq = document.createElement('canvas'); liq.className = 'liq'; div.appendChild(liq);
  const shine = document.createElement('i'); shine.className = 'shine'; div.appendChild(shine);
  outer.appendChild(div);
  const lbl = document.createElement('div');
  lbl.className = 'tube-num'; outer.appendChild(lbl);
  return outer;
}
function dressTube(outer, tube, cap, i, o) {
  const done = WSE.isComplete(tube, cap), tb = outer.firstChild, bad = outer.classList.contains('bad');
  outer.className = 'tube-outer' + (done ? ' done' : '') + (o.sel ? ' sel' : '') + (o.cur ? ' cur' : '') + (o.extra ? ' extra' : '') +
    (o.cls ? ' ' + o.cls : '') + (bad ? ' bad' : '') + (o.fresh ? ' fresh' : '');
  if (done) outer.style.setProperty('--dc', COLORS[tube[0]]);
  let cork = tb.querySelector('.cork');
  if (done && !cork) { cork = document.createElement('i'); cork.className = 'cork'; tb.appendChild(cork); }
  else if (!done && cork) cork.remove();
  if (i !== undefined) outer.setAttribute('aria-label', tubeLabel(i));
  outer.lastChild.textContent = done ? '✓' : (i === undefined || !settings.numbers ? '' : i + 1);
}
const liqOf = el => el.firstChild.firstChild;
const paintTube = i => { const el = $('tubes').children[i]; if (el && VIS[i]) paintLiq(liqOf(el), VIS[i], TW, TH, G.P.cap); };
const busyTube = i => flights.some(f => f.from === i || f.to === i);
let shownStart = null;                // какую головоломку показывают текущие элементы
// hold — пробирки, которые сейчас начнут переливание: их обновит само переливание
function render(hold) {
  const w = $('tubes');
  if (!G.P) { w.textContent = ''; VIS = []; shownStart = null; return; }
  const n0 = G.start.tubes.length, T = G.P.tubes, anew = shownStart !== G.start || w.children.length > T.length;
  if (anew) { w.textContent = ''; VIS = []; shownStart = G.start; }
  T.forEach((t, i) => {
    if (busyTube(i) || (hold && hold.includes(i))) return;                             // долетит — обновится сама
    let el = w.children[i];
    const born = !el;
    if (born) {
      el = tubeEl(i); w.appendChild(el);
      if (animMode() !== 'off') { el.firstChild.style.animationDelay = (anew ? Math.min(i * 28, 340) : 0) + 'ms'; el.firstChild.classList.add('enter'); }
      el.firstChild.addEventListener('animationend', e => { if (e.animationName === 'wsIn') { e.target.classList.remove('enter'); e.target.style.animationDelay = ''; } });
    }
    dressTube(el, t, G.P.cap, i, {
      sel: i === G.sel, fresh: i === G.fresh, cur: i === G.cursor, extra: i >= n0,
      cls: G.hint ? (i === G.hint.f ? 'hint-from' : i === G.hint.t ? 'hint-to' : '') : ''
    });
    const old = VIS[i], vis = visOf(t, WSE.isComplete(t, G.P.cap) ? 0 : G.P.hid[i] | 0);     // собранная — видна вся
    if (old) {
      vis.sl = old.sl;
      // открывшийся слой «?» проявляется, а не вспыхивает
      vis.lay.forEach((l, k) => { const q = old.lay[k]; if (q && q.c === l.c && q.rev < 1 && l.rev === 1 && animMode() !== 'off') l.rev = Math.max(0.01, q.rev); });
    }
    VIS[i] = vis;
    paintTube(i);
  });
  G.fresh = -1;
  kick();
}
function setSel(i) {
  const els = $('tubes').children;
  if (G.sel !== null && els[G.sel]) els[G.sel].classList.remove('sel');
  G.sel = i;
  if (i !== null && els[i]) { els[i].classList.add('sel'); sway(i, 0.07); }
}
function shake(i) {
  const el = $('tubes').children[i];
  if (!el) return;
  el.classList.remove('bad'); void el.offsetWidth; el.classList.add('bad'); sway(i, 0.16);
  setTimeout(() => el.classList.remove('bad'), 380);
}
function starsHTML(n) { return '★'.repeat(n) + '<span class="off">' + '★'.repeat(3 - n) + '</span>'; }
function updateHUD() {
  const lv = G.lv, moves = G.hist.length;
  $('g-title').textContent = modeTitle();
  $('g-title').classList.toggle('long', G.mode !== 'level');
  $('moves').textContent = moves;
  $('time').textContent = fmtTime(G.sec);
  if (lv) {
    $('par').textContent = WSE.targets(lv).t3;
    $('g-sub').innerHTML = starsHTML(WSE.starsFor(lv, moves, G.extra));
    const doneT = G.P.tubes.filter(t => WSE.isComplete(t, G.P.cap)).length;
    $('prog-fill').style.width = (doneT / lv.colors * 100) + '%';
  } else { $('par').textContent = '—'; $('g-sub').innerHTML = starsHTML(0); $('prog-fill').style.width = '0%'; }
  $('hint-n').textContent = G.hintsLeft;
  const live = lv && !G.over && !G.busy;
  $('btn-undo').disabled = !live || !G.hist.length;
  $('btn-hint').disabled = !live || G.hintsLeft <= 0;
  $('btn-tube').disabled = !live || G.extra;
  $('btn-restart').disabled = !lv || G.busy;
}

// Размер пробирок под экран: 1 или 2 ряда. Пробирка может вытягиваться в высоту (отношение сторон
// от RMIN до RMAX), чтобы занять свободное место; 2 ряда — только если пробирки заметно крупнее.
function layoutTubes() {
  const area = $('tubes-area'), wrap = $('tubes');
  if (!G.P) return;
  if (area.clientHeight < 60) { requestAnimationFrame(() => { if (screen === 'game' && area.clientHeight >= 60) { layoutTubes(); render(); } }); return; }
  finishAnim();
  const n = G.P.tubes.length, cap = G.P.cap;
  const W = area.clientWidth - 4, H = area.clientHeight - 4;
  const RMIN = cap === 5 ? 4 : 3.4, RMAX = cap === 5 ? 5.4 : 4.6, EXTRA = 22 + 6 + 14 + 6, GY = 8;
  const opt = rows => {
    const per = Math.ceil(n / rows), cw = W / per;
    const rowH = (H - GY * (rows - 1)) / rows - EXTRA;
    const tw = Math.max(14, Math.min(cw * 0.76, rowH / RMIN, 66));
    const th = Math.max(tw * RMIN, Math.min(tw * RMAX, rowH));
    return { rows, per, cw, tw, th, area: tw * th };
  };
  const one = opt(1), two = opt(2);
  const best = n > 3 && (two.area > one.area * 1.3 || one.tw < 30) ? two : one;
  TW = Math.floor(best.tw); TH = Math.floor(best.th);
  const tw = TW, th = TH;
  const cw = Math.floor(Math.min(best.cw, tw * 1.9));
  G.per = best.per;
  wrap.style.setProperty('--tw', tw + 'px');
  wrap.style.setProperty('--th', th + 'px');
  wrap.style.setProperty('--cw', cw + 'px');
  wrap.style.setProperty('--cap', cap);
  wrap.style.setProperty('--gy', GY + 'px');
  wrap.style.width = (cw * best.per) + 'px';
}
// Смена графики: другая палитра жидкостей, все пробирки перерисовываются (партия и переливания не прерываются)
window.addEventListener('ku-art', () => {
  const a = KuTheme.art();
  PALETTES[a].forEach((c, i) => { COLORS[i] = c; TOPC[i] = mixHex(c, '#ffffff', 0.42); DARK[i] = DARKS[a].includes(i); });
  HIDC = HIDCS[a];
  finishAnim(); render(); buildHero();
});
let resizeT = 0;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (screen === 'game') { layoutTubes(); render(); } }, 80); });

/* ── Анимация переливания: пробирка подлетает к цели и наклоняется ровно настолько, чтобы жидкость дошла до
 * горлышка; течёт струя, слой в цели растёт, пробирка возвращается и жидкость в ней качается.
 * Модель уже обновлена, это только показ. Можно, не дожидаясь конца, играть остальными пробирками: каждое
 * переливание живёт отдельно (flights), а касание занятой пробирки мгновенно завершает её переливание.
 * Всё считается от времени, а не от числа кадров. */
const flights = [];
let raf = 0, tPrev = 0;
const clamp01 = k => k < 0 ? 0 : k > 1 ? 1 : k;
const eio = k => k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) * (2 - 2 * k) / 2;
const eout = k => 1 - (1 - k) * (1 - k) * (1 - k);
function kick() { if (!raf) { tPrev = 0; raf = requestAnimationFrame(tick); } }
function sway(i, a) { if (animMode() === 'off' || !VIS[i] || !VIS[i].lay.length) return; VIS[i].sl = { t: 0, amp: a, a: 0 }; kick(); }
function tick(now) {
  raf = 0;
  const dt = tPrev ? Math.min(50, now - tPrev) : 16;
  tPrev = now;
  for (const f of flights.slice()) if (flights.includes(f)) f.step(now);
  let live = flights.length > 0;
  VIS.forEach((v, i) => {
    let ch = !!v.dirty; v.dirty = false;
    if (v.sl) {
      v.sl.t += dt / 1000;
      const q = v.sl.t;
      if (q > 0.95) v.sl = null; else v.sl.a = v.sl.amp * Math.exp(-q * 4.2) * Math.sin(q * 15);
      ch = true; live = live || !!v.sl;
    }
    for (const l of v.lay) if (l.rev > 0 && l.rev < 1) { l.rev = Math.min(1, l.rev + dt / 280); ch = true; if (l.rev < 1) live = true; }
    if (ch) paintTube(i);
  });
  if (live && !raf) raf = requestAnimationFrame(tick);
}
// Снять «n порций» сверху у списка слоёв / налить: слои меняются по очереди
function setFlow(list, n, fromTop) {
  for (let j = 0; j < list.length; j++) { const l = list[fromTop ? list.length - 1 - j : j], k = clamp01(n - j); l.v = fromTop ? 1 - k : k; }
}
function endFlight(f) {
  const i = flights.indexOf(f);
  if (i < 0) return;
  flights.splice(i, 1);
  f.finish();
  f.done();
}
// Завершить все переливания (или только те, где участвует пробирка i; onlyFrom — где она источник)
function finishAnim(i, onlyFrom) {
  for (const f of flights.slice()) if (i === undefined || f.from === i || (!onlyFrom && f.to === i)) endFlight(f);
}
function animatePour(from, to, color, k, before, done) {
  const els = $('tubes').children, S = els[from], T = els[to], mode = animMode();
  if (!S || !T || !VIS[from] || !VIS[to] || mode === 'off') { done(); return; }
  const sp = mode === 'fast' ? 0.55 : 1, cap = G.P.cap, g = liqGeom(TW, TH, cap);
  const st = S.firstChild, tt = T.firstChild, so = S.getBoundingClientRect(), to_ = T.getBoundingClientRect();
  // места пробирок в покое (без подъёма и тряски)
  const w = TW, h = TH, cx = so.left + st.offsetLeft + w / 2, cy = so.top + st.offsetTop + h / 2;
  const tcx = to_.left + tt.offsetLeft + w / 2, top = to_.top + tt.offsetTop;
  const m0 = new DOMMatrix(getComputedStyle(st).transform), y0 = m0.m42 || 0;
  const src = VIS[from], dst = VIS[to], V0 = src.lay.length;
  const take = src.lay.slice(-k);
  take.forEach(l => { if (l.rev < 1) l.rev = 0.99; });
  const add = take.map(l => ({ c: l.c, v: 0, rev: 1 }));
  dst.lay.push(...add);
  // с какой стороны подлетать: со своей, если пробирка там помещается на экране
  const room = sg => sg > 0 ? tcx : innerWidth - tcx, own = cx <= tcx ? 1 : -1;
  const sgn = room(own) > h * 0.8 || room(own) >= room(-own) ? own : -own;
  const spill = v => Math.min(1.42, spillAngle(g, Math.max(0.05, v)));
  const lipX = tcx - sgn * w * 0.16;
  // насколько поднять горлышко над целью: чтобы стенки не пересекались, но пробирка не ушла за верх экрана
  const lipY = a => top - Math.max(9, Math.min((w * 0.34 + 5) / Math.tan(a), top - 6 - w * Math.sin(a), 46));
  const place = a => { const s = Math.sin(a * sgn), c = Math.cos(a), ox = sgn * w / 2, oy = -h / 2; return [lipX - (ox * c - oy * s) - cx, lipY(a) - (ox * s + oy * c) - cy]; };
  const a0 = spill(V0), p0 = place(a0);
  const FLY = 250 * sp, POUR = (130 + 95 * k) * sp, LAG = 70 * sp, BACK = 250 * sp;
  let t0 = 0, stream = null, back = null;
  const put = (x, y, a) => { st.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${(a * sgn).toFixed(4)}rad)`; src.tilt = a * sgn; src.dirty = true; };
  for (const q of [st, tt]) { q.classList.remove('enter'); q.style.animationDelay = ''; }
  st.classList.add('flying');
  src.sl = null;
  const f = {
    from, to, done,
    step(now) {
      if (!t0) t0 = now;
      const t = now - t0;
      if (t < FLY) {
        const q = eio(t / FLY);
        put(p0[0] * q, y0 + (p0[1] - y0) * q - Math.sin(q * Math.PI) * 12, a0 * q * q);
        return;
      }
      const p = clamp01((t - FLY) / POUR), out = k * p, a = p < 1 ? spill(V0 - out) : back ? back.a : spill(V0 - k);
      if (t < FLY + POUR) { const [x, y] = place(a); put(x, y, a); setFlow(take, out, true); }
      else {
        setFlow(take, k, true);
        if (!back) { const b = place(a); back = { a, x: b[0], y: b[1] }; }
        const q = eio(clamp01((t - FLY - POUR) / BACK));
        put(back.x * (1 - q), back.y * (1 - q) - Math.sin(q * Math.PI) * 10, back.a * (1 - q) * (1 - q * 0.4));
      }
      // струя: падает из горлышка, потом хвост долетает до поверхности
      const inn = clamp01((t - FLY - LAG) / POUR) * k, end = t - FLY - POUR;
      setFlow(add, inn, false); dst.dirty = true;
      dst.rip = inn > 0 && inn < k ? (t - FLY) / 1000 / sp + 0.01 : 0;
      const vol = dst.lay.reduce((s, l) => s + l.v, 0), sy = top + 1.5 + g.H - vol * g.u, ly = back ? lipY(back.a) : lipY(a);
      if (end < LAG) {
        if (!stream) {
          stream = document.createElement('div'); stream.className = 'ws-stream';
          stream.style.setProperty('--c', color); stream.style.setProperty('--c2', mixHex(color, '#ffffff', 0.45)); document.body.appendChild(stream);
        }
        const head = clamp01((t - FLY) / LAG), tail = end > 0 ? clamp01(end / LAG) : 0, len = Math.max(0, sy - ly);
        const sw = Math.max(3, w * 0.17 * (1 - 0.45 * tail) * (0.94 + 0.06 * Math.sin(t / 26)));
        stream.style.width = sw.toFixed(1) + 'px';
        stream.style.height = Math.max(0, len * (head * head - tail * tail)).toFixed(1) + 'px';
        stream.style.transform = `translate(${(lipX - sw / 2).toFixed(1)}px,${(ly + len * tail * tail).toFixed(1)}px)`;
      } else if (stream) { stream.remove(); stream = null; }
      if (end >= BACK) { endFlight(f); sway(from, 0.13 * -sgn); if (!busyTube(to)) sway(to, 0.04 * sgn); }
    },
    finish() {
      if (stream) { stream.remove(); stream = null; }
      st.classList.remove('flying');
      st.style.transition = 'none'; st.style.transform = ''; void st.offsetWidth; st.style.transition = '';
      src.tilt = 0; dst.rip = 0;
      setFlow(take, k, true); setFlow(add, k, false);
      src.lay = src.lay.filter(l => !take.includes(l)); src.dirty = dst.dirty = true;
    }
  };
  flights.push(f);
  S.classList.remove('sel', 'hint-from'); T.classList.remove('hint-to');
  kick();
}
// Отмена одного хода: слой быстро перетекает обратно (модель уже исправлена, пробирки перерисованы)
function animateUndo(f, t, k) {
  const mode = animMode(), S = VIS[f], T = VIS[t];
  if (mode === 'off' || !S || !T) return;
  const back = S.lay.slice(-k), ghost = back.map(l => ({ c: l.c, v: 1, rev: 1 })), D = mode === 'fast' ? 120 : 200;
  let t0 = 0;
  T.lay.push(...ghost); setFlow(back, 0, false);
  const fl = {
    from: f, to: t, done() { render(); },
    step(now) { if (!t0) t0 = now; const q = eout(clamp01((now - t0) / D)); setFlow(ghost, q * k, true); setFlow(back, q * k, false); S.dirty = T.dirty = true; if (now - t0 >= D) endFlight(fl); },
    finish() { setFlow(back, k, false); T.lay = T.lay.filter(l => !ghost.includes(l)); }
  };
  flights.push(fl); kick();
}
// Пробирка собрана: пробка садится, вокруг горлышка разлетаются капли
function burst(i) {
  const el = $('tubes').children[i];
  if (!el || animMode() === 'off' || !el.animate) return;
  const c = COLORS[G.P.tubes[i][0]], y = el.firstChild.offsetTop;
  for (let n = 0; n < 12; n++) {
    const d = document.createElement('i'), a = -Math.PI * (0.08 + 0.84 * (n + Math.random() * 0.6) / 12), r = TW * (0.7 + Math.random() * 0.7), z = 4 + Math.random() * 4;
    d.className = 'ws-drop'; d.style.cssText = `top:${y}px;width:${z}px;height:${z}px;background:${n % 3 ? c : '#fff'}`;
    el.appendChild(d);
    const x1 = Math.cos(a) * r, y1 = Math.sin(a) * r;
    d.animate([{ transform: 'translate(-50%,-50%)', opacity: 1 }, { transform: `translate(calc(-50% + ${x1 * 0.8}px),calc(-50% + ${y1}px))`, opacity: 1, offset: 0.45, easing: 'ease-in' },
      { transform: `translate(calc(-50% + ${x1}px),calc(-50% + ${y1 + TW * 0.9}px)) scale(.4)`, opacity: 0 }], { duration: 560 + Math.random() * 180, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => d.remove();
  }
}
// Победа: пробирки по очереди подпрыгивают
function winWave() {
  if (animMode() === 'off') return;
  [...$('tubes').children].forEach((el, i) => {
    if (!G.P.tubes[i].length || !el.animate) return;
    el.animate([{ transform: 'none' }, { transform: 'translateY(-14px)' }, { transform: 'none' }], { duration: 380, delay: i * 45, easing: 'ease-in-out' });
    setTimeout(() => sway(i, 0.12), i * 45 + 200);
  });
}
