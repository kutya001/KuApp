'use strict';
/* Деревянные блоки: перетаскивание, рисование, звук. Правила, раздача и очки — logic.js. Дерево рисуется кодом один раз на размер экрана (спрайты). */
const { N, SHAPES } = Wood, TONE = ['', '#efcd94', '#dc9f55', '#c4753f', '#e6b574'], NEO = ['', '#ffd36b', '#ffa43d', '#ff7a45', '#ffe9a8'];
let S = null, A = null, B = { x: 0, y: 0, c: 40 }, slots = [], spr = {}, look = '', last = 0, drag = null, kb = null, pops = [], gone = [], parts = [], words = [], home = [0, 0, 0], shake = 0;

/* ── Дерево ── */
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
/** Доска с волокнами: волнистые линии вдоль, местами сучок. */
function plank(w, h, base, seed, k) {
  const c = canvas(w, h), g = c.getContext('2d'), r = K.rnd(seed), gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, K.mix(base, .07)); gr.addColorStop(1, K.mix(base, -.07)); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const ky = r() * h, kx = r() * w, kr = h * (.05 + r() * .06); for (let y = -4; y < h + 4; y += (1.4 + r() * 3.4) * k) { g.beginPath(); const a = r() * 6, q = 1 + r() * 2; for (let x = 0; x <= w; x += Math.max(3, w / 40)) { const e = Math.exp(-(((x - kx) / (kr * 3)) ** 2)) * kr * Math.sign(y - ky) * Math.exp(-(((y - ky) / (kr * 3)) ** 2)); g.lineTo(x, y + Math.sin(x / w * 5 + a) * q * k + e); } g.strokeStyle = r() < .7 ? K.mix(base, -.35) : K.mix(base, .4); g.globalAlpha = .1 + r() * .2; g.lineWidth = (.5 + r() * 1.1) * k; g.stroke(); }
  g.globalAlpha = 1; return c;
}
/** Кубик со снятыми фасками: шесть видов каждой породы — вырезаны из разных мест одной доски. */
function block(tone, src, n, s) {
  const c = canvas(s, s), g = c.getContext('2d'), p = s * .025, w = s - 2 * p, r = s * .14, e = s * .1, col = (K.neon ? NEO : TONE)[tone]; K.round(g, p, p, w, w, r);
  if (K.neon) { g.fillStyle = '#23130c'; g.fill(); g.save(); g.clip(); g.shadowColor = col; g.shadowBlur = s * .3; g.strokeStyle = col; g.lineWidth = s * .09; K.round(g, p + s * .05, p + s * .05, w - s * .1, w - s * .1, r); g.stroke(); g.restore(); K.round(g, s * .3, s * .3, s * .4, s * .4, r); g.fillStyle = col + '38'; g.fill(); return c; }
  g.save(); g.clip(); g.drawImage(src, n * 37 % (src.width - s), n * 53 % (src.height - s), s, s, 0, 0, s, s); const side = (pts, q) => { g.beginPath(); pts.forEach(z => g.lineTo(...z)); g.fillStyle = q; g.fill(); }, a = p, b = s - p;
  side([[a, a], [b, a], [b - e, a + e], [a + e, a + e]], 'rgba(255,246,220,.5)'); side([[a, a], [a + e, a + e], [a + e, b - e], [a, b]], 'rgba(255,246,220,.24)'); side([[a, b], [a + e, b - e], [b - e, b - e], [b, b]], 'rgba(70,30,5,.42)'); side([[b, a], [b, b], [b - e, b - e], [b - e, a + e]], 'rgba(70,30,5,.24)'); g.restore();
  K.round(g, p, p, w, w, r); g.strokeStyle = 'rgba(60,28,8,.55)'; g.lineWidth = Math.max(1, s * .025); g.stroke(); return c;
}
function sprites() {
  const r = Math.min(2, devicePixelRatio || 1), s = Math.round(B.c * r), key = [s, K.neon, K.dark].join(); if (look === key) return; look = key; spr = { t: [[]] };
  for (let t = 1; t <= 4; t++) { const src = K.neon ? null : plank(s * 5, s * 5, TONE[t], t * 11, r); spr.t[t] = Array.from({ length: 6 }, (_, i) => block(t, src, i + 1, s)); }
  const f = Math.round(s * .24), W = s * N + 2 * f, c = spr.board = canvas(W, W), g = c.getContext('2d'); spr.f = f / s; K.round(g, 0, 0, W, W, s * .4);
  if (K.neon) { g.fillStyle = '#130b12'; g.fill(); g.strokeStyle = '#ff9a3d'; g.lineWidth = 2 * r; K.round(g, r, r, W - 2 * r, W - 2 * r, s * .4); g.stroke(); }
  else { g.save(); g.clip(); g.drawImage(plank(W, W, '#8a5430', 5, r * 1.4), 0, 0); g.restore(); K.round(g, r, r, W - 2 * r, W - 2 * r, s * .38); g.strokeStyle = 'rgba(255,225,180,.35)'; g.lineWidth = 2 * r; g.stroke(); }
  const wood = K.neon ? null : [plank(s * 5, s * 5, '#54301b', 8, r), plank(s * 5, s * 5, '#6c4226', 9, r)];
  for (let i = 0; i < 81; i++) {
    const x = i % 9, y = i / 9 | 0, z = ((x / 3 | 0) + (y / 3 | 0)) % 2, X = f + x * s, Y = f + y * s, p = s * .03; K.round(g, X + p, Y + p, s - 2 * p, s - 2 * p, s * .12);
    if (K.neon) { g.fillStyle = z ? '#2c1a22' : '#1b1018'; g.fill(); g.strokeStyle = 'rgba(255,170,90,.16)'; g.lineWidth = r; g.stroke(); continue; }
    g.save(); g.clip(); g.drawImage(wood[z], x * 31 % 9 / 9 * s * 3, y * 47 % 9 / 9 * s * 3, s, s, X, Y, s, s); g.strokeStyle = 'rgba(20,8,0,.6)'; g.lineWidth = s * .1; g.beginPath(); g.moveTo(X, Y + s); g.lineTo(X, Y + p); g.lineTo(X + s, Y + p); g.stroke(); g.restore();
  }
  g.strokeStyle = K.neon ? 'rgba(255,154,61,.75)' : 'rgba(255,214,160,.5)'; g.lineWidth = Math.max(1.5, s * .05); for (const k of [3, 6]) { g.beginPath(); g.moveTo(f + k * s, f); g.lineTo(f + k * s, W - f); g.moveTo(f, f + k * s); g.lineTo(W - f, f + k * s); g.stroke(); }
}
const cell = (g, t, i, x, y, c, k) => { const q = k == null ? 1 : k; g.drawImage(spr.t[t][i % 6], x + c * (1 - q) / 2, y + c * (1 - q) / 2, c * q, c * q); };
const shape = (g, id, x, y, c) => SHAPES[id].c.forEach(([a, b], i) => cell(g, tone(id), id + i * 5, x + a * c, y + b * c, c));
const tone = id => 1 + id % 4;

/* ── Раскладка ── */
function layout(a) {
  A = a; const f = .24, k = N + 2 * f; let r;
  if (a.m === 'p') { B.c = Math.min((a.w - 10) / k, (a.h - 116) / k); const w = B.c * k, gap = a.h - w, th = Math.min(gap - 10, 190); B.x = (a.w - w) / 2 + B.c * f; B.y = a.y + Math.max(0, (gap - th) / 3) + B.c * f; const top = B.y - B.c * f + w + 4, sw = Math.min(a.w, 520) / 3, x0 = (a.w - sw * 3) / 2; r = [0, 1, 2].map(i => ({ x: x0 + sw * i, y: top, w: sw, h: th })); }
  else if (a.m === 'l') { B.c = (a.h - 6) / k; const w = B.c * k, x0 = 72, sw = (a.w - x0 - w - 14) / 3; B.x = x0 + B.c * f; B.y = a.y + B.c * f; r = [0, 1, 2].map(i => ({ x: x0 + w + 12 + sw * i, y: a.y, w: sw, h: a.h - 6 })); }
  else { B.c = Math.min((a.h - 6) / k, (a.w - 420) / k); const w = B.c * k, sw = Math.min(260, B.c * 4.4), x0 = (a.w - w - sw - 30) / 2; B.x = x0 + B.c * f; B.y = a.y + (a.h - w) / 2 + B.c * f; r = [0, 1, 2].map(i => ({ x: x0 + w + 30, y: B.y + i * B.c * 3, w: sw, h: B.c * 3 })); }
  slots = r; sprites();
}
const rest = i => { const s = SHAPES[S.tray[i]], q = slots[i], c = Math.min(B.c * .72, q.w / (s.w + .6), q.h / (s.h + .6)); return { c, x: q.x + (q.w - s.w * c) / 2, y: q.y + (q.h - s.h * c) / 2 }; };

/* ── Ход ── */
function refresh() { S.ok = S.tray.map(k => k != null && !!Wood.anywhere(S.b, SHAPES[k])); }
function newDeal() { S.tray = [...Wood.deal(S.b, S.seed, S.i++, K.rnd)]; home = [-.24, -.12, 0]; K.noise(.12, 1500, .1); }
/** Ближайшее место, куда фигура встанет: палец не обязан быть точен. */
function snap(s, fx, fy) { let best = null, d0 = .8; for (let y = Math.floor(fy) - 1; y <= fy + 2; y++) for (let x = Math.floor(fx) - 1; x <= fx + 2; x++) { const d = Math.hypot(x - fx, y - fy); if (d < d0 && Wood.fits(S.b, s, x, y)) { d0 = d; best = [x, y]; } } return best; }
function place(i, x, y) {
  const id = S.tray[i], s = SHAPES[id]; if (id == null || !Wood.fits(S.b, s, x, y)) return false; S.back = { b: S.b, tray: S.tray.slice(), i: S.i, score: S.score, streak: S.streak, units: S.units, moves: S.moves };
  const r = Wood.put(S.b, s, x, y, tone(id)), clean = r.units > 0 && !r.b.some(Boolean); S.b = r.b; S.tray[i] = null; S.moves++; S.streak = r.units ? S.streak + 1 : 0; S.units += r.units; S.bestStreak = Math.max(S.bestStreak, S.streak); const pts = Wood.points(s, r.units, S.streak, clean); S.score += pts;
  s.c.forEach(([a, b]) => pops.push({ i: (y + b) * N + x + a, t: 0 })); K.noise(.07, 700, .3); K.tone(170 + s.n * 6, .07, 'triangle', .16, 110); K.buzz(12);
  if (r.units) {
    const cx = x + s.w / 2, cy = y + s.h / 2; for (const q of r.cells) { const qx = q % N, qy = q / N | 0, d = Math.hypot(qx + .5 - cx, qy + .5 - cy) * .035; gone.push({ i: q, k: r.full[q], t: -d }); }
    const mx = r.cells.reduce((a, q) => a + q % N, 0) / r.cells.length + .5, my = r.cells.reduce((a, q) => a + (q / N | 0), 0) / r.cells.length + .5; words.push({ t: '+' + pts, s: clean ? 'Чистая доска' : r.units > 1 ? `Комбо ×${r.units}` : S.streak > 1 ? `Серия ${S.streak}` : '', x: mx, y: my, a: 0 });
    const n = Math.min(7, S.streak + r.units - 2); [0, 4, 7, ...(r.units > 1 ? [12] : [])].forEach((q, k) => K.tone(392 * 2 ** ((q + n) / 12), .2, 'triangle', .17, 0, k * .06)); K.noise(.3, 1800, .16); K.buzz([10, 25, 18]); if (r.units > 1) shake = .16;
  }
  if (S.tray.every(k => k == null)) newDeal(); refresh(); K.score(S.score); kb = kb && nextKb(); K.say(`Поставлено, счёт ${S.score}`); if (Wood.stuck(S.b, S.tray)) over(); return true;
}
function over() { S.dead = .001; kb = null; K.tip(''); K.finish({ score: S.score, title: 'Больше не помещается', mode: 'play', label: 'Блоки', view: true, stats: [['ходов', S.moves], ['убрано', S.units], ['серия', S.bestStreak]], delay: 1500 }); }
function undo() { if (!S.back) return K.toast(S.moves ? 'Отменить можно только последний ход' : 'Отменять пока нечего'); Object.assign(S, S.back, { back: null }); drag = null; pops = []; gone = []; words = []; refresh(); K.score(S.score); K.tone(260, .09, 'triangle', .12, 340); }

/* ── Клавиатура ── */
const nextKb = i => { const l = [0, 1, 2].filter(k => S.tray[k] != null); if (!l.length) return null; const n = i == null ? l[0] : i, s = SHAPES[S.tray[n]], at = Wood.anywhere(S.b, s), o = kb && kb.i === n ? kb : null; return { i: n, x: o ? o.x : at ? at[0] : (N - s.w) >> 1, y: o ? o.y : at ? at[1] : (N - s.h) >> 1 }; };
function key(code) {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[code], n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[code];
  if (n != null) { if (S.tray[n] != null) kb = nextKb(n); return true; } if (code === 'Tab') { let i = kb ? kb.i : 2; do i = (i + 1) % 3; while (S.tray[i] == null); kb = nextKb(i); return true; } if (code === 'KeyU' || code === 'Backspace') { undo(); return true; }
  if (d) { if (!kb) { kb = nextKb(); return true; } const s = SHAPES[S.tray[kb.i]]; kb.x = Math.max(0, Math.min(N - s.w, kb.x + d[0])); kb.y = Math.max(0, Math.min(N - s.h, kb.y + d[1])); K.tone(440, .03, 'sine', .06); return true; }
  if (code === 'Enter' || code === 'Space') { if (!kb) kb = nextKb(); else if (!place(kb.i, kb.x, kb.y)) { K.tone('bad'); shake = .1; } return true; } return false;
}

/* ── Кадр ── */
/** Куда ведут фигуру: она висит над пальцем, а у нижнего края опускается к нему — иначе до последнего ряда не достать. */
function goal(d) { const s = SHAPES[S.tray[d.i]], up = Math.min(96, B.c * 2) * Math.max(0, Math.min(1, (A.H - 8 - d.y) / 130)); return { x: d.x - s.w * B.c / 2, y: d.y - up - s.h * B.c + (d.mouse ? s.h * B.c / 2 + up * .6 : 0) }; }
/** Место под фигурой. Простое нажатие не ставит: у телефона поднятая фигура уже касается доски. */
const aim = () => { if (drag) { if (!drag.far) return null; const g = goal(drag), at = snap(SHAPES[S.tray[drag.i]], (g.x - B.x) / B.c, (g.y - B.y) / B.c); return at && { id: S.tray[drag.i], x: at[0], y: at[1], ok: true }; } if (kb) return { id: S.tray[kb.i], x: kb.x, y: kb.y, ok: Wood.fits(S.b, SHAPES[S.tray[kb.i]], kb.x, kb.y), kb: true }; return null; };
function board(g, x, y, c, b, t, ghost) {
  g.drawImage(spr.board, x - spr.f * c, y - spr.f * c, c * (N + 2 * spr.f), c * (N + 2 * spr.f)); let lit = null; if (ghost && ghost.ok) { const r = Wood.put(b, SHAPES[ghost.id], ghost.x, ghost.y, 1); lit = r.units ? new Set(r.cells) : null; }
  for (let i = 0; i < 81; i++) { const X = x + i % N * c, Y = y + (i / N | 0) * c; if (b[i]) { const p = pops.find(q => q.i === i); cell(g, b[i], i * 7 + (i / N | 0), X, Y, c, p ? 1 + .16 * Math.sin(p.t / .18 * Math.PI) : 1); } if (lit && lit.has(i)) { g.fillStyle = K.neon ? 'rgba(255,220,130,.34)' : 'rgba(255,240,190,.42)'; K.round(g, X + 1, Y + 1, c - 2, c - 2, c * .14); g.fill(); } }
  if (ghost) { g.globalAlpha = ghost.ok ? .62 : .45; shape(g, ghost.id, x + ghost.x * c, y + ghost.y * c, c); g.globalAlpha = 1; if (ghost.kb || !ghost.ok) for (const [a, d] of SHAPES[ghost.id].c) { K.round(g, x + (ghost.x + a) * c + 2, y + (ghost.y + d) * c + 2, c - 4, c - 4, c * .14); g.strokeStyle = ghost.ok ? '#fff3c4' : '#ff4b3e'; g.lineWidth = 3; g.stroke(); } }
}
function fx(g, x, y, c, dt) {
  for (const q of gone) { q.t += dt; const k = Math.max(0, q.t / .3); if (k < 1) { const X = x + q.i % N * c, Y = y + (q.i / N | 0) * c; g.globalAlpha = 1 - k * k; cell(g, q.k, q.i * 7, X, Y, c, 1 + .12 * Math.min(1, k * 4) - k); g.globalAlpha = 1; } else if (!q.d) { q.d = 1; if (!K.calm) for (let j = 0; j < 4; j++) parts.push({ x: q.i % N + .5, y: (q.i / N | 0) + .5, vx: (Math.random() - .5) * 7, vy: -Math.random() * 5, a: 0, r: Math.random() * 6, k: q.k, s: .08 + Math.random() * .14 }); } } gone = gone.filter(q => q.t < .3);
  for (const p of parts) { p.a += dt; p.vy += 18 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 6; g.save(); g.globalAlpha = Math.max(0, 1 - p.a / .7); g.translate(x + p.x * c, y + p.y * c); g.rotate(p.r); g.fillStyle = (K.neon ? NEO : TONE)[p.k]; g.fillRect(-p.s * c, -p.s * c * .35, p.s * c * 2, p.s * c * .7); g.restore(); } parts = parts.filter(p => p.a < .7);
  for (const q of words) { q.a += dt; const k = q.a / 1.2, z = c * .95; g.globalAlpha = Math.max(0, Math.min(1, (1 - k) * 2.4)); g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [m, dy, u] of [[q.t, 0, z], [q.s, z * .85, z * .62]]) if (m) { g.font = `700 ${u}px Rubik,system-ui,sans-serif`; const h = g.measureText(m).width / 2, X = Math.max(x + h, Math.min(x + c * N - h, x + q.x * c)), Y = y + (q.y - k * .9) * c + dy; g.lineWidth = u / 4.5; g.strokeStyle = 'rgba(52,24,8,.88)'; g.strokeText(m, X, Y); g.fillStyle = '#fff2cf'; g.fillText(m, X, Y); } g.globalAlpha = 1; } words = words.filter(q => q.a < 1.2);
  for (const p of pops) p.t += dt; pops = pops.filter(p => p.t < .18);
}
function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - (last || t))); last = t; sprites(); g.fillStyle = K.pal.bg; g.fillRect(0, 0, A.W, A.H); if (!K.neon) { const gr = g.createRadialGradient(A.W / 2, A.H * .4, 60, A.W / 2, A.H * .4, Math.max(A.W, A.H) * .75); gr.addColorStop(0, K.o.color + (K.dark ? '26' : '4a')); gr.addColorStop(1, K.o.color + '08'); g.fillStyle = gr; g.fillRect(0, 0, A.W, A.H); }
  g.save(); shake = Math.max(0, shake - dt); if (shake && !K.calm) g.translate(Math.sin(shake * 90) * shake * 24, 0); const gh = aim(); board(g, B.x, B.y, B.c, S.b, t, gh); fx(g, B.x, B.y, B.c, dt); g.restore();
  if (!S.moves && !drag && !kb && !K.best('play')) { const z = Math.max(16, B.c * .5), c = K.neon ? '#ffd9a0' : '#ffe9c4'; K.text(g, 'Перетащите фигуру на доску', B.x + B.c * 4.5, B.y + B.c * 4.05, z, c); K.text(g, 'и заполните ряд или квадрат', B.x + B.c * 4.5, B.y + B.c * 4.95, z, c, 'center', 500); }
  if (S.dead) { S.dead += dt; g.fillStyle = 'rgba(24,12,6,.5)'; for (let i = 0; i < 81; i++) if (S.b[i] && S.dead * 1.1 > (i / N | 0) / N + .15) { K.round(g, B.x + i % N * B.c + 1, B.y + (i / N | 0) * B.c + 1, B.c - 2, B.c - 2, B.c * .14); g.fill(); } }
  for (let i = 0; i < 3; i++) {
    if (home[i] < 1) home[i] = Math.min(1, home[i] + dt * 4.5); const id = S.tray[i]; if (id == null || drag && drag.i === i) continue; const r = rest(i), k = Math.max(0, home[i]), e = 1 - (1 - k) ** 3, f = fly && fly.i === i ? fly : null; let { x, y, c } = r;
    if (f) { f.t += dt / .16; const q = Math.min(1, f.t), z = 1 - (1 - q) ** 2; x = f.x + (x - f.x) * z; y = f.y + (y - f.y) * z; c = f.c + (c - f.c) * z; if (q >= 1) fly = null; }
    g.globalAlpha = S.ok[i] ? 1 : .36; const w = SHAPES[id]; shape(g, id, x + w.w * c * (1 - e) / 2, y + w.h * c * (1 - e) / 2 + (1 - e) * 40, c * Math.max(.01, e)); g.globalAlpha = 1;
    if (kb && kb.i === i) { const q = slots[i]; K.round(g, q.x + 4, q.y + 4, q.w - 8, q.h - 8, 14); g.strokeStyle = K.o.color; g.lineWidth = 3; g.stroke(); }
  }
  if (drag) { const q = goal(drag), k = Math.min(1, dt * 26); drag.gx += (q.x - drag.gx) * k; drag.gy += (q.y - drag.gy) * k; drag.gc += (B.c - drag.gc) * k; const id = S.tray[drag.i]; g.save(); g.globalAlpha = .28; g.fillStyle = '#1c0d04'; for (const [a, b] of SHAPES[id].c) { K.round(g, drag.gx + a * drag.gc + 5, drag.gy + b * drag.gc + 9, drag.gc, drag.gc, drag.gc * .14); g.fill(); } g.restore(); shape(g, id, drag.gx, drag.gy, drag.gc); }
}
let fly = null, mouse = false; addEventListener('pointerdown', e => { mouse = e.pointerType === 'mouse'; }, true);

/* Заставка: доска, на которой фигуры сами собирают строку, столбец и квадрат. */
const DEMO = { b: '000100000000100000003000000000000220111011111000000220000000020000000000000000000'.split('').map(Number), l: [] };
function hero(g, w, h, t, Z) {
  sprites(); const gr = g.createRadialGradient(w / 2, h * .45, 30, w / 2, h * .45, Math.max(w, h) * .8); gr.addColorStop(0, K.neon ? '#2a1420' : '#a8694a'); gr.addColorStop(1, K.neon ? '#0b0711' : '#4a2a2c'); g.fillStyle = gr; g.fillRect(0, 0, w, h); if (Z.h < 50) return;
  const T = 4.6, q = K.calm ? 1.4 : t % T, b = DEMO.b.slice(), at = [3, 2], id = SHAPES.findIndex(s => s.c.join() === '0,0,0,1,0,2'), put = q > 1.9; b[2 * 9 + 3] = b[3 * 9 + 3] = b[4 * 9 + 3] = 0; for (let x = 0; x < 9; x++) b[36 + x] = x === 3 ? 0 : 1 + x % 4; for (let y = 0; y < 9; y++) if (y < 2 || y > 4) b[y * 9 + 3] = 2;
  const c = Math.min(Z.w / 9.9, Z.h / 9.9), ph = Math.min(1, q / 1.7), e = ph < .5 ? 2 * ph * ph : 1 - 2 * (1 - ph) ** 2, r = put ? Wood.put(b, SHAPES[id], ...at, 1) : null, k = q - 1.9; g.save(); g.translate(Z.x + Z.w / 2, Z.y + Z.h / 2); g.rotate(-.06 * Math.min(1, Z.h / 200)); g.translate(-c * 4.5, -c * 4.5); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 24; g.shadowOffsetY = 10; g.fillStyle = '#3a2013'; K.round(g, -c * .24, -c * .24, c * 9.48, c * 9.48, c * .4); g.fill(); g.shadowColor = 'transparent';
  const keep = pops; pops = []; board(g, 0, 0, c, put ? r.b : b, t, put || ph < .8 ? null : { id, x: at[0], y: at[1], ok: true }); pops = keep;
  if (put) for (const i of r.cells) { const z = Math.max(0, (k - Math.hypot(i % 9 - 3, (i / 9 | 0) - 3) * .05) / .35); if (z < 1) { g.globalAlpha = 1 - z * z; cell(g, r.full[i], i * 7, i % 9 * c, (i / 9 | 0) * c, c, 1 - z * .8); } } else { g.globalAlpha = 1; const x = 7.6 - 4.6 * e, y = 6 - 4 * e - Math.sin(e * Math.PI) * .6; g.fillStyle = 'rgba(20,8,2,.3)'; g.fillRect(x * c + 6, y * c + 10, c, c * 3); shape(g, id, x * c, y * c, c); }
  g.restore();
}

const K = KuGame({
  id: 'woodblock', title: 'Деревянные блоки', sub: 'Заполняйте строки, столбцы и квадраты 3×3', color: '#c98a4b', heroText: '#ffe6b8',
  rules: '<p>Перетащите фигуру снизу на доску 9×9. Светлая тень показывает, куда она встанет. Поворачивать фигуры нельзя.</p><p>Заполнилась строка, столбец или выделенный квадрат 3×3 — они исчезают. Поставили все три фигуры — появятся новые.</p><p>Очки: по одному за кубик, 18 за линию или квадрат. Две сразу — 54, три — 108. Если убирать что-нибудь каждым ходом подряд, серия добавит ещё до 100 %.</p><p>Последний ход можно отменить, один раз. Игра кончается, когда ни одна фигура не помещается; такие фигуры бледнеют.</p>', keys: 'С клавиатуры: 1 2 3 или Tab — выбрать фигуру, стрелки — вести, Enter — поставить, U — отменить, P — пауза.',
  modes: [{ v: 'play', title: 'Играть', sub: K => K.best('play') ? 'рекорд: ' + K.best('play') : 'без спешки, на счёт' }],
  duel: { secs: 180, sub: 'одинаковые фигуры, три минуты' },
  tools: [{ id: 'undo', icon: 'undo', title: 'Отменить', on: undo }],
  start(mode, o) {
    pops = []; gone = []; parts = []; words = []; drag = kb = fly = null; shake = 0; home = [-.24, -.12, 0]; const s = o.load;
    if (s) { const int = (v, m) => Number.isInteger(v) && v >= 0 && v <= m; if (!Array.isArray(s.b) || s.b.length !== 81 || !s.b.every(v => int(v, 4)) || !Array.isArray(s.tray) || s.tray.length !== 3 || !s.tray.every(k => k === null || int(k, SHAPES.length - 1)) || s.tray.every(k => k === null) || Wood.full(s.b).length || !Number.isInteger(s.seed) || ![s.i, s.score, s.streak, s.bestStreak, s.units, s.moves].every(v => int(v, 1e8)) || Wood.stuck(s.b, s.tray)) throw new Error('Испорченная доска'); S = { ...s, back: null, dead: 0 }; }
    else { S = { b: Array(81).fill(0), seed: o.seed || K.seed(), i: 0, tray: [], score: 0, streak: 0, bestStreak: 0, units: 0, moves: 0, back: null, dead: 0 }; newDeal(); }
    refresh(); K.score(S.score);
  },
  save: () => S && S.moves && !S.dead ? { b: S.b, seed: S.seed, i: S.i, tray: S.tray, score: S.score, streak: S.streak, bestStreak: S.bestStreak, units: S.units, moves: S.moves } : null,
  layout, draw, hero, key,
  down(x, y, id) { if (drag) return; const i = slots.findIndex((q, i) => S.tray[i] != null && x >= q.x && x < q.x + q.w && y >= q.y - 6 && y < q.y + q.h + 10); if (i < 0) return; const r = rest(i); kb = fly = null; home[i] = 1; drag = { id, i, x, y, x0: x, y0: y, gx: r.x, gy: r.y, gc: r.c, mouse }; K.tone(330, .05, 'triangle', .1); K.buzz(6); },
  move(x, y, id) { if (drag && drag.id === id) { if (Math.hypot(x - drag.x0, y - drag.y0) > 14) drag.far = true; drag.x = x; drag.y = y; } },
  up(x, y, id, cancel) { const d = drag; if (!d || d.id !== id) return; d.x = x; d.y = y; const a = aim(); drag = null; if (cancel || !a || !place(d.i, a.x, a.y)) { fly = { i: d.i, x: d.gx, y: d.gy, c: d.gc, t: 0 }; K.tone(240, .07, 'sine', .08, 180); } }
});
K.ready();
