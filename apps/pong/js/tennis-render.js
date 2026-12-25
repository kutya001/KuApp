'use strict';
/* ═══════════════════════════════════════════════════════════════
 * НАСТОЛЬНЫЙ ТЕННИС · объёмный вид: вы стоите у ближнего края стола, соперник — напротив.
 * Простая перспектива без WebGL: точка (x, y, z) в метрах → экран. Зал и стол нарисованы один раз
 * (слои hall и table), в кадре — соперник, сетка, мяч с тенью и ракетки.
 * Оригинальная графика — дневной спортзал с синим столом; неоновая — ночной зал со светящимися линиями.
 * ═════════════════════════════════════════════════════════════ */
const TR = (() => {
  const { L, HW, NET, NETW, FLOOR, R, WALL_H, HOME } = TT;
  const { rr, hexA, FONT } = Render, clamp = PC.clamp;
  let ctx = null, cv = null, W = 360, H = 600, dpr = 1;
  let cy = 4, cz = 2.6, sn = 0.5, cs = 0.86, F = 500, ox = 180, oy = 300;
  let hall = null, table = null, key = '';
  const floats = [], marks = [], trail = [], sparks = [];
  let time = 0, body = { x: 0.3, y: -1.9 }, shakeA = 0, hint = null, look = { hair: '#3a2a20', long: false, skin: '#e8b48c' };

  /* ── Камера ── */
  function project(x, y, z) {
    const dy = cy - y, dz = z - cz, d = Math.max(0.15, dy * cs - dz * sn), k = F / d;
    return [ox + x * k, oy - (dy * sn + dz * cs) * k, k];
  }
  // экран (CSS px канваса) → точка на высоте zp
  function unproject(sx, sy, zp) {
    const a = (sx - ox) / F, u = -(sy - oy) / F, dy = -cs - u * sn, dz = -sn + u * cs;
    const t = dz < -0.05 ? (zp - cz) / dz : 12;
    return [a * t, cy + dy * t];
  }
  function setLayout(w, h, ratio, touch) {
    cv = document.getElementById('cv'); ctx = cv.getContext('2d');
    W = Math.round(w); H = Math.round(h); dpr = ratio;
    cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const a = clamp((W / H - 0.6) / 0.9, 0, 1), th = (37 - 15 * a) * Math.PI / 180, D = 4.7 - 0.5 * a;
    sn = Math.sin(th); cs = Math.cos(th); cy = 0.2 + D * cs; cz = D * sn;
    // вместить: ближний край с запасом на ход ракетки и голову соперника
    F = 1; ox = oy = 0;
    const top = project(0, -1.9, 0.98)[1], low = project(0, 1.62, -0.02)[1], side = project(0.88, 1.6, 0.1)[0];
    const foot = touch ? 0.12 : 0.07;                    // место под палец ниже ракетки
    F = Math.min(W / 2 / side, H * (0.96 - foot) / (low - top));
    ox = W / 2; oy = H * (1 - foot) - low * F;
    // если высоты с избытком — не прижимать стол к низу
    const spare = H * (1 - foot) - (low - top) * F - H * 0.04;
    if (spare > 0) oy -= spare * 0.42;
    key = '';
  }
  // камера для «3D» (table-render.js): тот же зал, но кадр подобран по столу; o — угол, отдаление и что должно поместиться
  function camera(w, h, ratio, o) {
    cv = document.getElementById('cv'); W = Math.round(w); H = Math.round(h); dpr = ratio;
    sn = Math.sin(o.th); cs = Math.cos(o.th); cy = 0.2 + o.D * cs; cz = o.D * sn;
    F = 1; ox = oy = 0;
    const top = project(0, o.top[0], o.top[1])[1], low = project(0, o.low[0], o.low[1])[1], side = project(o.side[0], o.side[1], o.side[2])[0];
    F = Math.min(W / 2 / side, (H - o.foot - o.head) / (low - top));
    ox = W / 2; oy = o.head - top * F + Math.max(0, H - o.foot - o.head - (low - top) * F) * 0.5;
  }
  const poly = (c, pts, fill, stroke, lw) => {
    c.beginPath(); pts.forEach((p, i) => { const q = project(p[0], p[1], p[2]); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); });
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1; c.stroke(); }
  };
  const quad = (c, x0, x1, y0, y1, z, fill) => poly(c, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], fill);
  const isClassic = () => Render.art === 'original';

  /* ── Зал (неподвижный слой) ── */
  function layer() { const m = document.createElement('canvas'); m.width = Math.round(W * dpr); m.height = Math.round(H * dpr); const c = m.getContext('2d'); c.scale(dpr, dpr); return [m, c]; }
  function buildHall() {
    const [m, c] = layer(), back = -5.2, wallTop = 4, classic = isClassic(), hz = project(0, back, FLOOR)[1];
    if (classic) {
      let g = c.createLinearGradient(0, 0, 0, Math.max(40, hz));
      g.addColorStop(0, '#f4efe2'); g.addColorStop(1, '#e6dcc6');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      // окна: небо, рамы, свет
      const win = (x0, x1, z0, z1, f) => poly(c, [[x0, back, z0], [x1, back, z0], [x1, back, z1], [x0, back, z1]], f);
      g = c.createLinearGradient(0, project(0, back, 3)[1], 0, project(0, back, 0.45)[1]); g.addColorStop(0, '#8fc8ee'); g.addColorStop(1, '#e2f3fb');
      for (let i = -5; i <= 4; i++) {
        const x0 = i * 1.5 + 0.12, x1 = x0 + 1.26, xm = (x0 + x1) / 2;
        win(x0 - 0.05, x1 + 0.05, 0.36, wallTop, '#ffffff'); win(x0, x1, 0.42, wallTop, g);
        const t = project(x0 + (i % 2 ? 0.35 : 0.9), back, 0.42);                  // деревья за окном
        c.fillStyle = 'rgba(120,170,110,.6)'; c.beginPath(); c.ellipse(t[0], t[1], 0.34 * t[2], 0.3 * t[2], 0, Math.PI, 0); c.fill();
        win(xm - 0.02, xm + 0.02, 0.4, wallTop, '#ffffff'); win(x0, x1, 1.38, 1.42, '#ffffff');
      }
      win(-9, 9, FLOOR, FLOOR + 0.12, '#cdbf9f');
      // пол: доски уходят вдаль
      quad(c, -9, 9, back, 3, FLOOR, '#cf9f63');
      const r = PC.rng(11), tones = ['#d3a669', '#cb9b5e', '#d0a164', '#c89759'];
      for (let x = -6; x < 6; x += 0.2) for (let y = back - r(); y < 3; y += 1.7) quad(c, x + 0.006, x + 0.194, Math.max(back, y + 0.01), Math.min(3, y + 1.69), FLOOR, tones[Math.floor(r() * 4)]);
      // солнечные прямоугольники от окон
      for (const x of [-2.9, -1.1, 0.7, 2.5]) poly(c, [[x, -3.4, FLOOR], [x + 0.95, -3.4, FLOOR], [x + 1.75, -0.6, FLOOR], [x + 0.75, -0.6, FLOOR]], 'rgba(255,246,205,.34)');
      // бортики площадки
      for (let i = -4; i < 4; i++) {
        const x = i * 1.2;
        poly(c, [[x + 0.03, -3.5, FLOOR], [x + 1.17, -3.5, FLOOR], [x + 1.17, -3.5, -0.06], [x + 0.03, -3.5, -0.06]], i % 2 ? '#2b5f9e' : '#255489');
        poly(c, [[x + 0.03, -3.5, -0.1], [x + 1.17, -3.5, -0.1], [x + 1.17, -3.5, -0.06], [x + 0.03, -3.5, -0.06]], '#eef3f8');
      }
      // тень стола на полу
      poly(c, [[-HW - 0.05, -L, FLOOR], [HW + 0.22, -L, FLOOR], [HW + 0.3, L + 0.1, FLOOR], [-HW + 0.03, L + 0.1, FLOOR]], 'rgba(70,40,10,.34)');
    } else {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#060820'); g.addColorStop(0.5, '#0d1138'); g.addColorStop(1, '#070a26');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      const s = c.createRadialGradient(W / 2, hz, 4, W / 2, hz, W * 0.75);
      s.addColorStop(0, 'rgba(199,125,255,.34)'); s.addColorStop(1, 'rgba(199,125,255,0)');
      c.fillStyle = s; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(0,229,255,.16)'; c.lineWidth = 1;
      const ln = (a, b) => { const p = project(...a), q = project(...b); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); };
      for (let x = -7; x <= 7; x += 0.5) ln([x, back, FLOOR], [x, 3, FLOOR]);
      for (let y = back; y <= 3; y += 0.5) ln([-9, y, FLOOR], [9, y, FLOOR]);
      c.strokeStyle = 'rgba(255,77,210,.5)'; c.lineWidth = 2; ln([-9, back, FLOOR], [9, back, FLOOR]);
    }
    return m;
  }
  function buildTable(drill) {
    const [m, c] = layer(), classic = isClassic(), wall = drill === 'wall', y0 = wall ? 0 : -L, z = 0;
    const line = classic ? '#ffffff' : '#00e5ff', lw = 0.02;
    // ножки
    c.strokeStyle = classic ? '#39424d' : 'rgba(120,140,220,.5)'; c.lineCap = 'round';
    for (const x of [-0.6, 0.6]) for (const y of wall ? [0.25, 1.05] : [-1.05, 1.05]) {
      const a = project(x, y, -0.03), b = project(x, y, FLOOR); c.lineWidth = Math.max(2, 0.035 * a[2]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
    // торец крышки
    poly(c, [[-HW, L, z], [HW, L, z], [HW, L, -0.055], [-HW, L, -0.055]], classic ? '#12386b' : '#0b1a4a');
    const p0 = project(0, y0, z)[1], p1 = project(0, L, z)[1], g = c.createLinearGradient(0, p0, 0, p1);
    if (classic) { g.addColorStop(0, '#4f8fcf'); g.addColorStop(0.35, '#2f74ba'); g.addColorStop(1, '#215c9c'); }
    else { g.addColorStop(0, 'rgba(20,30,92,.96)'); g.addColorStop(1, 'rgba(10,18,62,.96)'); }
    quad(c, -HW, HW, y0, L, z, g);
    if (classic) {                                      // отблеск окон на крышке
      c.save(); c.beginPath(); for (const [i, p] of [[-HW, y0], [HW, y0], [HW, L], [-HW, L]].entries()) { const q = project(p[0], p[1], 0); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); } c.clip();
      for (const x of [-0.62, 0.12]) poly(c, [[x, -L, 0], [x + 0.36, -L, 0], [x + 0.7, L, 0], [x + 0.2, L, 0]], 'rgba(255,255,255,.055)');
      c.restore();
    }
    c.save();
    if (!classic) { c.shadowColor = line; c.shadowBlur = 12; }
    quad(c, -HW, -HW + lw, y0, L, z, line); quad(c, HW - lw, HW, y0, L, z, line);
    quad(c, -HW, HW, L - lw, L, z, line); if (!wall) quad(c, -HW, HW, y0, y0 + lw, z, classic ? line : '#ff4dd2');
    c.globalAlpha = classic ? 0.9 : 0.45; quad(c, -0.0025, 0.0025, y0, L, z, line);
    c.restore();
    if (wall) {                                         // поднятая половина
      const v = (x0, x1, a, b, f) => poly(c, [[x0, 0, a], [x1, 0, a], [x1, 0, b], [x0, 0, b]], f);
      poly(c, [[-HW, 0, WALL_H], [HW, 0, WALL_H], [HW, -0.05, WALL_H], [-HW, -0.05, WALL_H]], classic ? '#12386b' : '#0b1a4a');
      const q = c.createLinearGradient(0, project(0, 0, WALL_H)[1], 0, project(0, 0, 0)[1]);
      if (classic) { q.addColorStop(0, '#3f82c6'); q.addColorStop(1, '#1f5795'); } else { q.addColorStop(0, '#1a2470'); q.addColorStop(1, '#0d1547'); }
      v(-HW, HW, 0, WALL_H, q);
      c.save(); if (!classic) { c.shadowColor = '#ff4dd2'; c.shadowBlur = 12; }
      const f = classic ? '#ffffff' : '#ff4dd2';
      v(-HW, -HW + lw, 0, WALL_H, f); v(HW - lw, HW, 0, WALL_H, f); v(-HW, HW, WALL_H - lw, WALL_H, f);
      c.globalAlpha = 0.9; v(-0.0025, 0.0025, 0, WALL_H, f);
      c.globalAlpha = 1; v(-HW, HW, NET - 0.012, NET + 0.012, f);
      c.restore();
    }
    return m;
  }

  /* ── Эффекты ── */
  function float(x, y, z, text, color, size) { const p = project(x, y, z); floats.push({ x: clamp(p[0], 60, W - 60), y: clamp(p[1], 50, H - 30), text, color, size: size || 18, life: 1 }); }
  function mark(x, y, z, big) { marks.push({ x, y, z, life: 1, big }); if (marks.length > 14) marks.shift(); }
  function shake(a) { shakeA = Math.max(shakeA, a); }
  function puff(x, y, z, n) { const p = project(x, y, z); for (let i = 0; i < n && sparks.length < 60; i++) { const a = Math.random() * 6.28, v = 20 + Math.random() * 70; sparks.push({ x: p[0], y: p[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: 1 }); } }
  function setHint(h) { hint = h; }
  function setLook(l) { look = Object.assign({ hair: '#3a2a20', long: false, skin: '#e8b48c' }, l); }
  function clear() { floats.length = marks.length = trail.length = sparks.length = 0; hint = null; shakeA = 0; body.x = 0.3; key = ''; }
  function update(dt) {
    time += dt;
    for (const [a, v] of [[floats, 0.75], [marks, 1.6], [sparks, 2.2]]) { for (const f of a) f.life -= dt * v; for (let i = a.length - 1; i >= 0; i--) if (a[i].life <= 0) a.splice(i, 1); }
    for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 160 * dt; }
    shakeA *= Math.pow(0.002, dt); if (shakeA < 0.3) shakeA = 0;
  }

  /* ── Предметы ── */
  function drawNet(c, w) {
    const classic = isClassic(), sh = w.netShake || 0, nx = w.netX || 0, n = 28, top = [], bot = [];
    for (let i = 0; i <= n; i++) {
      const x = -NETW + 2 * NETW * i / n, sag = 0.008 * (1 - (x / NETW) ** 2);
      const wob = sh * 0.05 * Math.sin(time * 34) * Math.exp(-((x - nx) ** 2) * 7);
      top.push(project(x, wob, NET - sag)); bot.push(project(x, wob * 0.5, 0.012));
    }
    c.beginPath(); top.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); for (let i = n; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]);
    c.closePath(); c.fillStyle = classic ? 'rgba(18,34,48,.42)' : 'rgba(255,77,210,.12)'; c.fill();
    c.strokeStyle = classic ? 'rgba(235,242,248,.34)' : 'rgba(255,77,210,.4)'; c.lineWidth = 0.8; c.beginPath();
    for (let i = 0; i <= n; i++) { c.moveTo(top[i][0], top[i][1]); c.lineTo(bot[i][0], bot[i][1]); }
    for (const q of [0.33, 0.66]) for (let i = 0; i <= n; i++) { const x = top[i][0] + (bot[i][0] - top[i][0]) * q, y = top[i][1] + (bot[i][1] - top[i][1]) * q; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
    c.stroke();
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = classic ? '#ffffff' : '#ff9be6'; c.lineWidth = Math.max(2, 0.016 * top[0][2]);
    if (!classic) { c.shadowColor = '#ff4dd2'; c.shadowBlur = 10; }
    c.beginPath(); top.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); c.shadowBlur = 0;
    c.strokeStyle = classic ? '#2c3640' : '#ff4dd2'; c.lineWidth = Math.max(2.5, 0.025 * top[0][2]);
    for (const x of [-NETW, NETW]) { const a = project(x, 0, NET + 0.012), b = project(x, 0, -0.04); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
    c.lineCap = 'butt';
  }
  // ракетка: лопасть, накладка, ободок и ручка; ang — наклон ручки
  function drawRacket(c, x, y, z, col, ang, back, scale) {
    const p = project(x, y, z), k = p[2] * (scale || 1), classic = isClassic(), a = 0.082 * k, b = 0.088 * k;
    c.save(); c.translate(p[0], p[1]); c.rotate(ang);
    if (!classic) { c.shadowColor = col; c.shadowBlur = 14; }
    c.fillStyle = classic ? '#b37a42' : '#0b1140'; rr(c, -0.016 * k, 0.06 * k, 0.032 * k, 0.13 * k, 0.012 * k); c.fill();
    if (classic) { c.fillStyle = 'rgba(255,230,180,.5)'; c.fillRect(-0.008 * k, 0.1 * k, 0.006 * k, 0.08 * k); }
    else { c.strokeStyle = col; c.lineWidth = 1.5; c.stroke(); }
    c.fillStyle = classic ? '#e3bd86' : col; c.beginPath(); c.ellipse(0, 0, a, b, 0, 0, 7); c.fill(); c.shadowBlur = 0;
    c.beginPath(); c.ellipse(0, -0.002 * k, a * 0.93, b * 0.93, 0, 0, 7);
    if (classic) {
      const g = c.createRadialGradient(-a * 0.35, -b * 0.4, a * 0.1, 0, 0, a * 1.25);
      g.addColorStop(0, back ? '#4a4d54' : lighten(col)); g.addColorStop(1, back ? '#1d1f24' : col); c.fillStyle = g;
    } else c.fillStyle = hexA('#0a0f38', 0.86);
    c.save(); c.clip(); c.fillRect(-a * 1.1, -b * 1.1, a * 2.2, b * 1.82); c.restore();           // накладка не доходит до ручки
    if (!classic) { c.strokeStyle = hexA(col, 0.8); c.lineWidth = 1.5; c.beginPath(); c.ellipse(0, 0, a * 0.72, b * 0.72, 0, 0, 7); c.stroke(); }
    c.restore();
    return p;
  }
  function lighten(hex) { const n = parseInt(hex.slice(1), 16), f = v => Math.min(255, Math.round(v + (255 - v) * 0.28)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
  const EASE = t => t < 0 ? 0 : t < 0.09 ? t / 0.09 : t < 0.34 ? 1 - (t - 0.09) / 0.25 : 0;      // выпад вперёд после удара
  /* Соперник: фигура за столом; ноги закрывает стол */
  function drawOpponent(c, w, a, col, front) {
    const p = w.pads[1], px = p.px + (p.x - p.px) * a, classic = isClassic();
    if (!front) { body.x += (clamp(px + 0.27, -1.15, 1.3) - body.x) * 0.12; body.y += (Math.min(p.y, -1.6) - 0.3 - body.y) * 0.15; }
    const bx = body.x, by = body.y, q = (x, z) => project(bx + x, by, z), k = q(0, 0.4)[2], bob = 0.008 * Math.sin(time * 5);
    const shirt = col, skin = classic ? look.skin : '#141b50', hair = classic ? look.hair : col, st = classic ? null : col;
    const shape = (pts, fill) => { c.beginPath(); pts.forEach((v, i) => { const s = q(v[0], v[1] + bob); if (i) c.lineTo(s[0], s[1]); else c.moveTo(s[0], s[1]); }); c.closePath(); c.fillStyle = fill; c.fill(); if (st) { c.strokeStyle = st; c.lineWidth = 1.5; c.stroke(); } };
    const limb = (pts, wd, fill) => { c.lineCap = c.lineJoin = 'round'; c.beginPath(); pts.forEach((s, i) => i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1])); if (st) { c.strokeStyle = st; c.lineWidth = wd * k + 3; c.stroke(); } c.strokeStyle = fill; c.lineWidth = wd * k; c.stroke(); };
    const jab = EASE(p.swing), rx = px + p.hx * jab * 0.9, ry = p.y + 0.16 * jab, rz = p.pz + (p.z - p.pz) * a + 0.05 * jab;
    if (!front) {
      if (!st) { const f = project(bx, by, FLOOR); c.fillStyle = 'rgba(60,35,10,.3)'; c.beginPath(); c.ellipse(f[0], f[1], 0.3 * f[2], 0.09 * f[2], 0, 0, 7); c.fill(); }
      for (const s of [-1, 1]) limb([q(s * 0.1, -0.2), q(s * 0.15, FLOOR + 0.04)], 0.1, skin);
      shape([[-0.19, 0.02], [0.19, 0.02], [0.21, -0.33], [0.02, -0.33], [0, -0.2], [-0.02, -0.33], [-0.21, -0.33]], classic ? '#2b3344' : '#0d1240');
      limb([q(0.2, 0.53 + bob), q(0.29, 0.33 + bob), q(0.17, 0.2 + bob)], 0.075, skin);                          // свободная рука
      shape([[-0.22, 0.57], [-0.1, 0.62], [0.1, 0.62], [0.22, 0.57], [0.25, 0.42], [0.185, 0.4], [0.19, -0.03], [-0.19, -0.03], [-0.185, 0.4], [-0.25, 0.42]], classic ? shirt : '#10164a');
      if (classic) { shape([[-0.07, 0.62], [0.07, 0.62], [0, 0.55]], skin); c.fillStyle = 'rgba(255,255,255,.8)'; const s0 = q(-0.19, 0.3 + bob), s1 = q(0.19, 0.3 + bob); c.fillRect(s0[0], s0[1], s1[0] - s0[0], 0.035 * k); }
      // голова
      const h = q(0, 0.76 + bob), hr = 0.1 * k;
      if (look.long) { c.fillStyle = hair; c.beginPath(); c.ellipse(h[0], h[1] + hr * 0.35, hr * 1.16, hr * 1.4, 0, 0, 7); c.fill(); }
      limb([q(0, 0.66 + bob), q(0, 0.61 + bob)], 0.07, skin);
      c.beginPath(); c.ellipse(h[0], h[1], hr * 0.92, hr * 1.1, 0, 0, 7); c.fillStyle = skin; c.fill(); if (st) { c.strokeStyle = st; c.lineWidth = 1.5; c.stroke(); }
      c.fillStyle = hair; c.beginPath(); c.ellipse(h[0], h[1] - hr * 0.35, hr * 1.02, hr * 0.92, 0, Math.PI, 0); c.quadraticCurveTo(h[0] + hr * 0.2, h[1] - hr * 0.75, h[0] - hr * 1.02, h[1] - hr * 0.35); c.fill();
      if (classic) {
        const lx = clamp((project(w.ball.x, 0, 0)[0] - h[0]) / W, -0.4, 0.4) * hr * 0.4;
        c.fillStyle = '#2a211c'; for (const s of [-1, 1]) { c.beginPath(); c.arc(h[0] + s * hr * 0.34 + lx, h[1] + hr * 0.06, Math.max(1, hr * 0.1), 0, 7); c.fill(); }
        c.strokeStyle = '#8a4a34'; c.lineWidth = Math.max(1, hr * 0.09); c.beginPath(); c.arc(h[0] + lx, h[1] + hr * 0.36, hr * 0.24, 0.3, 2.84); c.stroke();
      }
      return;
    }
    // рука с ракеткой — поверх стола
    const hand = project(rx + 0.03, ry, rz - 0.12), sh = q(-0.2, 0.54 + bob), el = q(-0.2 + (rx - bx + 0.2) * 0.45 - 0.05, 0.54 + (rz - 0.12 - 0.54) * 0.62 + bob);
    limb([sh, [sh[0] + (el[0] - sh[0]) * 0.45, sh[1] + (el[1] - sh[1]) * 0.45]], 0.105, classic ? shirt : '#10164a');
    limb([el, [sh[0] + (el[0] - sh[0]) * 0.45, sh[1] + (el[1] - sh[1]) * 0.45]], 0.07, skin);
    limb([el, hand], 0.062, skin);
    drawRacket(c, rx, ry, rz, Render.art === 'original' ? '#c8352b' : col, 0.25 - 0.5 * jab, false, 1.15);
    c.fillStyle = skin; c.beginPath(); c.arc(hand[0], hand[1], 0.04 * k, 0, 7); c.fill(); if (st) { c.strokeStyle = st; c.lineWidth = 1.2; c.stroke(); }
  }
  function drawRobot(c, w) {
    const classic = isClassic(), b = (x0, x1, z0, z1, y, f) => poly(c, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], f, classic ? null : '#ff4dd2', 1.5);
    b(-0.05, 0.05, FLOOR, 0.05, -1.75, classic ? '#4a525c' : '#10164a');
    b(-0.17, 0.17, 0.05, 0.4, -1.7, classic ? '#e8edf2' : '#10164a'); b(-0.17, 0.17, 0.05, 0.12, -1.7, classic ? '#d4362c' : '#1b246b');
    for (let i = 0; i < 3; i++) { const p = project(-0.09 + i * 0.09, -1.7, 0.45); c.fillStyle = classic ? '#ffffff' : '#ffd60a'; c.beginPath(); c.arc(p[0], p[1], 0.045 * p[2], 0, 7); c.fill(); if (classic) { c.strokeStyle = '#c9c2b2'; c.lineWidth = 1; c.stroke(); } }
    const p = project(0, -1.66, 0.27), t = w.phase === 'serve' ? clamp(w.phaseT / 0.9, 0, 1) : 0;
    c.fillStyle = classic ? '#39424d' : '#ff4dd2'; c.beginPath(); c.arc(p[0], p[1], (0.075 + 0.02 * t) * p[2], 0, 7); c.fill();
    c.fillStyle = '#0d1014'; c.beginPath(); c.arc(p[0], p[1], 0.05 * p[2], 0, 7); c.fill();
  }
  function drawTargets(c, w) {
    const classic = isClassic(), cols = classic ? ['#f2c531', '#ee8a2b', '#d4362c'] : ['#51f58b', '#ffd60a', '#ff4dd2'];
    w.d.targets.forEach((t, i) => {
      const p = project(t.x, t.y, 0.002), rx = t.r * p[2], up = project(t.x, t.y - t.r, 0.002)[1], dn = project(t.x, t.y + t.r, 0.002)[1], ry = (dn - up) / 2;
      c.fillStyle = t.hit ? '#ffffff' : cols[i]; c.globalAlpha = t.hit ? 0.95 : 0.88;
      if (!classic) { c.shadowColor = cols[i]; c.shadowBlur = 12; }
      c.beginPath(); c.ellipse(p[0], (up + dn) / 2, rx, ry, 0, 0, 7); c.fill(); c.shadowBlur = 0; c.globalAlpha = 1;
      c.strokeStyle = '#ffffff'; c.lineWidth = 1.6; c.beginPath(); c.ellipse(p[0], (up + dn) / 2, rx * 0.8, ry * 0.8, 0, 0, 7); c.stroke();
      if (t.hit) t.hit = Math.max(0, t.hit - 0.03);
      const fs = Math.max(11, Math.min(rx * 0.95, 17)); label(c, p[0], (up + dn) / 2, String(t.pts), fs, classic ? '#ffffff' : '#0a0f38', classic ? 'rgba(60,20,0,.55)' : null);
    });
  }
  function drawSpot(c, w) {
    const s = w.d.spot; if (!s) return;
    const p = project(s.x, 0, s.z), r = s.r * p[2], classic = isClassic(), pul = 1 + 0.04 * Math.sin(time * 5);
    for (const [q, f] of [[1, classic ? '#ffffff' : '#ffd60a'], [0.78, classic ? '#d4362c' : '#141b50'], [0.5, classic ? '#ffffff' : '#ffd60a'], [0.24, classic ? '#d4362c' : '#141b50']]) { c.fillStyle = f; c.beginPath(); c.arc(p[0], p[1], r * q * pul, 0, 7); c.fill(); }
  }
  function label(c, x, y, str, size, color, shade, w) {
    c.font = `${w || ''} ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (shade) { c.lineWidth = Math.max(2.5, size * 0.2); c.lineJoin = 'round'; c.strokeStyle = shade; c.strokeText(str, x, y); }
    c.fillStyle = color; c.fillText(str, x, y);
  }
  function shadow(c, x, y, z) {
    const on = Math.abs(x) < HW && y < L && y > (table && table.wall ? 0 : -L) && z > -0.02, p = project(x + 0.05 * Math.max(0, z), y, on ? 0.001 : FLOOR), h = on ? z : z - FLOOR;
    const r = 0.026 * p[2] * (1 + h * 0.6);
    c.fillStyle = isClassic() ? `rgba(8,20,45,${clamp(0.5 - h * 0.28, 0.14, 0.5)})` : `rgba(0,0,0,${clamp(0.6 - h * 0.3, 0.2, 0.6)})`;
    c.beginPath(); c.ellipse(p[0], p[1], r, r * (0.4 + 0.3 * sn), 0, 0, 7); c.fill();
  }
  // вращение видно по цвету следа: верхнее — оранжевое, нижнее — голубое, боковое — зелёное
  function spinColor(b) {
    const top = Math.sign(b.vy || 1) * -b.wx, sd = Math.abs(b.wz);
    if (sd > 70 && sd > Math.abs(top) * 0.8) return ['80,220,120', sd / 190];
    if (top > 110) return ['255,140,40', top / 300];
    if (top < -45) return ['90,200,255', -top / 220];
    return ['255,255,255', 0.35];
  }
  function drawBall(c, w, a) {
    const b = w.ball, x = b.px + (b.x - b.px) * a, y = b.py + (b.y - b.py) * a, z = b.pz + (b.z - b.pz) * a;
    const p = project(x, y, z), r = Math.max(3.4, R * 1.35 * p[2]), classic = isClassic();
    if (w.phase === 'serve') trail.length = 0; else { trail.push([p[0], p[1], r]); if (trail.length > 13) trail.shift(); }
    const [rgb, s] = spinColor(b);
    for (let i = 1; i < trail.length; i++) {
      const t = i / trail.length, A = trail[i - 1], B = trail[i];
      c.strokeStyle = `rgba(${rgb},${t * clamp(0.25 + 0.5 * s, 0.25, 0.75)})`; c.lineWidth = B[2] * 1.7 * t; c.lineCap = 'round';
      c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke();
    }
    c.lineCap = 'butt';
    if (classic) {
      const g = c.createRadialGradient(p[0] - r * 0.3, p[1] - r * 0.4, r * 0.1, p[0], p[1], r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.65, '#fbf6ea'); g.addColorStop(1, '#c3b89f'); c.fillStyle = g;
    } else { c.fillStyle = '#ffffff'; c.shadowColor = '#00e5ff'; c.shadowBlur = 16; }
    c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill(); c.shadowBlur = 0;
    if (r > 5 && w.phase !== 'serve') {                       // метка на мяче крутится вместе с ним
      const m = Math.sin(b.rot), sd = Math.abs(b.wz) > Math.abs(b.wx);
      if (Math.cos(b.rot) > 0) { c.fillStyle = classic ? 'rgba(200,60,40,.75)' : 'rgba(255,77,210,.8)'; c.beginPath(); c.ellipse(p[0] + (sd ? m * r * 0.7 : 0), p[1] + (sd ? 0 : m * r * 0.7), r * (sd ? 0.16 : 0.34), r * (sd ? 0.34 : 0.16), 0, 0, 7); c.fill(); }
    }
  }

  /* ── Кадр ── */
  function draw(w, a, ui) {
    const c = ctx, art = Render.art, k = [W, H, dpr, art, w.drill].join(), col = Render.sideCol;
    if (k !== key) { key = k; hall = buildHall(); table = buildTable(w.drill); table.wall = w.drill === 'wall'; }
    let sx = 0, sy = 0;
    if (shakeA && ui.shakeOn) { sx = (Math.random() * 2 - 1) * shakeA; sy = (Math.random() * 2 - 1) * shakeA; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(hall, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, sx * dpr, sy * dpr);
    const human = w.ai[1];
    if (human) drawOpponent(c, w, a, col[1], false);
    if (w.drill === 'targets') drawRobot(c, w);
    const b = w.ball, by = b.py + (b.y - b.py) * a, behind = w.drill !== 'wall' && by < -L && b.z < 0;
    if (behind) drawBall(c, w, a);                                  // мяч упал за дальний край
    c.setTransform(1, 0, 0, 1, Math.round(sx * dpr), Math.round(sy * dpr)); c.drawImage(table, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, sx * dpr, sy * dpr);
    if (w.drill === 'targets') drawTargets(c, w);
    if (w.drill === 'wall') drawSpot(c, w);
    for (const m of marks) { const p = project(m.x, m.y, m.z), r = (0.03 + 0.05 * (1 - m.life)) * p[2]; c.strokeStyle = `rgba(255,255,255,${0.75 * m.life})`; c.lineWidth = m.big ? 2.5 : 1.5; c.beginPath(); c.ellipse(p[0], p[1], r, m.big ? r : r * 0.6, 0, 0, 7); c.stroke(); }
    if (!behind) shadow(c, b.px + (b.x - b.px) * a, by, b.z);
    if (human) drawOpponent(c, w, a, col[1], true);
    if (w.drill === 'wall') { if (!behind) drawBall(c, w, a); }
    else if (by < 0) { if (!behind) drawBall(c, w, a); drawNet(c, w); }
    else { drawNet(c, w); }
    // подсказка: куда прилетит мяч
    if (hint && w.phase === 'rally' && w.st && (w.st.hitter === 1 || w.drill === 'wall')) {
      const p = project(hint.x, hint.y, hint.z), r = 0.1 * p[2];
      c.setLineDash([5, 5]); c.lineWidth = 2; c.strokeStyle = art === 'original' ? 'rgba(255,255,255,.85)' : 'rgba(255,214,10,.8)';
      c.beginPath(); c.arc(p[0], p[1], r, time * 2, time * 2 + 6.283); c.stroke(); c.setLineDash([]);
    }
    // ваша ракетка: чуть прозрачнее, когда мяч перед ней
    const p = w.pads[0], jab = EASE(p.swing), x = p.px + (p.x - p.px) * a + p.hx * jab, y = p.py + (p.y - p.py) * a + p.hy * jab * 0.6 - 0.2 * jab * p.swingP, z = p.pz + (p.z - p.pz) * a;
    const over = w.drill !== 'wall' && by >= 0, front = by > y;
    if (over && !front) drawBall(c, w, a);
    if (Math.abs(y) > L || Math.abs(x) > HW) { const f = project(x, y, FLOOR); c.fillStyle = 'rgba(30,18,5,.22)'; c.beginPath(); c.ellipse(f[0], f[1], 0.09 * f[2], 0.03 * f[2], 0, 0, 7); c.fill(); }
    else { const f = project(x, y, 0.001); c.fillStyle = 'rgba(0,10,30,.25)'; c.beginPath(); c.ellipse(f[0], f[1], 0.08 * f[2], 0.03 * f[2], 0, 0, 7); c.fill(); }
    c.globalAlpha = 0.93; drawRacket(c, x, y, z, art === 'original' ? '#d4362c' : col[0], clamp(-x * 0.55, -0.6, 0.6) - 0.28 + 0.4 * jab, false, 1.3); c.globalAlpha = 1;
    if (over && front) drawBall(c, w, a);
    for (const s of sparks) { c.fillStyle = `rgba(255,248,220,${s.life * 0.8})`; c.beginPath(); c.arc(s.x, s.y, 1.8 * s.life + 0.4, 0, 7); c.fill(); }
    if (w.phase === 'serve' && !w.toss && ui.serveLabel) { const q = project(w.ball.x, w.ball.y, w.ball.z + (w.pt.server ? 0.62 : 0.16)); label(c, clamp(q[0], 70, W - 70), q[1], ui.serveLabel, 13, '#ffffff', 'rgba(10,25,45,.7)'); }
    for (const f of floats) { c.globalAlpha = clamp(f.life * 2, 0, 1); label(c, f.x, f.y - (1 - f.life) * 34, f.text, Math.min(f.size, (W - 20) / Math.max(4, f.text.length) * 1.55), f.color, art === 'original' ? 'rgba(20,30,45,.72)' : 'rgba(5,8,30,.8)'); }
    c.globalAlpha = 1;
    Render.drawBanner(c, W, H, dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('ku-art', () => { key = ''; });
  // детали зала, которыми пользуется «3D»
  const kit = { camera, poly, quad, buildHall, buildTable, drawNet, drawOpponent, label, body, isClassic, lighten };
  return { kit, setLayout, project, unproject, draw, update, float, mark, puff, shake, setHint, setLook, clear, get size() { return [W, H]; } };
})();
