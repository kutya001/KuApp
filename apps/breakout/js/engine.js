'use strict';
/* ═══════════════════════════════════════════════════════════════
 * АРКАНОИД — движок без DOM (его же гоняют тесты в Node).
 *
 * Поле в логических единицах: ширина LW = 13 кирпичей × 32, высота H
 * подбирается под экран в начале уровня; канвас только масштабируется.
 * Физика — фиксированным шагом STEP (одинаково на 60/120/144 Гц).
 * Столкновения мяча непрерывные: на шаге ищется ближайшее по пути касание
 * (стены, кирпичи, ракетка, враги, босс), мяч доводится до точки касания,
 * отражается и пролетает остаток шага — сквозь кирпич не проскочит
 * ни на какой скорости. Грани между соседними кирпичами «внутренние»:
 * ряд кирпичей для мяча — ровная стена без ложных углов.
 * ═════════════════════════════════════════════════════════════ */
const ACore = (function () {
  'use strict';

  /* ── Константы ── */
  const COLS = 13, CW = 32, CH = 16, LW = COLS * CW;   // 416
  const TOP = 48;                 // кирпичи начинаются ниже — сверху ворота, откуда вылетают враги
  const R = 6;                    // радиус мяча
  const PAD_H = 12, PAD_W = 88, PAD_W_BIG = 132, PAD_BOTTOM = 54;
  const STEP = 1 / 240;
  const DEG = Math.PI / 180;
  const MIN_ANG = 25 * DEG;       // мяч никогда не летит положе 25° к горизонтали
  const SIN_MIN = Math.sin(MIN_ANG), COS_MIN = Math.cos(MIN_ANG);
  const PAD_ANG = 60 * DEG;       // удар краем ракетки — до 60° от вертикали (30° к горизонтали)
  const PAD_MIN_TH = 6 * DEG;     // и не строго вертикально
  const PAD_SPEED = 7000;         // предел скорости ракетки за указателем, ед/с (всё поле — за 4 кадра)
  const KEY_SPEED = 520;          // с клавиатуры (× чувствительность)
  const KEY_RAMP = 0.12;          // короткое нажатие — точный сдвиг: полная скорость набирается за 0,12 с
  const PEN = 0.75;               // допуск «чуть внутри грани» (ошибки округления) — касание сразу
  const EPS = 1e-7;
  const CAP_VY = 105, CAP_W = 28, CAP_H = 12;
  const LASER_VY = 760, LASER_PERIOD = 0.42;
  const DROP = 0.16;              // шанс капсулы из разбитого кирпича
  const COMBO_T = 2;              // комбо: кирпичи подряд без паузы дольше 2 с
  const REGEN_T = 9;              // «живой» кирпич восстанавливается через 9 с
  const IDLE_NUDGE = 10;          // столько отскоков без толку (стены, золото) — и угол чуть сбивается
  const HOLD_START = 5, HOLD_CATCH = 2.5;
  const MEGA_T = 8;               // мегамяч M действует 8 с
  const NET_Y = 14;               // барьер F — над нижним краем поля
  const HELP_T = 18, HELP_LEFT = 3; // подмога: осталось ≤ 3 кирпичей и 18 с ни одного не разбито
  const ENEMY_R = 10, SHOT_R = 5;
  const EXTRA_FIRST = 20000, EXTRA_EVERY = 60000;

  /* ── Кирпичи: цвет и очки (как в классике: от белого 50 до жёлтого 120) ── */
  const COLORS = {
    w: ['#eef2ff', 50], o: ['#ff9f43', 60], c: ['#00e5ff', 70], g: ['#51f58b', 80], r: ['#ff5d7d', 90],
    b: ['#5b8cff', 100], v: ['#c77dff', 100], m: ['#ff4dd2', 110], y: ['#ffd60a', 120]
  };
  // s — серебряный (прочность растёт с номером уровня), # — золотой (неразрушимый),
  // x — взрывной (разрушает соседей), h — «живой» (восстанавливается, проходить не обязательно)

  /* ── Капсулы классического Арканоида ── */
  const CAPS = {
    S: { name: 'Замедление', col: '#ff9f43', wt: 18 },
    C: { name: 'Ловля', col: '#51f58b', wt: 15 },
    E: { name: 'Расширение', col: '#5b8cff', wt: 18 },
    D: { name: 'Разделение', col: '#00e5ff', wt: 16 },
    L: { name: 'Лазер', col: '#ff5d7d', wt: 16 },
    B: { name: 'Проход', col: '#ff4dd2', wt: 5 },
    P: { name: 'Жизнь', col: '#c9d3f0', wt: 7 },
    M: { name: 'Мегамяч', col: '#ffd60a', wt: 9 },
    F: { name: 'Барьер', col: '#c77dff', wt: 10 }
  };
  const CAP_CLASSIC = ['S', 'C', 'E', 'D', 'L', 'B', 'P'], CAP_ORDER = CAP_CLASSIC.concat('M', 'F');

  /* ── Боссы (каждый 8-й уровень) ── */
  const BOSS_DEF = {
    sentinel: { name: 'СТРАЖ', hp: 12, w: 128, h: 44, y: 124, pts: 5000 },
    crystal:  { name: 'КРИСТАЛЛ', hp: 16, w: 112, h: 52, y: 128, pts: 10000 },
    hive:     { name: 'УЛЕЙ', hp: 20, w: 136, h: 52, y: 124, pts: 15000 },
    core:     { name: 'ЯДРО', hp: 26, w: 120, h: 56, y: 136, pts: 20000 }
  };

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // скорость мяча уровня: старт и предел (мяч разгоняется со временем)
  function speeds(level) {
    const k = Math.min(level, 40) - 1;
    return { v0: 300 + 5 * k, vmax: 500 + 6.5 * k };
  }
  // прочность серебра: уровни 1–8 — 2 удара, 9–16 — 3, 17–24 — 4, с 25-го — 5
  function silverHp(level) { return 2 + Math.min(3, Math.floor((level - 1) / 8)); }
  function circleRect(x, y, r, x0, y0, x1, y1) {
    const qx = clamp(x, x0, x1), qy = clamp(y, y0, y1), dx = x - qx, dy = y - qy;
    return dx * dx + dy * dy < r * r;
  }

  /* ── Непрерывные столкновения: ближайшее касание на отрезке пути ── */
  const HIT = { s: 2, nx: 0, ny: 0, type: '', ref: null };
  function consider(s, nx, ny, type, ref) {
    if (s < HIT.s) { HIT.s = s; HIT.nx = nx; HIT.ny = ny; HIT.type = type; HIT.ref = ref; }
  }
  // центр мяча пересекает плоскость грани X (нормаль n = ±1 по оси); доля пути s ∈ [0,1] или −1
  function planeS(p, d, X, n) {
    const vn = d * n;
    if (vn >= 0) return -1;              // движемся от грани
    const sd = (p - X) * n;              // > 0 — снаружи
    if (sd < -PEN) return -1;            // глубоко «за» гранью — это не наше касание
    if (sd <= 0) return 0;
    const s = sd / -vn;
    return s <= 1 ? s : -1;
  }
  function circleS(px, py, dx, dy, cx, cy, rad) {
    const fx = px - cx, fy = py - cy, b = fx * dx + fy * dy;
    if (b >= 0) return -1;
    const c = fx * fx + fy * fy - rad * rad;
    if (c <= 0) return c > -2 * rad * PEN ? 0 : -1;
    const a = dx * dx + dy * dy, disc = b * b - a * c;
    if (disc < 0) return -1;
    const s = (-b - Math.sqrt(disc)) / a;
    return s >= 0 && s <= 1 ? s : -1;
  }
  function circleHit(px, py, dx, dy, cx, cy, rad, type, ref) {
    const s = circleS(px, py, dx, dy, cx, cy, rad);
    if (s < 0 || s >= HIT.s) return;
    let nx = px + dx * s - cx, ny = py + dy * s - cy;
    const m = Math.hypot(nx, ny) || 1;
    consider(s, nx / m, ny / m, type, ref);
  }
  // прямоугольник, «раздутый» на радиус мяча (грани + скруглённые углы).
  // fl — биты соседей (1 слева, 2 справа, 4 сверху, 8 снизу): там грань внутренняя, угла нет.
  function rectHits(px, py, dx, dy, x0, y0, x1, y1, fl, type, ref) {
    let s, q;
    if (!(fl & 1) && dx > 0) {
      s = planeS(px, dx, x0 - R, -1);
      if (s >= 0 && s < HIT.s) { q = py + dy * s; if (q >= y0 - (fl & 4 ? R : 0) - EPS && q <= y1 + (fl & 8 ? R : 0) + EPS) consider(s, -1, 0, type, ref); }
    }
    if (!(fl & 2) && dx < 0) {
      s = planeS(px, dx, x1 + R, 1);
      if (s >= 0 && s < HIT.s) { q = py + dy * s; if (q >= y0 - (fl & 4 ? R : 0) - EPS && q <= y1 + (fl & 8 ? R : 0) + EPS) consider(s, 1, 0, type, ref); }
    }
    if (!(fl & 4) && dy > 0) {
      s = planeS(py, dy, y0 - R, -1);
      if (s >= 0 && s < HIT.s) { q = px + dx * s; if (q >= x0 - (fl & 1 ? R : 0) - EPS && q <= x1 + (fl & 2 ? R : 0) + EPS) consider(s, 0, -1, type, ref); }
    }
    if (!(fl & 8) && dy < 0) {
      s = planeS(py, dy, y1 + R, 1);
      if (s >= 0 && s < HIT.s) { q = px + dx * s; if (q >= x0 - (fl & 1 ? R : 0) - EPS && q <= x1 + (fl & 2 ? R : 0) + EPS) consider(s, 0, 1, type, ref); }
    }
    if (!(fl & 5)) circleHit(px, py, dx, dy, x0, y0, R, type, ref);
    if (!(fl & 6)) circleHit(px, py, dx, dy, x1, y0, R, type, ref);
    if (!(fl & 9)) circleHit(px, py, dx, dy, x0, y1, R, type, ref);
    if (!(fl & 10)) circleHit(px, py, dx, dy, x1, y1, R, type, ref);
  }

  /* ═══ Мир одного уровня ═══ */
  function World(def, o) {
    o = o || {};
    this.def = def;
    this.H = Math.max(480, Math.round(o.H || 680));
    this.level = o.level || 1;               // номер уровня/этапа: прочность серебра и скорость
    this.rand = mulberry(o.seed == null ? 12345 : o.seed);
    const sp = speeds(this.level), k = o.speedK || 1;
    this.v0 = sp.v0 * k; this.vmax = sp.vmax * k;
    this.ramp = (this.vmax - this.v0) / 75;  // со временем мяч разгоняется до предела (≈ 75 с)
    this.score = o.score || 0;
    this.lives = o.lives == null ? 3 : o.lives;
    this.maxLives = o.maxLives || 9;
    this.extraAt = o.extraAt || 0;          // порог следующей доп. жизни (0 — выкл.)
    this.time = 0; this.state = 'play'; this.how = ''; this.bonus = 0;
    this.events = [];
    this.keyDir = 0; this.keySpeed = KEY_SPEED;
    this.keyT = 0; this.net = false; this.powerT = 0; this.helpT = 0; this.helps = 0;
    this.power = null; this.warp = false; this.exiting = 0;
    this.combo = 0; this.comboT = 0; this.launched = false;
    this.capsules = []; this.lasers = []; this.enemies = []; this.shots = []; this.booms = []; this.marks = [];
    this.lastCap = null; this.laserT = 0;
    this.lostLevel = 0;
    this.st = { bricks: 0, laser: 0, caps: 0, capsBy: {}, enemies: 0, maxCombo: 0, maxMult: 1, maxChain: 0, bossHits: 0, paddle: 0 };
    this.chains = {}; this.chainId = 0;
    this.godShots = !!o.godShots;            // для тестов: снаряды босса не убивают
    this.trace = o.trace ? [] : null;        // для тестов: путь мяча по шагам
    this.buildBricks(def.map || [], !!def.boss);
    this.paddle = { x: LW / 2, tx: LW / 2, y: this.H - PAD_BOTTOM, w: PAD_W, tw: PAD_W, vx: 0 };
    this.balls = [this.heldBall(true)];
    const en = def.enemies;                  // [сразу на поле, раз в N с, всего за уровень]
    this.enCfg = en ? { max: en[0], every: en[1], total: en[2] } : null;
    this.enT = 3.5; this.enSpawned = 0; this.gates = [0, 0];
    this.boss = def.boss ? new Boss(this, def.boss, o.bossHpK || 1) : null;
  }
  const WP = World.prototype;

  WP.ev = function (type, a, b, c, d) { this.events.push([type, a, b, c, d]); };
  WP.drain = function () { const e = this.events; this.events = []; return e; };

  WP.buildBricks = function (map, bossLevel) {
    this.rows = Math.max(1, map.length);
    this.grid = new Array(this.rows * COLS).fill(null);
    this.bricks = []; this.left = 0; this.total = 0;
    const shp = silverHp(this.level);
    map.forEach((line, r) => {
      for (let c = 0; c < COLS; c++) {
        const ch = line[c] || '.';
        const b = { c, r, x: c * CW, y: TOP + r * CH, ch, kind: 'n', hp: 1, max: 1, pts: 0, alive: true, req: !bossLevel, flash: 0, regen: 0, paid: false };
        if (COLORS[ch]) b.pts = COLORS[ch][1];
        else if (ch === 's') { b.kind = 's'; b.hp = b.max = shp; b.pts = 50 * Math.min(this.level, 40); }
        else if (ch === '#') { b.kind = 'g'; b.hp = b.max = Infinity; b.req = false; }
        else if (ch === 'x') { b.kind = 'x'; b.pts = 100; }
        else if (ch === 'h') { b.kind = 'h'; b.pts = 80; b.req = false; }
        else continue;
        this.grid[r * COLS + c] = b; this.bricks.push(b);
        if (b.req) { this.left++; this.total++; }
      }
    });
    this.dirty = true;
  };
  // занята ли клетка (боковые стены — тоже «соседи»: у крайних кирпичей нет граней со стороны стены)
  WP.solid = function (c, r) {
    if (c < 0 || c >= COLS) return true;
    if (r < 0 || r >= this.rows) return false;
    const b = this.grid[r * COLS + c];
    return !!(b && b.alive);
  };
  WP.flags = function (c, r) {
    return (this.solid(c - 1, r) ? 1 : 0) | (this.solid(c + 1, r) ? 2 : 0) | (this.solid(c, r - 1) ? 4 : 0) | (this.solid(c, r + 1) ? 8 : 0);
  };

  /* ── Мяч на ракетке (старт, после потери жизни, ловля C) ── */
  WP.heldBall = function (start) {
    const p = this.paddle, side = this.rand() < 0.5 ? -1 : 1;
    return {
      x: p.x, y: p.y - R, vx: 0, vy: 0, spd: this.v0, held: true,
      hx: start ? side * (8 + this.rand() * 14) : 0, holdT: HOLD_START, start: !!start,
      idle: 0, lost: false, trail: []
    };
  };
  WP.release = function (b) {
    const p = this.paddle;
    let th = clamp(b.hx / (p.w / 2), -1, 1) * PAD_ANG;
    if (Math.abs(th) < PAD_MIN_TH) th = (th < 0 ? -1 : 1) * PAD_MIN_TH;
    b.held = false; b.start = false;
    b.vx = b.spd * Math.sin(th); b.vy = -b.spd * Math.cos(th);
    b.y = p.y - R - 0.01;
    this.launched = true;
    this.ev('launch', b.x, b.y);
  };
  // действие игрока: тап / клик / пробел — запуск мяча (или выстрел лазера)
  WP.action = function () {
    if (this.state !== 'play' || this.exiting) return false;
    let any = false;
    for (const b of this.balls) if (b.held) { this.release(b); any = true; }
    if (!any && this.power === 'L' && this.laserT <= 0.15) { this.fireLaser(); any = true; }
    return any;
  };
  WP.hasHeld = function () { return this.balls.some(b => b.held); };

  /* ── Ракетка ── */
  WP.maxPadX = function () { return LW - this.paddle.w / 2; };
  // цель ракетки (центр); с открытым проходом B можно «упереться» в правую стену
  WP.setTarget = function (x) {
    const p = this.paddle;
    p.tx = clamp(x, p.w / 2, this.maxPadX() + (this.warp ? 8 : 0));
  };
  WP.moveBy = function (dx) { this.setTarget(this.paddle.tx + dx); };
  WP.updatePaddle = function (dt) {
    const p = this.paddle;
    if (p.w !== p.tw) {                      // E — ракетка плавно растёт / сжимается
      const d = p.tw - p.w;
      p.w += Math.sign(d) * Math.min(Math.abs(d), 360 * dt);
    }
    const maxX = this.maxPadX();
    let nx;
    if (this.exiting) nx = p.x + 300 * dt;
    else if (this.keyDir) {
      this.keyT = this.keyDir === this.keyWas ? this.keyT + dt : 0; this.keyWas = this.keyDir;
      nx = p.x + this.keyDir * this.keySpeed * (0.45 + 0.65 * Math.min(1, this.keyT / KEY_RAMP)) * dt; p.tx = clamp(nx, p.w / 2, maxX + (this.warp ? 8 : 0)); }
    else { const d = p.tx - p.x; nx = p.x + Math.sign(d) * Math.min(Math.abs(d), PAD_SPEED * dt); }
    if (!this.keyDir) this.keyWas = 0;
    // проход B: ракетка упёрлась в правую стену — уходит в ворота
    if (this.warp && !this.exiting && p.x >= maxX - 0.5 && (this.keyDir > 0 || p.tx > maxX + 1)) {
      this.exiting = 1e-6; this.ev('warp');
      for (const b of this.balls) b.frozen = true;
    }
    if (!this.exiting) nx = clamp(nx, p.w / 2, maxX);
    p.vx = (nx - p.x) / dt; p.x = nx;
    if (this.exiting) { this.exiting += dt; if (p.x - p.w / 2 > LW + 4) this.finish('warp'); }
  };

  /* ── Главный шаг ── */
  WP.step = function (dt) {
    dt = dt || STEP;
    this.fx(dt);
    if (this.state !== 'play') return;
    this.time += dt;
    this.updatePaddle(dt);
    if (this.state !== 'play' || this.exiting) return;
    if (this.boss) { this.boss.update(dt); if (this.state !== 'play') return; if (this.boss.dead) return; }
    this.updateEnemies(dt);
    this.updateBalls(dt);
    if (this.state !== 'play') return;
    this.updateLasers(dt);
    this.updateCapsules(dt);
    this.updateShots(dt);
    if (this.state !== 'play') return;
    this.updateBooms(dt);
    this.updateRegen(dt);
    this.updatePower(dt);
    this.checkExtra();
    if (!this.boss && this.left <= 0) this.finish('clear');
  };
  // эффекты, которые идут и после конца уровня
  WP.fx = function (dt) {
    for (const b of this.bricks) if (b.flash > 0) b.flash = Math.max(0, b.flash - 4.5 * dt);
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    if (this.boss && this.boss.dead && this.state !== 'play') this.boss.deathT += dt;
  };

  /* ── Мячи ── */
  WP.updateBalls = function (dt) {
    const p = this.paddle;
    let lost = false;
    for (const b of this.balls) {
      if (b.held) {
        b.hx = clamp(b.hx, -p.w / 2 + 3, p.w / 2 - 3);
        b.x = clamp(p.x + b.hx, R, LW - R); b.y = p.y - R;
        b.holdT -= dt;
        if (b.holdT <= 0) this.release(b);
        continue;
      }
      // разгон со временем (S сбрасывает скорость, потом мяч снова набирает её)
      if (b.spd < this.vmax) {
        const s0 = b.spd; b.spd = Math.min(this.vmax, b.spd + this.ramp * dt);
        const k = b.spd / s0; b.vx *= k; b.vy *= k;
      }
      this.depenetrate(b);
      this.moveBall(b, dt);
      if (this.net && b.vy > 0 && b.y + R >= this.H - NET_Y) {   // барьер F ловит мяч один раз
        b.y = this.H - NET_Y - R; b.vy = -Math.abs(b.vy); this.net = false; this.fixAngle(b);
        this.ev('net', b.x, this.H - NET_Y);
      }
      if (b.y - R > this.H + 2) { b.lost = true; lost = true; }
    }
    if (lost) {
      this.balls = this.balls.filter(b => !b.lost);
      if (!this.balls.length) this.loseLife();
    }
  };

  WP.moveBall = function (b, dt) {
    let rem = dt, guard = 0;
    const tr = this.trace;
    if (tr) tr.push(['start', b, b.x, b.y]);
    while (rem > 1e-12) {
      if (++guard > 12) { if (tr) tr.push(['guard', b]); break; }
      const dx = b.vx * rem, dy = b.vy * rem;
      this.findHit(b, dx, dy);
      if (HIT.s > 1) { b.x += dx; b.y += dy; break; }
      b.x += dx * HIT.s; b.y += dy * HIT.s;
      rem -= rem * HIT.s;
      const h = { nx: HIT.nx, ny: HIT.ny, type: HIT.type, ref: HIT.ref };
      if (tr) tr.push(['hit', b, b.x, b.y, h.type, h.ref]);
      this.resolve(b, h);
      if (tr) tr.push(['vel', b, b.vx, b.vy, h.type]);
      if (b.held || this.state !== 'play') return;
    }
    if (tr) tr.push(['end', b, b.x, b.y]);
  };

  WP.findHit = function (b, dx, dy) {
    HIT.s = 2;
    const px = b.x, py = b.y;
    // стены: левая, правая, верхняя (низ открыт — там мяч теряется)
    if (dx < 0) { const s = planeS(px, dx, R, 1); if (s >= 0) consider(s, 1, 0, 'wall', null); }
    else if (dx > 0) { const s = planeS(px, dx, LW - R, -1); if (s >= 0) consider(s, -1, 0, 'wall', null); }
    if (dy < 0) { const s = planeS(py, dy, R, 1); if (s >= 0) consider(s, 0, 1, 'wall', null); }
    // кирпичи — только клетки в рамке пути
    const minX = Math.min(px, px + dx) - R - 1, maxX = Math.max(px, px + dx) + R + 1;
    const minY = Math.min(py, py + dy) - R - 1, maxY = Math.max(py, py + dy) + R + 1;
    const r0 = Math.max(0, Math.floor((minY - TOP) / CH)), r1 = Math.min(this.rows - 1, Math.floor((maxY - TOP) / CH));
    if (r1 >= r0) {
      const c0 = Math.max(0, Math.floor(minX / CW)), c1 = Math.min(COLS - 1, Math.floor(maxX / CW));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const br = this.grid[r * COLS + c];
        if (br && br.alive) rectHits(px, py, dx, dy, br.x, br.y, br.x + CW, br.y + CH, this.flags(c, r), 'brick', br);
      }
    }
    // ракетка
    const p = this.paddle;
    if (!b.frozen) rectHits(px, py, dx, dy, p.x - p.w / 2, p.y, p.x + p.w / 2, p.y + PAD_H, 0, 'paddle', null);
    // враги — круги
    for (const e of this.enemies) if (e.alive) circleHit(px, py, dx, dy, e.x, e.y, R + e.r, 'enemy', e);
    // босс и его спутники
    const B = this.boss;
    if (B && !B.dead && B.enter <= 0) {
      rectHits(px, py, dx, dy, B.x - B.bw / 2, B.y - B.bh / 2, B.x + B.bw / 2, B.y + B.bh / 2, 0, 'boss', B);
      for (const s of B.sats) circleHit(px, py, dx, dy, s.x, s.y, R + s.r, 'sat', s);
    }
  };

  WP.resolve = function (b, h) {
    if (h.type === 'brick' && this.power === 'M' && h.ref.kind !== 'g') {   // мегамяч пробивает насквозь
      h.ref.flash = 1; this.breakBrick(h.ref, 'mega', 0); b.idle = 0; this.bump(b);
      this.fixAngle(b);
      return;
    }
    if (h.type === 'paddle' && h.ny < -0.25 && b.vy > 0) { this.paddleBounce(b); return; }
    const vn = b.vx * h.nx + b.vy * h.ny;
    if (vn < 0) { b.vx -= 2 * vn * h.nx; b.vy -= 2 * vn * h.ny; }
    let progress = false;
    switch (h.type) {
      case 'brick': progress = this.damageBrick(h.ref, 'ball'); if (progress) this.bump(b); break;
      case 'enemy': this.killEnemy(h.ref, 'ball'); progress = true; break;
      case 'boss': this.boss.damage(1, 'ball', b.x, b.y); progress = true; break;
      case 'sat': this.ev('sat', b.x, b.y); break;
      default: this.ev('wall', b.x, b.y);
    }
    if (progress) b.idle = 0;
    else if (++b.idle >= IDLE_NUDGE) { b.idle = 0; this.nudge(b); }
    this.fixAngle(b, h.nx, h.ny);
  };
  WP.bump = function (b) { b.spd = Math.min(this.vmax, b.spd + 1.5); };
  // мяч долго бьётся без толку (стены/золото) — сбиваем угол, чтобы не было бесконечной петли
  WP.nudge = function (b) {
    const a = (8 + this.rand() * 10) * DEG * (this.rand() < 0.5 ? -1 : 1);
    const c = Math.cos(a), s = Math.sin(a), vx = b.vx;
    b.vx = vx * c - b.vy * s; b.vy = vx * s + b.vy * c;
    this.ev('nudge', b.x, b.y);
  };
  // скорость = b.spd; не положе MIN_ANG к горизонтали; не обратно в поверхность (нормаль nx, ny)
  WP.fixAngle = function (b, nx, ny) {
    const s = b.spd, m = Math.hypot(b.vx, b.vy) || 1;
    let vx = b.vx / m * s, vy = b.vy / m * s;
    if (Math.abs(vy) < s * SIN_MIN) {
      const sy = vy > 1e-9 ? 1 : vy < -1e-9 ? -1 : (ny > 0 ? 1 : ny < 0 ? -1 : 1);
      vy = sy * s * SIN_MIN; vx = (vx < 0 ? -1 : 1) * s * COS_MIN;
    }
    if (nx !== undefined && vx * nx + vy * ny < -1e-9) {
      if (vy * ny < 0) vy = -vy;
      if (vx * nx + vy * ny < -1e-9 && vx * nx < 0) vx = -vx;
    }
    b.vx = vx; b.vy = vy;
  };
  // отскок от ракетки: угол зависит от места удара (центр — вверх, край — до 60° от вертикали)
  WP.paddleBounce = function (b) {
    const p = this.paddle;
    let th = clamp((b.x - p.x) / (p.w / 2), -1, 1) * PAD_ANG;
    if (Math.abs(th) < PAD_MIN_TH) th = (th < 0 || (th === 0 && this.rand() < 0.5) ? -1 : 1) * PAD_MIN_TH;
    b.vx = b.spd * Math.sin(th); b.vy = -b.spd * Math.cos(th);
    b.y = Math.min(b.y, p.y - R);
    b.idle = 0;
    this.st.paddle++;
    this.ev('paddle', b.x, p.y);
    if (this.power === 'C') {                // ловля: мяч прилипает к ракетке
      b.held = true; b.hx = clamp(b.x - p.x, -p.w / 2 + 3, p.w / 2 - 3); b.holdT = HOLD_CATCH;
      b.vx = b.vy = 0; b.y = p.y - R;
      this.ev('catch', b.x, b.y);
    }
  };

  // выталкивание из пересечений (ракетка или босс «наехали» на мяч, ошибки округления)
  WP.depenetrate = function (b) {
    const p = this.paddle;
    if (!b.frozen) {
      const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, y0 = p.y, y1 = p.y + PAD_H;
      if (circleRect(b.x, b.y, R - 0.02, x0, y0, x1, y1)) {
        if (b.y <= y0 + 4) { b.y = y0 - R; if (b.vy > 0) this.paddleBounce(b); }   // чуть ниже кромки — ещё отбит
        else {
          const left = b.x < p.x;
          b.x = clamp(left ? x0 - R : x1 + R, R, LW - R);
          b.vx = (left ? -1 : 1) * Math.abs(b.vx || b.spd * 0.5);
          this.fixAngle(b);
        }
      }
    }
    // кирпичи рядом
    const r0 = Math.max(0, Math.floor((b.y - R - TOP) / CH)), r1 = Math.min(this.rows - 1, Math.floor((b.y + R - TOP) / CH));
    if (r1 >= r0) {
      const c0 = Math.max(0, Math.floor((b.x - R) / CW)), c1 = Math.min(COLS - 1, Math.floor((b.x + R) / CW));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const br = this.grid[r * COLS + c];
        if (br && br.alive) this.pushOut(b, br.x, br.y, br.x + CW, br.y + CH);
      }
    }
    const B = this.boss;
    if (B && !B.dead && B.enter <= 0) {
      if (this.pushOut(b, B.x - B.bw / 2, B.y - B.bh / 2, B.x + B.bw / 2, B.y + B.bh / 2)) B.damage(1, 'ball', b.x, b.y);
      for (const s of B.sats) {
        const dx = b.x - s.x, dy = b.y - s.y, d = Math.hypot(dx, dy), need = R + s.r;
        if (d < need - 0.02) {
          const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : 1;
          b.x = s.x + nx * need; b.y = s.y + ny * need;
          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) { b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; }
          this.fixAngle(b, nx, ny);
        }
      }
    }
    for (const e of this.enemies) if (e.alive && Math.hypot(b.x - e.x, b.y - e.y) < R + e.r - 0.02) {
      const nx = (b.x - e.x) || 0.001, ny = (b.y - e.y) || 0.001, m = Math.hypot(nx, ny);
      const vn = (b.vx * nx + b.vy * ny) / m;
      if (vn < 0) { b.vx -= 2 * vn * nx / m; b.vy -= 2 * vn * ny / m; }
      this.killEnemy(e, 'ball');
      this.fixAngle(b, nx / m, ny / m);
    }
    b.x = clamp(b.x, R, LW - R);
    if (b.y < R) b.y = R;
  };
  WP.pushOut = function (b, x0, y0, x1, y1) {
    const qx = clamp(b.x, x0, x1), qy = clamp(b.y, y0, y1);
    let dx = b.x - qx, dy = b.y - qy, d = Math.hypot(dx, dy);
    if (d >= R - 0.02) return false;
    let nx, ny;
    if (d > 1e-6) { nx = dx / d; ny = dy / d; }
    else {                                    // центр внутри — по оси наименьшего перекрытия
      const oL = b.x - x0, oR = x1 - b.x, oT = b.y - y0, oB = y1 - b.y, m = Math.min(oL, oR, oT, oB);
      if (m === oT) { nx = 0; ny = -1; d = -oT; } else if (m === oB) { nx = 0; ny = 1; d = -oB; }
      else if (m === oL) { nx = -1; ny = 0; d = -oL; } else { nx = 1; ny = 0; d = -oR; }
    }
    b.x += nx * (R - d + 0.01); b.y += ny * (R - d + 0.01);
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; }
    this.fixAngle(b, nx, ny);
    return true;
  };

  /* ── Кирпичи ── */
  WP.damageBrick = function (br, cause) {
    br.flash = 1;
    if (br.kind === 'g') { this.ev('gold', br); return false; }
    if (--br.hp > 0) { this.dirty = true; this.ev('crack', br, cause); return true; }
    this.breakBrick(br, cause, 0);
    return true;
  };
  WP.breakBrick = function (br, cause, chain) {
    br.alive = false; br.hp = 0; this.dirty = true;
    if (br.req) this.left--;
    this.helpT = 0;
    let pts = br.pts;
    if (br.kind === 'h') { if (br.paid) pts = 0; br.paid = true; br.regen = REGEN_T; }   // очки — только за первый раз
    this.st.bricks++;
    if (cause === 'laser') this.st.laser++;
    const cx = br.x + CW / 2, cy = br.y + CH / 2;
    let got = 0;
    if (pts > 0) got = this.addPoints(pts, cx, cy, true);
    this.ev('break', br, cause, got);
    if (br.kind === 'x') this.booms.push({ c: br.c, r: br.r, t: 0.08, chain: chain || ++this.chainId });
    if (pts > 0 && cause !== 'boom') this.maybeDrop(cx, cy);
    else if (pts > 0 && this.rand() < 0.5) this.maybeDrop(cx, cy);
  };
  // взрыв: соседние 8 клеток (кроме золотых) разрушаются, соседние взрывные — по цепочке
  WP.updateBooms = function (dt) {
    if (!this.booms.length) return;
    const due = [];
    for (const bm of this.booms) { bm.t -= dt; if (bm.t <= 0) due.push(bm); }
    if (!due.length) return;
    this.booms = this.booms.filter(bm => bm.t > 0);
    for (const bm of due) {
      this.ev('boom', bm.c, bm.r);
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const c = bm.c + dc, r = bm.r + dr;
        if (c < 0 || c >= COLS || r < 0 || r >= this.rows) continue;
        const nb = this.grid[r * COLS + c];
        if (!nb || !nb.alive || nb.kind === 'g') continue;
        this.chains[bm.chain] = (this.chains[bm.chain] || 0) + 1;
        this.breakBrick(nb, 'boom', bm.chain);
      }
      this.st.maxChain = Math.max(this.st.maxChain, this.chains[bm.chain] || 0);
    }
  };
  // «живые» кирпичи возвращаются, когда клетка свободна от мячей и врагов
  WP.updateRegen = function (dt) {
    for (const br of this.bricks) {
      if (br.kind !== 'h' || br.alive) continue;
      br.regen -= dt;
      if (br.regen > 0) continue;
      const x0 = br.x - 3, y0 = br.y - 3, x1 = br.x + CW + 3, y1 = br.y + CH + 3;
      const busy = this.balls.some(b => circleRect(b.x, b.y, R, x0, y0, x1, y1)) ||
        this.enemies.some(e => e.alive && circleRect(e.x, e.y, e.r, x0, y0, x1, y1));
      if (busy) { br.regen = 0.3; continue; }
      br.alive = true; br.hp = 1; br.flash = 1; this.dirty = true;
      this.ev('regen', br);
    }
  };

  /* ── Очки и комбо ── */
  WP.addPoints = function (pts, x, y, combo) {
    let mult = 1;
    if (combo) {
      this.combo = this.comboT > 0 ? this.combo + 1 : 1;
      this.comboT = COMBO_T;
      mult = Math.min(5, 1 + Math.floor(this.combo / 3));
      if (this.combo > this.st.maxCombo) this.st.maxCombo = this.combo;
      if (mult > this.st.maxMult) this.st.maxMult = mult;
    }
    const total = pts * mult;
    this.score += total;
    this.ev('pts', x, y, total, mult);
    return total;
  };
  WP.checkExtra = function () {
    if (!this.extraAt || this.score < this.extraAt) return;
    while (this.extraAt && this.score >= this.extraAt) this.extraAt += EXTRA_EVERY;
    if (this.lives < this.maxLives) { this.lives++; this.ev('extra'); }
  };

  /* ── Капсулы ── */
  // правила классики: одна капсула на поле, при нескольких мячах капсулы не падают, одна и та же — не дважды подряд
  WP.maybeDrop = function (x, y, force) {
    if (this.capsules.length || this.exiting || this.balls.length > 1 || this.state !== 'play') return;
    if (!force && this.rand() > DROP) return;
    const t = this.pickCap();
    if (!t) return;
    this.capsules.push({ x: clamp(x, CAP_W / 2, LW - CAP_W / 2), y, type: t, t: 0 });
    this.lastCap = t;
    this.ev('capDrop', t, x, y);
  };
  WP.pickCap = function () {
    const opts = [];
    for (const k of CAP_ORDER) {
      if (k === this.lastCap) continue;
      if (k === 'P' && this.lives >= this.maxLives) continue;
      if (k === 'B' && (this.warp || this.boss)) continue;
      if (k === 'M' && this.boss) continue;
      if (k === 'F' && this.net) continue;
      opts.push(k);
    }
    let sum = 0;
    for (const k of opts) sum += CAPS[k].wt;
    let r = this.rand() * sum;
    for (const k of opts) { r -= CAPS[k].wt; if (r < 0) return k; }
    return opts[opts.length - 1] || null;
  };
  WP.updateCapsules = function (dt) {
    if (!this.capsules.length) return;
    const p = this.paddle;
    for (const c of this.capsules) {
      c.y += CAP_VY * dt; c.t += dt;
      if (Math.abs(c.x - p.x) <= p.w / 2 + CAP_W / 2 && c.y + CAP_H / 2 >= p.y && c.y - CAP_H / 2 <= p.y + PAD_H) {
        c.got = true; this.applyCap(c.type, c.x, c.y);
      } else if (c.y - CAP_H / 2 > this.H) { c.gone = true; this.ev('capMiss', c.type); }
    }
    this.capsules = this.capsules.filter(c => !c.got && !c.gone);
  };
  WP.applyCap = function (t, x, y) {
    this.st.caps++;
    this.st.capsBy[t] = (this.st.capsBy[t] || 0) + 1;
    this.addPoints(1000, x, y, false);
    switch (t) {
      case 'S':
        this.setPower(null);
        for (const b of this.balls) {
          const ns = Math.min(b.spd, this.v0 * 0.8);
          if (!b.held) { const k = ns / b.spd; b.vx *= k; b.vy *= k; }
          b.spd = ns;
        }
        break;
      case 'C': case 'E': case 'L': this.setPower(t); break;
      case 'M': this.setPower('M'); this.powerT = MEGA_T; break;
      case 'F': this.net = true; break;
      case 'D': this.setPower(null); this.split(); break;
      case 'B': this.setPower(null); this.warp = true; break;
      case 'P': if (this.lives < this.maxLives) this.lives++; break;
    }
    this.ev('cap', t, x, y);
  };
  // мегамяч кончается по времени; последние кирпичи не даются — из ворот падает капсула-подмога (лазер, потом мегамяч)
  WP.updatePower = function (dt) {
    if (this.power === 'M' && this.balls.some(b => !b.held)) { this.powerT -= dt; if (this.powerT <= 0) { this.setPower(null); this.ev('powEnd'); } }
    if (this.boss || !this.launched || this.left > HELP_LEFT || this.left < 1) return;
    this.helpT += dt;
    if (this.helpT < HELP_T || this.capsules.length || this.power === 'L' || this.power === 'M' || this.balls.length > 1) return;
    this.helpT = 0;
    const g = this.rand() < 0.5 ? 0 : 1, x = g ? LW - 112 : 112;
    this.gates[g] = 0.9;
    this.capsules.push({ x, y: -CAP_H, type: this.helps++ % 2 ? 'M' : 'L', t: 0 });
    this.ev('help', x, 24);
  };
  // активный эффект один: C, E, L или M; новая капсула (кроме P и F) отменяет прежний
  WP.setPower = function (pw) {
    if (this.power === 'C' && pw !== 'C') for (const b of this.balls) if (b.held && !b.start) this.release(b);
    if (this.power === 'L' && pw !== 'L') this.lasers.length = 0;
    this.power = pw;
    this.paddle.tw = pw === 'E' ? PAD_W_BIG : PAD_W;
  };
  // D — мяч делится на три
  WP.split = function () {
    let src = this.balls.find(b => !b.held);
    if (!src) { src = this.balls[0]; if (!src) return; this.release(src); }
    if (this.balls.length >= 6) return;
    const a = Math.atan2(src.vy, src.vx);
    for (const da of [-22 * DEG, 22 * DEG]) {
      const nb = { x: src.x, y: src.y, vx: Math.cos(a + da) * src.spd, vy: Math.sin(a + da) * src.spd, spd: src.spd,
        held: false, hx: 0, holdT: 0, start: false, idle: 0, lost: false, trail: [] };
      this.fixAngle(nb);
      this.balls.push(nb);
    }
  };

  /* ── Лазер ── */
  WP.fireLaser = function () {
    const p = this.paddle, off = p.w / 2 - 8;
    this.lasers.push({ x: p.x - off, y: p.y - 2 }, { x: p.x + off, y: p.y - 2 });
    this.laserT = LASER_PERIOD;
    this.ev('laser');
  };
  WP.updateLasers = function (dt) {
    if (this.power === 'L') { this.laserT -= dt; if (this.laserT <= 0) this.fireLaser(); }
    if (!this.lasers.length) return;
    const B = this.boss;
    for (const l of this.lasers) {
      const y0 = l.y, y1 = l.y - LASER_VY * dt;
      l.y = y1;
      // что встретится первым на пути вверх: кирпич, враг или босс
      let best = -Infinity, what = null, ref = null;
      const c = Math.floor(l.x / CW);
      if (c >= 0 && c < COLS) {
        const rB = Math.min(this.rows - 1, Math.floor((y0 - TOP) / CH)), rT = Math.max(0, Math.floor((y1 - TOP) / CH));
        for (let r = rB; r >= rT; r--) {
          const br = this.grid[r * COLS + c];
          if (br && br.alive) { best = br.y + CH; what = 'brick'; ref = br; break; }
        }
      }
      for (const e of this.enemies) {
        if (!e.alive || Math.abs(l.x - e.x) > e.r) continue;
        const ey = e.y + e.r;
        if (ey >= y1 && e.y - e.r <= y0 && ey > best) { best = ey; what = 'enemy'; ref = e; }
      }
      if (B && !B.dead && B.enter <= 0 && Math.abs(l.x - B.x) <= B.bw / 2) {
        const by = B.y + B.bh / 2;
        if (by >= y1 && B.y - B.bh / 2 <= y0 && by > best) { best = by; what = 'boss'; ref = B; }
      }
      if (what === 'brick') { this.damageBrick(ref, 'laser'); l.gone = true; }
      else if (what === 'enemy') { this.killEnemy(ref, 'laser'); l.gone = true; }
      else if (what === 'boss') { B.damage(0.2, 'laser', l.x, best); l.gone = true; }
      else if (y1 < -16) l.gone = true;
      if (l.gone) l.hy = Math.max(best, 0);
    }
    this.lasers = this.lasers.filter(l => !l.gone);
  };

  /* ── Враги: вылетают из ворот сверху, плывут вниз; мяч от них отскакивает ── */
  WP.spawnEnemy = function (x, y) {
    let g = -1;
    if (x == null) { g = this.rand() < 0.5 ? 0 : 1; x = g ? LW - 112 : 112; y = -ENEMY_R; this.gates[g] = 0.9; }
    this.enemies.push({
      x, y, r: ENEMY_R, t: 0, f: 1.1 + this.rand() * 1.3, ph: this.rand() * 6.283,
      sx: 38 + this.rand() * 34, sy: 24 + this.rand() * 18, dir: this.rand() < 0.5 ? -1 : 1,
      kind: (this.enSpawned + (this.level | 0)) % 4, alive: true
    });
    this.enSpawned++;
    this.ev('enemyIn', g, x, y);
  };
  WP.updateEnemies = function (dt) {
    for (let g = 0; g < 2; g++) if (this.gates[g] > 0) this.gates[g] = Math.max(0, this.gates[g] - dt);
    const cfg = this.enCfg;
    if (cfg && this.launched) {
      this.enT -= dt;
      if (this.enT <= 0) {
        this.enT = cfg.every * (0.75 + this.rand() * 0.5);
        if (this.enemies.filter(e => e.alive).length < cfg.max && this.enSpawned < cfg.total) this.spawnEnemy();
      }
    }
    if (!this.enemies.length) return;
    const p = this.paddle;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      this.moveEnemy(e, dt);
      if (e.alive && circleRect(e.x, e.y, e.r, p.x - p.w / 2, p.y, p.x + p.w / 2, p.y + PAD_H)) this.killEnemy(e, 'paddle');
    }
    this.enemies = this.enemies.filter(e => e.alive);
  };
  WP.circleFree = function (x, y, r) {
    if (x - r < 0 || x + r > LW) return false;
    const r0 = Math.max(0, Math.floor((y - r - TOP) / CH)), r1 = Math.min(this.rows - 1, Math.floor((y + r - TOP) / CH));
    if (r1 >= r0) {
      const c0 = Math.max(0, Math.floor((x - r) / CW)), c1 = Math.min(COLS - 1, Math.floor((x + r) / CW));
      for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) {
        const b = this.grid[rr * COLS + cc];
        if (b && b.alive && circleRect(x, y, r, b.x, b.y, b.x + CW, b.y + CH)) return false;
      }
    }
    const B = this.boss;
    if (B && !B.dead && circleRect(x, y, r, B.x - B.bw / 2, B.y - B.bh / 2, B.x + B.bw / 2, B.y + B.bh / 2)) return false;
    return true;
  };
  WP.moveEnemy = function (e, dt) {
    e.t += dt;
    const vx = Math.sin(e.t * e.f + e.ph) * e.sx;
    const vy = e.sy * (0.55 + 0.45 * Math.sin(e.t * 0.8 + e.ph));
    const nx = clamp(e.x + vx * dt, e.r, LW - e.r), ny = e.y + vy * dt;
    if (this.circleFree(nx, ny, e.r)) { e.x = nx; e.y = ny; }
    else if (this.circleFree(e.x, ny, e.r)) e.y = ny;
    else {                                   // упёрся в кирпичи — ищет проход вбок
      const ax = clamp(e.x + e.dir * 55 * dt, e.r, LW - e.r);
      if (ax !== e.x && this.circleFree(ax, e.y, e.r)) e.x = ax; else e.dir = -e.dir;
    }
    if (e.y - e.r > this.H) e.alive = false;
  };
  WP.killEnemy = function (e, cause) {
    if (!e.alive) return;
    e.alive = false;
    this.st.enemies++;
    this.addPoints(100, e.x, e.y, false);
    this.ev('enemyKill', e.x, e.y, cause, e.kind);
  };

  /* ── Снаряды босса: попадание в ракетку — минус жизнь ── */
  WP.updateShots = function (dt) {
    if (this.marks.length) {
      for (const m of this.marks) { m.t -= dt; if (m.t <= 0) { m.done = true; this.shots.push({ x: m.x, y: -SHOT_R, vx: 0, vy: m.v, t: 0 }); } }
      this.marks = this.marks.filter(m => !m.done);
    }
    if (!this.shots.length) return;
    const p = this.paddle;
    for (const s of this.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.t += dt;
      if (s.y > this.H + 12 || s.x < -12 || s.x > LW + 12) { s.gone = true; continue; }
      if (!this.godShots && circleRect(s.x, s.y, SHOT_R, p.x - p.w / 2, p.y, p.x + p.w / 2, p.y + PAD_H)) {
        this.ev('shotHit', s.x, s.y);
        this.loseLife();
        return;
      }
    }
    this.shots = this.shots.filter(s => !s.gone);
  };

  /* ── Жизни, конец уровня ── */
  WP.loseLife = function () {
    this.lives--; this.lostLevel++;
    this.setPower(null);
    this.warp = false; this.net = false; this.helpT = 0;
    this.capsules.length = 0; this.lasers.length = 0; this.shots.length = 0; this.marks.length = 0;
    for (const e of this.enemies) if (e.alive) { e.alive = false; this.ev('enemyKill', e.x, e.y, 'reset', e.kind); }
    this.enemies.length = 0;
    this.combo = 0; this.comboT = 0;
    this.ev('lose');
    if (this.lives <= 0) { this.lives = 0; this.balls = []; this.state = 'over'; this.ev('over'); return; }
    this.balls = [this.heldBall(true)];
    if (this.boss) this.boss.grace();
  };
  WP.finish = function (how) {
    if (this.state !== 'play') return;
    this.state = 'clear'; this.how = how;
    if (how === 'warp') this.addPoints(10000, LW - 40, this.paddle.y - 20, false);
    this.bonus = 500 * this.lives;
    this.score += this.bonus;
    this.capsules.length = 0; this.lasers.length = 0; this.shots.length = 0; this.marks.length = 0;
    this.ev('clear', how, this.bonus);
  };
  WP.activePower = function () { return this.warp ? 'B' : this.power; };
  // поворот экрана: новая высота поля, если ни один летящий мяч не окажется под ракеткой
  WP.resize = function (H) {
    H = Math.max(480, Math.round(H));
    if (H === this.H) return true;
    const py = H - PAD_BOTTOM;
    if (this.balls.some(b => !b.held && b.y > py - 60)) return false;
    this.H = H; this.paddle.y = py;
    for (const b of this.balls) if (b.held) b.y = py - R;
    return true;
  };

  /* ═══ Босс ═══ */
  function Boss(W, type, hpK) {
    const d = BOSS_DEF[type] || BOSS_DEF.sentinel;
    this.W = W; this.type = type in BOSS_DEF ? type : 'sentinel'; this.name = d.name;
    this.maxHp = this.hp = Math.round(d.hp * hpK);
    this.bw = d.w; this.bh = d.h; this.y0 = d.y; this.pts = d.pts;
    this.ph = 0; this.x = LW / 2; this.y = -d.h; this.vx = 0;
    this.enter = 1.2; this.fireT = 2.2; this.charge = 0; this.flash = 0; this.inv = 0;
    this.dead = false; this.deathT = 0; this.hits = 0; this.attack = 0;
    this.burst = 0; this.burstT = 0; this.spawnT = 3.5;
    this.sats = this.type === 'core' ? [{ a: 0, r: 12, x: 0, y: 0 }, { a: Math.PI, r: 12, x: 0, y: 0 }] : [];
    this.place();
  }
  const BP = Boss.prototype;
  BP.phase2 = function () { return this.hp <= this.maxHp / 2; };
  BP.pos = function (t) {
    const cx = LW / 2;
    switch (this.type) {
      case 'crystal': return [cx + 118 * Math.sin(0.7 * t), this.y0 + 26 * Math.sin(1.4 * t)];
      case 'hive': return [cx + 96 * Math.sin(0.45 * t), this.y0 + 8 * Math.sin(1.1 * t)];
      case 'core': return [cx + 76 * Math.sin(0.55 * t), this.y0 + 14 * Math.sin(0.9 * t)];
      default: return [cx + 112 * Math.sin(0.85 * t), this.y0];
    }
  };
  BP.place = function () {
    const [x, y] = this.pos(this.ph);
    const k = this.enter > 0 ? 1 - Math.pow(this.enter / 1.2, 2) : 1;
    this.vx = x - this.x;
    this.x = x; this.y = -this.bh + (y + this.bh) * k;
    for (const s of this.sats) { s.x = this.x + Math.cos(s.a) * 96; s.y = this.y + Math.sin(s.a) * 96; }
  };
  BP.grace = function () { this.fireT = Math.max(this.fireT, 2.2); this.charge = 0; this.burst = 0; };
  BP.update = function (dt) {
    const W = this.W;
    this.flash = Math.max(0, this.flash - dt * 4);
    this.inv = Math.max(0, this.inv - dt);
    if (this.dead) {
      this.deathT += dt;
      if (this.deathT >= 1.6) W.finish('boss');
      return;
    }
    if (this.enter > 0) this.enter = Math.max(0, this.enter - dt);
    this.ph += dt * (this.phase2() ? 1.35 : 1);
    for (const s of this.sats) s.a += dt * (this.phase2() ? 1.6 : 1.2);
    this.place();
    if (!W.launched || this.enter > 0) return;
    if (this.type === 'hive') {               // улей выпускает дронов
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = this.phase2() ? 4 : 5.5;
        if (W.enemies.length < 3) W.spawnEnemy(this.x, this.y + this.bh / 2 + ENEMY_R + 2);
      }
    }
    if (this.burst > 0) {
      this.burstT -= dt;
      if (this.burstT <= 0) { this.shoot(this.aim(), 220); this.burst--; this.burstT = 0.2; }
      return;
    }
    if (this.charge > 0) { this.charge -= dt; if (this.charge <= 0) this.fire(); return; }
    this.fireT -= dt;
    if (this.fireT <= 0) { this.charge = 0.55; W.ev('bossCharge', this.x, this.y); }
  };
  BP.aim = function () { const p = this.W.paddle; return Math.atan2(p.y - (this.y + this.bh / 2), p.x - this.x); };
  BP.shoot = function (a, v) {
    const ox = this.x, oy = this.y + this.bh / 2 + 2;
    this.W.shots.push({ x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0 });
  };
  BP.fire = function () {
    const W = this.W, p2 = this.phase2(), aim = this.aim();
    switch (this.type) {
      case 'sentinel':
        if (!p2) this.shoot(aim, 190); else { this.shoot(aim - 9 * DEG, 200); this.shoot(aim + 9 * DEG, 200); }
        this.fireT = p2 ? 2.0 : 2.4; break;
      case 'crystal': {
        const n = p2 && this.attack % 2 ? 5 : 3, stp = n === 5 ? 16 * DEG : 21 * DEG;
        for (let i = 0; i < n; i++) this.shoot(aim + (i - (n - 1) / 2) * stp, n === 5 ? 180 : 195);
        this.fireT = p2 ? 2.6 : 2.9; break;
      }
      case 'hive':
        if (!p2) { this.shoot(aim, 215); this.fireT = 2.6; } else { this.burst = 3; this.burstT = 0; this.fireT = 2.4; }
        break;
      case 'core':
        if (p2 && this.attack % 2) {         // «дождь»: 4 снаряда сверху, места отмечены заранее
          const xs = [];
          for (let k = 0; k < 40 && xs.length < 4; k++) {
            const x = 20 + W.rand() * (LW - 40);
            if (xs.every(v => Math.abs(v - x) >= 110)) xs.push(x);
          }
          for (const x of xs) W.marks.push({ x, t: 0.9, v: 205 });
        } else if (this.attack % 2) { for (const d of (p2 ? [-28, -14, 0, 14, 28] : [-17, 0, 17])) this.shoot(aim + d * DEG, 180); }
        else { const d = p2 ? [-11, 0, 11] : [-9, 9]; for (const k of d) this.shoot(aim + k * DEG, 190); }
        this.fireT = p2 ? 2.6 : 2.9; break;
    }
    this.attack++;
    W.ev('bossFire', this.x, this.y + this.bh / 2);
  };
  BP.damage = function (n, cause, x, y) {
    if (this.dead || this.enter > 0) return;
    if (cause === 'ball') { if (this.inv > 0) return; this.inv = 0.12; }
    const W = this.W;
    this.hp = Math.max(0, Math.round((this.hp - n) * 100) / 100);
    this.flash = 1;
    if (cause === 'ball') {
      W.st.bossHits++; this.hits++;
      W.addPoints(500, x, y, false);
      if (this.hits % 4 === 0) W.maybeDrop(this.x, this.y + this.bh / 2 + 8, true);
    } else W.addPoints(100, x, y, false);
    W.ev('bossHit', x, y, cause);
    if (this.hp <= 0) {
      this.dead = true; this.deathT = 0;
      W.shots.length = 0; W.marks.length = 0; W.capsules.length = 0; W.lasers.length = 0;
      for (const e of W.enemies) if (e.alive) { e.alive = false; W.ev('enemyKill', e.x, e.y, 'reset', e.kind); }
      W.enemies.length = 0;
      W.addPoints(this.pts, this.x, this.y, false);
      W.ev('bossDie', this.x, this.y);
    }
  };

  return {
    World, Boss, BOSS_DEF, CAPS, CAP_ORDER, CAP_CLASSIC, COLORS, MEGA_T, NET_Y,
    COLS, CW, CH, LW, TOP, R, PAD_H, PAD_W, PAD_W_BIG, PAD_BOTTOM, STEP, MIN_ANG, PAD_ANG, ENEMY_R, SHOT_R, CAP_W, CAP_H,
    EXTRA_FIRST, EXTRA_EVERY, speeds, silverHp, mulberry, clamp
  };
})();
