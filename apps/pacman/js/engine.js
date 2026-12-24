'use strict';
/* ═══ Pac-Man — движок по правилам аркады Namco (1980), без DOM ═══
 * Координаты — в клетках лабиринта 28×31: центр клетки (c, r) — точка (c + 0.5, r + 0.5).
 * Время — тики логики по 1/60 с (фиксированный шаг: одинаково на 60, 120 и 144 Гц).
 * Таблицы скоростей, испуга, «Круиза Элроя», разбега/охоты и выхода из домика — по
 * «The Pac-Man Dossier» (J. Pittman). Pac-Man «срезает» углы, привидения — нет.
 */
const PM = (() => {
  const FPS = 60;
  const COLS = 28, ROWS = 31;
  // 100 % скорости аркады — 75,75757625 пикселя в секунду при клетке 8 пикселей
  const SPEED_100 = 75.75757625 / 8 / FPS;            // ≈ 0,158 клетки за тик
  const EYES_SPEED = 2 * SPEED_100;                   // глаза летят домой быстро
  const LEAVE_SPEED = 0.5 * SPEED_100;                // выход из домика
  const BOB_SPEED = 0.4 * SPEED_100, BOB_AMP = 0.4;   // покачивание в домике
  const EPS = 1e-7;

  // Длительности фаз (в тиках)
  const READY_LEVEL = 150, READY_LIFE = 120, INTRO_HIDE = 50;   // «ГОТОВЬСЯ!» (в начале уровня 50 тиков без героев)
  const EAT_FREEZE = 60;                                         // пауза после съеденного привидения
  const DIE_FREEZE = 50, DIE_ANIM = 100, DIE_TOTAL = 180;        // гибель: замирание → анимация → пусто
  const CLEAR_FREEZE = 60, CLEAR_FLASH = 12, CLEAR_TOTAL = 60 + 8 * 12;  // уровень пройден: стены мигают 4 раза
  const FLASH_TICKS = 14;                                        // одно мигание испуганного привидения (7 белых + 7 синих)
  const EXTRA_LIFE_AT = 10000;

  // ── Направления. Порядок DIRS — приоритет при равных расстояниях: вверх, влево, вниз, вправо (как в аркаде) ──
  const UP = { x: 0, y: -1, k: 'up' }, LEFT = { x: -1, y: 0, k: 'left' },
        DOWN = { x: 0, y: 1, k: 'down' }, RIGHT = { x: 1, y: 0, k: 'right' };
  UP.rev = DOWN; DOWN.rev = UP; LEFT.rev = RIGHT; RIGHT.rev = LEFT;
  const DIRS = [UP, LEFT, DOWN, RIGHT];
  const DIR = { up: UP, left: LEFT, down: DOWN, right: RIGHT };

  // ── Типы клеток ──
  const T_EMPTY = 0, T_WALL = 1, T_VOID = 2, T_DOOR = 3, T_HOUSE = 4, T_TUNNEL = 5;

  // ── Общие точки всех лабиринтов (домик в центре, как в аркаде) ──
  const POS = {
    pac: { x: 14, y: 23.5 },
    door: { x: 14, y: 11.5 },          // над дверью: отсюда выходят привидения и сюда прилетают глаза
    house: { x: 14, y: 14.5 },         // центр домика
    home: [{ x: 14, y: 11.5 }, { x: 14, y: 14.5 }, { x: 12, y: 14.5 }, { x: 16, y: 14.5 }],  // Блинки, Пинки, Инки, Клайд
    fruit: { x: 14, y: 17.5 }
  };
  const EYES_TARGET = { c: 13, r: 11 };  // глаза целятся в клетку над левой половиной двери
  // Цели разбега — за пределами лабиринта: каждое привидение кружит у «своего» угла
  const SCATTER = [{ c: 25, r: -3 }, { c: 2, r: -3 }, { c: 27, r: 32 }, { c: 0, r: 32 }];
  const GHOST_IDS = ['blinky', 'pinky', 'inky', 'clyde'];

  /* ── Лабиринты ──
   * '#' стена, '.' точка, 'o' энерджайзер, ' ' пусто, 'T' туннель (привидения медленнее),
   * '-' дверь домика, 'h' домик, 'x' пустота за стенами (не рисуется, не проходима). */
  const MAZE_DEFS = [
    {
      id: 'classic', name: 'Классика', wall: '#5b8cff', glow: '#00e5ff',
      // «красные зоны» аркады: в этих 4 клетках привидения в разбеге и охоте не поворачивают вверх
      noUp: [[12, 11], [15, 11], [12, 23], [15, 23]],
      rows: [
        '############################',
        '#............##............#',
        '#.####.#####.##.#####.####.#',
        '#o####.#####.##.#####.####o#',
        '#.####.#####.##.#####.####.#',
        '#..........................#',
        '#.####.##.########.##.####.#',
        '#.####.##.########.##.####.#',
        '#......##....##....##......#',
        '######.##### ## #####.######',
        'xxxxx#.##### ## #####.#xxxxx',
        'xxxxx#.##          ##.#xxxxx',
        'xxxxx#.## ###--### ##.#xxxxx',
        '######.## #hhhhhh# ##.######',
        'TTTTTT.   #hhhhhh#   .TTTTTT',
        '######.## #hhhhhh# ##.######',
        'xxxxx#.## ######## ##.#xxxxx',
        'xxxxx#.##          ##.#xxxxx',
        'xxxxx#.## ######## ##.#xxxxx',
        '######.## ######## ##.######',
        '#............##............#',
        '#.####.#####.##.#####.####.#',
        '#.####.#####.##.#####.####.#',
        '#o..##.......  .......##..o#',
        '###.##.##.########.##.##.###',
        '###.##.##.########.##.##.###',
        '#......##....##....##......#',
        '#.##########.##.##########.#',
        '#.##########.##.##########.#',
        '#..........................#',
        '############################'
      ]
    }
  ];

  function parseMaze(def) {
    if (!def.rows || def.rows.length !== ROWS) throw new Error('maze ' + def.id + ': rows');
    const grid = [], dots = [];
    let dotCount = 0, energizers = 0;
    for (let r = 0; r < ROWS; r++) {
      const s = def.rows[r];
      if (s.length !== COLS) throw new Error('maze ' + def.id + ': row ' + r + ' length ' + s.length);
      const g = [], d = [];
      for (let c = 0; c < COLS; c++) {
        const ch = s[c];
        let t = T_EMPTY, dot = 0;
        if (ch === '#') t = T_WALL;
        else if (ch === 'x') t = T_VOID;
        else if (ch === '-') t = T_DOOR;
        else if (ch === 'h') t = T_HOUSE;
        else if (ch === 'T') t = T_TUNNEL;
        else if (ch === '.') dot = 1;
        else if (ch === 'o') { dot = 2; energizers++; }
        else if (ch !== ' ') throw new Error('maze ' + def.id + ': char ' + ch);
        g.push(t); d.push(dot);
        if (dot) dotCount++;
      }
      grid.push(g); dots.push(d);
    }
    const noUp = new Set((def.noUp || []).map(([c, r]) => r * COLS + c));
    return Object.assign({}, def, { grid, dots, dotCount, energizers, noUpSet: noUp });
  }
  const MAZES = {};
  const MAZE_LIST = [];
  function addMaze(def) { const m = parseMaze(def); MAZES[m.id] = m; MAZE_LIST.push(m); return m; }
  MAZE_DEFS.forEach(addMaze);
  // режим «Лабиринты»: свои лабиринты по очереди, каждый — на 2 уровня
  const ALT_ORDER = [];
  function mazeFor(mode, level) {
    if (mode === 'mazes' && ALT_ORDER.length) return MAZES[ALT_ORDER[Math.floor((level - 1) / 2) % ALT_ORDER.length]];
    return MAZES.classic;
  }

  /* ── Таблица уровней (Pac-Man Dossier, табл. A.1), скорости в % от 100 % ──
   *  PM, PM в испуге, привидение, в туннеле, испуганное, Элрой-1 (точек осталось, %), Элрой-2 (точек, %),
   *  испуг (с), миганий. На 17 и 19+ уровнях привидения не синеют — только разворачиваются. */
  const LEVEL_TABLE = [
    [80, 90, 75, 40, 50, 20, 80, 10, 85, 6, 5],        // 1
    [90, 95, 85, 45, 55, 30, 90, 15, 95, 5, 5],        // 2
    [90, 95, 85, 45, 55, 40, 90, 20, 95, 4, 5],        // 3
    [90, 95, 85, 45, 55, 40, 90, 20, 95, 3, 5],        // 4
    [100, 100, 95, 50, 60, 40, 100, 20, 105, 2, 5],    // 5
    [100, 100, 95, 50, 60, 50, 100, 25, 105, 5, 5],    // 6
    [100, 100, 95, 50, 60, 50, 100, 25, 105, 2, 5],    // 7
    [100, 100, 95, 50, 60, 50, 100, 25, 105, 2, 5],    // 8
    [100, 100, 95, 50, 60, 60, 100, 30, 105, 1, 3],    // 9
    [100, 100, 95, 50, 60, 60, 100, 30, 105, 5, 5],    // 10
    [100, 100, 95, 50, 60, 60, 100, 30, 105, 2, 5],    // 11
    [100, 100, 95, 50, 60, 80, 100, 40, 105, 1, 3],    // 12
    [100, 100, 95, 50, 60, 80, 100, 40, 105, 1, 3],    // 13
    [100, 100, 95, 50, 60, 80, 100, 40, 105, 3, 5],    // 14
    [100, 100, 95, 50, 60, 100, 100, 50, 105, 1, 3],   // 15
    [100, 100, 95, 50, 60, 100, 100, 50, 105, 1, 3],   // 16
    [100, 100, 95, 50, 60, 100, 100, 50, 105, 0, 0],   // 17
    [100, 100, 95, 50, 60, 100, 100, 50, 105, 1, 3],   // 18
    [100, 100, 95, 50, 60, 120, 100, 60, 105, 0, 0],   // 19
    [100, 100, 95, 50, 60, 120, 100, 60, 105, 0, 0],   // 20
    [90, 90, 95, 50, 60, 120, 100, 60, 105, 0, 0]      // 21+
  ];
  function levelParams(level) {
    const t = LEVEL_TABLE[Math.min(Math.max(level, 1), 21) - 1];
    const sp = v => v / 100 * SPEED_100;
    return {
      pm: sp(t[0]), pmFright: sp(t[1]), ghost: sp(t[2]), tunnel: sp(t[3]), ghostFright: sp(t[4]),
      elroy1Dots: t[5], elroy1: sp(t[6]), elroy2Dots: t[7], elroy2: sp(t[8]),
      frightTicks: t[9] * FPS, flashes: t[10], pct: t
    };
  }

  // Разбег / охота (с): 1 уровень, 2–4, 5+. Последняя охота — бесконечная. 1/60 с — один тик разбега.
  function modeTimes(level) {
    const s = level === 1 ? [7, 20, 7, 20, 5, 20, 5]
      : level <= 4 ? [7, 20, 7, 20, 5, 1033, 1 / 60]
      : [5, 20, 5, 20, 5, 1037, 1 / 60];
    return s.map(v => Math.round(v * FPS)).concat([Infinity]);
  }

  // Выход из домика: личные лимиты точек [Пинки, Инки, Клайд], общий счётчик после гибели, таймер «без точек»
  const dotLimits = level => level === 1 ? [0, 30, 60] : level === 2 ? [0, 0, 50] : [0, 0, 0];
  const GLOBAL_PINKY = 7, GLOBAL_INKY = 17, GLOBAL_CLYDE = 32;
  const dotTimerLimit = level => (level < 5 ? 4 : 3) * FPS;

  // ── Бонусные фрукты ──
  const FRUITS = [
    { id: 'cherry', name: 'Вишня', pts: 100 },
    { id: 'strawberry', name: 'Клубника', pts: 300 },
    { id: 'orange', name: 'Апельсин', pts: 500 },
    { id: 'apple', name: 'Яблоко', pts: 700 },
    { id: 'melon', name: 'Дыня', pts: 1000 },
    { id: 'galaxian', name: 'Галаксиан', pts: 2000 },
    { id: 'bell', name: 'Колокол', pts: 3000 },
    { id: 'key', name: 'Ключ', pts: 5000 }
  ];
  // 1 вишня, 2 клубника, 3–4 апельсин, 5–6 яблоко, 7–8 дыня, 9–10 галаксиан, 11–12 колокол, 13+ ключ
  const fruitOf = level => level <= 1 ? 0 : level === 2 ? 1 : level <= 12 ? 1 + Math.ceil((level - 2) / 2) : 7;
  const FRUIT_DOTS = [70, 170];

  // ── Вспомогательное ──
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const wrapC = c => ((c % COLS) + COLS) % COLS;
  const wrapX = x => (x < 0 ? x + COLS : x >= COLS ? x - COLS : x);
  function tileAt(m, c, r) { return r < 0 || r >= ROWS ? T_WALL : m.grid[r][wrapC(c)]; }
  // проходимо для Pac-Man и для привидений вне домика
  function passable(m, c, r) { const t = tileAt(m, c, r); return t === T_EMPTY || t === T_TUNNEL; }
  const tc = a => wrapC(Math.floor(a.x));
  const tr = a => Math.floor(a.y);
  const approach = (v, t, s) => (v < t ? Math.min(t, v + s) : Math.max(t, v - s));
  function ev(g, type, data) { g.events.push(Object.assign({ type }, data)); }

  /* ════════════ Партия ════════════ */
  function newGame(opt) {
    opt = opt || {};
    const seed = opt.seed != null ? opt.seed >>> 0 : ((Date.now() ^ 0x5bd1e995) >>> 0);
    const g = {
      mode: opt.mode === 'mazes' ? 'mazes' : 'classic',
      seed, rng: mulberry32(seed),
      level: Math.max(1, (opt.level | 0) || 1), startLevel: Math.max(1, (opt.level | 0) || 1),
      score: 0, lives: opt.lives > 0 ? opt.lives | 0 : 3, extraGiven: false,
      events: [], tick: 0,
      stats: { dots: 0, energizers: 0, ghosts: 0, fruits: 0, fruitPts: 0, ghostPts: 0, combo4: 0, deaths: 0,
               levelsCleared: 0, fruitKinds: [0, 0, 0, 0, 0, 0, 0, 0], playTicks: 0 },
      want: null
    };
    startLevel(g, true);
    return g;
  }

  function startLevel(g, first) {
    const m = mazeFor(g.mode, g.level);
    g.maze = m;
    g.dots = m.dots.map(row => row.slice());
    g.dotsLeft = m.dotCount; g.dotsEaten = 0;
    g.L = levelParams(g.level);
    g.sched = modeTimes(g.level);
    g.limits = dotLimits(g.level);
    g.counters = [0, 0, 0];                 // личные счётчики точек Пинки, Инки, Клайда
    g.globalOn = false; g.globalCount = 0;  // общий счётчик — только после потери жизни
    g.elroyOff = false;
    g.fruit = null; g.fruitPts = null; g.fruitShown = 0;
    g.lvl = { ghosts: 0, deaths: 0, ticks: 0, energizers: 0, fruits: 0 };
    resetActors(g);
    g.phase = 'ready'; g.phaseT = 0; g.readyTicks = READY_LEVEL; g.intro = true;
    ev(g, 'level', { level: g.level, first: !!first, maze: m.id });
  }

  function makeGhost(i, state, dir) {
    const h = POS.home[i];
    return { id: GHOST_IDS[i], idx: i, x: h.x, y: h.y, dir, state, fright: false, revPending: false, target: null, decided: -1 };
  }

  function resetActors(g) {
    g.pac = { x: POS.pac.x, y: POS.pac.y, dir: LEFT, stall: 0, moving: false, anim: 0 };
    g.want = null;
    g.ghosts = [makeGhost(0, 'out', LEFT), makeGhost(1, 'house', DOWN), makeGhost(2, 'house', UP), makeGhost(3, 'house', UP)];
    g.doorQueue = [];                 // привидения выходят из домика по одному
    g.modeIdx = 0; g.modeT = 0;       // фаза разбег/охота и тики в ней
    g.frightT = 0; g.combo = 0;       // испуг: осталось тиков; сколько привидений съедено за энерджайзер
    g.dotTimer = 0;                   // тиков без съеденных точек
    g.freezeT = 0; g.eaten = null; g.eatenPts = 0;
  }

  const isScatter = g => g.modeIdx % 2 === 0;
  function elroy(g) {
    if (g.elroyOff) return 0;          // после гибели — пока Клайд не начнёт выходить из домика
    if (g.dotsLeft <= g.L.elroy2Dots) return 2;
    if (g.dotsLeft <= g.L.elroy1Dots) return 1;
    return 0;
  }

  /* ════════════ Тик ════════════ */
  function step(g) {
    g.tick++;
    if (g.phase !== 'over') g.stats.playTicks++;
    if (g.fruitPts && --g.fruitPts.t <= 0) g.fruitPts = null;
    switch (g.phase) {
      case 'ready':
        g.phaseT++;
        if (g.phaseT === INTRO_HIDE) g.intro = false;
        if (g.phaseT >= g.readyTicks) { g.phase = 'play'; g.phaseT = 0; g.intro = false; ev(g, 'go'); }
        break;
      case 'play':
        play(g);
        break;
      case 'freeze':
        // все стоят, кроме уже летящих домой глаз
        for (const gh of g.ghosts) if (gh !== g.eaten && (gh.state === 'eyes' || gh.state === 'enter')) moveGhost(g, gh);
        if (--g.freezeT <= 0) { g.phase = 'play'; g.eaten = null; }
        break;
      case 'dying':
        g.phaseT++;
        if (g.phaseT === DIE_FREEZE) ev(g, 'dieAnim');
        if (g.phaseT >= DIE_TOTAL) afterDeath(g);
        break;
      case 'clear':
        if (++g.phaseT >= CLEAR_TOTAL) { g.level++; startLevel(g, false); }
        break;
      case 'over':
        g.phaseT++;
        break;
    }
  }

  function play(g) {
    g.lvl.ticks++;
    // испуг (таймер разбег/охота в это время стоит)
    if (g.frightT > 0) {
      if (--g.frightT === 0) endFright(g);
    } else if (++g.modeT >= g.sched[g.modeIdx]) {
      g.modeIdx++; g.modeT = 0;
      reverseGhosts(g);
      ev(g, 'mode', { scatter: isScatter(g), idx: g.modeIdx, dirs: g.ghosts.map(gh => gh.dir.k) });
    }
    houseLogic(g);
    if (g.fruit && --g.fruit.t <= 0) { g.fruit = null; ev(g, 'fruitGone'); }

    movePac(g);
    eatDot(g);
    if (g.phase !== 'play') return;          // съедена последняя точка
    eatFruit(g);
    if (collide(g)) return;                  // проверка и после хода Pac-Man, и после хода привидений —
    for (const gh of g.ghosts) moveGhost(g, gh);   // так они не «проходят сквозь» друг друга
    collide(g);
  }

  /* ── Pac-Man ── */
  function movePac(g) {
    const p = g.pac;
    if (p.stall > 0) { p.stall--; return; }   // после точки стоит 1 тик, после энерджайзера — 3
    const m = g.maze, c = tc(p), r = tr(p);
    const w = g.want;
    // Поворот «заранее»: желаемое направление ждёт, пока в него можно свернуть.
    // Разворот — сразу; поворот — в любой точке клетки, если туда открыт проход («срезание угла»).
    if (w && w !== p.dir && (w === p.dir.rev || passable(m, c + w.x, r + w.y))) p.dir = w;
    const d = p.dir, s = g.frightT > 0 ? g.L.pmFright : g.L.pm;
    const before = d.x ? p.x : p.y;
    if (d.x) {
      const cx = c + 0.5;
      let nx = p.x + d.x * s;
      if (!passable(m, c + d.x, r) && (nx - cx) * d.x > 0) nx = cx;   // впереди стена — до центра клетки
      p.x = nx;
      p.y = approach(p.y, r + 0.5, s);          // после срезанного угла выравниваемся на полосу
    } else {
      const cy = r + 0.5;
      let ny = p.y + d.y * s;
      if (!passable(m, c, r + d.y) && (ny - cy) * d.y > 0) ny = cy;
      p.y = ny;
      p.x = approach(p.x, c + 0.5, s);
    }
    p.moving = (d.x ? p.x : p.y) !== before;
    p.x = wrapX(p.x);
    if (p.moving) p.anim++;
  }

  function eatDot(g) {
    const p = g.pac, c = tc(p), r = tr(p);
    const v = g.dots[r] ? g.dots[r][c] : 0;
    if (!v) return;
    g.dots[r][c] = 0;
    g.dotsLeft--; g.dotsEaten++;
    g.dotTimer = 0;
    // счётчик выхода из домика: общий (после гибели) или личный «предпочтительного» привидения
    if (g.globalOn) g.globalCount++;
    else { const pg = preferred(g); if (pg) g.counters[pg.idx - 1]++; }
    if (v === 1) {
      g.stats.dots++; p.stall = 1; addScore(g, 10); ev(g, 'dot', { c, r });
    } else {
      g.stats.energizers++; g.lvl.energizers++; p.stall = 3; addScore(g, 50); ev(g, 'energizer', { c, r });
      energize(g);
    }
    if (FRUIT_DOTS.includes(g.dotsEaten)) spawnFruit(g);
    if (g.dotsLeft === 0) {
      g.phase = 'clear'; g.phaseT = 0; g.fruit = null; g.frightT = 0;
      for (const gh of g.ghosts) gh.fright = false;
      g.stats.levelsCleared++;
      ev(g, 'clear', { level: g.level, deaths: g.lvl.deaths, ticks: g.lvl.ticks, ghosts: g.lvl.ghosts, fruits: g.lvl.fruits, maze: g.maze.id });
    }
  }

  function addScore(g, n) {
    const before = g.score;
    g.score += n;
    if (!g.extraGiven && before < EXTRA_LIFE_AT && g.score >= EXTRA_LIFE_AT) {
      g.extraGiven = true; g.lives++;
      ev(g, 'extraLife', { lives: g.lives });
    }
  }

  function spawnFruit(g) {
    const k = fruitOf(g.level);
    g.fruit = { k, t: Math.round((9 + g.rng()) * FPS) };   // висит 9–10 с
    g.fruitShown++;
    ev(g, 'fruitShow', { k });
  }

  function eatFruit(g) {
    const f = g.fruit;
    if (!f) return false;
    const p = g.pac;
    if (Math.abs(p.y - POS.fruit.y) >= 0.5 || Math.abs(p.x - POS.fruit.x) >= 0.65) return false;
    const pts = FRUITS[f.k].pts;
    g.fruit = null;
    g.fruitPts = { pts, k: f.k, t: 2 * FPS };
    g.stats.fruits++; g.stats.fruitPts += pts; g.stats.fruitKinds[f.k]++; g.lvl.fruits++;
    addScore(g, pts);
    ev(g, 'fruit', { k: f.k, pts, both: g.lvl.fruits >= 2 });
    return true;
  }

  /* ── Испуг ── */
  function energize(g) {
    g.combo = 0;
    reverseGhosts(g);                         // разворот — всегда, даже когда испуга уже нет (17, 19+ уровни)
    if (g.L.frightTicks > 0) {
      g.frightT = g.L.frightTicks;
      for (const gh of g.ghosts) if (gh.state !== 'eyes' && gh.state !== 'enter') gh.fright = true;
      ev(g, 'fright', { ticks: g.frightT });
    }
  }
  function endFright(g) {
    for (const gh of g.ghosts) gh.fright = false;   // выход из испуга — без разворота
    ev(g, 'frightEnd');
  }
  // мигание в конце испуга: true — белая фаза
  function flashWhite(g) {
    const n = g.L.flashes * FLASH_TICKS;
    return g.frightT > 0 && g.frightT <= n && Math.floor((n - g.frightT) / (FLASH_TICKS / 2)) % 2 === 0;
  }

  function reverseGhosts(g) {
    for (const gh of g.ghosts) {
      if (gh.state === 'out') gh.dir = gh.dir.rev;
      else if (gh.state === 'house' || gh.state === 'leave') gh.revPending = true;   // выйдет вправо, а не влево
    }
  }

  /* ── Домик ── */
  function preferred(g) {
    for (let i = 1; i <= 3; i++) if (g.ghosts[i].state === 'house') return g.ghosts[i];
    return null;
  }
  function release(g, gh) {
    gh.state = 'leave';
    if (!g.doorQueue.includes(gh)) g.doorQueue.push(gh);
    if (gh.idx === 3) g.elroyOff = false;     // Клайд пошёл к двери — «Круиз Элрой» снова в силе
    ev(g, 'release', { id: gh.id });
  }
  function houseLogic(g) {
    const gs = g.ghosts;
    if (g.globalOn) {
      if (g.globalCount === GLOBAL_PINKY && gs[1].state === 'house') release(g, gs[1]);
      else if (g.globalCount === GLOBAL_INKY && gs[2].state === 'house') release(g, gs[2]);
      else if (g.globalCount === GLOBAL_CLYDE && gs[3].state === 'house') { g.globalOn = false; g.globalCount = 0; }
    }
    if (!g.globalOn) {
      const pg = preferred(g);
      if (pg && g.counters[pg.idx - 1] >= g.limits[pg.idx - 1]) release(g, pg);
    }
    // давно не ели точки — выпускаем «предпочтительное» привидение
    if (++g.dotTimer >= dotTimerLimit(g.level)) {
      g.dotTimer = 0;
      const pg = preferred(g);
      if (pg) release(g, pg);
    }
  }

  /* ── Привидения ── */
  function ghostSpeed(g, gh) {
    switch (gh.state) {
      case 'eyes': case 'enter': return EYES_SPEED;
      case 'house': return BOB_SPEED;
      case 'leave': return LEAVE_SPEED;
    }
    const L = g.L;
    if (tileAt(g.maze, tc(gh), tr(gh)) === T_TUNNEL) return L.tunnel;
    if (gh.fright) return L.ghostFright;
    if (gh.idx === 0) { const e = elroy(g); if (e === 2) return L.elroy2; if (e === 1) return L.elroy1; }
    return L.ghost;
  }

  // Целевая клетка привидения (характеры аркады, включая «ошибку переполнения» при взгляде Pac-Man вверх)
  function targetOf(g, gh) {
    if (gh.state === 'eyes') return EYES_TARGET;
    const p = g.pac, pc = tc(p), pr = tr(p), pd = p.dir;
    const up = pd === UP;
    const scatter = isScatter(g);
    switch (gh.idx) {
      case 0:   // Блинки — прямо на Pac-Man; «Круиз Элрой» охотится и в разбеге
        return scatter && !elroy(g) ? SCATTER[0] : { c: pc, r: pr };
      case 1:   // Пинки — 4 клетки перед Pac-Man (при взгляде вверх — ещё 4 влево)
        return scatter ? SCATTER[1] : { c: pc + pd.x * 4 - (up ? 4 : 0), r: pr + pd.y * 4 };
      case 2: { // Инки — точка в 2 клетках перед Pac-Man, отражённая от Блинки
        if (scatter) return SCATTER[2];
        const b = g.ghosts[0];
        const ax = pc + pd.x * 2 - (up ? 2 : 0), ay = pr + pd.y * 2;
        return { c: 2 * ax - tc(b), r: 2 * ay - tr(b) };
      }
      default: { // Клайд — к Pac-Man, если дальше 8 клеток; ближе — в свой угол
        if (scatter) return SCATTER[3];
        const dx = tc(gh) - pc, dy = tr(gh) - pr;
        return dx * dx + dy * dy >= 64 ? { c: pc, r: pr } : SCATTER[3];
      }
    }
  }

  // Решение в центре клетки: без разворота; испуганные — случайно, остальные — ближе к цели по прямой
  function decide(g, gh) {
    const m = g.maze, c = tc(gh), r = tr(gh);
    const opts = [];
    for (const d of DIRS) {
      if (d === gh.dir.rev) continue;
      if (!passable(m, c + d.x, r + d.y)) continue;
      if (d === UP && gh.state === 'out' && !gh.fright && m.noUpSet.has(r * COLS + c)) continue;  // «красная зона»
      opts.push(d);
    }
    if (!opts.length) { gh.dir = gh.dir.rev; return; }   // тупик (в лабиринтах игры их нет)
    if (gh.state === 'out' && gh.fright) {
      // аркада: случайное направление; если нельзя — следующее по кругу вверх → влево → вниз → вправо
      const k = Math.floor(g.rng() * 4);
      for (let i = 0; i < 4; i++) { const d = DIRS[(k + i) % 4]; if (opts.includes(d)) { gh.dir = d; gh.target = null; return; } }
    }
    const t = targetOf(g, gh);
    gh.target = t;
    let best = opts[0], bd = Infinity;
    for (const d of opts) {
      const dx = c + d.x - t.c, dy = r + d.y - t.r, dist = dx * dx + dy * dy;
      if (dist < bd) { bd = dist; best = d; }     // строго меньше — при равенстве остаётся первое по приоритету
    }
    gh.dir = best;
  }

  function moveGhost(g, gh) {
    let s = ghostSpeed(g, gh);
    if (gh.state === 'house') { bob(gh, s); return; }
    if (gh.state === 'leave') { leaveHouse(g, gh, s); return; }
    if (gh.state === 'enter') { enterHouse(g, gh, s); return; }
    // по клеткам: решения принимаются точно в центрах клеток
    for (let guard = 0; s > EPS && guard < 8; guard++) {
      const d = gh.dir, c = Math.floor(gh.x), r = Math.floor(gh.y);
      let dist = (c + 0.5 - gh.x) * d.x + (r + 0.5 - gh.y) * d.y;
      if (dist <= EPS) {
        // стоим в центре (с точностью до округления): если решение здесь ещё не принято — принимаем
        if (dist > -EPS && gh.decided !== r * COLS + c) {
          gh.x = c + 0.5; gh.y = r + 0.5;
          decide(g, gh); gh.decided = r * COLS + c;
          continue;
        }
        dist += 1;                              // центр позади — следующий центр в соседней клетке
      }
      if (gh.state === 'eyes' && d.y === 0 && Math.abs(gh.y - POS.door.y) < EPS) {
        // глаза пересекают точку над дверью (граница клеток 13 и 14) — входят в домик
        const dd = (POS.door.x - gh.x) * d.x;
        if (dd > -EPS && dd <= dist && dd <= s) {
          gh.x = POS.door.x; gh.state = 'enter';
          enterHouse(g, gh, s - Math.max(0, dd));
          return;
        }
      }
      if (s < dist) { gh.x += d.x * s; gh.y += d.y * s; s = 0; }
      else {
        gh.x += d.x * dist; gh.y += d.y * dist; s -= dist;
        if (d.x) gh.x = Math.round(gh.x - 0.5) + 0.5; else gh.y = Math.round(gh.y - 0.5) + 0.5;
        gh.x = wrapX(gh.x);
        decide(g, gh);
        gh.decided = Math.floor(gh.y) * COLS + Math.floor(gh.x);
      }
      gh.x = wrapX(gh.x);
    }
  }

  function bob(gh, s) {
    if (gh.dir !== UP && gh.dir !== DOWN) gh.dir = UP;
    const hy = POS.house.y;
    gh.y += gh.dir.y * s;
    if (gh.y <= hy - BOB_AMP) { gh.y = hy - BOB_AMP; gh.dir = DOWN; }
    else if (gh.y >= hy + BOB_AMP) { gh.y = hy + BOB_AMP; gh.dir = UP; }
  }

  function leaveHouse(g, gh, s) {
    if (g.doorQueue[0] !== gh) { bob(gh, BOB_SPEED); return; }   // ждём очереди у двери
    const hx = POS.house.x, hy = POS.house.y, ey = POS.door.y;
    for (let guard = 0; s > EPS && guard < 4; guard++) {
      if (Math.abs(gh.x - hx) > EPS) {
        if (Math.abs(gh.y - hy) > EPS) {           // сначала на среднюю линию домика
          gh.dir = gh.y > hy ? UP : DOWN;
          const t = Math.min(s, Math.abs(hy - gh.y)); gh.y += gh.dir.y * t; s -= t;
          if (Math.abs(gh.y - hy) <= EPS) gh.y = hy;
        } else {                                    // потом к середине (под дверь)
          gh.dir = gh.x > hx ? LEFT : RIGHT;
          const t = Math.min(s, Math.abs(hx - gh.x)); gh.x += gh.dir.x * t; s -= t;
          if (Math.abs(gh.x - hx) <= EPS) gh.x = hx;
        }
      } else if (gh.y - ey > EPS) {                 // вверх через дверь
        gh.x = hx; gh.dir = UP;
        const t = Math.min(s, gh.y - ey); gh.y -= t; s -= t;
        if (gh.y - ey <= EPS) gh.y = ey;
      } else {                                      // вышли: обычно налево, после разворота в домике — направо
        gh.x = hx; gh.y = ey; gh.state = 'out'; gh.decided = -1;
        gh.dir = gh.revPending ? RIGHT : LEFT; gh.revPending = false;
        g.doorQueue.shift();
        ev(g, 'ghostOut', { id: gh.id });
        return;
      }
    }
  }

  function enterHouse(g, gh, s) {
    gh.dir = DOWN; gh.x = POS.house.x;
    gh.y = Math.min(POS.house.y, gh.y + Math.max(0, s));
    if (gh.y >= POS.house.y - EPS) {
      gh.y = POS.house.y; gh.fright = false; gh.revPending = false;
      gh.state = 'leave';                           // ожившее привидение сразу выходит
      if (!g.doorQueue.includes(gh)) g.doorQueue.push(gh);
      ev(g, 'revive', { id: gh.id });
    }
  }

  /* ── Столкновения ── */
  function collide(g) {
    const pc = tc(g.pac), pr = tr(g.pac);
    for (const gh of g.ghosts) {
      if (gh.state !== 'out' || tc(gh) !== pc || tr(gh) !== pr) continue;
      if (gh.fright) { eatGhost(g, gh); return true; }
      if (g.god) continue;                          // только для тестов движка
      die(g);
      return true;
    }
    return false;
  }

  function eatGhost(g, gh) {
    const pts = 200 << Math.min(g.combo, 3);       // 200 → 400 → 800 → 1600
    g.combo++;
    gh.state = 'eyes'; gh.fright = false;
    g.phase = 'freeze'; g.freezeT = EAT_FREEZE; g.eaten = gh; g.eatenPts = pts;
    g.stats.ghosts++; g.stats.ghostPts += pts; g.lvl.ghosts++;
    if (pts === 1600) g.stats.combo4++;
    addScore(g, pts);
    ev(g, 'ghost', { id: gh.id, pts, n: g.combo, level: g.lvl.ghosts, all: g.lvl.ghosts === 4 * g.maze.energizers });
  }

  function die(g) {
    g.phase = 'dying'; g.phaseT = 0;
    g.fruit = null; g.frightT = 0;
    g.stats.deaths++; g.lvl.deaths++;
    ev(g, 'death');
  }
  function afterDeath(g) {
    g.lives--;
    if (g.lives <= 0) { g.lives = 0; g.phase = 'over'; g.phaseT = 0; ev(g, 'over', { score: g.score, level: g.level }); return; }
    resetActors(g);
    g.globalOn = true; g.globalCount = 0;   // дальше привидения выходят по общему счётчику точек
    g.elroyOff = true;
    g.phase = 'ready'; g.phaseT = 0; g.readyTicks = READY_LIFE; g.intro = false;
    ev(g, 'respawn', { lives: g.lives });
  }

  // Накопитель времени для фиксированного шага: сколько тиков выполнить за кадр длиной dt мс
  function makeClock() {
    const STEP = 1000 / FPS;
    let acc = 0;
    return {
      reset() { acc = 0; },
      part() { return Math.min(1, Math.max(0, acc / STEP)); },   // доля пути до следующего тика — для плавного показа
      advance(dt) {
        if (!(dt > 0)) return 0;
        if (dt > 250) dt = 250;                   // после сна вкладки не «догоняем» секунды
        acc += dt;
        let n = 0;
        // допуск 1 мс: кадры 60 Гц приходят то чуть раньше, то чуть позже 16,67 мс
        while (acc >= STEP - 1 && n < 10) { acc -= STEP; n++; }
        if (n === 10) acc = 0;
        return n;
      }
    };
  }

  /* ── Для отрисовки ── */
  function ghostLook(g, gh) {
    // что рисовать: 'eyes' | 'fright' | 'flash' | 'normal'
    if (gh.state === 'eyes' || gh.state === 'enter') return 'eyes';
    if (gh.fright) return flashWhite(g) ? 'flash' : 'fright';
    return 'normal';
  }

  return {
    FPS, COLS, ROWS, SPEED_100, EYES_SPEED, DIRS, DIR, UP, DOWN, LEFT, RIGHT,
    T_EMPTY, T_WALL, T_VOID, T_DOOR, T_HOUSE, T_TUNNEL,
    POS, SCATTER, EYES_TARGET, GHOST_IDS, FRUITS, FRUIT_DOTS, LEVEL_TABLE, EXTRA_LIFE_AT,
    READY_LEVEL, READY_LIFE, INTRO_HIDE, EAT_FREEZE, DIE_FREEZE, DIE_ANIM, DIE_TOTAL, CLEAR_FREEZE, CLEAR_FLASH, CLEAR_TOTAL, FLASH_TICKS,
    MAZES, MAZE_LIST, ALT_ORDER, addMaze, parseMaze, mazeFor,
    levelParams, modeTimes, dotLimits, dotTimerLimit, fruitOf,
    newGame, startLevel, resetActors, step, targetOf, decide, moveGhost, movePac, elroy, isScatter,
    passable, tileAt, flashWhite, ghostLook, release, preferred, houseLogic, reverseGhosts, energize, mulberry32, makeClock
  };
})();
