'use strict';
/* ═══ Картинки оригинальной графики: дневные «открытки» без свечения ═══
 * Те же шесть сюжетов, что в art.js, и те же зёрна; какой набор показать — решает Art.render.
 * Рисунки несимметричны и меняют цвет по обеим осям, чтобы кусочки различались. */
const ArtPaint = (() => {
  const TAU = Math.PI * 2;
  const pick = (R, a) => a[Math.floor(R() * a.length)];
  const lin = (c, x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, k]) => g.addColorStop(o, k)); return g; };
  const box = (c, col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const dot = (c, col, x, y, r) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
  const poly = (c, col, pts) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
  function cloud(c, x, y, s, col, low) {
    c.save(); c.beginPath(); c.rect(x - s * 2, y - s * 2, s * 4, s * 2); c.clip();
    c.fillStyle = lin(c, 0, y - s * 0.7, 0, y, [[0, col], [0.5, col], [1, low]]); c.beginPath();
    for (const [dx, r] of [[-1.05, 0.24], [-0.65, 0.36], [-0.15, 0.52], [0.36, 0.42], [0.8, 0.28], [1.1, 0.17]]) { c.moveTo(x + dx * s + r * s, y - r * s * 0.4); c.arc(x + dx * s, y - r * s * 0.4, r * s, 0, TAU); }
    c.fill(); c.restore();
  }
  function gull(c, x, y, s, col) {
    c.strokeStyle = col; c.lineWidth = s * 0.17; c.lineCap = 'round'; c.beginPath();
    c.moveTo(x - s, y - s * 0.12); c.quadraticCurveTo(x - s * 0.5, y - s * 0.6, x, y); c.quadraticCurveTo(x + s * 0.5, y - s * 0.6, x + s, y - s * 0.12); c.stroke(); c.lineCap = 'butt';
  }
  function boat(c, x, y, s, hull, sail) {
    poly(c, sail, [[x - s * 0.04, y - s * 1.5], [x - s * 0.04, y - s * 0.22], [x - s * 0.72, y - s * 0.22]]);
    poly(c, '#fff7e6', [[x + s * 0.06, y - s * 1.32], [x + s * 0.06, y - s * 0.22], [x + s * 0.6, y - s * 0.22]]);
    box(c, '#5a3a22', x - s * 0.035, y - s * 1.55, s * 0.07, s * 1.5);
    poly(c, hull, [[x - s * 0.85, y - s * 0.14], [x + s * 0.85, y - s * 0.14], [x + s * 0.58, y + s * 0.2], [x - s * 0.6, y + s * 0.2]]);
    box(c, '#fff7e6', x - s * 0.82, y - s * 0.14, s * 1.64, s * 0.07);
  }

  /* ── Закат: море, солнечная дорожка, парусник, маяк на мысу ── */
  function sunset(c, S, R) {
    const hz = S * 0.56, sx = S * (0.36 + R() * 0.12), sr = S * 0.085;
    c.fillStyle = lin(c, 0, 0, 0, hz, [[0, '#4a6fae'], [0.36, '#b78fb0'], [0.66, '#f2a879'], [1, '#ffd58a']]); c.fillRect(0, 0, S, hz);
    c.fillStyle = lin(c, 0, 0, S, 0, [[0, 'rgba(255,214,120,.25)'], [0.5, 'rgba(255,214,120,0)'], [1, 'rgba(70,60,130,.35)']]); c.fillRect(0, 0, S, hz);
    dot(c, 'rgba(255,240,190,.35)', sx, hz - sr * 0.7, sr * 1.9); dot(c, 'rgba(255,240,190,.45)', sx, hz - sr * 0.7, sr * 1.4); dot(c, '#fff2b8', sx, hz - sr * 0.7, sr);
    cloud(c, S * 0.2, S * 0.16, S * 0.11, '#f7d3c4', '#d99aa0'); cloud(c, S * 0.72, S * 0.24, S * 0.13, '#f3bfb0', '#b9829f'); cloud(c, S * 0.5, S * 0.35, S * 0.07, '#ffdcb4', '#eba07c');
    c.fillStyle = lin(c, 0, hz, 0, S, [[0, '#e9a47c'], [0.12, '#a07f9a'], [0.5, '#3f6a92'], [1, '#23486f']]); c.fillRect(0, hz, S, S - hz);
    for (let i = 0; i < 90; i++) { const y = hz + R() * R() * S * 0.4, k = (y - hz) / S; c.globalAlpha = 0.25 + R() * 0.5; box(c, R() < 0.5 ? '#ffe2a6' : '#ffc27e', sx + (R() - 0.5) * S * (0.1 + k * 0.7), y, S * (0.02 + k * 0.13), S * (0.003 + k * 0.009)); }
    for (let i = 0; i < 60; i++) { const y = hz + S * 0.05 + R() * S * 0.38; c.globalAlpha = 0.25; box(c, R() < 0.5 ? '#16365a' : '#7fa3bd', R() * S, y, S * (0.03 + R() * 0.06), S * 0.004); }
    c.globalAlpha = 1;
    // мыс с маяком
    c.fillStyle = '#4b5b52'; c.beginPath(); c.moveTo(S, hz - S * 0.13); c.quadraticCurveTo(S * 0.86, hz - S * 0.14, S * 0.77, hz - S * 0.05); c.quadraticCurveTo(S * 0.72, hz - S * 0.01, S * 0.66, hz + S * 0.015); c.lineTo(S, hz + S * 0.04); c.fill();
    c.fillStyle = '#6d7a52'; c.beginPath(); c.moveTo(S, hz - S * 0.13); c.quadraticCurveTo(S * 0.86, hz - S * 0.14, S * 0.78, hz - S * 0.055); c.lineTo(S, hz - S * 0.07); c.fill();
    const lx = S * 0.885, ly = hz - S * 0.12, lh = S * 0.24;
    poly(c, '#fbf3e4', [[lx - S * 0.03, ly], [lx + S * 0.03, ly], [lx + S * 0.02, ly - lh], [lx - S * 0.02, ly - lh]]);
    for (let k = 0; k < 3; k++) { const a = k / 3 + 0.08, w = S * (0.03 - 0.01 * a), y = ly - lh * a; poly(c, '#c8452f', [[lx - w, y], [lx + w, y], [lx + w - S * 0.0016, y - lh * 0.16], [lx - w + S * 0.0016, y - lh * 0.16]]); }
    box(c, '#3b3f46', lx - S * 0.026, ly - lh - S * 0.008, S * 0.052, S * 0.01); box(c, '#ffe58a', lx - S * 0.014, ly - lh - S * 0.036, S * 0.028, S * 0.028); poly(c, '#c8452f', [[lx - S * 0.021, ly - lh - S * 0.036], [lx + S * 0.021, ly - lh - S * 0.036], [lx, ly - lh - S * 0.062]]);
    boat(c, S * (0.6 + R() * 0.05), S * 0.71, S * 0.09, '#7c3222', '#f0653c'); boat(c, S * 0.13, hz + S * 0.045, S * 0.035, '#4a3340', '#fbeedd');
    for (const [x, y, s] of [[0.33, 0.1, 0.026], [0.41, 0.14, 0.018], [0.6, 0.09, 0.022]]) gull(c, S * x, S * y, S * s, '#4a4660');
    // берег: песок, камни, трава
    c.fillStyle = '#e2bf8c'; c.beginPath(); c.moveTo(0, S * 0.84); c.quadraticCurveTo(S * 0.3, S * 0.86, S * 0.52, S * 0.95); c.quadraticCurveTo(S * 0.62, S, S * 0.66, S); c.lineTo(0, S); c.fill();
    c.strokeStyle = 'rgba(255,250,235,.85)'; c.lineWidth = S * 0.008; c.beginPath(); c.moveTo(0, S * 0.837); c.quadraticCurveTo(S * 0.3, S * 0.857, S * 0.525, S * 0.946); c.stroke();
    for (let i = 0; i < 8; i++) dot(c, pick(R, ['#8d7a68', '#a89480', '#6f6256']), S * (0.24 + R() * 0.26), S * (0.955 + R() * 0.035), S * (0.007 + R() * 0.012));
    c.strokeStyle = '#5f7a3c'; c.lineWidth = S * 0.006;
    for (let i = 0; i < 26; i++) { const x = R() * S * 0.2; c.beginPath(); c.moveTo(x, S); c.quadraticCurveTo(x + S * 0.01, S * 0.93, x + (R() - 0.3) * S * 0.06, S * (0.86 + R() * 0.06)); c.stroke(); }
  }

  /* ── Город: улица с цветными домиками днём ── */
  function city(c, S, R) {
    c.fillStyle = lin(c, 0, 0, 0, S * 0.7, [[0, '#5aa9dd'], [1, '#d9eff6']]); c.fillRect(0, 0, S, S * 0.75);
    dot(c, '#ffe27a', S * 0.86, S * 0.13, S * 0.06); cloud(c, S * 0.24, S * 0.13, S * 0.1, '#ffffff', '#dcebf5'); cloud(c, S * 0.62, S * 0.2, S * 0.08, '#ffffff', '#dcebf5');
    const walls = ['#e9a15b', '#f3d37c', '#c96a55', '#8fb6a0', '#7f9cc0', '#e8c7b0', '#d98a8a', '#b7a0c4'], roofs = ['#8c3f2d', '#5c4a44', '#a5522f', '#46586a'];
    for (let i = walls.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [walls[i], walls[j]] = [walls[j], walls[i]]; }
    const gy = S * 0.78, n = 5, w0 = S / n;
    for (let i = 0; i < n; i++) {
      const x = i * w0, h = S * (0.36 + R() * 0.17), y = gy - h, rf = roofs[(i + Math.floor(R() * 2)) % 4], kind = i % 3;
      box(c, walls[i], x, y, w0 + 1, h); box(c, 'rgba(50,30,30,.12)', x + w0 * 0.9, y, w0 * 0.1, h);
      if (kind === 0) poly(c, rf, [[x - S * 0.008, y], [x + w0 + S * 0.008, y], [x + w0 / 2, y - S * 0.11]]);
      else if (kind === 1) { poly(c, rf, [[x - S * 0.006, y], [x + w0 + S * 0.006, y], [x + w0 * 0.84, y - S * 0.07], [x + w0 * 0.16, y - S * 0.07]]); box(c, '#7a4636', x + w0 * 0.62, y - S * 0.11, S * 0.026, S * 0.06); }
      else { box(c, rf, x - S * 0.006, y - S * 0.018, w0 + S * 0.012, S * 0.02); box(c, '#fbf4e6', x, y + S * 0.002, w0, S * 0.008); }
      const rows = Math.floor((h - S * 0.17) / (S * 0.095));
      for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) {
        const wx = x + w0 * (0.17 + k * 0.4), wy = y + S * 0.03 + r * S * 0.095, ww = w0 * 0.25, wh = S * 0.06;
        box(c, '#fbf4e6', wx - S * 0.005, wy - S * 0.005, ww + S * 0.01, wh + S * 0.01); box(c, pick(R, ['#6f97b4', '#87aec6', '#5c84a2']), wx, wy, ww, wh);
        box(c, '#fbf4e6', wx + ww / 2 - S * 0.002, wy, S * 0.004, wh); box(c, 'rgba(255,255,255,.4)', wx, wy, ww * 0.32, wh * 0.45);
        if ((r + k + i) % 3 === 0) { box(c, '#9a5a3a', wx - S * 0.006, wy + wh + S * 0.003, ww + S * 0.012, S * 0.011); for (let q = 0; q < 5; q++) dot(c, pick(R, ['#e2473c', '#f3b83c', '#6aa84f', '#e87aa8']), wx + ww * (q + 0.5) / 5, wy + wh, S * 0.007); }
      }
      const aw = pick(R, ['#c8382e', '#2f7d5b', '#2f64a8']), ay = gy - S * 0.13;   // витрина с навесом
      box(c, '#4a3a34', x + w0 * 0.12, ay + S * 0.03, w0 * 0.76, S * 0.1); box(c, '#a9cbd8', x + w0 * 0.17, ay + S * 0.04, w0 * 0.36, S * 0.07); box(c, '#7a4a2c', x + w0 * 0.6, ay + S * 0.04, w0 * 0.22, S * 0.09);
      for (let k = 0; k < 6; k++) box(c, k % 2 ? '#fff8ec' : aw, x + w0 * (0.08 + k * 0.14), ay, w0 * 0.14 + 0.5, S * 0.034);
    }
    box(c, '#cfc6b8', 0, gy, S, S * 0.055); box(c, '#aaa093', 0, gy + S * 0.05, S, S * 0.009); box(c, '#6b7078', 0, gy + S * 0.059, S, S);
    for (let k = 0; k < 5; k++) box(c, '#f4f1e6', S * (0.02 + k * 0.22), S * 0.925, S * 0.11, S * 0.012);
    for (const [x, s, g] of [[0.2, 0.11, '#5f9a4a'], [0.59, 0.09, '#7bab4c'], [0.965, 0.12, '#4f8a4a']]) {
      box(c, '#6e4c34', S * (x - 0.007), gy - S * 0.1, S * 0.014, S * 0.13);
      for (let k = 0; k < 9; k++) dot(c, k > 5 ? '#93c26a' : g, S * x + (R() - 0.5) * S * s, gy - S * 0.15 + (R() - 0.5) * S * s, S * s * 0.34);
    }
    // машина и велосипедная стойка-фонарь
    const cx = S * (0.36 + R() * 0.08), cy = S * 0.905, q = S * 0.1;
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(cx, cy + q * 0.32, q * 1.15, q * 0.1, 0, 0, TAU); c.fill();
    c.fillStyle = '#d9392c'; c.beginPath(); c.roundRect(cx - q * 1.1, cy - q * 0.22, q * 2.2, q * 0.46, q * 0.14); c.fill();
    c.beginPath(); c.moveTo(cx - q * 0.7, cy - q * 0.2); c.quadraticCurveTo(cx - q * 0.55, cy - q * 0.66, cx - q * 0.2, cy - q * 0.66); c.lineTo(cx + q * 0.25, cy - q * 0.66); c.quadraticCurveTo(cx + q * 0.5, cy - q * 0.64, cx + q * 0.72, cy - q * 0.2); c.fill();
    poly(c, '#cfe6ef', [[cx - q * 0.5, cy - q * 0.22], [cx - q * 0.36, cy - q * 0.55], [cx - q * 0.02, cy - q * 0.55], [cx - q * 0.02, cy - q * 0.22]]); poly(c, '#cfe6ef', [[cx + q * 0.06, cy - q * 0.22], [cx + q * 0.06, cy - q * 0.55], [cx + q * 0.26, cy - q * 0.55], [cx + q * 0.5, cy - q * 0.22]]);
    for (const d of [-0.62, 0.62]) { dot(c, '#23262b', cx + q * d, cy + q * 0.24, q * 0.22); dot(c, '#c9ced4', cx + q * d, cy + q * 0.24, q * 0.1); }
    dot(c, '#ffe89a', cx + q * 1.02, cy - q * 0.04, q * 0.07);
    box(c, '#33404a', S * 0.79, gy - S * 0.26, S * 0.009, S * 0.3); box(c, '#33404a', S * 0.772, gy - S * 0.265, S * 0.045, S * 0.008); box(c, '#fff0b8', S * 0.78, gy - S * 0.305, S * 0.029, S * 0.038); poly(c, '#33404a', [[S * 0.774, gy - S * 0.305], [S * 0.815, gy - S * 0.305], [S * 0.7945, gy - S * 0.33]]);
  }

  /* ── Волны: большая волна с пеной, корабль, рыбы под водой ── */
  function waves(c, S, R) {
    c.fillStyle = lin(c, 0, 0, S, S * 0.4, [[0, '#f7e2b4'], [0.5, '#cfe6e4'], [1, '#8cc3dc']]); c.fillRect(0, 0, S, S);
    dot(c, '#e8583a', S * 0.2, S * 0.17, S * 0.075); cloud(c, S * 0.75, S * 0.14, S * 0.11, '#ffffff', '#e1edf0'); gull(c, S * 0.42, S * 0.13, S * 0.03, '#3a4a5a'); gull(c, S * 0.5, S * 0.18, S * 0.02, '#3a4a5a');
    const cols = ['#9cc9cf', '#66abc0', '#3f8bb0', '#2a6c9c', '#1f4f84', '#173a68'], p0 = R() * 6;
    const crest = () => {                                  // большой гребень слева; низ закрывают ближние волны
      c.fillStyle = '#2f79a6'; c.beginPath(); c.moveTo(0, S * 0.86); c.lineTo(0, S * 0.42); c.bezierCurveTo(S * 0.12, S * 0.26, S * 0.34, S * 0.26, S * 0.43, S * 0.43); c.bezierCurveTo(S * 0.32, S * 0.38, S * 0.24, S * 0.44, S * 0.27, S * 0.56); c.bezierCurveTo(S * 0.3, S * 0.7, S * 0.42, S * 0.78, S * 0.56, S * 0.8); c.lineTo(S * 0.4, S * 0.9); c.fill();
      c.strokeStyle = 'rgba(214,238,240,.8)'; c.lineWidth = S * 0.009;
      for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(S * (0.03 + k * 0.03), S * (0.8 - k * 0.012)); c.bezierCurveTo(S * (0.03 + k * 0.035), S * 0.56, S * (0.08 + k * 0.035), S * (0.36 + k * 0.012), S * (0.27 + k * 0.012), S * (0.345 + k * 0.012)); c.stroke(); }
      for (let k = 0; k < 46; k++) { const t = k / 45, x = S * (0.02 + t * 0.42), y = S * (0.4 - Math.sin(t * 2.5) * 0.115 + (t > 0.8 ? (t - 0.8) * 0.45 : 0)); dot(c, '#fdfbf2', x + (R() - 0.5) * S * 0.02, y + (R() - 0.5) * S * 0.022, S * (0.009 + R() * 0.014)); }
    };
    cols.forEach((col, i) => {
      if (i === 4) crest();
      const y = S * (0.32 + i * 0.115), a = S * (0.02 + i * 0.006), k = 2.1 + (5 - i) * 0.35, ph = p0 + i * 1.7;
      const wave = x => y + Math.sin(x / S * TAU * k / 2 + ph) * a + Math.sin(x / S * TAU * k + ph * 2) * a * 0.4;
      if (i === 1) boat(c, S * 0.7, y + S * 0.005, S * 0.1, '#8c2f22', '#f2c14a');
      c.fillStyle = col; c.beginPath(); c.moveTo(0, S); for (let x = 0; x <= S; x += S / 60) c.lineTo(x, wave(x)); c.lineTo(S, S); c.fill();
      c.strokeStyle = '#fbfaf0'; c.lineWidth = S * (0.007 + i * 0.0012); c.beginPath(); for (let x = 0; x <= S; x += S / 60) c.lineTo(x, wave(x)); c.stroke();
      for (let q = 0; q < 16; q++) { const x = R() * S; dot(c, '#fbfaf0', x, wave(x) - R() * S * 0.012, S * (0.004 + R() * 0.007)); }
      c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = S * 0.004;
      for (let q = 0; q < 7; q++) { const x = R() * S, yy = wave(x) + S * (0.03 + R() * 0.05); c.beginPath(); c.arc(x, yy, S * 0.025, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
    });
    for (const [x, y, s, col, d] of [[0.66, 0.73, 0.045, '#f08a3c', 1], [0.86, 0.8, 0.035, '#f3c33c', -1], [0.74, 0.92, 0.05, '#e5533d', -1], [0.2, 0.93, 0.045, '#f3c33c', 1], [0.48, 0.9, 0.03, '#f6f1e2', 1]]) {
      const X = S * x, Y = S * y, q = S * s; c.fillStyle = col; c.beginPath(); c.ellipse(X, Y, q, q * 0.52, 0, 0, TAU); c.fill();
      poly(c, col, [[X - d * q * 0.8, Y], [X - d * q * 1.55, Y - q * 0.5], [X - d * q * 1.55, Y + q * 0.5]]); box(c, 'rgba(255,255,255,.75)', X - q * 0.12, Y - q * 0.45, q * 0.2, q * 0.9); dot(c, '#1b2430', X + d * q * 0.58, Y - q * 0.12, q * 0.1);
    }
  }

  /* ── Космос: плакат с планетами, ракетой и кометой ── */
  function space(c, S, R) {
    c.fillStyle = lin(c, 0, 0, S, S, [[0, '#1c2b52'], [0.5, '#2c3f6e'], [1, '#5b3f6b']]); c.fillRect(0, 0, S, S);
    for (let i = 0; i < 150; i++) dot(c, pick(R, ['#fff8e0', '#ffe7a8', '#c9dcf2']), R() * S, R() * S, S * (0.0015 + R() * R() * 0.005));
    const ball = (x, y, r, cols, ang) => {                 // планета: полосы и тень с одного бока
      c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); c.translate(x, y); c.rotate(ang);
      cols.forEach((k, i) => { c.fillStyle = k; c.beginPath(); c.ellipse(0, -r + 2 * r * i / cols.length + r / cols.length * 1.4, r * 1.3, r / cols.length * 1.55, 0, 0, TAU); c.fill(); });
      c.rotate(-ang); c.fillStyle = 'rgba(20,18,48,.38)'; c.beginPath(); c.arc(0, 0, r * 1.02, 0, TAU); c.arc(-r * 0.34, -r * 0.28, r * 1.06, 0, TAU, true); c.fill('evenodd'); c.restore();
    };
    ball(S * 0.27, S * 0.3, S * 0.17, ['#f4d9a4', '#e7a865', '#f3cf96', '#cf7d4a', '#efc083', '#d99058', '#f4d9a4'], -0.25);
    c.strokeStyle = '#efdcae'; c.lineWidth = S * 0.02; c.beginPath(); c.ellipse(S * 0.27, S * 0.3, S * 0.27, S * 0.06, -0.25, -0.35, Math.PI + 0.35); c.stroke();
    c.strokeStyle = '#c79a63'; c.lineWidth = S * 0.008; c.beginPath(); c.ellipse(S * 0.27, S * 0.3, S * 0.24, S * 0.048, -0.25, -0.35, Math.PI + 0.35); c.stroke();
    ball(S * 0.82, S * 0.2, S * 0.085, ['#cfe3e8', '#8fbccb', '#b8d6de', '#74a7bb'], 0.4);
    const mx = S * 0.7, my = S * 0.98, mr = S * 0.34;       // луна с кратерами внизу
    dot(c, '#d8d2c4', mx, my, mr); c.save(); c.beginPath(); c.arc(mx, my, mr, 0, TAU); c.clip();
    for (const [a, b, q] of [[-0.18, -0.2, 0.05], [0.1, -0.25, 0.035], [0.02, -0.1, 0.06], [-0.08, -0.29, 0.022], [0.2, -0.13, 0.03], [-0.24, -0.06, 0.03]]) { dot(c, '#b3ab9b', mx + S * a, my + S * b, S * q); dot(c, '#c6beae', mx + S * a + S * q * 0.18, my + S * b + S * q * 0.2, S * q * 0.8); }
    c.restore();
    // ракета
    c.save(); c.translate(S * (0.53 + R() * 0.04), S * 0.47); c.rotate(0.62); const q = S * 0.13;
    poly(c, '#ffd36a', [[-q * 0.22, q * 0.75], [q * 0.22, q * 0.75], [0, q * 1.7]]); poly(c, '#f0653c', [[-q * 0.13, q * 0.75], [q * 0.13, q * 0.75], [0, q * 1.35]]);
    poly(c, '#c8382e', [[-q * 0.3, q * 0.15], [-q * 0.62, q * 0.85], [-q * 0.2, q * 0.7]]); poly(c, '#c8382e', [[q * 0.3, q * 0.15], [q * 0.62, q * 0.85], [q * 0.2, q * 0.7]]);
    c.fillStyle = '#f6f1e4'; c.beginPath(); c.moveTo(0, -q); c.quadraticCurveTo(q * 0.5, -q * 0.35, q * 0.28, q * 0.76); c.lineTo(-q * 0.28, q * 0.76); c.quadraticCurveTo(-q * 0.5, -q * 0.35, 0, -q); c.fill();
    c.save(); c.clip(); box(c, '#c8382e', -q, -q, q * 2, q * 0.42); box(c, 'rgba(40,40,70,.16)', q * 0.1, -q, q, q * 2); c.restore();
    dot(c, '#46586a', 0, -q * 0.18, q * 0.19); dot(c, '#9fd0e2', 0, -q * 0.18, q * 0.13); c.restore();
    // комета и созвездие
    c.fillStyle = lin(c, S * 0.08, S * 0.78, S * 0.34, S * 0.62, [[0, '#fff3cf'], [1, 'rgba(255,243,207,0)']]); c.beginPath(); c.moveTo(S * 0.075, S * 0.755); c.lineTo(S * 0.36, S * 0.59); c.lineTo(S * 0.1, S * 0.8); c.fill(); dot(c, '#fff8e0', S * 0.09, S * 0.78, S * 0.024);
    const st = [[0.6, 0.07], [0.67, 0.12], [0.63, 0.2], [0.55, 0.17], [0.5, 0.24]]; c.strokeStyle = 'rgba(255,240,200,.6)'; c.lineWidth = S * 0.003; c.beginPath(); st.forEach(([x, y]) => c.lineTo(S * x, S * y)); c.stroke(); st.forEach(([x, y]) => dot(c, '#ffe9a8', S * x, S * y, S * 0.009));
    dot(c, '#c8674a', S * 0.12, S * 0.55, S * 0.035); dot(c, '#e08a66', S * 0.112, S * 0.543, S * 0.022); dot(c, '#7fae8a', S * 0.93, S * 0.5, S * 0.045); dot(c, '#a3cba6', S * 0.92, S * 0.49, S * 0.028);
  }

  /* ── Мозаика: рыба и солнце из камешков на светлом шве ── */
  function mosaic(c, S, R) {
    box(c, '#e9e1cf', 0, 0, S, S);
    const n = 34, d = S / n, sx = 0.8, sy = 0.2, P = { sun: ['#f2b32e', '#eda023', '#f7c64f'], ray: ['#f6dc8a', '#f3cf6a'], sky: ['#a9d2dc', '#97c6d4', '#bcdde2', '#8bbccc'], sea1: ['#3f86a6', '#357a9b', '#4c93b0'], sea2: ['#1f5a80', '#286890', '#1a4d70'], sand: ['#d9b27a', '#e2c08c', '#cda267'],
      fish: ['#d9542f', '#e2663a', '#c94726'], fin: ['#f0a63a', '#f4b654'], belly: ['#f6e3c0', '#f1d8ac'], eye: ['#1c2630'], weed: ['#4f8a4a', '#629c55', '#3f7540'] }, fl = R() < 0.5 ? 1 : -1;
    const col = (x, y) => {
      const u = (x - 0.45) * fl, v = y - 0.56, e = u * u / 0.066 + v * v / 0.024;
      if (Math.hypot(u - 0.15, v + 0.035) < 0.021) return P.eye;
      if (e < 1) return u > 0.09 && u < 0.115 ? P.fin : v > 0.05 ? P.belly : Math.sin(u * 62 + Math.abs(v) * 30) > 0.72 ? P.fin : P.fish;
      if (u < -0.21 && u > -0.38 && Math.abs(v) < (-u - 0.2) * 0.85 + 0.012) return P.fin;
      if (u > -0.12 && u < 0.09 && v < 0 && v > -0.235 + Math.abs(u + 0.01) * 0.7) return P.fin;
      if (x < 0.16 && y > 0.6 && Math.sin(y * 26) * 0.03 + 0.07 > x - 0.02 && x > 0.02 + Math.sin(y * 26) * 0.03) return P.weed;
      if (y > 0.88 + Math.sin(x * 9) * 0.025) return P.sand;
      if (y > 0.36 + Math.sin(x * 13) * 0.025) return y > 0.64 + Math.sin(x * 10 + 2) * 0.03 ? P.sea2 : P.sea1;
      const r = Math.hypot(x - sx, y - sy), a = Math.atan2(y - sy, x - sx);
      if (r < 0.1) return P.sun;
      return r < 0.19 && Math.sin(a * 10) > 0.1 ? P.ray : P.sky;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * d, y = j * d, g = d * 0.07, q = () => (R() - 0.5) * d * 0.16;
      poly(c, pick(R, col((i + 0.5) / n, (j + 0.5) / n)), [[x + g + q() * 0.5, y + g + q() * 0.5], [x + d - g + q() * 0.5, y + g + q() * 0.5], [x + d - g + q() * 0.5, y + d - g + q() * 0.5], [x + g + q() * 0.5, y + d - g + q() * 0.5]]);
      c.globalAlpha = 0.12 + R() * 0.14; box(c, '#fff', x + d * 0.16, y + d * 0.14, d * 0.6, d * 0.13); c.globalAlpha = 1;
    }
  }

  /* ── Фигуры: аппликация из цветной бумаги с тенями ── */
  function shapes(c, S, R) {
    const bg = ['#f3ead6', '#cfe3df', '#f6d9b8', '#d7dcef'], o = Math.floor(R() * 4);
    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j], k) => box(c, bg[(k + o) % 4], i * S / 2, j * S / 2, S / 2, S / 2));
    const cols = ['#d8432f', '#f0a92c', '#2f7fb8', '#3f9a68', '#8a4f9c', '#e8788a', '#26415f', '#f7f3e8'], n = 4, kinds = ['circle', 'tri', 'square', 'half', 'star', 'plus', 'ring', 'wave', 'leaf'];
    const shadow = on => { const k = c.getTransform().a; c.shadowColor = on ? 'rgba(50,35,20,.38)' : 'transparent'; c.shadowBlur = on ? 7 * k : 0; c.shadowOffsetX = on ? 2 * k : 0; c.shadowOffsetY = on ? 4 * k : 0; };
    let kp = Math.floor(R() * 9), cp = Math.floor(R() * 8);
    const shape = (k, x, y, s, rot, col) => {
      const m = c.getTransform(); shadow(true); c.translate(x, y); c.rotate(rot); c.fillStyle = col; c.beginPath();
      if (k === 'circle') c.arc(0, 0, s, 0, TAU);
      else if (k === 'tri') { c.moveTo(0, -s * 1.1); c.lineTo(s, s * 0.75); c.lineTo(-s, s * 0.75); c.closePath(); }
      else if (k === 'square') c.rect(-s * 0.85, -s * 0.85, s * 1.7, s * 1.7);
      else if (k === 'half') { c.arc(0, -s * 0.3, s * 1.1, 0, Math.PI); c.closePath(); }
      else if (k === 'star') { for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.5 : s * 1.15, a = i / 10 * TAU - Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); }
      else if (k === 'plus') { const a = s * 0.36; c.rect(-a, -s, a * 2, s * 2); c.rect(-s, -a, s * 2, a * 2); }
      else if (k === 'ring') { c.arc(0, 0, s, 0, TAU); c.moveTo(s * 0.5, 0); c.arc(0, 0, s * 0.5, 0, TAU, true); }
      else if (k === 'leaf') { c.moveTo(0, -s * 1.2); c.quadraticCurveTo(s * 1.1, 0, 0, s * 1.2); c.quadraticCurveTo(-s * 1.1, 0, 0, -s * 1.2); }
      else { c.moveTo(-s * 1.2, -s * 0.2); c.bezierCurveTo(-s * 0.6, -s * 1.1, 0, s * 0.6, s * 1.2, -s * 0.4); c.lineTo(s * 1.2, s * 0.3); c.bezierCurveTo(0, s * 1.3, -s * 0.6, -s * 0.4, -s * 1.2, s * 0.5); c.closePath(); }
      c.fill(); shadow(false); c.setTransform(m);
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = S * (i + 0.5) / n + (R() - 0.5) * S * 0.07, y = S * (j + 0.5) / n + (R() - 0.5) * S * 0.07, s = S * (0.072 + R() * 0.026);
      shape(kinds[kp++ % 9], x, y, s, (R() - 0.5) * 1.1, cols[cp % 8]);
      cp += 1 + (i === n - 1 ? 1 : 0);
      if (R() < 0.6) shape(pick(R, ['circle', 'square', 'tri', 'leaf']), x + S * (R() < 0.5 ? -0.02 : 0.03), y - S * 0.01, s * 0.34, R() * 3, cols[(cp + 3) % 8]);
    }
    for (let i = 0; i < 22; i++) shape(pick(R, ['circle', 'square', 'tri']), R() * S, R() * S, S * (0.008 + R() * 0.01), R() * 3, pick(R, cols));
  }
  return { sunset, city, waves, space, mosaic, shapes };
})();
