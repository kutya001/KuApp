'use strict';
/* Рисование: море, корабли, огонь, поле целиком. Оба вида графики — оригинальный и неоновый. */
const TAU = Math.PI * 2, N = Sea.N;
const reduce = matchMedia('(prefers-reduced-motion:reduce)');
const neon = () => KuTheme.art() === 'neon', calm = () => settings.calm || reduce.matches;
const COL = {};
const readColors = () => { for (const k of ['muted', 'text', 'accent']) COL[k] = KuArcade.color('--' + k); };
function rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
const glow = (c, col, n) => { c.shadowColor = col; c.shadowBlur = n; };
/** Холст нужного размера с учётом плотности экрана. */
function fitCanvas(cv, w, h) {
  const d = Math.min(2, devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(h * d);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv._d = d;
}
const ctxOf = cv => { const c = cv.getContext('2d'); c.setTransform(cv._d, 0, 0, cv._d, 0, 0); return c; };
/** Поле: k — клетка, l — место под буквы и цифры. */
function sizeBoard(cv, k, l) { cv._k = Math.max(8, Math.floor(k)); cv._l = l; fitCanvas(cv, cv._k * N + l, cv._k * N + l); }

const seaColors = () => neon() ? { a: '#0a1440', b: '#060a26', grid: 'rgba(0,229,255,.26)', wave: 'rgba(0,229,255,.22)', edge: 'rgba(0,229,255,.7)' }
  : { a: '#4db3d6', b: '#1f77ab', grid: 'rgba(255,255,255,.34)', wave: 'rgba(255,255,255,.34)', edge: 'rgba(8,50,86,.55)' };
function water(c, w, h, t, cell, grid) {
  const P = seaColors(), g = c.createLinearGradient(0, 0, w * .5, h);
  g.addColorStop(0, P.a); g.addColorStop(1, P.b); c.fillStyle = g; c.fillRect(0, 0, w, h);
  if (calm()) t = 3;
  if (!neon()) for (let i = 0; i < 7; i++) {                                    // отмели и глубина
    const x = w * ((i * .37 + .1) % 1) + Math.sin(t * .3 + i) * cell * .5, y = h * ((i * .61 + .15) % 1), r = cell * (1.6 + i % 3 * .6), q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, i % 2 ? 'rgba(10,70,120,.2)' : 'rgba(170,235,245,.2)'); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  c.strokeStyle = P.wave; c.lineWidth = Math.max(1, cell * .045); c.lineCap = 'round'; c.beginPath();
  const n = Math.round(w * h / (cell * cell) * .42);
  for (let i = 0; i < n; i++) {
    const ph = t * .35 + i * 1.7, k = Math.sin(ph) * .5 + .5, x = ((i * .618) % 1) * w + Math.sin(ph * .5) * cell * .3, y = ((i * .7549) % 1) * h, l = cell * (.13 + .17 * k);
    c.moveTo(x - l, y); c.quadraticCurveTo(x - l / 2, y - l * .55, x, y); c.quadraticCurveTo(x + l / 2, y + l * .5, x + l, y);
  }
  c.stroke();
  if (!grid) return;
  c.strokeStyle = P.grid; c.lineWidth = 1; c.beginPath();
  for (let i = 1; i < N; i++) { const p = Math.round(i * cell) + .5; c.moveTo(p, 0); c.lineTo(p, h); c.moveTo(0, p); c.lineTo(w, p); }
  c.stroke();
}
function hull(c, l, i = 0) {
  const a = .16 + i, z = .84 - i, e = l - .04 - i * 1.4, s = .07 + i;
  c.beginPath(); c.moveTo(s, .34); c.quadraticCurveTo(s - .03, .5, s, .66); c.quadraticCurveTo(s + .03, z, s + .18, z); c.lineTo(l - .66, z);
  c.quadraticCurveTo(l - .26, z - .05, e, .5); c.quadraticCurveTo(l - .26, a + .05, l - .66, a); c.lineTo(s + .18, a); c.quadraticCurveTo(s + .03, a, s, .34); c.closePath();
}
/** Корабль. st: '' — целый, 'sunk' — потоплен, 'ok' и 'no' — тень при расстановке. */
function drawShip(c, x, y, k, l, v, st = '') {
  const ne = neon(), sk = st === 'sunk';
  c.save(); c.translate(x, y); if (v) { c.translate(0, l * k); c.rotate(-Math.PI / 2); } c.scale(k, k);
  if (st === 'ok' || st === 'no') {
    rr(c, .02, .02, l - .04, .96, .12); c.fillStyle = st === 'ok' ? 'rgba(70,235,130,.62)' : 'rgba(255,40,64,.72)'; c.fill();
    c.lineWidth = .06; c.strokeStyle = st === 'ok' ? '#e9fff1' : '#fff'; c.stroke(); c.restore(); return;
  }
  const D = ne ? { h: sk ? '#2a1030' : '#0d2a55', d: sk ? '#1d0b22' : '#123a6e', o: sk ? '#ff5d7d' : '#00e5ff', t: sk ? '#4b1c3a' : '#1c5a94', k: sk ? '#ff5d7d' : '#7df3ff' }
    : sk ? { h: '#3f444b', d: '#4d4a47', o: '#22262b', t: '#33373d', k: '#1d2024' } : { h: '#5d6c7c', d: '#a7b3bf', o: '#33414f', t: '#7c8b9a', k: '#33414f' };
  if (!ne) {
    c.save(); c.translate(v ? -.05 : .05, v ? .05 : .09); hull(c, l); c.fillStyle = 'rgba(4,40,70,.34)'; c.fill(); c.restore();
    if (!sk) { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = .05; hull(c, l, -.05); c.stroke(); }
  }
  hull(c, l); c.fillStyle = D.h; c.fill(); if (ne) glow(c, D.o, k * .22); c.strokeStyle = D.o; c.lineWidth = .045; c.stroke(); c.shadowBlur = 0;
  hull(c, l, .085); c.fillStyle = D.d; c.fill();
  c.strokeStyle = ne ? 'rgba(125,243,255,.25)' : 'rgba(40,55,70,.22)'; c.lineWidth = .02; c.beginPath(); for (let q = .4; q < l - .4; q += .2) { c.moveTo(q, .29); c.lineTo(q, .71); } c.stroke();
  const turret = (X, d, r = .15) => {
    c.strokeStyle = D.k; c.lineWidth = .055; c.lineCap = 'round'; for (const e of [-.055, .055]) { c.beginPath(); c.moveTo(X, .5 + e); c.lineTo(X + d * (r + .22), .5 + e); c.stroke(); }
    c.fillStyle = D.t; c.beginPath(); c.arc(X, .5, r, 0, TAU); c.fill(); c.strokeStyle = D.o; c.lineWidth = .03; c.stroke();
  };
  const cabin = (X, w, h = .34) => {
    if (!ne) { c.fillStyle = 'rgba(20,34,48,.3)'; rr(c, X + .03, .5 - h / 2 + .05, w, h, .07); c.fill(); }
    c.fillStyle = ne ? D.t : sk ? '#5a5d61' : '#dfe5ea'; rr(c, X, .5 - h / 2, w, h, .07); c.fill(); c.strokeStyle = D.o; c.lineWidth = .025; c.stroke();
    c.fillStyle = ne ? D.k : sk ? '#26292d' : '#2f6a94'; rr(c, X + w - .11, .5 - h / 2 + .05, .06, h - .1, .02); c.fill();
  };
  const funnel = X => { c.fillStyle = ne ? D.k : sk ? '#1d2024' : '#c0392b'; c.beginPath(); c.arc(X, .5, .1, 0, TAU); c.fill(); c.fillStyle = '#14181d'; c.beginPath(); c.arc(X, .5, .06, 0, TAU); c.fill(); };
  if (l === 4) { turret(.62, -1); turret(2.72, 1); turret(3.1, 1, .13); cabin(1.5, .72, .42); funnel(1.32); funnel(1.08); }
  if (l === 3) {                                                                 // вертолётная площадка
    c.strokeStyle = ne ? D.k : sk ? '#777' : '#fff'; c.lineWidth = .035; c.beginPath(); c.arc(.52, .5, .17, 0, TAU);
    c.moveTo(.45, .42); c.lineTo(.45, .58); c.moveTo(.59, .42); c.lineTo(.59, .58); c.moveTo(.45, .5); c.lineTo(.59, .5); c.stroke(); cabin(1.16, .6, .4); funnel(.98); turret(2.12, 1);
  }
  if (l === 2) { cabin(.62, .42); funnel(.44); turret(1.36, 1, .13); }
  if (l === 1) cabin(.3, .27, .3);
  if (sk) { c.strokeStyle = ne ? '#ff5d7d' : '#14171a'; c.lineWidth = .05; c.beginPath(); for (let q = 0; q < l; q++) { c.moveTo(q + .32, .2); c.lineTo(q + .45, .42); c.lineTo(q + .38, .55); c.lineTo(q + .55, .8); } c.stroke(); }
  c.restore();
}
function flame(c, x, y, k, t, seed, small) {
  const n = neon(), q = calm() ? 1 : t, s = small ? .68 : 1;
  const tongue = (h, w, col, o) => {
    const a = 1 + .16 * Math.sin(q * 9 + seed + o) + .1 * Math.sin(q * 17 + seed * 2 + o), H = h * a * k, W = w * k, sx = Math.sin(q * 6 + seed + o) * k * .05;
    c.fillStyle = col; c.beginPath(); c.moveTo(x + sx * 2, y - H); c.bezierCurveTo(x + W * .4 + sx, y - H * .55, x + W, y - H * .25, x + W * .75, y + k * .1);
    c.quadraticCurveTo(x, y + k * .3, x - W * .75, y + k * .1); c.bezierCurveTo(x - W, y - H * .25, x - W * .35 + sx, y - H * .5, x + sx * 2, y - H); c.fill();
  };
  if (n) glow(c, '#ff5d7d', k * .3);
  tongue(.46 * s, .27 * s, n ? '#ff4d7d' : '#e8431c', 0); c.shadowBlur = 0; tongue(.32 * s, .18 * s, n ? '#ffb0c0' : '#ff9d1e', 1); tongue(.17 * s, .1 * s, '#fff2a8', 2);
}
function smoke(c, x, y, k, t, seed, dark) {
  if (calm()) t = 1.3;
  for (let i = 0; i < 3; i++) {
    const p = (t * .42 + i / 3 + seed * .13) % 1; c.fillStyle = dark ? `rgba(30,32,38,${.46 * (1 - p)})` : `rgba(70,74,84,${.38 * (1 - p)})`;
    c.beginPath(); c.arc(x + Math.sin(p * 3 + seed) * k * .16 + p * k * .22, y - k * (.18 + p * .75), k * (.1 + p * .2), 0, TAU); c.fill();
  }
}
function effect(c, f, k, t) {
  const p = Math.max(0, (t - f.t) / f.d), X = (f.x + .5) * k, Y = (f.y + .5) * k;
  if (f.k === 'shell') {
    const r = k * (.34 - .22 * p), dx = (1 - p) * k * 1.6, dy = (1 - p) * k * 2.6;
    c.fillStyle = 'rgba(0,20,40,.35)'; c.beginPath(); c.arc(X, Y, k * .12 * (.4 + p), 0, TAU); c.fill();
    c.fillStyle = '#2b2f36'; c.beginPath(); c.arc(X - dx, Y - dy, r, 0, TAU); c.fill(); c.fillStyle = '#ffb347'; c.beginPath(); c.arc(X - dx - r * .3, Y - dy - r * .5, r * .35, 0, TAU); c.fill();
  }
  if (f.k === 'splash') {
    for (let i = 0; i < 3; i++) { const q = p * 1.3 - i * .16; if (q < 0 || q > 1) continue; c.strokeStyle = `rgba(255,255,255,${.8 * (1 - q)})`; c.lineWidth = k * .07 * (1 - q) + .5; c.beginPath(); c.arc(X, Y, k * (.12 + q * .9), 0, TAU); c.stroke(); }
    c.fillStyle = `rgba(240,252,255,${1 - p})`;
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, d = k * (.15 + .55 * p), up = Math.sin(p * Math.PI) * k * (.5 + (i % 3) * .2); c.beginPath(); c.arc(X + Math.cos(a) * d, Y + Math.sin(a) * d * .55 - up, k * .085 * (1 - p * .6), 0, TAU); c.fill(); }
    c.beginPath(); c.ellipse(X, Y - Math.sin(p * Math.PI) * k * .4, k * .13 * (1 - p), Math.sin(p * Math.PI) * k * .5, 0, 0, TAU); c.fill();
  }
  if (f.k === 'boom') {
    const R = k * (.2 + p * (f.big ? 1.5 : .9)), g = c.createRadialGradient(X, Y, 0, X, Y, R);
    g.addColorStop(0, `rgba(255,250,210,${1 - p})`); g.addColorStop(.45, `rgba(255,150,40,${.85 * (1 - p)})`); g.addColorStop(1, 'rgba(200,40,10,0)'); c.fillStyle = g; c.beginPath(); c.arc(X, Y, R, 0, TAU); c.fill();
    c.fillStyle = `rgba(255,200,90,${1 - p})`; for (let i = 0; i < 12; i++) { const a = i * 2.4, d = k * (.2 + p * (.7 + (i % 4) * .22)); c.beginPath(); c.arc(X + Math.cos(a) * d, Y + Math.sin(a) * d + p * p * k * .4, k * .055, 0, TAU); c.fill(); }
  }
}
/** Поле. b: { ships, m, last, fx }; ships — только те корабли, которые можно показать или которые уже известны.
 *  o: t — время, show — показать все корабли, reveal — показать уцелевшие после конца, cur — выбранная клетка, ghost и drag — расстановка. */
function drawBoard(cv, b, o) {
  const k = cv._k, l = cv._l; if (!k) return;
  const c = ctxOf(cv), W = k * N, t = o.t, ne = neon(), each = (mark, fn) => b.m.forEach((m, i) => { if (m === mark) fn(i % N, i / N | 0, i); });
  c.clearRect(0, 0, W + l + 2, W + l + 2);
  if (l) {
    c.fillStyle = COL.muted; c.font = `500 ${Math.max(11, Math.min(14, k * .36))}px Rubik,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < N; i++) { c.fillText(Sea.LET[i], l + (i + .5) * k, l / 2); c.fillText(i + 1, l / 2, l + (i + .5) * k + 1); }
  }
  c.save(); c.translate(l, l); rr(c, 0, 0, W, W, 8); c.clip(); water(c, W, W, t + (o.seed || 0), k, true);
  for (const s of b.ships) {
    const sk = !!b.m && Sea.sunk(s); if (s === o.drag || !(o.show || sk || o.reveal)) continue;
    c.globalAlpha = sk || o.show ? 1 : .75; drawShip(c, s.x * k, s.y * k, k, s.l, s.v, sk ? 'sunk' : ''); c.globalAlpha = 1;
  }
  if (o.sel) { const [x, y, x2, y2] = Sea.box(o.sel); c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(x * k + 1.5, y * k + 1.5, (x2 - x + 1) * k - 3, (y2 - y + 1) * k - 3); }
  if (o.ghost) drawShip(c, o.ghost.x * k, o.ghost.y * k, k, o.ghost.l, o.ghost.v, o.ghost.ok ? 'ok' : 'no');
  if (b.m) {
    for (const auto of [false, true]) each(auto ? 3 : 1, (x, y) => {
      const X = (x + .5) * k, Y = (y + .5) * k; c.globalAlpha = auto ? .62 : 1; c.fillStyle = ne ? '#9fb6ff' : '#fff'; c.beginPath(); c.arc(X, Y, k * (auto ? .085 : .12), 0, TAU); c.fill();
      if (!auto) { c.strokeStyle = ne ? 'rgba(159,182,255,.7)' : 'rgba(255,255,255,.75)'; c.lineWidth = Math.max(1, k * .045); c.beginPath(); c.arc(X, Y, k * .25, 0, TAU); c.stroke(); }
      c.globalAlpha = 1;
    });
    const down = (x, y) => { const s = Sea.at(b.ships, x, y); return s && Sea.sunk(s) ? s : null; };
    each(2, (x, y, i) => {
      const X = (x + .5) * k, Y = (y + .5) * k, sk = down(x, y);
      if (!sk) { c.fillStyle = o.show ? 'rgba(40,12,8,.5)' : ne ? 'rgba(255,77,125,.24)' : 'rgba(120,22,14,.5)'; if (o.show) { c.beginPath(); c.arc(X, Y, k * .3, 0, TAU); c.fill(); } else c.fillRect(x * k + 1, y * k + 1, k - 1, k - 1); }
      flame(c, X, Y + k * .14, k, t, i, !!sk);
    });
    each(2, (x, y, i) => { const sk = down(x, y); if (!sk || (x + y) % 2 === 0 || sk.l === 1) smoke(c, (x + .5) * k, (y + .45) * k, k, t, i % 7, !!sk); });
  }
  if (b.last) {                                                                  // рамка последнего выстрела
    const [x, y] = b.last, p = calm() ? 0 : Math.sin(t * 5) * .03, a = (x + .05 - p) * k, z = (y + .05 - p) * k, e = (.9 + 2 * p) * k, q = k * .28;
    c.strokeStyle = ne ? '#ffd60a' : '#ffe34d'; c.lineWidth = Math.max(2, k * .075); c.lineCap = 'round'; glow(c, 'rgba(0,0,0,.6)', 3); c.beginPath();
    for (const [u, w, dx, dy] of [[a, z, 1, 1], [a + e, z, -1, 1], [a, z + e, 1, -1], [a + e, z + e, -1, -1]]) { c.moveTo(u + dx * q, w); c.lineTo(u, w); c.lineTo(u, w + dy * q); }
    c.stroke(); c.shadowBlur = 0;
  }
  if (o.cur) { const [x, y] = o.cur; c.fillStyle = 'rgba(255,255,255,.26)'; c.fillRect(x * k, y * k, k, k); c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(x * k + 1.5, y * k + 1.5, k - 2, k - 2); }
  if (b.fx) { b.fx = b.fx.filter(f => t - f.t < f.d); for (const f of b.fx) effect(c, f, k, t); }
  c.restore(); c.strokeStyle = seaColors().edge; c.lineWidth = 1.5; rr(c, l + .75, l + .75, W - 1.5, W - 1.5, 8); c.stroke();
}
/** Меню: корабли идут по морю. */
function drawHero(cv, clock) {
  if (!cv._d) return;
  const c = ctxOf(cv), w = cv.width / cv._d, h = cv.height / cv._d, t = calm() ? 0 : clock, wide = w > h, k = wide ? Math.min(96, h / 7) : Math.min(66, w / 6);
  water(c, w, h, clock, k * .9, false);
  const sail = (x, y, l, speed) => {
    const L = w + l * k * 2, X = ((x * w + t * speed) % L + L) % L - l * k;
    c.strokeStyle = neon() ? 'rgba(0,229,255,.3)' : 'rgba(255,255,255,.35)'; c.lineWidth = 2;
    for (const e of [-1, 1]) { c.beginPath(); c.moveTo(X + k * .3, y * h + k * .5 + e * k * .26); c.quadraticCurveTo(X - k * .8, y * h + k * .5 + e * k * .34, X - k * 1.9, y * h + k * .5 + e * k * .62); c.stroke(); }
    drawShip(c, X, y * h, k, l, false);
  };
  if (wide) { sail(.3, .02, 3, 9); sail(.02, .45, 4, 7); sail(.66, .5, 2, 10); sail(.6, .85, 4, 8); } else { sail(.35, .1, 3, 9); if (h > 680) sail(.2, .21, 4, 7); }
}
function drawRadar(cv, clock) {
  const t = calm() ? 1 : clock; fitCanvas(cv, 180, 180); const c = ctxOf(cv);
  c.clearRect(0, 0, 180, 180); c.save(); c.beginPath(); c.arc(90, 90, 86, 0, TAU); c.clip(); water(c, 180, 180, clock, 24, false);
  for (const r of [28, 57, 85]) { c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 1.5; c.beginPath(); c.arc(90, 90, r, 0, TAU); c.stroke(); }
  for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(255,255,255,${.011 * (26 - i)})`; c.beginPath(); c.moveTo(90, 90); c.arc(90, 90, 86, t * 1.6 - i * .05 - .05, t * 1.6 - i * .05); c.fill(); }
  drawShip(c, 62, 77, 28, 2, false); c.restore();
}
