'use strict';
// === ДВА ВИДА ГРАФИКИ ===
// «Оригинальная» — бильярдная комната: ореховый стол, паркет, ковёр, стены с панелями. «Неон» — прежний вид.
// Общий выбор хранит KuTheme (окно «Настройки», строка «Графика»). Цвет сукна — отдельная настройка
// (billiard_prefs.theme) и действует в обоих видах. Физика и правила от вида не зависят.
const LOOKS = {
  neon: {
    rail: ['#2a0e05', '#55200b', '#7d3616', '#6b2b10', '#471807', '#240b03'], dark: [28, 8, 2], light: [255, 196, 150],
    corner: '#0b0d14', under: '#2a0e05', lamp: 0.13, edge: 0.34, varnish: 0.20, side: [0.21, 0.08, 0.03], fog: [14, 15, 23],
    zone: '0,229,255', zoneText: 'rgba(160,240,255,.85)', sel: '140,235,255', glow: 'rgba(0,229,255,.8)', font: "'Russo One', sans-serif",
    aim: { GREEN: 'rgba(81,245,139,.95)', WHITE: 'rgba(255,255,255,.72)', RED: 'rgba(255,93,125,.9)', YEL: 'rgba(255,214,10,.9)', DIM: 'rgba(255,255,255,.6)' }
  },
  original: {
    rail: ['#4a2912', '#7d4c25', '#b0713a', '#9c602f', '#70411d', '#42240f'], dark: [60, 28, 8], light: [255, 222, 170],
    corner: null, under: '#4a2912', lamp: 0.17, edge: 0.25, varnish: 0.24, side: [0.46, 0.27, 0.13], fog: [58, 44, 33],
    zone: '255,244,214', zoneText: 'rgba(255,248,228,.92)', sel: '255,246,220', glow: 'rgba(60,30,0,.55)', font: "Georgia, 'Times New Roman', serif",
    aim: { GREEN: 'rgba(196,255,150,.95)', WHITE: 'rgba(255,253,244,.8)', RED: 'rgba(255,128,104,.95)', YEL: 'rgba(255,218,92,.95)', DIM: 'rgba(255,253,244,.68)' }
  }
};
let artKind = window.KuTheme && KuTheme.art() === 'neon' ? 'neon' : 'original';
let LOOK = LOOKS[artKind];

// Паркет «ёлочкой»: плашки a×b под 45°, k — точек на мм
function paintParquet(c, w, h, k, seed) {
  const rand = rng(seed), n = 5, a = 95 * k, D = Math.hypot(w, h), N = Math.ceil(D / a) + 2 * n;
  c.save(); c.beginPath(); c.rect(0, 0, w, h); c.clip();
  c.fillStyle = '#4b2d16'; c.fillRect(0, 0, w, h);
  c.translate(w / 2, h / 2); c.rotate(Math.PI / 4); c.translate(-D / 2, -D / 2);
  const gap = Math.max(0.5, 2.5 * k);
  const plank = (x, y, pw, ph) => {
    if (x > D || y > D || x + pw < 0 || y + ph < 0) return;
    const t = rand();
    c.fillStyle = `rgb(${124 + t * 38 | 0},${80 + t * 27 | 0},${44 + t * 17 | 0})`; c.fillRect(x, y, pw - gap, ph - gap);
    if (a < 5) return;                                         // мелкие волокна на такой плашке не видны
    c.fillStyle = 'rgba(60,30,10,.16)';
    for (let i = 0; i < 3; i++) { const q = rand() * 0.86; if (pw > ph) c.fillRect(x, y + ph * q, pw - gap, Math.max(0.6, ph * 0.05)); else c.fillRect(x + pw * q, y, Math.max(0.6, pw * 0.05), ph - gap); }
  };
  for (let i = -n; i < N; i++) for (let x0 = (i % (2 * n)) - 4 * n; x0 < N; x0 += 2 * n) {
    plank(x0 * a, i * a, n * a, a); plank((x0 + n) * a, (i - n + 1) * a, a, n * a);
  }
  c.restore();
}
// Ковёр под столом: винная середина, кремовая и синяя кайма, ромбы
function paintRug(c, cx, cy, w, h, k, veil) {
  const box = (d, col) => { c.fillStyle = col; c.fillRect(cx - w / 2 + d * k, cy - h / 2 + d * k, w - 2 * d * k, h - 2 * d * k); };
  c.save(); c.shadowColor = 'rgba(20,8,0,.5)'; c.shadowBlur = 40 * k; box(0, '#5b1d1f'); c.restore();
  box(28, '#d9c49a'); box(48, '#23365a'); box(218, '#d9c49a'); box(238, '#7a2527');
  const rh = (x, y, s, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); c.fill(); };
  const run = (len, f) => { const m = Math.max(1, Math.round(len / (210 * k))); for (let i = 0; i <= m; i++) f(-len / 2 + len * i / m, i); };
  const X = w / 2 - 133 * k, Y = h / 2 - 133 * k, one = (x, y, i) => { rh(x, y, 62 * k, i % 2 ? '#c9a45c' : '#a8413a'); rh(x, y, 32 * k, '#efe0ba'); rh(x, y, 14 * k, '#23365a'); };
  run(2 * X, (u, i) => { one(cx + u, cy - Y, i); one(cx + u, cy + Y, i); });
  run(2 * Y, (u, i) => { one(cx - X, cy + u, i); one(cx + X, cy + u, i); });
  if (veil) box(0, `rgba(84,28,24,${veil})`);                 // под кнопками узор спокойнее
}

// 2D: комната сверху — вокруг стола. Рисуется один раз на размер экрана и вид, дальше это неподвижный фон
const roomCv = document.createElement('canvas');
roomCv.className = 'bl-room'; roomCv.setAttribute('aria-hidden', 'true');
gameScreen.insertBefore(roomCv, gameScreen.firstChild);
let roomKey = '';
function paintRoom() {
  if (artKind !== 'original' || !gameScreen.classList.contains('active')) return;
  const w = window.innerWidth, h = window.innerHeight, b = canvas.getBoundingClientRect(), k = scale * dpr;
  if (!b.width || !k) return;
  const cx = (b.left + b.width / 2) * dpr, cy = (b.top + b.height / 2) * dpr, key = [w, h, dpr, cx | 0, cy | 0, b.width | 0].join();
  if (key === roomKey) return;
  roomKey = key;
  roomCv.width = Math.round(w * dpr); roomCv.height = Math.round(h * dpr);
  const c = roomCv.getContext('2d'), W = roomCv.width, H = roomCv.height, tw = b.width * dpr, th = b.height * dpr;
  paintParquet(c, W, H, k, 11);
  paintRug(c, cx, cy, tw + 1100 * k, th + 1100 * k, k, 0.6);
  c.save(); c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 130 * k; c.shadowOffsetX = 4 * W;      // мягкая тень стола
  c.fillStyle = '#000'; c.fillRect(cx - tw / 2 - 4 * W, cy - th / 2 + 40 * k, tw, th); c.restore();
  const g = c.createRadialGradient(cx, cy, Math.min(tw, th) * 0.4, cx, cy, Math.hypot(W, H) * 0.62);  // свет ламп над столом
  g.addColorStop(0, 'rgba(30,14,4,.12)'); g.addColorStop(0.45, 'rgba(30,14,4,.42)'); g.addColorStop(1, 'rgba(24,11,3,.74)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}

// 3D: стена комнаты (мм → 2048×512): панели, обои, окна с дневным светом, картины, стойка с киями
function paintWall(LEN, HGT) {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 512;
  const c = cv.getContext('2d'); c.scale(2048 / LEN, 512 / HGT);
  const r = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  r(0, 0, LEN, HGT, '#5f7f5f');
  for (let x = 0; x < LEN; x += 180) r(x, 0, 90, HGT, 'rgba(255,255,230,.07)');
  c.fillStyle = 'rgba(236,224,170,.20)';
  for (let y = 260, q = 0; y < HGT - 1200; y += 210, q++) for (let x = 45 + (q % 2) * 180; x < LEN; x += 360) { c.beginPath(); c.ellipse(x, y, 26, 48, 0, 0, 7); c.fill(); }
  r(0, 0, LEN, 90, '#efe6d2'); r(0, 90, LEN, 22, '#b9a986');
  const y0 = HGT - 1150;                                       // деревянные панели
  r(0, y0, LEN, 1150, '#7a4a25'); r(0, y0, LEN, 46, '#a56a37'); r(0, y0 + 46, LEN, 14, '#472710');
  const pn = Math.round(LEN / 720), pw = LEN / pn;
  for (let i = 0; i < pn; i++) {
    const x = i * pw + 60; r(x, y0 + 130, pw - 120, 790, '#4f2c13'); r(x + 14, y0 + 144, pw - 134, 776, '#99612f'); r(x + 50, y0 + 180, pw - 220, 690, '#865226');
  }
  r(0, HGT - 170, LEN, 170, '#5d3517'); r(0, HGT - 170, LEN, 16, '#9a6231');
  const win = x => {                                           // окно: небо, сад, шторы
    r(x - 60, 300, 1420, 1800, '#efe6d2');
    const g = c.createLinearGradient(0, 360, 0, 2040); g.addColorStop(0, '#a9d3f0'); g.addColorStop(0.62, '#e6f3f8'); g.addColorStop(0.64, '#8fb56b'); g.addColorStop(1, '#5f8d46');
    c.fillStyle = g; c.fillRect(x, 360, 1300, 1680);
    c.fillStyle = '#6f9c4f'; for (const [dx, s] of [[180, 190], [520, 150], [980, 230]]) { c.beginPath(); c.arc(x + dx, 1430, s, 0, 7); c.fill(); }
    r(x + 625, 360, 50, 1680, '#efe6d2'); r(x, 960, 1300, 44, '#efe6d2');
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) r(s < 0 ? x - 190 + i * 62 : x + 1118 + i * 62, 230, 62, 1960, i % 2 ? '#8b2f2b' : '#a23c35');
    r(x - 230, 190, 1760, 60, '#c79a4a'); r(x - 100, 2070, 1500, 60, '#f7efdc');
  };
  const pic = (x, w, h, a, b) => {
    r(x, 620, w, h, '#b88a3c'); r(x + 26, 646, w - 52, h - 52, '#e9ddbf'); r(x + 90, 710, w - 180, h - 180, a);
    c.fillStyle = b; c.beginPath(); c.moveTo(x + 90, 530 + h); c.lineTo(x + w * 0.4, 710 + (h - 180) * 0.35); c.lineTo(x + w * 0.62, 710 + (h - 180) * 0.7); c.lineTo(x + w * 0.78, 710 + (h - 180) * 0.5); c.lineTo(x + w - 90, 530 + h); c.closePath(); c.fill();
  };
  const rack = x => {                                          // стойка с киями и полка с шарами
    r(x, 560, 900, 1560, '#4f2c13'); r(x + 30, 590, 840, 1500, '#8d5729'); r(x + 30, 1980, 840, 50, '#4f2c13'); r(x + 30, 820, 840, 34, '#4f2c13');
    for (let i = 0; i < 6; i++) { const q = x + 115 + i * 134; r(q - 9, 650, 18, 760, '#e8cf9a'); r(q - 14, 1410, 28, 570, i % 2 ? '#3a1407' : '#222020'); }
  };
  const L = LEN / 11150;
  win(1050 * L); pic(3150 * L, 900, 720, '#cfe0e4', '#7d8f86'); rack(4900 * L); pic(6650 * L, 720, 900, '#ecd9ae', '#a8744a'); win(8450 * L);
  c.setTransform(1, 0, 0, 1, 0, 0);
  const s = c.createLinearGradient(0, 0, 0, 512); s.addColorStop(0, 'rgba(40,20,5,.30)'); s.addColorStop(0.35, 'rgba(40,20,5,.04)'); s.addColorStop(1, 'rgba(40,20,5,.34)');
  c.fillStyle = s; c.fillRect(0, 0, 2048, 512);
  return cv;
}
// 3D: пол комнаты w×h мм с ковром, светом ламп и тенью стола
function paintFloor(w, h) {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 2048;
  const c = cv.getContext('2d'), k = 2048 / w;                 // рисуем в масштабе ширины, затем растягиваем по высоте
  c.scale(1, w / h); const H = h * k;
  paintParquet(c, 2048, H, k, 11);
  paintRug(c, 1024, H / 2, (FULL_W + 2000) * k, (FULL_H + 2000) * k, k);
  c.save(); c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = 260 * k; c.shadowOffsetX = 8192; c.fillStyle = '#000';
  c.fillRect(1024 - FULL_W * k * 0.47 - 8192, H / 2 - FULL_H * k * 0.45, FULL_W * k * 0.94, FULL_H * k * 0.9); c.restore();
  const g = c.createRadialGradient(1024, H / 2, H * 0.2, 1024, H / 2, 1300);
  g.addColorStop(0, 'rgba(30,14,4,.06)'); g.addColorStop(1, 'rgba(30,14,4,.52)');
  c.fillStyle = g; c.fillRect(0, 0, 2048, H);
  return cv;
}

// Меню: стол с пирамидой над кнопками (только в оригинальной графике)
let heroKey = '';
function paintHero() {
  const cv = $('menu-hero'); if (!cv || artKind !== 'original' || !cv.offsetWidth) return;
  const q = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(cv.offsetWidth * q), key = w + ':' + currentThemeIndex;
  if (key === heroKey) return;
  heroKey = key;
  cv.width = w; cv.height = Math.round(w * FULL_H / FULL_W);
  const c = cv.getContext('2d'), k = w / FULL_W, base = () => { c.setTransform(k, 0, 0, k, RAIL_W * k, RAIL_W * k); };
  base(); drawStaticTable(c); base();
  const spots = [[HOUSE_X * 0.8, TABLE_H * 0.62, 0]], S = R * 1.5;   // шары на картинке крупнее настоящих
  for (let i = 0, n = 1; i < 5; i++) for (let j = 0; j <= i; j++) spots.push([BACK_SPOT_X - 160 + i * S * 1.76, TABLE_H / 2 + (j - i / 2) * S * 2.04, n++]);
  for (const [x, y, n] of spots) {
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(x + 9, y + 12, S * 1.05, 0, 7); c.fill();
    const g = c.createRadialGradient(x - S * 0.35, y - S * 0.4, S * 0.1, x, y, S);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, n ? '#f3ecd8' : '#f6c53a'); g.addColorStop(1, n ? '#b9ad8c' : '#a97408');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, S, 0, 7); c.fill();
  }
  const [bx, by] = spots[0], a = Math.atan2(TABLE_H / 2 - by, BACK_SPOT_X - 160 - bx);   // кий у битка
  c.translate(bx, by); c.rotate(a); c.translate(-S - 30, 0);
  c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(-1100, 20, 1100, 18);
  const g = c.createLinearGradient(-1100, 0, 0, 0); g.addColorStop(0, '#3a1407'); g.addColorStop(0.34, '#4d1d0b'); g.addColorStop(0.35, '#d9b26a'); g.addColorStop(0.37, '#e3c690'); g.addColorStop(0.985, '#efdaa8'); g.addColorStop(0.99, '#4f7fb3');
  c.fillStyle = g; c.beginPath(); c.moveTo(-1100, -17); c.lineTo(0, -9); c.lineTo(0, 9); c.lineTo(-1100, 17); c.closePath(); c.fill();
}

// Смена графики на ходу: партия продолжается, кэши картинок пересобираются
function applyArt() {
  artKind = window.KuTheme && KuTheme.art() === 'neon' ? 'neon' : 'original';
  LOOK = LOOKS[artKind];
  Object.assign(AIM, LOOK.aim);
  tableKey = ''; roomKey = ''; heroKey = '';
  if (artKind !== 'original') { roomCv.width = roomCv.height = 0; }
  paintRoom(); paintHero();
}
window.addEventListener('ku-art', applyArt);
