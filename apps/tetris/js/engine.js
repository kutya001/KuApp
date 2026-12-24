'use strict';
/* ═══ движок: начало ═══ */
/* ==================== ДВИЖОК ТЕТРИСА (Tetris Guideline) ====================
 * Чистая логика без DOM, звука и хранилища — проверяется тестами в Node (tests/engine.test.js).
 * Поле: hidden строк буфера («зона исчезновения») над rows видимыми строками, x — вправо, y — вниз.
 * Строки по Guideline (снизу, с 1): видимые 1…20, фигуры появляются в 21–22 = индексы hidden-1 и hidden-2.
 * Интерфейс читает состояние (board, cur, queue, holdType, score…) и забирает события через drain().
 * ========================================================================== */
const TE = (function () {
  'use strict';
  const TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
  /* положение 0 (появление): все горизонтально, J/L/T плоской стороной вниз */
  const BASE = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
    O: [[1, 1], [1, 1]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]]
  };
  function rotCW(m) {
    const n = m.length, r = Array.from({ length: n }, () => Array(n).fill(0));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) r[x][n - 1 - y] = m[y][x];
    return r;
  }
  /* SHAPES[тип][ориентация 0..3] — поворот вокруг центра рамки 3×3 (у I — 4×4), как в SRS */
  const SHAPES = {}, BOTTOM = {};
  for (const t of TYPES) {
    const s = [BASE[t]];
    for (let i = 1; i < 4; i++) s.push(t === 'O' ? BASE.O : rotCW(s[i - 1]));
    SHAPES[t] = s;
    /* нижняя занятая строка рамки — «самая низкая строка», до которой опускалась фигура, считается по клеткам */
    BOTTOM[t] = s.map(m => { let b = 0; m.forEach((row, y) => { if (row.some(v => v)) b = y; }); return b; });
  }

  /* Таблицы сдвигов SRS (TetrisWiki): [dx, dy], y вверх — в коде y вниз, поэтому ny = y - dy.
     Ключ «из>в», ориентации 0, 1 (R), 2, 3 (L). */
  const KICKS = {
    '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],     '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],    '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],  '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]]
  };
  const KICKS_I = {
    '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],   '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],   '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],   '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],   '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]]
  };
  /* Поворот на 180° в Guideline нет — таблица SRS+ (как в TETR.IO), одна для всех фигур; включается в настройках */
  const KICKS_180 = {
    '0>2': [[0, 0], [0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0]],
    '2>0': [[0, 0], [0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0]],
    '1>3': [[0, 0], [1, 0], [1, 2], [1, 1], [0, 2], [0, 1]],
    '3>1': [[0, 0], [-1, 0], [-1, 2], [-1, 1], [0, 2], [0, 1]]
  };

  /* Очки Guideline (× уровень до очистки) */
  const LINE = [0, 100, 300, 500, 800];
  const TSPIN = [400, 800, 1200, 1600];
  const MINI = [100, 200, 400];
  const PC = [0, 800, 1200, 1800, 2000], PC_B2B_TETRIS = 3200;

  const LOCK_DELAY = 500;     // задержка фиксации, мс
  const MAX_RESETS = 15;      // сдвигов/поворотов на опоре, продлевающих фиксацию
  const CLEAR_MS = 350;       // анимация очистки линий
  const COUNTDOWN_MS = 2050;  // 3-2-1-GO
  const FRAME = 1000 / 60;
  const TICK = 1;             // внутренний шаг 1 мс: результат не зависит от частоты кадров (60/120/144 Гц)
  const EPS = 1e-6;

  /* Режимы. levelUp — уровень растёт каждые 10 линий; cap — потолок уровня; goal — линий до победы;
     time — лимит времени (мс); garbage — линий мусора на старте; zen — без проигрыша. */
  const MODES = {
    marathon: { levelUp: true, cap: 15, goal: 150, startLevel: true },
    classic:  { levelUp: true, cap: 0, goal: 0, startLevel: true },
    sprint:   { levelUp: false, goal: 40 },
    ultra:    { levelUp: true, cap: 0, time: 120000 },
    dig:      { levelUp: false, garbage: 10 },
    zen:      { levelUp: false, zen: true }
  };

  /* Кривая скорости Guideline (Tetris Worlds): (0,8 − (L−1)·0,007)^(L−1) с на строку.
     С 20-го уровня это уже «20G» — фигура падает на дно за кадр. */
  function gravityMs(level) {
    const L = Math.max(1, Math.min(20, Math.floor(level) || 1));
    return Math.pow(0.8 - (L - 1) * 0.007, L - 1) * 1000;
  }

  /* Генератор с зерном (mulberry32) — для воспроизводимых тестов */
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
  const num = (v, d) => { v = +v; return Number.isFinite(v) ? v : d; };
  const clampInt = (v, a, b, d) => Math.max(a, Math.min(b, Math.round(num(v, d))));

  function create(o) {
    o = o || {};
    const mode = MODES[o.mode] ? o.mode : 'classic';
    const M = MODES[mode];
    const g = {
      mode, M,
      cols: clampInt(o.cols, 4, 20, 10), rows: clampInt(o.rows, 8, 40, 20), hidden: clampInt(o.hidden, 4, 40, 20),
      startLevel: M.startLevel ? clampInt(o.startLevel, 1, 15, 1) : 1,
      rand: typeof o.rand === 'function' ? o.rand : Math.random,
      das: Math.max(0, num(o.das, 10 * FRAME)),   // задержка автоповтора
      arr: Math.max(0, num(o.arr, 2 * FRAME)),    // период автоповтора (0 — сразу к стенке)
      sdf: Math.max(0, num(o.sdf, 20)),           // мягкий сброс: во сколько раз быстрее гравитации (0 — мгновенно)
      allow180: !!o.allow180,
      ev: []
    };
    g.total = g.rows + g.hidden;
    if (o.garbage != null) g.garbageRows = clampInt(o.garbage, 0, g.rows - 2, 10);
    else g.garbageRows = M.garbage ? Math.min(M.garbage, g.rows - 6) : 0;

    function emit(t, d) { const e = d || {}; e.t = t; g.ev.push(e); }

    /* ---------- поле и фигуры ---------- */
    function collide(m, px, py) {
      for (let y = 0; y < m.length; y++) {
        const row = m[y];
        for (let x = 0; x < row.length; x++) {
          if (!row[x]) continue;
          const bx = px + x, by = py + y;
          if (bx < 0 || bx >= g.cols || by >= g.total) return true;
          if (by >= 0 && g.board[by][bx]) return true;   // выше буфера — свободно
        }
      }
      return false;
    }
    function grounded() { const c = g.cur; return !!c && collide(c.m, c.x, c.y + 1); }
    function ghostY() {
      const c = g.cur; if (!c) return 0;
      let y = c.y; while (!collide(c.m, c.x, y + 1)) y++;
      return y;
    }
    function refillBag() {   // мешок 7: все 7 фигур в случайном порядке (тасование Фишера — Йетса)
      const b = TYPES.slice();
      for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(g.rand() * (i + 1)); const t = b[i]; b[i] = b[j]; b[j] = t; }
      g.bag.push(...b);
    }
    function fillQueue() { while (g.queue.length < 6) { if (!g.bag.length) refillBag(); g.queue.push(g.bag.shift()); } }

    /* ---------- появление ---------- */
    function spawn(type) {
      let t = type;
      if (!t) { t = g.queue.shift(); fillQueue(); }
      const m = SHAPES[t][0];
      const c = { type: t, rot: 0, m, x: Math.floor((g.cols - m[0].length) / 2), y: g.hidden - 2,
                  last: 'spawn', kick: -1, lowY: 0, resets: 0, landed: false };
      if (collide(m, c.x, c.y)) {
        if (M.zen) zenRelief();
        if (collide(m, c.x, c.y)) { g.blocked = c; end('over', 'blockout'); return false; }   // block out
      }
      if (!collide(m, c.x, c.y + 1)) c.y++;   // сразу опускается на строку, если путь свободен
      c.lowY = bottom(c);
      g.cur = c; g.state = 'fall'; g.dropAcc = 0; g.lockT = 0;
      emit('spawn', { type: t });
      return true;
    }
    /* «Дзен»: вместо проигрыша убираем нижние ряды — верх стопки опускается до середины поля */
    function zenRelief() {
      let top = g.total;
      for (let y = 0; y < g.total; y++) if (g.board[y].some(v => v)) { top = y; break; }
      const n = Math.max(1, Math.min(g.total, (g.total - top) - Math.floor(g.rows / 2)));
      g.board.splice(g.total - n, n);
      for (let i = 0; i < n; i++) g.board.unshift(Array(g.cols).fill(0));
      g.zenSaves++;
      emit('zen', { rows: n });
    }

    /* ---------- задержка фиксации (Extended Placement) ----------
       Опора → 0,5 с до фиксации. Удачный сдвиг/поворот после касания продлевает время, но не больше 15 раз:
       после 15-го фигура на опоре фиксируется сразу. Опустилась ниже прежней нижней строки — счёт заново. */
    function bottom(c) { return c.y + BOTTOM[c.type][c.rot]; }   // нижняя клетка фигуры на поле
    function afterManip() {
      const c = g.cur;
      if (bottom(c) > c.lowY) { c.lowY = bottom(c); c.resets = 0; c.landed = false; g.lockT = 0; }
      else if (c.landed) { c.resets++; g.lockT = 0; }
      if (c.landed && c.resets >= MAX_RESETS && grounded()) lock();
    }
    function stepDown(soft) {
      const c = g.cur;
      if (!c || collide(c.m, c.x, c.y + 1)) return false;
      c.y++; c.last = soft ? 'soft' : 'fall';
      if (bottom(c) > c.lowY) { c.lowY = bottom(c); c.resets = 0; c.landed = false; }
      g.lockT = 0;
      if (soft) { g.score += 1; emit('soft'); }
      return true;
    }
    function shift(dx) {
      const c = g.cur;
      if (!c || g.state !== 'fall' || collide(c.m, c.x + dx, c.y)) return false;
      c.x += dx; c.last = 'move';
      emit('move', { dx });
      afterManip();
      return true;
    }
    function rotate(dir) {   // 1 — по часовой, -1 — против, 2 — на 180°
      const c = g.cur;
      if (!c || g.state !== 'fall') return false;
      if (dir === 2 && !g.allow180) return false;
      if (c.type === 'O') { emit('rotate', { o: true }); return false; }   // O в SRS не сдвигается
      const to = (c.rot + (dir === 2 ? 2 : dir) + 4) % 4;
      const tests = (dir === 2 ? KICKS_180 : c.type === 'I' ? KICKS_I : KICKS)[c.rot + '>' + to];
      const m = SHAPES[c.type][to];
      for (let i = 0; i < tests.length; i++) {
        const nx = c.x + tests[i][0], ny = c.y - tests[i][1];
        if (collide(m, nx, ny)) continue;
        c.x = nx; c.y = ny; c.rot = to; c.m = m; c.last = 'rotate'; c.kick = dir === 2 ? -1 : i;
        emit('rotate', { dir, kick: i });
        afterManip();
        return true;
      }
      return false;
    }
    function softStep() { return g.state === 'fall' && stepDown(true); }
    function hardDrop() {
      const c = g.cur;
      if (!c || g.state !== 'fall') return false;
      const y0 = c.y;
      while (!collide(c.m, c.x, c.y + 1)) c.y++;
      const d = c.y - y0;
      if (d > 0) { c.last = 'drop'; g.score += 2 * d; }   // сброс с высоты — уже не T-Spin
      emit('hard', { dist: d, type: c.type, x: c.x, y0, y1: c.y, m: c.m });
      lock();
      return true;
    }
    function hold() {
      if (!g.cur || g.state !== 'fall' || !g.canHold) return false;
      const t = g.cur.type, h = g.holdType;
      g.cur = null; g.holdType = t; g.canHold = false;
      emit('hold', { type: t });
      spawn(h || null);
      return true;
    }

    /* ---------- T-Spin: правило 3 углов, Mini — по углам «спереди» ---------- */
    function tspinKind(c) {
      if (c.type !== 'T' || c.last !== 'rotate') return null;
      const cx = c.x + 1, cy = c.y + 1;
      const occ = (x, y) => x < 0 || x >= g.cols || y >= g.total || (y >= 0 && !!g.board[y][x]);
      const cor = [occ(cx - 1, cy - 1), occ(cx + 1, cy - 1), occ(cx - 1, cy + 1), occ(cx + 1, cy + 1)];
      if (cor.filter(Boolean).length < 3) return null;
      const front = [[0, 1], [1, 3], [2, 3], [0, 2]][c.rot];   // углы со стороны выступа T
      return (cor[front[0]] && cor[front[1]]) || c.kick === 4 ? 'full' : 'mini';   // 5-я проверка (TST) — полный
    }

    /* ---------- фиксация ---------- */
    function lock() {
      const c = g.cur;
      if (!c) return;
      const tspin = tspinKind(c);   // до записи фигуры в поле
      const cells = [];
      let above = 0, n = 0;
      for (let y = 0; y < c.m.length; y++) for (let x = 0; x < c.m[y].length; x++) {
        if (!c.m[y][x]) continue;
        const by = c.y + y, bx = c.x + x;
        n++;
        if (by < g.hidden) above++;
        if (by >= 0) g.board[by][bx] = c.type;
        cells.push({ x: bx, y: by });
      }
      g.cur = null; g.pieces++; g.lockT = 0; g.dropAcc = 0;
      emit('lock', { cells, type: c.type });
      if (above === n) {   // lock out: фигура целиком выше видимого поля
        if (M.zen) zenRelief();
        else { end('over', 'lockout'); return; }
      }
      const full = [];
      for (let y = 0; y < g.total; y++) if (g.board[y].every(v => v)) full.push(y);
      let pc = full.length > 0;
      if (pc) for (let y = 0; y < g.total && pc; y++) if (full.indexOf(y) < 0 && g.board[y].some(v => v)) pc = false;
      scoreLock(full.length, tspin, pc, full);
      if (g.garbageRows) {
        let left = 0;
        for (let y = 0; y < g.total; y++) if (full.indexOf(y) < 0 && g.board[y].some(v => v === 'G')) left++;
        if (left !== g.garbageLeft) { g.garbageLeft = left; emit('garbage', { left }); }
        if (!left) finish('won', 'dig');
      }
      if (M.goal && g.lines >= M.goal) finish('won', 'goal');
      if (full.length) { g.state = 'clearing'; g.clearRows = full; g.clearT = 0; }
      else afterClear();
    }
    function scoreLock(n, tspin, pc, rows) {
      const L = g.level;
      if (tspin === 'mini' && n >= 3) tspin = 'full';
      if (!n && !tspin) { g.combo = -1; return; }
      let base, difficult;
      if (tspin === 'full') { base = TSPIN[n]; difficult = n > 0; }
      else if (tspin === 'mini') { base = MINI[n]; difficult = n > 0; }
      else { base = LINE[n]; difficult = n === 4; }
      let pts = base * L, b2b = false;
      if (n > 0) {
        if (difficult) {   // Back-to-Back: подряд «трудные» очистки (тетрис, T-Spin с линиями) — ×1,5
          if (g.b2b) { pts = Math.floor(pts * 1.5); b2b = true; g.b2bCount++; } else g.b2bCount = 1;
          g.b2b = true;
        } else { g.b2b = false; g.b2bCount = 0; }   // одиночная/двойная/тройная прерывают серию
        g.combo++;
      } else g.combo = -1;   // T-Spin без линий: серию B2B не прерывает, комбо — прерывает
      const comboPts = g.combo > 0 ? 50 * g.combo * L : 0;
      const pcPts = pc ? (n === 4 && b2b ? PC_B2B_TETRIS : PC[n]) * L : 0;
      const total = pts + comboPts + pcPts;
      g.score += total;
      if (n) { g.lines += n; if (n === 4) g.tetrises++; }
      if (tspin) g.tspins++;
      if (pc) g.pcs++;
      if (g.combo > g.maxCombo) g.maxCombo = g.combo;
      emit('clear', { n, tspin, pts, b2b, b2bCount: g.b2bCount, combo: g.combo, comboPts, pc, pcPts, total, rows, level: L });
      if (n && M.levelUp) {
        let nl = g.startLevel + Math.floor(g.lines / 10);
        if (M.cap) nl = Math.min(M.cap, nl);
        if (nl > g.level) { g.level = nl; emit('level', { level: nl }); }
      }
    }
    function afterClear() {
      if (g.clearRows.length) {
        for (const r of g.clearRows) { g.board.splice(r, 1); g.board.unshift(Array(g.cols).fill(0)); }   // сверху вниз
        g.clearRows = [];
      }
      if (g.finish) { g.state = g.finish.kind; g.cur = null; emit(g.finish.kind, { reason: g.finish.reason }); return; }
      g.canHold = true;
      spawn(null);
    }
    /* победа фиксируется в момент очистки (таймер останавливается), экран итогов — после анимации */
    function finish(kind, reason) { if (!g.finish) { g.finish = { kind, reason }; g.endTime = g.time; } }
    function end(kind, reason) {
      if (g.state === 'over' || g.state === 'won') return;
      g.finish = { kind, reason }; g.endTime = g.time;
      g.state = kind; g.cur = null;
      emit(kind, { reason });
    }

    /* ---------- автоповтор (DAS/ARR) ---------- */
    function curDir() {
      if (g.dir < 0 && g.keys.left) return -1;
      if (g.dir > 0 && g.keys.right) return 1;
      return g.keys.left ? -1 : g.keys.right ? 1 : 0;
    }
    function charge(dt) {   // пока нет фигуры (отсчёт, очистка) DAS копится, но не двигает
      if (curDir()) g.dasT = Math.min(g.das, g.dasT + dt); else { g.dasT = 0; g.arrT = 0; }
    }
    function repeatShift(d) {
      if (g.arr > 0) return shift(d);
      let k = 0;
      while (g.cur && g.state === 'fall' && shift(d)) k++;   // ARR 0 — сразу к стенке
      return k > 0;
    }
    function autoShift(dt) {
      const d = curDir();
      if (!d) { g.dasT = 0; g.arrT = 0; return; }
      if (g.dasT < g.das - EPS) {
        g.dasT += dt;
        if (g.dasT < g.das - EPS) return;
        g.arrT = Math.max(0, g.dasT - g.das); g.dasT = g.das;   // DAS «зарядился»: первый повтор сразу,
        if (!repeatShift(d)) { g.arrT = 0; return; }             // остаток шага — в счёт ARR
        if (g.arr <= 0) return;
      } else {
        if (g.arr <= 0) { repeatShift(d); return; }
        g.arrT += dt;
      }
      while (g.arrT >= g.arr - EPS && g.cur && g.state === 'fall') {
        g.arrT -= g.arr;
        if (!shift(d)) { g.arrT = 0; break; }
      }
    }
    function press(k) {
      if (k === 'left' || k === 'right') {
        if (g.keys[k]) return;
        g.keys[k] = true; g.dir = k === 'left' ? -1 : 1; g.dasT = 0; g.arrT = 0;   // последнее нажатие главнее
        if (g.state === 'fall') shift(g.dir);
      } else if (k === 'soft') {
        if (g.keys.soft) return;
        g.keys.soft = true; g.dropAcc = 0;
        if (g.state === 'fall') stepDown(true);
      }
    }
    function release(k) {
      if (!g.keys[k]) return;
      g.keys[k] = false;
      if (k === 'soft') { g.dropAcc = 0; return; }
      const other = k === 'left' ? 'right' : 'left';
      g.dir = g.keys[other] ? (other === 'left' ? -1 : 1) : 0;
      g.dasT = 0; g.arrT = 0;
    }
    function releaseAll() { g.keys.left = g.keys.right = g.keys.soft = false; g.dir = 0; g.dasT = 0; g.arrT = 0; }

    /* ---------- такт ----------
       Время кадра копится и расходуется шагами по 1 мс: гравитация, DAS/ARR, задержка фиксации и таймеры
       режимов считаются одинаково при любой частоте кадров. */
    function update(dt) {
      if (!(dt > 0)) return;
      g.acc += Math.min(dt, 1000);
      while (g.acc >= TICK - EPS) {
        g.acc -= TICK;
        if (g.state === 'over' || g.state === 'won') { g.acc = 0; return; }
        tick(TICK);
      }
    }
    function tick(dt) {
      if (g.state === 'countdown') {
        g.countT += dt; charge(dt);
        if (g.countT >= COUNTDOWN_MS - EPS) spawn(null);
        return;
      }
      if (!g.finish) {
        g.time += dt;
        if (M.time) {
          g.timeLeft = Math.max(0, M.time - g.time);
          if (g.timeLeft <= EPS) { g.timeLeft = 0; end('over', 'time'); return; }
        }
      }
      if (g.state === 'clearing') {
        charge(dt);
        g.clearT += dt;
        if (g.clearT >= CLEAR_MS - EPS) afterClear();
        return;
      }
      if (g.state !== 'fall' || !g.cur) return;
      autoShift(dt);
      if (g.state !== 'fall' || !g.cur) return;
      const grav = gravityMs(g.level);
      const soft = g.keys.soft;
      const iv = soft ? (g.sdf > 0 ? grav / g.sdf : 0) : grav;
      if (iv <= 0) { while (stepDown(true)); g.dropAcc = 0; }
      else {
        g.dropAcc += dt;
        while (g.dropAcc >= iv - EPS) { g.dropAcc -= iv; if (!stepDown(soft)) { g.dropAcc = 0; break; } }
      }
      if (grounded()) {
        g.cur.landed = true;
        if (g.cur.resets >= MAX_RESETS) { lock(); return; }
        g.lockT += dt;
        if (g.lockT >= LOCK_DELAY - EPS) lock();
      } else g.lockT = 0;
    }
    function begin() { if (g.state === 'countdown') { g.countT = COUNTDOWN_MS; spawn(null); } }
    function drain() { const e = g.ev; g.ev = []; return e; }

    function makeGarbage(n) {   // «Копатель»: n линий с одной дыркой, дырка не над дыркой ниже
      let prev = -1;
      for (let i = 0; i < n; i++) {
        let hole = Math.floor(g.rand() * g.cols);
        if (hole === prev && g.cols > 1) hole = (hole + 1 + Math.floor(g.rand() * (g.cols - 1))) % g.cols;
        prev = hole;
        const row = g.board[g.total - 1 - i];
        for (let x = 0; x < g.cols; x++) row[x] = x === hole ? 0 : 'G';
      }
      g.garbageLeft = n;
    }

    Object.assign(g, {
      board: Array.from({ length: g.total }, () => Array(g.cols).fill(0)),
      cur: null, holdType: null, canHold: true, queue: [], bag: [], blocked: null,
      score: 0, lines: 0, level: g.startLevel, combo: -1, b2b: false, b2bCount: 0,
      pieces: 0, tetrises: 0, tspins: 0, pcs: 0, maxCombo: 0, zenSaves: 0,
      state: 'countdown', countT: 0, clearT: 0, clearRows: [], finish: null,
      time: 0, timeLeft: M.time || 0, endTime: 0, dropAcc: 0, lockT: 0, acc: 0,
      keys: { left: false, right: false, soft: false }, dir: 0, dasT: 0, arrT: 0, garbageLeft: 0,
      collide, grounded, ghostY, update, begin, drain, press, release, releaseAll,
      shift, rotate, softStep, hardDrop, hold
    });
    if (g.garbageRows) makeGarbage(g.garbageRows);
    fillQueue();
    return g;
  }

  return { TYPES, SHAPES, BOTTOM, KICKS, KICKS_I, KICKS_180, LINE, TSPIN, MINI, PC, PC_B2B_TETRIS,
           LOCK_DELAY, MAX_RESETS, CLEAR_MS, COUNTDOWN_MS, FRAME, TICK, MODES, gravityMs, rng, create };
})();
/* ═══ движок: конец ═══ */
