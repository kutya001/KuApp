'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ЗМЕЙКА — движок: поле, лабиринты, уровни, шаг логики, еда, ИИ.
 * Поле всегда «тор» (края сквозные); сплошной край — это просто стены
 * по периметру. Клетка — индекс i = y * W + x. Направления: 0 вверх,
 * 1 вправо, 2 вниз, 3 влево. Логика идёт фиксированными шагами
 * (advance накапливает время), от частоты кадров не зависит.
 * ═════════════════════════════════════════════════════════════ */
const SE = (function () {
  'use strict';

  /* ── Случайные числа с зерном (mulberry32) ── */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  const OPP = d => (d + 2) & 3;
  const TR = [3, 2, 1, 0];          // направление после транспонирования поля (альбомная ориентация)
  const BIG = 1 << 29;
  const MAX_QUEUE = 3;              // поворотов «про запас»
  // размеры поля в портретной ориентации (ширина × высота); в альбомной поле транспонируется
  const SIZES = { S: [15, 23], M: [19, 29], L: [23, 35] };

  /* ── Еда ── */
  const FOOD = {
    apple:  { pts: 1, grow: true },
    gold:   { pts: 3, grow: true },    // ×3 очка
    slow:   { pts: 1, grow: true },    // замедление
    shrink: { pts: 1, grow: false },   // −3 длины
    ghost:  { pts: 1, grow: true },    // 5 с сквозь себя
    bug:    { pts: 0, grow: false }    // «жучок» классики: очки по таймеру, без роста
  };
  const SLOW_MS = 6000, SLOW_K = 1.5, GHOST_MS = 5000, SHRINK = 3, MIN_LEN = 3;
  const TIMED_MS = 120000, TIMED_PENALTY = 10000, COMBO_MAX = 5;

  /* ═══ Лабиринты ═══
   * Каждый лабиринт — функция-рисовалка на построителе D (портрет W×H, W и H нечётные).
   * Координаты задаются долями ширины/высоты (fx/fy), поэтому один и тот же рисунок
   * подходит к размерам S/M/L; симметрия (D.sym) дорисовывает отражения. */
  function stairPts(x1, y1, x2, y2) {     // 4-связная «лесенка» — без диагональных щелей
    const pts = [[x1, y1]], dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1), sx = Math.sign(x2 - x1), sy = Math.sign(y2 - y1);
    let x = x1, y = y1;
    while (x !== x2 || y !== y2) {
      const tx = dx ? (Math.abs(x - x1) + 0.5) / dx : Infinity, ty = dy ? (Math.abs(y - y1) + 0.5) / dy : Infinity;
      if (tx <= ty && x !== x2) x += sx; else y += sy;
      pts.push([x, y]);
    }
    return pts;
  }

  function mk(W, H) {
    const g = new Uint8Array(W * H);
    const D = {
      W, H, g, sym: 1, cx: (W - 1) >> 1, cy: (H - 1) >> 1,
      fx: f => Math.round(f * (W - 1)), fy: f => Math.round(f * (H - 1)),
      put(x, y, val) {
        const v = val === undefined ? 1 : val, s = D.sym, p = [x, y];
        if (s === 'x' || s === 4) p.push(W - 1 - x, y);
        if (s === 'y' || s === 4) p.push(x, H - 1 - y);
        if (s === 4 || s === 2) p.push(W - 1 - x, H - 1 - y);
        for (let k = 0; k < p.length; k += 2) {
          const a = p[k], b = p[k + 1];
          if (a >= 0 && b >= 0 && a < W && b < H) g[b * W + a] = v;
        }
      },
      h(x1, x2, y, v) { for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) D.put(x, y, v); },
      v(x, y1, y2, v) { for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) D.put(x, y, v); },
      rect(x1, y1, x2, y2, v) { for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) D.h(x1, x2, y, v); },
      frame(x1, y1, x2, y2) { D.h(x1, x2, y1); D.h(x1, x2, y2); D.v(x1, y1, y2); D.v(x2, y1, y2); },
      gapH(xc, y, w) { const a = xc - ((w - 1) >> 1); D.h(a, a + w - 1, y, 0); },     // проём в горизонтальной стене
      gapV(x, yc, w) { const a = yc - ((w - 1) >> 1); D.v(x, a, a + w - 1, 0); },
      border() { const s = D.sym; D.sym = 1; D.frame(0, 0, W - 1, H - 1); D.sym = s; },
      stair(x1, y1, x2, y2, skipA, skipB) {
        const p = stairPts(x1, y1, x2, y2);
        p.slice(skipA || 0, p.length - (skipB || 0)).forEach(([x, y]) => D.put(x, y));
      },
      // n линий, симметрично делящих отрезок [0, len-1]
      lines(n, len) {
        const out = [];
        for (let i = 1; i <= n; i++) {
          const j = Math.min(i, n + 1 - i), p = Math.round(j * (len - 1) / (n + 1));
          out.push(i <= (n + 1) / 2 ? p : len - 1 - p);
        }
        return out;
      },
      // сетка комнат nx×ny с дверями шириной door посередине каждой внутренней стенки
      rooms(nx, ny, door) {
        const s = D.sym; D.sym = 1;
        const X = [0, ...D.lines(nx - 1, W), W - 1], Y = [0, ...D.lines(ny - 1, H), H - 1];
        X.forEach(x => D.v(x, 0, H - 1)); Y.forEach(y => D.h(0, W - 1, y));
        const cut = (a, b, fn) => {                     // дверь по центру отрезка [a, b]
          const L = b - a + 1;
          let dw = Math.max(1, Math.min(door, L - 2));
          if ((L - dw) % 2) dw += dw + 1 <= L - 2 ? 1 : -1;   // чётность — чтобы дверь стояла ровно по центру
          if (dw < 1) dw = 1;
          const st = a + ((L - dw) >> 1);
          for (let k = st; k < st + dw; k++) fn(k);
        };
        for (let i = 1; i < X.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) cut(Y[j] + 1, Y[j + 1] - 1, y => D.put(X[i], y, 0));
        for (let j = 1; j < Y.length - 1; j++) for (let i = 0; i < X.length - 1; i++) cut(X[i] + 1, X[i + 1] - 1, x => D.put(x, Y[j], 0));
        D.sym = s;
      }
    };
    return D;
  }
  const oddAbout = v => 2 * Math.max(0, Math.round((v - 1) / 2)) + 1;   // ближайшее нечётное ≥ 1

  const MAZES = {
    empty() {},
    pillars(D) { D.sym = 4; const x = D.fx(.24), y = D.fy(.24); D.rect(x - 1, y - 1, x, y); },
    bar(D) { D.sym = 'x'; D.h(D.fx(.22), D.cx, D.cy); },
    box(D) { D.border(); },
    cross(D) { D.sym = 4; D.h(D.fx(.2), D.cx, D.cy); D.v(D.cx, D.fy(.24), D.cy); },
    corners(D) {
      D.sym = 4; const x = D.fx(.1), y = D.fy(.08);
      D.h(x, x + D.fx(.24), y); D.v(x, y, y + D.fy(.16));
      D.sym = 1; D.rect(D.cx - 1, D.cy - 1, D.cx + 1, D.cy + 1);
    },
    tunnel(D) {           // рамка с проходами посередине сторон + две стенки центрального тоннеля
      D.border(); D.sym = 4;
      D.gapH(D.cx, 0, 3); D.gapV(0, D.cy, 3);
      D.v(D.fx(.32), D.fy(.16), D.cy);
    },
    rails(D) {            // рельсы: длинные (проходы у краёв) чередуются с половинками (проход в центре)
      const ys = D.lines(oddAbout(D.H / 6), D.H);
      ys.forEach((y, i) => { D.sym = 'x'; if (i % 2 === 0) D.h(2, D.cx, y); else D.h(0, D.cx - 2, y); });
    },
    mill(D) {             // мельница-пропеллер: четыре прямые лопасти, смещённые от оси
      D.sym = 2; const { cx, cy } = D;
      D.v(cx + 1, D.fy(.1), cy - 2);
      D.h(cx + 2, D.W - 1 - D.fx(.06), cy + 1);
    },
    frame(D) {            // рамка внутри поля с проходами посередине сторон
      D.border(); D.sym = 4;
      const x = D.fx(.26), y = D.fy(.26);
      D.h(x, D.cx, y); D.v(x, y, D.cy);
      D.gapH(D.cx, y, 3); D.gapV(x, D.cy, 3);
    },
    apartments(D) { D.rooms(2, 3, 3); },
    grid(D) {             // решётка столбиков через 3 клетки
      for (let y = D.cy % 3; y < D.H; y += 3) for (let x = D.cx % 3; x < D.W; x += 3)
        if (x >= 2 && y >= 2 && x <= D.W - 3 && y <= D.H - 3) D.put(x, y);
    },
    zigzag(D) {           // три ломаные стены поперёк поля
      const wave = x => { const t = Math.abs(x - D.cx) % 6; return t < 3 ? t : 6 - t; };   // 0 1 2 3 2 1 0 …
      const line = (yc, flip) => {
        let py = null;
        for (let x = 1; x <= D.W - 2; x++) {
          const y = yc + (flip ? -1 : 1) * (wave(x) - 1);
          D.put(x, y); if (py !== null && py !== y) D.put(x, py);
          py = y;
        }
      };
      D.sym = 1; line(D.fy(.22), false); line(D.cy, true); line(D.H - 1 - D.fy(.22), false);
    },
    rings(D) {            // два кольца: двери у внешнего — сверху/снизу, у внутреннего — слева/справа
      D.border(); D.sym = 4;
      let x = D.fx(.17), y = D.fy(.12);
      D.h(x, D.cx, y); D.v(x, y, D.cy); D.gapH(D.cx, y, 3);
      x = D.fx(.34); y = D.fy(.3);
      D.h(x, D.cx, y); D.v(x, y, D.cy); D.gapV(x, D.cy, 3);
    },
    diamond(D) {          // ромб с проходами в вершинах, рамка с проходами посередине сторон
      D.border(); D.sym = 4;
      D.gapH(D.cx, 0, 3); D.gapV(0, D.cy, 3);
      const rx = D.fx(.32), ry = D.fy(.3);
      D.stair(D.cx, D.cy - ry, D.cx + rx, D.cy, 4, 3);
      D.sym = 1; D.h(D.cx - 1, D.cx + 1, D.cy); D.v(D.cx, D.cy - 1, D.cy + 1);
    },
    islands(D) {          // острова-тетрамино (поворот на 180°)
      D.sym = 2;
      const P = (x, y, c) => c.forEach(([a, b]) => D.put(x + a, y + b));
      P(D.fx(.16), D.fy(.1), [[0, 0], [1, 0], [2, 0], [1, 1]]);
      P(D.fx(.6), D.fy(.17), [[0, 0], [0, 1], [0, 2], [1, 2]]);
      P(D.fx(.22), D.fy(.38), [[0, 0], [1, 0], [0, 1], [1, 1]]);
      P(D.fx(.56), D.fy(.42), [[0, 0], [1, 0], [2, 0], [3, 0]]);
      P(D.fx(.08), D.fy(.75), [[0, 0], [0, 1], [1, 1]]);
    },
    gates(D) {            // поперечные стены во всю ширину с воротами (чередуются: по бокам / в центре)
      const ys = D.lines(oddAbout((D.H - 1) / 7), D.H);
      ys.forEach((y, i) => {
        D.sym = 1; D.h(0, D.W - 1, y);
        if (i % 2) D.gapH(D.cx, y, 3); else { D.sym = 'x'; D.gapH(D.fx(.2), y, 3); }
      });
    },
    bastions(D) {         // зубцы от рамки внутрь + четыре блока в центре
      D.border(); D.sym = 4;
      for (let x = 4; x <= D.cx - 2; x += 4) D.v(x, 1, 2);
      for (let y = 4; y <= D.cy - 2; y += 4) D.h(1, 2, y);
      D.rect(D.cx - 3, D.cy - 3, D.cx - 2, D.cy - 2);
    },
    serpentine(D) {       // змеевик: стенки попеременно от левого и правого края
      D.border(); D.sym = 1;
      const ys = D.lines(oddAbout(D.H / 6), D.H);
      ys.forEach((y, i) => { if (i % 2) D.h(4, D.W - 2, y); else D.h(1, D.W - 5, y); });
    },
    vortex(D) {           // вихрь: двойная спираль (поворот на 180°)
      D.sym = 2; const { cx, cy } = D, y1 = D.fy(.16), x1 = D.fx(.16);
      D.v(cx + 1, y1, cy - 1); D.h(x1, cx + 1, y1); D.v(x1, y1, D.fy(.46));
      const x2 = D.W - 1 - D.fx(.08), y2 = D.fy(.06);
      D.h(D.fx(.4), x2, y2); D.v(x2, y2, D.fy(.3));
    },
    cells(D) { D.rooms(Math.round((D.W - 1) / 4.5), Math.round((D.H - 1) / 4.5), 2); },
    labyrinth(D) {        // настоящий лабиринт: коридоры шириной 2, без тупиков (braid)
      const W = D.W, H = D.H, cw = Math.floor((W - 1) / 3), ch = Math.floor((H - 1) / 3);
      const ox = (W - (cw * 3 + 1)) >> 1, oy = (H - (ch * 3 + 1)) >> 1;
      const R = rng(7919 + W * 131 + H);
      D.sym = 1; D.rect(0, 0, W - 1, H - 1);
      const X = i => ox + 1 + 3 * i, Y = j => oy + 1 + 3 * j;
      for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) D.rect(X(i), Y(j), X(i) + 1, Y(j) + 1, 0);
      const link = new Set(), key = (a, b) => a < b ? a + ',' + b : b + ',' + a;
      const nb = c => { const i = c % cw, j = (c / cw) | 0, r = []; if (i > 0) r.push(c - 1); if (i < cw - 1) r.push(c + 1); if (j > 0) r.push(c - cw); if (j < ch - 1) r.push(c + cw); return r; };
      const open = (a, b) => {
        link.add(key(a, b));
        const ai = a % cw, aj = (a / cw) | 0, bi = b % cw, bj = (b / cw) | 0;
        if (aj === bj) { const x = X(Math.min(ai, bi)) + 2; D.v(x, Y(aj), Y(aj) + 1, 0); }
        else { const y = Y(Math.min(aj, bj)) + 2; D.h(X(ai), X(ai) + 1, y, 0); }
      };
      const seen = new Uint8Array(cw * ch), st = [0]; seen[0] = 1;
      while (st.length) {          // обход в глубину — «идеальный» лабиринт
        const c = st[st.length - 1], fr = nb(c).filter(n => !seen[n]);
        if (!fr.length) { st.pop(); continue; }
        const n = fr[Math.floor(R() * fr.length)];
        open(c, n); seen[n] = 1; st.push(n);
      }
      const deg = c => nb(c).filter(n => link.has(key(c, n))).length;
      for (let c = 0; c < cw * ch; c++) if (deg(c) < 2) {   // убираем тупики: пробиваем ещё одну стену
        const fr = nb(c).filter(n => !link.has(key(c, n)));
        const pref = fr.filter(n => deg(n) < 2), pool = pref.length ? pref : fr;
        if (pool.length) open(c, pool[Math.floor(R() * pool.length)]);
      }
    },
    fortress(D) {         // крепость: рамка с проходами, центральная крепость с воротами, угловые башни
      D.border(); D.sym = 4;
      D.gapH(D.cx, 0, 3); D.gapV(0, D.cy, 3);
      const x = D.fx(.3), y = D.fy(.32);
      D.h(x, D.cx, y); D.v(x, y, D.cy); D.gapH(D.cx, y, 3); D.gapV(x, D.cy, 3);
      const tx = D.fx(.13), ty = D.fy(.12);
      D.rect(tx, ty, tx + 1, ty + 1);
      D.h(tx + 3, tx + 4, ty + 3);
    },
    final(D) {            // финал: рамка с проходами, кольцо с воротами, мельница внутри
      D.border(); D.sym = 4;
      D.gapH(D.cx, 0, 3); D.gapV(0, D.cy, 3);
      const x = D.fx(.18), y = D.fy(.14);
      D.h(x, D.cx, y); D.v(x, y, D.cy);
      D.gapH(D.fx(.36), y, 2); D.gapV(x, D.fy(.34), 2);
      D.sym = 2; const { cx, cy } = D;
      D.v(cx + 1, D.fy(.26), cy - 2);
      D.h(cx + 2, D.W - 1 - D.fx(.3), cy + 1);
    }
  };

  /* ── Кампания: 24 уровня ──
   * bonus: шанс бонуса после обычной еды и веса видов [золото, замедление, укорочение, призрак] */
  const B = (chance, gold, slow, shrink, ghost) => ({ chance, w: { gold: gold || 0, slow: slow || 0, shrink: shrink || 0, ghost: ghost || 0 } });
  const LV = (id, name, maze, speed, target, theme, bonus, tip) => ({ id, name, maze, speed, target, theme, bonus, tip });
  const LEVELS = [
    LV(1, 'Обучение', 'empty', 165, 6, 'classic', null, 'Свайп или стрелки — поворот. Края поля сквозные'),
    LV(2, 'Столбы', 'pillars', 160, 8, 'ice', B(.25, 1), 'Золотая еда ★ — сразу +3 очка'),
    LV(3, 'Барьер', 'bar', 155, 10, 'cyber', B(.25, 1), 'Стены смертельны — обходи их'),
    LV(4, 'Коробка', 'box', 150, 11, 'fire', B(.25, 1), 'Края закрыты стеной — сквозь них не пройти'),
    LV(5, 'Крест', 'cross', 146, 12, 'neon', B(.3, 2, 1), 'Синяя еда ⏳ на 6 секунд замедляет змейку'),
    LV(6, 'Углы', 'corners', 142, 13, 'ice', B(.3, 2, 1), 'Повороты можно нажимать заранее — до трёх'),
    LV(7, 'Тоннель', 'tunnel', 138, 14, 'cyber', B(.3, 2, 1), 'Проходы в рамке ведут на другую сторону поля'),
    LV(8, 'Рельсы', 'rails', 134, 15, 'fire', B(.3, 2, 1, 1), 'Оранжевая еда ✂ укорачивает змейку на 3'),
    LV(9, 'Мельница', 'mill', 130, 16, 'neon', B(.3, 2, 1, 1), 'Лопасти мельницы — обходи по кругу'),
    LV(10, 'Рамка', 'frame', 126, 17, 'void', B(.3, 2, 1, 1), 'В рамку ведут четыре прохода'),
    LV(11, 'Квартиры', 'apartments', 122, 18, 'ice', B(.32, 2, 1, 1, 1), 'Фиолетовая еда 👻 — 5 секунд сквозь себя'),
    LV(12, 'Решётка', 'grid', 118, 19, 'cyber', B(.32, 2, 1, 1, 1), 'Между столбиками — коридоры в две клетки'),
    LV(13, 'Зигзаг', 'zigzag', 115, 20, 'fire', B(.32, 2, 1, 1, 1), 'Ломаные стены — края поля сквозные'),
    LV(14, 'Кольца', 'rings', 112, 21, 'neon', B(.32, 2, 1, 1, 1), 'Двери колец смотрят в разные стороны'),
    LV(15, 'Ромб', 'diamond', 109, 22, 'void', B(.32, 2, 1, 1, 1), 'В ромб — через вершины'),
    LV(16, 'Острова', 'islands', 106, 23, 'ice', B(.34, 2, 1, 1, 1), 'Петляй между островами'),
    LV(17, 'Ворота', 'gates', 103, 24, 'cyber', B(.34, 2, 1, 1, 1), 'Ворота чередуются: по бокам и в центре'),
    LV(18, 'Бастионы', 'bastions', 100, 25, 'fire', B(.34, 2, 1, 1, 1), 'Не заезжай в карманы между зубцами длинной змейкой'),
    LV(19, 'Змеевик', 'serpentine', 97, 26, 'neon', B(.34, 2, 1, 2, 1), 'Один длинный коридор — разворачивайся в широких местах'),
    LV(20, 'Вихрь', 'vortex', 94, 27, 'void', B(.34, 2, 1, 1, 1), 'Лопасти закручены по часовой стрелке'),
    LV(21, 'Соты', 'cells', 91, 28, 'ice', B(.36, 2, 1, 2, 1), 'Маленькие комнаты — узкие двери'),
    LV(22, 'Лабиринт', 'labyrinth', 88, 29, 'cyber', B(.36, 2, 1, 2, 1), 'Коридоры в две клетки, тупиков нет'),
    LV(23, 'Крепость', 'fortress', 85, 31, 'fire', B(.36, 2, 1, 2, 1), 'Ворота крепости — с четырёх сторон'),
    LV(24, 'Финал', 'final', 82, 34, 'void', B(.36, 2, 1, 2, 1), 'Финальное испытание!')
  ];

  /* ── Классика (как на Nokia): сплошные стены по краю, скорость 1–9, лабиринт на выбор ── */
  const CLASSIC_MAZES = [
    { id: 'none', name: 'Без лабиринта' }, { id: 'tunnel', name: 'Тоннель' }, { id: 'mill', name: 'Мельница' },
    { id: 'rails', name: 'Рельсы' }, { id: 'apartments', name: 'Квартиры' }, { id: 'rings', name: 'Кольца' }
  ];
  const CLASSIC_SPEED = [0, 260, 220, 185, 155, 130, 110, 92, 77, 64];   // мс на шаг для скоростей 1–9
  const BUG_EVERY = 5;                       // жучок — после каждой 5-й еды

  /* ── Против ИИ ── */
  const AI = {
    easy:   { rand: 0.3,  safe: false, avoid: false, smart: false },   // часто ошибается, не думает наперёд, может влететь в лоб
    normal: { rand: 0.1,  safe: true,  avoid: true,  smart: false },   // путь + проверка безопасности, держится выбранной еды, иногда «зевает»
    hard:   { rand: 0,    safe: true,  avoid: true,  smart: true }     // + каждый ход выбирает еду, до которой успеет раньше соперника
  };
  const VS_SPEED = 120, VS_TARGETS = [10, 20, 30];

  /* ── Поле ── */
  function buildMaze(id, W, H, border) {
    const D = mk(W, H);
    (MAZES[id] || MAZES.empty)(D);
    if (border) { D.sym = 1; D.border(); }
    return D.g;
  }
  function transpose(g, W, H) {       // портрет W×H → альбом H×W
    const t = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) t[x * H + y] = g[y * W + x];
    return t;
  }
  function neighbors(W, H) {          // таблица соседей на торе: nb[i*4+d]
    const nb = new Int32Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let d = 0; d < 4; d++)
      nb[(y * W + x) * 4 + d] = ((y + DY[d] + H) % H) * W + (x + DX[d] + W) % W;
    return nb;
  }
  // разбор лабиринта: связность свободных клеток, тупики (≥3 стены вокруг), доля стен
  function analyze(walls, W, H) {
    const N = W * H, nb = neighbors(W, H), comp = new Int32Array(N).fill(-1);
    let comps = 0, free = 0, dead = [];
    for (let i = 0; i < N; i++) {
      if (walls[i]) continue;
      free++;
      let w = 0; for (let d = 0; d < 4; d++) w += walls[nb[i * 4 + d]] ? 1 : 0;
      if (w >= 3) dead.push(i);
      if (comp[i] >= 0) continue;
      const q = [i]; comp[i] = comps;
      while (q.length) { const c = q.pop(); for (let d = 0; d < 4; d++) { const n = nb[c * 4 + d]; if (!walls[n] && comp[n] < 0) { comp[n] = comps; q.push(n); } } }
      comps++;
    }
    return { comps, free, deadEnds: dead, wallFrac: 1 - free / N };
  }

  /* ═══ Партия ═══ */
  function newGame(o) {
    o = o || {};
    const mode = ['campaign', 'classic', 'endless', 'timed', 'vs'].includes(o.mode) ? o.mode : 'campaign';
    const size = SIZES[o.size] ? o.size : 'M';
    const [pw, ph] = SIZES[size];
    const seed = (o.seed === undefined ? (Date.now() ^ (Math.random() * 1e9)) : o.seed) >>> 0;
    let maze = 'empty', border = false, base = 150, lvl = null, speed = 0, diff = null, target = Infinity;
    if (mode === 'campaign') {
      lvl = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, o.level | 0))];
      maze = lvl.maze; base = lvl.speed; target = lvl.target;
    } else if (mode === 'classic') {
      speed = Math.max(1, Math.min(9, o.speed | 0 || 5));
      maze = CLASSIC_MAZES.some(m => m.id === o.maze) ? o.maze : 'none';
      border = true; base = CLASSIC_SPEED[speed];
    } else if (mode === 'endless') base = 160;
    else if (mode === 'timed') base = 115;
    else {
      diff = AI[o.diff] ? o.diff : 'normal';
      target = VS_TARGETS.includes(o.target) ? o.target : 20;
      border = true; base = VS_SPEED;
    }
    let walls = buildMaze(mode === 'classic' && maze === 'none' ? 'empty' : maze, pw, ph, border);
    const land = !!o.land;
    let W = pw, H = ph;
    if (land) { walls = transpose(walls, pw, ph); W = ph; H = pw; }
    const N = W * H, nb = neighbors(W, H);
    const deadEnd = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (!walls[i]) { let w = 0; for (let d = 0; d < 4; d++) w += walls[nb[i * 4 + d]] ? 1 : 0; if (w >= 3) deadEnd[i] = 1; }
    const G = {
      mode, size, land, W, H, N, walls, nb, deadEnd, seed, rng: rng(seed),
      lvl, maze, speed, diff, target, base, slowMs: 0,
      snakes: [], foods: [], ev: [],
      stepN: 0, time: 0, acc: 0, over: null, crash: false,
      apples: 0,                      // съедено обычной еды (всеми)
      parSum: 0,                      // кампания: сумма кратчайших путей к съеденной еде (для звёзд)
      bugs: 0, bugBest: 0,            // классика: съедено жучков, лучший множитель
      timeLeft: mode === 'timed' ? TIMED_MS : 0, combo: 1, maxCombo: 1, lastEat: -1e9, crashes: 0,
      comboWin: Math.round((W + H) * 0.6)
    };
    // стартовые позиции: в портрете — снизу по центру, головой вверх (в альбоме — транспонированно)
    const anchor = (fx, fy, dir) => {
      const x = Math.round(fx * (pw - 1)), y = Math.round(fy * (ph - 1));
      return land ? [y, x, TR[dir]] : [x, y, dir];
    };
    const need = Math.max(5, Math.ceil(1000 / base));
    if (mode === 'vs') {
      const a = anchor(.28, .78, 0), b = anchor(.72, .22, 2);
      G.snakes.push(makeSnake(G, a, need, null));
      G.snakes.push(makeSnake(G, b, need, diff));
      spawn(G, 'apple'); spawn(G, 'apple');
    } else {
      G.snakes.push(makeSnake(G, anchor(.5, .7, 0), need, null));
      spawn(G, 'apple');
    }
    return G;
  }

  function makeSnake(G, a, need, ai) {
    const p = placeSnake(G, a[0], a[1], a[2], need) || { body: [((G.H >> 1) * G.W) + (G.W >> 1)], dir: 0 };
    return { body: p.body, dir: p.dir, queue: [], alive: true, ai, score: 0, eaten: 0, maxLen: p.body.length,
      ghostMs: 0, prevHead: -1, tailGone: -1, cause: null, passes: 0 };
  }

  // занято ли: стена, змейка, еда
  function occupancy(G) {
    const occ = new Uint8Array(G.N);
    for (let i = 0; i < G.N; i++) if (G.walls[i]) occ[i] = 1;
    for (const s of G.snakes) if (s.alive) for (const c of s.body) occ[c] = 2;
    for (const f of G.foods) occ[f.c] = 3;
    return occ;
  }

  // Старт: свободный отрезок (тело 3 клетки + запас хода need клеток впереди) как можно ближе к якорю
  function placeSnake(G, ax, ay, pref, need, len) {
    len = len || 3;
    const W = G.W, H = G.H, occ = occupancy(G);
    for (let nd = need; nd >= 2; nd--) {
      let best = null, bestScore = Infinity;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let d = 0; d < 4; d++) {
        const score = Math.abs(x - ax) + Math.abs(y - ay) + (d === pref ? 0 : 8);
        if (score >= bestScore) continue;
        let ok = true;
        for (let k = -(len - 1); k <= nd && ok; k++) {
          const cx = (x + DX[d] * k + W * 4) % W, cy = (y + DY[d] * k + H * 4) % H;
          if (occ[cy * W + cx]) ok = false;
        }
        if (ok) { best = { x, y, d }; bestScore = score; }
      }
      if (best) {
        const body = [];
        for (let k = 0; k < len; k++) body.push(((best.y - DY[best.d] * k + H * 4) % H) * W + (best.x - DX[best.d] * k + W * 4) % W);
        return { body, dir: best.d };
      }
    }
    return null;
  }

  // Честное появление еды: не на стене/змейке/еде, не вплотную к голове (8 соседей), не в тупике
  function spawn(G, type, life) {
    const occ = occupancy(G), W = G.W, H = G.H, N = G.N, near = new Uint8Array(N);
    for (const s of G.snakes) if (s.alive) {
      const hx = s.body[0] % W, hy = (s.body[0] / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near[((hy + dy + H) % H) * W + (hx + dx + W) % W] = 1;
    }
    const pick = rule => { const c = []; for (let i = 0; i < N; i++) if (rule(i)) c.push(i); return c; };
    let cand = pick(i => !occ[i] && !near[i] && !G.deadEnd[i]);
    if (!cand.length) cand = pick(i => !occ[i] && !G.deadEnd[i]);    // совсем тесно — можно и рядом с головой
    if (!cand.length) cand = pick(i => !occ[i]);
    if (!cand.length) return null;
    const c = cand[Math.floor(G.rng() * cand.length)];
    const f = { c, type, life: life || 0, max: life || 0, par: 0, born: G.stepN };
    if (G.mode === 'campaign') f.par = wallDist(G, G.snakes[0].body[0], c);
    G.foods.push(f);
    return f;
  }

  // кратчайший путь по полю без учёта тела (для звёзд кампании)
  function wallDist(G, a, b) {
    if (a === b) return 0;
    const dist = new Int32Array(G.N).fill(-1), q = new Int32Array(G.N);
    let qh = 0, qt = 0; q[qt++] = a; dist[a] = 0;
    while (qh < qt) {
      const c = q[qh++];
      for (let d = 0; d < 4; d++) {
        const n = G.nb[c * 4 + d];
        if (dist[n] >= 0 || G.walls[n]) continue;
        dist[n] = dist[c] + 1;
        if (n === b) return dist[n];
        q[qt++] = n;
      }
    }
    return G.W + G.H;
  }

  const interval = G => G.base * (G.slowMs > 0 ? SLOW_K : 1);
  const bonusLife = G => Math.round((G.W + G.H) * 1.2);   // шагов
  const bugLife = G => Math.round((G.W + G.H) * 0.75);
  // цена жучка: скорость × (10 … 1) — чем быстрее съеден, тем дороже
  const bugMult = f => Math.max(1, Math.ceil(10 * f.life / Math.max(1, f.max)));

  function pickBonus(G, w) {
    const types = ['gold', 'slow', 'shrink', 'ghost'].filter(t => w[t] > 0);
    const sum = types.reduce((a, t) => a + w[t], 0);
    let r = G.rng() * sum;
    for (const t of types) { r -= w[t]; if (r < 0) return t; }
    return types[types.length - 1];
  }
  // какие бонусы бывают в режиме: шанс после обычной еды и веса видов
  function bonusCfg(G) {
    if (G.mode === 'campaign') return G.lvl.bonus;
    if (G.mode === 'endless') return { chance: 0.3, w: { gold: 4, slow: 2, shrink: 2, ghost: 2 } };
    if (G.mode === 'timed') return { chance: 0.3, w: { gold: 5, slow: 0, shrink: 2, ghost: 2 } };
    if (G.mode === 'vs') return { chance: 0.2, w: { gold: 1 } };
    return null;
  }

  /* ── Ввод: очередь поворотов без разворота на 180° ── */
  function turn(G, d, si) {
    const s = G.snakes[si || 0];
    if (!s || !s.alive || s.ai || G.over || !(d >= 0 && d < 4)) return false;
    const q = s.queue, last = q.length ? q[q.length - 1] : s.dir;
    if (q.length >= MAX_QUEUE || d === last || d === OPP(last)) return false;
    q.push(d);
    return true;
  }

  /* ── Шаг логики ── */
  function step(G) {
    const S = G.snakes, live = S.filter(s => s.alive), dt = interval(G);
    G.stepN++;
    for (const s of live) {
      if (s.ai) s.dir = aiChoose(G, s);
      else if (s.queue.length) s.dir = s.queue.shift();
    }
    for (const s of live) {
      s.nh = G.nb[s.body[0] * 4 + s.dir];
      s.nf = G.foods.find(f => f.c === s.nh) || null;
      s.cause = null; s.passed = false;
    }
    // столкновения: кончик хвоста, который в этот ход уходит, не мешает
    for (const s of live) {
      if (G.walls[s.nh]) { s.cause = 'wall'; continue; }
      for (const t of live) {
        const lim = t.body.length - (t.nf && FOOD[t.nf.type].grow ? 0 : 1);
        for (let i = 0; i < lim; i++) {
          if (t.body[i] !== s.nh) continue;
          if (t === s && s.ghostMs > 0) { s.passed = true; continue; }   // призрак проходит сквозь себя
          s.cause = t === s ? 'self' : 'enemy'; break;
        }
        if (s.cause) break;
        if (t !== s && t.nh === s.nh) { s.cause = 'head'; break; }      // лоб в лоб
      }
    }
    for (const s of live) {
      if (s.cause) continue;
      s.prevHead = s.body[0];
      s.body.unshift(s.nh);
      s.tailGone = s.nf && FOOD[s.nf.type].grow ? -1 : s.body.pop();
      if (s.passed) { s.passes++; G.ev.push({ t: 'ghostPass', s: S.indexOf(s) }); }
    }
    const dead = live.filter(s => s.cause);
    for (const s of dead) { s.alive = false; s.queue = []; G.ev.push({ t: 'die', s: S.indexOf(s), cause: s.cause }); }
    // эффекты идут по игровому времени шага
    if (G.slowMs > 0) G.slowMs = Math.max(0, G.slowMs - dt);
    for (const s of live) if (s.ghostMs > 0) { s.ghostMs = Math.max(0, s.ghostMs - dt); if (!s.ghostMs) G.ev.push({ t: 'ghostEnd', s: S.indexOf(s) }); }
    for (const s of live) if (!s.cause && s.nf && G.foods.includes(s.nf)) eat(G, s, s.nf);
    // бонусы живут ограниченное число шагов
    for (let i = G.foods.length - 1; i >= 0; i--) {
      const f = G.foods[i];
      if (f.max && f.born < G.stepN && --f.life <= 0) { G.foods.splice(i, 1); G.ev.push({ t: 'gone', type: f.type, c: f.c }); }
    }
    if (G.mode === 'timed' && G.combo > 1 && G.stepN - G.lastEat > G.comboWin) { G.combo = 1; G.ev.push({ t: 'combo', v: 1 }); }
    checkEnd(G, dead);
  }

  function eat(G, s, f) {
    G.foods.splice(G.foods.indexOf(f), 1);
    const si = G.snakes.indexOf(s);
    let pts = FOOD[f.type].pts, mult = 1;
    if (G.mode === 'classic') {
      if (f.type === 'apple') pts = G.speed;
      else if (f.type === 'bug') { mult = bugMult(f); pts = G.speed * mult; G.bugs++; G.bugBest = Math.max(G.bugBest, mult); }
    }
    if (G.mode === 'timed') {
      G.combo = G.stepN - G.lastEat <= G.comboWin ? Math.min(COMBO_MAX, G.combo + 1) : 1;
      G.lastEat = G.stepN; G.maxCombo = Math.max(G.maxCombo, G.combo);
      pts *= G.combo; mult = G.combo;
    }
    if (f.type === 'slow') G.slowMs = SLOW_MS;
    if (f.type === 'ghost') s.ghostMs = GHOST_MS;
    if (f.type === 'shrink') { for (let k = 0; k < SHRINK && s.body.length > MIN_LEN; k++) s.body.pop(); s.tailGone = -1; }
    s.score += pts; s.eaten++;
    s.maxLen = Math.max(s.maxLen, s.body.length);
    if (!s.ai && G.mode === 'campaign') G.parSum += f.par;
    G.ev.push({ t: 'eat', s: si, type: f.type, c: f.c, pts, mult });
    if (f.type !== 'apple') return;
    // обычная еда: новая еда, ускорение, бонусы
    G.apples++;
    if (G.mode === 'endless') G.base = Math.max(50, G.base - 1.5);
    if (G.mode === 'timed') G.base = Math.max(80, 115 - 0.5 * G.apples);
    if (G.mode === 'campaign' && s.score >= G.target) return;      // уровень пройден — новая еда не нужна
    if (G.mode === 'vs' && s.score >= G.target) return;
    if (!spawn(G, 'apple') && !G.foods.some(x => x.type === 'apple')) G.full = true;
    const hasBonus = G.foods.some(x => x.max);
    if (G.mode === 'classic') {
      if (G.apples % BUG_EVERY === 0 && !hasBonus) { const b = bugLife(G); if (spawn(G, 'bug', b)) G.ev.push({ t: 'bug' }); }
      return;
    }
    const bc = bonusCfg(G);
    if (bc && !hasBonus && G.rng() < bc.chance) { const t = pickBonus(G, bc.w); if (spawn(G, t, bonusLife(G))) G.ev.push({ t: 'bonus', type: t }); }
  }

  function checkEnd(G, dead) {
    const P = G.snakes[0];
    if (G.mode === 'vs') {
      const A = G.snakes[1], cmp = P.score > A.score ? 'win' : P.score < A.score ? 'lose' : 'draw';
      if (dead.length) {
        if (!P.alive && !A.alive) G.over = { r: cmp, why: 'both' };
        else G.over = { r: P.alive ? 'win' : 'lose', why: P.alive ? 'ai' : P.cause };
      } else if (P.score >= G.target || A.score >= G.target) G.over = { r: cmp, why: 'target' };
      return;
    }
    if (dead.length) {
      if (G.mode === 'timed') { G.crash = true; G.crashes++; return; }   // −10 с и новая змейка (respawn)
      G.over = { r: 'lose', why: P.cause };
      return;
    }
    if (G.mode === 'campaign' && P.score >= G.target) G.over = { r: 'win', why: 'target' };
    else if (G.full) G.over = { r: 'win', why: 'full' };
  }

  // накопление времени: шаги фиксированной длины, остаток переносится на следующий кадр
  function advance(G, dt) {
    if (G.over || G.crash) return 0;
    G.time += dt;
    if (G.mode === 'timed') {
      G.timeLeft -= dt;
      if (G.timeLeft <= 0) { G.timeLeft = 0; G.over = { r: 'time', why: 'time' }; return 0; }
    }
    G.acc += dt;
    let n = 0;
    while (!G.over && !G.crash && G.acc >= interval(G)) {
      G.acc -= interval(G); step(G);
      if (++n >= 6) { G.acc = 0; break; }       // очень длинный кадр — не догоняем бесконечно
    }
    return n;
  }

  // «На время»: после аварии — штраф и новая змейка (очки сохраняются)
  function respawn(G) {
    const s = G.snakes[0];
    s.alive = false; s.body = [];
    const [pw, ph] = SIZES[G.size];
    const ax = Math.round(.5 * (pw - 1)), ay = Math.round(.6 * (ph - 1));
    const p = placeSnake(G, G.land ? ay : ax, G.land ? ax : ay, G.land ? TR[0] : 0, 6) || placeSnake(G, 0, 0, 0, 2);
    if (!p) { G.crash = false; G.over = { r: 'time', why: 'full' }; return; }    // места не осталось вовсе
    Object.assign(s, { body: p.body, dir: p.dir, queue: [], alive: true, ghostMs: 0, prevHead: -1, tailGone: -1, cause: null });
    G.slowMs = 0; G.combo = 1; G.acc = 0; G.crash = false;
    G.timeLeft = Math.max(0, G.timeLeft - TIMED_PENALTY);
    if (G.timeLeft <= 0) G.over = { r: 'time', why: 'time' };
  }

  /* ═══ ИИ соперника ═══
   * Поиск в ширину «по времени»: клетка тела освободится через (длина − номер сегмента) ходов,
   * поэтому путь может пройти там, где сейчас хвост. Перед тем как идти к еде, ИИ проверяет,
   * что после неё сможет добраться до своего хвоста (не загонит себя в тупик); иначе — режим
   * выживания: ход с наибольшим свободным пространством, где хвост достижим. */
  function freeMap(G, skip) {
    const fa = new Int32Array(G.N);
    for (let i = 0; i < G.N; i++) if (G.walls[i]) fa[i] = BIG;
    for (const s of G.snakes) if (s.alive && s !== skip) {
      const L = s.body.length;
      for (let k = 0; k < L; k++) { const c = s.body[k], t = L - k; if (fa[c] < t) fa[c] = t; }
    }
    return fa;
  }
  function bfsTime(G, from, fa, block) {
    const N = G.N, dist = new Int32Array(N).fill(-1), prev = new Int32Array(N).fill(-1), q = new Int32Array(N);
    let qh = 0, qt = 0; q[qt++] = from; dist[from] = 0;
    while (qh < qt) {
      const c = q[qh++], d = dist[c];
      for (let k = 0; k < 4; k++) {
        const n = G.nb[c * 4 + k];
        if (dist[n] >= 0 || fa[n] > d + 1) continue;
        if (block && d === 0 && block[n]) continue;
        dist[n] = d + 1; prev[n] = c; q[qt++] = n;
      }
    }
    return { dist, prev, count: qt };
  }
  // карта препятствий для «виртуального» тела (после k шагов других змей)
  function virtFa(G, body, me, k) {
    const fa = new Int32Array(G.N);
    for (let i = 0; i < G.N; i++) if (G.walls[i]) fa[i] = BIG;
    for (const s of G.snakes) if (s.alive && s !== me) {
      const L = s.body.length;
      for (let j = 0; j < L; j++) { const c = s.body[j], t = L - j - k; if (t > 0 && fa[c] < t) fa[c] = t; }
    }
    const L = body.length;
    for (let j = 0; j < L; j++) { const c = body[j], t = L - j; if (fa[c] < t) fa[c] = t; }
    return fa;
  }
  // безопасно ли тело: из головы достижим хвост или много места
  function roomy(G, body, me, k) {
    const fa = virtFa(G, body, me, k), tail = body[body.length - 1];
    fa[body[0]] = BIG;
    const r = bfsTime(G, body[0], fa);
    return { tail: r.dist[tail] >= 0, area: r.count, safe: r.dist[tail] >= 0 || r.count >= body.length * 2 + 4 };
  }
  function aiChoose(G, s) {
    const cfg = AI[s.ai] || AI.normal, R = G.rng, head = s.body[0], L = s.body.length;
    const others = G.snakes.filter(t => t !== s && t.alive);
    const fa = freeMap(G);
    // чужой хвост может не уйти, если соперник сейчас съест еду рядом с головой
    for (const t of others) {
      const th = t.body[0];
      for (let k = 0; k < 4; k++) if (G.foods.some(f => f.c === G.nb[th * 4 + k])) { fa[t.body[t.body.length - 1]] = Math.max(fa[t.body[t.body.length - 1]], 2); break; }
    }
    const risky = new Uint8Array(G.N);        // куда соперник может шагнуть — лобовое столкновение
    for (const t of others) for (let k = 0; k < 4; k++) risky[G.nb[t.body[0] * 4 + k]] = 1;
    const moves = [];
    for (let d = 0; d < 4; d++) {
      if (d === OPP(s.dir)) continue;
      const n = G.nb[head * 4 + d];
      const food = G.foods.some(f => f.c === n);
      let deadly = fa[n] > 1;
      if (!deadly && fa[n] === 1 && n === s.body[L - 1] && food) deadly = true;   // свой хвост не уйдёт, если растём
      moves.push({ d, n, deadly, risky: !!risky[n], food });
    }
    let ok = moves.filter(m => !m.deadly);
    if (!ok.length) return s.dir;                                        // выхода нет
    if (cfg.avoid && ok.some(m => !m.risky)) ok = ok.filter(m => !m.risky);
    const step1 = m => {                                                 // тело после одного хода
      const b = [m.n].concat(s.body);
      if (!m.food) b.pop();
      return roomy(G, b, s, 1);
    };
    // «ошибка»: случайный ход (средний — только среди безопасных)
    if (cfg.rand && R() < cfg.rand) {
      const pool = cfg.safe ? ok.filter(m => step1(m).safe) : ok;
      if (pool.length) return pool[Math.floor(R() * pool.length)].d;
    }
    // путь к еде
    let block = null;
    if (cfg.avoid && others.length) { block = new Uint8Array(G.N); for (const m of moves) if (m.risky && ok.some(o => !o.risky)) block[m.n] = 1; }
    const me = bfsTime(G, head, fa, block);
    let foods = G.foods.filter(f => me.dist[f.c] > 0);
    if (cfg.smart && others.length && foods.length > 1) {
      const op = bfsTime(G, others[0].body[0], freeMap(G));
      const mine = foods.filter(f => op.dist[f.c] < 0 || me.dist[f.c] < op.dist[f.c]);
      if (mine.length) foods = mine;
    }
    const val = f => me.dist[f.c] - (f.type === 'gold' ? 4 : 0) + (f.type === 'shrink' && L < 12 ? 6 : 0);
    foods.sort((a, b) => val(a) - val(b));
    // средний ИИ держится выбранной еды, пока она есть (ближайшую соседнюю может «проморгать»)
    if (!cfg.smart && s.ai !== 'easy') {
      const keep = foods.find(f => f.c === s.tgt);
      if (keep) foods = [keep].concat(foods.filter(f => f !== keep));
      s.tgt = foods.length ? foods[0].c : -1;
    }
    for (const f of foods.slice(0, 2)) {
      const path = [];
      for (let c = f.c; c !== head && c >= 0; c = me.prev[c]) path.push(c);   // путь от еды к голове
      const first = path[path.length - 1], m = ok.find(x => x.n === first);
      if (!m) continue;
      if (!cfg.safe) return m.d;
      // тело после того, как дойдём до еды и съедим её
      const body = path.concat(s.body).slice(0, L + 1);
      if (roomy(G, body, s, path.length).safe) return m.d;
    }
    // выживание: ход, после которого хвост достижим и места больше всего
    let best = null, bs = -Infinity;
    for (const m of ok) {
      const r = step1(m);
      const sc = (r.tail ? 1e6 : 0) + r.area * 10 + (m.risky ? -5e5 : 0) + (m.d === s.dir ? 1 : 0);
      if (sc > bs) { bs = sc; best = m; }
    }
    return best.d;
  }

  return {
    rng, DX, DY, OPP, SIZES, FOOD, LEVELS, CLASSIC_MAZES, CLASSIC_SPEED, AI, VS_TARGETS, MAZES,
    SLOW_MS, GHOST_MS, TIMED_MS, TIMED_PENALTY, COMBO_MAX, BUG_EVERY, MAX_QUEUE,
    mk, buildMaze, transpose, neighbors, analyze, newGame, placeSnake, spawn, occupancy, turn, step, advance, respawn,
    interval, bugMult, bonusLife, bugLife, aiChoose, freeMap, bfsTime, roomy, wallDist,
    stars(G) { const r = G.stepN / Math.max(1, G.parSum); return r <= 1.35 ? 3 : r <= 2 ? 2 : 1; }
  };
})();
