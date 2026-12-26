'use strict';
/* Бег шара, правила без рисования. x — вбок (дорога от −W до W), y — вверх (низ шара), z — вперёд, метры.
 * S: { seed, t, x, tx — куда ведёт палец, y, vy, z, air — секунд без опоры, want — прыжок просили столько секунд назад, obs, pits, gems, n — сколько рядов создано, end — где кончился последний ряд, c — середина прохода в нём, bonus, dead, ev }
 * Преграда: { x, z — передний край, w, h, d, mv: { a, p, ph } | null, hue }. Провал: { z, d, x0, x1 }. Кристалл: { x, y, z, got }.
 * Скорость зависит только от пройденного пути, поэтому у двоих с одним зерном дорога и движущиеся блоки совпадают. */
const Run = (() => {
  const W = 3.5, R = .5, J = 9.2, G = 24, GEM = 5, SIDE = 17, mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const speed = z => 14 + 14 * (1 - Math.exp(-Math.max(0, z) / 1500)), hard = z => 1 - Math.exp(-Math.max(0, z) / 1300);
  const bx = (o, t) => o.mv ? o.x + Math.sin(o.mv.ph + t * 6.2832 / o.mv.p) * o.mv.a : o.x;
  /** Следующий ряд. Проход шириной не меньше полутора шаров есть всегда, и до него хватает времени доехать от прошлого. */
  function row(S, rnd) {
    const n = S.n++, r = rnd(S.seed + n * 6151), z0 = S.end, h = hard(z0), v = speed(z0), B = (x, z, w, hh, d, mv) => S.obs.push({ x, z, w, h: hh, d, mv: mv || null, hue: n % 3 });
    const kinds = ['cubes']; if (n > 1) kinds.push('gate'); if (n > 2) kinds.push('low'); if (n > 3) kinds.push('pit', 'cubes'); if (n > 6) kinds.push('bridge', 'move'); if (n > 11) kinds.push('snake', 'gate'); if (n > 17) kinds.push('move2', 'pitlow');
    let k = kinds[r.int(kinds.length)]; if (k === S.kind) k = kinds[r.int(kinds.length)]; if (n === 0) k = 'cubes'; const jump = k === 'low' || k === 'pit' || k === 'pitlow', T = mix(1.2, .78, h) + (jump ? .25 : 0) + (S.jump ? .3 : 0), z = z0 + v * T, reach = Math.min(4.6, 6 * (T - .3)), c = clamp(S.c + (r() * 2 - 1) * reach, -W + 1.1, W - 1.1), was = S.c; let end = z, cc = c;
    if (k === 'cubes') { const m = 1 + r.int(2 + Math.round(h * 2.4)); for (let i = 0; i < m; i++) { const w = 1.1 + r() * .5, x = r() * (2 * W - w) - W + w / 2, dz = r() * v * .12; if (Math.abs(x - c) < w / 2 + R + .42) continue; const q = r() < .25 ? 2.6 : w; B(x, z + dz, w, q, w); end = Math.max(end, z + dz + w); } if (n && end === z) { const x = c > 0 ? c - 2.4 : c + 2.4; B(x, z, 1.3, 1.3, 1.3); end = z + 1.3; } }
    else if (k === 'gate') { const g = mix(1.35, .95, h); wall(z, c - g, c + g); end = z + .7; }
    else if (k === 'low') { const hh = mix(.6, .85, h); B(0, z, 2 * W, hh, .7); end = z + .7; cc = was; }
    else if (k === 'pit') { const d = v * mix(.2, .4, h * r() + .2 * h); S.pits.push({ z, d, x0: -W, x1: W }); end = z + d; cc = was; }
    else if (k === 'pitlow') { const d = v * .26; S.pits.push({ z, d, x0: -W, x1: W }); const e = z + d + v * 1.35; B(0, e, 2 * W, .65, .7); end = e + .7; cc = was; }
    else if (k === 'bridge') { const g = mix(1.25, .9, h), d = v * mix(.5, 1.2, r()); if (c - g > -W) S.pits.push({ z, d, x0: -W, x1: c - g }); if (c + g < W) S.pits.push({ z, d, x0: c + g, x1: W }); end = z + d; }
    else if (k === 'move' || k === 'move2') { const m = k === 'move' ? 1 : 2; for (let i = 0; i < m; i++) { const w = mix(1.5, 1.9, r()); B(0, z + i * v * .62, w, 1.4, 1.2, { a: W - w / 2 - .1, p: mix(3.4, 2.5, h), ph: r() * 6.28 }); end = z + i * v * .62 + 1.2; } cc = 0; }
    else if (k === 'snake') { let s = c > 0 ? 1 : -1; const m = 2 + r.int(2); for (let i = 0; i < m; i++) { const e = z + i * v * mix(.9, .74, h); wall(e, s > 0 ? .75 : -W, s > 0 ? W : -.75); end = e + .7; cc = s * 2; s = -s; } }
    function wall(e, a, b) { if (a > -W + .1) B((a - W) / 2, e, a + W, 2.6, .7); if (b < W - .1) B((b + W) / 2, e, W - b, 2.6, .7); }
    if (r() < .62) {                                             // кристаллы ведут от прошлого прохода к новому; над прыжком — дугой
      if (jump) { const z1 = k === 'low' ? z + .35 : z + (S.pits[S.pits.length - 1].d) / 2; for (let i = -2; i <= 2; i++) { const s = i * .13; S.gems.push({ x: was, y: .62 + 1.35 - 12 * s * s, z: z1 + s * v, got: false }); } }
      else for (let i = 0, m = 4; i < m; i++) { const q = (i + 1) / (m + 1); S.gems.push({ x: mix(was, c, q), y: .5, z: z0 + (z - z0) * (.2 + q * .75), got: false }); }
    }
    S.kind = k; S.jump = jump; S.end = end; S.c = cc;
  }
  function fill(S, rnd) { while (S.end < S.z + 95) row(S, rnd); }
  const make = (seed, rnd) => { const S = { seed, t: 0, x: 0, tx: 0, y: 0, vy: 0, z: 0, air: 0, want: 9, roll: 0, obs: [], pits: [], gems: [], n: 0, end: 10, c: 0, kind: '', jump: false, bonus: 0, got: 0, dead: '', ev: [] }; fill(S, rnd); return S; };
  const clone = S => ({ ...S, ev: [] }), jump = S => { S.want = 0; }, score = S => Math.floor(S.z) + S.bonus;
  const pitAt = (S, x, z) => { for (const p of S.pits) if (z > p.z && z < p.z + p.d && x > p.x0 && x < p.x1) return p; return null; };
  function step(S, dt, rnd) {
    const v = speed(S.z), ox = S.x; S.t += dt; S.want += dt; S.z += v * dt; S.roll += v * dt / R; S.tx = clamp(S.tx, -W + R, W - R); S.x += clamp((S.tx - S.x) * 17, -SIDE, SIDE) * dt;
    let floor = pitAt(S, S.x, S.z) ? -99 : 0; for (const o of S.obs) if (S.z > o.z - .1 && S.z < o.z + o.d + .1 && Math.abs(S.x - bx(o, S.t)) < o.w / 2 + .1 && S.y >= o.h - .3) floor = Math.max(floor, o.h);      // на низкий блок можно запрыгнуть
    const old = S.y; S.vy -= G * dt; S.y += S.vy * dt; S.air += dt; if (S.y <= floor && old >= floor - .3 && S.vy <= 0) { if (S.vy < -4) S.ev.push({ k: 'land', v: -S.vy }); S.y = floor; S.vy = 0; S.air = 0; }
    if (S.want < .14 && S.air < .08) { S.vy = J; S.want = 9; S.air = 1; S.y = Math.max(S.y, floor > -9 ? floor : 0); S.ev.push({ k: 'jump' }); }
    if (S.y < -.3) { S.dead = 'fall'; S.ev.push({ k: 'dead' }); return; }
    const cy = S.y + R;
    for (const o of S.obs) {
      if (o.z > S.z + 1.2 || o.z + o.d < S.z - 1.2) continue; const x = bx(o, S.t), px = clamp(S.x, x - o.w / 2, x + o.w / 2), py = clamp(cy, 0, o.h), pz = clamp(S.z, o.z, o.z + o.d), dx = S.x - px, dy = cy - py, dz = S.z - pz, d = Math.hypot(dx, dy, dz); if (d >= R * .93) continue;
      if (d && dy / d > .55 && S.y >= o.h - .3) continue;             // стоит сверху
      if (d && Math.abs(dx) / d > .68) { const q = px + Math.sign(dx) * R * .94; if (Math.abs(q) <= W - R + .12) { S.x = q; S.tx = dx > 0 ? Math.max(S.tx, q) : Math.min(S.tx, q); if (!S.rub) S.ev.push({ k: 'rub', x: px, y: cy }); S.rub = .15; continue; } }      // боком — трёмся, а не разбиваемся
      S.dead = 'hit'; S.ev.push({ k: 'dead', o }); return;
    }
    S.rub = Math.max(0, (S.rub || 0) - dt); S.vx = (S.x - ox) / dt;
    for (const e of S.gems) if (!e.got && Math.abs(e.z - S.z) < .75 && Math.abs(e.x - S.x) < .85 && Math.abs(e.y - cy) < .9) { e.got = true; S.got++; S.bonus += GEM; S.ev.push({ k: 'gem', e }); }
    if (rnd) { const b = S.z - 12; if (S.obs.length && S.obs[0].z < b - 4) S.obs = S.obs.filter(o => o.z + o.d > b); if (S.pits.length && S.pits[0].z + S.pits[0].d < b) S.pits.shift(); if (S.gems.length && S.gems[0].z < b) S.gems.shift(); fill(S, rnd); }
  }
  /** Проверка сохранённой партии; дорога впереди берётся из сохранения. */
  function load(s, rnd) {
    const ok = (o, l) => o && l.every(k => Number.isFinite(o[k])); if (!ok(s, ['seed', 't', 'x', 'z', 'n', 'end', 'c', 'bonus', 'got', 'y']) || !['obs', 'pits', 'gems'].every(k => Array.isArray(s[k]) && s[k].length < 400) || Math.abs(s.x) > W || s.z < 0 || s.end < s.z || !s.obs.every(o => ok(o, ['x', 'z', 'w', 'h', 'd']) && (!o.mv || ok(o.mv, ['a', 'p', 'ph']))) || !s.pits.every(o => ok(o, ['z', 'd', 'x0', 'x1'])) || !s.gems.every(o => ok(o, ['x', 'y', 'z']))) throw new Error('Испорченная партия');
    const S = { ...make(0, rnd), ...s, y: 0, vy: 0, air: 0, want: 9, tx: s.x, dead: '', ev: [] }, ahead = S.z + speed(S.z) * .9; S.obs = S.obs.filter(o => o.z + o.d < S.z - 1.2 || o.z > ahead); S.pits = S.pits.filter(o => o.z + o.d < S.z || o.z > ahead); fill(S, rnd); return S;      // после паузы — чистый кусок дороги
  }
  return { W, R, J, G, GEM, speed, hard, bx, make, clone, jump, step, score, pitAt, load };
})();
