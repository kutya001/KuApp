'use strict';
/* ═══ Рисование ═══
 * Поле (фон, земля, шипы) рисуется один раз в картинку; яблоки, камни, пилы, портал — готовые картинки-спрайты
 * под размер клетки: свечения и градиенты не считаются в каждом кадре. Змея рисуется живьём: тело — цепочка
 * кругов вдоль сглаженного пути. */
function rr(g, x, y, w, h, r) { if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
const isWall = (lv, x, y) => (x < 0 || x >= lv.W || y >= lv.H) ? true : y < 0 ? false : lv.T[y * lv.W + x] === WALL;
const mixHex = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - k) + parseInt(b.substr(i, 2), 16) * k).toString(16).padStart(2, '0')).join('');
// постоянный «случай» клетки: 0…1, n — номер числа
function rnd(x, y, n) {
  let h = (Math.imul(x + 11, 374761393) + Math.imul(y + 7, 668265263) + Math.imul(n + 3, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* ── Краски мира: ночь — неоновая графика, день — оригинальная ── */
const NIGHT = {
  soil: ['#64529f', '#2b2162'], pit: '255,70,110', pitA: 0.42, shade: '4,6,26', shadeA: 0.5, dot: 'rgba(255,255,255,.17)',
  stone: ['rgba(12,8,40,.35)', 'rgba(140,124,214,.5)', 'rgba(206,196,255,.32)'], lit: 'rgba(190,176,255,.32)', dim: 'rgba(8,4,34,.5)', low: 'rgba(8,4,34,.6)',
  blade: ['#37d67a', '#6df0a0'], turf: ['#9dffc0', '#4fe58c', '#179a52'], turfShade: 'rgba(10,6,40,.38)', stem: '#2fbf6b',
  rock: ['#e6eaf6', '#a3abc4', '#565e7d'], dust: ['rgba(190,255,214,.75)', 'rgba(200,196,240,.7)'], apple: 'rgba(4,6,26,.3)'
};
const DAYTIME = {
  soil: ['#b9814a', '#7d4f2c'], pit: '104,18,30', pitA: 0.78, shade: '40,40,60', shadeA: 0.13, dot: 'rgba(255,255,255,.75)',
  stone: ['rgba(60,30,10,.3)', 'rgba(214,170,116,.75)', 'rgba(255,232,196,.6)'], lit: 'rgba(255,226,176,.45)', dim: 'rgba(66,32,10,.42)', low: 'rgba(66,32,10,.5)',
  blade: ['#5fa62a', '#8fd044'], turf: ['#c8ec6a', '#86c93a', '#4d9722'], turfShade: 'rgba(66,32,10,.4)', stem: '#4d9722',
  rock: ['#efebe2', '#b5aea1', '#6f685d'], dust: ['rgba(168,124,78,.8)', 'rgba(222,196,156,.85)'], apple: 'rgba(40,40,60,.25)'
};
let DAY = false, WORLD = NIGHT;
function pickWorld() { DAY = KuTheme.art() === 'original'; WORLD = DAY ? DAYTIME : NIGHT; }
pickWorld();

/* Дневное небо: солнце, облака, холмы и дальний лесок */
function drawDay(g, lv, cs, w, h) {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#55b4ec'); bg.addColorStop(0.65, '#a9ddf6'); bg.addColorStop(1, '#e2f4f7');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const mx = w * 0.82, my = Math.min(h * 0.2, cs * 1.5), mr = cs * 0.55;
  const gr = g.createRadialGradient(mx, my, mr * 0.6, mx, my, cs * 2.6);
  gr.addColorStop(0, 'rgba(255,246,190,.85)'); gr.addColorStop(1, 'rgba(255,246,190,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd94a'; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
  g.fillStyle = '#ffe98a'; g.beginPath(); g.arc(mx - mr * 0.15, my - mr * 0.15, mr * 0.72, 0, 7); g.fill();
  const n = Math.max(2, Math.round(lv.W / 4));
  for (let i = 0; i < n; i++) {                                // облака: круги на ровном основании
    const s = cs * (0.42 + rnd(i, lv.W, 5) * 0.35), x = w * ((i + 0.15 + rnd(i, lv.H, 6) * 0.5) / n), y = h * (0.1 + rnd(i, lv.W, 7) * 0.3) + s;
    for (const [c, dy] of [['rgba(126,178,212,.45)', s * 0.12], ['rgba(255,255,255,.92)', 0]]) {
      g.fillStyle = c; g.beginPath();
      for (const [a, b, r] of [[-0.95, -0.28, 0.32], [-0.35, -0.55, 0.55], [0.35, -0.42, 0.45], [0.95, -0.24, 0.28]]) { g.moveTo(x + (a + r) * s, y + b * s + dy); g.arc(x + a * s, y + b * s + dy, r * s, 0, 7); }
      g.rect(x - 0.95 * s, y - 0.4 * s + dy, 1.9 * s, 0.4 * s); g.fill();
    }
  }
  [['#a7d4c4', 0.56, 0.09, 1.1], ['#8cc6a0', 0.7, 0.07, 1.9]].forEach(([c, y0, amp, f], k) => {
    const top = u => h * (y0 - amp * Math.sin(u * 6.28 * f + k * 2 + lv.W) - amp * 0.4 * Math.sin(u * 15 * f + k));
    g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 40; i++) g.lineTo(i / 40 * w, top(i / 40)); g.lineTo(w, h); g.closePath(); g.fill();
    if (k) for (let i = 0; i < lv.W; i++) {                    // деревца на ближнем холме
      if (rnd(i, 3, 8) < 0.45) continue;
      const u = (i + rnd(i, 4, 9)) / lv.W, x = u * w, y = top(u), r = cs * (0.13 + rnd(i, 5, 10) * 0.1);
      g.fillStyle = '#79b48c'; g.beginPath(); g.moveTo(x, y - r * 3.4); g.lineTo(x + r, y + 1); g.lineTo(x - r, y + 1); g.fill();
    }
  });
}

/* ── Поле ── */
function drawStatic(g, lv, cs) {
  const w = lv.W * cs, h = lv.H * cs;
  if (DAY) drawDay(g, lv, cs, w, h); else drawNight(g, lv, cs, w, h);
  drawLand(g, lv, cs, h);
}
function drawNight(g, lv, cs, w, h) {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0d1444'); bg.addColorStop(0.6, '#1c2368'); bg.addColorStop(1, '#2a1f5c');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  // луна и звёзды
  const mx = w * 0.8, my = Math.min(h * 0.2, cs * 1.6), mr = cs * 0.55;
  let gr = g.createRadialGradient(mx, my, 0, mx, my, cs * 3.2);
  gr.addColorStop(0, 'rgba(170,190,255,.26)'); gr.addColorStop(1, 'rgba(170,190,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(214,224,255,.5)'; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
  g.fillStyle = 'rgba(120,136,206,.32)';
  for (const [a, b, c] of [[-0.3, -0.15, 0.2], [0.25, 0.3, 0.16], [0.22, -0.4, 0.1]]) { g.beginPath(); g.arc(mx + a * mr, my + b * mr, c * mr, 0, 7); g.fill(); }
  for (let i = 0; i < lv.W * 3; i++) {
    g.fillStyle = 'rgba(220,230,255,' + (0.12 + rnd(i, 1, 0) * 0.4).toFixed(2) + ')';
    g.beginPath(); g.arc(rnd(i, 2, 1) * w, rnd(i, 3, 2) * h * 0.6, cs * (0.012 + rnd(i, 4, 3) * 0.022), 0, 7); g.fill();
  }
  // дальние холмы в два слоя
  [['#1d2a72', 0.5, 0.1, 1.1], ['#182158', 0.66, 0.075, 1.9]].forEach(([c, y0, amp, f], n) => {
    g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
    for (let i = 0; i <= 40; i++) { const u = i / 40; g.lineTo(u * w, h * (y0 - amp * Math.sin(u * 6.28 * f + n * 2 + lv.W) - amp * 0.4 * Math.sin(u * 15 * f + n))); }
    g.lineTo(w, h); g.closePath(); g.fill();
  });
}
function drawLand(g, lv, cs, h) {
  let gr;
  // точки по клеткам: помогают считать шаги
  const dot = Math.max(1, cs * 0.032);
  g.fillStyle = WORLD.dot;
  for (let y = 0; y < lv.H; y++) for (let x = 0; x < lv.W; x++)
    if (!lv.T[y * lv.W + x]) { g.beginPath(); g.arc(x * cs + cs / 2, y * cs + cs / 2, dot, 0, 7); g.fill(); }
  // пропасть: тёмно-красная дымка у нижнего края там, где нет земли
  for (let x = 0; x < lv.W; x++) if (lv.T[(lv.H - 1) * lv.W + x] !== WALL) {
    gr = g.createLinearGradient(0, h - cs * 1.5, 0, h);
    gr.addColorStop(0, `rgba(${WORLD.pit},0)`); gr.addColorStop(1, `rgba(${WORLD.pit},${WORLD.pitA})`);
    g.fillStyle = gr; g.fillRect(x * cs, h - cs * 1.5, cs, cs * 1.5);
  }
  // тень под нависающей землёй
  for (let y = 1; y < lv.H; y++) for (let x = 0; x < lv.W; x++) if (lv.T[y * lv.W + x] !== WALL && lv.T[(y - 1) * lv.W + x] === WALL) {
    gr = g.createLinearGradient(0, y * cs, 0, (y + 0.5) * cs);
    gr.addColorStop(0, `rgba(${WORLD.shade},${WORLD.shadeA})`); gr.addColorStop(1, `rgba(${WORLD.shade},0)`);
    g.fillStyle = gr; g.fillRect(x * cs, y * cs, cs, cs * 0.5);
  }
  for (let y = 0; y < lv.H; y++) for (let x = 0; x < lv.W; x++) if (lv.T[y * lv.W + x] === SPIKE) drawSpike(g, lv, x, y, cs);
  for (let y = 0; y < lv.H; y++) for (let x = 0; x < lv.W; x++) if (lv.T[y * lv.W + x] === WALL) drawWall(g, lv, x, y, cs);
  for (let y = 0; y < lv.H; y++) for (let x = 0; x < lv.W; x++) if (lv.T[y * lv.W + x] === WALL && !isWall(lv, x, y - 1)) drawGrass(g, lv, x, y, cs);
}
function drawWall(g, lv, x, y, cs) {
  const up = isWall(lv, x, y - 1), dn = isWall(lv, x, y + 1), lf = isWall(lv, x - 1, y), rt = isWall(lv, x + 1, y);
  const R = cs * 0.28, px = x * cs, py = y * cs, rad = [!up && !lf ? R : 0, !up && !rt ? R : 0, !dn && !rt ? R : 0, !dn && !lf ? R : 0];
  // ниже — темнее; цвет зависит только от высоты, поэтому соседние клетки сливаются без стыков
  const d = y, tone = k => mixHex(...WORLD.soil, Math.max(0, Math.min(1, k / lv.H * 1.5 - 0.5)));
  g.save(); g.beginPath(); rr(g, px, py, cs + (rt ? 0.6 : 0), cs + (dn ? 0.6 : 0), rad); g.clip();
  let gr = g.createLinearGradient(0, py, 0, py + cs);
  gr.addColorStop(0, tone(d)); gr.addColorStop(1, tone(d + 1));
  g.fillStyle = gr; g.fillRect(px, py, cs + 1, cs + 1);
  // камешки в земле: тень, тело, блик
  for (let i = 0; i < 3; i++) {
    if (rnd(x, y, i) < 0.35) continue;
    const ox = px + cs * (0.16 + rnd(x, y, i + 10) * 0.68), oy = py + cs * (up ? 0.12 + rnd(x, y, i + 20) * 0.74 : 0.46 + rnd(x, y, i + 20) * 0.38), r = cs * (0.045 + rnd(x, y, i + 30) * 0.06);
    g.fillStyle = WORLD.stone[0]; g.beginPath(); g.ellipse(ox, oy + r * 0.35, r * 1.2, r * 0.85, 0, 0, 7); g.fill();
    g.fillStyle = WORLD.stone[1]; g.beginPath(); g.ellipse(ox, oy, r * 1.15, r * 0.8, 0, 0, 7); g.fill();
    g.fillStyle = WORLD.stone[2]; g.beginPath(); g.ellipse(ox - r * 0.25, oy - r * 0.25, r * 0.55, r * 0.3, 0, 0, 7); g.fill();
  }
  // открытые бока: слева свет, справа и снизу тень
  const side = (x0, y0, x1, y1, c, X, Y, W, H) => { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, c); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(X, Y, W, H); };
  if (!lf) side(px, 0, px + cs * 0.22, 0, WORLD.lit, px, py, cs * 0.22, cs + 1);
  if (!rt) side(px + cs, 0, px + cs * 0.74, 0, WORLD.dim, px + cs * 0.74, py, cs * 0.26, cs + 1);
  if (!dn) side(0, py + cs, 0, py + cs * 0.68, WORLD.low, px, py + cs * 0.68, cs + 1, cs * 0.32);
  g.restore();
}
function drawGrass(g, lv, x, y, cs) {
  const lf = isWall(lv, x - 1, y), rt = isWall(lv, x + 1, y), px = x * cs, py = y * cs, R = cs * 0.28, gh = cs * 0.2;
  const L = !lf, Rr = !rt;
  // травинки вверх
  for (let i = 0; i < 6; i++) {
    const bx = px + cs * (0.08 + (i + rnd(x, y, 40 + i) * 0.7) / 6.6), bh = cs * (0.07 + rnd(x, y, 50 + i) * 0.1), lean = (rnd(x, y, 60 + i) - 0.5) * cs * 0.1;
    if ((L && bx < px + R * 0.6) || (Rr && bx > px + cs - R * 0.6)) continue;
    g.fillStyle = WORLD.blade[+!(i % 2)];
    g.beginPath(); g.moveTo(bx - cs * 0.028, py + 1.5); g.quadraticCurveTo(bx, py - bh * 0.5, bx + lean, py - bh); g.quadraticCurveTo(bx + cs * 0.03, py - bh * 0.4, bx + cs * 0.028, py + 1.5); g.fill();
  }
  g.save(); g.beginPath(); rr(g, px, py, cs + (rt ? 0.6 : 0), cs, [L ? R : 0, Rr ? R : 0, 0, 0]); g.clip();
  // тень травы на земле, бахрома, верх
  const fringe = (dy, c) => {
    g.fillStyle = c; g.beginPath(); g.moveTo(px - 1, py); g.lineTo(px + cs + 1, py); g.lineTo(px + cs + 1, py + gh + dy);
    for (let i = 5; i >= 0; i--) { const a = px + cs * i / 5, w = cs / 5, dp = cs * (0.05 + rnd(x, y, 70 + i) * 0.12); g.quadraticCurveTo(a + w * 0.5, py + gh + dy + dp * 1.6, a, py + gh + dy); }
    g.lineTo(px - 1, py + gh + dy); g.closePath(); g.fill();
  };
  fringe(cs * 0.06, WORLD.turfShade);
  const gg = g.createLinearGradient(0, py, 0, py + gh * 1.7);
  gg.addColorStop(0, WORLD.turf[0]); gg.addColorStop(0.25, WORLD.turf[1]); gg.addColorStop(1, WORLD.turf[2]);
  fringe(0, gg);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(px, py, cs + 1, Math.max(1, cs * 0.03));
  g.restore();
  // изредка цветок
  if (rnd(x, y, 90) > 0.86 && !lv.T[Math.max(0, y - 1) * lv.W + x]) {
    const fx = px + cs * (0.25 + rnd(x, y, 91) * 0.5), fy = py - cs * 0.13, c = ['#ff8fc7', '#ffe27a', '#a7c4ff'][(rnd(x, y, 92) * 3) | 0];
    g.strokeStyle = WORLD.stem; g.lineWidth = Math.max(1, cs * 0.03); g.beginPath(); g.moveTo(fx, py + 1); g.lineTo(fx, fy); g.stroke();
    g.fillStyle = c; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(fx + Math.cos(i * 1.257) * cs * 0.04, fy + Math.sin(i * 1.257) * cs * 0.04, cs * 0.032, 0, 7); g.fill(); }
    g.fillStyle = '#fff6c8'; g.beginPath(); g.arc(fx, fy, cs * 0.026, 0, 7); g.fill();
  }
}
function drawSpike(g, lv, x, y, cs) {
  // остриём от стены, к которой шипы прикреплены (снизу, сверху, слева, справа)
  let ang = 0;
  if (isWall(lv, x, y + 1)) ang = 0; else if (isWall(lv, x, y - 1)) ang = Math.PI;
  else if (isWall(lv, x - 1, y)) ang = Math.PI / 2; else if (isWall(lv, x + 1, y)) ang = -Math.PI / 2;
  g.save(); g.translate(x * cs + cs / 2, y * cs + cs / 2); g.rotate(ang);
  const base = cs / 2 + 1;
  if (!DAY) {
    const gr = g.createLinearGradient(0, base, 0, -cs * 0.3);
    gr.addColorStop(0, 'rgba(255,70,110,.34)'); gr.addColorStop(1, 'rgba(255,70,110,0)');
    g.fillStyle = gr; g.fillRect(-cs / 2, -cs * 0.3, cs, cs * 0.8);
  }
  const spike = (cx, w, tip) => {
    let q = g.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    q.addColorStop(0, '#ffffff'); q.addColorStop(0.45, '#c3cbe6'); q.addColorStop(0.5, '#8b95b8'); q.addColorStop(1, '#4b5478');
    g.fillStyle = q; g.beginPath(); g.moveTo(cx - w / 2, base); g.quadraticCurveTo(cx - w * 0.16, base * 0.3, cx, tip); g.quadraticCurveTo(cx + w * 0.16, base * 0.3, cx + w / 2, base); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(14,16,44,.6)'; g.lineWidth = Math.max(0.8, cs * 0.025); g.stroke();
    q = g.createLinearGradient(0, tip, 0, tip + cs * 0.26);
    q.addColorStop(0, 'rgba(255,60,100,.95)'); q.addColorStop(1, 'rgba(255,60,100,0)');
    g.save(); g.clip(); g.fillStyle = q; g.fillRect(cx - w, tip, w * 2, cs * 0.26); g.restore();
  };
  spike(-cs * 0.17, cs * 0.3, cs * 0.06); spike(cs * 0.17, cs * 0.3, cs * 0.06);
  spike(-cs * 0.335, cs * 0.31, -cs * 0.14); spike(0, cs * 0.33, -cs * 0.2); spike(cs * 0.335, cs * 0.31, -cs * 0.14);
  g.restore();
}

/* ── Спрайты: рисуются один раз на размер клетки. Начало координат — центр, единица — клетка ── */
const SPR = new Map();
let RD = 1;                                                   // плотность точек холста, на который рисуем сейчас
function sprite(name, cs, half, draw) {
  const key = name + '|' + cs + '|' + RD + DAY;
  let c = SPR.get(key);
  if (!c) {
    if (SPR.size > 48) SPR.clear();
    c = document.createElement('canvas'); c.width = c.height = Math.ceil(cs * half * 2 * RD); c.__h = half;
    const g = c.getContext('2d'); g.setTransform(cs * RD, 0, 0, cs * RD, c.width / 2, c.width / 2); g.lineCap = g.lineJoin = 'round';
    draw(g, cs * RD); SPR.set(key, c);
  }
  return c;
}
// px, py — центр в точках холста
function put(g, c, px, py, cs, rot, sx, sy) {
  const h = c.__h * cs;
  if (!rot && sx === undefined) { g.drawImage(c, px - h, py - h, h * 2, h * 2); return; }
  g.save(); g.translate(px, py); if (rot) g.rotate(rot); if (sx !== undefined) g.scale(sx, sy === undefined ? sx : sy);
  g.drawImage(c, -h, -h, h * 2, h * 2); g.restore();
}
function sprSaw(g, u) {
  const R = 0.47, r = 0.34, n = 11;
  g.beginPath();
  for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a + 0.26) * R, Math.sin(a + 0.26) * R); g.lineTo(Math.cos(a + 0.36) * (R - 0.05), Math.sin(a + 0.36) * (R - 0.05)); }
  g.closePath();
  const gr = g.createRadialGradient(-0.1, -0.1, 0.04, 0, 0, R);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#aab3cf'); gr.addColorStop(0.8, '#7b85a6'); gr.addColorStop(1, '#eef2ff');
  g.fillStyle = gr; g.shadowColor = DAY ? 'rgba(40,40,60,.4)' : 'rgba(255,70,110,.8)'; g.shadowBlur = u * (DAY ? 0.08 : 0.22); g.fill(); g.shadowBlur = 0;
  g.strokeStyle = 'rgba(14,16,44,.65)'; g.lineWidth = 0.03; g.stroke();
  g.strokeStyle = 'rgba(20,24,60,.28)'; g.lineWidth = 0.02;
  for (const q of [0.29, 0.23]) { g.beginPath(); g.arc(0, 0, q, 0, 7); g.stroke(); }
  g.fillStyle = 'rgba(20,24,60,.55)'; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; g.beginPath(); g.arc(Math.cos(a) * 0.23, Math.sin(a) * 0.23, 0.035, 0, 7); g.fill(); }
  const q = g.createRadialGradient(-0.04, -0.04, 0.01, 0, 0, 0.13); q.addColorStop(0, '#ffb3c1'); q.addColorStop(1, '#c4183f');
  g.fillStyle = q; g.beginPath(); g.arc(0, 0, 0.125, 0, 7); g.fill();
  g.fillStyle = '#3a0a18'; g.beginPath(); g.arc(0, 0, 0.045, 0, 7); g.fill();
}
const drawSaw = (g, x, y, cs, t) => put(g, sprite('saw', cs, 0.75, sprSaw), (x + 0.5) * cs, (y + 0.5) * cs, cs, t * 5);
function sprPortal(open) {
  return (g, u) => {
    const R = 0.46;
    if (open) {
      const a = g.createRadialGradient(0, 0, 0.3, 0, 0, 0.95); a.addColorStop(0, 'rgba(190,110,255,.6)'); a.addColorStop(1, 'rgba(190,110,255,0)');
      g.fillStyle = a; g.fillRect(-1, -1, 2, 2);
    }
    let q = g.createLinearGradient(-R, -R, R, R);
    q.addColorStop(0, open ? '#f3d9ff' : '#8a91b4'); q.addColorStop(0.5, open ? '#a94dff' : '#4d5375'); q.addColorStop(1, open ? '#5a1fb8' : '#2b2f4c');
    g.fillStyle = q; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    q = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.84);
    q.addColorStop(0, open ? '#fff' : '#171a30'); q.addColorStop(0.16, open ? '#d79bff' : '#171a30'); q.addColorStop(0.5, open ? '#4b1490' : '#12152a'); q.addColorStop(1, open ? '#16052e' : '#0b0d1c');
    g.fillStyle = q; g.beginPath(); g.arc(0, 0, R * 0.84, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 0.025; g.beginPath(); g.arc(0, 0, R * 0.95, 3.5, 5.1); g.stroke();
  };
}
function sprSwirl(open) {
  return g => {
    g.strokeStyle = open ? 'rgba(236,210,255,.92)' : 'rgba(138,144,176,.42)';
    for (let k = 0; k < 3; k++) for (let s = 0; s < 16; s++) {             // к центру рукав тоньше
      const p = i => { const a = k * 2.094 + i * 0.24, r = 0.37 * (1 - i / 18); return [Math.cos(a) * r, Math.sin(a) * r]; };
      g.lineWidth = 0.055 * (1 - s / 20); g.beginPath(); g.moveTo(...p(s)); g.lineTo(...p(s + 1)); g.stroke();
    }
  };
}
// k — насколько портал открыт (0…1)
function drawPortal(g, x, y, cs, t, k, boost) {
  const cx = (x + 0.5) * cs, cy = (y + 0.5) * cs, al = g.globalAlpha;
  if (k < 1) { put(g, sprite('portal0', cs, 0.5, sprPortal(false)), cx, cy, cs); put(g, sprite('swirl0', cs, 0.5, sprSwirl(false)), cx, cy, cs, -t * 0.5); }
  if (k <= 0) return;
  g.globalAlpha = al * k;
  const p = 1 + (boost ? 0.1 : 0.03) * Math.sin(t * (boost ? 14 : 3.4));
  put(g, sprite('portal1', cs, 1, sprPortal(true)), cx, cy, cs, 0, p);
  put(g, sprite('swirl1', cs, 0.5, sprSwirl(true)), cx, cy, cs, -t * 3, p);
  if (!CALM) {                                                // искры, втягиваются по спирали
    g.fillStyle = '#efd8ff';
    for (let i = 0; i < 6; i++) { const u = (t * 0.55 + i / 6) % 1, a = i * 1.05 - u * 4, r = cs * (0.85 - u * 0.7); g.globalAlpha = al * k * Math.sin(u * Math.PI) * 0.85; g.beginPath(); g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, cs * 0.035 * (1.2 - u * 0.6), 0, 7); g.fill(); }
  }
  g.globalAlpha = al;
}
function sprApple(g, u) {
  const R = 0.3;
  if (!DAY) {
    const a = g.createRadialGradient(0, 0, 0.1, 0, 0, 0.62); a.addColorStop(0, 'rgba(255,80,100,.5)'); a.addColorStop(1, 'rgba(255,80,100,0)');
    g.fillStyle = a; g.fillRect(-0.7, -0.7, 1.4, 1.4);
  }
  const shape = () => {
    g.beginPath(); g.moveTo(0, -R * 0.62);
    g.bezierCurveTo(R * 0.5, -R * 1.12, R * 1.28, -R * 0.72, R * 1.14, R * 0.12); g.bezierCurveTo(R * 1.02, R * 0.86, R * 0.42, R * 1.12, 0, R * 0.88);
    g.bezierCurveTo(-R * 0.42, R * 1.12, -R * 1.02, R * 0.86, -R * 1.14, R * 0.12); g.bezierCurveTo(-R * 1.28, -R * 0.72, -R * 0.5, -R * 1.12, 0, -R * 0.62); g.closePath();
  };
  const gr = g.createRadialGradient(-R * 0.42, -R * 0.4, R * 0.08, 0, R * 0.05, R * 1.35);
  gr.addColorStop(0, '#ffb0b4'); gr.addColorStop(0.3, '#ff4a5e'); gr.addColorStop(0.72, '#dc1a3a'); gr.addColorStop(1, '#8c0a26');
  shape(); g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(80,4,24,.55)'; g.lineWidth = 0.022; g.stroke();
  g.fillStyle = 'rgba(70,4,20,.5)'; g.beginPath(); g.ellipse(0, -R * 0.62, R * 0.34, R * 0.13, 0, 0, 7); g.fill();
  g.strokeStyle = '#7a4518'; g.lineWidth = 0.05; g.beginPath(); g.moveTo(0, -R * 0.6); g.quadraticCurveTo(0.01, -R * 1.05, R * 0.24, -R * 1.3); g.stroke();
  const lf = g.createLinearGradient(0, -R * 1.4, R, -R * 0.8); lf.addColorStop(0, '#a4ffc4'); lf.addColorStop(1, '#1fa85a');
  g.fillStyle = lf; g.beginPath(); g.moveTo(R * 0.14, -R * 0.98); g.quadraticCurveTo(R * 0.5, -R * 1.55, R * 1.02, -R * 1.12); g.quadraticCurveTo(R * 0.62, -R * 0.72, R * 0.14, -R * 0.98); g.fill();
  g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(-R * 0.5, -R * 0.36, R * 0.15, R * 0.27, 0.6, 0, 7); g.fill();
}
function drawApple(g, x, y, cs, t, i, sc) {
  if (sc <= 0.01) return;
  const b = CALM ? 0 : Math.sin(t * 2.4 + i * 1.7), cx = (x + 0.5) * cs;
  g.fillStyle = WORLD.apple; g.beginPath(); g.ellipse(cx, (y + 0.93) * cs, cs * (0.2 - b * 0.015) * sc, cs * 0.05 * sc, 0, 0, 7); g.fill();
  put(g, sprite('apple', cs, 0.7, sprApple), cx, (y + 0.56 + b * 0.03) * cs, cs, CALM ? 0 : Math.sin(t * 1.6 + i) * 0.06, sc);
}
function sprStone(g) {
  const pts = [[-0.3, -0.46], [0.24, -0.47], [0.44, -0.3], [0.47, 0.22], [0.4, 0.48], [-0.4, 0.48], [-0.47, 0.2], [-0.45, -0.28]];
  const shape = k => { g.beginPath(); for (let i = 0; i < 8; i++) { const a = pts[i], b = pts[(i + 1) % 8], m = [(a[0] + b[0]) / 2 * k, (a[1] + b[1]) / 2 * k], p = pts[(i + 7) % 8]; if (!i) g.moveTo((a[0] + p[0]) / 2 * k, (a[1] + p[1]) / 2 * k); g.quadraticCurveTo(a[0] * k, a[1] * k, m[0], m[1]); } g.closePath(); };
  let gr = g.createLinearGradient(-0.3, -0.48, 0.3, 0.48);
  gr.addColorStop(0, WORLD.rock[0]); gr.addColorStop(0.45, WORLD.rock[1]); gr.addColorStop(1, WORLD.rock[2]);
  shape(1); g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(16,18,46,.75)'; g.lineWidth = 0.04; g.stroke();
  g.save(); shape(0.97); g.clip();
  g.fillStyle = 'rgba(255,255,255,.34)'; g.beginPath(); g.moveTo(-0.5, -0.5); g.lineTo(0.5, -0.5); g.lineTo(0.3, -0.33); g.lineTo(-0.3, -0.3); g.lineTo(-0.36, 0.3); g.lineTo(-0.5, 0.5); g.fill();
  g.fillStyle = 'rgba(20,22,58,.26)'; g.beginPath(); g.moveTo(0.5, -0.5); g.lineTo(0.3, -0.33); g.lineTo(0.34, 0.32); g.lineTo(-0.36, 0.34); g.lineTo(-0.5, 0.5); g.lineTo(0.5, 0.5); g.fill();
  g.fillStyle = 'rgba(40,44,84,.3)'; for (const [a, b, c] of [[-0.14, 0.14, 0.05], [0.16, -0.12, 0.06], [0.02, 0.24, 0.03], [-0.2, -0.14, 0.03]]) { g.beginPath(); g.ellipse(a, b, c * 1.3, c, 0, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(34,38,76,.6)'; g.lineWidth = 0.028; g.beginPath(); g.moveTo(-0.08, -0.34); g.lineTo(0.02, -0.14); g.lineTo(-0.06, 0.02); g.moveTo(0.02, -0.14); g.lineTo(0.2, -0.04); g.stroke();
  g.fillStyle = 'rgba(92,220,140,.6)'; for (const [a, r] of [[-0.24, 0.1], [-0.1, 0.075], [0.03, 0.05]]) { g.beginPath(); g.ellipse(a, -0.48, r, r * 0.75, 0, 0, 7); g.fill(); }   // мох
  g.restore();
}
const drawStone = (g, x, y, cs) => put(g, sprite('stone', cs, 0.55, sprStone), (x + 0.5) * cs, (y + 0.5) * cs, cs);

/* ── Змея ── */
/* Точки вдоль тела через ~0,17 клетки, углы скруглены; d — расстояние от головы */
function bodyLine(pts) {
  const out = [], add = (x, y) => { const p = out[out.length - 1]; if (!p) { out.push({ x, y, d: 0 }); return; } const l = Math.hypot(x - p.x, y - p.y); if (l > 1e-4) out.push({ x, y, d: p.d + l }); };
  const to = (x, y) => { const p = out[out.length - 1], l = Math.hypot(x - p.x, y - p.y), n = Math.max(1, Math.ceil(l / 0.17)), x0 = p.x, y0 = p.y; for (let i = 1; i <= n; i++) add(x0 + (x - x0) * i / n, y0 + (y - y0) * i / n); };
  add(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = c ? Math.hypot(c.x - b.x, c.y - b.y) : 0;
    if (!c || l1 < 0.02 || l2 < 0.02 || Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) < 1e-3 * l1 * l2) { to(b.x, b.y); continue; }
    const r = Math.min(0.42, l1 / 2, l2 / 2), ax = b.x - (b.x - a.x) / l1 * r, ay = b.y - (b.y - a.y) / l1 * r, cx = b.x + (c.x - b.x) / l2 * r, cy = b.y + (c.y - b.y) / l2 * r;
    to(ax, ay);
    for (let j = 1; j <= 4; j++) { const u = j / 4, v = 1 - u; add(v * v * ax + 2 * v * u * b.x + u * u * cx, v * v * ay + 2 * v * u * b.y + u * u * cy); }
  }
  return out;
}
const SHADES = {};
const shades = s => SHADES[s.body] || (SHADES[s.body] = { mid: mixHex(s.body, s.dark, 0.42), shine: mixHex(s.body, '#ffffff', 0.38), out: mixHex(s.dark, '#060a24', 0.35) });
/* segs — центры сегментов (в клетках, дробные при анимации), pts — те же точки с углами изгибов.
 * o: ang — угол головы, dead, hideHead, look — куда смотреть, mouth — открыт рот 0…1, bulges — «комки» съеденного */
function drawSnake(g, segs, pts, cs, skin, dir, t, o) {
  if (!segs.length) return;
  o = o || {}; if (DAY) skin = skin.day;                        // днём — спокойные краски без свечения
  const S = shades(skin), P = bodyLine(pts), len = P[P.length - 1].d, C = v => (v + 0.5) * cs;
  const tail = Math.min(1.1, len * 0.6);
  const rad = P.map(p => {
    let r = 0.325;
    if (tail > 0.1) { const q = (len - p.d) / tail; if (q < 1) r *= 0.5 + 0.5 * Math.sin(q * Math.PI / 2); }
    if (o.bulges) for (const b of o.bulges) { const z = (p.d - b) / 0.34; if (z > -2.5 && z < 2.5) r += 0.095 * Math.exp(-z * z); }
    return r;
  });
  // ровная часть тела — одна толстая линия (быстро), а где толщина меняется (хвост, «комки») — короткие отрезки своей толщины
  let m = 0; while (m < P.length && len - P[m].d >= tail) m++;
  const line = w => { g.lineWidth = w * cs; g.beginPath(); g.moveTo(C(P[0].x), C(P[0].y)); for (let i = 1; i < P.length; i++) g.lineTo(C(P[i].x), C(P[i].y)); g.stroke(); };
  const seg = (i, dx, dy, f, e) => {
    for (let h = 0; h < 2; h++) {                              // каждый отрезок — двумя половинами, чтобы сужение шло без ступенек
      const u = h / 2, v = u + 0.5, r = rad[i - 1] + (rad[i] - rad[i - 1]) * (u + 0.25), a = P[i - 1], b = P[i];
      g.lineWidth = Math.max(0.02, r * f + e) * 2 * cs; g.beginPath();
      g.moveTo(C(a.x + (b.x - a.x) * u) + dx * cs, C(a.y + (b.y - a.y) * u) + dy * cs); g.lineTo(C(a.x + (b.x - a.x) * v) + dx * cs, C(a.y + (b.y - a.y) * v) + dy * cs); g.stroke();
    }
  };
  const tube = (col, dx, dy, f, e) => {
    g.strokeStyle = col; g.lineWidth = (0.325 * f + e) * 2 * cs; g.beginPath();
    if (m > 1) { for (let i = 0; i < m; i++) { const x = C(P[i].x) + dx * cs, y = C(P[i].y) + dy * cs; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    for (let i = Math.max(1, m); i < P.length; i++) seg(i, dx, dy, f, e);
    for (let i = 1; i < m; i++) if (rad[i] > 0.33 || rad[i - 1] > 0.33) seg(i, dx, dy, f, e);
  };
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  if (skin.glow && !o.dead) { g.strokeStyle = skin.body; g.globalAlpha = 0.1; line(1.02); g.globalAlpha = 0.16; line(0.86); g.globalAlpha = 1; }
  tube(S.out, 0, 0.012, 1, 0.055);
  tube(S.mid, 0, 0, 1, 0);
  tube(skin.body, -0.012, -0.045, 0.83, 0);
  tube(S.shine, -0.05, -0.145, 0.24, 0);
  // узор: поперечные полосы или ромбики чешуи
  const at = d => { let i = 1; while (i < P.length - 1 && P[i].d < d) i++; const a = P[i - 1], b = P[i], l = b.d - a.d || 1, k = Math.max(0, Math.min(1, (d - a.d) / l)); return { x: C(a.x + (b.x - a.x) * k), y: C(a.y + (b.y - a.y) * k), a: Math.atan2(b.y - a.y, b.x - a.x), r: rad[i] * cs }; };
  if (P.length > 2) {
    if (skin.stripe && !o.dead) {
      g.strokeStyle = skin.stripe; g.lineWidth = cs * 0.13; g.lineCap = 'butt';
      for (let d = 0.72; d < len - 0.12; d += 0.5) {
        const q = at(d), w = q.r * 0.97, nx = -Math.sin(q.a), ny = Math.cos(q.a), bx = Math.cos(q.a) * w * 0.3, by = Math.sin(q.a) * w * 0.3;
        g.beginPath(); g.moveTo(q.x - nx * w, q.y - ny * w); g.quadraticCurveTo(q.x + bx, q.y + by, q.x + nx * w, q.y + ny * w); g.stroke();
      }
      g.lineCap = 'round';
    } else {
      g.fillStyle = skin.dark; g.globalAlpha = 0.36;
      for (let d = 0.72; d < len - 0.2; d += 0.42) {
        const q = at(d), a = q.r * 0.52, b = q.r * 0.36, c = Math.cos(q.a), s = Math.sin(q.a);
        g.beginPath(); g.moveTo(q.x + c * a, q.y + s * a); g.lineTo(q.x - s * b, q.y + c * b); g.lineTo(q.x - c * a, q.y - s * a); g.lineTo(q.x + s * b, q.y - c * b); g.closePath(); g.fill();
      }
      g.globalAlpha = 1;
    }
  }
  if (!o.hideHead) drawHead(g, C(segs[0].x), C(segs[0].y), cs, skin, S, o.ang === undefined ? DIR_ANG[dir] || 0 : o.ang, t, o);
  g.restore();
}
const DIR_ANG = { R: 0, D: Math.PI / 2, L: Math.PI, U: -Math.PI / 2 };
function drawHead(g, hx, hy, cs, skin, S, ang, t, o) {
  g.save(); g.translate(hx, hy); g.rotate(ang); g.scale(cs, cs);
  const m = o.mouth || 0;
  if (!o.dead && !m && t % 3.2 < 0.4) {                        // язычок
    const q = Math.sin(t % 3.2 / 0.4 * Math.PI), L1 = 0.42 + 0.27 * q, w = Math.sin(t * 40) * 0.025;
    g.strokeStyle = '#ff4d6d'; g.lineWidth = 0.05;
    g.beginPath(); g.moveTo(0.38, 0); g.lineTo(L1, w); g.lineTo(L1 + 0.08, w + 0.07); g.moveTo(L1, w); g.lineTo(L1 + 0.08, w - 0.07); g.stroke();
  }
  const skull = (k, dx, dy) => { g.beginPath(); g.ellipse(0.03 + dx, dy, 0.42 * k, 0.4 * k, 0, 0, 7); g.moveTo(0.44 * k + dx, dy); g.ellipse(0.2 + dx, dy, 0.25 * k, 0.29 * k, 0, 0, 7); g.fill(); };
  g.fillStyle = S.out; skull(1.14, 0, 0.0);
  g.fillStyle = S.mid; skull(1, 0, 0);
  // свет всегда сверху, куда бы голова ни смотрела
  const ux = -Math.sin(ang), uy = -Math.cos(ang);
  g.fillStyle = skin.body; skull(0.87, ux * 0.045, uy * 0.045);
  g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.ellipse(-0.06 + ux * 0.23, uy * 0.23, uy * uy > 0.5 ? 0.2 : 0.07, uy * uy > 0.5 ? 0.07 : 0.2, 0, 0, 7); g.fill();
  if (m > 0) {                                                // рот открыт перед яблоком
    g.fillStyle = '#5a0f2a'; g.beginPath(); g.ellipse(0.4, 0, 0.13 * m + 0.02, 0.24 * m, 0, 0, 7); g.fill();
    g.fillStyle = '#ff6f8d'; g.beginPath(); g.ellipse(0.38, 0, 0.07 * m, 0.13 * m, 0, 0, 7); g.fill();
  } else {
    g.fillStyle = 'rgba(10,14,40,.5)'; for (const s of [-1, 1]) { g.beginPath(); g.arc(0.385, s * 0.075, 0.024, 0, 7); g.fill(); }
  }
  const lx = o.look ? o.look[0] : 0.04, ly = o.look ? o.look[1] : 0;
  for (const s of [-1, 1]) {
    const ex = 0.13, ey = s * 0.195;
    if (o.dead) {
      const k = 0.08; g.strokeStyle = '#1c1230'; g.lineWidth = 0.055;
      g.beginPath(); g.moveTo(ex - k, ey - k); g.lineTo(ex + k, ey + k); g.moveTo(ex + k, ey - k); g.lineTo(ex - k, ey + k); g.stroke();
      continue;
    }
    const bl = (t + 0.7) % 4 < 0.16 ? Math.abs(1 - ((t + 0.7) % 4) / 0.08) : 1;       // моргание
    g.fillStyle = S.out; g.beginPath(); g.ellipse(ex, ey, 0.15 * Math.max(0.3, bl), 0.155, 0, 0, 7); g.fill();
    if (bl < 0.25) continue;
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ex, ey, 0.128 * bl, 0.132, 0, 0, 7); g.fill();
    g.fillStyle = '#0f1230'; g.beginPath(); g.ellipse(ex + lx, ey + ly, 0.076 * bl, 0.08, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + lx + ux * 0.03 - 0.012, ey + ly + uy * 0.03, 0.026 * bl, 0, 7); g.fill();
  }
  g.restore();
}
function sprHint(g, u) {
  g.fillStyle = '#ffd60a'; g.shadowColor = '#ffd60a'; g.shadowBlur = DAY ? 0 : u * 0.3;
  g.beginPath(); g.moveTo(0.34, 0); g.lineTo(-0.12, -0.3); g.lineTo(-0.02, 0); g.lineTo(-0.12, 0.3); g.closePath(); g.fill(); g.shadowBlur = 0;
  g.strokeStyle = DAY ? '#7a4200' : 'rgba(255,255,255,.8)'; g.lineWidth = DAY ? 0.05 : 0.03; g.stroke();
}
function drawHint(g, h, d, cs, t) {
  const [dx, dy] = DIRS[d], q = CALM ? 0 : 0.07 * Math.sin(t * 7);
  g.save(); g.globalAlpha = CALM ? 1 : 0.78 + 0.22 * Math.sin(t * 7);
  put(g, sprite('hint', cs, 0.8, sprHint), (h.x + dx * (1 + q) + 0.5) * cs, (h.y + dy * (1 + q) + 0.5) * cs, cs, Math.atan2(dy, dx));
  g.restore();
}

/* ── Частицы: положение считается от времени, от частоты кадров не зависит. Единица — клетка ── */
let parts = [], pops = [];
function emit(n, x, y, colors, o) {
  if (CALM) return;
  o = o || {};
  for (let i = 0; i < n; i++) {
    const a = o.up ? -Math.PI * (0.12 + 0.76 * Math.random()) : Math.random() * 6.283, v = (o.v || 3) * (0.45 + Math.random() * 0.75);
    parts.push({ x: x + (Math.random() - 0.5) * (o.w || 0.3), y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * (o.flat || 1), g: o.g === undefined ? 9 : o.g, r: (o.r || 0.07) * (0.6 + Math.random() * 0.8), c: colors[i % colors.length], t0: performance.now(), life: (o.life || 520) * (0.7 + Math.random() * 0.5) });
  }
  if (parts.length > 160) parts.splice(0, parts.length - 160);
}
function drawParts(g, cs, now) {
  if (parts.length) {
    parts = parts.filter(p => now - p.t0 < p.life);
    for (const p of parts) {
      const s = Math.max(0, now - p.t0) / 1000, k = s * 1000 / p.life;
      g.globalAlpha = 1 - k * k; g.fillStyle = p.c;
      g.beginPath(); g.arc((p.x + p.vx * s + 0.5) * cs, (p.y + p.vy * s + p.g * s * s / 2 + 0.5) * cs, p.r * cs * (1 - k * 0.5), 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
  if (pops.length) {                                          // расходящиеся кольца
    pops = pops.filter(p => now - p.t0 < 460);
    for (const p of pops) {
      const k = Math.max(0, now - p.t0) / 460, q = 1 - (1 - k) * (1 - k);
      g.globalAlpha = (1 - k) * 0.9; g.strokeStyle = p.c; g.lineWidth = cs * 0.1 * (1 - k) + 0.5;
      g.beginPath(); g.arc((p.x + 0.5) * cs, (p.y + 0.5) * cs, cs * (0.3 + q * p.r), 0, 7); g.stroke();
    }
    g.globalAlpha = 1;
  }
}
const ring = (x, y, c, r) => { if (!CALM) pops.push({ x, y, c, r: r || 0.6, t0: performance.now() }); };
