'use strict';
/* Бег шара: рисунок и управление. Правила — logic.js (объект Run). Проекция своя: камера в DIST метрах позади шара и на CH выше дороги.
 * Повороты и холмы — только вид: дорога в правилах прямая, а точки сдвигаются тем сильнее, чем они дальше (bend), поэтому рядом с шаром всё честно. */
const DIST = 4.6, CH = 3.4, FAR = 74, WALL = 3.6, BANDS = [74, 52, 36, 24, 15, 8.5, 0];
let S = null, A = null, F = 250, CX = 0, HY = 0, wait = true, ease = 1, acc = 0, cam = { x: 0, y: CH, z: -DIST }, z0 = 0, fx = [], trail = [], last = 0, over = 0, shake = 0, hue = 0, shown = 0, mark = 0, streak = 0, streakT = 0, told = 0, fin = null, hx = null, keys = 0, kv = 0;

/* ── Цвета: оттенок медленно меняется с расстоянием, дальнее тает в дымке ── */
const LOOK = {
  day: { top: [215, 85, 84], fog: [292, 70, 93], road: [255, 60, 91], line: [255, 60, 76], wall: [262, 62, 87], edge: [282, 62, 62], pit: [262, 45, 40], hit: [338, 84, 62], low: [36, 96, 58], move: [190, 78, 46], tall: [262, 62, 58], gem: [168, 80, 42], sun: '#fff6e2', hill: [262, 55, 84] },
  night: { top: [244, 48, 13], fog: [276, 42, 30], road: [250, 38, 25], line: [252, 48, 43], wall: [254, 40, 20], edge: [292, 74, 66], pit: [250, 55, 6], hit: [336, 80, 60], low: [36, 94, 58], move: [188, 74, 48], tall: [266, 58, 56], gem: [164, 82, 58], sun: '#ffd9ec', hill: [262, 42, 22] },
  neon: { top: [240, 60, 2], fog: [252, 70, 7], road: [238, 60, 8], line: [230, 95, 60], wall: [236, 60, 6], edge: [300, 100, 66], pit: [300, 80, 2], hit: [316, 100, 62], low: [44, 100, 60], move: [180, 100, 55], tall: [262, 100, 70], gem: [150, 100, 62], sun: '#ff3fb4', hill: [252, 80, 8] }
};
const look = () => K.neon ? LOOK.neon : K.dark ? LOOK.night : LOOK.day; let P = LOOK.day, cache = new Map(), stamp = '';
const TURN = new Set(['top', 'fog', 'road', 'line', 'wall', 'edge', 'pit', 'hill']);
const rgb = ([h, s, l]) => { s /= 100; l /= 100; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; };
/** Цвет name на расстоянии d, light — светлее или темнее, a — прозрачность. */
function col(name, d, light, a) {
  const q = Math.max(0, Math.min(12, Math.round((d - 12) / (FAR - 14) * 12))), key = name + q + '|' + (light || 0); let c = cache.get(key);
  if (!c) { const turn = n => { const v = P[n].slice(); if (TURN.has(n)) v[0] = (v[0] + hue + 360) % 360; return v; }, v = turn(name); v[2] = Math.max(0, Math.min(97, v[2] + (light || 0))); const x = rgb(v), y = rgb(turn('fog')), k = q / 12; c = x.map((p, i) => Math.round(p + (y[i] - p) * k * k * (3 - 2 * k))).join(','); cache.set(key, c); }
  return a === undefined ? `rgb(${c})` : `rgba(${c},${a})`;
}
function palette(m) { hue = K.neon ? Math.sin(m / 620) * 46 : Math.sin(m / 620) * 64; const s = Math.round(hue / 2) + K.neon + K.dark; if (s !== stamp) { stamp = s; cache.clear(); } P = look(); }

/* ── Проекция ── */
const bX = z => 20 * Math.sin(z / 95) + 7 * Math.sin(z / 43 + 1), bY = z => 7 * Math.sin(z / 80 + 2) + 1.6 * Math.sin(z / 37), dX = z => 20 / 95 * Math.cos(z / 95) + 7 / 43 * Math.cos(z / 43 + 1), dY = z => 7 / 80 * Math.cos(z / 80 + 2) + 1.6 / 37 * Math.cos(z / 37);
let ox = 0, oy = 0, kx = 0, ky = 0;
function aim() { z0 = cam.z + DIST; ox = bX(z0); oy = bY(z0); kx = dX(z0); ky = dY(z0); }
const px = (x, y, z) => { const d = Math.max(.32, z - cam.z), e = z - z0; return [CX + F * (x + (e > 0 ? bX(z) - ox - kx * e : 0) - cam.x) / d, HY + F * (cam.y - y - (e > 0 ? bY(z) - oy - ky * e : 0)) / d, d]; };
function quad(g, a, b, c, d, fill, line, w) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = w || 1; g.stroke(); } }
function layout(a) { A = a; F = Math.min(a.W * .64, a.H * .62, 640); CX = a.W / 2; HY = a.H * (a.m === 'l' ? .33 : .4); }

/* ── Дорога ── */
function sky(g, W, H) {
  const gr = g.createLinearGradient(0, 0, 0, HY + 30); gr.addColorStop(0, col('top', 0)); gr.addColorStop(1, col('fog', 0)); g.fillStyle = gr; g.fillRect(0, 0, W, HY + 40); g.fillStyle = col('fog', 0); g.fillRect(0, HY + 38, W, H - HY); const sh = -kx * F * 1.1, r = Math.min(W, H) * .16, y = HY - r * .72, x = CX + sh * .6;
  if (K.neon || K.dark) { g.fillStyle = '#fff'; for (let i = 0; i < 50; i++) { g.globalAlpha = .2 + (i * 37 % 10) / 16; g.fillRect(((i * 97.3 + 11) % 100 / 100 * W + sh * .3 + W) % W, (i * 57.7 % 100) / 100 * HY, 1 + i % 2, 1 + i % 2); } g.globalAlpha = 1; }
  g.fillStyle = P.sun; g.globalAlpha = .22; g.beginPath(); g.arc(x, y, r * 1.35, 0, 7); g.fill(); g.globalAlpha = 1; g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); if (K.neon) { const q = g.createLinearGradient(0, y - r, 0, y + r); q.addColorStop(0, '#ffd45e'); q.addColorStop(1, '#ff2fa8'); g.fillStyle = q; } g.fillRect(x - r, y - r, 2 * r, 2 * r); if (K.neon) { g.fillStyle = col('fog', 0); for (let i = 0; i < 5; i++) g.fillRect(x - r, y + r * (.1 + i * .2), 2 * r, r * (.03 + i * .02)); } g.restore();
  g.beginPath(); g.moveTo(-5, HY + 45); for (let i = 0; i <= 14; i++) g.lineTo(i / 14 * (W + 10) - 5, HY - Math.min(W, H) * (.03 + .09 * Math.abs(Math.sin(i * 2.4 + 1) * Math.cos(i * 1.1)))); g.lineTo(W + 5, HY + 45); g.closePath(); g.fillStyle = col('hill', 0); g.fill(); if (K.neon) { g.strokeStyle = col('edge', 0, 0, .5); g.lineWidth = 1.2; g.stroke(); }
}
function band(g, near, far) {
  const W = Run.W, st = far > 30 ? 4 : 2, a = Math.max(cam.z + near, cam.z + .34), b = cam.z + far, zs = [a]; for (let z = Math.floor(a / st) * st + st; z < b; z += st) zs.push(z); zs.push(b); const mid = (near + far) / 2, L = zs.map(z => [px(-W, 0, z), px(W, 0, z), px(-W, WALL, z), px(W, WALL, z)]), n = zs.length - 1;
  for (let i = n - 1; i >= 0; i--) { const p = L[i], q = L[i + 1], d = zs[i] - cam.z, e = 1; quad(g, [p[0][0] - e, p[0][1] + e], [p[1][0] + e, p[1][1] + e], [q[1][0] + e, q[1][1] - .5], [q[0][0] - e, q[0][1] - .5], col('road', d)); quad(g, [p[0][0], p[0][1] + e], [q[0][0], q[0][1]], [q[2][0] + .5, q[2][1]], [p[2][0], p[2][1]], col('wall', d)); quad(g, [p[1][0], p[1][1] + e], [q[1][0], q[1][1]], [q[3][0] - .5, q[3][1]], [p[3][0], p[3][1]], col('wall', d)); }
  // сетка одним контуром на полосу
  const lines = (x, y, w, c) => { g.beginPath(); for (const v of x) zs.forEach((z, i) => { const p = px(v, y, z); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }, c = col('line', mid), w = Math.max(.7, Math.min(2.2, F * .022 / near || 2.2));
  lines([-2.5, -1.5, -.5, .5, 1.5, 2.5], 0, w, c); if (far < 60) for (const y of [1.2, 2.4]) lines([-W, W], y, w, c);
  g.beginPath(); const sz = far > 30 ? 2 : 1; for (let z = Math.ceil(a / sz) * sz; z < b; z += sz) { const p = px(-W, 0, z), q = px(W, 0, z); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); if (!(z % 2) || sz > 1) { const u = px(-W, WALL, z), v = px(W, WALL, z); g.moveTo(p[0], p[1]); g.lineTo(u[0], u[1]); g.moveTo(q[0], q[1]); g.lineTo(v[0], v[1]); } } g.strokeStyle = c; g.lineWidth = w; g.stroke();
  g.lineCap = 'round'; for (let i = n - 1; i >= 0; i--) for (const [j, k] of [[0, 0], [1, 0], [2, 1], [3, 1]]) {      // края — отрезками: толщина плавно растёт к игроку
    const u = L[i][j], v = L[i + 1][j], d = (u[2] + v[2]) / 2, q = Math.min(5, F * .05 / d) * (k ? .7 : 1); g.beginPath(); g.moveTo(u[0], u[1]); g.lineTo(v[0], v[1]); if (K.neon && far < 40) { g.strokeStyle = col('edge', d, 0, .16); g.lineWidth = q * 3.6; g.stroke(); } g.strokeStyle = col('edge', d); g.lineWidth = Math.max(.8, q); g.stroke();
  }
  g.lineCap = 'butt';
}
function pit(g, p) {
  const a = Math.max(p.z, cam.z + .4), b = p.z + p.d, d = a - cam.z; if (b <= a) return; const m = [a]; for (let z = a + 2; z < b; z += 2) m.push(z); m.push(b); const path = () => { g.beginPath(); m.forEach((z, i) => { const q = px(p.x0, 0, z); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); m.slice().reverse().forEach(z => { const q = px(p.x1, 0, z); g.lineTo(q[0], q[1]); }); g.closePath(); };
  g.save(); path(); g.clip(); g.fillStyle = col('pit', d); g.fillRect(0, 0, A.W, A.H); const u = px(p.x0, 0, b), v = px(p.x1, 0, b), gr = g.createLinearGradient(0, u[1], 0, u[1] + F * 2.2 / u[2]); gr.addColorStop(0, col(K.neon ? 'edge' : 'road', d, K.neon ? -22 : -16)); gr.addColorStop(1, col('pit', d)); quad(g, [u[0] - 1, u[1] - 1], [v[0] + 1, v[1] - 1], px(p.x1, -2.2, b), px(p.x0, -2.2, b), gr); g.restore(); path(); g.strokeStyle = col('edge', d); g.lineWidth = Math.max(1, F * .045 / d); g.stroke();
}
function box(g, o) {
  const x = Run.bx(o, S.t), a = Math.max(o.z, cam.z + .4), b = o.z + o.d, d = a - cam.z, l = x - o.w / 2, r = x + o.w / 2, h = o.h; if (b <= a) return; const n = o.h < 1 ? 'low' : o.mv ? 'move' : o.h > 2 ? 'tall' : 'hit', q = [px(l, 0, a), px(r, 0, a), px(r, h, a), px(l, h, a)], w = [px(l, 0, b), px(r, 0, b), px(r, h, b), px(l, h, b)];
  if (!K.neon) { const s = px(l - .25, 0, a - .5), e = px(r + .25, 0, a - .5); quad(g, s, e, q[1], q[0], `rgba(30,10,60,${.16 * Math.max(0, 1 - d / 45)})`); }
  const line = K.neon ? col(n, d, 8) : null, lw = Math.max(1, Math.min(4, F * .035 / d)), k = K.neon ? [-46, -40, -34] : [-16, 14, 0]; if (l > cam.x || w[0][0] < q[0][0]) quad(g, q[0], w[0], w[3], q[3], col(n, d, k[0]), line, lw); if (r < cam.x || w[1][0] > q[1][0]) quad(g, q[1], w[1], w[2], q[2], col(n, d, k[0]), line, lw); quad(g, q[3], q[2], w[2], w[3], col(n, d, k[1]), line, lw); quad(g, ...q, col(n, d, k[2]), line, lw);
  if (K.neon) quad(g, ...q, null, col(n, d, 0, .22), lw * 4.5); else if (d < 40) { const i = Math.min(.14, o.w * .1, h * .14); quad(g, px(l + i, i, a), px(r - i, i, a), px(r - i, h - i, a), px(l + i, h - i, a), null, col(n, d, 12), lw); }
  if (n === 'low' && d < 45) for (let i = 0; i < 7; i++) { const c = l + (i + .5) * o.w / 7, y = h * .28, s = .2; g.beginPath(); for (const [u, v] of [[-s, y], [0, y + h * .4], [s, y]]) { const e = px(c + u, v, a); u === -s ? g.moveTo(e[0], e[1]) : g.lineTo(e[0], e[1]); } g.strokeStyle = K.neon ? col(n, d, 20) : 'rgba(90,40,0,.55)'; g.lineWidth = lw * 1.3; g.stroke(); }
}
function gem(g, e, t) { const p = px(e.x, e.y + Math.sin(t * 4 + e.z) * .06, e.z), s = F * .27 / p[2], c = Math.cos(t * 3 + e.z * .4), d = p[2]; if (d < .8) return; g.beginPath(); g.moveTo(p[0], p[1] - s * 1.25); g.lineTo(p[0] + s * Math.abs(c) + s * .2, p[1]); g.lineTo(p[0], p[1] + s * 1.25); g.lineTo(p[0] - s * Math.abs(c) - s * .2, p[1]); g.closePath(); g.fillStyle = col('gem', d, K.neon ? -30 : 0); g.fill(); g.strokeStyle = col('gem', d, 22); g.lineWidth = Math.max(1, s * .14); g.stroke(); g.beginPath(); g.moveTo(p[0], p[1] - s * 1.25); g.lineTo(p[0] + s * c * .5, p[1]); g.lineTo(p[0], p[1] + s * 1.25); g.stroke(); }

/** Шар: полосатый, катится — полосы сходятся к оси вращения и уходят вниз; yaw — наклон оси в повороте. */
function ball(g, x, y, r, roll, yaw) {
  const c = K.neon ? ['#ff4ff0', '#7a1590'] : ['#d65ada', '#8f2a96']; if (K.neon) { const h = g.createRadialGradient(x, y, r * .8, x, y, r * 1.7); h.addColorStop(0, 'rgba(255,70,240,.45)'); h.addColorStop(1, 'rgba(255,70,240,0)'); g.fillStyle = h; g.fillRect(x - r * 2, y - r * 2, r * 4, r * 4); }
  g.save(); g.translate(x, y); g.rotate(yaw); g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = c[1]; g.fill(); g.save(); g.clip(); g.fillStyle = c[0]; const n = 5, q = Math.PI / n; for (let i = 0; i < n; i++) { let a = (roll + i * 2 * q) % (2 * Math.PI) - Math.PI, b = a + q; a = Math.max(a, -Math.PI / 2); b = Math.min(b, Math.PI / 2); if (a >= b) continue; const y1 = r * Math.sin(a), y2 = r * Math.sin(b); g.beginPath(); g.ellipse(0, 0, r, Math.abs(y1), 0, Math.PI, y1 < 0 ? 2 * Math.PI : 0, y1 >= 0); g.ellipse(0, 0, r, Math.abs(y2), 0, 0, y2 < 0 ? Math.PI : Math.PI, y2 < 0); g.fill(); }
  g.rotate(-yaw); const s = g.createRadialGradient(-r * .3, -r * .45, r * .1, 0, 0, r * 1.05); s.addColorStop(0, 'rgba(255,255,255,.5)'); s.addColorStop(.35, 'rgba(255,255,255,.06)'); s.addColorStop(.7, 'rgba(60,0,80,.1)'); s.addColorStop(1, 'rgba(40,0,60,.6)'); g.fillStyle = s; g.fillRect(-r, -r, 2 * r, 2 * r); g.beginPath(); g.ellipse(-r * .28, -r * .58, r * .34, r * .15, -.35, 0, 7); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill(); g.restore(); g.restore();
}
function world(g, t) {
  const live = !S.dead, zb = S.z, list = [...S.obs.map(o => [o.z, box, o]), ...S.gems.filter(e => !e.got).map(e => [e.z, gem, e])].filter(q => q[0] < cam.z + FAR && q[0] + (q[2].d || 0) > cam.z + .5).sort((a, b) => b[0] - a[0]); sky(g, A.W, A.H);
  for (let i = 0; i + 1 < BANDS.length; i++) {
    const far = BANDS[i], near = BANDS[i + 1], a = cam.z + near, b = cam.z + far; band(g, near, far); for (const p of S.pits) if (p.z < b && (p.z >= a || !near)) pit(g, p); const nearest = !near;
    const mine = list.filter(q => q[0] < b && (q[0] >= a || nearest)), front = q => q[0] + (q[2].d || 0) / 2 < zb; for (const q of mine) if (!nearest || !front(q)) q[1](g, q[2], t); if (nearest) { me(g, t, live); for (const q of mine) if (front(q)) { g.globalAlpha = Math.max(0, Math.min(1, 1 - (zb - q[0] - (q[2].d || 0) - .3) / 2)); q[1](g, q[2], t); } g.globalAlpha = 1; }      // пройденное тает и не закрывает дорогу
  }
}
function me(g, t, live) {
  const T = trail.filter(p => p.z > cam.z + .4); if (T.length > 1) { const up = [], dn = [], w = .4; for (const p of T) { up.push(px(p.x - w, p.y + .03, p.z)); dn.push(px(p.x + w, p.y + .03, p.z)); } const gr = g.createLinearGradient(0, up[up.length - 1][1], 0, up[0][1]); gr.addColorStop(0, K.neon ? 'rgba(255,70,240,.55)' : 'rgba(192,63,196,.42)'); gr.addColorStop(1, 'rgba(192,63,196,0)'); g.beginPath(); up.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); dn.reverse().forEach(p => g.lineTo(p[0], p[1])); g.closePath(); g.fillStyle = gr; g.fill(); }
  if (S.dead !== 'hit') { const p = px(S.x, S.y + Run.R, S.z), r = F * Run.R / p[2]; if (live && !Run.pitAt(S, S.x, S.z)) { const s = px(S.x, 0, S.z), k = Math.max(.35, 1 - S.y * .3); g.fillStyle = `rgba(20,0,40,${.36 * k})`; g.beginPath(); g.ellipse(s[0], s[1], r * k, r * .34 * k, 0, 0, 7); g.fill(); } if (r > .5) ball(g, p[0], p[1], r, S.roll, Math.max(-.6, Math.min(.6, (S.vx || 0) * .045))); }
  for (const e of fx) { const p = px(e.x, Math.max(e.y, e.floor ? .05 : -99), e.z), k = 1 - e.t / e.T; g.globalAlpha = Math.min(1, k * 1.6); g.fillStyle = e.c; g.beginPath(); if (e.s) { K.text(g, e.s, p[0], p[1], Math.max(13, F * .42 / p[2]), e.c, 'center', 800); } else { g.arc(p[0], p[1], F * e.r * (.4 + .6 * k) / p[2], 0, 7); g.fill(); } } g.globalAlpha = 1;
}
/* ── Ход партии ── */
const bit = (x, y, z, c, v, r) => ({ x, y, z, vx: (Math.random() - .5) * v, vy: Math.random() * v * .7, vz: (Math.random() - .3) * v, c, r: r * (.5 + Math.random() * .6), t: 0, T: .5 + Math.random() * .5, floor: true });
function events() {
  for (const e of S.ev) {
    if (e.k === 'jump') { K.tone(330, .16, 'triangle', .14, 620); K.buzz(8); } else if (e.k === 'land') { K.noise(.08, 380, .2); for (let i = 0; i < 6; i++) fx.push(bit(S.x, S.y + .05, S.z, K.neon ? '#ff9af6' : '#fff', 4, .06)); }
    else if (e.k === 'gem') { streak = streakT > 0 ? Math.min(12, streak + 1) : 0; streakT = .7; K.tone(620 * 2 ** (streak / 12), .13, 'triangle', .15); K.buzz(5); for (let i = 0; i < 6; i++) fx.push(bit(e.e.x, e.e.y, e.e.z, '#7dffd0', 5, .07)); }
    else if (e.k === 'rub') { K.noise(.1, 1600, .14); K.buzz(14); for (let i = 0; i < 5; i++) fx.push(bit(e.x, e.y, S.z, '#fff', 4, .05)); }
    else if (e.k === 'dead') { shake = .35; over = 0; K.buzz(80); if (S.dead === 'hit') { K.noise(.45, 500, .4); K.tone(160, .35, 'sawtooth', .1, 50); for (let i = 0; i < 34; i++) fx.push(bit(S.x, S.y + Run.R, S.z - .3, i % 3 ? '#d65ada' : i % 2 ? '#ffd0ff' : '#8f2a96', 9, .16)); } else K.tone(420, .7, 'sine', .16, 70); const n = Run.score(S); K.score(n); K.finish({ score: n, win: null, title: S.dead === 'hit' ? 'Шар разбился' : 'Шар упал', mode: 'play', label: 'Бег шара', sub: '', stats: [['метров', Math.floor(S.z)], ['кристаллов', S.got]], delay: 1000 }); }
  }
  S.ev.length = 0;
}
function go() { if (wait) { wait = false; ease = .2; K.tip(''); } }
const hop = () => { if (!S || S.dead) return; go(); Run.jump(S); };
function step(dt) {
  if (wait || !S) return; ease = Math.min(1, ease + dt / .8); acc += ease; if (acc < 1) return; acc -= 1; if (keys) { kv = Math.min(13, Math.max(kv, 5) + 45 * dt); S.tx = S.x + keys * kv * .14; } else kv = 0;
  if (streakT > 0) streakT -= dt; if (fin) { fin.y += (fin.ty - fin.y) * dt * 5; } Run.step(S, dt, K.rnd); events(); if (S.dead) return; const n = Run.score(S); if (n !== shown) { shown = n; K.score(n); } if (S.z >= mark + 500) { mark += 500; K.tip(`${mark} метров`, 1100); K.tone('ok'); }
  if (told < 1 && S.z < 400) { const v = Run.speed(S.z) * 1.5, p = S.pits.find(q => q.z > S.z && q.x0 === -Run.W && q.x1 === Run.W) || null, o = S.obs.find(q => q.h < 1 && q.z > S.z), z = Math.min(p ? p.z : 1e9, o ? o.z : 1e9); if (z - S.z < v) { told = 1; K.tip('Прыжок: взмах вверх, короткое касание или пробел', 1800); } }
}
function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - last)); last = t; if (K.on && K.paused()) { ease = 0; fin = null; } if (S.dead) { over += dt; if (S.dead === 'fall') { S.vy -= Run.G * dt; S.y += S.vy * dt; S.z += Run.speed(S.z) * dt * .5; S.roll += dt * 9; } } else if (wait) S.roll += dt * 1.2;
  shake = Math.max(0, shake - dt); const f = 1 - Math.exp(-dt * 9); cam.x += (S.x * .74 - cam.x) * f; cam.y += (CH + Math.max(0, S.y) * .32 - cam.y) * f; if (S.dead !== 'fall' || over < .1) cam.z = S.z - DIST; aim(); palette(S.z); for (const e of fx) { e.t += dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; if (e.floor) { e.vy -= 16 * dt; if (e.y < .05 && e.vy < 0) e.vy *= -.4; } } fx = fx.filter(e => e.t < e.T);
  if (!S.dead) { trail.push({ x: S.x, y: Math.max(0, S.y), z: S.z }); while (trail.length > 2 && trail[1].z < cam.z - .2 || trail.length > 90) trail.shift(); } g.save(); if (shake && !K.calm) g.translate(Math.sin(shake * 90) * shake * 22, Math.cos(shake * 70) * shake * 12); world(g, t); g.restore();
}

const K = KuGame({
  id: 'ballrun', title: 'Бег шара', sub: 'Мчитесь по дороге, обходите преграды и прыгайте', color: '#c03fc4', heroText: '#fff',
  rules: '<p>Шар катится сам и понемногу ускоряется. Ведите пальцем влево и вправо в любом месте экрана — шар движется за ним. Взмах вверх или короткое касание — прыжок.</p><ul><li>В кубы и стены врезаться нельзя. Скользнуть по ним боком можно.</li><li>Низкие жёлтые барьеры и провалы перепрыгивайте.</li><li>Голубые блоки ездят поперёк дороги.</li></ul><p>Каждый метр — очко, каждый кристалл — ещё 5.</p>', keys: 'С клавиатуры: ← и → или A и D — вести шар, пробел или ↑ — прыжок, P — пауза. Мышью: ведите её влево-вправо, нажатие — прыжок.',
  modes: [{ v: 'play', title: 'Играть', sub: K => K.best('play') ? `рекорд: ${K.best('play')}` : 'как далеко докатитесь?' }],
  duel: { secs: 90, retry: true },
  start(mode, o) {
    S = o.load ? Run.load(o.load, K.rnd) : Run.make(o.seed || K.seed(), K.rnd); wait = !K.race; ease = K.race ? 1 : .2; acc = 0; cam = { x: S.x * .74, y: CH, z: S.z - DIST }; fx = []; trail = []; over = shake = streak = streakT = 0; fin = hx = null; keys = kv = 0; told = o.again ? 1 : 0; mark = Math.floor(S.z / 500) * 500; shown = Run.score(S); K.score(shown);
    if (!o.again) K.tip(o.load ? 'Ведите пальцем, чтобы катиться дальше' : 'Ведите пальцем влево и вправо. Взмах вверх — прыжок', 4500);
  },
  save() { if (!S || S.dead || S.z < 30) return null; const { ev, vx, rub, ...s } = S; return JSON.parse(JSON.stringify(s)); },
  step, draw, layout,
  down(x, y, id) { if (!S || S.dead) return; if (fin && fin.id !== id) return hop(); go(); fin = { id, x, y, ty: y, x0: x, y0: y, t: performance.now(), far: 0 }; },
  move(x, y, id) {
    if (!fin) { fin = { id, x, y, ty: y, x0: x, y0: y, t: 0, far: 99 }; return; } if (fin.id !== id || !S || S.dead) return; steer(x - fin.x); fin.x = x; fin.ty = y; fin.far = Math.max(fin.far, Math.hypot(x - fin.x0, y - fin.y0)); if (y > fin.y) fin.y = y; if (fin.y - y > 30) { fin.y = y; fin.far = 99; hop(); }
  },
  up(x, y, id, off) { if (!fin || fin.id !== id) return; const f = fin; fin = null; hx = x; if (!off && f.far < 12 && performance.now() - f.t < 230) hop(); },
  hover(x) { if (S && !S.dead && !wait && hx !== null && Math.abs(x - hx) < 150) steer(x - hx); hx = x; },
  key(c) { const d = c === 'ArrowLeft' || c === 'KeyA' ? -1 : c === 'ArrowRight' || c === 'KeyD' ? 1 : 0; if (d) { go(); keys = d; return true; } if (c === 'Space' || c === 'ArrowUp' || c === 'KeyW' || c === 'Enter') { hop(); return true; } return false; },
  keyup(c) { if ((c === 'ArrowLeft' || c === 'KeyA') && keys < 0 || (c === 'ArrowRight' || c === 'KeyD') && keys > 0) { keys = 0; if (S) S.tx = S.x; } },
  hero(g, w, h, t, Z) {
    const keep = [S, A, F, CX, HY, cam, trail, fx], z = t * 9; if (!heroRoad) { heroRoad = Run.make(11, K.rnd); heroRoad.obs = heroRoad.pits = heroRoad.gems = []; } S = { ...heroRoad, z, x: Math.sin(t * 1.1) * 1.7, vx: Math.cos(t * 1.1) * 1.9, roll: z * 2, t };
    S.obs = []; S.gems = []; for (let i = Math.floor(z / 14); i < z / 14 + 6; i++) { const x = Math.sin(i * 14 / 9 * 1.1) * 1.7; S.obs.push({ x: x > 0 ? x - 2.7 : x + 2.7, z: i * 14, w: 1.3, h: 1.3, d: 1.3, mv: null }); for (let j = 1; j < 4; j++) { const q = i * 14 + j * 3.4; S.gems.push({ x: Math.sin(q / 9 * 1.1) * 1.7, y: .5, z: q, got: q < z + .3 }); } }
    A = { W: w, H: h }; F = Math.min(w * .62, h * .75, Math.max(150, Math.min(Z.h * .95, Z.w))); CX = Z.x + Z.w / 2; const by = Z.y + Z.h * (Z.h < 90 ? .95 : .8); HY = by - F * CH / DIST * .84; cam = { x: S.x * .5, y: CH, z: z - DIST }; aim(); palette(z); trail = []; for (let i = 24; i >= 0; i--) { const q = z - i * .18; trail.push({ x: Math.sin(q / 9 * 1.1) * 1.7, y: 0, z: q }); } fx = []; world(g, t); if (!K.neon && !K.dark) { const v = g.createLinearGradient(0, 0, 0, h * .5); v.addColorStop(0, 'rgba(70,20,110,.62)'); v.addColorStop(1, 'rgba(70,20,110,0)'); g.fillStyle = v; g.fillRect(0, 0, w, h * .5); } [S, A, F, CX, HY, cam, trail, fx] = keep;
  }
});
let heroRoad = null;
function steer(dx) { go(); const k = 1.3 * DIST / F; S.tx = Math.max(-Run.W, Math.min(Run.W, S.tx + dx * k)); }
K.ready();
