'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Оригинальная графика: дневной пиксельный мир — небо, облака, город и кусты, зелёные трубы,
 * песчаная земля. Всё нарисовано здесь кодом: точка рисунка = 2 единицы мира. Картинки готовятся
 * один раз на размер поля и время суток (кэш общий со scene.js), в кадре — только копирование.
 * ═════════════════════════════════════════════════════════════════════════ */
let ORIG = !window.KuTheme || !KuTheme.art || KuTheme.art() === 'original';
const PX = 2, INK = '#4b3340';
// шесть «времён» вместо неоновых тем — тоже меняются каждые 10 очков
const DAYS = [
  { name: 'День', sky: ['#4fbfcf', '#5ec8d4', '#74d2d9'], cloud: '#e6f8e4', cloud2: '#c9efdf', city: '#a6dccf', win: '#c9efdc', bush: '#6fd06a', bush2: '#4fae57', pipe: '#6fbd35', soil: '#e0d793', soil2: '#cbbd74', grass: '#7fcb3f', grass2: '#a8e45f' },
  { name: 'Закат', sky: ['#e98a6a', '#f3a577', '#f9c48c'], cloud: '#ffe7bd', cloud2: '#fbd3a1', city: '#c97b72', win: '#ffdf96', bush: '#8f9f45', bush2: '#6f8038', pipe: '#6fae3a', soil: '#e6cb8c', soil2: '#cfac6b', grass: '#95b13f', grass2: '#bfd162' },
  { name: 'Ночь', sky: ['#123a63', '#17487a', '#1f5a8c'], cloud: '#2f74a3', cloud2: '#296793', city: '#1c4f7d', win: '#f4dd7e', bush: '#23795f', bush2: '#195f4d', pipe: '#58a838', soil: '#b9ad78', soil2: '#9c8f5f', grass: '#4d9a44', grass2: '#72b954', stars: true },
  { name: 'Рассвет', sky: ['#8f9fe0', '#b7a9e2', '#eab7cf'], cloud: '#fdeaf0', cloud2: '#f3d3e2', city: '#a48fc4', win: '#fbe3ee', bush: '#62b98a', bush2: '#479a72', pipe: '#3fae86', soil: '#e3d3a4', soil2: '#cbb684', grass: '#62bb7f', grass2: '#93d9a0' },
  { name: 'Осень', sky: ['#6fb8d6', '#8cc8dc', '#b3dae0'], cloud: '#f6f3e2', cloud2: '#e2e8dc', city: '#a9c4c4', win: '#dce9df', bush: '#e59a3c', bush2: '#c9742d', pipe: '#dd6a3a', soil: '#dcc184', soil2: '#c2a063', grass: '#c99a3a', grass2: '#e6bf5a' },
  { name: 'Зима', sky: ['#7fb9e2', '#9ccbea', '#bfe0f2'], cloud: '#ffffff', cloud2: '#e4f1fa', city: '#9fbfda', win: '#fff3b8', bush: '#f4fbff', bush2: '#cfe3f0', pipe: '#4a96d2', soil: '#dfe9ef', soil2: '#c3d3de', grass: '#eef7fc', grass2: '#ffffff' }
];
const themeName = i => (ORIG ? DAYS : THEMES)[i].name;
const themeTint = i => ORIG ? '#c7631c' : THEMES[i].pipe;

// картинка «крупной точкой»: рисуем в маленький холст и увеличиваем без сглаживания (размеры — в точках рисунка)
function lowCanvas(w, h, paint) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  paint(c.getContext('2d'), c.width, c.height); return c;
}
function pixPic(key, w, h, paint) {
  return cached('o-' + key, w, h, g => {
    const low = lowCanvas(w / PX, h / PX, paint);
    g.imageSmoothingEnabled = false; g.drawImage(low, 0, 0, low.width * PX, low.height * PX);
  });
}
const box = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
function disc(g, c, cx, cy, r) {                       // круг ступеньками
  g.fillStyle = c;
  for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(r * r - y * y + r * 0.6)); g.fillRect(cx - w, cy + y, w * 2, 1); }
}
function lcg(s) { return () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296); }

/* ─── Мир ─── */
function paintSky(g, d, W, H, moonY) {
  box(g, d.sky[0], 0, 0, W, H);
  const y1 = Math.round(H * 0.38), y2 = Math.round(H * 0.62);
  box(g, d.sky[1], 0, y1, W, H); box(g, d.sky[2], 0, y2, W, H);
  for (let x = 0; x < W; x += 4) { box(g, d.sky[1], x, y1 - 2, 2, 1); box(g, d.sky[2], x + 1, y2 - 2, 2, 1); }   // мягкий переход точками
  if (d.stars) {
    const r = lcg(77);
    for (let i = 0; i < W * H / 900; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * H * 0.6); box(g, r() > 0.8 ? '#fff6c9' : '#a9cbe6', x, y, 1, 1); }
    const mx = Math.round(W * (moonY ? 0.86 : 0.8)), my = moonY || 38; disc(g, '#f6eebf', mx, my, 10); disc(g, d.sky[0], mx - 5, my - 3, 9);
  }
}
const oSky = i => pixPic('sky' + i, View.viewW + 2, FE.WORLD_H, (g, W, H) => paintSky(g, DAYS[i], W, H));
// дальний слой: облака у горизонта и город; T — период в точках, H — высота
function paintFar(g, d, T, H, total) {
  const r = lcg(41), puffs = [], houses = [];
  for (let x = 0; x < T; x += 13 + Math.floor(r() * 8)) puffs.push([x, 9 + Math.floor(r() * 9), Math.floor(r() * 12)]);
  for (let x = 2; x < T - 8;) { const w = 9 + Math.floor(r() * 11); houses.push([x, Math.min(w, T - x), 17 + Math.floor(r() * 24), r()]); x += w + (r() > 0.6 ? 3 : 0); }
  for (const dx of [-T, 0, T]) for (const [x, R, u] of puffs) disc(g, d.cloud2, x + dx, H - 46 - u, R + 1);
  for (const dx of [-T, 0, T]) for (const [x, R, u] of puffs) disc(g, d.cloud, x + dx + 1, H - 43 - u, R);
  box(g, d.cloud, 0, H - 44, total, 44);
  for (const dx of [0, T]) for (const [x, w, h, u] of houses) {
    const y = H - 14 - h;
    box(g, d.city, x + dx, y, w, h + 14);
    if (u > 0.66) { box(g, d.city, x + dx + 2, y - 3, w - 4, 3); box(g, d.city, x + dx + (w >> 1), y - 8, 1, 5); }
    const q = lcg(Math.floor(u * 1e6));
    for (let wy = y + 3; wy < H - 16; wy += 5) for (let wx = 2; wx < w - 2; wx += 4) if (q() > 0.35) box(g, d.win, x + dx + wx, wy, 2, 2);
  }
}
function paintBush(g, d, T, H, total) {
  const r = lcg(93), b = [];
  for (let x = 0; x < T; x += 8 + Math.floor(r() * 6)) b.push([x, 5 + Math.floor(r() * 6), Math.floor(r() * 5)]);
  for (const dx of [-T, 0, T]) for (const [x, R, u] of b) disc(g, d.bush2, x + dx, H - 9 - u, R + 1);
  for (const dx of [-T, 0, T]) for (const [x, R, u] of b) disc(g, d.bush, x + dx + 1, H - 7 - u, R);
  box(g, d.bush, 0, H - 8, total, 8);
  for (let x = 3; x < total; x += 13) box(g, d.bush2, x, H - 6, 3, 1);
}
const oFar = (i, near) => pixPic('far' + i + near, FAR_T + 4, 250, (g, W, H) => (near ? paintBush : paintFar)(g, DAYS[i], FAR_T / PX, H, W));
// земля: трава косыми полосами и песок с крупинками; повтор через 24 точки
function paintGround(g, d, W, H, T) {
  box(g, INK, 0, 0, W, 1); box(g, d.grass2, 0, 1, W, 7);
  g.fillStyle = d.grass; for (let y = 0; y < 6; y++) for (let x = -12; x < W; x += 12) g.fillRect(x + 6 - y, 1 + y, 6, 1);
  box(g, d.grass2, 0, 1, W, 1); box(g, mixHex(d.grass, '#2b3a12', 0.45), 0, 7, W, 1);
  box(g, d.soil, 0, 8, W, H - 8); box(g, mixHex(d.soil, '#ffffff', 0.4), 0, 8, W, 1);
  for (let x = 0; x < W; x += T) for (const [a, b, w] of [[2, 13, 3], [11, 18, 2], [17, 12, 2], [7, 23, 3], [20, 22, 2]]) box(g, d.soil2, x + a, b, w, 1);
}
const oGround = i => pixPic('ground' + i, View.viewW + GROUND_T * 2 + 4, FE.WORLD_H - FE.GROUND_Y + 10, (g, W, H) => { g.translate(0, 5); paintGround(g, DAYS[i], W, H, GROUND_T / PX); });
// полосы трубы слева направо: [ширина, оттенок −1…1]
const BANDS = [[2, 0.1], [2, 0.62], [3, 0.38], [2, 0.7], [6, 0.14], [6, 0], [4, -0.22], [99, -0.42]];
function tube(g, c, x, y, w, h) {
  box(g, INK, x, y, w, h);
  let u = x + 1; const end = x + w - 1;
  for (const [bw, k] of BANDS) { const q = Math.min(bw, end - u); if (q <= 0) break; box(g, k >= 0 ? mixHex(c, '#f4ffd8', k) : mixHex(c, '#17301c', -k), u, y, q, h); u += q; }
}
const oTrunk = i => pixPic('trunk' + i, FE.PIPE_W + PIPE_M * 2, FE.GROUND_Y, (g, W, H) => tube(g, DAYS[i].pipe, PIPE_M / PX, 0, FE.PIPE_W / PX, H));
const oCap = i => pixPic('cap' + i, FE.CAP_W + PIPE_M * 2, FE.CAP_H + PIPE_M * 2, g => {
  const m = PIPE_M / PX, w = FE.CAP_W / PX, h = FE.CAP_H / PX, c = DAYS[i].pipe;
  tube(g, c, m, m, w, h);
  box(g, INK, m, m, w, 1); box(g, INK, m, m + h - 1, w, 1);
  box(g, mixHex(c, '#f4ffd8', 0.75), m + 1, m + 1, w - 2, 1); box(g, mixHex(c, '#17301c', 0.5), m + 1, m + h - 2, w - 2, 1);
  for (const [x, y] of [[m, m], [m + w - 1, m], [m, m + h - 1], [m + w - 1, m + h - 1]]) g.clearRect(x, y, 1, 1);
});

/* ─── Крупные цифры и надписи ─── */
const DIG = { 0: '01110 11011 11011 11011 11011 11011 01110', 1: '00110 01110 00110 00110 00110 00110 01111', 2: '01110 11011 00011 00110 01100 11000 11111', 3: '11110 00011 00011 01110 00011 00011 11110',
  4: '00011 00111 01111 11011 11111 00011 00011', 5: '11111 11000 11110 00011 00011 11011 01110', 6: '01110 11000 11110 11011 11011 11011 01110', 7: '11111 00011 00110 00110 01100 01100 01100',
  8: '01110 11011 11011 01110 11011 11011 01110', 9: '01110 11011 11011 01111 00011 00011 01110', '+': '00000 00110 00110 11111 00110 00110 00000', '−': '00000 00000 00000 11111 00000 00000 00000' };
// text — только цифры, «+» и «−»; size — высота цифры в единицах мира
function oDigits(text, size, color) {
  const cell = size / 7, w = text.length * 6 + 3, h = 11;
  return cached('o-d' + text + size + color, w * cell, h * cell, g => {
    const low = lowCanvas(w * 2, h * 2, q => {
      const each = (dx, dy, grow, c) => { q.fillStyle = c; [...text].forEach((ch, n) => (DIG[ch] || '').split(' ').forEach((row, y) => { for (let x = 0; x < 5; x++) if (row[x] === '1') q.fillRect((2 + n * 6 + x) * 2 - grow + dx, (2 + y) * 2 - grow + dy, 2 + grow * 2, 2 + grow * 2); })); };
      each(0, 2, 1, INK); each(0, 0, 1, INK); each(0, 0, 0, color);
    });
    g.imageSmoothingEnabled = false; g.drawImage(low, 0, 0, w * cell, h * cell);
  });
}
function oText(ctx, s, x, y, font, fill, edge) {
  ctx.font = font; ctx.lineJoin = 'round'; ctx.lineWidth = edge || 5; ctx.strokeStyle = INK; ctx.strokeText(s, x, y); ctx.fillStyle = fill; ctx.fillText(s, x, y);
}
// табличка: песочная, с тёмной рамкой — для смены времени суток, ветра и подсказок
function oPlate(ctx, x, y, w, h) {
  ctx.fillStyle = INK; ctx.fillRect(x + 2, y, w - 4, h); ctx.fillRect(x, y + 2, w, h - 4);
  ctx.fillStyle = '#f6efc4'; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
}

/* ─── Птица: 18×14 точек, тело — эллипс хитбокса; у каждой птицы свои краски и приметы ───
 * k контур, b тело, l свет, d тень, y живот, w белок, o зрачок, r клюв, s клюв снизу */
const BIRD_MAP = [
  '......kkkkkk......', '....kkllllkwkk....', '...kllllbbkwwwk...', '..kllbbbbbkwwokk..', '.kbbbbbbbbkwwokk..', '.kbbbbbbbbbkwwwk..',
  'kbbbbbbbbbbbkkkkk.', 'kbbbbbbbbbbkrrrrrk', 'kdbbbbbbbbkrkkkkk.', '.kdbbbbbbbbkssssk.', '.kddbbyyyyyykkkk..', '..kkddyyyyyykk....', '....kkddddkk......', '......kkkk........'];
const WINGS = [['.kkkk..', 'kwwwwk.', 'kwwwwwk', '.kwwwk.', '..kkk..'], ['.kkkkk.', 'kwwwwwk', 'kvvvvvk', '.kkkkk.'], ['.kkkkk.', 'kwwwwk.', 'kvvwk..', '.kvvk..', '..kk...']];
const COATS = {
  neon: { name: 'Канарейка', b: '#f7c52b', l: '#fdeb8c', d: '#dd8c22', y: '#fbe9a8', w: '#ffffff', v: '#f3d9a0', r: '#ee6b32', s: '#d4512a' },
  snegir: { b: '#e6503f', l: '#4a5273', d: '#b8362f', y: '#ee7a62', w: '#ffffff', v: '#8f96b3', r: '#4b4a58', s: '#33323f', cap: '#2f3450' },
  kolibri: { b: '#36b37e', l: '#a5eeb4', d: '#1f7f68', y: '#f07fb4', w: '#ffffff', v: '#b9f2e2', r: '#3f4a5c', s: '#2e3746', bill: 6 },
  phoenix: { b: '#f08a24', l: '#ffd95a', d: '#cf3f22', y: '#ffc23d', w: '#fff3c4', v: '#f25b2a', r: '#f7d23a', s: '#d99a1f', tail: ['#ffd95a', '#f08a24', '#d8402a'], crest: '#f25b2a' },
  crystal: { b: '#7fd3ee', l: '#effcff', d: '#3f8fc7', y: '#c9f3fb', w: '#ffffff', v: '#aee6f5', r: '#e8f7fb', s: '#a7cfe0' },
  ghost: { b: '#e9e6f5', l: '#ffffff', d: '#b6aed6', y: '#f7f4ff', w: '#ffffff', v: '#d2cbea', r: '#a79fcb', s: '#8f86b8', tail: ['#ffffff', '#e9e6f5', '#cfc8e8'] },
  owl: { b: '#a9743f', l: '#d3a269', d: '#7a4e2a', y: '#ecd2a0', w: '#ffe08a', v: '#7f5531', r: '#e0a030', s: '#b97d1f', ears: '#7a4e2a' },
  robot: { b: '#9aa9bf', l: '#dce5f0', d: '#66758f', y: '#b9c6d8', w: '#8ff0ff', v: '#74849e', r: '#76859e', s: '#5b6980', ant: '#e6503f' }
};
const coatOf = s => COATS[s.id] || COATS.neon;
const skinName = s => ORIG && coatOf(s).name || s.name;
const birdLow = new Map();
function birdSprite(skin, wf) {
  const key = skin.id + wf; let c = birdLow.get(key);
  if (c) return c;
  const q = coatOf(skin), OX = 8, OY = 6;                // запас слева на хвост, сверху на хохолок
  c = lowCanvas(36, 26, g => {
    const col = { k: INK, b: q.b, l: q.l, d: q.d, y: q.y, w: '#ffffff', o: '#1d1a22', r: q.r, s: q.s };
    if (skin.id === 'owl' || skin.id === 'robot') col.w = q.w;
    if (q.tail) q.tail.forEach((t, i) => { box(g, INK, OX - 6 + i, OY + 4 + i * 2, 8, 4); box(g, t, OX - 5 + i, OY + 5 + i * 2, 7, 2); });
    if (q.crest) { box(g, INK, OX + 5, OY - 3, 6, 4); box(g, q.crest, OX + 6, OY - 2, 2, 3); box(g, '#ffd95a', OX + 8, OY - 1, 2, 2); }
    if (q.ears) for (const x of [5, 11]) { box(g, INK, OX + x, OY - 3, 4, 5); box(g, q.ears, OX + x + 1, OY - 2, 2, 4); }
    if (q.ant) { box(g, INK, OX + 8, OY - 3, 1, 4); box(g, INK, OX + 7, OY - 5, 3, 3); box(g, q.ant, OX + 8, OY - 4, 1, 1); }
    BIRD_MAP.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (col[row[x]]) box(g, col[row[x]], OX + x, OY + y, 1, 1); });
    if (q.cap) { box(g, q.cap, OX + 5, OY + 1, 5, 3); box(g, q.cap, OX + 7, OY + 4, 3, 1); }
    if (q.bill) { box(g, INK, OX + 17, OY + 6, q.bill + 1, 3); box(g, '#6d7a90', OX + 16, OY + 7, q.bill + 1, 1); }
    const wing = WINGS[wf], wy = [3, 5, 6][wf];
    wing.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const h = row[x]; if (h !== '.') box(g, h === 'k' ? INK : h === 'v' ? q.v : mixHex(q.v, '#ffffff', 0.55), OX + x - 1, OY + wy + y, 1, 1); } });
  });
  birdLow.set(key, c); return c;
}
function drawBirdOrig(ctx, skin, wing) {
  const c = birdSprite(skin, wing < -0.35 ? 0 : wing > 0.35 ? 2 : 1), was = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(c, (-8 - 9) * PX, (-6 - 7) * PX, c.width * PX, c.height * PX);      // центр тела — в (0,0)
  ctx.imageSmoothingEnabled = was;
}

/* ─── Подсказка «касание» до старта: рука с вытянутым пальцем и чёрточки ─── */
const HAND = ['...kk......', '..kwwk.....', '..kwwk.....', '..kwwk.....', '..kwwkkk...', '..kwwkwwkk.', 'kkkwwkwwkwk', 'kwkwwwwwwwk', 'kwwwwwwwwwk', '.kwwwwwwwwk', '..kwwwwwwk.', '..kwwwwwwk.', '...kkkkkk..'];
let handLow = null;
function oTapHint(ctx, x, y, t) {
  handLow = handLow || lowCanvas(11, 13, g => HAND.forEach((row, v) => { for (let u = 0; u < row.length; u++) if (row[u] !== '.') box(g, row[u] === 'k' ? INK : '#ffffff', u, v, 1, 1); }));
  const up = Math.sin(t * 5) > 0, was = ctx.imageSmoothingEnabled, dy = up ? 0 : 5;
  ctx.imageSmoothingEnabled = false; ctx.drawImage(handLow, x - 11, y + dy, 33, 39); ctx.imageSmoothingEnabled = was;
  if (!up) for (const [a, b, w, h] of [[-1, -10, 3, 8], [-15, -3, 8, 3], [10, -3, 8, 3]]) box(ctx, '#ffffff', x + a, y + b, w, h);
}

/* ─── Фон меню: та же картина во весь экран; светлая тема — день, тёплая — закат, тёмные — ночь ─── */
function paintMenuBg() {
  const cv = $('menu-bg');
  if (!cv || !ORIG) return;
  const Z = 3, W = Math.ceil(window.innerWidth / Z), H = Math.ceil(window.innerHeight / Z);
  const d = DAYS[{ light: 0, warm: 1 }[KuTheme.get()] == null ? 2 : { light: 0, warm: 1 }[KuTheme.get()]];
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), T = FAR_T / PX, G = 30, farH = 125;
  paintSky(g, d, W, H, Math.round(H * 0.3));                       // луна — сбоку от птицы, не под заголовком
  if (!d.stars) box(g, 'rgba(255,255,255,.38)', 0, 0, W, H);      // светлее, чтобы текст меню читался
  for (const paint of [paintFar, paintBush]) { const c = lowCanvas(T + 2, farH, (q, w, h) => paint(q, d, T, h, w)); for (let x = 0; x < W; x += T) g.drawImage(c, x, H - G - farH + 1); }
  const c = lowCanvas(W + 24, G, (q, w, h) => paintGround(q, d, w, h, 24)); g.drawImage(c, 0, H - G);
}
