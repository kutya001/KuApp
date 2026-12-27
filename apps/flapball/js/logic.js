'use strict';
/* Флаппи мячик, правила без рисования: высота поля 96 единиц, y — вверх, земля — 0, мяч летит вправо.
 * S: { seed, t, x, y, vx, vy, ang, w — угол и угловая скорость (против часовой — плюс), since — секунд после взмаха, rings, n — сколько колец создано, last — последнее созданное, got, clean, mult, score, dead, ev }
 * Кольцо: { k, x, y, a — полуширина, th — наклон, mv: '' | 'x' | 'y', amp, per, ph, hit — задели обод, done — пройдено, at — когда, gone — больше не преграда,
 *   ox, oy, ot — отклонение от удара (сдвиг и наклон), ux, uy, ut — его скорость }
 * Масштаб — земной: мяч баскетбольный, 24 см, поэтому 1 метр = R / .12 = 35 единиц, притяжение 9,81 м/с² = 343, кольцо сужается с 54 см в свету до настоящих 46.
 * Масса мяча — 1. Кольцо подвешено на пружине: от удара отлетает и качается, пока не успокоится. */
const Flap = (() => {
  const R = 4.2, TUBE = 1.15, METER = R / .12, G = 9.81 * METER, TOP = 94, MISS = 17, CAP = 10, mix = (a, b, k) => a + (b - a) * k, lim = (v, m) => Math.max(-m, Math.min(m, v)), hard = k => k > 8 ? 1 - Math.exp((8 - k) / 32) : 0, soft = k => Math.max(0, 1 - k / 10);
  const V = 100, GRIP = .88, REST = .2;                                // взмах: крылья гребут вниз со скоростью V и передают мячу долю GRIP разницы скоростей; REST — за сколько секунд крылья поднимаются снова
  const DRAG = G / (20 * METER) ** 2, WIND = 1.3, SPIN = .55;                    // воздух: падение не быстрее 20 м/с, как у настоящего мяча, — на высоте поля почти незаметно; вперёд — плавное возвращение к скорости планирования (.8 от полётной, остальное добавляют взмахи); вращение затухает
  const E = .78, MU = .4, IB = R * R * 2 / 3;                          // удар об обод: упругость, трение, момент инерции полого мяча
  const M = 7, K = 50, C = 3, ir = q => 1 / (M * q.a * q.a * .8);   // кольцо: масса, жёсткость подвеса и затухание, обратный момент инерции
  const speed = S => mix(22, 30, hard(S.got)) - 2.5 * soft(S.got);
  /** Кольцо номер k. Каждое берёт свою случайность из зерна: продолженная партия видит те же кольца. */
  function ring(S, rnd) {
    const k = S.n++, r = rnd(S.seed + k * 7919), h = hard(k), z = soft(k), p = S.last; let y = 46, x = 42, th = 0, mv = '', amp = 0;
    if (p) {
      x = p.x + mix(46, 45, h) - 4 * z + r() * 7; const far = mix(10, 23, h) - 3 * z; y = p.y + (r() * 2 - 1) * far; if (y < 25 || y > 72) y = p.y - (y - p.y); y = Math.max(25, Math.min(72, y));
      if (k > 5 && r() < mix(.3, .75, h)) th = r() < .7 || y > p.y + 3 ? mix(.12, .5, h * r() + .1) : -mix(.05, .2, h * r());     // прочь от мяча — только если кольцо ниже прежнего: иначе не набрать высоту
      if (k > 11 && r() < mix(.1, .55, h)) { mv = r() < .7 ? 'y' : 'x'; amp = mv === 'y' ? mix(3, 8, h * r()) : mix(2, 4.5, h * r()); }
    }
    const q = { k, x, y, a: mix(10, 9.15, h) + .6 * z, th, mv, amp, per: mix(3.4, 2.4, h), ph: r() * 6.28, hit: false, done: false, gone: false, ...still }; S.last = { x, y }; return q;
  }
  const still = { ox: 0, oy: 0, ot: 0, ux: 0, uy: 0, ut: 0 };
  /** Где середина кольца в момент t, какой у него наклон и с какой скоростью его ведёт собственный ход (без качания от удара). */
  const at = (q, t) => { const s = q.mv ? Math.sin(q.ph + t * 6.2832 / q.per) * q.amp : 0; return q.mv === 'x' ? [q.x + s + q.ox, q.y + q.oy] : [q.x + q.ox, q.y + s + q.oy]; };
  const tilt = q => q.th + q.ot, own = (q, t) => { const w = 6.2832 / q.per, v = q.mv ? Math.cos(q.ph + t * w) * q.amp * w : 0; return q.mv === 'x' ? [v, 0] : [0, v]; };
  function fill(S, rnd) { while (S.n < 1 || S.last.x < S.x + 260) S.rings.push(ring(S, rnd)); }
  const make = (seed, rnd) => { const S = { seed, t: 0, x: 0, y: 52, vx: 0, vy: 0, ang: 0, w: 0, since: 9, rings: [], n: 0, last: null, got: 0, clean: 0, mult: 1, score: 0, dead: '', ev: [] }; S.vx = speed(S); fill(S, rnd); return S; };
  const clone = S => ({ ...S, rings: S.rings.map(q => ({ ...q })), ev: [] });
  /** Взмах — толчок вверх и вперёд. Чем быстрее мяч уже летит, тем толчок слабее; пока крылья не поднялись, взмах неполный. */
  function flap(S) {
    const f = .3 + .7 * Math.min(1, S.since / REST); S.vy += (V - S.vy) * GRIP * f; S.vx += (speed(S) * 1.5 - S.vx) * .32 * f; S.w += (-3 - S.w) * .15 * f; S.since = 0; S.ev.push({ k: 'flap' });
  }
  /** Качание кольца на подвесе: затухающая пружина. */
  function sway(q, h) {
    if (!(q.ox || q.oy || q.ot || q.ux || q.uy || q.ut)) return; const c = Math.exp(-C * h);
    q.ux = (q.ux - K * q.ox * h) * c; q.uy = (q.uy - K * q.oy * h) * c; q.ut = (q.ut - K * q.ot * h) * c; q.ox += q.ux * h; q.oy += q.uy * h; q.ot += q.ut * h;
    if (q.ox * q.ox + q.oy * q.oy + 100 * q.ot * q.ot < 1e-5 && q.ux * q.ux + q.uy * q.uy + 100 * q.ut * q.ut < 1e-3) Object.assign(q, still);
  }
  /** Удар мяча о кольцо в точке (rx, ry) от его середины; n — нормаль к мячу, (bx, by) — скорость собственного хода кольца.
   *  Два толчка: по нормали — упругость, по касательной — трение (не больше MU от первого). Кольцо получает то же с обратным знаком. Возвращает скорость сближения. */
  function bounce(S, q, nx, ny, rx, ry, bx, by) {
    const i = ir(q), rel = (dx, dy) => (S.vx - bx - q.ux + q.ut * ry + S.w * R * ny) * dx + (S.vy - by - q.uy - q.ut * rx - S.w * R * nx) * dy;
    const push = (j, dx, dy) => { S.vx += j * dx; S.vy += j * dy; S.w += j * R * (ny * dx - nx * dy) / IB; q.ux -= j * dx / M; q.uy -= j * dy / M; q.ut -= j * (rx * dy - ry * dx) * i; };
    const v = -rel(nx, ny); if (v <= 0) return 0;
    const m = 1 + 1 / M + (rx * ny - ry * nx) ** 2 * i, j = v * (1 + (v > 4 ? E : 0)) / m; push(j, nx, ny);
    const tx = -ny, ty = nx; push(lim(-rel(tx, ty) / (1 + R * R / IB + 1 / M + (rx * ty - ry * tx) ** 2 * i), MU * j), tx, ty);
    const left = -rel(nx, ny); if (left > 0) push(left / m, nx, ny); return v;      // трение через поворот кольца могло снова их сблизить
  }
  /** Полёт без преград. */
  function air(S, h) { S.vy -= (G + DRAG * S.vy * Math.abs(S.vy)) * h; S.w *= Math.exp(-SPIN * h); S.x += S.vx * h; S.y += S.vy * h; S.ang = (S.ang + S.w * h) % 6.283185307179586; }
  const side = (S, q) => { const [cx, cy] = at(q, S.t), a = tilt(q); return (S.y - cy) * Math.cos(a) - (S.x - cx) * Math.sin(a); };      // по какую сторону плоскости кольца центр мяча
  function sub(S, h) {
    const near = []; for (const q of S.rings) { if (q.x > S.x + 40) break; if (!q.gone) near.push([q, side(S, q)]); }
    S.t += h; S.since += h; S.vx += (speed(S) * .8 - S.vx) * (1 - Math.exp(-WIND * h)); air(S, h); for (const q of S.rings) sway(q, h);
    if (S.y > TOP) { S.y = TOP; if (S.vy > 0) S.vy *= -.3; }
    for (const [q, n0] of near) {
      const [bx, by] = own(q, S.t);
      for (const e of [-1, 1]) {
        const [cx, cy] = at(q, S.t), a = tilt(q), ax = e * q.a * Math.cos(a), ay = e * q.a * Math.sin(a), dx = S.x - cx - ax, dy = S.y - cy - ay, d = Math.hypot(dx, dy); if (d >= R + TUBE || !d) continue;
        const nx = dx / d, ny = dy / d, v = bounce(S, q, nx, ny, ax + nx * TUBE, ay + ny * TUBE, bx, by); S.x += nx * (R + TUBE - d); S.y += ny * (R + TUBE - d);
        if (v > 2) S.ev.push({ k: 'rim', v, q, x: S.x - nx * R, y: S.y - ny * R }); if (!q.done) q.hit = true;
      }
      const [cx, cy] = at(q, S.t), a = tilt(q), n1 = side(S, q), l = (S.x - cx) * Math.cos(a) + (S.y - cy) * Math.sin(a);
      if (!q.done && n0 > 0 && n1 <= 0 && Math.abs(l) < q.a) {
        q.done = true; q.at = S.t; S.got++; S.mult = q.hit ? 1 : Math.min(CAP, S.mult + 1); if (!q.hit) S.clean++; S.score += S.mult; S.ev.push({ k: 'pass', n: S.mult, clean: !q.hit, q });
      }
      if (q.done && (n1 < -2 || S.t - q.at > .35 || Math.abs(l) > q.a + R + TUBE)) q.gone = true;      // пройденное кольцо тает и больше не держит: иначе ранний взмах запирал бы мяч под ободом
      if (!q.done && S.x - cx > MISS) { S.dead = 'miss'; S.ev.push({ k: 'dead', q }); return; }
    }
    if (S.y < R) { S.y = R; S.dead = 'ground'; S.ev.push({ k: 'dead' }); }
  }
  /** Шаг времени. Быстрый полёт делится на подшаги: за один мяч проходит меньше четверти размера преграды — проскочить нельзя. */
  function step(S, dt, rnd) {
    const n = Math.max(1, Math.min(200, Math.ceil((Math.hypot(S.vx, S.vy) + 20) * dt))); for (let i = 0; i < n && !S.dead; i++) sub(S, dt / n);
    if (S.dead) return; if (S.rings[0].x < S.x - 80) S.rings.shift(); fill(S, rnd);
  }
  /** После конца партии: мяч скачет по земле и катится, пока не остановится; кольца докачиваются. */
  function rest(S, dt) {
    S.t += dt; air(S, dt); for (const q of S.rings) sway(q, dt); if (S.y >= R) return; S.y = R; const v = -S.vy; S.vy = v > 14 ? v * .7 : 0;
    const j = lim(-(S.vx + S.w * R) / 2.5, v > 14 ? MU * 1.7 * v : 60 * dt); S.vx += j; S.w += j * R / IB; S.vx *= Math.exp(-1.6 * dt); S.w *= Math.exp(-1.6 * dt);
  }
  /** Проверка сохранённой партии. Скорости и качание начинаются заново; в сохранениях до версии с вращением этих полей и не было. */
  function load(s, rnd) {
    const num = ['seed', 't', 'x', 'y', 'got', 'clean', 'mult', 'score', 'n'], q = ['k', 'x', 'y', 'a', 'th', 'amp', 'per', 'ph'];
    if (!s || !num.every(k => Number.isFinite(s[k])) || !s.last || !Number.isFinite(s.last.x + s.last.y) || !Array.isArray(s.rings) || !s.rings.length || s.rings.length > 40 || !s.rings.every(r => r && q.every(k => Number.isFinite(r[k])) && ['', 'x', 'y'].includes(r.mv)) || s.y < R || s.y > TOP || s.last.x < s.x) throw new Error('Испорченная партия');
    const S = { ...make(0, rnd), ...s, rings: s.rings.map(r => ({ ...r, ...still })), last: { ...s.last }, vy: 0, w: 0, ang: Number.isFinite(s.ang) ? s.ang : 0, since: 9, dead: '', ev: [] }; S.vx = speed(S); fill(S, rnd); return S;
  }
  return { R, METER, TUBE, TOP, MISS, V, G, CAP, E, MU, M, IB, make, clone, flap, step, bounce, rest, at, tilt, own, inertia: q => 1 / ir(q), speed, load };
})();
