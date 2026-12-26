'use strict';
/* ═══ Палитры и рисование ═══
 * Цвета — из набора ku-arcade. Цвет змейки в темах не совпадает с цветами бонусов
 * (жёлтый, синий, оранжевый, фиолетовый), чтобы бонус не терялся рядом с телом. */
const THEMES = {
  classic: { tint: 'rgba(4,6,22,.55)', wall: '#5b8cff', snake: '#51f58b', food: '#ff5d7d' },
  ice:     { tint: 'rgba(2,12,32,.6)',  wall: '#00e5ff', snake: '#eef2ff', food: '#ff4dd2' },
  cyber:   { tint: 'rgba(12,4,30,.6)',  wall: '#c77dff', snake: '#00e5ff', food: '#ff4dd2' },
  fire:    { tint: 'rgba(26,6,14,.6)',  wall: '#ff5d7d', snake: '#51f58b', food: '#00e5ff' },
  neon:    { tint: 'rgba(16,4,28,.6)',  wall: '#ff4dd2', snake: '#00e5ff', food: '#51f58b' },
  void:    { tint: 'rgba(0,0,8,.72)',   wall: '#ff5d7d', snake: '#eef2ff', food: '#00e5ff' },
  vs:      { tint: 'rgba(4,6,22,.55)', wall: '#5b8cff', snake: '#51f58b', food: '#00e5ff', ai: '#ff4dd2' }
};
const MODE_THEME = { classic: 'classic', endless: 'cyber', timed: 'neon', vs: 'vs' };
/* Оригинальная графика: дневные поляны (a, b — клетки шахматки, page — фон экрана) и ЖК-экран старого телефона */
const LAWNS = {
  classic: { a: '#a9d65a', b: '#9ecb4e', wall: '#a8733f', snake: '#2c8a43', food: '#e0352b', page: '#47772f' },
  ice:     { a: '#ecf5fb', b: '#dceaf5', wall: '#6fa6cd', snake: '#23935a', food: '#d9302c', page: '#3a6b90' },
  cyber:   { a: '#c9e0a0', b: '#bdd693', wall: '#8a75b5', snake: '#1d8069', food: '#d8324a', page: '#64548c' },
  fire:    { a: '#f1d99d', b: '#e9ce8d', wall: '#bd5c3a', snake: '#338537', food: '#c9243f', page: '#935128' },
  neon:    { a: '#dcc763', b: '#d1bb58', wall: '#85563a', snake: '#25754a', food: '#c4262e', page: '#765426' },
  void:    { a: '#6aa45d', b: '#619a55', wall: '#7b818a', snake: '#f3e6ae', food: '#f0483a', page: '#2f5036' },
  vs:      { a: '#a9d65a', b: '#9ecb4e', wall: '#949aa3', snake: '#2c8a43', food: '#e0352b', page: '#47772f', ai: '#d6407e' }
};
const INK = '#27300f', LCD = '#a9bd4e', LCD2 = '#9fb345';
const PHONE = { wall: INK, snake: INK, food: INK, ai: INK, page: '#2c3f5e' };
const BONUSES = {
  neon: { gold: '#ffd60a', slow: '#5b8cff', shrink: '#ff9f43', ghost: '#c77dff', bug: '#ffd60a' },
  lawn: { gold: '#f5b800', slow: '#2f6be0', shrink: '#e56a12', ghost: '#8a49cc', bug: '#d3261f' },
  lcd: { gold: INK, slow: INK, shrink: INK, ghost: INK, bug: INK }
};
const BONUS = Object.assign({}, BONUSES.neon);
const BOARD_RGB = [7, 11, 36];   // --bg1: в него «остывает» хвост змейки

function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgba(h, a) { return `rgba(${hexRgb(h).join(',')},${a})`; }
function mixRgb(a, b, t) { return [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t)); }
function shade(h, p) { const t = p < 0 ? 0 : 255, q = Math.abs(p); return `rgb(${hexRgb(h).map(v => Math.round((t - v) * q + v)).join(',')})`; }
function rrPath(g, x, y, w, h, r) {   // скруглённый прямоугольник (без ctx.roundRect — его нет в старых Safari)
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function rr(g, x, y, w, h, r) { g.beginPath(); rrPath(g, x, y, w, h, r); }
const CALM = matchMedia('(prefers-reduced-motion:reduce)').matches;
const backOut = k => { k -= 1; return 1 + 2.7 * k * k * k + 1.7 * k * k; };
function starPath(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .46 : r; g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
  g.closePath();
}
function ghostPath(g, cx, cy, r) {
  const w = r * .78, top = cy - r * .12, bot = cy + r * .86, step = 2 * w / 3;
  g.beginPath();
  g.arc(cx, top, w, Math.PI, 0);
  g.lineTo(cx + w, bot);
  for (let i = 0; i < 3; i++) { const x0 = cx + w - i * step; g.quadraticCurveTo(x0 - step / 2, bot - r * .34, x0 - step, bot); }
  g.closePath();
}

/* ── Частицы (движение по времени, а не по кадрам) ── */
class Particle {
  constructor(x, y, color, speed) {
    this.x = x; this.y = y; this.color = color;
    const a = Math.random() * Math.PI * 2, s = Math.random() * speed + 0.5;
    this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s;
    this.life = 1; this.decay = Math.random() * 0.03 + 0.015; this.size = Math.random() * 4 + 2;
  }
  update(k) {                       // k — сколько «кадров 60 Гц» прошло
    this.x += this.vx * k; this.y += this.vy * k;
    const f = Math.pow(0.97, k); this.vx *= f; this.vy *= f;
    this.life -= this.decay * k;
  }
  draw(g) {
    const a = Math.max(0, this.life);
    g.globalAlpha = a; g.fillStyle = this.color;
    g.beginPath(); g.arc(this.x, this.y, this.size * a, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
  }
}

/* ═══ Отрисовка поля ═══ */
const R = {
  cv: $('c'), ctx: $('c').getContext('2d'), bg: document.createElement('canvas'), tmp: document.createElement('canvas'), bgDirty: true,
  cell: 16, dpr: 1, Wpx: 0, Hpx: 0, theme: THEMES.classic,
  look3: 'neon',                        // neon | lawn (поляна) | lcd (экран телефона)
  parts: [], floats: [], rings: [], shake: 0, anim: 0, seen: new WeakMap(), look: new WeakMap(),
  reset() { this.parts = []; this.floats = []; this.rings = []; this.shake = 0; this.bgDirty = true; this.look = new WeakMap(); },
  // вид и цвета поля — по графике, настройке и режиму; вызывается в начале партии и при смене вида
  pick(G) {
    const L = P.settings.look, m = G.mode, key = m === 'campaign' ? G.lvl.theme : MODE_THEME[m];
    const v = this.look3 = KuTheme.art() === 'neon' ? 'neon' : L === 'auto' ? (m === 'classic' ? 'lcd' : 'lawn') : L;
    this.theme = v === 'lcd' ? PHONE : (v === 'lawn' ? LAWNS : THEMES)[key] || THEMES.classic;
    Object.assign(BONUS, BONUSES[v]); this.bgDirty = true;
    const d = document.documentElement; if (v === 'neon') { delete d.dataset.look; return; }
    d.dataset.look = v; $('screen-game').style.setProperty('--page', this.theme.page);
  },
  ring(c, color) { const C = this.cell, [x, y] = this.xy(c); this.rings.push({ x: x * C + C / 2, y: y * C + C / 2, color, t: 0 }); },
  // съеденное видно бугорком, который бежит по телу к хвосту
  gulp(s) { const l = this.look.get(s); if (l && l.gulps.length < 6) l.gulps.push(0); },
  // Размер поля в клетках фиксирован на всю партию; при ресайзе/повороте меняется только размер клетки
  resize() {
    const G = UI.G;
    if (!G) return;
    const st = $('stage'), w = st.clientWidth - 16, h = st.clientHeight - 16;   // 16 = рамка .ku-board
    if (w <= 0 || h <= 0) return;
    const cell = Math.max(6, Math.min(34, Math.floor(Math.min(w / G.W, h / G.H))));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = G.W * cell, H = G.H * cell;
    if (cell === this.cell && dpr === this.dpr && W === this.Wpx && this.cv.width === Math.round(W * dpr)) return;
    this.cell = cell; this.dpr = dpr; this.Wpx = W; this.Hpx = H;
    this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.bgDirty = true;
  },
  xy(c) { const W = UI.G.W; return [c % W, (c / W) | 0]; },
  // точка между соседними клетками from → to (доля a), с учётом перехода через край
  lerp(from, to, a) {
    const [fx, fy] = this.xy(from), [tx, ty] = this.xy(to);
    let dx = tx - fx, dy = ty - fy;
    if (dx > 1) dx = -1; else if (dx < -1) dx = 1;
    if (dy > 1) dy = -1; else if (dy < -1) dy = 1;
    return [fx + dx * a, fy + dy * a];
  },
  // нарисовать в клетке (x, y) и, если она частично за краем, — её «сквозную» копию с другой стороны
  at(x, y, fn) {
    const G = UI.G;
    fn(x, y);
    if (x < 0) fn(x + G.W, y); else if (x > G.W - 1) fn(x - G.W, y);
    if (y < 0) fn(x, y + G.H); else if (y > G.H - 1) fn(x, y - G.H);
  },
  burst(c, color, n, speed) {
    const C = this.cell, [x, y] = this.xy(c), k = C / 18;
    for (let i = 0; i < n && this.parts.length < 500; i++) this.parts.push(new Particle(x * C + C / 2, y * C + C / 2, color, speed * k));
  },
  float(c, text, color) { const C = this.cell, [x, y] = this.xy(c); this.floats.push({ x: x * C + C / 2, y: y * C, text, color, t: 0 }); },
  update(dt) {
    const k = dt / 16.667;
    this.anim += dt;
    for (const s of UI.G.snakes) this.animate(s, dt);
    if (this.shake > 0) { this.shake *= Math.pow(0.92, k); if (this.shake < 0.3) this.shake = 0; }
    if (this.parts.length) { this.parts.forEach(p => p.update(k)); this.parts = this.parts.filter(p => p.life > 0); }
    if (this.rings.length) { this.rings.forEach(r => { r.t += dt; }); this.rings = this.rings.filter(r => r.t < 420); }
    if (this.floats.length) { this.floats.forEach(f => { f.t += dt; }); this.floats = this.floats.filter(f => f.t < 900); }
  },
  busy() { return this.parts.length || this.rings.length || this.floats.length || this.shake; },

  renderBg() {
    const G = UI.G, C = this.cell, W = this.Wpx, H = this.Hpx, b = this.bg, t = this.theme;
    b.width = this.cv.width; b.height = this.cv.height;
    const g = b.getContext('2d');
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.look3 !== 'neon') { this.renderDay(g); this.bgDirty = false; return; }
    g.fillStyle = t.tint; g.fillRect(0, 0, W, H);
    // мягкий свет в центре поля цветом темы
    const lg = g.createRadialGradient(W / 2, H * .45, 0, W / 2, H * .45, Math.max(W, H) * .62);
    lg.addColorStop(0, rgba(t.wall, .13)); lg.addColorStop(1, rgba(t.wall, 0));
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    if (P.settings.grid) {            // шахматка: светлые клетки с кромкой сверху
      for (const odd of [0, 1]) {
        g.fillStyle = odd ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.016)';
        g.beginPath();
        for (let y = 0; y < G.H; y++) for (let x = 0; x < G.W; x++) if ((x + y) % 2 === odd && !G.walls[y * G.W + x]) rrPath(g, x * C + .5, y * C + .5, C - 1, C - 1, C * .16);
        g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,.07)';
      for (let i = 0; i < G.N; i++) if ((i * 7919 + 13) % 11 === 0 && !G.walls[i]) {   // редкие искорки, всегда на одних местах
        const x = i % G.W, y = (i / G.W) | 0;
        g.beginPath(); g.arc((x + .2 + (i * 31 % 60) / 100) * C, (y + .2 + (i * 17 % 60) / 100) * C, Math.max(.5, C * .035), 0, 7); g.fill();
      }
    }
    this.renderWalls(g);
    // сквозные края — пунктир там, где можно пройти на другую сторону
    g.strokeStyle = 'rgba(0,229,255,.42)'; g.lineWidth = Math.max(1.5, C * .1); g.lineCap = 'round';
    g.beginPath();
    const seg = (x1, y1, x2, y2) => { g.moveTo(x1, y1); g.lineTo(x2, y2); };
    const e = Math.max(1, C * .06);
    for (let x = 0; x < G.W; x++) if (!G.walls[x] && !G.walls[(G.H - 1) * G.W + x]) {
      seg(x * C + C * .3, e, x * C + C * .7, e); seg(x * C + C * .3, H - e, x * C + C * .7, H - e);
    }
    for (let y = 0; y < G.H; y++) if (!G.walls[y * G.W] && !G.walls[y * G.W + G.W - 1]) {
      seg(e, y * C + C * .3, e, y * C + C * .7); seg(W - e, y * C + C * .3, W - e, y * C + C * .7);
    }
    g.stroke();
    this.bgDirty = false;
  },
  renderDay(g) {
    const G = UI.G, C = this.cell, W = this.Wpx, H = this.Hpx, t = this.theme, lcd = this.look3 === 'lcd', free = i => !G.walls[i];
    g.fillStyle = lcd ? LCD : t.a; g.fillRect(0, 0, W, H);
    if (P.settings.grid) { g.fillStyle = lcd ? LCD2 : t.b; for (let y = 0; y < G.H; y++) for (let x = 0; x < G.W; x++) if ((x + y) % 2) lcd ? g.fillRect(x * C + .5, y * C + .5, C - 1, C - 1) : g.fillRect(x * C, y * C, C, C); }
    if (lcd) {                        // стены — «пиксели» с просветом
      g.fillStyle = INK; const p = Math.max(1, C * .08), q = C * .3;
      for (let i = 0; i < G.N; i++) if (G.walls[i]) { const x = (i % G.W) * C, y = ((i / G.W) | 0) * C; g.fillRect(x + p, y + p, C - 2 * p, C - 2 * p); g.clearRect(x + q, y + q, C - 2 * q, C - 2 * q); }
      g.globalCompositeOperation = 'destination-over'; g.fillStyle = LCD2; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
    } else {
      for (let i = 0; i < G.N; i++) if (free(i)) {     // кустики травы и цветы — всегда на одних местах
        const h = (i * 7919 + 13) % 97, x = (i % G.W + .5) * C, y = (((i / G.W) | 0) + .6) * C;
        if (h % 9 === 0) { g.strokeStyle = shade(t.b, -.2); g.lineWidth = Math.max(1, C * .06); g.lineCap = 'round'; g.beginPath(); for (const d of [-1, 0, 1]) { g.moveTo(x + d * C * .07, y); g.lineTo(x + d * C * .17, y - C * (d ? .17 : .24)); } g.stroke(); }
        else if (h % 23 === 5) { g.fillStyle = h % 2 ? '#fff' : '#ffe9a8'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.257) * C * .1, y + Math.sin(k * 1.257) * C * .1, C * .07, 0, 7); g.fill(); } g.fillStyle = '#f2b21c'; g.beginPath(); g.arc(x, y, C * .065, 0, 7); g.fill(); }
      }
      this.renderWalls(g);
    }
    g.strokeStyle = lcd ? INK : 'rgba(255,255,255,.95)'; g.lineWidth = Math.max(1.5, C * .12); g.lineCap = lcd ? 'butt' : 'round'; g.beginPath();
    const e = Math.max(1, C * .08), ln = (a, b, c, d) => { g.moveTo(a, b); g.lineTo(c, d); };     // сквозные края
    for (let x = 0; x < G.W; x++) if (free(x) && free((G.H - 1) * G.W + x)) for (const y of [e, H - e]) ln((x + .28) * C, y, (x + .72) * C, y);
    for (let y = 0; y < G.H; y++) if (free(y * G.W) && free(y * G.W + G.W - 1)) for (const x of [e, W - e]) ln(x, (y + .28) * C, x, (y + .72) * C);
    g.stroke();
  },
  // стены — сплошные объёмные перегородки: соседние клетки сливаются, скругляются только наружные углы
  renderWalls(g) {
    const G = UI.G, C = this.cell, col = this.theme.wall, h = Math.max(2, C * .22), r = C * .3, p = Math.max(.5, C * .04);
    const is = (x, y) => x >= 0 && y >= 0 && x < G.W && y < G.H && G.walls[y * G.W + x];
    const cells = []; for (let i = 0; i < G.N; i++) if (G.walls[i]) cells.push([i % G.W, (i / G.W) | 0]);
    if (!cells.length) return;
    const mass = (dy, inset) => {
      g.beginPath();
      for (const [x, y] of cells) {
        const u = is(x, y - 1), d = is(x, y + 1), l = is(x - 1, y), q = is(x + 1, y), i = p + inset;
        const x0 = x * C + (l ? 0 : i), x1 = (x + 1) * C - (q ? 0 : i), y0 = y * C + (u ? 0 : i) + dy, y1 = (y + 1) * C - (d ? 0 : i) + dy, z = Math.max(0, r - inset);
        const a = u || l ? 0 : z, b = u || q ? 0 : z, c = d || q ? 0 : z, e = d || l ? 0 : z;
        g.moveTo(x0 + a, y0); g.lineTo(x1 - b, y0); g.quadraticCurveTo(x1, y0, x1, y0 + b); g.lineTo(x1, y1 - c); g.quadraticCurveTo(x1, y1, x1 - c, y1);
        g.lineTo(x0 + e, y1); g.quadraticCurveTo(x0, y1, x0, y1 - e); g.lineTo(x0, y0 + a); g.quadraticCurveTo(x0, y0, x0 + a, y0); g.closePath();
      }
    };
    g.save(); if (this.look3 === 'neon') { g.shadowColor = rgba(col, .45); g.shadowBlur = Math.min(12, C * .55) * this.dpr; } else { g.save(); g.translate(C * .08, C * .16); g.fillStyle = 'rgba(40,50,20,.28)'; mass(0, 0); g.fill(); g.restore(); }
    g.fillStyle = shade(col, -.62); mass(0, 0); g.fill(); g.restore();
    g.save(); mass(0, 0); g.clip();
    g.fillStyle = shade(col, .5); mass(-h, 0); g.fill();                            // светлая кромка верхней грани
    const tg = g.createLinearGradient(0, 0, 0, this.Hpx); tg.addColorStop(0, shade(col, .06)); tg.addColorStop(1, shade(col, -.2));
    g.fillStyle = tg; mass(-h + Math.max(1, C * .06), C * .06); g.fill();
    g.strokeStyle = rgba('#050816', .3); g.lineWidth = Math.max(1, C * .06); g.beginPath();   // швы между блоками
    for (const [x, y] of cells) { if (is(x + 1, y)) { g.moveTo((x + 1) * C, y * C + C * .12); g.lineTo((x + 1) * C, (y + 1) * C - h); } if (is(x, y + 1)) { g.moveTo(x * C + C * .12, (y + 1) * C - h); g.lineTo((x + 1) * C - C * .12, (y + 1) * C - h); } }
    g.stroke(); g.fillStyle = 'rgba(255,255,255,.26)'; g.beginPath();
    for (const [x, y] of cells) rrPath(g, x * C + C * .2, y * C + (is(x, y - 1) ? -h + C * .16 : C * .14), C * .4, C * .1, C * .05);
    g.fill(); g.restore();
  },

  draw() {
    const G = UI.G, ctx = this.ctx;
    if (!G || !this.Wpx) return;
    const C = this.cell, W = this.Wpx, H = this.Hpx;
    if (this.bgDirty) this.renderBg();
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (this.shake > 0.5 && !CALM) ctx.translate(Math.sin(this.anim * .055) * this.shake * .5, Math.cos(this.anim * .043) * this.shake * .5);
    ctx.drawImage(this.bg, 0, 0, W, H);
    for (const f of G.foods) this.drawFood(f);
    // плавное движение: голова и хвост «доезжают» между клетками за время шага; на паузе змейка замирает там, где была
    const a = P.settings.smooth && (UI.state === 'PLAYING' || UI.state === 'READY' || UI.state === 'PAUSED') ? Math.max(0, Math.min(1, G.acc / SE.interval(G))) : 1;
    for (let i = G.snakes.length - 1; i >= 0; i--) this.drawSnake(G.snakes[i], i, a);
    ctx.restore();
    for (const r of this.rings) {
      const k = r.t / 420, e = 1 - (1 - k) * (1 - k);
      ctx.globalAlpha = (1 - k) * .8; ctx.strokeStyle = r.color; ctx.lineWidth = Math.max(1, C * .22 * (1 - k));
      ctx.beginPath(); ctx.arc(r.x, r.y, C * (.4 + 1.5 * e), 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    this.parts.forEach(p => p.draw(ctx));
    for (const f of this.floats) {
      const k = f.t / 900, pop = CALM ? 1 : backOut(Math.min(1, k * 5));
      ctx.globalAlpha = k > .6 ? (1 - k) / .4 : 1;
      ctx.font = `${Math.max(11, C * .95) * (.5 + .5 * pop)}px 'Russo One', sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const half = ctx.measureText(f.text).width / 2 + 4, x = Math.min(W - half, Math.max(half, f.x));
      const nn = this.look3 === 'neon', lcd = this.look3 === 'lcd';
      ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, C * (nn ? .2 : .28)); ctx.strokeStyle = nn ? 'rgba(4,6,22,.85)' : lcd ? LCD : shade(f.color, -.45);
      ctx.strokeText(f.text, x, Math.max(C * .7, f.y - (1 - (1 - k) * (1 - k)) * 40)); ctx.fillStyle = nn ? f.color : lcd ? INK : '#fff';
      ctx.fillText(f.text, x, Math.max(C * .7, f.y - (1 - (1 - k) * (1 - k)) * 40));
    }
    ctx.globalAlpha = 1;
    this.drawEffects();
    if (UI.state === 'READY') this.drawCountdown();
  },

  drawFood(f) {
    const ctx = this.ctx, C = this.cell, [x, y] = this.xy(f.c), a = this.anim;
    if (!this.seen.has(f)) this.seen.set(f, a);
    const born = Math.min(1, (a - this.seen.get(f)) / 300), grow = CALM ? 1 : Math.max(.01, backOut(born));   // появляется с пружинкой
    const apple = f.type === 'apple', cx = x * C + C / 2, by = y * C + C / 2, cy = by - (CALM ? 0 : (1 + Math.sin(a * .004 + f.c)) * C * .05);
    const day = this.look3 !== 'neon', lcd = this.look3 === 'lcd', INKED = lcd ? LCD : 'rgba(255,255,255,.75)';
    // ореол и тень на поле
    const hc = apple ? this.theme.food : BONUS[f.type];
    if (!day) { const hr = C * (1.05 + .12 * Math.sin(a * .005)) * grow, hg = ctx.createRadialGradient(cx, by, C * .2, cx, by, hr);
    hg.addColorStop(0, rgba(hc, .42)); hg.addColorStop(1, rgba(hc, 0)); ctx.fillStyle = hg; ctx.fillRect(cx - hr, by - hr, hr * 2, hr * 2); }
    if (lcd && apple) { const z = C * .26 * grow, q = CALM ? 1 : 1 + .06 * Math.sin(a * .006); ctx.fillStyle = INK; for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) ctx.fillRect(cx + dx * z * q - z / 2, by + dy * z * q - z / 2, z, z); return; }   // ромбик из четырёх точек
    if (!lcd) { ctx.fillStyle = day ? 'rgba(40,50,20,.25)' : 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(cx, by + C * .4, C * .28 * grow, C * .09 * grow, 0, 0, 7); ctx.fill(); }
    ctx.save(); ctx.translate(cx, cy); ctx.scale(grow, grow); ctx.translate(-cx, -cy);
    if (apple) { this.drawApple(ctx, cx, cy + C * .04, C * .43, hc); ctx.restore(); return; }
    const col = BONUS[f.type], frac = f.max ? Math.max(0, f.life / f.max) : 1, r = C * .42;
    if (frac < .25) ctx.globalAlpha = .45 + .55 * Math.abs(Math.sin(a * .012));   // скоро исчезнет — мигает
    // кольцо-таймер
    ctx.strokeStyle = rgba(col, .25); ctx.lineWidth = Math.max(1.5, C * .08);
    ctx.beginPath(); ctx.arc(cx, cy, C * .5, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.arc(cx, cy, C * .5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
    const bg = ctx.createLinearGradient(0, cy - r, 0, cy + r); bg.addColorStop(0, shade(col, .45)); bg.addColorStop(.55, col); bg.addColorStop(1, shade(col, -.25)); ctx.fillStyle = lcd ? col : bg;
    ctx.lineJoin = 'round'; ctx.lineWidth = C * .09; ctx.strokeStyle = day ? shade(col, -.5) : 'transparent';   // на светлом поле у фигур тёмный контур
    const pulse = 1 + Math.sin(a * .009) * .07;
    if (f.type === 'gold') { starPath(ctx, cx, cy + C * .02, r * pulse); ctx.stroke(); ctx.fill(); }
    else if (f.type === 'slow') {           // песочные часы
      const w = r * .72, h = r * .9;
      ctx.beginPath(); ctx.moveTo(cx - w, cy - h); ctx.lineTo(cx + w, cy - h); ctx.lineTo(cx + w * .12, cy);
      ctx.lineTo(cx + w, cy + h); ctx.lineTo(cx - w, cy + h); ctx.lineTo(cx - w * .12, cy); ctx.closePath(); ctx.stroke(); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = INKED;
      ctx.fillRect(cx - w - 1, cy - h - 1.5, w * 2 + 2, Math.max(1.5, C * .08)); ctx.fillRect(cx - w - 1, cy + h - .5, w * 2 + 2, Math.max(1.5, C * .08));
    } else if (f.type === 'shrink') {       // ромб «−3»
      ctx.beginPath(); ctx.moveTo(cx, cy - r * pulse); ctx.lineTo(cx + r * pulse, cy); ctx.lineTo(cx, cy + r * pulse); ctx.lineTo(cx - r * pulse, cy); ctx.closePath(); ctx.stroke(); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = lcd ? LCD : day ? '#fff' : '#241000';
      ctx.font = `${Math.max(7, Math.round(C * .34))}px 'Russo One', sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('−3', cx, cy + .5);
    } else if (f.type === 'ghost') {
      ghostPath(ctx, cx, cy - r * .08, r * pulse); ctx.stroke(); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = lcd ? LCD : '#fff';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * r * .3, cy - r * .2, r * .2, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#1a0830';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * r * .3, cy - r * .16, r * .1, 0, Math.PI * 2); ctx.fill(); }
    } else if (f.type === 'bug') {          // жучок: лапки шевелятся
      ctx.strokeStyle = day ? '#1d1408' : col; ctx.lineWidth = Math.max(1, C * .07); ctx.lineCap = 'round';
      const wig = Math.sin(a * .025) * r * .12;
      ctx.beginPath();
      for (const s of [-1, 1]) for (let k = -1; k <= 1; k++) {
        const ly = cy + k * r * .36;
        ctx.moveTo(cx + s * r * .3, ly); ctx.lineTo(cx + s * r * .82, ly + k * r * .22 + (k ? wig * s : -wig * s));
      }
      ctx.moveTo(cx - r * .12, cy - r * .62); ctx.lineTo(cx - r * .38, cy - r * .95);
      ctx.moveTo(cx + r * .12, cy - r * .62); ctx.lineTo(cx + r * .38, cy - r * .95);
      ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, cy + r * .12, r * .46, r * .58, 0, 0, Math.PI * 2); ctx.fill();
      if (day) ctx.fillStyle = '#1d1408';
      ctx.beginPath(); ctx.arc(cx, cy - r * .55, r * .24, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = lcd ? LCD : 'rgba(36,21,0,.8)'; ctx.lineWidth = Math.max(1, C * .06);
      ctx.beginPath(); ctx.moveTo(cx, cy - r * .4); ctx.lineTo(cx, cy + r * .68); ctx.stroke();
      ctx.fillStyle = lcd ? LCD : 'rgba(36,21,0,.75)';
      for (const [dx, dy] of [[-.22, 0], [.22, 0], [-.18, .34], [.18, .34]]) { ctx.beginPath(); ctx.arc(cx + dx * r, cy + dy * r, r * .09, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  },

  // Вид змейки между кадрами: поворот головы, открытый рот, моргание, бугорки от еды. На правила игры не влияет.
  animate(s, dt) {
    let l = this.look.get(s);
    const to = Math.atan2(SE.DY[s.dir], SE.DX[s.dir]);
    if (!l) this.look.set(s, l = { ang: to, mouth: 0, eye: [0, 0], gulps: [], dead: 0 });
    let d = to - l.ang; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
    l.ang += d * (1 - Math.exp(-dt / 38));
    l.dead = s.alive ? 0 : Math.min(1, l.dead + dt / 450);
    if (!s.body.length) { l.gulps = []; return; }
    // ближайшая еда: на неё смотрят глаза, рядом с ней открывается рот
    const G = UI.G, [hx, hy] = this.xy(s.body[0]); let best = 1e9, ex = 0, ey = 0;
    for (const f of G.foods) {
      const [x, y] = this.xy(f.c); let dx = x - hx, dy = y - hy;
      dx -= G.W * Math.round(dx / G.W); dy -= G.H * Math.round(dy / G.H);
      const q = Math.abs(dx) + Math.abs(dy); if (q < best) { best = q; ex = dx; ey = dy; }
    }
    const n = Math.hypot(ex, ey) || 1, ahead = ex * SE.DX[s.dir] + ey * SE.DY[s.dir], k = 1 - Math.exp(-dt / 70);
    l.mouth += ((s.alive && best <= 2 && ahead > 0 ? 1 : 0) - l.mouth) * k;
    l.eye[0] += ((best < 1e9 ? ex / n : SE.DX[s.dir]) - l.eye[0]) * k; l.eye[1] += ((best < 1e9 ? ey / n : SE.DY[s.dir]) - l.eye[1]) * k;
    if (UI.state === 'PLAYING') l.gulps = l.gulps.map(q => q + dt * .016).filter(q => q < s.body.length);
  },
  // Призрак и погибшая змейка — полупрозрачные: рисуются на отдельном слое, чтобы части тела не просвечивали друг через друга
  drawSnake(s, idx, a) {
    if (!s.body.length) return;
    if (!this.look.has(s)) this.animate(s, 0);
    const l = this.look.get(s), fade = !s.alive ? 1 - .7 * l.dead : s.ghostMs > 0 ? (s.ghostMs < 1500 ? .65 + .2 * Math.sin(this.anim / 55) : .5) : 1;
    if (fade >= 1) { this.paintSnake(this.ctx, s, a, l); return; }
    const t = this.tmp;
    if (t.width !== this.cv.width || t.height !== this.cv.height) { t.width = this.cv.width; t.height = this.cv.height; }
    const g = t.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, t.width, t.height); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.paintSnake(g, s, a, l);
    const ctx = this.ctx;
    ctx.save(); ctx.globalAlpha = fade; ctx.drawImage(t, 0, 0, this.Wpx, this.Hpx); ctx.restore();
  },
  /* Тело — одна гладкая трубка: линия через центры клеток, повороты скруглены, к хвосту тоньше и темнее.
   * Поле сквозное, поэтому тело сначала «разворачивается» в непрерывную линию, а каждый кусок рисуется
   * в пределах поля и, если задевает край, — ещё раз с другой стороны. */
  paintSnake(g, s, a, look) {
    if (this.look3 === 'lcd') { this.paintPixels(g, s, a, look); return; }
    const G = UI.G, C = this.cell, body = s.body, n = body.length, Wp = this.Wpx, Hp = this.Hpx;
    const color = s.ai ? (this.theme.ai || '#ff4dd2') : this.theme.snake;
    const headRgb = hexRgb(color), tailRgb = this.look3 === 'lawn' ? mixRgb(headRgb, [30, 60, 20], .22) : mixRgb(headRgb, BOARD_RGB, .45);
    const live = s.alive && a < 1;
    const raw = [live && s.prevHead >= 0 ? this.lerp(s.prevHead, body[0], a) : this.xy(body[0])];
    for (let i = 1; i < n; i++) raw.push(this.xy(body[i]));
    if (live && s.tailGone >= 0 && n > 1) raw.push(this.lerp(s.tailGone, body[n - 1], a));
    const m = raw.length, px = new Float32Array(m), py = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      if (!i) { px[0] = (raw[0][0] + .5) * C; py[0] = (raw[0][1] + .5) * C; continue; }
      let dx = raw[i][0] - raw[i - 1][0], dy = raw[i][1] - raw[i - 1][1];
      dx -= G.W * Math.round(dx / G.W); dy -= G.H * Math.round(dy / G.H);
      px[i] = px[i - 1] + dx * C; py[i] = py[i - 1] + dy * C;
    }
    const mx = i => (px[i] + px[i + 1]) / 2, my = i => (py[i] + py[i + 1]) / 2;
    // куски от хвоста к голове: последние пять клеток — по одной (сужение), остальное — до 14 полос оттенка
    const bands = [], tp = Math.min(5, m - 1), rest = m - tp, nb = Math.min(14, rest);
    for (let k = m - 1; k >= rest; k--) bands.push([k, k, .42 + .58 * Math.pow((m - k) / (tp + 1), .8)]);
    for (let b = nb - 1; b >= 0; b--) bands.push([Math.floor(b * rest / nb), Math.floor((b + 1) * rest / nb) - 1, 1]);
    const list = [];
    for (const [k0, k1, w] of bands) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let k = Math.max(0, k0 - 1); k <= Math.min(m - 1, k1 + 1); k++) { x0 = Math.min(x0, px[k]); x1 = Math.max(x1, px[k]); y0 = Math.min(y0, py[k]); y1 = Math.max(y1, py[k]); }
      const t = m > 2 ? (k0 + k1) / 2 / (m - 1) : 0;
      for (let ty = Math.floor((y0 - C) / Hp); ty <= Math.floor((y1 + C) / Hp); ty++) for (let tx = Math.floor((x0 - C) / Wp); tx <= Math.floor((x1 + C) / Wp); tx++) list.push({ k0, k1, w, t, ox: -tx * Wp, oy: -ty * Hp });
    }
    const path = q => {                       // кусок k — дуга вокруг клетки k между серединами соседних отрезков
      const { k0, k1, ox, oy } = q;
      if (m === 1) { g.moveTo(px[0] + ox, py[0] + oy); g.lineTo(px[0] + ox + .01, py[0] + oy); return; }
      if (k0 === 0) g.moveTo(px[0] + ox, py[0] + oy); else g.moveTo(mx(k0 - 1) + ox, my(k0 - 1) + oy);
      for (let k = k0; k <= k1; k++) {
        if (k === 0) g.lineTo(mx(0) + ox, my(0) + oy);
        else if (k === m - 1) g.lineTo(px[k] + ox, py[k] + oy);
        else g.quadraticCurveTo(px[k] + ox, py[k] + oy, mx(k) + ox, my(k) + oy);
      }
    };
    const W = C * .8, layer = (style, k, cap, sx, sy) => {
      g.lineCap = cap; g.lineJoin = 'round';
      for (const q of list) { g.strokeStyle = typeof style === 'string' ? style : style(q.t); g.lineWidth = Math.max(1, W * q.w * k); g.beginPath(); g.save(); g.translate(sx * W * q.w, sy * W * q.w); path(q); g.restore(); g.stroke(); }
    };
    const tone = (p, al) => t => { const c = mixRgb(headRgb, tailRgb, t), z = p < 0 ? 0 : 255, h = Math.abs(p), r = c.map(v => Math.round(v + (z - v) * h)).join(','); return al ? `rgba(${r},${al})` : `rgb(${r})`; };
    g.save();
    g.beginPath(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = this.look3 === 'lawn' ? 'rgba(40,50,20,.28)' : 'rgba(0,0,0,.38)'; g.lineWidth = W;      // тень на поле
    g.save(); g.translate(C * .05, C * .14); list.forEach(path); g.restore(); g.stroke();
    // точка на теле в d клетках от головы: x, y и угол — рисунок спинки и бугорки едут вместе со змейкой
    const len0 = m > 1 ? Math.hypot(px[1] - px[0], py[1] - py[0]) / C : 0;
    const at = d => {
      if (d <= len0 / 2 || m < 3) { const k = len0 ? Math.min(1, d / len0) : 0; return m > 1 ? [px[0] + (px[1] - px[0]) * k, py[0] + (py[1] - py[0]) * k, Math.atan2(py[1] - py[0], px[1] - px[0])] : [px[0], py[0], 0]; }
      const k = Math.max(1, Math.round(d - len0 + 1)); if (k >= m - 1) return null;
      const la = k === 1 ? len0 / 2 : .5, u = Math.max(0, Math.min(1, (d - len0 - (k - 1) + la) / (la + .5))), v = 1 - u;
      const ax = mx(k - 1), ay = my(k - 1), bx = mx(k), by = my(k);
      return [v * v * ax + 2 * u * v * px[k] + u * u * bx, v * v * ay + 2 * u * v * py[k] + u * u * by, Math.atan2(v * (py[k] - ay) + u * (by - py[k]), v * (px[k] - ax) + u * (bx - px[k]))];
    };
    const put = (x, y, r, fn) => {
      x = ((x % Wp) + Wp) % Wp; y = ((y % Hp) + Hp) % Hp;
      const xs = x < r ? [x, x + Wp] : x > Wp - r ? [x, x - Wp] : [x], ys = y < r ? [y, y + Hp] : y > Hp - r ? [y, y - Hp] : [y];
      for (const u of xs) for (const v of ys) fn(u, v);
    };
    const gulps = (k, f) => { for (const d of look.gulps) { const p = at(d); if (p) put(p[0], p[1], C, (x, y) => { g.save(); g.translate(x, y); g.rotate(p[2]); g.fillStyle = f(Math.min(1, d / m)); g.beginPath(); g.ellipse(0, 0, W * .74 * k, W * .68 * k, 0, 0, 7); g.fill(); g.restore(); }); } };
    layer(tone(-.5), 1, 'round', 0, 0); gulps(1, tone(-.5));                 // тёмный контур, затем цвет — поэтому стыков не видно
    layer(tone(0), .86, 'round', 0, 0); gulps(.88, tone(0));
    if (C >= 10) for (let d = .95, end = Math.min(m - 2.2, 90); d < end; d += .72) {      // ромбики на спинке
      const p = at(d); if (!p) break;
      const t = d / m, z = W * (.23 - .06 * t);
      put(p[0], p[1], C, (x, y) => {
        g.save(); g.translate(x, y); g.rotate(p[2]); g.fillStyle = tone(-.42, .5)(t);
        g.beginPath(); g.moveTo(-z * 1.15, 0); g.quadraticCurveTo(0, -z * 1.3, z * 1.15, 0); g.quadraticCurveTo(0, z * 1.3, -z * 1.15, 0); g.fill(); g.restore();
      });
    }
    layer(t => `rgba(255,255,255,${(.34 - .22 * t).toFixed(3)})`, .2, 'butt', -.13, -.2);   // блик сверху
    g.restore();
    put(px[0], py[0], C, (x, y) => this.drawHead(g, x, y, s, color, look));
  },
  /* Змейка на ЖК-экране: чёрные квадратики со швами; у соперника середина пустая. Между клетками едет так же плавно */
  paintPixels(g, s, a, look) {
    const G = UI.G, C = this.cell, b = s.body, n = b.length, live = s.alive && a < 1, raw = [live && s.prevHead >= 0 ? this.lerp(s.prevHead, b[0], a) : this.xy(b[0])];
    for (let i = 1; i < n; i++) raw.push(this.xy(b[i]));
    if (live && s.tailGone >= 0 && n > 1) raw.push(this.lerp(s.tailGone, b[n - 1], a));
    const near = (p, q) => { let dx = q[0] - p[0], dy = q[1] - p[1]; dx -= G.W * Math.round(dx / G.W); dy -= G.H * Math.round(dy / G.H); return [dx, dy]; };
    const box = (x, y, w, h) => this.at(x, y, (u, v) => g.fillRect((u + .5 - w / 2) * C, (v + .5 - h / 2) * C, w * C, h * C));
    const tube = z => raw.forEach((p, i) => { box(p[0], p[1], z, z); for (const j of [i - 1, i + 1]) if (raw[j]) { const [dx, dy] = near(p, raw[j]); box(p[0] + dx / 4, p[1] + dy / 4, z * !!dy + Math.abs(dx) / 2, z * !!dx + Math.abs(dy) / 2); } });
    const mouse = s.ai ? .34 : .16;
    g.fillStyle = INK; tube(.8);
    g.fillStyle = LCD; if (s.ai) tube(mouse); else for (let i = 1; i < raw.length; i++) box(raw[i][0], raw[i][1], mouse, mouse);
    for (const d of look.gulps) { const p = raw[Math.round(d)]; if (p && d >= 1) { g.fillStyle = INK; box(p[0], p[1], 1.04, 1.04); } }   // съеденное едет к хвосту
    this.at(raw[0][0], raw[0][1], (u, v) => {
      g.save(); g.translate((u + .5) * C, (v + .5) * C); g.rotate(look.ang); g.scale(C, C);
      g.fillStyle = INK; g.fillRect(-.46, -.48, .96, .96); g.fillStyle = LCD;
      if (look.mouth > .15) g.fillRect(.5 - .4 * look.mouth, -.12, .42 * look.mouth, .24);
      for (const q of [-1, 1]) if (!s.alive) { g.save(); g.translate(0, q * .24); g.rotate(.785); g.fillRect(-.16, -.045, .32, .09); g.fillRect(-.045, -.16, .09, .32); g.restore(); } else g.fillRect(-.08, q * .24 - .1, .2, .2);
      g.restore();
    });
  },
  drawHead(ctx, x, y, s, color, look) {
    const C = this.cell, dead = !s.alive, mo = look.mouth, up = Math.cos(look.ang) < -.01 ? -1 : 1;
    ctx.save(); ctx.translate(x, y); ctx.rotate(look.ang); ctx.scale(C * 1.16, C * 1.16);
    ctx.lineCap = ctx.lineJoin = 'round';
    // язык — время от времени
    const lick = CALM || dead ? 0 : Math.max(0, Math.sin(this.anim * .0021 + (s.ai ? 2 : 0)) - .82) / .18;
    if (lick > 0 && mo < .3) {
      const L = .52 + .34 * lick, w = Math.sin(this.anim * .03) * .05;
      ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = .07; ctx.beginPath(); ctx.moveTo(.4, 0); ctx.quadraticCurveTo(L - .15, w, L, w); ctx.lineTo(L + .11, w - .09); ctx.moveTo(L, w); ctx.lineTo(L + .11, w + .09); ctx.stroke();
    }
    const shape = k => { ctx.beginPath(); ctx.moveTo(-.44 * k, 0); ctx.bezierCurveTo(-.46 * k, -.5 * k, .02, -.56 * k, .26 * k, -.42 * k); ctx.bezierCurveTo(.6 * k, -.3 * k, .6 * k, .3 * k, .26 * k, .42 * k); ctx.bezierCurveTo(.02, .56 * k, -.46 * k, .5 * k, -.44 * k, 0); ctx.closePath(); };
    ctx.save(); if (this.look3 === 'neon') { ctx.shadowColor = rgba(color, .7); ctx.shadowBlur = Math.min(16, C * .6) * this.dpr; } ctx.fillStyle = shade(color, -.5); shape(1.04); ctx.fill(); ctx.restore();
    const hg = ctx.createLinearGradient(0, -.5 * up, 0, .5 * up); hg.addColorStop(0, shade(color, .38)); hg.addColorStop(.5, color); hg.addColorStop(1, shade(color, -.22));
    ctx.fillStyle = hg; shape(.94); ctx.fill();
    if (mo > .05) {                            // рот перед едой
      ctx.fillStyle = '#3a0716'; ctx.beginPath(); ctx.ellipse(.42, 0, .13 * mo + .02, .27 * mo, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff6b86'; ctx.beginPath(); ctx.ellipse(.38, 0, .07 * mo, .15 * mo, 0, 0, 7); ctx.fill();
    } else { ctx.fillStyle = 'rgba(0,0,0,.38)'; for (const q of [-1, 1]) { ctx.beginPath(); ctx.arc(.43, q * .09, .03, 0, 7); ctx.fill(); } }
    // глаза следят за едой и моргают
    const blink = dead || CALM ? 1 : Math.min(1, Math.abs(((this.anim + (s.ai ? 1700 : 0)) % 3600) - 90) / 90), ca = Math.cos(-look.ang), sa = Math.sin(-look.ang);
    const ex = look.eye[0] * ca - look.eye[1] * sa, ey = look.eye[0] * sa + look.eye[1] * ca;
    for (const q of [-1, 1]) {
      const cx = .1, cy = q * .25;
      if (dead) { ctx.strokeStyle = '#0b1030'; ctx.lineWidth = .08; ctx.beginPath(); ctx.moveTo(cx - .1, cy - .1); ctx.lineTo(cx + .1, cy + .1); ctx.moveTo(cx + .1, cy - .1); ctx.lineTo(cx - .1, cy + .1); ctx.stroke(); continue; }
      ctx.save(); ctx.translate(cx, cy); ctx.scale(Math.max(.12, blink), 1);
      ctx.fillStyle = 'rgba(4,8,30,.55)'; ctx.beginPath(); ctx.arc(0, 0, .215, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, .185, 0, 7); ctx.fill();
      ctx.fillStyle = s.ai ? '#d4005f' : '#0b1030'; ctx.beginPath(); ctx.arc(ex * .075, ey * .075, .11, 0, 7); ctx.fill();
      const gx = -.05 * ca + .05 * sa, gy = -.05 * sa - .05 * ca;          // блик всегда сверху слева экрана
      ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(ex * .075 + gx, ey * .075 + gy, .038, 0, 7); ctx.fill();
      ctx.restore();
      if (s.ai) { ctx.strokeStyle = 'rgba(30,4,20,.95)'; ctx.lineWidth = .085; ctx.beginPath(); ctx.moveTo(cx + .2, cy - q * .14); ctx.lineTo(cx + .1, cy + q * .22); ctx.stroke(); }   // сердитые брови соперника
    }
    ctx.restore();
  },
  drawApple(ctx, x, y, r, col) {
    ctx.save(); ctx.translate(x, y); ctx.scale(r, r); ctx.lineCap = 'round';
    ctx.strokeStyle = '#7a4a2a'; ctx.lineWidth = .16; ctx.beginPath(); ctx.moveTo(0, -.55); ctx.quadraticCurveTo(.02, -.9, .16, -1.06); ctx.stroke();
    const g = ctx.createRadialGradient(-.34, -.38, .05, 0, .05, 1.12); g.addColorStop(0, shade(col, .55)); g.addColorStop(.42, col); g.addColorStop(1, shade(col, -.45)); ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, -.56); ctx.bezierCurveTo(.3, -.84, .98, -.72, .94, -.02); ctx.bezierCurveTo(.9, .6, .5, .98, .2, .9); ctx.quadraticCurveTo(0, .82, -.2, .9);
    ctx.bezierCurveTo(-.5, .98, -.9, .6, -.94, -.02); ctx.bezierCurveTo(-.98, -.72, -.3, -.84, 0, -.56); ctx.fill();
    ctx.fillStyle = '#7ee05a'; ctx.beginPath(); ctx.moveTo(.08, -.72); ctx.quadraticCurveTo(.3, -1.2, .82, -1.02); ctx.quadraticCurveTo(.6, -.6, .08, -.72); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.ellipse(-.42, -.3, .15, .27, .6, 0, 7); ctx.fill();
    ctx.restore();
  },
  // таймеры эффектов — плашки в правом верхнем углу поля (бледнеют, если голова рядом)
  drawEffects() {
    const G = UI.G, s = G.snakes[0], ctx = this.ctx, C = this.cell, W = this.Wpx;
    if (!s.body.length) return;
    const items = [], v = this.look3;
    if (G.slowMs > 0) items.push(['slow', G.slowMs]);
    if (s.ghostMs > 0 && s.alive) items.push(['ghost', s.ghostMs]);
    if (!items.length) return;
    const fs = Math.max(10, Math.min(15, Math.round(C * .6))), h = fs + 10, w = fs * 3.9;
    const [hx, hy] = this.xy(s.body[0]);
    let y = 6;
    ctx.save();
    ctx.font = `${fs}px 'Russo One', sans-serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
    for (const [t, ms] of items) {
      const x = W - w - 6, col = BONUS[t];
      const near = hx * C > x - C * 2 && hy * C < y + h + C * 2;
      ctx.globalAlpha = near ? .3 : .92;
      ctx.fillStyle = v === 'neon' ? 'rgba(4,6,22,.78)' : v === 'lcd' ? LCD : '#fff'; rr(ctx, x, y, w, h, v === 'lcd' ? 0 : h / 2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = col; if (v === 'neon') { ctx.shadowColor = col; ctx.shadowBlur = 8; }
      const ix = x + h * .55, iy = y + h / 2, ir = h * .32;
      if (t === 'ghost') { ghostPath(ctx, ix, iy - ir * .1, ir); ctx.fill(); }
      else { ctx.beginPath(); ctx.moveTo(ix - ir * .7, iy - ir); ctx.lineTo(ix + ir * .7, iy - ir); ctx.lineTo(ix, iy); ctx.lineTo(ix + ir * .7, iy + ir); ctx.lineTo(ix - ir * .7, iy + ir); ctx.lineTo(ix, iy); ctx.closePath(); ctx.fill(); }
      ctx.shadowBlur = 0;
      ctx.fillText((ms / 1000).toFixed(1), x + w - 8, iy + 1);
      y += h + 5;
    }
    ctx.restore();
  },
  // отсчёт перед стартом/после паузы; блок «цифра + подсказка» — в той половине поля, где нет головы змейки
  drawCountdown() {
    const ctx = this.ctx, W = this.Wpx, H = this.Hpx, C = this.cell, n = Math.max(1, Math.ceil(UI.ready / UI.readyStep));
    const k = 1 - (UI.ready % UI.readyStep) / UI.readyStep;
    const head = UI.G.snakes[0].body[0], hy = head === undefined ? H : (((head / UI.G.W) | 0) + .5) * C;
    ctx.save();
    const v = this.look3, day = v !== 'neon', ink = v === 'lcd' ? INK : day ? shade(this.theme.page, -.35) : '#fff';
    if (!day) { ctx.fillStyle = 'rgba(3,5,16,.35)'; ctx.fillRect(0, 0, W, H); }
    const fs = Math.round(Math.min(W, H) * .22 * (1.15 - .25 * k));
    let lines = [], fs2 = 0, lh = 0, bw = 0;
    if (UI.tip) {                            // подсказка уровня/режима — перенос по словам
      fs2 = Math.max(12, Math.min(16, Math.round(W / 22)));
      ctx.font = `500 ${fs2}px 'Rubik', sans-serif`;
      let line = '';
      for (const w of UI.tip.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > W - 48 && line) { lines.push(line); line = w; } else line = t; }
      if (line) lines.push(line);
      lh = fs2 * 1.35; bw = Math.min(W - 16, Math.max(...lines.map(l => ctx.measureText(l).width)) + 28);
    }
    const tipH = lines.length ? lines.length * lh + 16 : 0, blockH = fs + (tipH ? tipH + 10 : 0);
    const half = hy > H / 2 ? 0 : H / 2;     // голова внизу — рисуем в верхней половине, и наоборот
    const top = half + Math.max(4, (H / 2 - blockH) / 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${fs}px 'Russo One', sans-serif`;
    ctx.globalAlpha = 1 - k * .5;
    if (day) { ctx.lineJoin = 'round'; ctx.lineWidth = fs * .16; ctx.strokeStyle = v === 'lcd' ? LCD : ink; ctx.strokeText(String(n), W / 2, top + fs / 2); ctx.fillStyle = v === 'lcd' ? INK : '#fff'; }
    else { ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 26; ctx.fillStyle = '#eef2ff'; }
    ctx.fillText(String(n), W / 2, top + fs / 2);
    if (lines.length) {
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      const by = top + fs + 10;
      ctx.fillStyle = v === 'lcd' ? LCD : day ? 'rgba(255,255,255,.94)' : 'rgba(4,6,22,.84)'; rr(ctx, (W - bw) / 2, by, bw, tipH, v === 'lcd' ? 0 : 12); ctx.fill();
      ctx.strokeStyle = day ? ink : 'rgba(0,229,255,.35)'; ctx.lineWidth = day ? 2 : 1; ctx.stroke();
      ctx.font = `500 ${fs2}px 'Rubik', sans-serif`; ctx.fillStyle = day ? ink : '#eef2ff';
      lines.forEach((l, i) => ctx.fillText(l, W / 2, by + 8 + lh * (i + .5)));
    }
    ctx.restore();
  }
};
