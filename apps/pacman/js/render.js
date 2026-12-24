'use strict';
/* ═══ Отрисовка: лабиринт (неоновые стены), точки, герои, фрукты, нижняя полоса (жизни и фрукты) ═══
 * Рисуем в единицах «клетка» (setTransform с масштабом px на клетку); текст — в пикселях экрана. */
const R = (() => {
  const COLS = PM.COLS, ROWS = PM.ROWS, STRIP = 2, VIEW_H = ROWS + STRIP;   // снизу 2 ряда: жизни и фрукты
  const PAC_COLOR = '#ffd60a';
  // классические цвета привидений (узнаваемость важнее палитры): Блинки, Пинки, Инки, Клайд
  const GHOST_COLORS = ['#ff2d2d', '#ffb8ff', '#00ffff', '#ffb852'];
  const FRIGHT_BODY = '#2b4bff', FRIGHT_FACE = '#ffd2a6', FLASH_BODY = '#eef2ff', FLASH_FACE = '#ff3b5c';
  const DOT_COLOR = '#ffc9a3', POWER_COLOR = '#ffb36b', DOOR_COLOR = '#ff4dd2';
  const FONT = '"Russo One", Rubik, sans-serif';
  const PAC_R = 0.6, GHOST_W = 1.18;

  let cv = null, ctx = null;
  const S = { px: 20, dpr: 1, cssW: 0, cssH: 0 };       // px — пикселей холста на клетку
  const bl = n => n * S.px / 20;                       // размытие свечения: задаётся «в пикселях при клетке 20»
  const layerA = document.createElement('canvas'), layerB = document.createElement('canvas');   // стены: обычные и белые (мигание)
  let layerKey = '';

  function init(canvas) { cv = canvas; ctx = cv.getContext('2d'); }

  // размер холста под доступную область (в CSS-пикселях); возвращает фактический размер
  function resize(availW, availH) {
    const s = Math.max(6, Math.min(availW / COLS, availH / VIEW_H, 26));
    const w = Math.floor(COLS * s), h = Math.floor(VIEW_H * s);
    S.dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    cv.width = Math.round(w * S.dpr); cv.height = Math.round(h * S.dpr);
    S.px = cv.width / COLS; S.cssW = w; S.cssH = h;
    layerKey = '';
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
      // лёгкая заливка внутри стен (отдельным слоем, иначе перекрытия дают «кирпичи»)
      const tint = document.createElement('canvas');
      tint.width = layer.width; tint.height = layer.height;
      const tg = tint.getContext('2d');
      tg.setTransform(S.px, 0, 0, S.px, S.px, S.px);
      tg.strokeStyle = tg.fillStyle = color;
      shape(tg, OUTER - LINE * 2);
      m.save(); m.setTransform(1, 0, 0, 1, 0, 0); m.globalAlpha = white ? 0.25 : 0.11; m.drawImage(tint, 0, 0); m.restore();
      // дверь домика
      m.save();
      m.fillStyle = DOOR_COLOR; m.shadowColor = DOOR_COLOR; m.shadowBlur = bl(8);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
        if (maze.grid[r][c] === PM.T_DOOR) m.fillRect(c, r + 0.4, 1, 0.2);
      m.restore();
    }
  }

  /* ── Фигуры ── */
  function pacShape(g, x, y, r, ang, mouth) {
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, r, ang + mouth, ang + Math.PI * 2 - mouth);
    g.closePath();
  }
  function drawPac(g, x, y, r, ang, mouth, glow) {
    g.save();
    g.fillStyle = PAC_COLOR;
    if (glow) { g.shadowColor = PAC_COLOR; g.shadowBlur = glow; }
    pacShape(g, x, y, r, ang, mouth);
    g.fill();
    g.restore();
  }

  // привидение шириной w с центром (x, y); look: normal | fright | flash | eyes
  function drawGhost(g, x, y, w, color, dir, look, t, glow) {
    const r = w / 2;
    g.save();
    if (look !== 'eyes') {
      const body = look === 'fright' ? FRIGHT_BODY : look === 'flash' ? FLASH_BODY : color;
      g.fillStyle = body;
      if (glow) { g.shadowColor = body; g.shadowBlur = glow; }
      const top = y - w * 0.1, bottom = y + w * 0.5;
      g.beginPath();
      g.arc(x, top, r, Math.PI, 0);
      g.lineTo(x + r, bottom);
      const wave = (Math.floor(t / 8) % 2) ? w / 9 : 0;      // «юбка» шевелится
      g.lineTo(x + r * 0.66, bottom - w / 6 + wave);
      g.lineTo(x + r * 0.33, bottom - wave);
      g.lineTo(x, bottom - w / 6 + wave);
      g.lineTo(x - r * 0.33, bottom - wave);
      g.lineTo(x - r * 0.66, bottom - w / 6 + wave);
      g.lineTo(x - r, bottom);
      g.closePath();
      g.fill();
      g.shadowBlur = 0;
    }
    if (look === 'fright' || look === 'flash') {
      // испуг: глаза-квадратики и волнистый рот
      const face = look === 'flash' ? FLASH_FACE : FRIGHT_FACE;
      g.fillStyle = face;
      g.fillRect(x - w * 0.27, y - w * 0.22, w * 0.16, w * 0.16);
      g.fillRect(x + w * 0.11, y - w * 0.22, w * 0.16, w * 0.16);
      g.beginPath();
      const my = y + w * 0.16;
      g.moveTo(x - w * 0.34, my + w * 0.06);
      for (let i = 1; i <= 6; i++) g.lineTo(x - w * 0.34 + i * w * 0.113, my + (i % 2 ? -w * 0.06 : w * 0.06));
      g.strokeStyle = face; g.lineWidth = w * 0.07; g.lineJoin = 'round';
      g.stroke();
    } else {
      const ex = dir.x * w * 0.09, ey = dir.y * w * 0.09;
      g.fillStyle = '#ffffff';
      for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * w * 0.2 + ex, y - w * 0.12 + ey, w * 0.15, w * 0.19, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#1f3cff';
      for (const s of [-1, 1]) { g.beginPath(); g.arc(x + s * w * 0.2 + ex * 1.9, y - w * 0.12 + ey * 1.9, w * 0.085, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }

  /* ── Бонусные фрукты: рисунки в квадрате размером s с центром (x, y) ── */
  function drawFruit(g, k, x, y, s, glow) {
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

  // текст в пикселях экрана по координатам в клетках
  function text(str, x, y, size, color, glow, plate) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `400 ${Math.round(size * S.px)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const px = x * S.px, py = y * S.px;
    if (plate) {
      const w = ctx.measureText(str).width + S.px * 1.2, h = S.px * (size + 0.7);
      ctx.fillStyle = 'rgba(4,6,22,.88)';
      ctx.strokeStyle = plate; ctx.lineWidth = Math.max(1, S.px * 0.08);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(px - w / 2, py - h / 2, w, h, S.px * 0.5); else ctx.rect(px - w / 2, py - h / 2, w, h);
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = color;
    if (glow) { ctx.shadowColor = color; ctx.shadowBlur = bl(glow); }
    ctx.fillText(str, px, py + S.px * 0.05);
    ctx.restore();
  }

  const DIR_ANGLE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

  // герой у края туннеля рисуется дважды — уходит с одной стороны и появляется с другой
  function wrapDraw(x, fn) {
    fn(x);
    if (x < 1) fn(x + COLS); else if (x > COLS - 1) fn(x - COLS);
  }
  // у краёв поля (в туннеле) — без свечения: размытие у края холста оставляет артефакты
  const edgeGlow = (x, glow) => (x < 1.6 || x > COLS - 1.6 ? 0 : glow);

  /* ── Кадр ── */
  function draw(g, now) {
    if (!ctx || !g) return;
    buildMaze(g.maze);
    const t = g.tick;
    ctx.setTransform(S.px, 0, 0, S.px, 0, 0);
    ctx.clearRect(0, 0, COLS, VIEW_H);
    ctx.fillStyle = 'rgba(4,6,22,.6)';
    ctx.fillRect(0, 0, COLS, ROWS);
    // стены (мигают при прохождении уровня)
    const clearFlash = g.phase === 'clear' && g.phaseT >= PM.CLEAR_FREEZE;
    const white = clearFlash && Math.floor((g.phaseT - PM.CLEAR_FREEZE) / PM.CLEAR_FLASH) % 2 === 0;
    ctx.drawImage(white ? layerB : layerA, -1, -1, layerA.width / S.px, layerA.height / S.px);
    drawDots(g, t);

    // фрукт и его очки
    const F = PM.POS.fruit;
    if (g.fruit) drawFruit(ctx, g.fruit.k, F.x, F.y, 1.35, bl(10));
    if (g.fruitPts) text(String(g.fruitPts.pts), F.x, F.y, 0.8, '#ff8fe0', 10);

    // герои (в лабиринте, с обрезкой по краям — для туннеля)
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, COLS, ROWS); ctx.clip();
    const hideAll = (g.phase === 'ready' && g.intro) || g.phase === 'over';
    const dyingAnim = g.phase === 'dying' && g.phaseT >= PM.DIE_FREEZE;
    const ghostsVisible = !hideAll && !dyingAnim && !(g.phase === 'clear' && g.phaseT >= PM.CLEAR_FREEZE);
    if (ghostsVisible) {
      // глаза — под телами; съеденное только что — вместо него очки
      const order = g.ghosts.slice().sort((a, b) => (PM.ghostLook(g, b) === 'eyes') - (PM.ghostLook(g, a) === 'eyes'));
      for (const gh of order) {
        if (g.phase === 'freeze' && gh === g.eaten) continue;
        const look = PM.ghostLook(g, gh);
        const gl = look === 'eyes' ? 0 : edgeGlow(gh.x, bl(10));
        wrapDraw(gh.x, x => drawGhost(ctx, x, gh.y, GHOST_W, GHOST_COLORS[gh.idx], gh.dir, look, t, gl));
      }
    }
    const p = g.pac;
    if (!hideAll && g.phase !== 'freeze') {
      if (g.phase === 'dying' && dyingAnim) {
        // гибель: Pac-Man «раскрывается» и исчезает
        const k = (g.phaseT - PM.DIE_FREEZE) / PM.DIE_ANIM;
        if (k < 1) drawPac(ctx, p.x, p.y, PAC_R, -Math.PI / 2, Math.min(Math.PI, 0.15 + k * Math.PI), bl(10));
        else if (k < 1.25) {   // искорки
          ctx.save(); ctx.strokeStyle = PAC_COLOR; ctx.lineWidth = 0.08; ctx.lineCap = 'round';
          const rr = 0.25 + (k - 1) * 2;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr); ctx.lineTo(p.x + Math.cos(a) * (rr + 0.25), p.y + Math.sin(a) * (rr + 0.25)); }
          ctx.stroke(); ctx.restore();
        }
      } else {
        const mouth = g.phase === 'ready' || (g.phase === 'clear') ? 0.06 : 0.06 + 0.6 * Math.abs(Math.sin(p.anim * 0.42));
        const gl = edgeGlow(p.x, bl(12));
        wrapDraw(p.x, x => drawPac(ctx, x, p.y, PAC_R, DIR_ANGLE[p.dir.k], mouth, gl));
      }
    }
    // очки за привидение — на его месте, пока игра стоит
    if (g.phase === 'freeze' && g.eaten) text(String(g.eatenPts), g.eaten.x, g.eaten.y, 0.78, '#00e5ff', 10);
    ctx.restore();

    // надписи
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

  function drawDots(g, t) {
    const d = g.dots;
    ctx.fillStyle = DOT_COLOR;
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (d[r][c] !== 1) continue;
      ctx.moveTo(c + 0.62, r + 0.5);
      ctx.arc(c + 0.5, r + 0.5, 0.12, 0, Math.PI * 2);
    }
    ctx.fill();
    // энерджайзеры: в игре мигают, в паузах между фазами горят ровно
    const blink = g.phase === 'play' && Math.floor(t / 10) % 2 === 1;
    ctx.save();
    ctx.globalAlpha = blink ? 0.3 : 1;
    ctx.fillStyle = POWER_COLOR; ctx.shadowColor = POWER_COLOR; ctx.shadowBlur = bl(12);
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (d[r][c] !== 2) continue;
      ctx.moveTo(c + 0.88, r + 0.5);
      ctx.arc(c + 0.5, r + 0.5, 0.38, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }

  // нижняя полоса, как в аркаде: запасные жизни слева, фрукты пройденных уровней справа
  function drawStrip(g) {
    const y = ROWS + 0.95;    // свечение значков не должно касаться нижнего края холста
    const spare = g.phase === 'over' ? 0 : Math.min(5, Math.max(0, g.lives - 1));
    for (let i = 0; i < spare; i++) drawPac(ctx, 1.6 + i * 1.7, y, 0.56, Math.PI, 0.55, bl(5));
    const first = Math.max(1, g.level - 6);
    for (let lv = first, i = 0; lv <= g.level; lv++, i++) drawFruit(ctx, PM.fruitOf(lv), 26.3 - i * 1.7, y, 1.2, bl(4));
  }

  return { init, resize, draw, drawPac, drawGhost, drawFruit, GHOST_COLORS, PAC_COLOR, DOT_COLOR, POWER_COLOR, VIEW_H, S };
})();
