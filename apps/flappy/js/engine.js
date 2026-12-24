'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Движок «Флаппи» — чистая логика без DOM (проверяется в Node: tests/test_engine.js)
 *
 *  • Мир фиксированного размера в условных единицах: высота 640, земля с y = 584.
 *    Экран только масштабирует картинку, поэтому трубы и физика одинаковы на любом
 *    устройстве (у Испытания дня — одни и те же трубы у всех).
 *  • Физика — фиксированный шаг 1/120 с. Взмах применяется в первом шаге, который
 *    начинается не раньше нажатия (по метке времени события), — результат не зависит
 *    от частоты кадров (60/120/144 Гц дают тот же полёт).
 *  • Трубы генерируются по зерну. Центр щели уходит от предыдущего не дальше, чем
 *    птица успевает подняться/опуститься за время между трубами (с учётом хода
 *    подвижных труб Хардкора); щель не ближе 60 к потолку и к земле.
 *  • Хитбокс — тело птицы (эллипс 36×27), повёрнутое вместе с ней; трубы — ровно как
 *    нарисованы (ствол 56 + «колпак» 64×26 со скруглением 5). Клюв и хвост не задевают.
 * ═════════════════════════════════════════════════════════════════════════ */
const FE = (() => {
  const HZ = 120, DT = 1 / HZ, STEP_MS = 1000 / HZ;
  const MAX_LAG_MS = 100;                       // после фриза/фона не «перематываем» больше 0,1 с
  const WORLD_H = 640, GROUND_Y = 584;
  const BIRD_A = 18, BIRD_B = 13.5;             // полуоси тела-эллипса (= хитбокс)
  // взмах поднимает на 67 ед за 0,3 с; предельная скорость падения 560 ед/с (≈ как в оригинале)
  const GRAVITY = 1450, FLAP_V = -440, VMAX = 560;
  const ROT_K = 1 / 520, ROT_MIN = -0.5, ROT_MAX = 1.2;   // наклон тела (рад) от вертикальной скорости
  // мягкий старт (кроме Хардкора): первые 8 труб птица чуть «легче» — тяжесть до −14 %, высота взмаха та же (67 ед),
  // а щели чуть просторнее (до +16 ед). К 8-й трубе всё плавно становится обычным.
  const SOFT_N = 8, SOFT_G = 0.14, SOFT_GAP = 16;
  const PIPE_W = 56, CAP_W = 64, CAP_H = 26, CAP_R = 5;
  const SPACING = 230;                          // шаг труб по центрам
  const FIRST_X = 360;                          // первая труба — после разгона ≈ 2 с
  const START_Y = 280, EDGE_MIN = 60;
  const GEN_AHEAD = 1000, KEEP_BEHIND = 520;
  const GHOST_STEPS = 60;                       // тренировка: 0,5 с после касания новое не засчитывается
  const BOUNCE_V = FLAP_V * 0.85;               // тренировка: отскок от земли
  const DEAD_ROT_V = 7;                         // после удара птица «клюёт носом», рад/с

  // Параметры режимов. gap — высота щели, v — скорость полёта (ед/с), climb — какой подъём
  // в секунду между трубами допускает генератор (ограничивает перепад соседних щелей).
  const MODES = {
    classic: { gap0: 172, gapMin: 138, gapStep: 1.2, v0: 150, vMax: 195, vStep: 1.5, climb: 105, maxDelta: 160, soft: true },
    hard: {
      gap0: 152, gapMin: 126, gapStep: 1, v0: 165, vMax: 212, vStep: 1.8, climb: 118, maxDelta: 170,
      // подвижные трубы: доля растёт с 45 % до 85 %, ход ±(16…36), скорость щели не больше 50 ед/с
      moving: { from: 1, p0: 0.45, p1: 0.85, ramp: 15, aMin: 16, aMax: 36, vMax: 50, pMin: 1.9, pMax: 3.1 },
      // ветер: вертикальный, меняется плавно каждые 3,2 с; сила растёт со 110 до 240 ед/с² (тяжесть 1450)
      wind: { from: 2, w0: 110, w1: 240, ramp: 20, seg: 3.2, fadeIn: 1.5 }
    },
    easy: { gap0: 190, gapMin: 190, gapStep: 0, v0: 135, vMax: 135, vStep: 0, climb: 95, maxDelta: 140, soft: true }
  };
  const MEDALS = [
    { id: 'bronze', at: 10, name: 'Бронза' }, { id: 'silver', at: 20, name: 'Серебро' },
    { id: 'gold', at: 30, name: 'Золото' }, { id: 'platinum', at: 40, name: 'Платина' }
  ];

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function fmix(h) {
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h >>> 0;
  }
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return fmix(h >>> 0);
  }
  const pad2 = n => (n < 10 ? '0' : '') + n;
  const dateKey = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const dailySeed = key => hashStr('flappy-daily-v1:' + key);

  // ГПСЧ mulberry32: состояние — одно число в run.rs (копируется вместе с забегом)
  function rnd(run) {
    const n = run.rc++;
    if (run.rand) return run.rand(n);           // для тестов: «злой» генератор чисел
    let a = (run.rs = (run.rs + 0x6D2B79F5) >>> 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const gapAt = (cfg, i) => Math.max(cfg.gapMin, cfg.gap0 - cfg.gapStep * i);
  const softAt = (cfg, n) => cfg.soft ? Math.max(0, 1 - n / SOFT_N) : 0;
  const speedAt = (cfg, n) => Math.min(cfg.vMax, cfg.v0 + cfg.vStep * n);     // n — сколько труб уже пройдено
  // наибольший перепад центров соседних щелей (вместе с ходом подвижных труб)
  const deltaAt = (cfg, i) => Math.min(cfg.maxDelta, cfg.climb * SPACING / speedAt(cfg, i));
  const rotFor = vy => clamp(vy * ROT_K, ROT_MIN, ROT_MAX);
  // половина высоты повёрнутого эллипса
  const halfHeight = rot => { const s = Math.sin(rot), c = Math.cos(rot); return Math.sqrt(BIRD_A * BIRD_A * s * s + BIRD_B * BIRD_B * c * c); };
  const centerAt = (p, time) => p.A ? p.c + p.A * Math.sin(p.w * time + p.ph) : p.c;
  const medalFor = score => { let m = ''; for (const x of MEDALS) if (score >= x.at) m = x.id; return m; };

  function cfgFor(mode, preset) {
    if (mode === 'daily') return MODES.classic;
    if (mode === 'train') return MODES[preset] || MODES.classic;
    return MODES[mode] || MODES.classic;
  }

  /* Новый забег. o: { mode: classic|hard|daily|train, preset (для train): easy|classic|hard, seed,
   *   rand?(n) — подмена ГПСЧ, windKey?(k) — подмена ветра (только для тестов) } */
  function createRun(o) {
    const mode = o.mode || 'classic';
    const preset = mode === 'train' ? (MODES[o.preset] ? o.preset : 'classic') : '';
    const cfg = cfgFor(mode, preset);
    const seed = (o.seed >>> 0) || 1;
    const run = {
      mode, preset, cfg, seed, rs: seed, rc: 0, rand: o.rand || null, windKey: o.windKey || null,
      t: 0, dead: false, over: false, deadT: 0, cause: '',
      x: 0, y: START_Y, vy: 0, rot: 0, px: 0, py: START_Y, prot: 0,
      pipes: [], next: 0, prevC: START_Y, prevA: 0,
      score: 0, passes: 0, clean: 0, hits: 0, streak: 0, bestStreak: 0, flaps: 0,
      ghost: 0, wind: 0, windT0: cfg.wind && cfg.wind.from === 0 ? 0 : -1
    };
    fill(run);
    return run;
  }

  function genPipe(run) {
    const cfg = run.cfg, i = run.next++;
    // ровно 5 случайных чисел на трубу — последовательность не зависит от режима отрисовки
    const u1 = rnd(run), u2 = rnd(run), u3 = rnd(run), u4 = rnd(run), u5 = rnd(run);
    const g = gapAt(cfg, i);
    let A = 0, w = 0, ph = 0;
    const M = cfg.moving;
    if (M && i >= M.from) {
      const k = Math.min(1, (i - M.from) / M.ramp);
      if (u2 < M.p0 + (M.p1 - M.p0) * k) {
        A = M.aMin + (M.aMax - M.aMin) * (0.35 + 0.65 * k) * u3;
        const period = M.pMin + (M.pMax - M.pMin) * u4;
        w = Math.min(2 * Math.PI / period, M.vMax / A);   // щель движется не быстрее vMax
        ph = u5 * 2 * Math.PI;
      }
    }
    const lo = EDGE_MIN + g / 2 + A, hi = GROUND_Y - EDGE_MIN - g / 2 - A;
    let c;
    if (i === 0) c = START_Y + (u1 * 2 - 1) * 40;            // первая щель — рядом с птицей
    else {
      const d = Math.max(0, deltaAt(cfg, i) - A - run.prevA);  // запас на ход подвижных труб
      const a = Math.max(lo, run.prevC - d), b = Math.min(hi, run.prevC + d);
      c = a <= b ? a + (b - a) * u1 : run.prevC;
    }
    c = clamp(c, lo, hi);
    run.prevC = c; run.prevA = A;
    // центры щелей считаются по обычной высоте — трассы (в том числе Испытания дня) остались прежними
    const p = { i, x: FIRST_X + i * SPACING, c, g: g + SOFT_GAP * softAt(cfg, i), A, w, ph, cy: c, pcy: c, passed: false, hit: false };
    p.cy = p.pcy = centerAt(p, run.t * DT);
    run.pipes.push(p);
  }
  function fill(run) {
    while (!run.pipes.length || run.pipes[run.pipes.length - 1].x < run.x + GEN_AHEAD) genPipe(run);
  }

  // ветер: плавная (косинусная) смена значений по ключевым точкам; ключ k — хеш зерна, без состояния
  function windKey(run, k) {
    if (run.windKey) return run.windKey(k);
    return fmix((run.seed ^ Math.imul(k + 1, 0x9E3779B1)) >>> 0) / 4294967296 * 2 - 1;
  }
  function windAt(run, time) {
    const W = run.cfg.wind;
    if (!W || run.windT0 < 0) return 0;
    const q = time / W.seg, k = Math.floor(q), f = q - k;
    const a = windKey(run, k), b = windKey(run, k + 1);
    const s = a + (b - a) * (1 - Math.cos(Math.PI * f)) / 2;
    const amp = W.w0 + (W.w1 - W.w0) * Math.min(1, (run.passes - W.from) / W.ramp);
    return s * amp * Math.min(1, (time - run.windT0) / W.fadeIn);
  }

  // таблица точек на границе эллипса: 72 точки (шаг 5°) — скруглённый угол колпака может «проскочить»
  // между соседними точками не глубже ≈0,1 ед (только в пользу игрока; ложных ударов нет)
  const NS = 72, CS = [], SN = [];
  for (let k = 0; k < NS; k++) { CS.push(Math.cos(2 * Math.PI * k / NS)); SN.push(Math.sin(2 * Math.PI * k / NS)); }
  function inRound(x, y, x0, y0, x1, y1, r) {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = clamp(x, x0 + r, x1 - r), cy = clamp(y, y0 + r, y1 - r);
    return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r;
  }
  // Касается ли тело птицы (эллипс с центром bx,by, повёрнутый на rot) трубы p при центре щели cy
  function hitTest(bx, by, rot, p, cy) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const top = cy - p.g / 2, bot = cy + p.g / 2;
    const xb0 = p.x - PIPE_W / 2, xb1 = p.x + PIPE_W / 2, xc0 = p.x - CAP_W / 2, xc1 = p.x + CAP_W / 2;
    for (let k = 0; k < NS; k++) {
      const lx = BIRD_A * CS[k], ly = BIRD_B * SN[k];
      const x = bx + lx * c - ly * s, y = by + lx * s + ly * c;
      if (x < xc0 || x > xc1 || (y > top && y < bot)) continue;   // мимо трубы или в щели
      if (y <= top) {
        if (y >= top - CAP_H) { if (inRound(x, y, xc0, top - CAP_H, xc1, top, CAP_R)) return true; }
        else if (x >= xb0 && x <= xb1) return true;
      } else {
        if (y <= bot + CAP_H) { if (inRound(x, y, xc0, bot, xc1, bot + CAP_H, CAP_R)) return true; }
        else if (x >= xb0 && x <= xb1) return true;
      }
    }
    return false;
  }

  function kill(run, what, ev) {
    run.dead = true; run.deadT = 0; run.cause = what;
    if (run.vy < 0) run.vy = 0;
    if (ev) ev('die', what);
  }
  function hit(run, p, ev, what) {
    if (p) p.hit = true;
    run.hits++; run.streak = 0; run.ghost = GHOST_STEPS;
    if (run.score > 0) run.score--;
    if (ev) ev('hit', what);
  }
  function pass(run, p, ev) {
    p.passed = true; run.passes++;
    const W = run.cfg.wind;
    if (W && run.windT0 < 0 && run.passes >= W.from) run.windT0 = run.t * DT;
    if (run.mode === 'train') {
      if (p.hit) { if (ev) ev('pass', false); return; }
      run.clean++; run.streak++; run.score++;
      if (run.streak > run.bestStreak) run.bestStreak = run.streak;
      if (ev) ev('pass', true);
    } else {
      run.score++;
      if (ev) ev('score', run.score);
    }
  }

  // после удара: птица падает на землю, мир стоит
  function stepDead(run) {
    run.deadT++;
    run.vy = Math.min(VMAX * 1.2, run.vy + GRAVITY * DT);
    run.y += run.vy * DT;
    run.rot = Math.min(Math.PI / 2, run.rot + DEAD_ROT_V * DT);
    const ey = halfHeight(run.rot);
    if (run.y + ey >= GROUND_Y) {
      run.y = GROUND_Y - ey; run.vy = 0;
      if (run.rot >= Math.PI / 2 - 1e-9) run.over = true;
    }
    if (run.deadT > 2 * HZ) run.over = true;
  }

  /* Один шаг физики (1/120 с). flap — был ли взмах к началу шага; ev(type, arg) — события:
   * flap, score, pass(clean), hit(what), die(what). */
  function step(run, flap, ev) {
    if (run.over) return;
    run.t++;
    run.px = run.x; run.py = run.y; run.prot = run.rot;
    for (const p of run.pipes) p.pcy = p.cy;
    if (run.dead) { stepDead(run); return; }
    const cfg = run.cfg, time = run.t * DT, train = run.mode === 'train';
    run.wind = windAt(run, time);
    const light = 1 - SOFT_G * softAt(cfg, run.passes);
    if (flap) { run.vy = FLAP_V * Math.sqrt(light); run.flaps++; if (ev) ev('flap'); }
    run.vy = Math.min(VMAX, run.vy + (GRAVITY * light + run.wind) * DT);
    run.y += run.vy * DT;
    run.rot = rotFor(run.vy);
    const ey = halfHeight(run.rot);
    if (run.y - ey < 0) { run.y = ey; if (run.vy < 0) run.vy = 0; }   // потолок мягкий: птица упирается
    run.x += speedAt(cfg, run.passes) * DT;
    fill(run);
    for (const p of run.pipes) p.cy = centerAt(p, time);
    if (run.ghost > 0) run.ghost--;
    // земля
    if (run.y + ey >= GROUND_Y) {
      run.y = GROUND_Y - ey;
      if (!train) { kill(run, 'ground', ev); return; }
      run.vy = BOUNCE_V;
      if (!run.ghost) hit(run, null, ev, 'ground');
    }
    // трубы
    for (const p of run.pipes) {
      if (p.x - CAP_W / 2 > run.x + BIRD_A || p.x + CAP_W / 2 < run.x - BIRD_A) continue;
      if (train && p.hit) continue;
      if (hitTest(run.x, run.y, run.rot, p, p.cy)) {
        if (!train) { kill(run, 'pipe', ev); return; }
        if (run.ghost) p.hit = true; else hit(run, p, ev, 'pipe');
      }
    }
    // пролёт засчитывается, когда птица целиком позади трубы (удариться о неё уже нельзя)
    for (const p of run.pipes) if (!p.passed && run.x - BIRD_A > p.x + CAP_W / 2) pass(run, p, ev);
    while (run.pipes.length && run.pipes[0].x < run.x - KEEP_BEHIND) run.pipes.shift();
  }

  /* Часы забега: шаг k идёт с t0 + k·STEP_MS. Нажатия копятся с метками времени и применяются
   * в первом шаге, который начинается не раньше нажатия. */
  const makeClock = t0 => ({ t0, taps: [] });
  function pushTap(clock, ts) {
    const q = clock.taps;
    let i = q.length;
    while (i > 0 && q[i - 1] > ts) i--;                 // метки событий почти всегда по порядку
    q.splice(i, 0, ts);
  }
  function advance(run, clock, now, ev) {
    const lag = now - (clock.t0 + run.t * STEP_MS);
    if (lag > MAX_LAG_MS) clock.t0 += lag - MAX_LAG_MS;
    let n = 0;
    while (!run.over && clock.t0 + (run.t + 1) * STEP_MS <= now) {
      const start = clock.t0 + run.t * STEP_MS;
      let flap = false;
      while (clock.taps.length && clock.taps[0] <= start) { clock.taps.shift(); flap = true; }
      step(run, flap && !run.dead, ev);
      n++;
    }
    return n;
  }
  const alphaOf = (run, clock, now) => clamp((now - (clock.t0 + run.t * STEP_MS)) / STEP_MS, 0, 1);
  // продолжение после паузы: время игры стояло — сдвигаем и часы, и ещё не применённые нажатия
  function resumeClock(clock, pausedAt, now) {
    const d = now - pausedAt;
    clock.t0 += d;
    for (let i = 0; i < clock.taps.length; i++) clock.taps[i] += d;
  }

  function cloneRun(r) {
    const c = Object.assign({}, r);
    c.pipes = r.pipes.map(p => Object.assign({}, p));
    return c;
  }

  return {
    HZ, DT, STEP_MS, WORLD_H, GROUND_Y, BIRD_A, BIRD_B, GRAVITY, FLAP_V, VMAX, PIPE_W, CAP_W, CAP_H, CAP_R,
    SPACING, FIRST_X, START_Y, EDGE_MIN, GHOST_STEPS, MODES, MEDALS,
    createRun, fill, step, advance, alphaOf, makeClock, pushTap, resumeClock, cloneRun, hitTest, halfHeight, rotFor, centerAt,
    gapAt, softAt, speedAt, deltaAt, windAt, medalFor, hashStr, dailySeed, dateKey, cfgFor
  };
})();
