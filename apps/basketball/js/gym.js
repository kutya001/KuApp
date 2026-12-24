'use strict';
/* ═══ Оригинальная графика: настоящая площадка днём ═══
 * Кампания и выживание — двор: небо, дома, деревья, сетка-рабица, крашеный асфальт (там же и ветер).
 * «На время» и конкурс трёхочковых — светлый спортзал: окна, трибуны, паркет.
 * Функции рисуют на переданном холсте один раз — render.js кладёт результат в свой кэш картинок.
 * Координаты фона: низ картинки (y = 0) — линия пола. */
const BBGym = (function () {
  'use strict';
  const on = () => !window.KuTheme || KuTheme.art() !== 'neon';
  // цвета надписей, вспышек и прицела (на поле надписи — с тёмной обводкой, см. style.css)
  const PAL = { cyan: '#ffffff', yellow: '#ffdf3a', purple: '#b88cff', green: '#8cf07a', red: '#ff5a48', blue: '#7fc4ff',
                orange: '#ff8a2a', pink: '#ff9ac0', text: '#ffffff', muted: '#e6ecf2' };
  const BALL = { c1: '#ee8436', c2: '#b04a14', line: '#25130a', glow: '#ee8436' };
  const MONEY = { c1: '#ffe27a', c2: '#c98a10', line: '#3a2400', glow: '#ffc93a' };
  const rect = (c, col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  function grad(c, y0, y1, stops) { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, k]) => g.addColorStop(o, k)); return g; }

  // облако: ком кругов с плоским низом, снизу — лёгкая тень
  function cloud(c, x, y, s, r) {
    c.save(); c.beginPath(); c.rect(x - s * 2, y - s * 2, s * 4, s * 2); c.clip();
    c.fillStyle = grad(c, y - s * 0.7, y, [[0, '#ffffff'], [0.55, '#ffffff'], [1, '#dcebf5']]);
    c.beginPath();
    for (const [dx, rr] of [[-1.05, 0.24], [-0.68, 0.36], [-0.2, 0.52], [0.32, 0.44], [0.76, 0.3], [1.08, 0.18]]) { const q = s * rr * (0.88 + r() * 0.24); c.moveTo(x + dx * s + q, y - q * 0.42); c.arc(x + dx * s, y - q * 0.42, q, 0, 6.2832); }
    c.fill(); c.restore();
  }
  function tree(c, x, y, h, r, dark) {
    rect(c, '#7a5a3c', x - h * 0.025, y - h * 0.45, h * 0.05, h * 0.45);
    const tones = dark ? ['#4f8a48', '#5d9a52', '#6faa5e'] : ['#5b9c4e', '#6db05a', '#86c46c'];
    tones.forEach((col, k) => {
      c.fillStyle = col;
      for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = r() * h * (0.24 - k * 0.05); c.beginPath(); c.arc(x + Math.cos(a) * d - k * h * 0.03, y - h * (0.66 + k * 0.04) + Math.sin(a) * d * 0.9, h * (0.15 - k * 0.03), 0, 6.2832); c.fill(); }
    });
  }

  /* Двор */
  function yard(c, W, H, r) {
    const u = Math.max(0.8, Math.min(1.5, H / 420));
    c.fillStyle = grad(c, -H, 0, [[0, '#3f93d8'], [0.5, '#82bfe9'], [0.85, '#c9e5f4'], [1, '#dff0f6']]); c.fillRect(0, -H, W, H);
    const n = Math.max(3, Math.round(W / 230));
    for (let i = 0; i < n; i++) cloud(c, (i + 0.25 + r() * 0.5) * W / n, -H * (0.58 + (i % 2) * 0.17 + r() * 0.08), (30 + r() * 26) * u, r);
    // дома вдали
    const base = -8 * u; let x = -20 * u;
    const walls = ['#e3cdb0', '#d8b99a', '#cfd6d8', '#e6d9bf', '#c9b1a0'];
    while (x < W) {
      const w = (70 + r() * 70) * u, h = (92 + r() * 66) * u, col = walls[Math.floor(r() * walls.length)];
      rect(c, col, x, base - h, w, h); rect(c, 'rgba(90,70,60,.35)', x - 2, base - h - 3 * u, w + 4, 4 * u);
      rect(c, 'rgba(60,70,90,.10)', x + w * 0.86, base - h, w * 0.14, h);
      const cols = Math.max(3, Math.round(w / (17 * u))), cw = w / cols;
      for (let yy = base - h + 12 * u; yy < base - 16 * u; yy += 19 * u) for (let k = 0; k < cols; k++) {
        rect(c, '#f6f1e6', x + k * cw + cw * 0.24, yy, cw * 0.52, 10 * u); rect(c, r() < 0.5 ? '#7f9fb4' : '#6d8ba1', x + k * cw + cw * 0.3, yy + 1.2 * u, cw * 0.4, 7.6 * u);
      }
      x += w + (r() < 0.4 ? 26 * u : 3);
    }
    // лёгкая дымка: дома дальше площадки
    c.fillStyle = grad(c, -190 * u, -60 * u, [[0, 'rgba(214,234,244,0)'], [1, 'rgba(214,234,244,.42)']]); c.fillRect(0, -190 * u, W, 190 * u);
    for (let k = 0, t = -10 * u; t < W + 20; k++, t += (34 + r() * 46) * u) tree(c, t, base + 4 * u, (62 + r() * 40) * u, r, k % 2);
    // кусты у ограды
    for (let t = 0; t < W + 14; t += 9 * u) { c.fillStyle = r() < 0.5 ? '#4b8a44' : '#5b9a4e'; c.beginPath(); c.arc(t, -7 * u, (7 + r() * 5) * u, 0, 6.2832); c.fill(); }
    // сетка-рабица на столбах
    const fh = Math.min(H * 0.5, 128 * u);
    c.strokeStyle = 'rgba(70,88,96,.34)'; c.lineWidth = 0.8; c.beginPath();
    for (let q = -fh; q < W + fh; q += 9 * u) { c.moveTo(q, 0); c.lineTo(q + fh, -fh); c.moveTo(q, -fh); c.lineTo(q + fh, 0); } c.stroke();
    for (let q = 10 * u; q < W; q += 92 * u) { rect(c, '#5f747c', q, -fh - 3 * u, 3.4 * u, fh + 3 * u); rect(c, '#9db0b6', q + 0.6 * u, -fh - 3 * u, 1 * u, fh + 3 * u); }
    rect(c, '#5f747c', 0, -fh - 1.5 * u, W, 2.6 * u); rect(c, '#a9bac0', 0, -fh - 1.5 * u, W, 0.9 * u);
    rect(c, '#c9c4b6', 0, -5 * u, W, 5 * u); rect(c, '#a39e90', 0, -1.4 * u, W, 1.4 * u);
  }
  /* Крашеный асфальт двора */
  function asphalt(c, W, h, r) {
    c.fillStyle = grad(c, 0, h, [[0, '#4f9c78'], [0.25, '#46906c'], [1, '#377a5a']]); c.fillRect(0, 0, W, h);
    for (let i = 0; i < W * h / 60; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(10,40,30,.10)'; const y = r() * h, s = 0.6 + y / h * 1.4; c.fillRect(r() * W, y, s * 1.6, s); }
    c.strokeStyle = 'rgba(20,60,45,.35)'; c.lineWidth = 0.9;
    for (let i = 0; i < 3; i++) { let x = r() * W, y = h * (0.15 + r() * 0.5); c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (r() - 0.3) * 22; y += r() * 7; c.lineTo(x, y); } c.stroke(); }
    // разметка площадки — видна, когда пола много (телефон стоя)
    if (h > 90) {
      c.lineWidth = 3; c.strokeStyle = 'rgba(244,246,238,.92)';
      c.fillStyle = 'rgba(196,92,58,.85)'; c.beginPath(); c.ellipse(W * 0.5, h * 0.46, W * 0.33, h * 0.17, 0, 0, 6.2832); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(0, h * 0.46); c.lineTo(W * 0.17, h * 0.46); c.moveTo(W * 0.83, h * 0.46); c.lineTo(W, h * 0.46); c.stroke();
    }
    rect(c, '#f2f4ec', 0, 0, W, 2.4);
  }

  /* Спортзал */
  function hall(c, W, H, r) {
    const u = Math.max(0.8, Math.min(1.5, H / 420));
    c.fillStyle = grad(c, -H, 0, [[0, '#a9c3cd'], [0.5, '#93b3c0'], [1, '#86a8b6']]); c.fillRect(0, -H, W, H);
    // окна под потолком: небо и солнечный свет
    const wy = -H + 26 * u, wh = Math.max(34 * u, H * 0.17), ww = 76 * u, gap = 22 * u;
    for (let x = 10 * u; x < W; x += ww + gap) {
      rect(c, '#f3efe4', x - 4 * u, wy - 4 * u, ww + 8 * u, wh + 8 * u);
      c.fillStyle = grad(c, wy, wy + wh, [[0, '#8fcbf0'], [1, '#e8f6fc']]); c.fillRect(x, wy, ww, wh);
      c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.moveTo(x + ww * 0.1, wy + wh); c.lineTo(x + ww * 0.42, wy); c.lineTo(x + ww * 0.6, wy); c.lineTo(x + ww * 0.28, wy + wh); c.fill();
      for (let k = 1; k < 4; k++) rect(c, '#f3efe4', x + ww * k / 4 - 1, wy, 2, wh);
      rect(c, '#f3efe4', x, wy + wh * 0.5 - 1, ww, 2);
    }
    // потолочные балки
    rect(c, '#dfe5e4', 0, -H, W, 12 * u); rect(c, '#b9c6c8', 0, -H + 12 * u, W, 2 * u);
    for (let x = 0; x < W; x += 98 * u) rect(c, '#cbd5d5', x, -H, 9 * u, 22 * u);
    // косые столбы света
    c.fillStyle = 'rgba(255,250,225,.12)';
    for (let x = 10 * u; x < W; x += (ww + gap) * 2) { c.beginPath(); c.moveTo(x, wy); c.lineTo(x + ww, wy); c.lineTo(x + ww * 2.1, 0); c.lineTo(x + ww * 0.6, 0); c.fill(); }
    // деревянные трибуны с болельщиками
    const rows = 4, rh = 17 * u, top = -30 * u - rows * rh;
    const shirts = ['#d8493c', '#f2f2ee', '#2f6fc0', '#f0b93a', '#3f9a62', '#5a5f72', '#e08a4c', '#7fb6d8'], skin = ['#f0c49c', '#d9a274', '#a86f49', '#7d4f33'], hair = ['#3a2618', '#1f1a18', '#7a4a22', '#c89a4c'];
    for (let i = 0; i < rows; i++) {
      const y = top + i * rh;
      rect(c, i % 2 ? '#c89458' : '#d3a064', 0, y, W, rh); rect(c, '#e6bd84', 0, y, W, 3 * u); rect(c, 'rgba(90,50,20,.35)', 0, y + rh - 2 * u, W, 2 * u);
      for (let x = r() * 14 * u; x < W; x += (12 + r() * 13) * u) {
        if (r() < 0.34) continue;
        const s = 4.1 * u, yy = y + 1 * u, col = shirts[Math.floor(r() * shirts.length)];
        c.fillStyle = col; c.beginPath(); c.roundRect(x - s * 1.05, yy - s * 0.2, s * 2.1, s * 2.7, s * 0.7); c.fill();
        c.fillStyle = hair[Math.floor(r() * 4)]; c.beginPath(); c.arc(x, yy - s * 1.05, s * 0.86, 0, 6.2832); c.fill();
        c.fillStyle = skin[Math.floor(r() * 4)]; c.beginPath(); c.arc(x, yy - s * 0.86, s * 0.72, 0, 6.2832); c.fill();
      }
    }
    // мягкая синяя защита стены и плинтус
    const pw = 58 * u;
    for (let x = 0; x < W; x += pw) { c.fillStyle = grad(c, -30 * u, 0, [[0, '#3f7cc4'], [1, '#2a5c9c']]); c.beginPath(); c.roundRect(x + 1, -30 * u, pw - 2, 27 * u, 3 * u); c.fill(); rect(c, 'rgba(255,255,255,.28)', x + 5 * u, -28 * u, pw - 10 * u, 1.6 * u); }
    rect(c, '#6d4a2a', 0, -3 * u, W, 3 * u);
  }
  /* Светлый кленовый паркет в перспективе */
  function parquet(c, W, h, r) {
    c.fillStyle = grad(c, 0, h, [[0, '#f0d2a0'], [0.3, '#e8c088'], [1, '#d7a563']]); c.fillRect(0, 0, W, h);
    const vy = -h * 1.1, X = (bx, y) => W / 2 + (bx - W / 2) * (y - vy) / (h - vy), n = 30, bw = W * 1.7 / n;
    for (let i = 0; i < n; i++) {
      const a = -W * 0.35 + i * bw, b = a + bw;
      let y = -r() * h * 0.3;
      while (y < h) {
        const y2 = y + h * (0.16 + r() * 0.34), t0 = Math.max(0, y), t1 = Math.min(h, y2);
        c.fillStyle = r() < 0.5 ? `rgba(150,86,30,${(r() * 0.17).toFixed(3)})` : `rgba(255,244,214,${(r() * 0.24).toFixed(3)})`;
        if (t1 > t0) { c.beginPath(); c.moveTo(X(a, t0), t0); c.lineTo(X(b, t0), t0); c.lineTo(X(b, t1), t1); c.lineTo(X(a, t1), t1); c.fill(); c.strokeStyle = 'rgba(120,70,24,.28)'; c.lineWidth = 0.7; c.stroke(); }
        y = y2;
      }
    }
    // отсвет окон на лаке
    c.fillStyle = grad(c, 0, h * 0.45, [[0, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']]); c.fillRect(0, 0, W, h * 0.45);
    rect(c, '#2f62a8', 0, 0, W, 3);
  }

  // щит сбоку: белый, с чёрной кромкой и красной чертой квадрата; col — вспышка рамки
  function board(c, w, h, s, col) {
    if (col) { c.fillStyle = col; c.beginPath(); c.roundRect(-3.5, -3.5, w + 7, h + 7, 3); c.fill(); }
    rect(c, '#2b3138', -1, -1, w + 2, h + 2);
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#e6eaec'); g.addColorStop(1, '#a9b2b8');
    c.fillStyle = g; c.fillRect(0.3, 0.3, w - 0.6, h - 0.6);
    rect(c, '#d8301c', 0, h * 0.46, Math.max(1.4, w * 0.45), h * 0.3);
    rect(c, '#2b3138', -1.4, h - Math.max(3, 0.08 * s), w + 2.8, Math.max(3, 0.08 * s));
  }
  // препятствие: доска-барьер в красно-белую полосу
  function barrier(c, w, h) {
    const rr = Math.min(3, w / 2, h / 2), box = () => { c.beginPath(); c.roundRect(0, 0, w, h, rr); };
    c.fillStyle = 'rgba(20,30,40,.28)'; c.beginPath(); c.roundRect(2.5, 3, w, h, rr); c.fill();
    c.fillStyle = '#f7f4ec'; box(); c.fill();
    c.save(); box(); c.clip(); c.strokeStyle = '#d8392a'; c.lineWidth = 9; c.beginPath();
    for (let k = -h; k < w + h; k += 25) { c.moveTo(k, h + 3); c.lineTo(k + h, -3); } c.stroke();
    c.fillStyle = 'rgba(0,0,0,.14)'; if (w > h) c.fillRect(0, h * 0.72, w, h); else c.fillRect(w * 0.72, 0, w, h);
    c.restore();
    c.strokeStyle = '#4a2a20'; c.lineWidth = 1.4; box(); c.stroke();
  }
  // форма игрока: ближняя и дальняя сторона
  const KIT = { sock: ['#ffffff', '#c3cad2'], shorts: ['#b8261c', '#8c1a13'], shoe: ['#2b3138', '#1b2026'], sole: ['#ffffff', '#c8ced4'], sleeve: ['#e2382a', '#a8241a'],
    side: '#a8241a', shirt: '#e2382a', stripe: 'rgba(255,255,255,.95)', band: '#ffffff' };
  return { on, PAL, BALL, MONEY, KIT, yard, asphalt, hall, parquet, board, barrier };
})();
