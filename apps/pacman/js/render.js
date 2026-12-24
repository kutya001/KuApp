'use strict';
/* ═══ Отрисовка: лабиринт (неоновые стены), точки, герои, фрукты, нижняя полоса (жизни и фрукты) ═══
 * Рисуем в единицах «клетка» (setTransform с масштабом px на клетку); надписи — готовые картинки.
 * Логика идёт шагами 1/60 с, а показ — каждый кадр: tick() запоминает прошлое и новое место героев,
 * draw() рисует их между ними.
 * Два вида графики: «Оригинальная» — экран автомата (pixel.js), «Неон» — всё ниже. Всё со свечением кэшируется — в кадре только drawImage и простые контуры. */
const R = (() => {
  const COLS = PM.COLS, ROWS = PM.ROWS, STRIP = 2, VIEW_H = ROWS + STRIP;   // снизу 2 ряда: жизни и фрукты
  const PAC_COLOR = '#ffd60a';
  // классические цвета привидений (узнаваемость важнее палитры): Блинки, Пинки, Инки, Клайд
  const GHOST_COLORS = ['#ff2d2d', '#ffb8ff', '#00ffff', '#ffb852'];
  const FRIGHT_BODY = '#2b4bff', FRIGHT_FACE = '#ffd2a6', FLASH_BODY = '#eef2ff', FLASH_FACE = '#ff3b5c';
  const DOT_COLOR = '#ffc9a3', POWER_COLOR = '#ffb36b', DOOR_COLOR = '#ff4dd2';
  const FONT = '"Russo One", Rubik, sans-serif';
  const PAC_R = 0.6, GHOST_W = 1.18;
  let px8 = Pixel.on();                                // оригинальная графика — «точками» экрана автомата
  // картинка 16×16 точек с центром (x, y) в квадрате стороной s
  const pix = (g, c, x, y, s) => g.drawImage(c, x - s / 2, y - s / 2, s, s);
  function setArt() { px8 = Pixel.on(); layerKey = ''; dotsRef = null; sprites.clear(); parts = []; rings = []; }

  let cv = null, ctx = null;
  const S = { px: 20, dpr: 1, cssW: 0, cssH: 0 };       // px — пикселей холста на клетку
  const bl = n => n * S.px / 20;                       // размытие свечения: задаётся «в пикселях при клетке 20»
  const layerA = document.createElement('canvas'), layerB = document.createElement('canvas');   // стены: обычные и белые (мигание)
  const layerD = document.createElement('canvas');     // точки: съеденная стирается, целиком рисуем только новый уровень
  let layerKey = '', dotsRef = null, dotsShown = -1, powers = [];
  const sprites = new Map();                           // надписи и фрукты со свечением (под текущий размер)
  const motionMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const calm = () => !!(motionMq && motionMq.matches); // «меньше движения»: без искр и волн

  function init(canvas) { cv = canvas; ctx = cv.getContext('2d'); }

  // размер холста под доступную область (в CSS-пикселях); возвращает фактический размер
  function resize(availW, availH) {
    const s = Math.max(6, Math.min(availW / COLS, availH / VIEW_H, 26));
    let w = Math.floor(COLS * s), h = Math.floor(VIEW_H * s);
    S.dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (px8) {                                          // «точка» — целое число пикселей, если поле почти не уменьшится
      const d = COLS * 8, k = Math.floor(w * S.dpr / d) * d / S.dpr;
      if (k >= w * 0.94) { h = Math.floor(h * k / w); w = k; }
    }
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    cv.width = Math.round(w * S.dpr); cv.height = Math.round(h * S.dpr);
    S.px = cv.width / COLS; S.cssW = w; S.cssH = h;
    Pixel.scale(S.px);
    layerKey = ''; dotsRef = null; sprites.clear();
    return { w, h };
  }

  /* ── Стены: «трубки» между центрами соседних стеновых клеток + квадраты внутри блоков 2×2;
   *    залитая форма со свечением, из которой вырезана середина — остаётся неоновый контур ── */
  function buildMaze(maze) {
    const key = maze.id + ':' + cv.width + 'x' + cv.height;
    if (key === layerKey) return;
    layerKey = key;
    // слой с запасом в 1 клетку со всех сторон: свечение стен не упирается в край холста
    // (иначе Chrome оставляет полоску-артефакт на краю)
    for (const [layer, white] of [[layerA, false], [layerB, true]]) {
      layer.width = Math.round((COLS + 2) * S.px); layer.height = Math.round((ROWS + 2) * S.px);
      if (px8) { Pixel.maze(layer, maze, S.px, white); continue; }
      const m = layer.getContext('2d');
      const isW = (c, r) => r >= 0 && r < ROWS && c >= 0 && c < COLS && maze.grid[r][c] === PM.T_WALL;
      const OUTER = 0.64, LINE = 0.11;
      const color = white ? '#f4f6ff' : maze.wall, glow = white ? '#ffffff' : maze.glow;
      m.setTransform(S.px, 0, 0, S.px, S.px, S.px);
      m.clearRect(-1, -1, COLS + 2, ROWS + 2);
      const shape = (g, width) => {
        g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath();
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
          if (!isW(c, r)) continue;
          const x = c + 0.5, y = r + 0.5;
          g.moveTo(x, y); g.lineTo(x + 0.0005, y);
          if (isW(c + 1, r)) { g.moveTo(x, y); g.lineTo(x + 1, y); }
          if (isW(c, r + 1)) { g.moveTo(x, y); g.lineTo(x, y + 1); }
        }
        g.stroke();
        g.beginPath();
        for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++)
          if (isW(c, r) && isW(c + 1, r) && isW(c, r + 1) && isW(c + 1, r + 1)) g.rect(c + 0.5, r + 0.5, 1, 1);
        g.fill();
      };
      m.save();
      m.strokeStyle = m.fillStyle = color;
      m.shadowColor = glow; m.shadowBlur = bl(9);
      shape(m, OUTER);
      m.restore();
      m.save();
      m.globalCompositeOperation = 'destination-out';
      m.strokeStyle = m.fillStyle = '#000';
      shape(m, OUTER - LINE * 2);
      m.restore();
      // вторая тонкая линия внутри, как на экране автомата
      m.save();
      m.setTransform(1, 0, 0, 1, 0, 0); m.globalAlpha = white ? 0.7 : 0.38;
      m.drawImage(innerLine(layer, shape, color), 0, 0);
      m.restore();
      // лёгкая заливка внутри стен (отдельным слоем, иначе перекрытия дают «кирпичи»)
      const tint = document.createElement('canvas');
      tint.width = layer.width; tint.height = layer.height;
      const tg = tint.getContext('2d');
      tg.setTransform(S.px, 0, 0, S.px, S.px, S.px);
      const fade = tg.createLinearGradient(0, 0, 0, ROWS);          // сверху светлее, книзу глубже
      fade.addColorStop(0, white ? color : maze.glow); fade.addColorStop(1, color);
      tg.strokeStyle = tg.fillStyle = fade;
      shape(tg, OUTER - LINE * 2);
      m.save(); m.setTransform(1, 0, 0, 1, 0, 0); m.globalAlpha = white ? 0.25 : 0.13; m.drawImage(tint, 0, 0); m.restore();
      // дверь домика
      m.save();
      m.fillStyle = DOOR_COLOR; m.shadowColor = DOOR_COLOR; m.shadowBlur = bl(8);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
        if (maze.grid[r][c] === PM.T_DOOR) m.fillRect(c, r + 0.4, 1, 0.2);
      m.restore();
    }
  }

  function innerLine(layer, shape, color) {
    const cvs = document.createElement('canvas');
    cvs.width = layer.width; cvs.height = layer.height;
    const g = cvs.getContext('2d');
    g.setTransform(S.px, 0, 0, S.px, S.px, S.px);
    g.strokeStyle = g.fillStyle = color;
    shape(g, 0.27);
    g.globalCompositeOperation = 'destination-out';
    g.strokeStyle = g.fillStyle = '#000';
    shape(g, 0.17);
    return cvs;
  }

  /* ── Готовые картинки ── */
  const halos = new Map();
  function halo(color) {                 // мягкое пятно света — вместо shadowBlur в каждом кадре
    let c = halos.get(color);
    if (!c) {
      c = document.createElement('canvas'); c.width = c.height = 96;
      const g = c.getContext('2d'), gr = g.createRadialGradient(48, 48, 14, 48, 48, 48);
      gr.addColorStop(0, color); gr.addColorStop(1, color + '00');
      g.fillStyle = gr; g.globalAlpha = 0.42; g.fillRect(0, 0, 96, 96);
      halos.set(color, c);
    }
    return c;
  }
  const ghostFill = new Map();
  function shadeOf(color) {              // объём тела: свет сверху слева, тень у юбки (в единицах ширины)
    let gr = ghostFill.get(color);
    if (!gr) {
      gr = ctx.createRadialGradient(-0.16, -0.36, 0.04, -0.02, -0.05, 0.72);
      gr.addColorStop(0, mix(color, 255, 0.6)); gr.addColorStop(0.38, color); gr.addColorStop(1, mix(color, 0, 0.42));
      ghostFill.set(color, gr);
    }
    return gr;
  }
  function mix(hex, to, k) {
    const n = parseInt(hex.slice(1), 16);
    return 'rgb(' + [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => Math.round(v + (to - v) * k)).join(',') + ')';
  }
  let pacFill = null;
  function pacShade() {
    if (!pacFill) {
      pacFill = ctx.createRadialGradient(-0.3, -0.42, 0.05, 0, 0, 1.05);
      pacFill.addColorStop(0, '#fff6b8'); pacFill.addColorStop(0.42, PAC_COLOR); pacFill.addColorStop(1, '#f09a00');
    }
    return pacFill;
  }

  /* ── Фигуры ── */
  function pacShape(g, x, y, r, ang, mouth) {
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, r, ang + mouth, ang + Math.PI * 2 - mouth);
    g.closePath();
  }
  function drawPac(g, x, y, r, ang, mouth, glow) {
    if (r <= 0) return;
    if (px8) { pix(g, Pixel.pac(ang, mouth), x, y, r * 2.9); return; }
    g.save();
    g.translate(x, y); g.scale(r, r);
    if (glow) g.drawImage(halo(PAC_COLOR), -1.9, -1.9, 3.8, 3.8);
    g.fillStyle = pacShade();
    pacShape(g, 0, 0, 1, ang, mouth);
    g.fill();
    g.restore();
  }

  // привидение шириной w с центром (x, y); look: normal | fright | flash | eyes; dir — куда смотрят глаза
  function drawGhost(g, x, y, w, color, dir, look, t, glow) {
    if (px8) {
      const h = Math.abs(dir.x) > Math.abs(dir.y);      // взгляд — строго по сторонам
      pix(g, Pixel.ghost(color, h ? Math.sign(dir.x) : 0, h ? 0 : Math.sign(dir.y), look, Math.floor(t / 8)), x, y, w * 1.42);
      return;
    }
    g.save();
    g.translate(x, y); g.scale(w, w);
    if (look !== 'eyes') {
      const tone = look === 'fright' ? FRIGHT_BODY : look === 'flash' ? FLASH_BODY : color;
      if (glow) g.drawImage(halo(tone), -0.95, -0.95, 1.9, 1.9);
      g.fillStyle = shadeOf(tone);
      g.beginPath();
      g.arc(0, -0.04, 0.5, Math.PI, 0);
      // «юбка»: бегущая волна из трёх складок
      const ph = t * 0.16;
      for (let i = 0; i <= 18; i++) {
        const u = i / 18, edge = Math.min(1, Math.min(u, 1 - u) * 6);
        g.lineTo(0.5 - u, 0.43 + 0.065 * Math.sin(u * Math.PI * 6 + ph) * (0.35 + 0.65 * edge));
      }
      g.closePath();
      g.fill();
    }
    if (look === 'fright' || look === 'flash') {
      // испуг: глаза-квадратики и волнистый рот
      const face = look === 'flash' ? FLASH_FACE : FRIGHT_FACE;
      g.fillStyle = face;
      g.fillRect(-0.27, -0.22, 0.16, 0.16);
      g.fillRect(0.11, -0.22, 0.16, 0.16);
      g.beginPath();
      g.moveTo(-0.34, 0.22);
      for (let i = 1; i <= 6; i++) g.lineTo(-0.34 + i * 0.113, i % 2 ? 0.1 : 0.22);
      g.strokeStyle = face; g.lineWidth = 0.07; g.lineJoin = 'round';
      g.stroke();
    } else {
      const ex = dir.x * 0.09, ey = dir.y * 0.09;
      g.fillStyle = '#ffffff';
      for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 0.2 + ex, -0.12 + ey, 0.15, 0.19, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#1f3cff';
      for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 0.2 + ex * 1.9, -0.12 + ey * 1.9, 0.09, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = 'rgba(255,255,255,.9)';
      for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 0.2 + ex * 1.9 - 0.03, -0.15 + ey * 1.9, 0.026, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }

  /* ── Бонусные фрукты: рисунки в квадрате размером s с центром (x, y) ── */
  function drawFruit(g, k, x, y, s, glow) {
    if (px8) { pix(g, Pixel.pixelate('f' + k, 14, o => fruitShape(o, k, 0.5, 0.5, 1, 0)), x, y, s * 1.12); return; }
    fruitShape(g, k, x, y, s, glow);
  }
  function fruitShape(g, k, x, y, s, glow) {
    g.save();
    g.translate(x, y); g.scale(s, s);
    const gl = (c, n) => { if (glow) { g.shadowColor = c; g.shadowBlur = glow * (n || 1); } };
    const circle = (cx, cy, r) => { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); };
    switch (k) {
      case 0: { // вишня
        g.strokeStyle = '#7bd24a'; g.lineWidth = 0.07; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-0.2, 0.05); g.quadraticCurveTo(-0.05, -0.3, 0.28, -0.4); g.moveTo(0.16, 0.12); g.quadraticCurveTo(0.14, -0.2, 0.28, -0.4); g.stroke();
        gl('#ff2d55'); g.fillStyle = '#ff2d55';
        circle(-0.2, 0.2, 0.21); g.fill(); circle(0.17, 0.27, 0.21); g.fill();
        g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.75)';
        circle(-0.26, 0.13, 0.05); g.fill(); circle(0.11, 0.2, 0.05); g.fill();
        break;
      }
      case 1: { // клубника
        gl('#ff3b5c'); g.fillStyle = '#ff3b5c';
        g.beginPath(); g.moveTo(0, 0.46);
        g.bezierCurveTo(-0.42, 0.22, -0.46, -0.2, -0.22, -0.26); g.quadraticCurveTo(0, -0.32, 0.22, -0.26);
        g.bezierCurveTo(0.46, -0.2, 0.42, 0.22, 0, 0.46); g.fill();
        g.shadowBlur = 0; g.fillStyle = '#fff3b0';
        for (const [a, b] of [[-0.18, -0.08], [0.02, -0.12], [0.2, -0.06], [-0.1, 0.1], [0.1, 0.08], [-0.02, 0.27], [-0.24, 0.07], [0.24, 0.1]]) { circle(a, b, 0.032); g.fill(); }
        g.fillStyle = '#4fd65a';
        g.beginPath(); g.moveTo(0, -0.24);
        for (let i = 0; i <= 5; i++) { const an = Math.PI + i * Math.PI / 5; g.lineTo(Math.cos(an) * 0.26, -0.3 + Math.sin(an) * 0.12 * (i % 2 ? 1.6 : 0.5)); }
        g.closePath(); g.fill();
        break;
      }
      case 2: { // апельсин
        gl('#ff9f43'); g.fillStyle = '#ff9f43';
        circle(0, 0.06, 0.38); g.fill();
        g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.35)'; circle(-0.13, -0.06, 0.08); g.fill();
        g.fillStyle = '#4fd65a'; g.beginPath(); g.ellipse(0.13, -0.36, 0.15, 0.07, -0.5, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#8a5a2b'; g.lineWidth = 0.06; g.beginPath(); g.moveTo(0, -0.3); g.lineTo(0.02, -0.4); g.stroke();
        break;
      }
      case 3: { // яблоко
        gl('#ff2d55'); g.fillStyle = '#ff2d55';
        g.beginPath(); g.moveTo(0, -0.22);
        g.bezierCurveTo(0.2, -0.38, 0.48, -0.25, 0.4, 0.08); g.bezierCurveTo(0.34, 0.36, 0.14, 0.46, 0, 0.38);
        g.bezierCurveTo(-0.14, 0.46, -0.34, 0.36, -0.4, 0.08); g.bezierCurveTo(-0.48, -0.25, -0.2, -0.38, 0, -0.22); g.fill();
        g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.ellipse(-0.2, -0.05, 0.06, 0.12, 0.3, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#8a5a2b'; g.lineWidth = 0.06; g.beginPath(); g.moveTo(0, -0.22); g.lineTo(0.04, -0.42); g.stroke();
        g.fillStyle = '#4fd65a'; g.beginPath(); g.ellipse(0.16, -0.38, 0.13, 0.06, -0.4, 0, Math.PI * 2); g.fill();
        break;
      }
      case 4: { // дыня
        gl('#51f58b'); g.fillStyle = '#7ce38b';
        g.beginPath(); g.ellipse(0, 0.05, 0.38, 0.4, 0, 0, Math.PI * 2); g.fill();
        g.shadowBlur = 0; g.strokeStyle = '#1f8a45'; g.lineWidth = 0.05;
        for (const dx of [-0.2, 0, 0.2]) { g.beginPath(); g.moveTo(dx * 0.6, -0.33); g.quadraticCurveTo(dx * 1.6, 0.05, dx * 0.6, 0.43); g.stroke(); }
        g.strokeStyle = '#8a5a2b'; g.lineWidth = 0.06; g.beginPath(); g.moveTo(0, -0.34); g.lineTo(0.05, -0.45); g.stroke();
        break;
      }
      case 5: { // «Галаксиан» — флагман из одноимённой игры
        gl('#ffd60a'); g.fillStyle = '#ffd60a';
        g.beginPath(); g.moveTo(0, -0.42); g.lineTo(0.13, -0.05); g.lineTo(0.1, 0.32); g.lineTo(0, 0.42); g.lineTo(-0.1, 0.32); g.lineTo(-0.13, -0.05); g.closePath(); g.fill();
        g.shadowBlur = 0; g.fillStyle = '#ff3b5c';
        g.beginPath(); g.moveTo(0.1, -0.02); g.lineTo(0.44, 0.12); g.lineTo(0.42, 0.34); g.lineTo(0.1, 0.22); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(-0.1, -0.02); g.lineTo(-0.44, 0.12); g.lineTo(-0.42, 0.34); g.lineTo(-0.1, 0.22); g.closePath(); g.fill();
        g.fillStyle = '#5b8cff';
        g.fillRect(-0.3, -0.25, 0.08, 0.2); g.fillRect(0.22, -0.25, 0.08, 0.2);
        break;
      }
      case 6: { // колокол
        gl('#ffd60a'); g.fillStyle = '#ffd60a';
        g.beginPath(); g.moveTo(-0.38, 0.3);
        g.quadraticCurveTo(-0.3, 0.2, -0.28, -0.05); g.bezierCurveTo(-0.26, -0.45, 0.26, -0.45, 0.28, -0.05);
        g.quadraticCurveTo(0.3, 0.2, 0.38, 0.3); g.closePath(); g.fill();
        g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.ellipse(-0.11, -0.12, 0.05, 0.15, 0.2, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#5bdcff'; circle(0, 0.38, 0.08); g.fill();
        break;
      }
      default: { // ключ
        gl('#5bdcff'); g.strokeStyle = '#5bdcff'; g.lineWidth = 0.1;
        g.beginPath(); g.ellipse(0, -0.25, 0.17, 0.13, 0, 0, Math.PI * 2); g.stroke();
        g.shadowBlur = 0; g.strokeStyle = '#dfe7ff'; g.lineWidth = 0.09;
        g.beginPath(); g.moveTo(0, -0.12); g.lineTo(0, 0.44); g.moveTo(0, 0.3); g.lineTo(0.15, 0.3); g.moveTo(0, 0.16); g.lineTo(0.11, 0.16); g.stroke();
      }
    }
    g.restore();
  }

  // картинка со свечением: рисуется один раз под текущий размер поля
  function sprite(key, wCells, hCells, paint) {
    let c = sprites.get(key);
    if (!c) {
      if (sprites.size > 60) sprites.clear();
      c = document.createElement('canvas');
      c.width = Math.ceil(wCells * S.px); c.height = Math.ceil(hCells * S.px);
      paint(c.getContext('2d'), c.width, c.height);
      sprites.set(key, c);
    }
    return c;
  }
  function put(c, x, y, k) {
    const w = c.width / S.px * (k || 1), h = c.height / S.px * (k || 1);
    ctx.drawImage(c, x - w / 2, y - h / 2, w, h);
  }
  function fruitAt(k, x, y, s, glow, z) {
    put(sprite('f' + k + ':' + s, s * 1.8, s * 1.8, (g, w, h) => {
      g.setTransform(S.px, 0, 0, S.px, 0, 0);
      drawFruit(g, k, w / S.px / 2, h / S.px / 2, s, bl(glow));
    }), x, y, z);
  }
  // надпись; z — увеличение (появление), x и y — центр в клетках
  function text(str, x, y, size, color, glow, plate, z) {
    if (px8) { glow = 0; plate = null; }
    const font = `400 ${Math.round(size * S.px)}px ${px8 ? Pixel.FONT : FONT}`;
    ctx.font = font;
    const key = 't' + [str, size, color, plate || ''].join('|');
    const tw = sprites.has(key) ? 0 : ctx.measureText(str).width;
    put(sprite(key, tw / S.px + 3, size + 2.4, (g, cw, ch) => {
      g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
      const px = cw / 2, py = ch / 2;
      if (plate) {
        const w = tw + S.px * 1.2, h = S.px * (size + 0.7);
        g.fillStyle = 'rgba(4,6,22,.88)';
        g.strokeStyle = plate; g.lineWidth = Math.max(1, S.px * 0.08);
        g.beginPath();
        if (g.roundRect) g.roundRect(px - w / 2, py - h / 2, w, h, S.px * 0.5); else g.rect(px - w / 2, py - h / 2, w, h);
        g.fill(); g.stroke();
      }
      g.fillStyle = color;
      if (glow) { g.shadowColor = color; g.shadowBlur = bl(glow); }
      g.fillText(str, px, py + S.px * 0.05);
    }), x, y, z);
  }
  const outBack = k => { k = Math.min(1, Math.max(0, k)) - 1; return 1 + 2.7 * k * k * k + 1.7 * k * k; };

  const DIR_ANGLE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

  // герой у края туннеля рисуется дважды — уходит с одной стороны и появляется с другой
  function wrapDraw(x, fn) {
    fn(x);
    if (x < 1) fn(x + COLS); else if (x > COLS - 1) fn(x - COLS);
  }

  /* ── Плавный показ поверх шагов логики ── */
  const TURN = 0.42;                     // доля доворота за тик
  let recs = new WeakMap();              // герой → { прошлое и новое место, угол, взгляд }
  let shown = 1, fxT = 0;                // доля пути между тиками; время прошлого кадра эффектов
  let parts = [], rings = [];
  function tick(g) {
    for (const gh of g.ghosts) follow(gh);
    const p = g.pac, was = recs.get(p), wasX = was ? was.x1 : p.x, wasY = was ? was.y1 : p.y;
    const q = follow(p), aim = DIR_ANGLE[p.dir.k];
    q.m0 = q.m1; q.m1 = p.anim;
    let da = aim - q.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
    q.ang = Math.abs(da) > 2.6 || Math.abs(da) < 0.02 ? aim : q.ang + da * TURN;   // разворот — сразу, поворот — доворотом
    // На каждой точке Pac-Man по правилам замирает на тик. На экране это выглядело дрожью,
    // поэтому показ идёт с ровной скоростью: копим отставание (не больше десятой доли клетки).
    q.ox0 = q.ox; q.oy0 = q.oy;
    q.ox *= 0.86; q.oy *= 0.86;
    const step = p.dir.x ? Math.abs(p.x - wasX) : Math.abs(p.y - wasY);
    if (g.phase === 'play' && step < 1 && (step > 0 || p.stall > 0 || q.stall > 0)) {
      if (q.stall === 0 || !q.v) q.v += (step - q.v) * (q.v ? 0.12 : 1);
      q.ox += p.dir.x * (q.v - step); q.oy += p.dir.y * (q.v - step);
    } else { q.v = 0; q.ox *= 0.5; q.oy *= 0.5; }
    q.stall = p.stall;
    spawnFx(g);
  }
  function follow(a) {
    let q = recs.get(a);
    if (!q) {
      q = { x0: a.x, y0: a.y, x1: a.x, y1: a.y, ex: a.dir.x, ey: a.dir.y, ang: DIR_ANGLE[a.dir.k], m0: 0, m1: 0, ox: 0, oy: 0, ox0: 0, oy0: 0, v: 0, stall: 0 };
      recs.set(a, q);
      return q;
    }
    q.x0 = q.x1; q.y0 = q.y1; q.x1 = a.x; q.y1 = a.y;
    if (q.x1 - q.x0 > COLS / 2) q.x0 += COLS; else if (q.x0 - q.x1 > COLS / 2) q.x0 -= COLS;   // прошёл сквозь туннель
    if (Math.abs(q.x1 - q.x0) + Math.abs(q.y1 - q.y0) > 1.5) { q.x0 = q.x1; q.y0 = q.y1; }        // перенос — без скольжения
    q.ex += (a.dir.x - q.ex) * 0.3; q.ey += (a.dir.y - q.ey) * 0.3;
    return q;
  }
  const lerp = (a, b) => a + (b - a) * shown;
  function pacPos(g, q) {
    const p = g.pac, d = p.dir;
    let x = lerp(q.x0, q.x1) + lerp(q.ox0, q.ox), y = lerp(q.y0, q.y1) + lerp(q.oy0, q.oy);
    const c = Math.floor(p.x), r = Math.floor(p.y);
    if (!PM.passable(g.maze, c + d.x, r + d.y)) {          // в стену показ не заезжает
      if (d.x) x = d.x > 0 ? Math.min(x, Math.max(p.x, c + 0.5)) : Math.max(x, Math.min(p.x, c + 0.5));
      else y = d.y > 0 ? Math.min(y, Math.max(p.y, r + 0.5)) : Math.max(y, Math.min(p.y, r + 0.5));
    }
    return { x, y };
  }

  /* ── Искры и волны ── */
  function burst(x, y, color, n, speed, size) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.65);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: 1.6 + Math.random() * 1.4, size: size * (0.6 + Math.random() * 0.6), color });
    }
  }
  function spawnFx(g) {
    for (const e of g.events) {
      if (e.type === 'dot' || e.type === 'energizer') wipeDot(g, e.c, e.r);
      if (e.type === 'level') { parts = []; rings = []; }
      if (px8 || calm()) continue;                       // на автомате искр нет
      if (e.type === 'dot') burst(e.c + 0.5, e.r + 0.5, DOT_COLOR, 2, 2.2, 0.1);
      else if (e.type === 'energizer') { rings.push({ x: e.c + 0.5, y: e.r + 0.5, r: 6, life: 1, color: POWER_COLOR }); burst(e.c + 0.5, e.r + 0.5, POWER_COLOR, 12, 6, 0.17); }
      else if (e.type === 'ghost' && g.eaten) { rings.push({ x: g.eaten.x, y: g.eaten.y, r: 2.6, life: 1, color: '#00e5ff' }); burst(g.eaten.x, g.eaten.y, GHOST_COLORS[g.eaten.idx], 16, 6.5, 0.2); }
      else if (e.type === 'fruit') { rings.push({ x: PM.POS.fruit.x, y: PM.POS.fruit.y, r: 2.4, life: 1, color: '#ff8fe0' }); burst(PM.POS.fruit.x, PM.POS.fruit.y, '#ff8fe0', 14, 5.5, 0.18); }
      else if (e.type === 'dieAnim') rings.push({ x: g.pac.x, y: g.pac.y, r: 3, life: 1, color: PAC_COLOR });
    }
  }
  function drawFx(dt) {
    if (!parts.length && !rings.length) return;
    const slow = Math.exp(-3.2 * dt);
    for (const q of parts) {
      q.life -= q.decay * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= slow; q.vy *= slow;
      if (q.life <= 0) continue;
      ctx.globalAlpha = Math.min(1, q.life * 1.5); ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.size * (0.4 + 0.6 * q.life), 0, Math.PI * 2); ctx.fill();
    }
    for (const w of rings) {
      w.life -= dt / 0.5;
      if (w.life <= 0) continue;
      ctx.globalAlpha = w.life * 0.7; ctx.strokeStyle = w.color; ctx.lineWidth = 0.05 + 0.22 * w.life;
      ctx.beginPath(); ctx.arc(w.x, w.y, 0.4 + w.r * (1 - w.life * w.life), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    parts = parts.filter(q => q.life > 0); rings = rings.filter(w => w.life > 0);
  }

  /* ── Кадр: now — время, мс; alpha — доля пути до нового тика (0…1), без неё — как в прошлом кадре ── */
  function draw(g, now, alpha) {
    if (!ctx || !g) return;
    if (alpha != null) shown = alpha;
    const dt = Math.min(0.05, Math.max(0, (now - fxT) / 1000)); fxT = now;
    buildMaze(g.maze);
    const t = g.tick - 1 + shown;
    ctx.setTransform(S.px, 0, 0, S.px, 0, 0);
    ctx.clearRect(0, 0, COLS, VIEW_H);
    ctx.fillStyle = px8 ? '#000' : 'rgba(4,6,22,.6)';
    ctx.fillRect(0, 0, COLS, px8 ? VIEW_H : ROWS);
    // начало уровня: лабиринт проступает из темноты
    const appear = g.phase === 'ready' && g.readyTicks === PM.READY_LEVEL && !px8 ? Math.min(1, (g.phaseT + shown) / 24) : 1;
    ctx.globalAlpha = appear;
    ctx.drawImage(layerA, -1, -1, layerA.width / S.px, layerA.height / S.px);
    // уровень пройден: стены плавно вспыхивают белым
    if (g.phase === 'clear' && g.phaseT >= PM.CLEAR_FREEZE) {
      ctx.globalAlpha = Math.pow(Math.sin(Math.PI / 2 * (g.phaseT - 1 + shown - PM.CLEAR_FREEZE) / PM.CLEAR_FLASH), 2);
      if (px8) { const white = calm() || ctx.globalAlpha > 0.5; ctx.globalAlpha = 1; if (white) ctx.clearRect(0, 0, COLS, ROWS), ctx.fillRect(0, 0, COLS, ROWS); else ctx.globalAlpha = 0; }
      ctx.drawImage(layerB, -1, -1, layerB.width / S.px, layerB.height / S.px);
      ctx.globalAlpha = 1;
    }
    drawDots(g, t, appear);
    ctx.globalAlpha = 1;

    // фрукт: выскакивает, покачивается, перед исчезновением мерцает
    const F = PM.POS.fruit;
    if (g.fruit) {
      if (g.fruit !== fruitRef) { fruitRef = g.fruit; fruitT0 = t; }
      const calmNow = px8 || calm(), left = g.fruit.t;
      if (left < 100 && !calmNow) ctx.globalAlpha = 0.6 + 0.4 * Math.cos(left * 0.31);
      fruitAt(g.fruit.k, F.x, F.y + (calmNow ? 0 : Math.sin(t * 0.09) * 0.08), 1.35, 10, calmNow ? 1 : Math.max(0.05, outBack((t - fruitT0) / 16)));
      ctx.globalAlpha = 1;
    }
    if (g.fruitPts) popText(String(g.fruitPts.pts), F.x, F.y, 0.8, '#ff8fe0', 2 * PM.FPS - g.fruitPts.t, g.fruitPts.t);

    // герои (в лабиринте, с обрезкой по краям — для туннеля)
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, COLS, ROWS); ctx.clip();
    const hideAll = (g.phase === 'ready' && g.intro) || g.phase === 'over';
    const dyingAnim = g.phase === 'dying' && g.phaseT >= PM.DIE_FREEZE;
    // привидения проступают в начале попытки и тают, когда Pac-Man пойман или уровень пройден
    let ghostA = hideAll ? 0 : 1;
    if (px8) { if (dyingAnim || (g.phase === 'clear' && g.phaseT >= PM.CLEAR_FREEZE)) ghostA = 0; }   // без растворения
    else if (g.phase === 'ready' && !hideAll) ghostA = Math.min(1, (g.phaseT + shown - (g.readyTicks === PM.READY_LEVEL ? PM.INTRO_HIDE : 0)) / 14);
    else if (dyingAnim) ghostA = 1 - (g.phaseT + shown - PM.DIE_FREEZE) / 14;
    else if (g.phase === 'clear' && g.phaseT >= PM.CLEAR_FREEZE) ghostA = 1 - (g.phaseT + shown - PM.CLEAR_FREEZE) / 14;
    if (ghostA > 0) {
      // глаза — под телами; съеденное только что — вместо него очки
      const colors = px8 ? Pixel.GHOSTS : GHOST_COLORS;
      for (const pass of [true, false]) for (const gh of g.ghosts) {
        const look = PM.ghostLook(g, gh);
        if ((look === 'eyes') !== pass || (g.phase === 'freeze' && gh === g.eaten)) continue;
        const q = recs.get(gh), x0 = q ? lerp(q.x0, q.x1) : gh.x, y0 = q ? lerp(q.y0, q.y1) : gh.y;
        ctx.globalAlpha = ghostA;
        wrapDraw(x0, x => drawGhost(ctx, x, y0, px8 ? 1.28 : GHOST_W, colors[gh.idx], q ? { x: q.ex, y: q.ey } : gh.dir, look, t + gh.idx * 9, true));
      }
      ctx.globalAlpha = 1;
    }
    const p = g.pac;
    if (!hideAll && g.phase !== 'freeze') {
      const q = recs.get(p), at = q ? pacPos(g, q) : p, ang = q ? q.ang : DIR_ANGLE[p.dir.k];
      if (dyingAnim) {
        // гибель: Pac-Man «раскрывается» и исчезает
        const k = (g.phaseT - 1 + shown - PM.DIE_FREEZE) / PM.DIE_ANIM;
        if (k < 1) {
          const up = Math.min(1, Math.max(0, k * 6)), da = Math.atan2(Math.sin(-Math.PI / 2 - ang), Math.cos(-Math.PI / 2 - ang));
          drawPac(ctx, at.x, at.y, px8 ? 0.7 : PAC_R, ang + da * up, Math.min(Math.PI, 0.15 + Math.max(0, k) * Math.PI), k < 0.7);
        } else if (k < 1.25) {   // искорки
          ctx.save(); ctx.strokeStyle = PAC_COLOR; ctx.lineWidth = px8 ? 0.125 : 0.08; ctx.lineCap = px8 ? 'butt' : 'round';
          const rr = 0.25 + (k - 1) * 2;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr); ctx.lineTo(p.x + Math.cos(a) * (rr + 0.25), p.y + Math.sin(a) * (rr + 0.25)); }
          ctx.stroke(); ctx.restore();
        }
      } else {
        const anim = q ? lerp(q.m0, q.m1) : p.anim;
        const mouth = g.phase === 'ready' || g.phase === 'clear' ? 0.06 : 0.06 + 0.6 * Math.abs(Math.sin(anim * 0.42));
        ctx.globalAlpha = g.phase === 'ready' ? Math.max(0, ghostA) : 1;
        wrapDraw(at.x, x => drawPac(ctx, x, at.y, px8 ? 0.7 : PAC_R, ang, mouth, true));
        ctx.globalAlpha = 1;
      }
    }
    drawFx(dt);
    // очки за привидение — на его месте, пока игра стоит
    if (g.phase === 'freeze' && g.eaten) popText(String(g.eatenPts), g.eaten.x, g.eaten.y, 1.05, '#00e5ff', PM.EAT_FREEZE - g.freezeT, g.freezeT);
    ctx.restore();

    // надписи
    if (px8) {
      const K = Pixel.C;
      if (g.phase === 'ready') {
        if (g.intro) text('УРОВЕНЬ ' + g.level, 14, 11.5, 0.875, K.cyan);
        text('ГОТОВЬСЯ!', 14, 17.5, 0.875, K.pac);
      } else if (g.phase === 'clear' && g.phaseT >= PM.CLEAR_FREEZE) text('УРОВЕНЬ ПРОЙДЕН!', 14, 17.5, 0.68, K.pac);
      else if (g.phase === 'over') text('ИГРА ОКОНЧЕНА', 14, 17.5, 0.78, K.red);
      drawStrip(g);
      return;
    }
    if (g.phase === 'ready') {
      if (g.intro) text('УРОВЕНЬ ' + g.level, 14, 11.5, 0.95, '#00e5ff', 12);
      text('ГОТОВЬСЯ!', 14, 17.5, 0.95, '#ffd60a', 12);
    } else if (g.phase === 'clear' && g.phaseT >= PM.CLEAR_FREEZE) {
      text('УРОВЕНЬ ПРОЙДЕН!', 14, 17.5, 1.05, '#ffd60a', 14, 'rgba(255,214,10,.55)');
    } else if (g.phase === 'over') {
      text('ИГРА ОКОНЧЕНА', 14, 17.5, 1.05, '#ff5d7d', 14, 'rgba(255,93,125,.55)');
    }

    drawStrip(g);
  }

  // очки: выскакивают, чуть поднимаются и тают; age и left — тиков прошло и осталось
  function popText(str, x, y, size, color, age, left) {
    const still = calm();
    if (px8) { text(str, Math.min(COLS - 1.6, Math.max(1.6, x)), y, 0.875, size > 1 ? Pixel.C.cyan : '#ffb8ff', 0); return; }
    ctx.save();
    ctx.globalAlpha = Math.min(1, left / 10);
    const half = str.length * size * 0.36;
    text(str, Math.min(COLS - half, Math.max(half, x)), y - (still ? 0 : Math.min(1, (age + shown) / 45) * 0.5), size, color, 10, null, still ? 1 : 0.4 + 0.6 * outBack((age + shown) / 12));
    ctx.restore();
  }
  let fruitRef = null, fruitT0 = 0;

  // съеденную точку стираем из готового слоя
  function wipeDot(g, c, r) {
    if (dotsRef !== g.dots) return;
    const d = layerD.getContext('2d');
    d.setTransform(S.px, 0, 0, S.px, 0, 0);
    d.clearRect(c, r, 1, 1);
    dotsShown--;
  }
  function buildDots(g) {
    layerD.width = cv.width; layerD.height = Math.ceil(ROWS * S.px);
    const d = layerD.getContext('2d');
    d.setTransform(S.px, 0, 0, S.px, 0, 0);
    dotsRef = g.dots; dotsShown = 0; powers = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const v = g.dots[r][c];
      if (!v) continue;
      dotsShown++;
      if (v === 2) { powers.push([c, r]); continue; }
      if (px8) { d.fillStyle = Pixel.C.dot; d.fillRect(c + 0.375, r + 0.375, 0.25, 0.25); continue; }
      d.fillStyle = DOT_COLOR; d.globalAlpha = 0.16;
      d.beginPath(); d.arc(c + 0.5, r + 0.5, 0.25, 0, Math.PI * 2); d.fill();
      d.globalAlpha = 1;
      d.beginPath(); d.arc(c + 0.5, r + 0.5, 0.13, 0, Math.PI * 2); d.fill();
      d.fillStyle = '#fff1e4';
      d.beginPath(); d.arc(c + 0.47, r + 0.46, 0.06, 0, Math.PI * 2); d.fill();
    }
  }
  function drawDots(g, t, appear) {
    if (dotsRef !== g.dots || dotsShown !== g.dotsLeft) buildDots(g);
    ctx.drawImage(layerD, 0, 0, layerD.width / S.px, layerD.height / S.px);
    if (px8) {                                           // на автомате энерджайзеры мигают: есть — нет
      if (g.phase === 'play' && !calm() && Math.floor(t / 10) % 2) return;
      for (const [c, r] of powers) if (g.dots[r][c] === 2) pix(ctx, Pixel.power(), c + 0.5, r + 0.5, 1);
      return;
    }
    // энерджайзеры: в игре пульсируют, в паузах между фазами горят ровно
    const wave = g.phase === 'play' ? 0.5 + 0.5 * Math.cos(t * Math.PI / 12) : 1;
    ctx.globalAlpha = appear * (0.5 + 0.5 * wave);
    const orb = sprite('power', 2, 2, (o, w, h) => {
      o.setTransform(S.px, 0, 0, S.px, w / 2, h / 2);
      const gr = o.createRadialGradient(-0.12, -0.14, 0.03, 0, 0, 0.42);
      gr.addColorStop(0, '#fff4e6'); gr.addColorStop(0.5, POWER_COLOR); gr.addColorStop(1, '#f08a3c');
      o.fillStyle = gr; o.shadowColor = POWER_COLOR; o.shadowBlur = bl(12);
      o.beginPath(); o.arc(0, 0, 0.4, 0, Math.PI * 2); o.fill();
    });
    for (const [c, r] of powers) if (g.dots[r][c] === 2) put(orb, c + 0.5, r + 0.5, 0.82 + 0.2 * wave);
    ctx.globalAlpha = 1;
  }

  // нижняя полоса, как в аркаде: запасные жизни слева, фрукты пройденных уровней справа
  function drawStrip(g) {
    const y = ROWS + 0.95;    // свечение значков не должно касаться нижнего края холста
    const spare = g.phase === 'over' ? 0 : Math.min(5, Math.max(0, g.lives - 1));
    for (let i = 0; i < spare; i++) drawPac(ctx, 1.6 + i * 1.7, y, 0.56, Math.PI, 0.55, true);
    const first = Math.max(1, g.level - 6);
    for (let lv = first, i = 0; lv <= g.level; lv++, i++) fruitAt(PM.fruitOf(lv), 26.3 - i * 1.7, y, 1.2, 4);
  }

  return { init, setArt, resize, tick, draw, freshFonts: () => sprites.clear(), drawPac, drawGhost, drawFruit, GHOST_COLORS, PAC_COLOR, DOT_COLOR, POWER_COLOR, VIEW_H, S };
})();
