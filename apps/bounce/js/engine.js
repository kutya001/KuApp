'use strict';
/* ═══════════════════════════════════════════════════════════════
 * BOUNCE CLASSIC — ядро: разбор уровня, физика мяча, объекты, события.
 * Единица длины — клетка, время — секунды, ось y — вниз. Шаг физики фиксированный (1/240 с),
 * поэтому игра одинакова на 60 и 120 Гц.
 * Размеры мяча — как в оригинальной Bounce: маленький прыгает высоко, тонет в воде и пролезает в трубы
 * шириной в клетку; большой (после насоса) прыгает ниже, плавает и в узкие ходы не пролезает.
 * ═════════════════════════════════════════════════════════════ */
const BCore = (function () {
  'use strict';

  /* ── Клетки ── */
  const T = { EMPTY: 0, BRICK: 1, SL_R: 2, SL_L: 3, RUBBER: 4, SP_U: 6, SP_D: 7, SP_L: 8, SP_R: 9, CSL_R: 10, CSL_L: 11 };
  const CHAR = { '#': T.BRICK, '/': T.SL_R, '\\': T.SL_L, 'R': T.RUBBER, '^': T.SP_U, 'v': T.SP_D, '<': T.SP_L, '>': T.SP_R, 'q': T.CSL_R, 'p': T.CSL_L };
  const RING_OUT = 0.3, POST_R = 0.1;
  const isSolidT = t => t === T.BRICK || t === T.SL_R || t === T.SL_L || t === T.RUBBER || t === T.CSL_R || t === T.CSL_L;
  const isSpikeT = t => t >= T.SP_U && t <= T.SP_R;

  /* ── Физика ── [маленький, большой] */
  const P = {
    dt: 1 / 240,
    g: 27,
    r: [0.42, 0.86],
    vmax: [5.6, 4.7], acc: [32, 24], accAir: [19, 13], fric: 17, fricAir: 2.5,
    // высота прыжка ≈ v²/2g: маленький ≈ 2,7 клетки (стенка в 2 клетки — да, в 3 — нет), большой ≈ 1,6 (ступень в 1 клетку)
    jump: [12.1, 9.3],
    bounceMin: 4.2, bounceK: 0.34, wallK: 0.18,
    // резиновый пол: прыжок с него выше (×rubberK), мяч отскакивает упруго (rubberE), с прыжком — почти на высоту падения
    rubberK: 1.36, rubberE: 0.62, rubberKeep: 0.9,
    // супер-прыжок: 15 с прыжки ×superK (маленький ≈ 6,5 клетки, большой ≈ 3,9)
    superK: 1.55, superT: 15,
    jumpMax: 23, vterm: 23,
    waterLift: [0.72, 2.05],      // выталкивание (доля g при полном погружении): маленький тонет, большой всплывает
    waterDrag: [2.6, 3.4], waterVmax: 0.68, waterJump: [0.9, 1.1],   // маленький выпрыгивает только из мелкой воды (глубина ≤ 2), большой — на берег до 1 клетки выше воды
    speedK: 1.65, speedT: 10, gravT: 8,
    coyote: 0.09, jumpCD: 0.16
  };

  /* ── Разбор уровня ──
   * map — строки одинаковой длины; символы:
   *  # кирпич   / \ склоны (подъём вправо / влево)   q p — склоны на потолке   R — резиновый пол (синий)
   *  ^ v < > — иглы (вверх, вниз, влево, вправо)   ~ — вода (ещё вода — прямоугольники level.water)
   *  o — маленькое кольцо (пролететь по горизонтали, проём 1 клетка)   O — большое (проём 2 клетки, ниже — '|')
   *  - — маленькое кольцо «лёжа» (пролететь сверху вниз или снизу вверх)   = — большое «лёжа» (правее — '_')
   *  C — кристалл — контрольная точка   L — кристальный шар (жизнь)   U — насос (большой мяч)   D — сдуватель (маленький)
   *  J — кристалл супер-прыжка (15 с)   S — ускорение   G — антигравитация   N — обычная тяжесть (в уровнях Bounce Classic не используются)
   *  E — выход (дверь 1×2: E и клетка над ней)   @ — старт (& — старт большим мячом)
   * level.jacks: [x, y, dx, dy, длина, скорость] — джек (колючий крест) ходит по отрезку туда и обратно
   * (прежнее имя поля — spiders, тоже понимается). */
  function parseLevel(def) {
    const rows = def.map, h = rows.length, w = Math.max(...rows.map(s => s.length));
    const tiles = new Uint8Array(w * h), water = new Uint8Array(w * h);
    const L = { w, h, tiles, water, rings: [], items: [], checks: [], door: null, start: null, startBig: false, name: def.name, par: def.par || 90 };
    for (let r = 0; r < h; r++) {
      const s = rows[r];
      for (let c = 0; c < w; c++) {
        const ch = s[c] || ' ', i = r * w + c;
        if (CHAR[ch] !== undefined) tiles[i] = CHAR[ch];
        else if (ch === '~') water[i] = 1;
        // кольцо: столбики чуть за краями клеток — стоящее на полу пропускает катящийся мяч
        else if (ch === 'o') L.rings.push({ x: c + 0.5, y: r - RING_OUT, len: 1 + 2 * RING_OUT, vert: true, big: false });
        else if (ch === 'O') L.rings.push({ x: c + 0.5, y: r - RING_OUT, len: 2 + 2 * RING_OUT, vert: true, big: true });
        else if (ch === '-') L.rings.push({ x: c - RING_OUT, y: r + 0.5, len: 1 + 2 * RING_OUT, vert: false, big: false });
        else if (ch === '=') L.rings.push({ x: c - RING_OUT, y: r + 0.5, len: 2 + 2 * RING_OUT, vert: false, big: true });
        else if (ch === 'C') L.checks.push({ x: c + 0.5, y: r + 0.5 });
        else if (ch === 'L') L.items.push({ k: 'life', x: c + 0.5, y: r + 0.5 });
        else if (ch === 'U') L.items.push({ k: 'big', x: c + 0.5, y: r + 0.5, pad: true });
        else if (ch === 'D') L.items.push({ k: 'small', x: c + 0.5, y: r + 0.5, pad: true });
        // насос, сдуватель, супер-прыжок, ускорение и антигравитация не исчезают (после потери жизни нужны снова) —
        // срабатывают при каждом новом касании
        else if (ch === 'J') L.items.push({ k: 'super', x: c + 0.5, y: r + 0.5, pad: true });
        else if (ch === 'S') L.items.push({ k: 'speed', x: c + 0.5, y: r + 0.5, pad: true });
        else if (ch === 'G') L.items.push({ k: 'grav', x: c + 0.5, y: r + 0.5, pad: true });
        else if (ch === 'N') L.items.push({ k: 'norm', x: c + 0.5, y: r + 0.5, pad: true });
        else if (ch === 'E') L.door = { c, r: r - 1, w: 1, h: 2 };
        else if (ch === '@') L.start = { x: c + 0.5, y: r + 1 - P.r[0] - 0.001 };
        else if (ch === '&') { L.start = { x: c + 0.5, y: r + 1 - P.r[1] - 0.001 }; L.startBig = true; }
      }
    }
    for (const [x0, y0, x1, y1] of def.water || []) for (let r = y0; r <= y1; r++) for (let c = x0; c <= x1; c++) if (!isSolidT(tiles[r * w + c])) water[r * w + c] = 1;
    L.jacks = (def.jacks || def.spiders || []).map(([x, y, dx, dy, len, sp]) => { const n = Math.hypot(dx, dy) || 1; return { x0: x + 0.5, y0: y + 0.5, dx: dx / n, dy: dy / n, len, sp, x: x + 0.5, y: y + 0.5 }; });
    if (!L.start) throw new Error('нет старта (@)');
    if (!L.door) throw new Error('нет выхода (E)');
    if (!L.rings.length) throw new Error('нет колец');
    return L;
  }

  /* ── Геометрия ── */
  // ближайшая точка отрезка AB к точке (px, py)
  function closestSeg(ax, ay, bx, by, px, py) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return [ax + dx * t, ay + dy * t];
  }
  // расстояние от точки до треугольника (0 — внутри)
  function distTri(px, py, a, b, c) {
    const s1 = (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]);
    const s2 = (c[0] - b[0]) * (py - b[1]) - (c[1] - b[1]) * (px - b[0]);
    const s3 = (a[0] - c[0]) * (py - c[1]) - (a[1] - c[1]) * (px - c[0]);
    if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return 0;
    let best = Infinity;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { const q = closestSeg(u[0], u[1], v[0], v[1], px, py); best = Math.min(best, Math.hypot(px - q[0], py - q[1])); }
    return best;
  }
  // треугольник игл клетки (для столкновения — чуть меньше рисунка)
  function spikeTri(t, c, r) {
    if (t === T.SP_U) return [[c + 0.08, r + 1], [c + 0.5, r + 0.3], [c + 0.92, r + 1]];
    if (t === T.SP_D) return [[c + 0.08, r], [c + 0.5, r + 0.7], [c + 0.92, r]];
    if (t === T.SP_L) return [[c + 1, r + 0.08], [c + 0.3, r + 0.5], [c + 1, r + 0.92]];
    return [[c, r + 0.08], [c + 0.7, r + 0.5], [c, r + 0.92]];
  }
  const JACK_HIT = 0.34;          // радиус «колючек» джека для столкновения (к радиусу мяча)
  // куда можно сдвинуть мяч при смене размера: сетка смещений, ближние — первыми
  const RESIZE_TRIES = (() => {
    const out = [];
    for (let ix = -5; ix <= 5; ix++) for (const oy of [0, -0.3, 0.3, -0.6]) out.push([ix * 0.3, oy]);
    return out.sort((a, b) => Math.hypot(a[0], a[1] * 1.5) - Math.hypot(b[0], b[1] * 1.5));
  })();

  /* ── Мир: состояние уровня ── */
  class World {
    constructor(def) {
      this.def = def;
      this.L = parseLevel(def);
      this.lives = 3;
      this.score = 0;
      this.time = 0;
      this.deaths = 0;
      this.events = [];
      this.ringsLeft = this.L.rings.length;
      this.ringDone = new Uint8Array(this.L.rings.length);
      this.itemTaken = new Uint8Array(this.L.items.length);
      this.checkGot = new Uint8Array(this.L.checks.length);
      this.checkOn = -1;
      this.spawn = { x: this.L.start.x, y: this.L.start.y, big: this.L.startBig };
      this.won = false; this.over = false;
      this.placeBall(this.spawn);
    }
    // мяч на точке возрождения: размер — как при взятии точки, бонусы (супер-прыжок и др.) пропадают
    placeBall(s) {
      this.big = !!s.big;
      this.r = P.r[this.big ? 1 : 0];
      this.x = s.x; this.y = s.y;
      this.px = this.x; this.py = this.y;
      this.vx = 0; this.vy = 0;
      this.ground = false; this.coyote = 0; this.jumpCD = 0; this.groundT = 0;
      this.onRubber = false; this.landV = 0;
      this.superT = 0; this.speedT = 0; this.gravT = 0;
      this.dead = 0;              // > 0 — лопнул (секунды до возрождения)
      this.inPad = null;
      this.squash = 0;            // деформация при ударе (для рисунка)
      this.rot = 0;               // угол поворота (для рисунка)
      this.wet = 0;
    }
    tile(c, r) { return c < 0 || r < 0 || c >= this.L.w || r >= this.L.h ? T.BRICK : this.L.tiles[r * this.L.w + c]; }
    // закрытая дверь — тоже стена
    solidAt(c, r) {
      const t = this.tile(c, r);
      if (isSolidT(t)) return t;
      const d = this.L.door;
      if (d && this.ringsLeft > 0 && c >= d.c && c < d.c + d.w && r >= d.r && r < d.r + d.h) return T.BRICK;
      return 0;
    }
    isWater(c, r) { return c >= 0 && r >= 0 && c < this.L.w && r < this.L.h && this.L.water[r * this.L.w + c] === 1; }
    // открытые (не граничащие с другой стеной) рёбра клетки: [ax, ay, bx, by] с наружной стороной слева от A→B
    edges(c, r, t, out) {
      const S = (cc, rr) => this.solidAt(cc, rr);
      // закрыта ли целиком сторона side соседней клетки (та, что обращена к нашей)
      const full = (cc, rr, side) => {
        const n = S(cc, rr);
        if (!n) return false;
        if (n === T.BRICK || n === T.RUBBER) return true;
        // склон заполнен с двух сторон: '/' — низ и право, '\' — низ и лево, q — верх и право, p — верх и лево
        if (n === T.SL_R) return side === 'bottom' || side === 'right';
        if (n === T.SL_L) return side === 'bottom' || side === 'left';
        if (n === T.CSL_R) return side === 'top' || side === 'right';
        if (n === T.CSL_L) return side === 'top' || side === 'left';
        return false;
      };
      const x0 = c, y0 = r, x1 = c + 1, y1 = r + 1;
      if (t === T.BRICK || t === T.RUBBER) {
        if (!full(c, r - 1, 'bottom')) out.push([x0, y0, x1, y0, t, 'top']);       // верх (наружу — вверх)
        if (!full(c + 1, r, 'left')) out.push([x1, y0, x1, y1, t, 'right']);
        if (!full(c, r + 1, 'top')) out.push([x1, y1, x0, y1, t, 'bottom']);
        if (!full(c - 1, r, 'right')) out.push([x0, y1, x0, y0, t, 'left']);
      } else if (t === T.SL_R) {                 // '/': заполнен низ-право
        out.push([x0, y1, x1, y0, t, 'slope']);
        if (!full(c + 1, r, 'left')) out.push([x1, y0, x1, y1, t, 'right']);
        if (!full(c, r + 1, 'top')) out.push([x1, y1, x0, y1, t, 'bottom']);
      } else if (t === T.SL_L) {                 // '\': заполнен низ-лево
        out.push([x0, y0, x1, y1, t, 'slope']);
        if (!full(c, r + 1, 'top')) out.push([x1, y1, x0, y1, t, 'bottom']);
        if (!full(c - 1, r, 'right')) out.push([x0, y1, x0, y0, t, 'left']);
      } else if (t === T.CSL_R) {                // потолочный, заполнен верх-право
        out.push([x1, y1, x0, y0, t, 'slope']);
        if (!full(c, r - 1, 'bottom')) out.push([x0, y0, x1, y0, t, 'top']);
        if (!full(c + 1, r, 'left')) out.push([x1, y0, x1, y1, t, 'right']);
      } else if (t === T.CSL_L) {                // потолочный, заполнен верх-лево
        out.push([x1, y0, x0, y1, t, 'slope']);
        if (!full(c, r - 1, 'bottom')) out.push([x0, y0, x1, y0, t, 'top']);
        if (!full(c - 1, r, 'right')) out.push([x0, y1, x0, y0, t, 'left']);
      }
    }
    // столбики колец — твёрдые кружки
    ringPosts(r) {
      if (r.vert) return [[r.x, r.y], [r.x, r.y + r.len]];
      return [[r.x, r.y], [r.x + r.len, r.y]];
    }
    // доля мяча в воде (по 7 точкам вертикального диаметра)
    waterFrac(x, y, rad) {
      let k = 0;
      for (let q = 0; q < 7; q++) { const yy = y - rad + (q + 0.5) * (2 * rad / 7); if (this.isWater(Math.floor(x), Math.floor(yy))) k++; }
      return k / 7;
    }
    // свободно ли место для мяча радиуса rad в точке (для «надуть»)
    fits(x, y, rad) {
      const c0 = Math.floor(x - rad - 1), c1 = Math.floor(x + rad + 1), r0 = Math.floor(y - rad - 1), r1 = Math.floor(y + rad + 1);
      const tmp = [];
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const t = this.solidAt(c, r); if (!t) continue;
        tmp.length = 0; this.edges(c, r, t, tmp);
        for (const e of tmp) { const q = closestSeg(e[0], e[1], e[2], e[3], x, y); if (Math.hypot(x - q[0], y - q[1]) < rad - 0.02) return false; }
        // центр внутри квадрата — тоже нет
        if ((t === T.BRICK || t === T.RUBBER) && x > c && x < c + 1 && y > r && y < r + 1) return false;
      }
      for (const rg of this.L.rings) for (const [px, py] of this.ringPosts(rg)) if (Math.hypot(x - px, y - py) < rad + POST_R) return false;
      return true;
    }

    /* ── Шаг физики ── */
    // копия состояния (уровень общий) — для проверки уровней перебором
    clone() {
      const w = Object.create(World.prototype);
      Object.assign(w, this);
      w.ringDone = this.ringDone.slice(); w.itemTaken = this.itemTaken.slice(); w.checkGot = this.checkGot.slice();
      w.spawn = Object.assign({}, this.spawn); w.events = [];
      return w;
    }
    // положение джека — функция времени (туда-обратно, плавный разворот на концах)
    jackPos(j) {
      const ph = (this.time * j.sp / j.len) % 2, k = ph < 1 ? ph : 2 - ph, e = k * k * (3 - 2 * k);
      return [j.x0 + j.dx * j.len * e, j.y0 + j.dy * j.len * e];
    }
    // скорость прыжка сейчас (резина, супер-прыжок, вода)
    jumpSpeed(big, f) {
      let v = P.jump[big] * (this.onRubber ? P.rubberK : 1) * (this.superT > 0 ? P.superK : 1);
      if (this.onRubber) v = Math.max(v, this.landV * P.rubberKeep);     // упал на резину с высоты — подбросит почти на ту же высоту
      if (f > 0.3) v *= P.waterJump[big];
      return Math.min(v, P.jumpMax);
    }
    step(inp) {
      const dt = P.dt;
      if (this.won || this.over) return;
      this.time += dt;
      if (this.dead > 0) {
        this.dead -= dt;
        if (this.dead <= 0) {
          if (this.lives <= 0) { this.over = true; this.events.push(['over']); return; }
          this.placeBall(this.spawn);
          this.events.push(['respawn']);
        }
        return;
      }
      const big = this.big ? 1 : 0, gdir = this.gravT > 0 ? -1 : 1;
      if (this.superT > 0) { this.superT -= dt; if (this.superT <= 0) { this.superT = 0; this.events.push(['superEnd']); } }
      if (this.speedT > 0) { this.speedT -= dt; if (this.speedT <= 0) this.events.push(['speedEnd']); }
      if (this.gravT > 0) { this.gravT -= dt; if (this.gravT <= 0) this.events.push(['gravEnd']); }
      this.jumpCD -= dt; this.coyote -= dt;
      const f = gdir > 0 ? this.waterFrac(this.x, this.y, this.r) : 0;
      if (f > 0 && this.wet === 0 && Math.abs(this.vy) > 3) this.events.push(['splash', this.x, this.y]);
      this.wet = f;
      // по горизонтали
      const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      let vmax = P.vmax[big] * (this.speedT > 0 ? P.speedK : 1) * (f > 0.5 ? P.waterVmax : 1);
      if (dir) {
        const a = (this.ground ? P.acc[big] : P.accAir[big]) * (this.speedT > 0 ? 1.4 : 1);
        if (this.vx * dir < vmax) this.vx = Math.min(vmax, this.vx * dir + a * dt) * dir;
      } else {
        const fr = (this.ground ? P.fric : P.fricAir) * dt;
        this.vx = Math.abs(this.vx) <= fr ? 0 : this.vx - Math.sign(this.vx) * fr;
      }
      if (Math.abs(this.vx) > vmax) this.vx -= Math.sign(this.vx) * Math.min(Math.abs(this.vx) - vmax, 9 * dt);   // разгон сверх предела гаснет плавно
      // по вертикали: тяжесть, вода
      let ay = P.g * gdir;
      if (f > 0) {
        ay = P.g * (1 - P.waterLift[big] * f);
        const k = Math.exp(-P.waterDrag[big] * f * dt);
        this.vy *= k; this.vx *= Math.exp(-0.8 * f * dt);
      }
      this.vy += ay * dt;
      if (Math.abs(this.vy) > P.vterm) this.vy = Math.sign(this.vy) * P.vterm;
      // прыжок (держать — прыгает снова при каждом касании, как в оригинале)
      if (inp.jump && this.jumpCD <= 0) {
        const floating = big && f > 0.2 && f < 0.85;     // большой мяч отталкивается и от воды
        if (this.ground || this.coyote > 0 || floating) {
          this.vy = -gdir * this.jumpSpeed(big, f);
          this.events.push([this.onRubber && this.ground ? 'rjump' : 'jump']);
          this.ground = false; this.coyote = 0; this.jumpCD = P.jumpCD; this.onRubber = false;
        }
      }
      this.px = this.x; this.py = this.y;
      this.x += this.vx * dt; this.y += this.vy * dt;
      this.collide(gdir, big);
      if (this.ground) { this.coyote = P.coyote; this.groundT += dt; } else this.groundT = 0;
      this.rot += this.vx * dt / this.r;
      this.squash *= Math.exp(-10 * dt);
      if (this.y > this.L.h + 2 || this.y < -3) { this.die('fall'); return; }
      this.interact();
    }

    collide(gdir, big) {
      const r = this.r, ux = 0, uy = -gdir;      // «вверх» с учётом антигравитации
      let ground = false, rub = false, landV = 0;
      const list = [];
      for (let it = 0; it < 4; it++) {
        let best = null;
        const c0 = Math.floor(this.x - r) - 1, c1 = Math.floor(this.x + r) + 1, r0 = Math.floor(this.y - r) - 1, r1 = Math.floor(this.y + r) + 1;
        for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) {
          const t = this.solidAt(cc, rr); if (!t) continue;
          list.length = 0; this.edges(cc, rr, t, list);
          for (const e of list) {
            const [ax, ay, bx, by] = e;
            // наружная нормаль ребра (слева от A→B при y вниз): (dy, -dx)
            let nx = by - ay, ny = -(bx - ax); const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
            // центр за ребром (внутри стены) — не это ребро
            if ((this.x - ax) * nx + (this.y - ay) * ny < -r * 0.6) continue;
            const q = closestSeg(ax, ay, bx, by, this.x, this.y);
            let dx = this.x - q[0], dy = this.y - q[1];
            const d = Math.hypot(dx, dy);
            if (d >= r) continue;
            if (d > 1e-6) { dx /= d; dy /= d; } else { dx = nx; dy = ny; }
            if (dx * nx + dy * ny < 0) continue;          // ближайшая точка «со спины» ребра
            const pen = r - d;
            if (!best || pen > best.pen) best = { pen, nx: dx, ny: dy, t, side: e[5] };
          }
        }
        for (const rg of this.L.rings) {
          if (Math.abs(rg.x - this.x) > 3 || Math.abs(rg.y - this.y) > 3) continue;
          for (const [px, py] of this.ringPosts(rg)) {
            const dx = this.x - px, dy = this.y - py, d = Math.hypot(dx, dy), rr = r + POST_R;
            if (d < rr && d > 1e-6 && (!best || rr - d > best.pen)) best = { pen: rr - d, nx: dx / d, ny: dy / d, t: T.BRICK, side: 'post' };
          }
        }
        if (!best) break;
        const { nx, ny, pen } = best;
        this.x += nx * (pen + 1e-4); this.y += ny * (pen + 1e-4);
        const vn = this.vx * nx + this.vy * ny;
        const up = nx * ux + ny * uy;
        if (up > 0.55 && best.side !== 'post') {             // опора под мячом (столбик кольца опорой не считается)
          ground = true;
          // резиновый пол — сторона «под ногами» (с антигравитацией — нижняя)
          const isRub = best.t === T.RUBBER && best.side === (gdir > 0 ? 'top' : 'bottom');
          if (isRub) rub = true;
          if (vn < 0) {
            landV = Math.max(landV, -vn);
            if (-vn > P.bounceMin) {
              const k = isRub ? P.rubberE : P.bounceK;
              this.vx -= (1 + k) * vn * nx; this.vy -= (1 + k) * vn * ny;
              this.squash = Math.min(isRub ? 0.35 : 0.3, -vn * 0.02);
              this.events.push([isRub ? 'boing' : 'bounce', Math.min(1, -vn / 16)]);
            } else { this.vx -= vn * nx; this.vy -= vn * ny; }
          }
        } else if (vn < 0) {
          this.vx -= (1 + P.wallK) * vn * nx; this.vy -= (1 + P.wallK) * vn * ny;
          if (-vn > 6) this.events.push(['bump', Math.min(1, -vn / 16)]);
        }
      }
      this.ground = ground;
      if (ground) { this.onRubber = rub; this.landV = landV; }
      else if (this.coyote <= 0) { this.onRubber = false; this.landV = 0; }
    }

    die(why) {
      if (this.dead > 0 || this.won) return;
      this.dead = 1.1;
      this.lives--; this.deaths++;
      this.superT = 0;
      this.events.push(['die', this.x, this.y, why]);
    }

    interact() {
      const x = this.x, y = this.y, r = this.r;
      // иглы
      const c0 = Math.floor(x - r) - 1, c1 = Math.floor(x + r) + 1, r0 = Math.floor(y - r) - 1, r1 = Math.floor(y + r) + 1;
      for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) {
        const t = this.tile(cc, rr);
        if (!isSpikeT(t)) continue;
        const [a, b, c] = spikeTri(t, cc, rr);
        if (distTri(x, y, a, b, c) < r - 0.04) { this.die('spike'); return; }
      }
      // джеки
      for (const j of this.L.jacks) { const [jx, jy] = this.jackPos(j); if (Math.hypot(jx - x, jy - y) < r + JACK_HIT) { this.die('jack'); return; } }
      // кольца: центр мяча пересёк плоскость кольца между столбиками
      this.L.rings.forEach((rg, k) => {
        if (this.ringDone[k]) return;
        if (rg.vert) {
          if ((this.px - rg.x) * (x - rg.x) <= 0 && this.px !== x && y > rg.y && y < rg.y + rg.len) this.takeRing(rg, k);
        } else if ((this.py - rg.y) * (y - rg.y) <= 0 && this.py !== y && x > rg.x && x < rg.x + rg.len) this.takeRing(rg, k);
      });
      // контрольные точки (кристаллы): мяч вернётся сюда того же размера, что был при касании
      this.L.checks.forEach((ch, k) => {
        if (Math.hypot(ch.x - x, ch.y - y) > r + 0.4) return;
        const sp = { x: ch.x, y: ch.y + 0.5 - this.r - 0.001, big: this.big };
        if (this.checkOn === k && this.spawn.big === sp.big) return;
        const first = this.checkOn !== k;
        this.checkOn = k;
        if (!this.checkGot[k]) { this.checkGot[k] = 1; this.score += 50; }
        this.spawn = sp;
        if (first) this.events.push(['check', ch.x, ch.y]);
      });
      // предметы
      let inPad = null;
      for (let k = 0; k < this.L.items.length; k++) {
        const it = this.L.items[k];
        if (it.pad) {
          const d = Math.hypot(it.x - x, it.y - y);
          if (d < r + (it.k === 'big' || it.k === 'small' ? 0.32 : 0.36)) inPad = k;
          continue;
        }
        if (this.itemTaken[k]) continue;
        if (Math.hypot(it.x - x, it.y - y) > r + 0.36) continue;
        this.itemTaken[k] = 1;
        if (it.k === 'life') { if (this.lives < 5) this.lives++; else this.score += 200; this.score += 100; this.events.push(['life', it.x, it.y]); }
      }
      if (inPad !== null && inPad !== this.inPad) {
        const it = this.L.items[inPad], first = !this.itemTaken[inPad];
        if (it.k === 'super') { this.superT = P.superT; if (first) this.score += 50; this.itemTaken[inPad] = 1; this.events.push(['super', it.x, it.y]); }
        else if (it.k === 'speed') { this.speedT = P.speedT; if (first) this.score += 25; this.itemTaken[inPad] = 1; this.events.push(['speed', it.x, it.y]); }
        else if (it.k === 'grav') { this.gravT = P.gravT; if (first) this.score += 25; this.itemTaken[inPad] = 1; this.vy *= 0.3; this.events.push(['grav', it.x, it.y]); }
        else if (it.k === 'norm') { if (this.gravT > 0) { this.gravT = 0; this.vy *= 0.3; this.itemTaken[inPad] = 1; this.events.push(['norm', it.x, it.y]); } }
        else this.resize(it.k === 'big', it);
      }
      this.inPad = inPad;
      // выход
      const d = this.L.door;
      if (this.ringsLeft === 0 && x > d.c - 0.05 && x < d.c + d.w + 0.05 && y > d.r && y < d.r + d.h + 0.05) {
        this.won = true;
        this.events.push(['win']);
      }
    }
    takeRing(rg, k) {
      this.ringDone[k] = 1;
      this.ringsLeft--;
      this.score += 100;
      this.events.push(['ring', rg.x + (rg.vert ? 0 : rg.len / 2), rg.y + (rg.vert ? rg.len / 2 : 0), this.ringsLeft]);
      if (this.ringsLeft === 0) this.events.push(['door']);
    }
    // надуть / сдуть: большому нужно место — центр поднимается так, чтобы низ мяча остался на месте;
    // если тесно (насос в нише стены), мяч выходит в ближайшее свободное место — не дальше 1,5 клетки
    resize(toBig, pad) {
      if (toBig === this.big) return;
      const nr = P.r[toBig ? 1 : 0], gdir = this.gravT > 0 ? -1 : 1;
      const lift = (nr - this.r) * gdir;
      const tries = RESIZE_TRIES.map(([ox, oy]) => [ox, oy - lift]);
      for (const [ox, oy] of tries) {
        if (this.fits(this.x + ox, this.y + oy, nr)) {
          this.x += ox; this.y += oy;
          this.big = toBig; this.r = nr;
          this.events.push([toBig ? 'grow' : 'shrink', this.x, this.y]);
          return;
        }
      }
      this.events.push(['nofit', pad.x, pad.y]);
    }
    // «лопнуть» по кнопке в паузе — если мяч застрял (минус жизнь, возврат на контрольную точку)
    pop() { if (!this.won && !this.over && this.dead <= 0) this.die('self'); }
  }

  return { T, P, CHAR, RING_OUT, POST_R, JACK_HIT, parseLevel, World, isSolidT, isSpikeT, spikeTri, closestSeg };
})();
