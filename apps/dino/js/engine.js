'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Дино — движок (без DOM: работает и в браузере, и в Node для тестов).
 *
 * Мир — как у Chrome Dino: полоса 600 ед. шириной, земля на y = 140, динозавр стоит на x = 50.
 * На экране мир только масштабируется, поэтому на любом телефоне видно одно и то же
 * и время на реакцию одинаковое.
 *
 * Шаг фиксированный — 1/60 с (кадр оригинала на 60 Гц): на 120/144 Гц игра не ускоряется.
 * Скорость растёт на 0,001 ед/тик за тик от стартовой до максимальной (Классика: 6 → 13 за ~2 мин),
 * очки = пройденное расстояние × 0,025, ночь — каждые 700 очков.
 *
 * Мир (скорость, препятствия, ночь, темы) не зависит от действий игрока: у него своё зерно
 * случайности. Поэтому «Испытание дня» одинаково у всех, а бот в тестах может просчитать мир
 * заранее и найти путь через все препятствия.
 * ═════════════════════════════════════════════════════════════════════════ */
const DinoEngine = (() => {
  const TICK_MS = 1000 / 60;
  const W = 600;                       // ширина мира: препятствия появляются за правым краем
  const GROUND = 140;                  // линия земли (низ лап)
  const DINO_X = 50;
  const RUN_W = 44, RUN_H = 47, DUCK_W = 59, DUCK_H = 25;
  const TOP0 = GROUND - RUN_H;         // 93 — верх стоящего динозавра

  // Физика прыжка (единицы мира за тик) — как в оригинале
  const PH = {
    gravity: 0.6,
    jumpV: 10, jumpSpeedK: 0.1,        // старт прыжка: 10 + скорость/10 (на скорости прыжок чуть сильнее)
    dropV: 5,                          // отпустил кнопку — подъём «обрезается» до этой скорости…
    minRise: 30,                       // …но не раньше, чем поднялся на 30 ед. (короткий тап = заметный прыжок)
    maxTop: 30,                        // выше y = 30 подъём обрезается всегда — потолок полного прыжка
    dropK: 3, dropStartV: 2,           // быстрое падение (↓ в воздухе): смещение ×3, сразу с заметной скоростью
    buffer: 9                          // нажатие прыжка за ≤ 9 тиков (0,15 с) до приземления не теряется
  };
  const MIN_Y = TOP0 - PH.minRise;     // 63
  const SCORE_K = 0.025;
  const NIGHT_EVERY = 700, NIGHT_TICKS = 720, FADE_TICKS = 60;   // ночь: каждые 700 очков на 12 с
  const THEME_FADE = 60;
  const MAX_DUP = 2;                   // не больше 2 препятствий одного вида подряд
  const GAP_MAX_K = 1.5;
  const FRAME_TICKS = 10;              // взмах крыльев — 6 раз в секунду

  /* ── Виды препятствий (размеры и правила интервалов — как в оригинале) ──
   * multi — с какой скорости можно группу из 2–3 штук (её должно быть реально перепрыгнуть);
   * minGap — добавка к зазору, зазор = ширина × скорость + minGap × 0,6 … ×1,5 (растёт со скоростью) */
  const TYPES = {
    cs: { name: 'cactus', w: 17, h: 35, ys: [GROUND - 35], multi: 4, minGap: 120, minSpeed: 0 },
    cl: { name: 'cactus', w: 25, h: 50, ys: [GROUND - 50], multi: 7, minGap: 120, minSpeed: 0 },
    pt: { name: 'ptero', w: 46, h: 40, ys: [100, 75, 50], multi: 999, minGap: 150, minSpeed: 8.5, offset: 0.8 }
  };
  const TYPE_KEYS = ['cs', 'cl', 'pt'];

  /* ── Режимы ──
   * start/max/acc — кривая скорости, clear — тиков без препятствий в начале,
   * ptMin — с какой скорости птеродактили, ptW — их вес при выборе (у кактусов вес 1) */
  const MODES = {
    classic:  { start: 6, max: 13, acc: 0.001, clear: 180, gapK: 0.6, ptMin: 8.5, ptW: 1, death: true },
    daily:    { start: 6, max: 13, acc: 0.001, clear: 180, gapK: 0.6, ptMin: 8.5, ptW: 1, death: true },
    hardcore: { start: 9, max: 15, acc: 0.001, clear: 120, gapK: 0.6, ptMin: 0, ptW: 2, death: true },
    practice: { start: 6, max: 6, acc: 0, clear: 120, gapK: 0.6, ptMin: 0, ptW: 1, death: false }
  };

  /* ── Формы спрайтов и хитбоксы ──
   * Форма — прямоугольники [x, y, w, h, r] (r — скругление): по ним рисуется силуэт.
   * Хитбоксы [x, y, w, h] лежат ВНУТРИ формы (проверяется тестом) и повторяют её по частям:
   * столкновение засчитывается только там, где что-то нарисовано, а не по общей рамке. */
  const SHAPE = {
    run: {
      tail: [0, 17, 11, 8, 3], body: [8, 18, 27, 18, 6], neck: [23, 10, 11, 12, 2], head: [23, 0, 21, 15, 3],
      arm: [34, 23, 6, 3, 1],
      // ноги: стоя — до земли; на бегу одна поднята (legUp) — хитбокс ноги внутри и той и другой
      legA: [12, 35, 6, 12, 2], legB: [23, 35, 6, 12, 2], legUp: 4
    },
    duck: {
      tail: [0, 5, 11, 6, 3], body: [8, 3, 37, 16, 6], head: [40, 0, 19, 13, 3],
      legA: [16, 17, 6, 8, 2], legB: [30, 17, 6, 8, 2], legUp: 2
    },
    // кактусы: одна «штука»; зеркальный вариант — x ↦ ширина − x − w
    cs: [[5, 0, 7, 35, 3], [0, 9, 4, 11, 1.5], [0, 16, 7, 4, 1.5], [13, 5, 4, 11, 1.5], [10, 12, 7, 4, 1.5]],
    cl: [[8, 0, 9, 50, 3], [0, 12, 6, 18, 3], [0, 25, 10, 6, 3], [19, 6, 6, 17, 3], [15, 18, 10, 6, 3]],
    pt: [[0, 15, 7, 3, 1], [4, 11, 12, 10, 3], [14, 9, 7, 3, 1], [12, 15, 26, 9, 3], [36, 17, 10, 4, 2]],
    // крыло — треугольник: вверх (кадр 0) и вниз (кадр 1)
    ptWing: [[[17, 16], [33, 16], [27, 0]], [[17, 23], [33, 23], [25, 39]]]
  };
  const HIT = {
    run: [[24, 1, 19, 13], [23, 10, 11, 23], [10, 19, 23, 15], [1, 18, 9, 6], [35, 24, 4, 1], [13, 34, 4, 8], [24, 34, 4, 8]],
    duck: [[41, 1, 17, 11], [10, 5, 33, 12], [1, 6, 9, 4], [17, 16, 4, 6], [31, 16, 4, 6]],
    cs: [[6, 1, 5, 33], [1, 10, 3, 9], [1, 16, 5, 3], [13, 6, 3, 9], [11, 12, 5, 3]],
    cl: [[9, 1, 7, 48], [1, 13, 4, 17], [1, 26, 8, 4], [20, 7, 4, 16], [16, 19, 8, 4]],
    pt: [[1, 15, 5, 3], [5, 12, 10, 8], [13, 16, 24, 7], [37, 18, 8, 2]],
    ptWing: [[[22, 8, 8, 8], [20, 11, 11, 5]], [[19, 22, 12, 5], [22, 27, 6, 6]]]
  };

  /* ── Случайность мира: mulberry32, состояние — в g.rs ── */
  function rnd(g) {
    let t = (g.rs = (g.rs + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const randInt = (g, a, b) => a + Math.floor(rnd(g) * (b - a + 1));
  function hashStr(s) {                     // FNV-1a
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  const dailySeed = dateKey => hashStr('dino-daily-v1-' + dateKey);

  /* ── Хитбоксы препятствия: кэш по виду, размеру группы, зеркалам и кадру ── */
  const boxCache = new Map();
  function obstacleRel(type, size, mirror, frame) {
    const key = type + size + ':' + mirror + ':' + frame;
    let b = boxCache.get(key);
    if (b) return b;
    b = [];
    if (type === 'pt') {
      for (const r of HIT.pt) b.push(r.slice());
      for (const r of HIT.ptWing[frame]) b.push(r.slice());
    } else {
      const uw = TYPES[type].w;
      for (let i = 0; i < size; i++) {
        const mir = (mirror >> i) & 1;
        for (const r of HIT[type]) b.push([i * uw + (mir ? uw - r[0] - r[2] : r[0]), r[1], r[2], r[3]]);
      }
    }
    boxCache.set(key, b);
    return b;
  }

  /* ── Динозавр ── */
  function newDino() {
    return { y: TOP0, py: TOP0, vy: 0, jumping: false, duck: false, drop: false, reached: false, cutPending: false,
             buf: 0, inJ: false, airT: 0 };
  }
  function startJump(d, speed) {
    d.vy = -(PH.jumpV + speed * PH.jumpSpeedK);
    d.jumping = true; d.reached = false; d.cutPending = false; d.drop = false; d.duck = false; d.buf = 0; d.airT = 0;
  }
  // «отпустил кнопку»: подъём обрезается до dropV, если уже поднялся на минимальную высоту
  function cut(d) { if (d.reached && d.vy < -PH.dropV) d.vy = -PH.dropV; }

  /* Один тик динозавра. inp: { jump, duck — удерживаются; jp, dp — было нажатие за этот тик }.
   * Возвращает битовую маску событий: 1 — прыжок, 2 — быстрое падение, 4 — приземление. */
  function dinoStep(d, inp, speed) {
    let ev = 0;
    const press = inp.jp || (inp.jump && !d.inJ);
    const release = !inp.jump && d.inJ;
    d.inJ = !!inp.jump;
    d.py = d.y;
    const duckHeld = !!(inp.duck || inp.dp);
    // ↓: на земле — присед, в воздухе — быстрое падение (пока держишь)
    if (duckHeld) {
      if (d.jumping) {
        if (!d.drop) { d.drop = true; d.vy = Math.max(d.vy, PH.dropStartV); ev |= 2; }
      } else d.duck = true;
    } else { d.drop = false; d.duck = false; }
    // прыжок: на земле и не в приседе; в воздухе — запоминаем нажатие до приземления
    if (press) {
      if (!d.jumping && !d.duck) {
        startJump(d, speed); ev |= 1;
        if (!inp.jump) d.cutPending = true;   // нажал и отпустил внутри одного тика — короткий прыжок
      } else if (d.jumping) d.buf = PH.buffer;
    }
    if (release && d.jumping) { if (d.reached) cut(d); else d.cutPending = true; }
    if (d.jumping) {
      d.airT++;
      d.y += d.drop ? d.vy * PH.dropK : d.vy;
      d.vy += PH.gravity;
      if (d.y < MIN_Y || d.drop) d.reached = true;
      if (d.reached && d.cutPending) { cut(d); d.cutPending = false; }
      if (d.y < PH.maxTop || d.drop) cut(d);
      if (d.y > TOP0) {                       // приземлился
        d.y = TOP0; d.vy = 0; d.jumping = false; d.drop = false; d.reached = false; d.cutPending = false;
        d.duck = duckHeld;                    // ↓ всё ещё нажата — сразу присед
        ev |= 4;
        if (d.buf > 0 && !d.duck) {           // прыжок, нажатый перед приземлением
          startJump(d, speed); ev |= 1;
          if (!d.inJ) d.cutPending = true;    // кнопку уже отпустили — короткий прыжок
        }
      }
    }
    if (d.buf > 0) d.buf--;
    return ev;
  }

  /* Хитбоксы динозавра в координатах мира → out (массив [x, y, w, h]); возвращает число боксов */
  function dinoBoxes(d, out) {
    const rel = d.duck ? HIT.duck : HIT.run;
    const top = d.duck ? GROUND - DUCK_H : d.y;
    for (let i = 0; i < rel.length; i++) {
      const r = rel[i], o = out[i] || (out[i] = [0, 0, 0, 0]);
      o[0] = DINO_X + r[0]; o[1] = top + r[1]; o[2] = r[2]; o[3] = r[3];
    }
    return rel.length;
  }
  const _db = [];
  /* Пересекается ли динозавр с препятствием, стоящим в (x, y): сначала общие рамки, затем по частям */
  function hitsObstacle(d, type, size, mirror, frame, x, y) {
    const dw = d.duck ? DUCK_W : RUN_W, dh = d.duck ? DUCK_H : RUN_H, dt = d.duck ? GROUND - DUCK_H : d.y;
    const t = TYPES[type], ow = t.w * (type === 'pt' ? 1 : size);
    if (!(DINO_X < x + ow && DINO_X + dw > x && dt < y + t.h && dt + dh > y)) return false;
    const n = dinoBoxes(d, _db), ob = obstacleRel(type, size, mirror, frame);
    for (let i = 0; i < n; i++) {
      const a = _db[i];
      for (let j = 0; j < ob.length; j++) {
        const b = ob[j], bx = x + b[0], by = y + b[1];
        if (a[0] < bx + b[2] && a[0] + a[2] > bx && a[1] < by + b[3] && a[1] + a[3] > by) return true;
      }
    }
    return false;
  }

  /* ── Партия ── */
  function create(opts) {
    opts = opts || {};
    const mode = MODES[opts.mode] ? opts.mode : 'classic';
    const cfg = Object.assign({}, MODES[mode]);
    let types = TYPE_KEYS.slice();
    if (mode === 'practice') {
      const p = opts.practice || {};
      const sp = Math.min(15, Math.max(6, +p.speed || 6));
      cfg.start = cfg.max = sp;
      if (p.types === 'cactus') types = ['cs', 'cl'];
      else if (p.types === 'ptero') types = ['pt'];
    }
    const seed = (opts.seed >>> 0) || 1;
    return {
      mode, cfg, types, seed, rs: seed | 0,
      tick: 0, running: false, over: false, ghost: !!opts.ghost,
      speed: cfg.start, dist: 0, score: 0,
      dino: newDino(),
      obs: [], nextId: 1, hist: [],          // hist — виды последних препятствий (правило повторов)
      night: 0, nightT: -1, nightK: 0,        // nightT ≥ 0 — идёт ночь
      themeStart: (opts.theme | 0) & 3, themeStep: 0, themeT: THEME_FADE,
      ev: [],
      st: { jumps: 0, drops: 0, ducked: 0, birds: 0, cacti: 0, triple: 0, maxTick: 0, hits: 0 },
      cause: '', killer: null, log: opts.log ? [] : null
    };
  }
  const theme = g => (g.themeStart + g.themeStep) & 3;
  const prevTheme = g => (g.themeStart + Math.max(0, g.themeStep - 1)) & 3;
  const era = g => Math.min(3, g.themeStep >> 2);

  function begin(g) { g.running = true; }

  function spawn(g) {
    // вид: равновероятно (птеродактиль — с весом ptW) среди доступных на этой скорости,
    // без третьего подряд одинакового
    const cand = [];
    let dupType = '';
    if (g.hist.length >= MAX_DUP && g.hist.every(t => t === g.hist[0])) dupType = g.hist[0];
    for (const k of g.types) {
      const minSp = k === 'pt' ? g.cfg.ptMin : TYPES[k].minSpeed;
      if (g.speed < minSp || k === dupType) continue;
      cand.push(k);
    }
    if (!cand.length) for (const k of g.types) cand.push(k);   // тренировка с одним видом — повторы можно
    let total = 0;
    for (const k of cand) total += k === 'pt' ? g.cfg.ptW : 1;
    let r = rnd(g) * total, type = cand[cand.length - 1];
    for (const k of cand) { r -= k === 'pt' ? g.cfg.ptW : 1; if (r < 0) { type = k; break; } }
    const T = TYPES[type];
    let size = randInt(g, 1, 3);
    if (size > 1 && T.multi > g.speed) size = 1;            // группа — только когда её реально перепрыгнуть
    const y = T.ys[T.ys.length > 1 ? randInt(g, 0, T.ys.length - 1) : 0];
    let mirror = 0, off = 0;
    if (type === 'pt') off = rnd(g) > 0.5 ? T.offset : -T.offset;   // птица чуть быстрее или медленнее земли
    else for (let i = 0; i < size; i++) if (rnd(g) < 0.5) mirror |= 1 << i;
    const w = T.w * size;
    const minGap = Math.round(w * g.speed + T.minGap * g.cfg.gapK);   // зазор растёт со скоростью
    const gap = randInt(g, minGap, Math.round(minGap * GAP_MAX_K));
    const o = { id: g.nextId++, type, size, x: W + T.w, px: W + T.w, y, w, h: T.h, gap, off, mirror,
                frame: 0, ft: 0, next: false, passed: false, ducked: false, hit: false, jumped: false };
    g.obs.push(o);
    g.hist.unshift(type); if (g.hist.length > MAX_DUP) g.hist.length = MAX_DUP;
    if (g.log) g.log.push([g.tick, type, size, y, gap, off, mirror, g.speed]);
    return o;
  }

  /* Мир за тик: движение и анимация препятствий, удаление ушедших, появление новых */
  function worldTick(g) {
    for (const o of g.obs) {
      o.px = o.x;
      o.x -= g.speed + o.off;
      if (o.type === 'pt' && ++o.ft >= FRAME_TICKS) { o.ft = 0; o.frame ^= 1; }
    }
    while (g.obs.length && g.obs[0].x + g.obs[0].w < 0) g.obs.shift();
    if (g.tick > g.cfg.clear) {
      const last = g.obs[g.obs.length - 1];
      if (!last) spawn(g);
      else if (!last.next && last.x + last.w + last.gap < W) { last.next = true; spawn(g); }
    }
  }

  function collide(g) {
    const d = g.dino;
    for (const o of g.obs) {
      if (o.x > DINO_X + DUCK_W) continue;         // ещё не долетело до динозавра
      if (hitsObstacle(d, o.type, o.size, o.mirror, o.frame, o.x, o.y)) return o;
    }
    return null;
  }

  /* Один тик партии */
  function step(g, inp) {
    g.ev.length = 0;
    if (g.over || !g.running) return;
    g.tick++;
    const d = g.dino;
    const e = dinoStep(d, inp || {}, g.speed);
    if (e & 1) { g.st.jumps++; g.ev.push('jump'); }
    if (e & 2) { g.st.drops++; g.ev.push('drop'); }
    if (e & 4) g.ev.push('land');
    worldTick(g);
    if (!g.ghost) {
      const o = collide(g);
      if (o) {
        if (g.cfg.death) {
          g.over = true; g.cause = o.type === 'pt' ? 'ptero' : 'cactus'; g.killer = o;
          g.ev.push('die');
          return;
        }
        if (!o.hit) { o.hit = true; g.st.hits++; g.ev.push('hit'); }
      }
    }
    // пройденные препятствия (для статистики и достижений)
    for (const o of g.obs) {
      if (o.passed) continue;
      const over = o.x < DINO_X + RUN_W && o.x + o.w > DINO_X;
      if (over) { if (o.type === 'pt' && d.duck) o.ducked = true; if (d.jumping) o.jumped = true; }
      if (o.x + o.w < DINO_X) {
        o.passed = true;
        if (o.hit) continue;
        if (o.type === 'pt') { g.st.birds++; if (o.ducked && o.y === 75) { g.st.ducked++; g.ev.push('ducked'); } }
        else { g.st.cacti++; if (o.type === 'cl' && o.size === 3) { g.st.triple++; g.ev.push('triple'); } }
      }
    }
    // расстояние, очки, скорость (растёт, пока не достигнет предела режима)
    g.dist += g.speed;
    const s = Math.floor(g.dist * SCORE_K);
    if (s !== g.score) {
      if (Math.floor(s / 100) > Math.floor(g.score / 100)) g.ev.push('milestone');
      g.score = s;
    }
    if (g.speed < g.cfg.max) {
      g.speed = Math.min(g.cfg.max, g.speed + g.cfg.acc);
      if (g.speed >= g.cfg.max && !g.st.maxTick) { g.st.maxTick = g.tick; g.ev.push('maxspeed'); }
    }
    // ночь каждые 700 очков на 12 с; посреди ночи (в темноте) меняется тема, к рассвету она уже новая;
    // после 4 тем — новая эпоха (неон ярче)
    if (g.nightT >= 0) {
      g.nightT++;
      g.nightK = Math.min(1, g.nightT / FADE_TICKS, (NIGHT_TICKS - g.nightT) / FADE_TICKS);
      if (g.nightT === NIGHT_TICKS >> 1) { g.themeStep++; g.themeT = 0; }
      if (g.nightT >= NIGHT_TICKS) { g.nightT = -1; g.nightK = 0; g.ev.push(g.themeStep % 4 === 0 ? 'era' : 'dawn'); }
    } else if (Math.floor(g.score / NIGHT_EVERY) > g.night) {
      g.night++; g.nightT = 0; g.nightK = 0; g.ev.push('night');
    }
    if (g.themeT < THEME_FADE) g.themeT++;
  }

  /* Отпечаток состояния — для проверки детерминизма */
  function stateHash(g) {
    let h = 0x811c9dc5;
    const mix = v => { const s = String(Math.round(v * 1000)); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } };
    mix(g.tick); mix(g.speed); mix(g.dist); mix(g.dino.y); mix(g.dino.vy); mix(g.dino.duck ? 1 : 0); mix(g.rs);
    for (const o of g.obs) { mix(o.id); mix(o.x); mix(o.y); mix(o.size); }
    return h >>> 0;
  }

  /* ── Привязка к реальному времени ──
   * Тик n охватывает время (t0 + (n−1)·Δ, t0 + n·Δ]. События ввода с метками времени применяются
   * к тому тику, в который попали, — результат не зависит от частоты кадров (30/60/120/144 Гц).
   * Кадр сильно опоздал (фон, подвисание) — время не догоняем, а сдвигаем (игра «ждёт»). */
  class Driver {
    constructor(onTick) { this.onTick = onTick; this.t0 = 0; this.n = 0; this.q = []; this.held = { jump: false, duck: false }; }
    reset(t0) { this.t0 = t0; this.n = 0; this.q.length = 0; }
    resume(now) { this.t0 = now - this.n * TICK_MS; }               // после паузы — без «догона»
    push(t, kind) {                                                  // kind: jd ju dd du
      let i = this.q.length;
      while (i > 0 && this.q[i - 1].t > t) i--;
      this.q.splice(i, 0, { t, kind });
    }
    advance(now, maxTicks) {
      maxTicks = maxTicks || 8;
      let target = Math.floor((now - this.t0) / TICK_MS + 1e-9);
      if (target - this.n > maxTicks) { this.t0 += (target - this.n - maxTicks) * TICK_MS; target = this.n + maxTicks; }
      let ticks = 0;
      while (this.n < target) {
        this.n++; ticks++;
        const tEnd = this.t0 + this.n * TICK_MS;
        const inp = { jump: this.held.jump, duck: this.held.duck, jp: false, dp: false };
        while (this.q.length && this.q[0].t <= tEnd) {
          const e = this.q.shift();
          if (e.kind === 'jd') { inp.jp = true; this.held.jump = true; }
          else if (e.kind === 'ju') this.held.jump = false;
          else if (e.kind === 'dd') { inp.dp = true; this.held.duck = true; }
          else if (e.kind === 'du') this.held.duck = false;
        }
        inp.jump = this.held.jump; inp.duck = this.held.duck;
        if (this.onTick(inp) === false) break;
      }
      return { ticks, alpha: Math.max(0, Math.min(1, (now - (this.t0 + this.n * TICK_MS)) / TICK_MS)) };
    }
  }

  /* ── Перенос рекорда прежней версии ──
   * Раньше очки шли быстрее: +скорость×0,15 за тик, скорость 5 и +0,4 каждые 500 тиков.
   * Пересчитываем по времени забега: сколько тиков нужно было продержаться ради такого счёта
   * и сколько очков за это же время даёт «Классика». */
  function legacyConvert(old) {
    old = +old;
    if (!(old > 0)) return 0;
    let s = 0, spd = 5, t = 0, dist = 0, sp = MODES.classic.start;
    while (s < old && t < 400000) {
      t++;
      if (t % 500 === 0) spd += 0.4;
      s += spd * 0.15;
      dist += sp; sp = Math.min(MODES.classic.max, sp + MODES.classic.acc);
    }
    return Math.floor(dist * SCORE_K);
  }

  /* Скорость → множитель для показа (×1.0 = старт «Классики») */
  const speedMul = sp => sp / MODES.classic.start;

  return {
    TICK_MS, W, GROUND, DINO_X, RUN_W, RUN_H, DUCK_W, DUCK_H, TOP0, PH, SCORE_K, NIGHT_EVERY, NIGHT_TICKS, FADE_TICKS,
    THEME_FADE, TYPES, MODES, SHAPE, HIT, MIN_Y,
    create, begin, step, worldTick, collide, newDino, dinoStep, dinoBoxes, hitsObstacle, obstacleRel,
    theme, prevTheme, era, stateHash, Driver, hashStr, dailySeed, legacyConvert, speedMul, rnd
  };
})();
