'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * ПИНГ-ПОНГ · движок без DOM: физика мяча и ракеток, правила счёта и подачи, ИИ.
 *
 * Поле — в своих единицах: ширина FW = 360 (ось x, «поперёк»), длина FL = 600 (ось y).
 * Сторона 0 (вы / игрок 1) — внизу, у y = FL; сторона 1 (ИИ / игрок 2) — вверху, у y = 0.
 * На экране поле стоит вертикально (телефон) или повёрнуто на 90° (альбом, компьютер) —
 * это забота отрисовки, движок об ориентации не знает.
 *
 * Скорость мяча — как в классическом Pong: вдоль поля он всегда летит со «скоростью розыгрыша»
 * (base: растёт с каждым ударом до предела), а угол удара и закрутка меняют только боковую
 * составляющую. Удар краем ракетки — острый угол и потому быстрый мяч; вдоль поля мяч
 * продвигается всегда, «вечных» боковых траекторий не бывает.
 *
 * Время — фиксированный шаг DT = 1/120 с (одинаково на 60/120/144 Гц). Внутри шага мяч идёт
 * подшагами не длиннее R/2, а ракетку ловит непрерывной проверкой пересечения её лицевой
 * линии — на любой скорости мяч не проскакивает сквозь ракетку.
 * ═════════════════════════════════════════════════════════════════════════ */
const PC = (() => {
  const FW = 360, FL = 600;
  const R = 7;                       // радиус мяча
  const PT = 12;                     // толщина ракетки
  const INSET = 28;                  // от торца поля до тыльной стороны ракетки
  const FACE = [FL - INSET - PT, INSET + PT];   // y лицевой линии ракетки: низ 560, верх 40
  const PW = 84;                     // ширина ракетки
  const DT = 1 / 120;                // шаг физики, с
  const DEG = Math.PI / 180;
  const MAX_ANGLE = 50 * DEG;        // боковая скорость — не больше tan 50° от скорости вдоль поля
  const TAN_MAX = Math.tan(MAX_ANGLE);
  const MAX_BOUNCE = 42 * DEG;       // угол от места удара: край ракетки
  const MIN_ANGLE = 3 * DEG;         // после удара — не строго вдоль поля («вечные» прямые розыгрыши)
  const TAN_MIN = Math.tan(MIN_ANGLE);
  const SERVE_MAX = 30 * DEG;        // предел угла подачи
  const SERVE_POS = 14 * DEG;        // подача с края — по диагонали к центру
  const HIT_TOL = 0.75;              // мяч цепляет скруглённый угол ракетки: +0,75 R к полуширине
  const FRICTION = 0.22;             // доля скорости ракетки, которую мяч получает вбок
  const CURVE_K = 0.0009;            // закрутка на 1 ед/с скорости ракетки
  const MAX_CURVE = 0.5;             // предел закрутки: боковое ускорение до 0,5 × скорость вдоль поля (за полёт — до ~20°)
  const CURVE_TAU = 1.1;             // закрутка затухает за ~1 с
  const SPIN_KICK = 0.3;             // закрученный мяч «соскальзывает» с ракетки: рад на 1 рад/с
  const PV_MAX = 1600;               // скорость ракетки, учитываемая при ударе, ед/с
  const HUMAN_VMAX = 2600;           // предел скорости ракетки человека (палец может «прыгнуть»)
  const FOLLOW_TAU = 0.03;           // ракетка догоняет палец/мышь с запаздыванием ~30 мс
  const KEY_SPEED = 540, KEY_ACC = 5200, KEY_DEC = 9000;   // клавиши: разгон за ~0,1 с
  const SERVE_MIN = 0.35;            // раньше этого подать нельзя (случайный тап после гола)
  const SERVE_AUTO = 3;              // человек не подал — мяч уходит сам
  const POINT_PAUSE = 0.9, BREAK_PAUSE = 2.2;
  /* Ретро: угол — только от того, каким из восьми отрезков ракетки взят мяч, вращения нет,
   * скорость растёт ступенями — после 4-го и 12-го удара (как в первых игровых автоматах). */
  const RETRO_ANGLES = [-42, -30, -18, -5, 5, 18, 30, 42];
  const retroSpeed = (v, rally) => v * (rally >= 12 ? 1.75 : rally >= 4 ? 1.35 : 1);
  /* «Классика» и «3D» — первый Pong: ракетка только ездит, вращения нет, угол зависит лишь от места удара,
   * мяч сам вылетает от середины к принимающему. По уровням соперника: serve — скорость вылета, vmax — предел,
   * skill — мастерство (мягче прежнего: закруткой его не обмануть), slip — добавка к шансу ошибиться. */
  const SIMPLE = [{ serve: 270, vmax: 620, skill: 0, slip: 0.045 }, { serve: 295, vmax: 700, skill: 0.22, slip: 0.025 },
    { serve: 320, vmax: 760, skill: 0.5, slip: 0.012 }, { serve: 345, vmax: 800, skill: 0.88, slip: 0 }];
  const SIMPLE_DUO = { serve: 300, vmax: 760 }, SIMPLE_ACCEL = 0.04, SIMPLE_WAIT = 0.8, SIMPLE_FIRST = 1.4;
  /* Аркада: усиления над серединой поля достаются тому, чей мяч их задел.
   * good — помогает хозяину мяча, иначе мешает сопернику; dur — сколько действует, с. */
  const ITEMS = {
    wide: { icon: '↔', name: 'ШИРОКАЯ РАКЕТКА', dur: 10 }, small: { icon: '→←', name: 'УЗКАЯ РАКЕТКА СОПЕРНИКУ', dur: 9 },
    multi: { icon: '●●●', name: 'ТРИ МЯЧА', dur: 0 }, fire: { icon: '🔥', name: 'ОГНЕННЫЙ УДАР', dur: 0 },
    freeze: { icon: '❄', name: 'ЗАМОРОЗКА СОПЕРНИКА', dur: 5 }, shield: { icon: '🛡', name: 'ЩИТ', dur: 0 }
  };
  const ITEM_R = 17, SHIELD_Y = 9, FIRE_K = 1.4;
  const POWER_SPEED = 150, EXPAND_T = 10, EXPAND_W = 36;

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;

  // детерминированный ГПСЧ (mulberry32): тесты и повторы воспроизводимы
  function rng(seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    let u = 0, v = 0;
    while (u === 0) u = r();
    v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* ── Полёт: вдоль поля — всегда скорость розыгрыша b.base, поперёк — не больше tan(MAX_ANGLE) от неё ──
   * (после удара о угол преграды направление восстанавливается: та же скорость вдоль поля). */
  function limitAngle(b, fallbackDir) {
    const ay = Math.abs(b.vy);
    if (Math.abs(ay - b.base) > 1e-9 * b.base) {
      const sy = b.vy < 0 ? -1 : b.vy > 0 ? 1 : (fallbackDir || 1);
      b.vx = ay > 1e-6 * b.base ? b.vx * (b.base / ay) : (b.vx < 0 ? -1 : 1) * b.base * TAN_MAX;
      b.vy = sy * b.base;
    }
    const lim = b.base * TAN_MAX;
    if (Math.abs(b.vx) <= lim) return false;
    b.vx = (b.vx < 0 ? -1 : 1) * lim;
    return true;
  }
  // задать направление: угол от оси поля (знак — к +x) и сторона по оси y; скорость вдоль поля — b.base
  function setDir(b, theta, dirY) {
    b.vy = (dirY < 0 ? -1 : 1) * b.base;
    b.vx = b.base * Math.tan(clamp(theta, -MAX_ANGLE, MAX_ANGLE));
  }
  // угол полёта мяча от оси поля (знак — в сторону +x)
  const angleOf = b => Math.atan2(b.vx, Math.abs(b.vy));

  /* ═══ Правила счёта и подачи ═══
   * o.points — до скольких очков партия (5 / 11 / 21), o.winBy2 — нужна разница в 2,
   * o.games — побед в партиях для победы в матче (1 / 2 / 3), o.every — подач подряд у одного
   * игрока (2; для партии до 21 — 5). При «больше-меньше» (обе стороны ≥ points − 1, с разницей в 2)
   * подача меняется каждое очко. В следующей партии первым подаёт тот, кто первым принимал.
   * o.survival — выживание: очки стороны 0 копятся без конца, первое очко стороны 1 — конец. */
  class Score {
    constructor(o) {
      this.o = Object.assign({ points: 11, winBy2: true, games: 1, every: 2, survival: false }, o || {});
      this.games = [0, 0];
      this.pts = [0, 0];
      this.done = [];            // счёт сыгранных партий
      this.first = 0;            // первая подача текущей партии
      this.matchFirst = 0;
      this.over = false;
      this.winner = -1;
      this.gameNo = 1;
    }
    begin(first) { this.first = this.matchFirst = first; }
    deuce() {
      const o = this.o;
      return !o.survival && o.winBy2 && this.pts[0] >= o.points - 1 && this.pts[1] >= o.points - 1;
    }
    server() {
      const o = this.o, t = this.pts[0] + this.pts[1], n = Math.max(1, o.every);
      let k;
      if (this.deuce()) {
        const D = 2 * (o.points - 1);
        k = Math.floor(D / n) + (t - D);          // с «больше-меньше» — по очереди
      } else k = Math.floor(t / n);
      return k % 2 === 0 ? this.first : 1 - this.first;
    }
    // подач подряд осталось у текущего подающего (для подсказки «подача 2 из 2»)
    servesLeft() {
      const o = this.o, t = this.pts[0] + this.pts[1], n = Math.max(1, o.every);
      if (this.deuce() || n === 1) return 1;
      return n - (t % n);
    }
    point(side) {
      const o = this.o, res = { game: false, match: false };
      if (this.over) return res;
      this.pts[side]++;
      if (o.survival) {
        if (side === 1) { this.over = true; this.winner = 1; res.game = res.match = true; this.done.push(this.pts.slice()); }
        return res;
      }
      const a = this.pts[side], b = this.pts[1 - side];
      if (a >= o.points && (!o.winBy2 || a - b >= 2)) {
        this.games[side]++;
        this.done.push(this.pts.slice());
        res.game = true;
        if (this.games[side] >= o.games) { this.over = true; this.winner = side; res.match = true; }
      }
      return res;
    }
    nextGame() { this.pts = [0, 0]; this.first = 1 - this.first; this.gameNo++; }
    // «очко до победы в партии / матче» — для подписи «МАТЧБОЛ»
    gamePoint(side) {
      const o = this.o;
      if (o.survival || this.over) return false;
      const a = this.pts[side] + 1, b = this.pts[1 - side];
      return a >= o.points && (!o.winBy2 || a - b >= 2);
    }
    matchPoint(side) { return this.gamePoint(side) && this.games[side] + 1 >= this.o.games; }
  }

  /* ═══ ИИ: уровни и характеры ═══
   * Мастерство 0…1: Новичок 0, Любитель ⅓, Профи ⅔, Мастер 1; промежуточные — для турнира и кампании.
   * react — задержка реакции на удар соперника, с; maxV/acc — скорость и разгон ракетки;
   * err — ошибка прогноза точки встречи (σ, ед.) на дальней дистанции (у ракетки — 30 %);
   * replan — как часто ИИ уточняет прогноз; miss — шанс грубой ошибки на мяч; speedMiss — добавка
   * к ошибкам на предельной скорости; stretch — шанс «не успеть» за мячом, к которому надо далеко
   * и быстро бежать (растёт с трудностью: расстояние / (время × скорость ракетки)); spinAware — насколько учитывает закрутку; wallErr — рост
   * ошибки за каждый отскок от борта в прогнозе; aimSkill — точность «прицела»; fatigue — усталость
   * за удар в розыгрыше (растут ошибка и задержка). */
  const LEVELS = [
    { name: 'Новичок', react: 0.38, maxV: 240, acc: 1300, err: 50, replan: 0.34, miss: 0.03, speedMiss: 0.22, stretch: 0.7, spinAware: 0, wallErr: 0.6, aimSkill: 0.3, fatigue: 0.05 },
    { name: 'Любитель', react: 0.29, maxV: 310, acc: 1900, err: 36, replan: 0.26, miss: 0.016, speedMiss: 0.14, stretch: 0.6, spinAware: 0.4, wallErr: 0.35, aimSkill: 0.55, fatigue: 0.036 },
    { name: 'Профи', react: 0.25, maxV: 330, acc: 2300, err: 24, replan: 0.19, miss: 0.008, speedMiss: 0.09, stretch: 0.5, spinAware: 0.8, wallErr: 0.18, aimSkill: 0.8, fatigue: 0.026 },
    { name: 'Мастер', react: 0.2, maxV: 360, acc: 2700, err: 16, replan: 0.13, miss: 0.005, speedMiss: 0.08, stretch: 0.45, spinAware: 1, wallErr: 0.08, aimSkill: 1, fatigue: 0.018 }
  ];
  /* Характеры: множители к параметрам уровня и манера игры.
   * aim: center — в середину, random — куда придётся, away — в сторону от соперника,
   * smart — просчитывает, куда отскочит мяч, и бьёт подальше от соперника.
   * amp — насколько далеко от центра ракетки целит; spin — доля ударов с закруткой;
   * home — насколько возвращается в центр между ударами; risk — запас на свою неточность при ударе
   * краем (в «сигмах» ошибки прогноза: чем меньше, тем смелее и тем чаще промахи). */
  const CHARS = {
    even:     { name: 'Ровный',    aim: 'random', amp: 0.45, risk: 1.5, spin: 0.15, home: 0.8, react: 1, err: 1, speed: 1, miss: 1 },
    calm:     { name: 'Тихоня',    aim: 'center', amp: 0.25, risk: 2, spin: 0, home: 0.9, react: 1.08, err: 0.95, speed: 0.95, miss: 0.9 },
    wall:     { name: 'Стена',     aim: 'center', amp: 0.2, risk: 2.2, spin: 0.05, home: 1, react: 1, err: 0.78, speed: 1, miss: 0.7 },
    hasty:    { name: 'Торопыга',  aim: 'random', amp: 0.65, risk: 0.5, spin: 0.3, home: 0.5, react: 0.75, err: 1.45, speed: 1.12, miss: 1.35 },
    spinner:  { name: 'Винт',      aim: 'random', amp: 0.4, risk: 1, spin: 0.85, home: 0.75, react: 1, err: 1.02, speed: 1.02, miss: 1.05 },
    attacker: { name: 'Атака',     aim: 'away', amp: 0.72, risk: 0.6, spin: 0.4, home: 0.45, react: 0.95, err: 1.1, speed: 1.05, miss: 1.2 },
    sniper:   { name: 'Снайпер',   aim: 'smart', amp: 0.85, risk: 1.1, spin: 0.15, home: 0.85, react: 1.02, err: 0.85, speed: 0.95, miss: 0.95 },
    master:   { name: 'Мастер',    aim: 'smart', amp: 0.8, risk: 1.8, spin: 0.55, home: 0.85, react: 0.95, err: 0.9, speed: 1, miss: 0.9 }
  };
  function aiParams(skill, charId) {
    const s = clamp(+skill || 0, 0, 1) * 3, i = Math.min(2, Math.floor(s)), f = s - i;
    const A = LEVELS[i], B = LEVELS[i + 1], P = {};
    for (const k in A) if (typeof A[k] === 'number') P[k] = lerp(A[k], B[k], f);
    const C = CHARS[charId] || CHARS.even;
    P.react *= C.react; P.err *= C.err; P.maxV *= C.speed; P.acc *= C.speed;
    P.miss *= C.miss; P.speedMiss *= C.miss; P.stretch *= C.miss;
    P.aim = C.aim; P.amp = C.amp; P.spin = C.spin; P.home = C.home; P.risk = C.risk;
    P.skill = s / 3; P.char = CHARS[charId] ? charId : 'even';
    return P;
  }

  /* ═══ Объекты ═══ */
  class Ball {
    constructor(id) {
      this.id = id; this.x = FW / 2; this.y = FL / 2; this.vx = 0; this.vy = 0;
      this.base = 0;             // скорость розыгрыша — вдоль поля, ед/с
      this.curve = 0;            // закрутка: боковое ускорение = curve × vy (зеркалится при отскоках)
      this.px = this.x; this.py = this.y;
      this.active = true; this.held = -1;   // held — у чьей ракетки лежит (подача)
      this.owner = -1;           // кто ударил последним
      this.hits = 0;             // ударов ракеткой этим мячом
    }
    get speed() { return this.base; }
  }
  class Paddle {
    constructor(side, w) {
      this.side = side; this.w = w; this.baseW = w;
      this.x = FW / 2; this.px = this.x; this.v = 0; this.vel = 0;
      this.tx = FW / 2;          // цель (палец, мышь, ИИ)
      this.ctl = 'target';       // target | keys | ai
      this.keyDir = 0; this.keySpeed = KEY_SPEED;
      this.maxV = 600; this.acc = 4000;   // для ИИ
    }
    get face() { return FACE[this.side]; }
    // прямоугольник ракетки по y
    get y0() { return this.side === 0 ? FACE[0] : INSET; }
    get y1() { return this.side === 0 ? FACE[0] + PT : FACE[1]; }
  }
  const mkStats = () => ({ points: 0, hits: 0, aces: 0, maxHit: 0, serves: 0, servePts: 0, curveWins: 0, bricks: 0 });

  /* ═══ Мир: партия/матч ═══ */
  class World {
    /* o.rules — правила (см. Score); o.sides — [{kind:'human'|'ai', skill, char, w}, …];
     * o.serveSpeed / o.vmax / o.accel — скорость подачи, предел, прирост за удар (доля);
     * o.obstacles — [{cx, cy, w, h, type:'solid'|'brick', color}] (кампания); o.powerups — бонусы;
     * o.seed — зерно ГПСЧ; o.firstServer — кто подаёт первым (иначе жребий). */
    constructor(o) {
      o = o || {};
      this.o = o;
      this.seed = o.seed == null ? (Math.random() * 4294967296) >>> 0 : o.seed >>> 0;
      this.rng = rng(this.seed);
      this.score = new Score(o.rules);
      this.serveSpeed = o.serveSpeed || 330;
      this.vmax = o.vmax || 800;
      this.accel = o.accel == null ? (o.simple ? SIMPLE_ACCEL : 0.045) : o.accel;
      const sides = o.sides || [{ kind: 'human' }, { kind: 'ai', skill: 0.5 }];
      this.sides = sides;
      this.pads = [0, 1].map(s => new Paddle(s, (sides[s] && sides[s].w) || PW));
      this.ai = [0, 1].map(s => sides[s] && sides[s].kind === 'ai' ? new AI(this, s, aiParams(sides[s].skill, sides[s].char)) : null);
      for (const ai of this.ai) if (ai) ai.P.miss += sides[ai.s].slip || 0;
      this.obs = (o.obstacles || []).map((c, i) => ({
        i, x0: c.cx - c.w / 2, x1: c.cx + c.w / 2, y0: c.cy - c.h / 2, y1: c.cy + c.h / 2,
        type: c.type === 'brick' ? 'brick' : 'solid', color: c.color || '#ff5d7d', alive: true
      }));
      this.powerOn = !!o.powerups;
      this.retro = !!o.retro; this.simple = !!o.simple; this.selfServe = this.retro || this.simple; this.arcade = !!o.arcade;
      this.items = []; this.itemT = 2;
      this.fx = [0, 1].map(() => ({ wide: 0, small: 0, freeze: 0, shield: false, fire: false }));
      this.balls = []; this.powerups = []; this.events = [];
      this.expand = [];
      this.t = 0; this.phaseT = 0; this.phase = 'serve';
      this.rally = 0; this.longest = 0; this.maxSpeed = 0;
      this.nextId = 1;
      this.stats = [mkStats(), mkStats()];
      this.pt = null;
      this.lastPoint = null;
      this.gameJustEnded = false;
      this.noHitT = 0;
      const first = o.firstServer === 0 || o.firstServer === 1 ? o.firstServer : (this.rng() < 0.5 ? 0 : 1);
      this.score.begin(first);
      this.beginServe();
    }

    emit(...e) { this.events.push(e); }
    drain() { const e = this.events; this.events = []; return e; }
    isHuman(s) { return !this.ai[s]; }
    get server() { return this.pt ? this.pt.server : this.score.server(); }

    /* ── Ввод человека ── */
    setTarget(side, x) {
      const p = this.pads[side];
      if (this.ai[side]) return;
      p.ctl = 'target'; p.tx = clamp(x, p.w / 2, FW - p.w / 2);
    }
    setKeys(side, dir, speedK) {
      const p = this.pads[side];
      if (this.ai[side]) return;
      p.keySpeed = KEY_SPEED * (speedK || 1);
      if (dir) {
        // переход с пальца/мыши на клавиши: скорость «догоняния» не превращается в инерцию
        if (p.ctl !== 'keys') p.v = this.simple ? 0 : clamp(p.vel, -p.keySpeed, p.keySpeed);
        p.ctl = 'keys'; p.keyDir = dir;
      } else p.keyDir = 0;
    }
    requestServe(side) {
      if (this.phase !== 'serve' || this.pt.server !== side || this.ai[side] || this.selfServe) return false;
      if (this.phaseT < SERVE_MIN) return false;
      this.launch(side);
      return true;
    }
    setAI(side, skill, charId) {
      if (!this.ai[side]) return;
      this.ai[side].P = aiParams(skill, charId);
      const p = this.pads[side];
      p.maxV = this.ai[side].P.maxV; p.acc = this.ai[side].P.acc;
    }

    /* ── Подача: мяч лежит у ракетки подающего ── */
    beginServe() {
      const s = this.score.server();
      this.phase = 'serve'; this.phaseT = 0;
      this.rally = 0; this.noHitT = 0;
      const b = new Ball(this.nextId++);
      b.held = s;
      this.balls = [b];
      this.placeHeld(b);
      b.px = b.x; b.py = b.y;
      this.pt = { server: s, recvTouched: false, rally: 0, lastHitter: -1, lastCurve: 0, lastSpeed: 0, t0: this.t };
      this.stats[s].serves++;
      for (const ai of this.ai) if (ai) ai.onServe();
      this.emit('serve', s);
    }
    placeHeld(b) {
      if (this.selfServe) { b.x = FW / 2; b.y = FL / 2; b.vx = b.vy = 0; return; }
      const p = this.pads[b.held];
      b.x = p.x;
      b.y = b.held === 0 ? FACE[0] - R - 0.5 : FACE[1] + R + 0.5;
      b.vx = 0; b.vy = 0;
    }
    // ретро, «Классика» и «3D»: мяч сам вылетает от середины к принимающему
    launchSelf() {
      const s = this.pt.server, b = this.balls[0], r = this.rng;
      if (this.simple) {                                       // точно с середины и полого — первый мяч всегда берётся
        b.held = -1; b.base = this.serveSpeed; b.x = FW / 2;
        setDir(b, (r() < 0.5 ? -1 : 1) * (5 + 15 * r()) * DEG, s === 0 ? -1 : 1);
        this.phase = 'rally'; this.phaseT = 0; this.rally = 0;
        this.emit('launch', s, b.base, 0);
        return;
      }
      b.held = -1; b.base = this.serveSpeed; b.y = FL / 2; b.x = 60 + r() * (FW - 120);
      setDir(b, (r() < 0.5 ? -1 : 1) * (6 + 22 * r()) * DEG, s === 0 ? -1 : 1);
      this.phase = 'rally'; this.phaseT = 0; this.rally = 0;
      this.emit('launch', s, b.base, 0);
    }
    // подача: направление — от места подающего (с края — по диагонали к центру) и движения ракетки
    launch(side) {
      if (this.phase !== 'serve' || this.pt.server !== side || this.selfServe) return;
      const b = this.balls[0], p = this.pads[side], dir = side === 0 ? -1 : 1;
      const pos = clamp((p.x - FW / 2) / Math.max(1, FW / 2 - p.w / 2), -1, 1);
      const pv = clamp(p.vel, -PV_MAX, PV_MAX);
      const sp = this.serveSpeed;
      b.base = sp;
      const lim = sp * Math.tan(SERVE_MAX), min = sp * TAN_MIN;
      let vx = clamp(sp * Math.tan(-pos * SERVE_POS) + pv * FRICTION, -lim, lim);
      if (Math.abs(vx) < min) vx = (vx < 0 || (vx === 0 && this.rng() < 0.5)) ? -min : min;
      b.vx = vx; b.vy = dir * sp;
      // закрутка против движения ракетки: мяч уходит в сторону движения и дугой загибается обратно
      b.curve = clamp(-dir * pv * CURVE_K * 0.7, -MAX_CURVE * 0.7, MAX_CURVE * 0.7);
      b.held = -1; b.owner = side;
      this.phase = 'rally'; this.phaseT = 0;
      this.rally = 1; this.pt.rally = 1; this.pt.lastHitter = side;
      if (this.longest < 1) this.longest = 1;
      this.pt.lastCurve = b.curve; this.pt.lastSpeed = sp;
      this.emit('launch', side, sp, b.curve);
    }

    /* ── Один шаг DT ── */
    step() {
      const dt = DT;
      this.t += dt; this.phaseT += dt;
      for (const ai of this.ai) if (ai) ai.update(dt);
      for (const p of this.pads) { p.px = p.x; this.movePaddle(p, dt); }
      for (const b of this.balls) { b.px = b.x; b.py = b.y; }
      for (const pu of this.powerups) { pu.px = pu.x; pu.py = pu.y; }
      if (this.expand.length) this.tickExpand(dt);
      if (this.arcade) this.tickFx(dt);

      if (this.phase === 'serve') {
        const b = this.balls[0];
        this.placeHeld(b);
        if (this.selfServe) { if (this.phaseT >= (this.retro ? 0.9 : this.t < SIMPLE_FIRST + 0.1 ? SIMPLE_FIRST : SIMPLE_WAIT)) this.launchSelf(); }
        else if (!this.ai[b.held] && this.phaseT >= SERVE_AUTO) this.launch(b.held);
      } else if (this.phase === 'rally') {
        this.noHitT += dt;
        if (this.arcade) this.tickItems(dt);
        for (const b of this.balls) if (b.active) this.stepBall(b, dt);
        this.balls = this.balls.filter(b => b.active || b.held >= 0);
        if (this.powerups.length) this.stepPowerups(dt);
        // мяч 8 с мечется без ракеток (между преградами) — новый пологий угол выводит его из «ловушки»
        if (this.noHitT > 8) {
          this.noHitT = 0;
          for (const b of this.balls) setDir(b, (b.vx < 0 ? -1 : 1) * (4 + 21 * this.rng()) * DEG, b.vy);
        }
        if (this.phase === 'rally' && !this.balls.length) { this.phase = 'point'; this.phaseT = 0; }
      } else if (this.phase === 'point') {
        if (this.phaseT >= POINT_PAUSE) {
          if (this.score.over) { this.phase = 'end'; this.phaseT = 0; this.emit('end', this.score.winner); }
          else if (this.gameJustEnded) { this.phase = 'break'; this.phaseT = 0; }
          else this.beginServe();
        }
      } else if (this.phase === 'break') {
        if (this.phaseT >= BREAK_PAUSE) {
          this.gameJustEnded = false;
          this.score.nextGame();
          this.emit('newgame', this.score.gameNo);
          this.beginServe();
        }
      }
    }

    /* ── Аркада: усиления ── */
    tickItems(dt) {
      this.itemT -= dt;
      if (this.itemT <= 0 && this.items.length < 2) {
        this.itemT = 3.5 + 3 * this.rng();
        const kinds = Object.keys(ITEMS).filter(k => k !== 'multi' || this.balls.length < 2), type = kinds[Math.floor(this.rng() * kinds.length)];
        const it = { type, x: 40 + this.rng() * (FW - 80), y: FL / 2 + (this.rng() * 2 - 1) * 105, t: 0 };
        if (this.items.every(o => Math.hypot(o.x - it.x, o.y - it.y) > 60)) { this.items.push(it); this.emit('itemNew', type, it.x, it.y); }
      }
      for (const it of this.items) {
        it.t += dt;
        const b = this.balls.find(q => q.active && q.owner >= 0 && Math.hypot(q.x - it.x, q.y - it.y) < ITEM_R + R);
        if (b) { it.t = 99; this.applyItem(it, b); }
      }
      this.items = this.items.filter(it => it.t < 11);
    }
    applyItem(it, b) {
      const s = b.owner, me = this.fx[s], opp = this.fx[1 - s], T = ITEMS[it.type].dur;
      if (it.type === 'wide') me.wide = T;
      else if (it.type === 'small') opp.small = T;
      else if (it.type === 'freeze') opp.freeze = T;
      else if (it.type === 'shield') me.shield = true;
      else if (it.type === 'fire') me.fire = true;
      else for (const a of [-16, 16]) {
        const nb = new Ball(this.nextId++);
        nb.x = nb.px = b.x; nb.y = nb.py = b.y; nb.base = b.base; nb.owner = s; nb.hits = b.hits;
        setDir(nb, angleOf(b) + a * DEG, b.vy);
        this.balls.push(nb);
      }
      this.emit('item', it.type, it.x, it.y, s);
    }
    tickFx(dt) {
      for (const p of this.pads) {
        const f = this.fx[p.side];
        for (const k of ['wide', 'small', 'freeze']) if (f[k] > 0) f[k] = Math.max(0, f[k] - dt);
        const w = p.baseW * (f.wide > 0 ? 1.45 : 1) * (f.small > 0 ? 0.64 : 1);
        p.w += clamp(w - p.w, -120 * dt, 120 * dt);
      }
    }

    movePaddle(p, dt) {
      const x0 = p.x, ice = this.arcade && this.fx[p.side].freeze > 0;   // заморозка — ракетка еле ползёт
      if (p.ctl === 'keys') {
        const want = p.keyDir * p.keySpeed * (ice ? 0.4 : 1);
        const a = (p.keyDir && Math.sign(want) === Math.sign(p.v || want) ? KEY_ACC : KEY_DEC) * dt;
        p.v += clamp(want - p.v, -a, a);
        p.x += p.v * dt;
        p.tx = p.x;
      } else if (p.ctl === 'ai') {
        const d = p.tx - p.x;
        // разгон и торможение «к точке»: скорость, с которой ещё можно остановиться у цели
        const stopV = Math.sqrt(2 * p.acc * Math.abs(d) * 0.9);
        const want = Math.sign(d) * Math.min(p.maxV * (ice ? 0.45 : 1), stopV);
        const a = p.acc * dt;
        p.v += clamp(want - p.v, -a, a);
        if (Math.abs(d) <= Math.abs(p.v) * dt && Math.sign(p.v) === Math.sign(d)) { p.x = p.tx; p.v = 0; }
        else p.x += p.v * dt;
      } else if (this.simple) {
        // ракетка стоит ровно там, куда её привёл палец или мышь: ни запаздывания, ни сглаживания
        p.px = p.x = p.tx;
        p.v = clamp((p.x - x0) / dt, -HUMAN_VMAX, HUMAN_VMAX);
      } else {
        const vm = ice ? 260 : HUMAN_VMAX, v = clamp((p.tx - p.x) / FOLLOW_TAU, -vm, vm);
        p.x += v * dt;
        if (Math.abs(p.tx - p.x) < 0.05) p.x = p.tx;
        p.v = v;
      }
      const lo = p.w / 2, hi = FW - p.w / 2;
      if (p.x < lo) { p.x = lo; if (p.v < 0) p.v = 0; } else if (p.x > hi) { p.x = hi; if (p.v > 0) p.v = 0; }
      p.vel = (p.x - x0) / dt;   // фактическая скорость — для закрутки
    }

    stepBall(b, dt) {
      const n = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vy) * dt / (R * 0.5)));
      const h = dt / n;
      for (let i = 0; i < n && b.active; i++) this.subStep(b, h);
    }

    // подшаг мяча: закрутка → ракетки (непрерывно) → борта → преграды → гол
    subStep(b, h) {
      if (b.curve) curveStep(b, h);
      const x0 = b.x, y0 = b.y;
      let x1 = x0 + b.vx * h, y1 = y0 + b.vy * h;
      // ракетки: пересекла ли передняя точка мяча лицевую линию ракетки на этом подшаге
      for (let s = 0; s < 2; s++) {
        const p = this.pads[s], face = FACE[s];
        let l0, l1;
        if (s === 0) { if (b.vy <= 0) continue; l0 = y0 + R; l1 = y1 + R; if (!(l0 <= face + 1e-7 && l1 > face)) continue; }
        else { if (b.vy >= 0) continue; l0 = y0 - R; l1 = y1 - R; if (!(l0 >= face - 1e-7 && l1 < face)) continue; }
        const t = (face - l0) / (l1 - l0);
        const bx = x0 + (x1 - x0) * t;
        if (Math.abs(bx - p.x) <= p.w / 2 + R * HIT_TOL) {
          b.x = clamp(bx, R, FW - R);
          b.y = s === 0 ? face - R - 0.01 : face + R + 0.01;
          this.hitBall(b, p);
          return;
        }
      }
      // борта: зеркальное отражение (закрутка тоже «отражается» и слабеет)
      if (x1 < R) { x1 = 2 * R - x1; b.vx = Math.abs(b.vx); b.curve = -b.curve * 0.6; this.emit('wall', R, y1); }
      else if (x1 > FW - R) { x1 = 2 * (FW - R) - x1; b.vx = -Math.abs(b.vx); b.curve = -b.curve * 0.6; this.emit('wall', FW - R, y1); }
      b.x = x1; b.y = y1;
      for (const o of this.obs) {
        if (!o.alive) continue;
        if (collideRect(b, o, x0, y0)) {
          limitAngle(b, b.owner === 0 ? -1 : 1);
          if (o.type === 'brick') this.breakBrick(o, b);
          else this.emit('obstacle', o.i, b.x, b.y);
        }
      }
      // щит за ракеткой отбивает один мяч
      if (this.arcade && (b.vy > 0 ? b.y + R > FL - SHIELD_Y : b.y - R < SHIELD_Y)) {
        const s = b.vy > 0 ? 0 : 1;
        if (this.fx[s].shield) {
          this.fx[s].shield = false;
          b.y = s === 0 ? FL - SHIELD_Y - R : SHIELD_Y + R; b.vy = -b.vy; b.curve = 0; b.owner = s;
          this.pt.lastHitter = s; b.hits++;
          this.emit('shield', s, b.x, b.y);
          return;
        }
      }
      // гол: мяч целиком за торцом
      if (b.y - R > FL) this.pointTo(1, b);
      else if (b.y + R < 0) this.pointTo(0, b);
    }

    hitBall(b, p) {
      const s = p.side, dir = s === 0 ? -1 : 1;
      const half = p.w / 2 + R * HIT_TOL;
      const off = clamp((b.x - p.x) / half, -1, 1);
      const inSp = b.base;
      const cold = b.fire ? inSp / FIRE_K : inSp;                    // огненный мяч после ответа остывает
      let sp = Math.min(this.vmax, cold * (1 + this.accel));
      b.fire = false;
      if (this.arcade && this.fx[s].fire) { this.fx[s].fire = false; b.fire = true; sp *= FIRE_K; }
      if (this.retro) sp = retroSpeed(this.serveSpeed, this.rally + 1);
      const pv = this.selfServe ? 0 : clamp(p.vel, -PV_MAX, PV_MAX);
      // закрученный мяч «соскальзывает» с ракетки вбок — в сторону, обратную изгибу его траектории
      const kick = clamp(dir * b.curve * SPIN_KICK, -8 * DEG, 8 * DEG);
      b.base = sp;
      const lim = sp * TAN_MAX, min = sp * TAN_MIN;
      // угол — от места удара; движение ракетки добавляет боковую скорость (трение)
      let vx = clamp(sp * Math.tan(off * MAX_BOUNCE + kick) + pv * FRICTION, -lim, lim);
      if (Math.abs(vx) < min) vx = (vx < 0 || (vx === 0 && (off < 0 || (off === 0 && this.rng() < 0.5)))) ? -min : min;
      if (this.retro) vx = sp * Math.tan(RETRO_ANGLES[clamp(Math.floor((off + 1) * 4), 0, 7)] * DEG);
      b.vx = vx; b.vy = dir * sp;
      // закрутка от движения ракетки: мяч уходит в сторону движения и дугой загибается обратно
      b.curve = clamp(-dir * pv * CURVE_K, -MAX_CURVE, MAX_CURVE);
      b.owner = s; b.hits++;
      this.noHitT = 0;
      this.rally++;
      const pt = this.pt;
      pt.rally = this.rally; pt.lastHitter = s; pt.lastCurve = b.curve; pt.lastSpeed = sp;
      if (s !== pt.server) pt.recvTouched = true;
      if (this.rally > this.longest) this.longest = this.rally;
      const st = this.stats[s];
      st.hits++;
      if (inSp > st.maxHit) st.maxHit = inSp;     // самый быстрый отбитый мяч
      if (sp > this.maxSpeed) this.maxSpeed = sp;
      this.emit('hit', s, sp, b.curve, off, b.x, b.y, inSp, b.vx, b.vy);
    }

    breakBrick(o, b) {
      o.alive = false;
      if (b.owner >= 0) this.stats[b.owner].bricks++;
      const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2;
      this.emit('brick', o.i, cx, cy, o.color, b.owner);
      if (this.powerOn && this.rng() < 0.2) {
        const type = this.rng() < 0.5 ? 'expand' : 'multi';
        this.powerups.push({ x: cx, y: cy, px: cx, py: cy, type, alive: true });
        this.emit('powerSpawn', type, cx, cy);
      }
    }

    stepPowerups(dt) {
      const p = this.pads[0];
      for (const u of this.powerups) {
        u.y += POWER_SPEED * dt;
        if (u.y + 12 >= p.y0 && u.y - 12 <= p.y1 && Math.abs(u.x - p.x) <= p.w / 2 + 12) {
          u.alive = false; this.applyPower(u.type, u.x, u.y);
        } else if (u.y > FL + 20) u.alive = false;
      }
      this.powerups = this.powerups.filter(u => u.alive);
    }
    applyPower(type, x, y) {
      if (type === 'expand') {
        const p = this.pads[0];
        if (p.w < p.baseW + EXPAND_W * 2) { p.w += EXPAND_W; this.expand.push(EXPAND_T); }
        else this.expand[this.expand.length - 1] = EXPAND_T;   // предел ширины — продлеваем
      } else {
        const src = this.balls.find(b => b.active && b.held < 0);
        if (src && this.balls.length < 5) {
          for (const a of [-15, 15]) {
            const nb = new Ball(this.nextId++);
            nb.x = src.x; nb.y = src.y; nb.px = src.x; nb.py = src.y;
            nb.base = src.base; nb.owner = src.owner; nb.hits = src.hits;
            setDir(nb, angleOf(src) + a * DEG, src.vy);
            this.balls.push(nb);
          }
        }
      }
      this.emit('power', type, x, y);
    }
    tickExpand(dt) {
      const p = this.pads[0];
      for (let i = 0; i < this.expand.length; i++) this.expand[i] -= dt;
      while (this.expand.length && this.expand[0] <= 0) {
        this.expand.shift();
        p.w = Math.max(p.baseW, p.w - EXPAND_W);
        p.x = clamp(p.x, p.w / 2, FW - p.w / 2);
        this.emit('expandEnd');
      }
    }

    pointTo(w, b) {
      b.active = false;
      if (this.score.over) return;
      const pt = this.pt;
      const ace = pt.server === w && !pt.recvTouched && pt.lastHitter === w;
      const curveWin = pt.lastHitter === w && Math.abs(pt.lastCurve) >= MAX_CURVE * 0.6;
      const st = this.stats[w];
      st.points++;
      if (ace) st.aces++;
      if (pt.server === w) st.servePts++;
      if (curveWin) st.curveWins++;
      const before = this.score.pts.slice();
      const res = this.score.point(w);
      const info = { ace, curveWin, rally: pt.rally, server: pt.server, before, after: this.score.pts.slice(),
        game: res.game, match: res.match, speed: pt.lastSpeed, dur: this.t - pt.t0 };
      this.lastPoint = info;
      this.emit('point', w, info);
      if (res.game) {
        this.gameJustEnded = !res.match;
        this.emit('game', w, this.score.done[this.score.done.length - 1].slice(), res.match);
        // партия окончена — остальные мячи (мультимяч) убираем
        for (const o of this.balls) o.active = false;
        this.powerups = []; this.items = [];
      }
      if (res.match) this.emit('match', w);
      // новый розыгрыш внутри мультимяча: счёт ударов заново
      pt.recvTouched = false; pt.lastHitter = -1;
    }

    // прогноз: где мяч пересечёт лицевую линию стороны side (без ракеток, с бортами и преградами)
    predict(b, side, spinK, maxT) {
      const sim = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, base: b.base || Math.abs(b.vy), curve: b.curve * (spinK == null ? 1 : spinK) };
      const face = FACE[side], lim = maxT || 6;
      let t = 0, bounces = 0;
      const h0 = DT;
      while (t < lim) {
        const n = Math.max(1, Math.ceil(Math.hypot(sim.vx, sim.vy) * h0 / (R * 0.5)));
        const h = h0 / n;
        for (let i = 0; i < n; i++) {
          if (sim.curve) curveStep(sim, h);
          const x0 = sim.x, y0 = sim.y;
          let x1 = x0 + sim.vx * h, y1 = y0 + sim.vy * h;
          const l0 = side === 0 ? y0 + R : y0 - R, l1 = side === 0 ? y1 + R : y1 - R;
          if (side === 0 ? (sim.vy > 0 && l0 <= face && l1 > face) : (sim.vy < 0 && l0 >= face && l1 < face)) {
            const k = (face - l0) / (l1 - l0);
            return { x: x0 + (x1 - x0) * k, t: t + h * k, bounces };
          }
          if (x1 < R) { x1 = 2 * R - x1; sim.vx = Math.abs(sim.vx); sim.curve = -sim.curve * 0.6; bounces++; }
          else if (x1 > FW - R) { x1 = 2 * (FW - R) - x1; sim.vx = -Math.abs(sim.vx); sim.curve = -sim.curve * 0.6; bounces++; }
          sim.x = x1; sim.y = y1;
          for (const o of this.obs) if (o.alive && collideRect(sim, o, x0, y0)) { limitAngle(sim); bounces++; }
          t += h;
          if (sim.y < -40 || sim.y > FL + 40) return { x: sim.x, t, bounces, lost: true };
        }
      }
      return { x: sim.x, t, bounces, lost: true };
    }

    // для тестов: мяч в игре с заданным полётом
    injectBall(o) {
      const b = new Ball(this.nextId++);
      Object.assign(b, { x: o.x, y: o.y, vx: o.vx, vy: o.vy, base: Math.abs(o.vy), curve: o.curve || 0, owner: o.owner == null ? -1 : o.owner, held: -1 });
      b.px = b.x; b.py = b.y;
      this.balls = [b];
      this.phase = 'rally'; this.phaseT = 0; this.noHitT = 0;
      this.rally = 1;
      this.pt = { server: o.owner == null ? 0 : o.owner, recvTouched: false, rally: 1, lastHitter: b.owner, lastCurve: b.curve, lastSpeed: b.base, t0: this.t };
      return b;
    }
  }

  // закрутка: боковое ускорение (эффект Магнуса), скорость вдоль поля не меняется; закрутка затухает
  function curveStep(b, h) {
    b.vx += b.curve * b.vy * h;
    b.curve *= Math.exp(-h / CURVE_TAU);
    if (Math.abs(b.curve) < 1e-3) b.curve = 0;
    if (limitAngle(b)) b.curve = 0;      // упёрлись в предельный угол — изгиб прекращается
  }
  // мяч и прямоугольник преграды: выталкивание по нормали и отражение
  function collideRect(b, o, px, py) {
    const cx = clamp(b.x, o.x0, o.x1), cy = clamp(b.y, o.y0, o.y1);
    let dx = b.x - cx, dy = b.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R * R) return false;
    let nx, ny, push;
    if (d2 > 1e-12) {
      const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; push = R - d;
    } else {
      // центр мяча внутри (подшаги ≤ R/2 — не должно случаться): по прошлой позиции
      const l = px - o.x0, r = o.x1 - px, t = py - o.y0, bt = o.y1 - py;
      const m = Math.min(Math.abs(l), Math.abs(r), Math.abs(t), Math.abs(bt));
      if (m === Math.abs(t)) { nx = 0; ny = -1; push = b.y - o.y0 + R; }
      else if (m === Math.abs(bt)) { nx = 0; ny = 1; push = o.y1 - b.y + R; }
      else if (m === Math.abs(l)) { nx = -1; ny = 0; push = b.x - o.x0 + R; }
      else { nx = 1; ny = 0; push = o.x1 - b.x + R; }
    }
    b.x += nx * (push + 0.01); b.y += ny * (push + 0.01);
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny;
      b.curve = -b.curve * 0.6;
    }
    return true;
  }

  /* ═══ Прямой полёт (без закрутки и преград): где мяч пересечёт линию y — с отскоками от бортов ═══ */
  function xAt(b, y) {
    if (!b.vy) return b.x;
    const span = FW - 2 * R, t = (y - b.y) / b.vy;
    let u = (b.x + b.vx * t - R) % (2 * span);
    if (u < 0) u += 2 * span;
    return R + (u > span ? 2 * span - u : u);
  }
  /* ═══ «3D»: высота мяча — только для показа, на игру не влияет ═══
   * Мяч идёт дугой от ракетки через сетку, стучит о половину принимающего и подскакивает к его ракетке.
   * Всё считается от пройденного пути, поэтому дуга одинакова при любой скорости. Метры, 0 — крышка стола. */
  const ARC = { face: 0.085, r: 0.02, up: 0.18, hop: 0.07, land: 0.74 };
  const RUN = FACE[0] - FACE[1] - 2 * R;                       // путь центра мяча от ракетки до ракетки
  // доля пути от ракетки до ракетки: 0 — удар, 1 — встреча, больше 1 — мяч ушёл за ракетку
  const progress = b => (b.vy < 0 ? FACE[0] - R - b.y : b.y - FACE[1] - R) / RUN;
  const landY = b => b.vy < 0 ? FACE[0] - R - ARC.land * RUN : FACE[1] + R + ARC.land * RUN;   // где мяч стукнет о стол
  function height(b) {
    const u = b.held >= 0 ? 0.5 : progress(b), q = ARC.land;
    if (u < q) { const s = Math.max(0, u) / q; return ARC.face * (1 - s) + ARC.r * s + 4 * ARC.up * s * (1 - s); }
    const s = (u - q) / (1 - q);
    return s <= 1 ? ARC.r * (1 - s) + ARC.face * s + 4 * ARC.hop * s * (1 - s) : ARC.face - 0.22 * (s - 1) - 0.5 * (s - 1) * (s - 1);
  }

  /* ═══ ИИ-игрок ═══ */
  class AI {
    constructor(world, side, P) {
      this.w = world; this.s = side; this.P = P;
      const p = world.pads[side];
      p.ctl = 'ai'; p.maxV = P.maxV; p.acc = P.acc;
      this.key = -1; this.reactT = 0; this.plan = null; this.replanT = 0;
      this.z = 0; this.whiff = 0; this.slow = 1; this.errX = 0; this.off = 0; this.aimed = false; this.dash = 0;
      this.serve = null;
    }
    get r() { return this.w.rng; }
    onServe() { this.serve = null; this.key = -1; this.plan = null; }
    home() {
      const p = this.w.pads[this.s];
      return FW / 2 + (p.x - FW / 2) * (1 - this.P.home);
    }
    update(dt) {
      const W = this.w, p = W.pads[this.s], P = this.P;
      p.ctl = 'ai'; p.maxV = P.maxV; p.acc = P.acc;
      if (W.phase === 'serve') {
        if (W.simple) { p.tx = FW / 2; return; }
        if (W.pt.server === this.s) this.doServe();
        else p.tx = lerp(FW / 2, W.pads[1 - this.s].x, 0.25);   // принимает: чуть смещается к подающему
        return;
      }
      if (W.phase !== 'rally') { p.tx = FW / 2; return; }
      // мяч, который прилетит к нам раньше всех
      const face = FACE[this.s];
      let best = null, bestT = Infinity;
      for (const b of W.balls) {
        if (!b.active || b.held >= 0) continue;
        const toward = this.s === 0 ? b.vy > 0 : b.vy < 0;
        if (!toward) continue;
        const lead = this.s === 0 ? b.y + R : b.y - R;
        if (this.s === 0 ? lead > face : lead < face) continue;   // уже за линией ракетки
        const t = Math.abs(face - lead) / Math.max(1, Math.abs(b.vy));
        if (t < bestT) { bestT = t; best = b; }
      }
      if (!best) {
        // мяч летит от нас: возвращаемся к «дому» спокойнее, чем бежим к мячу
        this.key = -1;
        p.maxV = P.maxV * 0.7;
        p.tx = this.home();
        return;
      }
      const key = best.id * 4096 + best.hits;
      if (key !== this.key) {
        // новый входящий мяч: заметить не сразу; ошибка прогноза — одна на мяч (без дрожи)
        this.key = key;
        const fat = this.fatigue();
        this.reactT = P.react * (1 + 0.6 * fat) * (0.85 + 0.3 * this.r());
        this.z = gauss(this.r);
        // трудность мяча: сколько бежать и сколько на это времени — далёкий быстрый мяч ИИ может «не успеть»
        const tru = W.predict(best, this.s, 1, 4), half = p.w / 2 + R * HIT_TOL;
        const need = Math.max(0, Math.abs(tru.x - p.x) - half * 0.5);
        const stretch = need / (Math.max(0.05, tru.t - this.reactT) * P.maxV);
        const st = clamp((stretch - 0.3) / 0.7, 0, 1);
        this.slow = this.r() < P.stretch * st * st * (3 - 2 * st) ? 0.5 + 0.3 * this.r() : 1;   // бежит, но медленнее нужного
        this.whiff = this.r() < this.missChance(best, fat) ? (this.r() < 0.5 ? -1 : 1) * (0.25 + 0.75 * this.r()) : 0;
        this.plan = null; this.replanT = 0; this.aimed = false; this.off = 0; this.dash = 0;
      }
      p.maxV = P.maxV * this.slow;
      if (this.reactT > 0) { this.reactT -= dt; return; }       // ещё не среагировал — двигается как двигался
      this.replanT -= dt;
      if (!this.plan || this.replanT <= 0) {
        const pr = W.predict(best, this.s, P.spinAware);
        this.plan = pr;
        this.replanT = P.replan * (0.8 + 0.4 * this.r());
        const sp = best.speed, fat = this.fatigue();
        // ошибка прогноза: тем меньше, чем ближе мяч; больше — на скорости, после бортов и от усталости
        // закрученный мяч путает того, кто закрутку не читает
        const spinConf = 1 + 1.4 * (1 - P.spinAware) * Math.min(1, Math.abs(best.curve) / MAX_CURVE);
        const sigma = P.err * (0.3 + 0.7 * Math.min(1, pr.t / 1.1)) * (1 + pr.bounces * P.wallErr) *
          (1 + 1.5 * fat) * (1 + Math.max(0, sp - 480) / 600) * spinConf;
        this.errX = this.z * sigma;
        this.sigma = sigma;
      }
      const left = Math.max(0, bestT);          // до встречи, с (по прямой — для решений «в последний момент»)
      if (!this.aimed && left < 0.45) { this.aimed = true; this.aim(best); }
      const half = p.w / 2 + R * HIT_TOL;
      let x = this.plan.x + this.errX - this.off * half * 0.9;
      // грубая ошибка («не рассчитал»): встаёт чуть мимо траектории мяча
      if (this.whiff) x = this.plan.x + Math.sign(this.whiff) * (half + 4 + 18 * Math.abs(this.whiff));
      // закрутка: в последний момент ракетка резко идёт вбок; рывок не выводит мяч за край ракетки
      if (this.dash) {
        const room = Math.max(0, half * 0.85 - Math.abs(this.off) * half * 0.9);
        x += left < 0.1 ? this.dash * Math.min(30, room) : -this.dash * Math.min(12, room * 0.4);
      }
      p.tx = clamp(x, p.w / 2, FW - p.w / 2);
    }
    fatigue() { return Math.min(0.8, this.w.rally * this.P.fatigue); }
    missChance(b, fat) {
      const P = this.P, k = clamp((b.speed - 360) / 440, 0, 1);      // 0 — подача, 1 — предельная скорость
      const spin = (1 - P.spinAware) * 0.1 * Math.min(1, Math.abs(b.curve) / MAX_CURVE);
      return Math.min(0.6, P.miss + P.speedMiss * Math.pow(k, 1.6) + fat * 0.08 + spin);
    }
    // куда бить: смещение мяча от центра ракетки (−1…1) — от него зависит угол отскока
    aim(b) {
      const P = this.P, W = this.w, r = this.r;
      const opp = W.pads[1 - this.s];
      // краем — только если уверен: запас P.risk «сигм» своей ошибки до края ракетки
      const half = W.pads[this.s].w / 2 + R * HIT_TOL;
      const cap = Math.min(0.95, Math.max(0, (half - P.risk * (this.sigma || 0)) / (0.9 * half)));
      let off;
      if (P.aim === 'center') off = (r() * 2 - 1) * P.amp;
      else if (P.aim === 'random') off = (r() * 2 - 1) * P.amp;
      else if (P.aim === 'away') off = (opp.x < FW / 2 ? 1 : -1) * P.amp * (0.75 + 0.25 * r());
      else off = this.smartAim(b, Math.min(P.amp, cap));
      // точность: чем ниже мастерство, тем сильнее разброс
      off = clamp(off + gauss(r) * 0.22 * (1 - P.aimSkill), -cap, cap);
      this.off = off;
      this.dash = !W.simple && r() < P.spin ? (r() < 0.5 ? -1 : 1) : 0;
    }
    // перебор смещений (в пределах уверенности cap): куда прилетит мяч у соперника — выбираем
    // точку подальше от того места, где он, скорее всего, будет (после удара игроки смещаются к центру);
    // учитывает и «соскальзывание» закрученного мяча с ракетки
    smartAim(b, cap) {
      const W = this.w, s = this.s, opp = W.pads[1 - s], P = this.P;
      const sp = Math.min(W.vmax, b.speed * (1 + W.accel)), dir = s === 0 ? -1 : 1;
      const x = this.plan ? this.plan.x : b.x, y = s === 0 ? FACE[0] - R : FACE[1] + R;
      const oppX = lerp(opp.x, FW / 2, 0.4);
      const kick = clamp(dir * b.curve * 0.8 * SPIN_KICK * P.spinAware, -8 * DEG, 8 * DEG);
      let best = 0, bestScore = -Infinity;
      for (let i = -6; i <= 6; i++) {
        const off = i / 6 * cap;
        const sim = { x, y, vx: sp * Math.tan(off * MAX_BOUNCE + kick), vy: dir * sp, base: sp, curve: 0 };
        limitAngle(sim);
        const pr = W.predict(sim, 1 - s, 0, 3);
        const sc = Math.abs(pr.x - oppX) - 20 * off * off * (1.15 - P.aimSkill);
        if (sc > bestScore) { bestScore = sc; best = off; }
      }
      return best;
    }
    // своя подача: выйти на место, подождать, подать (иногда — с закруткой)
    doServe() {
      const W = this.w, p = W.pads[this.s], P = this.P, r = this.r;
      if (!this.serve) {
        this.serve = {
          pos: FW / 2 + (r() * 2 - 1) * (FW / 2 - p.w / 2) * 0.6,
          at: 0.55 + 0.6 * r() + P.react,
          dash: r() < P.spin ? (r() < 0.5 ? -1 : 1) : 0
        };
      }
      const S = this.serve;
      p.tx = S.pos;
      if (W.phaseT < S.at) return;
      if (S.dash) {
        p.tx = clamp(S.pos + S.dash * 70, p.w / 2, FW - p.w / 2);
        if (Math.abs(p.vel) > P.maxV * 0.55 || W.phaseT > S.at + 0.4) W.launch(this.s);
      } else if (Math.abs(p.x - S.pos) < 4 || W.phaseT > S.at + 1.5) W.launch(this.s);
    }
  }

  /* ═══ Кампания: 10 уровней (координаты — в единицах поля) ═══
   * aiSkill — мастерство ИИ, aiW — ширина его ракетки, serve/vmax — скорость подачи и предел,
   * target — до скольких очков (без разницы в 2). */
  const C = { red: '#ff5d7d', yellow: '#ffd60a', cyan: '#00e5ff', blue: '#5b8cff', orange: '#ff9f43', purple: '#c77dff', green: '#51f58b' };
  const CAMPAIGN = [
    { name: 'Основы', aiSkill: 0, aiChar: 'calm', aiW: 84, serve: 270, vmax: 580, target: 3, obstacles: [] },
    { name: 'Ускорение', aiSkill: 0.14, aiChar: 'even', aiW: 84, serve: 300, vmax: 630, target: 3, obstacles: [] },
    { name: 'Преграда', aiSkill: 0.24, aiChar: 'even', aiW: 84, serve: 300, vmax: 650, target: 3,
      obstacles: [{ cx: 180, cy: 300, w: 80, h: 18, type: 'solid', color: C.red }] },
    { name: 'Кирпичи', aiSkill: 0.32, aiChar: 'calm', aiW: 76, serve: 310, vmax: 670, target: 3,
      obstacles: [{ cx: 76, cy: 300, w: 60, h: 18, type: 'brick', color: C.cyan }, { cx: 180, cy: 300, w: 60, h: 18, type: 'brick', color: C.yellow },
        { cx: 284, cy: 300, w: 60, h: 18, type: 'brick', color: C.cyan }] },
    { name: 'Скорость света', aiSkill: 0.48, aiChar: 'hasty', aiW: 76, serve: 380, vmax: 770, target: 4, obstacles: [] },
    { name: 'Лабиринт', aiSkill: 0.4, aiChar: 'even', aiW: 76, serve: 330, vmax: 630, target: 3,
      obstacles: [{ cx: 116, cy: 214, w: 100, h: 14, type: 'solid', color: C.blue }, { cx: 244, cy: 386, w: 100, h: 14, type: 'solid', color: C.blue }] },
    { name: 'Защита ИИ', aiSkill: 0.36, aiChar: 'calm', aiW: 100, serve: 330, vmax: 650, target: 3,
      obstacles: [{ cx: 180, cy: 100, w: 140, h: 18, type: 'brick', color: C.orange }] },
    { name: 'Узкий проход', aiSkill: 0.72, aiChar: 'attacker', aiW: 74, serve: 340, vmax: 670, target: 3,
      obstacles: [{ cx: 74, cy: 300, w: 74, h: 144, type: 'solid', color: C.purple }, { cx: 286, cy: 300, w: 74, h: 144, type: 'solid', color: C.purple }] },
    { name: 'Минное поле', aiSkill: 0.66, aiChar: 'spinner', aiW: 76, serve: 350, vmax: 760, target: 3,
      obstacles: [54, 134, 226, 306].flatMap(cx => [250, 350].map(cy => ({ cx, cy, w: 40, h: 18, type: 'brick', color: C.green }))) },
    { name: 'Финал: Мастер', aiSkill: 0.85, aiChar: 'master', aiW: 92, serve: 360, vmax: 790, target: 5,
      obstacles: [{ cx: 180, cy: 300, w: 100, h: 28, type: 'solid', color: C.red }] }
  ];

  /* ═══ Турнир: лестница соперников ═══ */
  const TOUR = [
    { name: 'Айбек', nick: 'Новичок', skill: 0, char: 'calm', points: 5, games: 1, color: '#51f58b',
      about: 'Только взял ракетку. Играет в середину, ошибается на быстрых мячах.' },
    { name: 'Нургуль', f: true, nick: 'Торопыга', skill: 0.2, char: 'hasty', points: 11, games: 1, color: '#ffd60a',
      about: 'Реагирует мгновенно, но часто бьёт мимо. Не давайте ей передышки.' },
    { name: 'Тимур', nick: 'Стена', skill: 0.36, char: 'wall', points: 11, games: 1, color: '#5b8cff',
      about: 'Отбивает почти всё, но без затей — в центр. Ищите острые углы.' },
    { name: 'Айгерим', f: true, nick: 'Винт', skill: 0.5, char: 'spinner', points: 11, games: 1, color: '#c77dff',
      about: 'Мастер закрутки: мяч гнётся дугой и соскальзывает с ракетки.' },
    { name: 'Эрлан', nick: 'Ураган', skill: 0.64, char: 'attacker', points: 11, games: 1, color: '#ff9f43',
      about: 'Атакует углами подальше от вас и рискует — на скорости ошибается.' },
    { name: 'Жылдыз', f: true, nick: 'Снайпер', skill: 0.8, char: 'sniper', points: 11, games: 1, color: '#ff5d7d',
      about: 'Просчитывает отскоки от бортов и кладёт мяч туда, где вас нет.' },
    { name: 'Бакыт', nick: 'Мастер', skill: 1, char: 'master', points: 11, games: 2, color: '#ff4dd2',
      about: 'Чемпион клуба. Финал — до двух побед в партиях до 11.' }
  ];

  // правила матча по длине партии: подача по 2 (до 21 — по 5)
  const rulesFor = (points, winBy2, games) => ({ points, winBy2: !!winBy2, games: games || 1, every: points >= 21 ? 5 : 2 });

  return {
    FW, FL, R, PT, PW, INSET, FACE, DT, DEG, MAX_ANGLE, TAN_MAX, MAX_BOUNCE, MIN_ANGLE, SERVE_MAX, MAX_CURVE, HIT_TOL,
    SERVE_AUTO, SERVE_MIN, POINT_PAUSE, BREAK_PAUSE, EXPAND_T,
    SIMPLE, SIMPLE_DUO, SIMPLE_WAIT, ARC, xAt, landY, progress, height,
    LEVELS, CHARS, CAMPAIGN, TOUR, ITEMS, ITEM_R, SHIELD_Y, rulesFor, aiParams,
    Score, World, Ball, Paddle, AI, rng, gauss, clamp, limitAngle, angleOf, setDir
  };
})();
