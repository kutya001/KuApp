'use strict';
/* Башня: блок ездит над башней, нажатие ставит его, выступающее отрезается. Размеры в «шагах»: первый блок 1×1, высота .22.
 * T: { b: [{ x, z, w, d }] — блоки снизу вверх (центр и размеры), cur — едущий, chips — отрезанные, combo — точных подряд }. */
const H = .22, SWING = 1.5, EPS = .035;
let T = null, cam = 0, shake = 0, rings = [], U = 100, CX = 0, CY = 0, A = null;

const hue = i => (222 + i * 5.5) % 360;
const speed = n => Math.min(3.1, 1.15 + n * .028);
function nextBlock() {
  const n = T.b.length, p = T.b[n - 1], ax = n % 2 ? 'x' : 'z', from = T.r() < .5 ? -1 : 1;
  T.cur = { x: p.x, z: p.z, w: p.w, d: p.d, ax, dir: -from }; T.cur[ax] = p[ax] + from * SWING;
}
/** Поставить едущий блок. */
function drop() {
  const c = T.cur, p = T.b[T.b.length - 1]; if (!c) return; const ax = c.ax, sz = ax === 'x' ? 'w' : 'd', off = c[ax] - p[ax], over = p[sz] - Math.abs(off), y = T.b.length; T.cur = null;
  if (over <= 0) { T.chips.push({ x: c.x, z: c.z, w: c.w, d: c.d, y, vy: 0, vx: ax === 'x' ? Math.sign(off) * .5 : 0, vz: ax === 'z' ? Math.sign(off) * .5 : 0, a: 0, i: y }); K.noise(.4, 300, .3); K.buzz(60); return end(); }
  if (Math.abs(off) <= EPS) {                                    // точно: не режем, каждый третий подряд — блок чуть больше
    T.combo++; T.exact++; const nb = { x: p.x, z: p.z, w: p.w, d: p.d }; if (T.combo >= 3) { nb.w = Math.min(1, nb.w + .06); nb.d = Math.min(1, nb.d + .06); }
    T.b.push(nb); rings.push({ y, w: nb.w, d: nb.d, x: nb.x, z: nb.z, t: 0 }); K.tone(420 * 2 ** (Math.min(12, T.combo) / 12), .22, 'triangle', .2); K.buzz([8, 20, 8]); K.tip(T.combo > 1 ? `Точно ×${T.combo}` : 'Точно!', 700);
  } else {
    T.combo = 0; const nb = { x: p.x, z: p.z, w: p.w, d: p.d }; nb[sz] = over; nb[ax] = p[ax] + off / 2; const cut = { x: nb.x, z: nb.z, w: nb.w, d: nb.d, y, vy: 0, vx: 0, vz: 0, a: 0, i: y };
    cut[sz] = Math.abs(off); cut[ax] = p[ax] + Math.sign(off) * (p[sz] + Math.abs(off)) / 2; cut[ax === 'x' ? 'vx' : 'vz'] = Math.sign(off) * .7; T.chips.push(cut); T.b.push(nb); shake = .12; K.noise(.12, 500, .25); K.tone(180, .1, 'sine', .15); K.buzz(12);
  }
  K.score(T.b.length - 1, K.race ? undefined : 'этажей'); nextBlock();
}
function end() { const n = T.b.length - 1; K.finish({ score: n, win: null, title: n ? 'Башня готова' : 'Мимо', big: n, sub: 'этажей', mode: 'play', label: 'Башня', stats: [['точных', T.exact]], delay: 900 }); }

function layout(a) { A = a; U = Math.min(a.w / 2.7, a.h / 3.3, 210); CX = a.x + a.w / 2; CY = a.y + a.h * .66; }
const px = (x, y, z) => [CX + (x - z) * U * .86, CY + (x + z) * U * .5 - (y - cam) * H * U * 1.15];
function poly(g, pts, c) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fillStyle = c; g.fill(); }
function box(g, b, y, i, alpha) {
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, h = hue(i), s = K.neon ? 95 : 62, q = K.neon ? -6 : 0; g.globalAlpha = alpha == null ? 1 : alpha;
  poly(g, [px(x0, y, z1), px(x1, y, z1), px(x1, y + 1, z1), px(x0, y + 1, z1)], `hsl(${h} ${s}% ${50 + q}%)`);
  poly(g, [px(x1, y, z0), px(x1, y, z1), px(x1, y + 1, z1), px(x1, y + 1, z0)], `hsl(${h} ${s}% ${39 + q}%)`);
  const top = [px(x0, y + 1, z0), px(x1, y + 1, z0), px(x1, y + 1, z1), px(x0, y + 1, z1)]; poly(g, top, `hsl(${h} ${s + 6}% ${66 + q}%)`);
  if (K.neon) { g.strokeStyle = `hsl(${h} 100% 78%)`; g.lineWidth = 1.6; g.stroke(); }
  g.globalAlpha = 1;
}
/** Небо: с высотой темнеет, появляются звёзды. */
function sky(g, W, Ht, up, t) {
  const h = 235 + up * 1.6, k = Math.min(1, up / 60), l = K.neon ? 9 : 84 - k * 62, gr = g.createLinearGradient(0, 0, 0, Ht); gr.addColorStop(0, `hsl(${h + 100} ${K.neon ? 60 : 56}% ${l}%)`); gr.addColorStop(1, `hsl(${h + 50} ${K.neon ? 60 : 60}% ${K.neon ? 17 : Math.min(90, l + 7)}%)`); g.fillStyle = gr; g.fillRect(0, 0, W, Ht);
  const a = K.neon ? 1 : Math.max(0, k * 1.4 - .4); if (a) { g.fillStyle = '#fff'; for (let i = 0; i < 60; i++) { const x = (i * 97.13 + 13) % 100 / 100 * W, y = ((i * 57.31) % 100 / 100 * Ht * 1.2 + up * 9 * (1 + i % 3)) % Ht; g.globalAlpha = a * (.35 + .5 * Math.abs(Math.sin(t * .8 + i))); g.fillRect(x, y, 1 + i % 2, 1 + i % 2); } g.globalAlpha = 1; }
}
function tower(g, t) {
  const n = T.b.length, lo = Math.max(0, Math.floor(cam) - 14);
  for (let i = lo; i < n; i++) box(g, T.b[i], i, i, i < lo + 5 && lo ? (i - lo + 1) / 6 : 1);
  for (const r of rings) { const k = r.t / .6, e = 1 + k * .5, w = r.w / 2 * e, d = r.d / 2 * e, p = [px(r.x - w, r.y + 1, r.z - d), px(r.x + w, r.y + 1, r.z - d), px(r.x + w, r.y + 1, r.z + d), px(r.x - w, r.y + 1, r.z + d)]; g.globalAlpha = 1 - k; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.closePath(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); g.globalAlpha = 1; }
  if (T.cur) box(g, T.cur, n, n); for (const c of T.chips) box(g, c, c.y, c.i, Math.max(0, 1 - c.a));
}

const K = KuGame({
  id: 'tower', title: 'Башня', sub: 'Ставьте блоки ровно и стройте как можно выше', color: '#6f7bf0', heroText: '#24305e',
  rules: '<p>Блок ездит над башней. Нажмите в любом месте — он встанет. Всё, что выступает за край, отваливается, и следующий блок будет меньше.</p><p>Поставили точно — блок не уменьшается. С третьего точного подряд он ещё и подрастает.</p><p>Промахнулись мимо башни — игра закончена. Чем выше, тем быстрее.</p>', keys: 'С клавиатуры: пробел ставит блок, P — пауза.',
  modes: [{ v: 'play', title: 'Играть', sub: K => K.best('play') ? `рекорд: ${K.best('play')} этажей` : 'сколько этажей получится?' }],
  duel: { secs: 90, retry: true },
  start(mode, o) {
    if (o.load) { const s = o.load; T = { b: s.b, chips: [], combo: s.combo | 0, exact: s.exact | 0, r: K.rnd(K.seed()) }; if (!Array.isArray(s.b) || !s.b.length || s.b.some(q => ![q.x, q.z, q.w, q.d].every(Number.isFinite))) throw new Error('Испорченная башня'); }
    else T = { b: [{ x: 0, z: 0, w: 1, d: 1 }], chips: [], combo: 0, exact: 0, r: K.rnd(o.seed || K.seed()) };
    cam = T.b.length - 1; rings = []; shake = 0; nextBlock(); K.score(T.b.length - 1, K.race ? undefined : 'этажей'); if (T.b.length < 2 && !o.again) K.tip('Нажмите, когда блок окажется над башней');
  },
  save: () => T && T.b.length > 1 ? { b: T.b.map(q => ({ x: +q.x.toFixed(4), z: +q.z.toFixed(4), w: +q.w.toFixed(4), d: +q.d.toFixed(4) })), combo: T.combo, exact: T.exact } : null,
  step(dt) { const c = T.cur; if (c) { const p = T.b[T.b.length - 1]; c[c.ax] += c.dir * speed(T.b.length) * dt; if (Math.abs(c[c.ax] - p[c.ax]) > SWING) c.dir = -Math.sign(c[c.ax] - p[c.ax]); } },
  layout, down: drop, key: (code, e) => code === 'Space' || code === 'Enter' ? (e.repeat || drop(), true) : false,
  draw(g, t) {
    const dt = Math.min(.05, Math.max(0, t - (T.t || t))); T.t = t; cam += (T.b.length - 1 - cam) * Math.min(1, dt * 5); shake = Math.max(0, shake - dt);
    for (const c of T.chips) { c.vy -= 26 * dt; c.y += c.vy * dt; c.x += c.vx * dt; c.z += c.vz * dt; c.a += dt * 1.1; } T.chips = T.chips.filter(c => c.a < 1); for (const r of rings) r.t += dt; rings = rings.filter(r => r.t < .6);
    sky(g, A.W, A.H, cam, t); if (shake && !K.calm) g.translate(0, Math.sin(shake * 90) * shake * 26); tower(g, t);
  },
  hero(g, w, h, t, Z) {
    const keep = [T, cam, U, CX, CY, rings]; sky(g, w, h, 6, t); U = Math.min(Z.w / 2.9, h > w ? Z.h / 2.1 : Z.h / 2.6, 190); CX = Z.x + Z.w / 2; CY = Z.y + U * .95; cam = 9; rings = [];
    T = { b: [], chips: [], cur: null }; for (let i = 0; i < 9; i++) T.b.push({ x: Math.sin(i * 1.7) * .09, z: Math.cos(i * 2.3) * .09, w: 1 - i * .035, d: 1 - i * .03 }); const q = T.b[8]; T.cur = { x: q.x + Math.sin(t * 1.3) * .8, z: q.z, w: q.w, d: q.d, ax: 'x' }; tower(g, t); [T, cam, U, CX, CY, rings] = keep;
  }
});
K.ready();
