'use strict';
/* ═══ Оригинальная графика: сапёр 90-х — серое окно с фаской, счётчики-семисегментники, кнопка-рожица.
 * Всё рисуется здесь по сетке 16×16 точек; спрайты клеток кэшируются под текущий размер клетки. ═══ */
const isOrig = () => !window.KuTheme || KuTheme.art() === 'original';
const lowScreen = () => innerHeight < 520 && innerWidth > innerHeight;          // телефон лёжа: счётчики — в шапке
const anyTouch = () => !!(window.matchMedia && matchMedia('(any-pointer: coarse)').matches);

/* ── Окно вокруг поля: сколько места по краям занимают рамка и счётчики ── */
function chromeBox() {
  if (!isOrig()) return { l: 8, t: 8, r: 8, b: 8 };
  return { l: 11, r: 11, b: 11, t: lowScreen() ? 11 : 11 + 52 };
}
/* ── Куда поставить счётчики, рожицу, режим касания и кнопки масштаба ── */
let arranged = '';
function arrange() {
  const mode = !isOrig() ? 'neon' : lowScreen() ? 'low' : 'win';
  const bar = $('#ms-bar');
  if (arranged !== mode) {
    arranged = mode;
    const hud = $('#ms-hud'), top = $('#screen-game .ku-top'), acts = $('#screen-game .ku-top-actions'), time = $('#time-box');
    const md = $('#btn-mode'), face = $('#btn-new'), zoom = $('#zoom');
    document.documentElement.dataset.msHud = mode;
    if (mode === 'neon') {
      top.after(hud); time.before(md); $('#btn-pause').before(face); $('#board-area').append(zoom);
    } else {
      if (mode === 'low') top.children[1].append(hud); else $('#board-wrap').prepend(hud);
      time.before(face);
      if (mode === 'low') { acts.prepend(md); $('#board-area').append(zoom); } else bar.append(md, zoom);
    }
    zoom.removeAttribute('style');
    paintFace(); hudKey = ''; if (G.open) updateHud(true);
  }
  $('#btn-mode').hidden = mode !== 'neon' && !anyTouch();
  bar.hidden = mode !== 'win' || (!anyTouch() && !view.zoomable);
}

/* ── Точечные рисунки: g — холст 16×16 (или 17×17 для рожицы) ── */
const W95 = { face: '#c0c0c0', hi: '#ffffff', lo: '#808080' };
const CLASSIC_NUM = ['', '#0000ff', '#008000', '#ff0000', '#000080', '#800000', '#008080', '#000000', '#808080'];
const GLYPHS = {
  1: ['...XX...', '..XXX...', '.XXXX...', 'XXXXX...', '..XXX...', '..XXX...', '..XXX...', '..XXX...', 'XXXXXXX.', 'XXXXXXX.'],
  2: ['.XXXXXX.', 'XXXXXXXX', 'XX...XXX', '.....XXX', '...XXXX.', '.XXXXX..', 'XXXX....', 'XXX.....', 'XXXXXXXX', 'XXXXXXXX'],
  3: ['XXXXXXX.', 'XXXXXXXX', '.....XXX', '.....XXX', '..XXXXX.', '..XXXXX.', '.....XXX', '.....XXX', 'XXXXXXXX', 'XXXXXXX.'],
  4: ['...XXXX.', '..XXXXX.', '..XXXXX.', '.XX.XXX.', 'XXX.XXX.', 'XXXXXXXX', 'XXXXXXXX', '....XXX.', '....XXX.', '....XXX.'],
  5: ['XXXXXXXX', 'XXXXXXXX', 'XXX.....', 'XXX.....', 'XXXXXXX.', 'XXXXXXXX', '.....XXX', '.....XXX', 'XXXXXXXX', 'XXXXXXX.'],
  6: ['.XXXXXX.', 'XXXXXXX.', 'XXX.....', 'XXX.....', 'XXXXXXX.', 'XXXXXXXX', 'XXX..XXX', 'XXX..XXX', 'XXXXXXXX', '.XXXXXX.'],
  7: ['XXXXXXXX', 'XXXXXXXX', '.....XXX', '.....XXX', '....XXX.', '....XXX.', '...XXX..', '...XXX..', '..XXX...', '..XXX...'],
  8: ['.XXXXXX.', 'XXXXXXXX', 'XXX..XXX', 'XXX..XXX', '.XXXXXX.', 'XXXXXXXX', 'XXX..XXX', 'XXX..XXX', 'XXXXXXXX', '.XXXXXX.'],
  q: ['..XXXX..', '.XXXXXX.', '.XX..XX.', '.....XX.', '....XX..', '...XX...', '...XX...', '........', '...XX...', '...XX...']
};
const dots = (g, col, list) => { g.fillStyle = col; for (const [x, y, w, h] of list) g.fillRect(x, y, w || 1, h || 1); };
function glyph(g, name, col) { g.fillStyle = col; GLYPHS[name].forEach((row, y) => { for (let x = 0; x < 8; x++) if (row[x] === 'X') g.fillRect(x + 4, y + 3, 1, 1); }); }
const TILE = {
  up(g) {                                          // выпуклая клетка: свет слева и сверху, тень справа и снизу
    dots(g, W95.face, [[0, 0, 16, 16]]);
    dots(g, W95.lo, [[0, 15, 16, 1], [1, 14, 15, 1], [15, 0, 1, 16], [14, 1, 1, 15]]);
    dots(g, W95.hi, [[0, 0, 15, 1], [0, 1, 14, 1], [0, 0, 1, 15], [1, 0, 1, 14]]);
  },
  flat(g, col) { dots(g, col || W95.face, [[0, 0, 16, 16]]); dots(g, W95.lo, [[0, 0, 16, 1], [0, 0, 1, 16]]); },
  mine(g) {
    dots(g, '#000', [[8, 2, 1, 13], [2, 8, 13, 1], [4, 4], [5, 5], [12, 4], [11, 5], [4, 12], [5, 11], [12, 12], [11, 11],
      [6, 4, 5, 9], [4, 6, 9, 5], [5, 5, 7, 7]]);
    dots(g, '#fff', [[6, 6, 2, 2]]);
  },
  flag(g) {
    dots(g, '#e00000', [[7, 3, 2, 1], [5, 4, 4, 1], [3, 5, 6, 1], [5, 6, 4, 1], [7, 7, 2, 1]]);
    dots(g, '#000', [[8, 8, 1, 2], [6, 10, 4, 1], [4, 11, 8, 2]]);
  },
  cross(g) { g.fillStyle = '#ff0000'; for (let k = 0; k < 13; k++) { g.fillRect(2 + k, 2 + k, 2, 1); g.fillRect(14 - k, 2 + k, 2, 1); } },
  star(g) { dots(g, '#008000', [[7, 3, 2, 10], [3, 7, 10, 2], [6, 6, 4, 4], [5, 5], [10, 5], [5, 10], [10, 10]]); }
};
const SPRITES = {
  up: g => TILE.up(g), flat: g => TILE.flat(g),
  flag: g => { TILE.up(g); TILE.flag(g); }, ask: g => { TILE.up(g); glyph(g, 'q', '#000'); }, askDown: g => { TILE.flat(g); glyph(g, 'q', '#000'); },
  star: g => { TILE.up(g); TILE.star(g); },
  mine: g => { TILE.flat(g); TILE.mine(g); }, boom: g => { TILE.flat(g, '#ff0000'); TILE.mine(g); },
  wrong: g => { TILE.flat(g); TILE.mine(g); TILE.cross(g); }
};
for (let n = 1; n <= 8; n++) SPRITES['n' + n] = g => { TILE.flat(g); glyph(g, n, CLASSIC_NUM[n]); };
const spriteCache = new Map(); let spriteSize = 0;
function spriteOf(name, d) {
  if (d !== spriteSize) { spriteCache.clear(); spriteSize = d; }
  let s = spriteCache.get(name);
  if (s) return s;
  const mk = n => { const k = document.createElement('canvas'); k.width = k.height = n; return k; };
  const base = mk(16); SPRITES[name](base.getContext('2d'));
  // сначала крупно и чётко, потом ровно до нужного размера — точки одинаковые при любой клетке
  const k = Math.max(1, Math.ceil(d / 16)) * (d % 16 ? 4 : 1), big = mk(16 * k), bg = big.getContext('2d');
  bg.imageSmoothingEnabled = false; bg.drawImage(base, 0, 0, 16 * k, 16 * k);
  if (big.width === d) s = big;
  else { s = mk(d); const c = s.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(big, 0, 0, d, d); }
  spriteCache.set(name, s);
  return s;
}
function spriteFor(i, lost, pressed) {
  const B = G.B, m = G.mark[i];
  if (G.open[i]) return B.mine[i] ? 'boom' : B.num[i] > 0 ? 'n' + B.num[i] : 'flat';
  if (lost && B) { if (m === 1) return B.mine[i] ? 'flag' : 'wrong'; if (B.mine[i]) return 'mine'; }
  if (m === 1) return 'flag';
  const p = pressed && pressed.has(i);
  if (m === 2) return p ? 'askDown' : 'ask';
  if (p) return 'flat';
  return i === G.startCell && G.state === 'idle' ? 'star' : 'up';
}
function renderOriginal(c) {
  const W = cv.width, H = cv.height, cs = view.cs * dpr, ox = view.ox * dpr, oy = view.oy * dpr;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = W95.face; c.fillRect(0, 0, W, H);
  G.flashT = 0; G.particles.length = 0;
  if (!G.open) return;
  const c0 = clamp(Math.floor(-ox / cs), 0, G.w), c1 = clamp(Math.ceil((W - ox) / cs), 0, G.w);
  const r0 = clamp(Math.floor(-oy / cs), 0, G.h), r1 = clamp(Math.ceil((H - oy) / cs), 0, G.h);
  const lost = G.state === 'over', pressed = pressCells ? new Set(pressCells) : null, d = Math.ceil(cs - .01);
  for (let y = r0; y < r1; y++) for (let x = c0; x < c1; x++)
    c.drawImage(spriteOf(spriteFor(y * G.w + x, lost, pressed), d), Math.round(ox + x * cs), Math.round(oy + y * cs));
  const frame = (i, col, lw, dash) => {
    const x = Math.round(ox + (i % G.w) * cs), y = Math.round(oy + Math.floor(i / G.w) * cs);
    c.strokeStyle = col; c.lineWidth = lw; c.setLineDash(dash || []); c.strokeRect(x + lw / 2, y + lw / 2, d - lw, d - lw); c.setLineDash([]);
  };
  const lw = Math.max(2, Math.round(cs * .1));
  if (G.hint) {
    (G.hint.src || []).forEach((i, k) => frame(i, k ? '#a000c0' : '#0060ff', lw));
    for (const i of G.hint.cells) frame(i, G.hint.kind === 'mine' ? '#e00000' : G.hint.kind === 'wrongflag' ? '#ff9000' : '#00a020', lw);
  }
  if (G.kbd && G.cursor >= 0 && playable()) { frame(G.cursor, '#ffff00', lw); frame(G.cursor, '#000', lw, [lw, lw]); }
  // увеличенное поле: где мы сейчас — тонкие полосы прокрутки
  const bw = G.w * cs, bh = G.h * cs, t = Math.round(4 * dpr);
  c.fillStyle = 'rgba(0,0,0,.45)';
  if (bw > W + 1) c.fillRect(-ox / bw * W, H - t, W * W / bw, t);
  if (bh > H + 1) c.fillRect(W - t, -oy / bh * H, t, H * H / bh);
}

/* ── Рожица ── */
let smiley = '😄', faceShown = '';
function drawFace(kind) {
  const k = document.createElement('canvas'); k.width = k.height = 17; k.className = 'ms-face'; k.setAttribute('aria-hidden', 'true');
  const g = k.getContext('2d');
  for (let y = 0; y < 17; y++) for (let x = 0; x < 17; x++) {
    const q = (x - 8) * (x - 8) + (y - 8) * (y - 8);
    if (q <= 68) { g.fillStyle = q <= 52 ? '#ffff00' : '#000'; g.fillRect(x, y, 1, 1); }
  }
  const smile = [[4, 10], [5, 11], [6, 12, 5, 1], [11, 11], [12, 10]];
  if (kind === 'cool') dots(g, '#000', [[2, 5, 13, 1], [4, 6, 4, 2], [9, 6, 4, 2], [5, 8, 2, 1], [10, 8, 2, 1], ...smile]);
  else if (kind === 'dead') dots(g, '#000', [[4, 5], [6, 5], [5, 6], [4, 7], [6, 7], [10, 5], [12, 5], [11, 6], [10, 7], [12, 7], [6, 11, 5, 1], [5, 12], [11, 12]]);
  else if (kind === 'ooh') dots(g, '#000', [[5, 5, 2, 2], [10, 5, 2, 2], [7, 10, 3, 1], [7, 13, 3, 1], [6, 11, 1, 2], [10, 11, 1, 2]]);
  else dots(g, '#000', [[5, 5, 2, 2], [10, 5, 2, 2], ...smile]);
  return k;
}
function paintFace() {
  const b = $('#btn-new');
  if (!isOrig()) { b.textContent = smiley; faceShown = ''; return; }
  const kind = smiley === '😎' ? 'cool' : smiley === '😵' ? 'dead' : press && !press.long && !press.moved && playable() ? 'ooh' : 'smile';
  if (kind === faceShown && b.firstElementChild) return;
  faceShown = kind; b.textContent = ''; b.append(drawFace(kind)); b.dataset.face = kind;
}

/* ── Семисегментный счётчик: три красные цифры ── */
const SEG = ['M3 1h12l-3 3H6z', 'M16 2v13l-3-2V5z', 'M16 17v13l-3-3v-8z', 'M3 31h12l-3-3H6z', 'M2 17v13l3-3v-8z', 'M2 2v13l3-2V5z', 'M3.500 16l2-1.500h7l2 1.500-2 1.500h-7z'];
const SEG_ON = { 0: '012345', 1: '12', 2: '01346', 3: '01236', 4: '1256', 5: '02356', 6: '023456', 7: '012', 8: '0123456', 9: '012356', '-': '6' };
function ledHTML(v) {
  v = clamp(Math.round(v), -99, 999);
  const s = v < 0 ? '-' + String(-v).padStart(2, '0') : String(v).padStart(3, '0');
  return `<svg viewBox="0 0 54 32" aria-hidden="true">${[...s].map((ch, k) => `<g transform="translate(${k * 18})">${SEG.map((p, q) => `<path d="${p}" class="${SEG_ON[ch].includes(q) ? 'on' : ''}"/>`).join('')}</g>`).join('')}</svg>`;
}
function setLed(id, v) { const el = $(id); if (el.dataset.v !== String(v)) { el.dataset.v = v; el.innerHTML = ledHTML(v); } }

/* ── Смена графики посреди партии ── */
window.addEventListener('ku-art', () => {
  cancelInput(); spriteCache.clear();
  applyTheme(settings.theme); faceShown = ''; arrange(); paintFace();
  $('#theme-box').hidden = isOrig();
  view.cw = 0; layout(false); updateHud(true); dirty = true;
});
