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
const BONUS = { gold: '#ffd60a', slow: '#5b8cff', shrink: '#ff9f43', ghost: '#c77dff', bug: '#ffd60a' };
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
// неоновый блок стены — как блок Тетриса: градиент, свечение, блик сверху
function drawBlock(g, x, y, s, color) {
  const r = s * .2;
  g.save();
  g.shadowColor = color; g.shadowBlur = Math.min(10, s * .5);
  const gr = g.createLinearGradient(x, y, x, y + s);
  gr.addColorStop(0, shade(color, .35)); gr.addColorStop(.5, color); gr.addColorStop(1, shade(color, -.35));
  g.fillStyle = gr; rr(g, x + 1, y + 1, s - 2, s - 2, r); g.fill();
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,.28)'; rr(g, x + s * .14, y + s * .12, s * .72, s * .3, r * .7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1; rr(g, x + 1.5, y + 1.5, s - 3, s - 3, r); g.stroke();
  g.restore();
}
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
  parts: [], floats: [], shake: 0, anim: 0,
  reset() { this.parts = []; this.floats = []; this.shake = 0; this.bgDirty = true; },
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
    if (this.shake > 0) { this.shake *= Math.pow(0.92, k); if (this.shake < 0.3) this.shake = 0; }
    if (this.parts.length) { this.parts.forEach(p => p.update(k)); this.parts = this.parts.filter(p => p.life > 0); }
    if (this.floats.length) { this.floats.forEach(f => { f.t += dt; }); this.floats = this.floats.filter(f => f.t < 900); }
  },
  busy() { return this.parts.length || this.floats.length || this.shake; },

  renderBg() {
    const G = UI.G, C = this.cell, W = this.Wpx, H = this.Hpx, b = this.bg, t = this.theme;
    b.width = this.cv.width; b.height = this.cv.height;
    const g = b.getContext('2d');
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = t.tint; g.fillRect(0, 0, W, H);
    if (P.settings.grid) {            // пустые клетки — как в Тетрисе (шахматка из полупрозрачных клеток)
      const r = Math.max(2, C * .2);
      for (const odd of [0, 1]) {
        g.fillStyle = odd ? 'rgba(255,255,255,.035)' : 'rgba(255,255,255,.015)';
        g.beginPath();
        for (let y = 0; y < G.H; y++) for (let x = 0; x < G.W; x++) if ((x + y) % 2 === odd && !G.walls[y * G.W + x]) rrPath(g, x * C + 1, y * C + 1, C - 2, C - 2, r);
        g.fill();
      }
    }
    for (let i = 0; i < G.N; i++) if (G.walls[i]) drawBlock(g, (i % G.W) * C, ((i / G.W) | 0) * C, C, t.wall);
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

  draw() {
    const G = UI.G, ctx = this.ctx;
    if (!G || !this.Wpx) return;
    const C = this.cell, W = this.Wpx, H = this.Hpx;
    if (this.bgDirty) this.renderBg();
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (this.shake > 0.5) ctx.translate((Math.random() - .5) * this.shake, (Math.random() - .5) * this.shake);
    ctx.drawImage(this.bg, 0, 0, W, H);
    for (const f of G.foods) this.drawFood(f);
    // плавное движение: голова и хвост «доезжают» между клетками за время шага
    const a = UI.state === 'PLAYING' && P.settings.smooth ? Math.max(0, Math.min(1, G.acc / SE.interval(G))) : 1;
    for (let i = G.snakes.length - 1; i >= 0; i--) this.drawSnake(G.snakes[i], i, a);
    ctx.restore();
    this.parts.forEach(p => p.draw(ctx));
    for (const f of this.floats) {
      const k = f.t / 900;
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.font = `${Math.round(Math.max(11, C * (0.75 + 0.35 * k)))}px 'Russo One', sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const half = ctx.measureText(f.text).width / 2 + 4, x = Math.min(W - half, Math.max(half, f.x));
      ctx.shadowColor = f.color; ctx.shadowBlur = 12; ctx.fillStyle = f.color;
      ctx.fillText(f.text, x, Math.max(C * .7, f.y - k * 48));
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    this.drawEffects();
    if (UI.state === 'READY') this.drawCountdown();
  },

  drawFood(f) {
    const ctx = this.ctx, C = this.cell, [x, y] = this.xy(f.c), cx = x * C + C / 2, cy = y * C + C / 2, a = this.anim;
    if (f.type === 'apple') {
      const col = this.theme.food, fr = Math.max(2, C / 2 - C * .17 + Math.sin(a * .0048) * C * .09);
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, C * .08);
      ctx.globalAlpha = 0.3 + Math.sin(a * .0072) * 0.15;
      ctx.beginPath(); ctx.arc(cx, cy, fr + C * .2, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 14; ctx.shadowColor = col; ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(cx, cy, fr, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(cx - fr * .3, cy - fr * .3, fr * 0.35, 0, Math.PI * 2); ctx.fill();
      return;
    }
    const col = BONUS[f.type], frac = f.max ? Math.max(0, f.life / f.max) : 1, r = C * .42;
    ctx.save();
    if (frac < .25) ctx.globalAlpha = .45 + .55 * Math.abs(Math.sin(a * .012));   // скоро исчезнет — мигает
    // кольцо-таймер
    ctx.strokeStyle = rgba(col, .25); ctx.lineWidth = Math.max(1.5, C * .08);
    ctx.beginPath(); ctx.arc(cx, cy, C * .5, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.arc(cx, cy, C * .5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
    ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.fillStyle = col;
    const pulse = 1 + Math.sin(a * .009) * .07;
    if (f.type === 'gold') { starPath(ctx, cx, cy + C * .02, r * pulse); ctx.fill(); }
    else if (f.type === 'slow') {           // песочные часы
      const w = r * .72, h = r * .9;
      ctx.beginPath(); ctx.moveTo(cx - w, cy - h); ctx.lineTo(cx + w, cy - h); ctx.lineTo(cx + w * .12, cy);
      ctx.lineTo(cx + w, cy + h); ctx.lineTo(cx - w, cy + h); ctx.lineTo(cx - w * .12, cy); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fillRect(cx - w - 1, cy - h - 1.5, w * 2 + 2, Math.max(1.5, C * .08)); ctx.fillRect(cx - w - 1, cy + h - .5, w * 2 + 2, Math.max(1.5, C * .08));
    } else if (f.type === 'shrink') {       // ромб «−3»
      ctx.beginPath(); ctx.moveTo(cx, cy - r * pulse); ctx.lineTo(cx + r * pulse, cy); ctx.lineTo(cx, cy + r * pulse); ctx.lineTo(cx - r * pulse, cy); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#241000';
      ctx.font = `${Math.max(7, Math.round(C * .34))}px 'Russo One', sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('−3', cx, cy + .5);
    } else if (f.type === 'ghost') {
      ghostPath(ctx, cx, cy - r * .08, r * pulse); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#fff';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * r * .3, cy - r * .2, r * .2, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#1a0830';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * r * .3, cy - r * .16, r * .1, 0, Math.PI * 2); ctx.fill(); }
    } else if (f.type === 'bug') {          // жучок: лапки шевелятся
      ctx.shadowBlur = 8; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, C * .07); ctx.lineCap = 'round';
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
      ctx.beginPath(); ctx.arc(cx, cy - r * .55, r * .24, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(36,21,0,.8)'; ctx.lineWidth = Math.max(1, C * .06);
      ctx.beginPath(); ctx.moveTo(cx, cy - r * .4); ctx.lineTo(cx, cy + r * .68); ctx.stroke();
      ctx.fillStyle = 'rgba(36,21,0,.75)';
      for (const [dx, dy] of [[-.22, 0], [.22, 0], [-.18, .34], [.18, .34]]) { ctx.beginPath(); ctx.arc(cx + dx * r, cy + dy * r, r * .09, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  },

  // Змейка — неоновые сегменты с переходом цвета от головы к хвосту, соединённые перемычками.
  // Призрак и погибшая змейка — полупрозрачный силуэт одной заливкой (без двойного наложения перемычек).
  drawSnake(s, idx, a) {
    if (!s.body.length) return;
    const fade = !s.alive ? .3 : s.ghostMs > 0 ? (s.ghostMs < 1500 && Math.floor(this.anim / 110) % 2 ? .85 : .45) : 1;
    if (fade >= 1 || s.body.length < 160) { this.paintSnake(this.ctx, s, a, fade); return; }
    // очень длинный полупрозрачный силуэт — через промежуточный слой (одна большая заливка медленнее)
    const t = this.tmp;
    if (t.width !== this.cv.width || t.height !== this.cv.height) { t.width = this.cv.width; t.height = this.cv.height; }
    const g = t.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, t.width, t.height); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.paintSnake(g, s, a, 1, true);
    const ctx = this.ctx;
    ctx.save(); ctx.globalAlpha = fade; ctx.drawImage(t, 0, 0, this.Wpx, this.Hpx); ctx.restore();
  },
  paintSnake(g, s, a, fade, flat) {
    const G = UI.G, C = this.cell, body = s.body, n = body.length, Wp = this.Wpx, Hp = this.Hpx;
    const color = s.ai ? (this.theme.ai || '#ff4dd2') : this.theme.snake;
    const headRgb = hexRgb(color), tailRgb = mixRgb(headRgb, BOARD_RGB, .55);
    const pad = Math.max(1, C * .085), rad = C * .24, sz = C - pad * 2, bw = sz * .62;
    // центры сегментов (в клетках): голова и хвост при плавном движении — между клетками
    const live = s.alive && a < 1;
    const pts = [live && s.prevHead >= 0 ? this.lerp(s.prevHead, body[0], a) : this.xy(body[0])];
    for (let i = 1; i < n; i++) pts.push(this.xy(body[i]));
    if (live && s.tailGone >= 0 && n > 1) pts.push(this.lerp(s.tailGone, body[n - 1], a));
    const m = pts.length;
    // фигура частично за краем поля — рисуем и её «сквозную» копию с другой стороны
    const wrap = (x0, y0, x1, y1, fn) => {
      fn(0, 0);
      const ox = x0 < 0 ? Wp : x1 > Wp ? -Wp : 0, oy = y0 < 0 ? Hp : y1 > Hp ? -Hp : 0;
      if (ox) fn(ox, 0);
      if (oy) fn(0, oy);
      if (ox && oy) fn(ox, oy);
    };
    const segPath = p => { const x = p[0] * C + pad, y = p[1] * C + pad; wrap(x, y, x + sz, y + sz, (ox, oy) => rrPath(g, x + ox, y + oy, sz, sz, rad)); };
    const bridgePath = (p, q) => {          // перемычка между центрами соседних сегментов
      let dx = q[0] - p[0], dy = q[1] - p[1];
      if (dx > 1.5) dx -= G.W; else if (dx < -1.5) dx += G.W;
      if (dy > 1.5) dy -= G.H; else if (dy < -1.5) dy += G.H;
      if (Math.abs(dx) + Math.abs(dy) < 1e-6) return;
      const cx = (p[0] + .5) * C, cy = (p[1] + .5) * C;
      let x, y, w, h;
      if (Math.abs(dy) < 1e-6) { x = Math.min(cx, cx + dx * C); y = cy - bw / 2; w = Math.abs(dx) * C; h = bw; }
      else { x = cx - bw / 2; y = Math.min(cy, cy + dy * C); w = bw; h = Math.abs(dy) * C; }
      wrap(x, y, x + w, y + h, (ox, oy) => g.rect(x + ox, y + oy, w, h));
    };
    const headAt = () => { const hx = pts[0][0] * C, hy = pts[0][1] * C; wrap(hx, hy, hx + C, hy + C, (ox, oy) => this.drawHead(g, hx + ox, hy + oy, s, color)); };
    g.save();
    if (fade < 1) {                          // призрак / погибшая змейка
      g.globalAlpha = fade;
      g.fillStyle = `rgb(${mixRgb(headRgb, tailRgb, .3).join(',')})`;
      g.beginPath();
      for (let k = 1; k < m; k++) segPath(pts[k]);
      for (let k = 0; k < m - 1; k++) bridgePath(pts[k], pts[k + 1]);
      g.fill();
      headAt();
      g.restore();
      return;
    }
    // свечение — у головной части (размытие тени по всему длинному телу дорого)
    const gn = flat ? 0 : Math.min(m, 24);
    g.shadowColor = rgba(color, .5); g.shadowBlur = Math.min(14, C * .7);
    g.fillStyle = `rgb(${mixRgb(headRgb, tailRgb, .5).join(',')})`;
    g.beginPath();
    for (let k = 1; k < gn; k++) segPath(pts[k]);
    for (let k = 0; k < gn - 1; k++) bridgePath(pts[k], pts[k + 1]);
    g.fill();
    g.shadowBlur = 0;
    // тело — полосами одного оттенка (до 16), от хвоста к голове: по одной заливке на полосу
    const bands = Math.min(16, m - 1);
    for (let b = bands - 1; b >= 0; b--) {
      const k0 = 1 + Math.floor(b * (m - 1) / bands), k1 = 1 + Math.floor((b + 1) * (m - 1) / bands);
      const t = m > 2 ? ((k0 + k1 - 1) / 2) / (m - 1) : 1;
      g.fillStyle = `rgb(${mixRgb(headRgb, tailRgb, t).join(',')})`;
      g.beginPath();
      for (let k = k0; k < k1; k++) { bridgePath(pts[k - 1], pts[k]); segPath(pts[k]); }
      g.fill();
      g.fillStyle = `rgba(255,255,255,${(0.2 * (1 - t)).toFixed(3)})`;   // блики сверху
      g.beginPath();
      for (let k = k0; k < k1; k++) {
        const x = pts[k][0] * C + pad, y = pts[k][1] * C + pad;
        wrap(x, y, x + sz, y + sz, (ox, oy) => rrPath(g, x + ox + C * .1, y + oy + C * .08, sz - C * .2, sz * .36, rad * .6));
      }
      g.fill();
    }
    g.restore();
    headAt();
  },
  drawHead(ctx, hx, hy, s, color) {
    const C = this.cell, hp = Math.max(.5, C * .03);
    ctx.save();
    ctx.shadowBlur = Math.min(20, C); ctx.shadowColor = color; ctx.fillStyle = color;
    rr(ctx, hx + hp, hy + hp, C - hp * 2, C - hp * 2, C * .3); ctx.fill();
    ctx.restore();
    // глаза смотрят по ходу движения
    const d = s.dir, dx = SE.DX[d], dy = SE.DY[d], cx = hx + C / 2, cy = hy + C / 2;
    const fwd = C * .12, side = C * .22, er = C * .17, pr = C * .1;
    for (const sg of [-1, 1]) {
      const ex = cx + dx * fwd - dy * side * sg, ey = cy + dy * fwd + dx * side * sg;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(4,8,30,.45)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = s.ai ? '#d4005f' : '#0b1030';
      ctx.beginPath(); ctx.arc(ex + dx * C * .06, ey + dy * C * .06, pr, 0, Math.PI * 2); ctx.fill();
    }
    if (s.ai) {                       // сердитые брови у змейки компьютера: внутренний край ниже наружного
      const P = (f, l) => [cx + dx * f - dy * l, cy + dy * f + dx * l];   // f — вперёд по ходу, l — вбок
      ctx.strokeStyle = 'rgba(30,4,20,.9)'; ctx.lineWidth = Math.max(1, C * .08); ctx.lineCap = 'round';
      ctx.beginPath();
      for (const sg of [-1, 1]) {
        const a = P(fwd + er * .75, sg * (side - er * .95)), b = P(fwd + er * 1.75, sg * (side + er * .85));
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
    }
  },
  // таймеры эффектов — плашки в правом верхнем углу поля (бледнеют, если голова рядом)
  drawEffects() {
    const G = UI.G, s = G.snakes[0], ctx = this.ctx, C = this.cell, W = this.Wpx;
    if (!s.body.length) return;
    const items = [];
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
      ctx.fillStyle = 'rgba(4,6,22,.78)'; rr(ctx, x, y, w, h, h / 2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8;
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
    ctx.fillStyle = 'rgba(3,5,16,.35)'; ctx.fillRect(0, 0, W, H);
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
    ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 26; ctx.fillStyle = '#eef2ff';
    ctx.fillText(String(n), W / 2, top + fs / 2);
    if (lines.length) {
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      const by = top + fs + 10;
      ctx.fillStyle = 'rgba(4,6,22,.84)'; rr(ctx, (W - bw) / 2, by, bw, tipH, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(0,229,255,.35)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.font = `500 ${fs2}px 'Rubik', sans-serif`; ctx.fillStyle = '#eef2ff';
      lines.forEach((l, i) => ctx.fillText(l, W / 2, by + 8 + lh * (i + .5)));
    }
    ctx.restore();
  }
};
