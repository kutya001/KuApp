'use strict';
/* Флаппи мячик, правила без рисования: высота поля 96 единиц, y — вверх, земля — 0, мяч летит вправо.
 * S: { seed, t, x, y, vx, vy, since — секунд после взмаха, rings, n — сколько колец создано, last — последнее созданное, got, clean, mult, score, dead, ev }
 * Кольцо: { k, x, y, a — полуширина, th — наклон, mv: '' | 'x' | 'y', amp, per, ph, hit — задели обод, done — пройдено, gone — больше не преграда } */
const Flap = (() => {
  const R = 4.2, TUBE = 1.15, G = 118, V = 47, TOP = 94, MISS = 17, FALL = -78, CAP = 10, VX = 22, mix = (a, b, k) => a + (b - a) * k, hard = k => 1 - Math.exp(-k / 30);
  const speed = S => mix(VX, 30, hard(S.got));
  /** Кольцо номер k. Каждое берёт свою случайность из зерна: продолженная партия видит те же кольца. */
  function ring(S, rnd) {
    const k = S.n++, r = rnd(S.seed + k * 7919), h = hard(k), p = S.last; let y = 46, x = 46, th = 0, mv = '', amp = 0;
    if (p) {
      x = p.x + mix(46, 45, h) + r() * 7; const far = mix(9, 23, h); y = p.y + (r() * 2 - 1) * far; if (y < 25 || y > 72) y = p.y - (y - p.y); y = Math.max(25, Math.min(72, y));
      if (k > 3 && r() < mix(.35, .75, h)) th = r() < .7 || y > p.y + 3 ? mix(.12, .5, h * r() + .1) : -mix(.05, .2, h * r());     // прочь от мяча — только если кольцо ниже прежнего: иначе не набрать высоту
      if (k > 11 && r() < mix(.1, .55, h)) { mv = r() < .7 ? 'y' : 'x'; amp = mv === 'y' ? mix(3, 8, h * r()) : mix(2, 4.5, h * r()); }
    }
    const q = { k, x, y, a: mix(12.2, 8.5, h), th, mv, amp, per: mix(3.4, 2.4, h), ph: r() * 6.28, hit: false, done: false, gone: false }; S.last = { x, y }; return q;
  }
  const at = (q, t) => { const s = q.mv ? Math.sin(q.ph + t * 6.2832 / q.per) * q.amp : 0; return q.mv === 'x' ? [q.x + s, q.y] : [q.x, q.y + s]; };
  function fill(S, rnd) { while (S.n < 1 || S.last.x < S.x + 260) S.rings.push(ring(S, rnd)); }
  const make = (seed, rnd) => { const S = { seed, t: 0, x: 0, y: 52, vx: VX, vy: 0, since: 9, rings: [], n: 0, last: null, got: 0, clean: 0, mult: 1, score: 0, dead: '', ev: [] }; fill(S, rnd); return S; };
  const clone = S => ({ ...S, rings: S.rings.map(q => ({ ...q })), ev: [] });
  function flap(S) { S.vy = V; S.since = 0; S.ev.push({ k: 'flap' }); }
  function step(S, dt, rnd) {
    S.t += dt; S.since += dt; S.vy = Math.max(FALL, S.vy - G * dt); S.vx += (speed(S) - S.vx) * Math.min(1, dt * 2.8); const x0 = S.x, y0 = S.y; S.x += S.vx * dt; S.y += S.vy * dt;
    if (S.y > TOP) { S.y = TOP; S.vy = Math.min(0, S.vy); }
    for (const q of S.rings) {
      const [cx, cy] = at(q, S.t); if (cx > S.x + 30) break; if (q.gone) continue; const [px, py] = at(q, S.t - dt), c = Math.cos(q.th), s = Math.sin(q.th), rx = (cx - px) / dt, ry = (cy - py) / dt;
      for (const e of [-1, 1]) {
        const dx = S.x - cx - e * q.a * c, dy = S.y - cy - e * q.a * s, d = Math.hypot(dx, dy); if (d >= R + TUBE || !d) continue;
        const nx = dx / d, ny = dy / d, v = (S.vx - rx) * nx + (S.vy - ry) * ny; S.x += nx * (R + TUBE - d); S.y += ny * (R + TUBE - d); if (v < 0) { S.vx -= 1.52 * v * nx; S.vy -= 1.52 * v * ny; S.ev.push({ k: 'rim', v: -v, x: S.x - nx * R, y: S.y - ny * R }); } if (!q.done) q.hit = true;
      }
      const n0 = -(x0 - px) * s + (y0 - py) * c, n1 = -(S.x - cx) * s + (S.y - cy) * c, l = (S.x - cx) * c + (S.y - cy) * s;      // по какую сторону плоскости кольца центр мяча
      if (!q.done && n0 > 0 && n1 <= 0 && Math.abs(l) < q.a) {
        q.done = true; S.got++; S.mult = q.hit ? 1 : Math.min(CAP, S.mult + 1); if (!q.hit) S.clean++; S.score += S.mult; S.ev.push({ k: 'pass', n: S.mult, clean: !q.hit, q });
      }
      if (q.done && (Math.abs(n1) > R + TUBE + .5 || Math.abs(l) > q.a + R + TUBE)) q.gone = true;
      if (!q.done && S.x - cx > MISS) { S.dead = 'miss'; S.ev.push({ k: 'dead', q }); return; }
    }
    if (S.y < R) { S.y = R; S.dead = 'ground'; S.ev.push({ k: 'dead' }); return; }
    if (S.rings[0].x < S.x - 80) S.rings.shift(); fill(S, rnd);
  }
  /** Проверка сохранённой партии. */
  function load(s, rnd) {
    const num = ['seed', 't', 'x', 'y', 'vy', 'got', 'clean', 'mult', 'score', 'n'], q = ['k', 'x', 'y', 'a', 'th', 'amp', 'per', 'ph'];
    if (!num.every(k => Number.isFinite(s[k])) || !s.last || !Number.isFinite(s.last.x + s.last.y) || !Array.isArray(s.rings) || !s.rings.length || s.rings.length > 40 || !s.rings.every(r => r && q.every(k => Number.isFinite(r[k])) && ['', 'x', 'y'].includes(r.mv)) || s.y < R || s.y > TOP || s.last.x < s.x) throw new Error('Испорченная партия');
    const S = { ...make(0, rnd), ...s, vx: VX, vy: 0, since: 9, dead: '', ev: [] }; fill(S, rnd); return S;
  }
  return { R, TUBE, TOP, MISS, V, G, CAP, make, clone, flap, step, at, speed, load };
})();
