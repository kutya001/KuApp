'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * НАСТОЛЬНЫЙ ТЕННИС · объёмный движок без DOM: мяч, стол, сетка, ракетки, судья, ИИ.
 *
 * Единицы настоящие — метры и секунды. x — поперёк стола, y — вдоль (вы у y = +1,37, соперник у −1,37),
 * z — вверх от крышки стола (пол — на −0,76). Мяч 40 мм: тяжесть, сопротивление воздуха и сила Магнуса
 * (вращение гнёт полёт), отскок — с трением, поэтому верхнее вращение ускоряет мяч от стола,
 * нижнее тормозит, боковое уводит. Дальше всё решает физика: сетка, трос, ребро стола, аут.
 *
 * Время — шаг PC.DT = 1/120 с, умноженный на scale (темп: на лёгких уровнях мяч «медленнее»), внутри —
 * подшаги не длиннее половины радиуса мяча: сквозь стол, сетку и ракетку мяч не проскакивает.
 * Счёт и порядок подач — PC.Score (общие правила с остальными режимами).
 * ═════════════════════════════════════════════════════════════════════════ */
const TT = (() => {
  const L = 1.37, HW = 0.7625, NET = 0.1525, NETW = 0.915, FLOOR = -0.76, THICK = 0.03, WALL_H = 1.37;
  const R = 0.02, G = 9.81;
  const DRAG = 0.125;                 // сопротивление воздуха: a = −DRAG·|v|·v
  const MAGNUS = 0.0034;              // a = MAGNUS · ω × v
  const SPIN_TAU = 6;                 // вращение в воздухе почти не гаснет
  const E_TABLE = 0.87, MU_TABLE = 0.24;
  const HOME = 1.62;                  // где стоит ракетка между ударами
  const REACH = 0.15;                 // полуширина ракетки с учётом радиуса мяча (чуть щедрее настоящей)
  const X_MAX = 0.98, Y_MIN = 0.7, Y_MAX = 2.05;
  const SERVE_AUTO = 10, SERVE_MIN = 0.35, POINT_PAUSE = 1.15, BREAK_PAUSE = 2.4, LET_PAUSE = 1.1;
  const { clamp, gauss, rng, Score, DT } = PC;
  const lerp = (a, b, t) => a + (b - a) * t;
  const dirOf = s => s === 0 ? -1 : 1;           // куда бьёт сторона s

  /* ── Мяч ── */
  const mkBall = () => ({ x: 0, y: 0, z: 0.2, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, px: 0, py: 0, pz: 0.2, rot: 0 });
  const speedOf = b => Math.hypot(b.vx, b.vy, b.vz);
  function fly(b, h) {
    const v = speedOf(b), k = DRAG * v, m = MAGNUS;
    const ax = -k * b.vx + m * (b.wy * b.vz - b.wz * b.vy);
    const ay = -k * b.vy + m * (b.wz * b.vx - b.wx * b.vz);
    const az = -k * b.vz + m * (b.wx * b.vy - b.wy * b.vx) - G;
    b.x += b.vx * h + ax * h * h / 2; b.y += b.vy * h + ay * h * h / 2; b.z += b.vz * h + az * h * h / 2;
    b.vx += ax * h; b.vy += ay * h; b.vz += az * h;
    const d = 1 - h / SPIN_TAU; b.wx *= d; b.wy *= d; b.wz *= d;
  }
  /* Отскок от поверхности с нормалью n: вдоль нормали — упругость e, вдоль поверхности — трение mu,
   * которое превращает вращение в скорость и обратно (мяч — полая сфера: доля сцепления 0,4). */
  function bounce(b, nx, ny, nz, e, mu) {
    const vn = b.vx * nx + b.vy * ny + b.vz * nz;
    if (vn >= 0) return 0;
    // скорость точки касания: v + ω × (−R·n), без составляющей вдоль нормали
    let ux = b.vx - vn * nx - R * (b.wy * nz - b.wz * ny);
    let uy = b.vy - vn * ny - R * (b.wz * nx - b.wx * nz);
    let uz = b.vz - vn * nz - R * (b.wx * ny - b.wy * nx);
    const u = Math.hypot(ux, uy, uz), jn = -(1 + e) * vn;
    b.vx += jn * nx; b.vy += jn * ny; b.vz += jn * nz;
    if (u > 1e-9) {
      const j = Math.min(0.4 * u, mu * jn) / u;
      ux *= -j; uy *= -j; uz *= -j;
      b.vx += ux; b.vy += uy; b.vz += uz;
      const k = 1.5 / R;                          // Δω = (−R·n × j)·1,5/R²
      b.wx -= k * (ny * uz - nz * uy); b.wy -= k * (nz * ux - nx * uz); b.wz -= k * (nx * uy - ny * ux);
    }
    return -vn;
  }
  // стол — плита с настоящими рёбрами; возвращает 'top' | 'edge' | 'side' | null
  function hitTable(b, y0) {
    if (b.z > R || b.z < -THICK - R) return null;
    const cx = clamp(b.x, -HW, HW), cy = clamp(b.y, y0, L), cz = clamp(b.z, -THICK, 0);
    let dx = b.x - cx, dy = b.y - cy, dz = b.z - cz, d = Math.hypot(dx, dy, dz);
    if (d >= R) return null;
    if (d < 1e-9) { dx = 0; dy = 0; dz = 1; d = 1; b.z = 0; }
    const nx = dx / d, ny = dy / d, nz = dz / d;
    b.x = cx + nx * (R + 1e-5); b.y = cy + ny * (R + 1e-5); b.z = cz + nz * (R + 1e-5);
    if (b.vx * nx + b.vy * ny + b.vz * nz >= 0) return null;
    bounce(b, nx, ny, nz, E_TABLE, MU_TABLE);
    return nz > 0.999 ? 'top' : nz > 0.35 ? 'edge' : 'side';
  }
  // сетка: полотно гасит мяч, верхний трос — подбрасывает; возвращает 'cord' | 'mesh' | null
  function hitNet(b) {
    if (Math.abs(b.y) >= R || b.z >= NET + R || b.z < 0 || Math.abs(b.x) > NETW + R) return null;
    const cz = Math.min(b.z, NET), dz = b.z - cz, d = Math.hypot(b.y, dz);
    if (d >= R) return null;
    if (b.z > NET - 0.004) {
      const from = b.vy > 0 ? -1 : 1, dd = Math.max(d, 1e-6);
      let ny = b.y / dd, nz = dz / dd;
      if (d < 1e-6) { ny = from; nz = 0; }
      if (nz < 0.25) { nz = 0.25; ny = Math.sign(ny || from) * Math.sqrt(1 - nz * nz); }
      b.y = ny * (R + 1e-5); b.z = Math.max(b.z, NET + nz * (R + 1e-5));
      if (bounce(b, 0, ny, nz, 0.25, 0.2) <= 0) return null;
      return 'cord';
    }
    const s = b.vy > 0 ? -1 : 1;
    if (Math.sign(b.y || s) !== s) return null;    // уже отошёл от полотна
    b.y = s * (R + 1e-4); b.vy = -b.vy * 0.09; b.vx *= 0.45; b.vz *= 0.6;
    b.wx *= 0.3; b.wy *= 0.3; b.wz *= 0.3;
    return 'mesh';
  }
  // поднятая половина стола (тренировка у стенки)
  function hitWall(b) {
    if (b.y >= R || b.vy >= 0 || b.y < -0.1 || Math.abs(b.x) > HW + R || b.z > WALL_H || b.z < 0) return false;
    b.y = R + 1e-5;
    bounce(b, 0, 1, 0, 0.84, 0.2);
    return true;
  }

  /* ── Расчёт полёта наперёд: без сетки, до первого касания стола или пола ── */
  function landing(b0, wall) {
    const b = Object.assign({}, b0), h = 1 / 240;
    let netZ = null, t = 0;
    for (; t < 3; t += h) {
      const y = b.y;
      fly(b, h);
      if (wall && hitWall(b)) netZ = b.z;
      else if (netZ === null && (y > 0) !== (b.y > 0)) netZ = b.z;
      if (b.vz < 0 && b.z <= R && b.z > -0.12) return { x: b.x, y: b.y, t, netZ, b };
      if (b.z < FLOOR) break;
    }
    return { x: b.x, y: b.y, t, netZ, b };
  }
  /* Подобрать начальную скорость: мяч из точки b летит со скоростью vh вдоль стола и вращением
   * приземляется в (tx, ty). Если мешает сетка (запас margin) — медленнее и выше. */
  function solve(b, tx, ty, vh, margin, wall) {
    const dir = wall ? -1 : Math.sign(ty - b.y) || 1;
    let best = null;
    for (let tries = 0; tries < 12; tries++) {
      const dist = wall ? b.y + ty : Math.abs(ty - b.y);
      let vz = dist / vh * G / 2 - Math.max(0, b.z) * 1.2, vx = (tx - b.x) / (dist / vh), r = null;
      b.vy = dir * vh;
      for (let i = 0; i < 9; i++) {
        b.vx = vx; b.vz = vz;
        r = landing(b, wall);
        const got = wall ? b.y + r.y : Math.abs(r.y - b.y), dd = dist - got;
        vz = clamp(vz + dd / vh * G / 2 * 0.8, -6, 7); vx += (tx - r.x) / Math.max(0.15, r.t);
        if (Math.abs(dd) < 0.01 && Math.abs(tx - r.x) < 0.01) break;
      }
      best = r;
      if (margin == null || (r.netZ !== null && r.netZ > NET + R + margin)) break;
      vh *= 0.94;
    }
    return best;
  }
  /* Подача: удар о свою половину, перелёт через сетку, приземление около ty. Перебор — доли миллисекунды. */
  function solveServe(b, side, tx, ty, wantV) {
    const dir = dirOf(side), w = [b.wx, b.wy, b.wz], at = [b.x, b.y, b.z];
    let best = null, bestC = Infinity;
    const run = (vx, vh, vz) => {
      const q = mkBall();
      [q.x, q.y, q.z] = at; [q.wx, q.wy, q.wz] = w; q.vx = vx; q.vy = dir * vh; q.vz = vz;
      const a = landing(q);
      if (Math.abs(a.y) > L - 0.03 || Math.sign(a.y) !== -dir) return null;
      a.b.z = R; bounce(a.b, 0, 0, 1, E_TABLE, MU_TABLE);
      const c = landing(a.b);
      return { y1: a.y, x: c.x, y: c.y, netZ: c.netZ, t: a.t + c.t };
    };
    for (let vz = -2.6; vz <= 0.9; vz += 0.25) for (let vh = 2.4; vh <= 6.6; vh += 0.3) {
      const r = run(0, vh, vz);
      if (!r || r.netZ === null || r.netZ < NET + R + 0.035) continue;
      const c = Math.abs(r.y - ty) + 0.12 * Math.abs(vh - wantV) + Math.max(0, r.netZ - 0.42) * 0.8;
      if (c < bestC) { bestC = c; best = { vh, vz }; }
    }
    if (!best) best = { vh: 4, vz: -0.8 };
    let vx = 0;
    for (let i = 0; i < 4; i++) { const r = run(vx, best.vh, best.vz); if (r) vx += (tx - r.x) / Math.max(0.3, r.t); }
    b.vx = vx; b.vy = dir * best.vh; b.vz = best.vz;
  }

  /* ═══ ИИ ═══
   * react — когда заметил удар, с; v — скорость ног, м/с; read — ошибка прогноза точки встречи, м;
   * err — разброс попадания в стол, м; power — любовь к сильным ударам; spin — умение читать вращение;
   * net — шанс зацепить сетку сам по себе; whiff — шанс махнуть мимо. */
  const LEVELS = [
    { react: 0.32, v: 1.4, read: 0.088, err: 0.18, power: 0.08, spin: 0.05, net: 0.07, whiff: 0.065 },
    { react: 0.25, v: 1.9, read: 0.072, err: 0.14, power: 0.32, spin: 0.4, net: 0.045, whiff: 0.032 },
    { react: 0.21, v: 2.25, read: 0.056, err: 0.112, power: 0.58, spin: 0.75, net: 0.033, whiff: 0.022 },
    { react: 0.17, v: 2.7, read: 0.042, err: 0.088, power: 0.8, spin: 1, net: 0.024, whiff: 0.013 }
  ];
  // характеры: сила, разброс, ширина прицела (доля полуширины стола), доля крученых/резаных и ошибки
  const STYLES = {
    even:     { power: 1, err: 1, amp: 0.55, side: 0.15, chop: 0.15, aim: 'random', miss: 1 },
    calm:     { power: 0.5, err: 0.9, amp: 0.3, side: 0, chop: 0.1, aim: 'random', miss: 1 },
    wall:     { power: 0.35, err: 0.72, amp: 0.35, side: 0, chop: 0.55, aim: 'random', miss: 0.6 },
    hasty:    { power: 1.6, err: 1.3, amp: 0.7, side: 0.2, chop: 0, aim: 'random', miss: 1.5 },
    spinner:  { power: 0.8, err: 1, amp: 0.55, side: 0.85, chop: 0.3, aim: 'random', miss: 1 },
    attacker: { power: 1.35, err: 1.12, amp: 0.74, side: 0.25, chop: 0, aim: 'away', miss: 1.2 },
    sniper:   { power: 0.9, err: 0.8, amp: 0.88, side: 0.2, chop: 0.15, aim: 'away', miss: 0.9 },
    master:   { power: 1.15, err: 0.85, amp: 0.82, side: 0.5, chop: 0.2, aim: 'away', miss: 0.8 }
  };
  function aiParams(skill, ch) {
    const s = clamp(+skill || 0, 0, 1) * 3, i = Math.min(2, Math.floor(s)), P = {};
    for (const k in LEVELS[0]) P[k] = lerp(LEVELS[i][k], LEVELS[i + 1][k], s - i);
    const C = STYLES[ch] || STYLES.even;
    P.power = Math.min(1, P.power * C.power); P.err *= C.err; P.whiff *= C.miss; P.net *= C.miss;
    P.amp = C.amp; P.side = C.side; P.chop = C.chop; P.aim = C.aim; P.skill = s / 3; P.char = STYLES[ch] ? ch : 'even';
    return P;
  }
  // темп: сколько «времени движка» проходит за секунду — новичку мяч даёт подумать
  const tempo = skill => 0.6 + 0.21 * clamp(skill, 0, 1);

  class Pad {
    constructor(s) {
      this.side = s; this.x = this.tx = this.px = 0;
      this.y = this.ty = this.py = -dirOf(s) * HOME;
      this.z = this.pz = 0.2; this.vx = this.vy = 0; this.v = 0;
      this.swing = 9; this.swingP = 0; this.hx = 0; this.hy = 0;      // время с удара и сдвиг к точке удара — для показа
      this.keys = null; this.keyV = [0, 0];
    }
  }
  const mkStats = () => ({ points: 0, hits: 0, aces: 0, maxHit: 0, serves: 0, servePts: 0, curveWins: 0, bricks: 0 });

  /* ═══ Мир ═══ */
  class World {
    /* o.rules — правила счёта; o.sides — [{kind:'human'|'ai', skill, char}]; o.assist — помощь в ударах человеку;
     * o.scale — темп; o.drill — 'wall' (стенка) | 'targets' (мишени) | нет; o.seed, o.firstServer. */
    constructor(o) {
      this.o = o = o || {};
      this.tt = true;
      this.seed = o.seed == null ? (Math.random() * 4294967296) >>> 0 : o.seed >>> 0;
      this.rng = rng(this.seed);
      this.drill = o.drill || null;
      this.score = new Score(o.rules);
      const sides = this.sides = o.sides || [{ kind: 'human' }, { kind: 'ai', skill: 0.33 }];
      this.pads = [new Pad(0), new Pad(1)];
      this.ai = [0, 1].map(s => sides[s] && sides[s].kind === 'ai' ? new AI(this, s, aiParams(sides[s].skill, sides[s].char)) : null);
      this.assist = o.assist !== false;
      this.scale = o.scale || (this.ai[1] ? tempo(this.ai[1].P.skill) : 0.68);
      this.ball = mkBall();
      this.balls = [this.ball];
      this.events = []; this.stats = [mkStats(), mkStats()];
      this.t = 0; this.phaseT = 0; this.phase = 'serve';
      this.rally = 0; this.longest = 0; this.maxSpeed = 0; this.netShake = 0; this.netCool = 0;
      this.gameJustEnded = false; this.pt = null; this.lastPoint = null;
      if (this.drill) this.d = { points: 0, best: 0, lives: 3, balls: 0, total: 20, combo: 0, hits: 0, targets: [], spot: null };
      this.score.begin(this.drill ? 0 : o.firstServer === 0 || o.firstServer === 1 ? o.firstServer : this.rng() < 0.5 ? 0 : 1);
      if (this.drill === 'targets') this.placeTargets();
      if (this.drill === 'wall') this.placeSpot();
      this.beginServe();
    }
    emit(...e) { this.events.push(e); }
    drain() { const e = this.events; this.events = []; return e; }
    get heat() { return Math.min(1.8, this.rally * 0.07); }      // розыгрыш разгоняется с каждым ударом
    get server() { return this.pt ? this.pt.server : this.score.server(); }

    /* ── Ввод человека ── */
    setTarget(s, x, y) {
      const p = this.pads[s];
      if (this.ai[s]) return;
      p.keys = null; p.tx = clamp(x, -X_MAX, X_MAX);
      if (y != null) p.ty = -dirOf(s) * clamp(Math.abs(y), Y_MIN, Y_MAX);
    }
    setKeys(s, dx, dy, k) {
      const p = this.pads[s];
      if (this.ai[s]) return;
      if (dx || dy) p.keys = [dx, dy, k || 1]; else if (p.keys) p.keys = [0, 0, 1];
    }
    // flick — взмах пальцем вместо движения ракетки в момент удара: {f: вперёд, l: вбок}, м/с
    requestServe(s, flick) {
      if (this.phase !== 'serve' || this.pt.server !== s || this.ai[s] || this.toss || this.phaseT < SERVE_MIN || this.drill === 'targets') return false;
      this.flick = flick || null;
      this.tossUp();
      return true;
    }

    /* ── Подача ── */
    beginServe() {
      const s = this.drill === 'targets' ? 1 : this.drill ? 0 : this.score.server();
      this.phase = 'serve'; this.phaseT = 0; this.toss = false;
      this.rally = 0;
      this.pt = { server: s, rally: 0, recvTouched: false, lastHitter: -1, lastSide: 0, t0: this.t };
      this.st = null;
      this.ball.wx = this.ball.wy = this.ball.wz = 0;
      this.holdBall(); this.ball.px = this.ball.x; this.ball.py = this.ball.y; this.ball.pz = this.ball.z;
      this.stats[s].serves++;
      for (const a of this.ai) if (a) a.reset();
      this.emit('serve', s);
    }
    holdBall() {
      const b = this.ball, s = this.pt.server, p = this.pads[s], d = dirOf(s);
      if (this.drill === 'targets') { b.x = 0; b.y = -1.62; b.z = 0.3; } else { b.x = p.x - d * -0.02; b.y = p.y + d * 0.12; b.z = 0.18; }
      b.vx = b.vy = b.vz = 0;
    }
    tossUp() { this.toss = true; this.ball.vz = 2.35; this.emit('toss', this.pt.server); }   // подброс ~28 см (по правилам — не ниже 16)
    strike() {
      const s = this.pt.server, b = this.ball, p = this.pads[s];
      let q;
      if (this.ai[s]) q = this.ai[s].serveShot();
      else {
        const m = this.flick, f = m ? m.f : -p.vy, l = m ? m.l : p.vx, k = clamp(dead(f, 0.4) / 5, -1, 1);
        q = { tx: clamp(-p.x * 0.35 + l * 0.12, -0.66, 0.66), ty: 0.85 + 0.3 * Math.max(0, k) - 0.2 * Math.max(0, -k),
          v: 4 + 2.1 * Math.max(0, k), top: k >= 0 ? 30 + 190 * k : 200 * k, side: clamp(-l * 26, -190, 190), err: 0.05 };
      }
      const d = dirOf(s);
      this.spin(b, s, q.top, q.side);
      this.toss = false;
      if (this.drill === 'wall') this.launchWall(q.tx, Math.max(0, q.v - 4) / 3);
      else {
        solveServe(b, s, clamp(q.tx + gauss(this.rng) * q.err, -0.72, 0.72), d * (q.ty + gauss(this.rng) * q.err), q.v);
        b.vz += gauss(this.rng) * 0.075 - (q.slip || 0);        // живая рука: изредка мяч цепляет трос или сетку
        this.st = { stage: 'serve1', hitter: s, net: false };
      }
      this.afterHit(s, true, 0);
    }
    // вращение из «верхнее/боковое» в вектор: боковое > 0 гнёт полёт и отскок к +x
    spin(b, s, top, side) {
      const d = dirOf(s);
      b.wx = -d * top; b.wz = -d * side; b.wy = 0.45 * side;
    }
    afterHit(s, serve, inSpeed) {
      const b = this.ball, sp = speedOf(b), p = this.pads[s];
      this.phase = 'rally';
      this.rally++;
      this.pt.rally = this.rally; this.pt.lastHitter = s;
      if (s !== this.pt.server) this.pt.recvTouched = true;
      this.longest = Math.max(this.longest, this.rally);
      this.stats[s].hits++; this.stats[s].maxHit = Math.max(this.stats[s].maxHit, sp); this.maxSpeed = Math.max(this.maxSpeed, sp);
      p.swing = 0; p.swingP = clamp((sp - 3) / 7, 0.15, 1);
      p.hx = b.x - p.x; p.hy = b.y - p.y; p.z = b.z;
      for (const a of this.ai) if (a) a.onHit(s);
      this.emit(serve ? 'launch' : 'hit', s, sp, b.x, b.y, b.z, inSpeed);
    }

    /* ── Удар ракеткой ── */
    doHit(s, lunge) {
      const b = this.ball, p = this.pads[s], d = dirOf(s), inV = speedOf(b);
      const inTop = Math.sign(b.vy || 1) * -b.wx, inSide = b.wy / 0.45;      // вращение прилетевшего мяча
      let q;
      if (this.ai[s]) {
        q = this.ai[s].shot(lunge);
        if (!q) { this.st.missed = true; return; }
      } else {
        const f = -p.vy, l = p.vx, reach = this.reach(s);
        const off = clamp((b.x - p.x) / reach, -1, 1);
        let k = clamp(dead(f, 0.5) / 5.5, -1, 1);
        if (lunge) k = clamp(k, -0.4, 0.35);
        if (b.z > 0.32 && k > 0.2) k = Math.min(1, k * 1.25);                 // высокий мяч — можно «забить»
        const kp = Math.max(0, k), kn = Math.max(0, -k), a = this.assist ? 0.35 : 1;
        q = {
          tx: p.x * 0.3 + off * 0.46 + clamp(l * 0.055, -0.34, 0.34), ty: 0.84 + 0.3 * kp - 0.22 * kn,
          v: 4.3 + 5.2 * kp - 0.6 * kn + 0.06 * inV + this.heat, top: k >= 0 ? 55 + 310 * kp : -30 - 210 * kn, side: clamp(-l * 24, -190, 190),
          err: 0.03 + (this.assist ? 0.075 : 0.14) * kp * kp + 0.09 * Math.pow(Math.abs(off), 4) + (lunge ? 0.04 : 0), margin: this.assist ? 0.025 : null
        };
        const lim = this.assist ? 0.68 : 0.8;
        q.tx = clamp(q.tx, -lim, lim);
        // чужое вращение: верхнее подбрасывает мяч дальше, нижнее тянет в сетку, боковое уводит
        q.ty += clamp(inTop, -300, 300) * 0.0011 * a * (k < 0 ? 0.4 : 1);
        q.tx += clamp(inSide, -200, 200) * 0.0011 * a;
        if (inTop < -60 && k > -0.1 && k < 0.45) q.slip = (0.45 - k) * Math.min(1, -inTop / 220) * a * 0.9;
      }
      this.pt.lastSide = q.side;
      this.spin(b, s, q.top, q.side);
      b.z = Math.max(b.z, 0.03);
      const e1 = gauss(this.rng) * q.err, e2 = gauss(this.rng) * q.err;
      if (this.drill === 'wall') this.launchWall(clamp(q.tx + e1, -0.7, 0.7), clamp((q.v - 4.3) / 4.6, 0, 1));
      else {
        solve(b, q.tx + e1, d * (q.ty + e2), q.v, q.margin);
        if (q.slip) b.vz -= q.slip;
        this.st = { stage: 'fly', hitter: s, net: false };
      }
      this.afterHit(s, false, inV);
    }
    // удар в стенку: сила растёт с серией, отскок приходит на свою половину
    launchWall(tx, k) {
      const b = this.ball, n = this.d.hits, r = this.rng;
      const v = 4.3 + 1.7 * k + Math.min(2.2, n * 0.03);
      const land = clamp(0.92 + 0.22 * k + Math.min(0.1, n * 0.002) + gauss(r) * (0.04 + 0.06 * k), 0.45, 1.5);
      solve(b, tx, land, v, 0.06, true);
      // от стенки мяч чуть уводит в сторону — чтобы ракетке было куда бежать
      this.st = { stage: 'towall', hitter: 0, net: false, kick: (r() * 2 - 1) * Math.min(1, 0.35 + n * 0.02) - tx * 0.9 };
    }
    reach(s) { return s === 0 && !this.ai[0] ? REACH + (this.assist ? 0.055 : 0.01) : REACH; }

    /* ── Шаг ── */
    step() {
      this.t += DT; this.phaseT += DT;
      const dt = DT * this.scale, b = this.ball;
      b.px = b.x; b.py = b.y; b.pz = b.z;
      this.netShake *= 0.97; if (this.netCool > 0) this.netCool -= dt;
      for (const a of this.ai) if (a) a.update(dt);
      for (const p of this.pads) this.movePad(p, dt);
      b.rot += Math.hypot(b.wx, b.wy, b.wz) * dt * 0.12;
      if (this.phase === 'serve') {
        const s = this.pt.server;
        if (this.toss) {
          const p = this.pads[s];
          b.vz -= G * dt; b.z += b.vz * dt; b.x = p.x; b.y = p.y + dirOf(s) * 0.12;
          if (b.vz < 0 && b.z <= 0.2) this.strike();
        } else {
          this.holdBall();
          if (this.drill === 'targets') { if (this.phaseT > 0.9) this.robot(); }
          else if (!this.ai[s] && this.phaseT >= SERVE_AUTO) this.tossUp();
        }
        return;
      }
      if (this.phase === 'rally' || this.phase === 'point' || this.phase === 'let') this.moveBall(dt);
      if (this.phase === 'let' && this.phaseT >= LET_PAUSE) this.beginServe();
      else if (this.phase === 'point' && this.phaseT >= (this.drill ? 0.85 : POINT_PAUSE)) {
        if (this.score.over) { this.phase = 'end'; this.phaseT = 0; this.emit('end', this.score.winner); }
        else if (this.gameJustEnded) { this.phase = 'break'; this.phaseT = 0; }
        else this.beginServe();
      } else if (this.phase === 'break' && this.phaseT >= BREAK_PAUSE) {
        this.gameJustEnded = false; this.score.nextGame(); this.emit('newgame', this.score.gameNo); this.beginServe();
      }
    }
    movePad(p, dt) {
      const x0 = p.x, y0 = p.y, b = this.ball;
      p.px = p.x; p.py = p.y; p.pz = p.z; p.swing += dt;
      if (this.ai[p.side]) {
        const v = p.maxV || 2, dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy);
        const want = Math.min(v, Math.sqrt(2 * 14 * d) * 0.9);
        p.v += clamp(want - p.v, -20 * dt, 14 * dt);
        const m = Math.min(d, p.v * dt);
        if (d > 1e-6) { p.x += dx / d * m; p.y += dy / d * m; }
      } else if (p.keys) {
        for (let i = 0; i < 2; i++) { const w = p.keys[i] * (i ? 3.2 : 3) * p.keys[2]; p.keyV[i] += clamp(w - p.keyV[i], -34 * dt, 34 * dt); }
        // без клавиши «вперёд/назад» ракетка сама возвращается на место
        p.x = clamp(p.x + p.keyV[0] * dt, -X_MAX, X_MAX);
        p.y = clamp(p.y + p.keyV[1] * dt + (p.keys[1] ? 0 : (HOME - p.y) * Math.min(1, dt * 5)), Y_MIN, Y_MAX);
        p.tx = p.x; p.ty = p.y;
      } else {
        const k = 1 - Math.exp(-dt / 0.02), m = 16 * dt;
        p.x += clamp((p.tx - p.x) * k, -m, m); p.y += clamp((p.ty - p.y) * k, -m, m);
      }
      const e = 1 - Math.exp(-dt / 0.035);                 // сглаженная скорость ракетки
      p.vx += ((p.x - x0) / dt - p.vx) * e; p.vy += ((p.y - y0) / dt - p.vy) * e;
      // высоту ракетка подбирает сама — под летящий к ней мяч
      const mine = this.st && this.st.hitter !== p.side || this.drill === 'wall' && this.st;
      const zt = this.phase === 'rally' && mine ? clamp(b.z, -0.1, 0.75) : 0.17;
      p.z += (zt - p.z) * Math.min(1, dt * 14);
    }
    moveBall(dt) {
      const b = this.ball, n = Math.max(1, Math.ceil(speedOf(b) * dt / (R * 0.5))), h = dt / n;
      const wall = this.drill === 'wall';
      for (let i = 0; i < n; i++) {
        fly(b, h);
        if (wall) {
          if (hitWall(b)) { b.vx += (this.st && this.st.kick) || 0; this.onWall(); }
        } else {
          const nt = hitNet(b);
          if (nt) this.onNet(nt);
        }
        const tb = hitTable(b, wall ? 0 : -L);
        if (tb) this.onTable(tb);
        if (b.z < FLOOR + R) { b.z = FLOOR + R; if (bounce(b, 0, 0, 1, 0.72, 0.3) > 0.4) this.emit('floor', b.x, b.y); this.onOut(); }
        if (Math.abs(b.y) > 5 || Math.abs(b.x) > 4) this.onOut();
        if (this.phase !== 'rally') continue;
        this.tryHit();
        if (this.phase !== 'rally') return;
      }
    }
    // ракетка ловит мяч: после отскока на своей половине, в плоскости ракетки или в последний миг перед вторым отскоком
    tryHit() {
      const st = this.st, b = this.ball;
      if (!st || st.stage !== 'in' || st.missed) return;
      const s = this.drill === 'wall' ? 0 : 1 - st.hitter;
      if (s === 1 && !this.ai[1]) return;
      const p = this.pads[s], d = (b.y - p.y) * -dirOf(s), dx = Math.abs(b.x - p.x), reach = this.reach(s);
      if (b.z < -0.45 || b.z > 1.4) return;
      // человек видит ракетку «в экране», поэтому и чуть позади неё мяч ещё ловится
      if (d >= 0 && d < 0.55 && dx <= reach && (b.z > 0.05 || b.vz < 0)) this.doHit(s, false);
      else if (d < 0 && d > -0.95 && b.vz < 0 && b.z < 0.05 && Math.abs(b.y) < L && Math.abs(b.x) < HW + R && dx <= reach) this.doHit(s, true);
    }

    /* ── Судья ── */
    onNet(kind) {
      this.netShake = Math.max(this.netShake, kind === 'mesh' ? 1 : 0.5); this.netX = this.ball.x;
      if (this.netCool <= 0) { this.netCool = 0.25; this.emit('net', kind, this.ball.x, this.ball.z); }
      if (this.st) this.st.net = true;
    }
    onWall() {
      const b = this.ball, st = this.st;
      this.emit('wall', b.x, b.z);
      if (this.phase !== 'rally' || !st || st.stage !== 'towall') return;
      st.stage = 'fromwall';
      const d = this.d, sp = d.spot, hit = sp && Math.hypot(b.x - sp.x, b.z - sp.z) < sp.r + R;
      d.hits++;
      if (hit) d.combo++;
      const add = hit ? 2 + Math.min(5, d.combo) : 1;
      d.points += add;
      this.score.pts[0] = d.points;
      this.scale = Math.min(0.95, (this.o.scale || 0.68) + d.hits * 0.003);
      this.emit('score', add, hit, b.x, 0, b.z);
      if (hit) this.placeSpot();
    }
    placeSpot() { const r = this.rng; this.d.spot = { x: (r() * 2 - 1) * 0.5, z: 0.36 + r() * 0.34, r: Math.max(0.1, 0.17 - this.d.points * 0.0007) }; }
    onTable(kind) {
      const b = this.ball, st = this.st, half = b.y > 0 ? 0 : 1;
      this.emit('bounce', b.x, b.y, kind);
      if (kind === 'edge') this.emit('edge', b.x, b.y);
      if (this.phase !== 'rally' || !st) return;
      if (kind === 'side') { this.onOut(); return; }
      if (this.drill === 'wall') {
        if (st.stage === 'fromwall') st.stage = 'in';
        else this.lose(st.stage === 'in' ? 'Второй отскок' : 'Не долетел');
        return;
      }
      const h = st.hitter;
      if (st.stage === 'serve1') {
        if (half === h) st.stage = 'serve2'; else this.point(1 - h, 'Подача без удара о свою половину');
      } else if (st.stage === 'serve2') {
        if (half === h) this.point(1 - h, st.net ? 'Подача в сетку' : 'Подача не перелетела');
        else if (st.net) { this.phase = 'let'; this.phaseT = 0; this.emit('let', h); }
        else st.stage = 'in';
      } else if (st.stage === 'fly') {
        if (half === h) this.point(1 - h, st.net ? 'Сетка' : 'Не перелетел');
        else {
          st.stage = 'in';
          if (this.drill === 'targets' && h === 0) this.onTarget();
        }
      } else this.point(h, 'Двойной отскок');
    }
    onOut() {
      if (this.phase !== 'rally' || !this.st) return;
      const st = this.st, h = st.hitter;
      if (this.drill === 'wall') { this.lose(st.stage === 'in' ? 'Мимо ракетки' : 'Мимо'); return; }
      if (st.stage === 'in') this.point(h, 'Мимо ракетки');
      else this.point(1 - h, st.net ? 'Сетка' : 'Аут');
    }
    point(w, reason) {
      if (this.phase !== 'rally') return;
      if (this.drill === 'targets') { this.targetDone(0, w === 1 && this.st.hitter === 1 ? 'Пропущен' : reason); return; }
      this.phase = 'point'; this.phaseT = 0;
      const pt = this.pt, ace = pt.server === w && !pt.recvTouched && pt.lastHitter === w;
      const curveWin = !ace && pt.lastHitter === w && Math.abs(pt.lastSide) > 110;
      const st = this.stats[w];
      st.points++; if (ace) st.aces++; if (pt.server === w) st.servePts++; if (curveWin) st.curveWins++;
      const before = this.score.pts.slice(), res = this.score.point(w);
      this.lastPoint = { ace, curveWin, reason, rally: pt.rally, server: pt.server, before, after: this.score.pts.slice(), game: res.game, match: res.match, dur: this.t - pt.t0 };
      this.emit('point', w, this.lastPoint);
      if (res.game) {
        this.gameJustEnded = !res.match;
        this.emit('game', w, this.score.done[this.score.done.length - 1].slice(), res.match);
      }
    }

    /* ── Тренировки ── */
    lose(reason) {
      const d = this.d;
      this.phase = 'point'; this.phaseT = 0;
      d.lives--; d.combo = 0;
      if (d.lives <= 0) this.finishDrill();
      this.emit('miss', reason, d.lives);
    }
    finishDrill() { this.score.over = true; this.score.winner = 0; this.score.done.push([this.d.points, 0]); }
    // пушка подаёт мяч на вашу половину: всё дальше от середины и с вращением
    robot() {
      const b = this.ball, r = this.rng, k = this.d.balls / this.d.total;
      this.holdBall();
      this.spin(b, 1, r() < 0.3 + 0.2 * k ? -90 - 90 * k : 40 + 160 * k * r(), (r() * 2 - 1) * 150 * k);
      this.robotAim = (r() * 2 - 1) * (0.25 + 0.4 * k);
      solve(b, this.robotAim, 0.72 + 0.3 * r(), 3.9 + 1.5 * k, 0.05);
      this.st = { stage: 'fly', hitter: 1, net: false };
      this.d.balls++;
      this.phase = 'rally'; this.rally = 0;
      this.emit('robot');
    }
    placeTargets() {
      const r = this.rng, a = this.d.targets = [], spec = [[0.21, 10], [0.15, 25], [0.095, 50]];
      for (const [rad, pts] of spec) for (let i = 0; i < 60; i++) {
        const x = (r() * 2 - 1) * (HW - rad - 0.03), y = -(0.28 + rad + r() * (L - 0.33 - 2 * rad));
        if (a.every(t => Math.hypot(t.x - x, t.y - y) > t.r + rad + 0.04)) { a.push({ x, y, r: rad, pts, hit: 0 }); break; }
      }
    }
    onTarget() {
      const b = this.ball, t = this.d.targets.filter(q => Math.hypot(q.x - b.x, q.y - b.y) <= q.r + R * 0.5).sort((p, q) => q.pts - p.pts)[0];
      if (t) t.hit = 1;
      this.targetDone(t ? t.pts : 2, t ? '' : 'В столе', !!t);
    }
    targetDone(pts, reason, hit) {
      const d = this.d;
      if (hit) { d.combo++; d.hits++; pts = Math.round(pts * (1 + 0.25 * Math.min(4, d.combo - 1))); } else d.combo = 0;
      d.points += pts; this.score.pts[0] = d.points;
      this.phase = 'point'; this.phaseT = 0;
      if (pts) this.emit('score', pts, !!hit, this.ball.x, this.ball.y, this.ball.z); else this.emit('miss', reason, d.total - d.balls);
      if (d.balls >= d.total) this.finishDrill();
      else if (d.balls % 5 === 0) this.placeTargets();
    }

    // прогноз для ИИ: где мяч окажется после отскока на стороне s — в плоскости y или у второго отскока
    forecast(s, plane) {
      const b = Object.assign({}, this.ball), h = 1 / 240, d = -dirOf(s);
      let n = this.st && this.st.stage === 'in' ? 1 : 0;
      for (let t = 0; t < 2.6; t += h) {
        fly(b, h);
        if (b.vz < 0 && b.z <= R && b.z > -0.1 && Math.abs(b.x) < HW && Math.abs(b.y) < L) {
          if (Math.sign(b.y) === d) { if (n) return { x: b.x, y: b.y, z: b.z, t, short: true }; n++; }
          b.z = R; bounce(b, 0, 0, 1, E_TABLE, MU_TABLE);
        }
        if (n && b.y * d >= plane) return { x: b.x, y: b.y, z: b.z, t };
        if (b.z < -0.5) return { x: b.x, y: b.y, z: b.z, t, lost: true };
      }
      return { x: b.x, y: b.y, z: b.z, t: 2.6, lost: true };
    }
  }
  const dead = (v, z) => Math.abs(v) < z ? 0 : v - Math.sign(v) * z;   // мелкие движения — не взмах

  class AI {
    constructor(w, s, P) { this.w = w; this.s = s; this.P = P; this.reset(); }
    reset() { this.plan = null; this.react = 0; this.serve = null; this.whiff = false; this.z = 0; }
    onHit(by) {
      if (by === this.s) { this.plan = null; return; }
      const r = this.w.rng, P = this.P, fat = this.fatigue();
      this.plan = null; this.re = 0;
      this.react = P.react * (0.85 + 0.35 * r()) * (1 + fat);
      this.z = gauss(r);
      const fast = clamp((speedOf(this.w.ball) - 6) / 7, 0, 1);
      this.whiff = r() < P.whiff * (1 + fat) + (1 - P.skill) * 0.10 * fast;
    }
    fatigue() { return Math.min(0.9, this.w.rally * lerp(0.055, 0.045, this.P.skill)); }
    // «нервы»: решающие очки играются чуть хуже
    nerves() { const c = this.w.score; return c.gamePoint(0) || c.gamePoint(1) ? 1.15 : 1; }
    update(dt) {
      const W = this.w, p = W.pads[this.s], P = this.P, d = -dirOf(this.s), r = W.rng;
      p.maxV = P.v;
      if (W.phase === 'serve') {
        if (W.pt.server !== this.s) { p.tx = W.pads[1 - this.s].x * -0.15; p.ty = d * HOME; return; }
        if (!this.serve) this.serve = { x: (r() * 2 - 1) * 0.45, at: 0.7 + 0.6 * r() };
        p.tx = this.serve.x; p.ty = d * 1.55;
        if (!W.toss && W.phaseT > this.serve.at && Math.abs(p.x - p.tx) < 0.03) W.tossUp();
        return;
      }
      if (W.phase !== 'rally' || !W.st) { p.tx = 0; p.ty = d * HOME; p.maxV = P.v * 0.6; return; }
      if (W.st.hitter === this.s) { p.tx = p.tx * 0.2 + W.ball.vx * 0.02; p.ty = d * HOME; p.maxV = P.v * 0.75; return; }
      if (this.react > 0) { this.react -= dt; return; }
      this.re -= dt;
      if (!this.plan || this.re <= 0) {
        this.re = 0.12;
        const f = W.forecast(this.s, HOME - 0.04);
        this.plan = f;
        if (f.short) f.y = d * Math.max(0.75, Math.abs(f.y) + 0.12);
        this.ex = this.z * P.read * (0.35 + Math.min(1, f.t)) * (1 + this.fatigue()) * (1 + (1 - P.spin) * Math.min(1, Math.abs(W.ball.wz) / 150));
      }
      p.tx = clamp(this.plan.x + this.ex + (this.whiff ? Math.sign(this.z || 1) * (REACH + 0.05) : 0), -X_MAX, X_MAX);
      p.ty = d * clamp(this.plan.short ? Math.abs(this.plan.y) : HOME - 0.05, Y_MIN, Y_MAX);
    }
    aimX(amp) {
      const r = this.w.rng, P = this.P, opp = this.w.pads[1 - this.s].x;
      const side = P.aim === 'away' ? (Math.abs(opp) < 0.12 ? (r() < 0.5 ? -1 : 1) : -Math.sign(opp)) : (r() < 0.5 ? -1 : 1);
      return side * amp * HW * (P.aim === 'away' ? 0.6 + 0.4 * r() : r());
    }
    shot(lunge) {
      const W = this.w, b = W.ball, P = this.P, r = W.rng, p = W.pads[this.s];
      if (this.whiff && r() < 0.6) return null;
      const inTop = Math.sign(b.vy || 1) * -b.wx, inSide = b.wy / 0.45;
      const stretch = clamp(Math.abs(b.x - p.x) / REACH, 0, 1), fat = this.fatigue();
      const high = clamp((b.z - 0.2) / 0.25, 0, 1);
      let k = lunge ? 0 : P.power * (0.35 + 0.65 * r()) + high * 0.35 * P.skill;
      k = clamp(k * (1 - 0.5 * stretch), 0, 1);
      const chop = !lunge && k < 0.45 && r() < P.chop + (inTop < -80 ? 0.35 * P.spin : 0);
      const side = r() < P.side ? (r() < 0.5 ? -1 : 1) * (70 + 110 * r() * (0.4 + 0.6 * P.skill)) : 0;
      const err = P.err * (0.75 + 0.55 * k + 0.35 * stretch * stretch + 0.6 * fat + (lunge ? 0.25 : 0)) * this.nerves();
      const bad = 1 - P.spin;                                   // не прочитал вращение — ошибся с наклоном ракетки
      const q = { tx: this.aimX(P.amp), ty: chop ? 0.62 : 0.86 + 0.2 * k, v: (chop ? 3.9 : 4.2 + 5.2 * k) + W.heat, top: chop ? -70 - 130 * r() : 45 + 320 * k, side, err, margin: 0.012 + 0.02 * r() };
      q.ty += clamp(inTop, -300, 300) * 0.0011 * bad; q.tx += clamp(inSide, -200, 200) * 0.0011 * bad;
      if (r() < P.net * (1 + k + 2 * fat) + (inTop < -80 ? 0.12 * bad : 0)) q.slip = 0.5 + 0.7 * r();
      return q;
    }
    serveShot() {
      const P = this.P, r = this.w.rng, k = P.power * r();
      const chop = r() < P.chop + 0.15;
      return { tx: this.aimX(P.amp * 0.9), ty: chop ? 0.65 : 0.85 + 0.3 * r() * P.skill, v: 3.8 + 2 * k, top: chop ? -60 - 140 * P.skill * r() : 30 + 170 * k,
        side: r() < P.side + 0.1 ? (r() < 0.5 ? -1 : 1) * (60 + 110 * P.skill) : 0, err: 0.03 + P.err * 0.25, slip: r() < 0.03 * (1 - P.skill) + 0.006 ? 0.9 : 0 };
    }
  }

  return { World, L, HW, NET, NETW, FLOOR, THICK, WALL_H, R, HOME, REACH, Y_MIN, Y_MAX, X_MAX, SERVE_AUTO, POINT_PAUSE, BREAK_PAUSE,
    aiParams, tempo, speedOf, landing, solve, mkBall, fly, bounce, hitNet, hitTable };
})();
