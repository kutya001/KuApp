/* «Флаппи мячик», «Бег шара», «Прыгучий мячик»: правила и проходимость. Бот играет настоящими правилами игры, но с человеческими ограничениями:
 * не чаще одного взмаха в 0,2 с, вбок не быстрее 7 единиц в секунду, башня — не быстрее 230° в секунду. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const file = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const load = (app, name) => new Function(file(`apps/${app}/js/logic.js`) + `\nreturn ${name};`)();                                  // не vm: там обращение к Math в разы медленнее
const rnd = new Function('return ' + file('shared/js/ku-game.js').match(/K\.rnd = (s => .*?return r; });/)[1].replace(/;$/, ''))();      // та же случайность, что в игре
const DT = 1 / 120, plain = (v) => JSON.parse(JSON.stringify(v));
/** Поиск вширь по состояниям: next(состояние) → потомки, key — что считать одинаковым. Без прореживания: оно выбивает редкие пути и даёт ложные тупики. */
function spread(states, next, key) { const m = new Map(); for (const s of states) for (const q of next(s)) { const k = key(q); if (!m.has(k)) m.set(k, q); } return [...m.values()]; }

const Flap = load('flapball', 'Flap');
test('флаппи мячик: до 60-го кольца всегда есть чистый путь', () => {
  /* Человек: решение раз в 0,1 с, взмах не чаще раза в 0,2 с. */
  for (let seed = +process.env.FROM || 1; seed <= (+process.env.SEEDS || 2); seed++) {
    const g = Flap.make(seed * 1013, rnd), all = []; for (const r of g.rings) all[r.k] = r; while (g.n < 64) { g.x = g.last.x - 250; g.y = 50; g.vy = 0; const n = g.n; g.rings = [{ x: 1e9, k: -1 }]; Flap.step(g, DT, rnd); for (const r of g.rings) if (r.k >= n) all[r.k] = r; }
    const first = Flap.make(seed * 1013, rnd); first.last = { x: 1e9 };
    const near = (s) => { const l = []; for (let k = Math.max(0, s.got - 1), i = 0; i < 3; i++, k++) l.push({ ...(s.rings.find((r) => r.k === k) || all[k]) }); return { ...s, rings: l, ev: [] }; };
    let l = [first], best = 0;
    while (best < 60) {
      const was = l[0]; l = spread(l, (s) => [0, 1].flatMap((f) => { if (f && s.since < .2) return []; const q = near(s); if (f) Flap.flap(q); for (let j = 0; j < 12 && !q.dead; j++) Flap.step(q, DT, rnd); return q.dead || q.rings.some((r) => r.hit) ? [] : [q]; }), (s) => `${s.got}|${Math.round(s.y / 3)}|${Math.round(s.vy / 14)}|${Math.round(s.x / 4)}`);
      assert.ok(l.length, `зерно ${seed}: тупик после кольца ${best} ${JSON.stringify(was.rings)}`); best = Math.max(...l.map((s) => s.got)); l = l.filter((s) => s.got >= best - 1);
    }
  }
});
test('флаппи мячик: счёт, серия, промах, земля, сохранение', () => {
  const S = Flap.make(5, rnd), q = S.rings[0]; S.x = q.x - 1; S.y = q.y + 6; S.vy = -20; while (!S.got) Flap.step(S, DT, rnd); assert.deepEqual([S.score, S.mult, S.clean], [2, 2, 1], 'чистое — сразу ×2');
  const r = S.rings[1]; r.mv = ''; r.th = 0; S.x = r.x - r.a + 2; S.y = r.y + 8; S.vy = -20; S.vx = 10; while (S.got < 2 && !S.dead) Flap.step(S, DT, rnd); assert.ok(r.hit && !S.dead); assert.deepEqual([S.mult, S.score, S.clean], [1, 3, 1], 'задел обод — серия сначала');
  const m = Flap.make(5, rnd); for (let i = 0; i < 9999 && !m.dead; i++) { if (m.y < 80) Flap.flap(m); Flap.step(m, DT, rnd); } assert.equal(m.dead, 'miss'); assert.ok(Math.abs(m.x - m.rings[0].x - Flap.MISS) < 1);
  const f = Flap.make(5, rnd); while (!f.dead) Flap.step(f, DT, rnd); assert.equal(f.dead, 'ground');
  const u = Flap.make(5, rnd); u.x = u.rings[0].x - 1; u.y = u.rings[0].y - 6; Flap.flap(u); for (let i = 0; i < 20; i++) Flap.step(u, DT, rnd); assert.equal(u.got, 0, 'снизу вверх не считается');
  const { ev, ...s } = plain(S); s.dead = ''; const b = Flap.load(plain(s), rnd); assert.equal(b.score, S.score); assert.throws(() => Flap.load({ ...s, x: 'a' }, rnd)); assert.throws(() => Flap.load({ ...s, rings: [{}] }, rnd)); assert.throws(() => Flap.load(null, rnd));
  const a = Flap.make(77, rnd), c = Flap.make(77, rnd); assert.deepEqual(plain(a), plain(c), 'одно зерно — одни кольца');
});
/* Физика. Энергия: мяч (масса 1, полый) + кольцо на подвесе. */
const kin = (S, q) => (S.vx ** 2 + S.vy ** 2 + Flap.IB * S.w ** 2 + Flap.M * (q.ux ** 2 + q.uy ** 2) + Flap.inertia(q) * q.ut ** 2) / 2;
test('флаппи мячик: удар об обод — отражение по нормали, трение, энергия не растёт', () => {
  const r = rnd(42), v = (k) => (r() * 2 - 1) * k; let n = 0;
  for (let i = 0; i < 5000; i++) {
    const S = { vx: v(60), vy: v(90), w: v(20) }, q = { a: 8.5 + r() * 5, ux: v(8), uy: v(8), ut: v(1) }, f = r() * 6.28, nx = Math.cos(f), ny = Math.sin(f), rx = q.a * (i % 2 ? 1 : -1) + nx * Flap.TUBE, ry = ny * Flap.TUBE;
    const rel = () => { const x = S.vx - q.ux + q.ut * ry + S.w * Flap.R * ny, y = S.vy - q.uy - q.ut * rx - S.w * Flap.R * nx; return [x * nx + y * ny, -x * ny + y * nx]; }, e0 = kin(S, q), [vn, vt] = rel(), p0 = [S.vx + Flap.M * q.ux, S.vy + Flap.M * q.uy], hit = Flap.bounce(S, q, nx, ny, rx, ry, 0, 0);
    if (vn >= 0) { assert.equal(hit, 0, 'расходятся — удара нет'); continue; } n++; const [wn, wt] = rel(), e1 = kin(S, q); assert.ok(Math.abs(hit + vn) < 1e-9); assert.ok(e1 <= e0 + 1e-6, `энергия выросла: ${e0} → ${e1}`);
    assert.ok(wn >= -1e-9, 'после удара расходятся'); assert.ok(Math.abs(wt) <= Math.abs(vt) + Math.abs(vn) + 1e-6); assert.ok(Math.abs(S.vx + Flap.M * q.ux - p0[0]) + Math.abs(S.vy + Flap.M * q.uy - p0[1]) < 1e-6, 'импульс сохраняется');
  }
  assert.ok(n > 1500);
  /* Угол: без закрутки и с прямым ударом мяч отлетает точно назад по нормали; косой — теряет касательную скорость и начинает крутиться в сторону качения. */
  const q0 = () => ({ a: 1e6, ux: 0, uy: 0, ut: 0 }), k = (1 + Flap.E) / (1 + 1 / Flap.M), a = { vx: -30, vy: -30, w: 0 }, c = Math.SQRT1_2; Flap.bounce(a, q0(), c, c, 0, 0, 0, 0); assert.ok(Math.abs(a.vx - a.vy) < 1e-9 && Math.abs(a.vx - 30 * (k - 1)) < .01 && !a.w, JSON.stringify(a));
  const b = { vx: 20, vy: -40, w: 0 }; Flap.bounce(b, q0(), 0, 1, 0, 0, 0, 0); assert.ok(Math.abs(b.vy - 40 * (k - 1)) < .01 && b.vx > 0 && b.vx < 20 && b.w < 0, 'катится вперёд — крутится по часовой ' + JSON.stringify(b));
});
/** Мяч и одно неподвижное кольцо, до других далеко. */
const alone = (o, qo) => { const S = Flap.make(5, rnd), q = Object.assign(S.rings[0], { x: 0, y: 40, a: 11, th: 0, mv: '', amp: 0 }, qo); S.rings = [q, { ...S.rings[1], x: 1e6 }]; S.last = { x: 1e9, y: 40 }; return [Object.assign(S, { x: 0, y: 60, vx: 0, vy: 0 }, o), q]; };
test('флаппи мячик: подскок не выше точки падения, кольцо качается и успокаивается, вращение гаснет', () => {
  for (const dx of [-2, 0, 1.5]) {
    const [S, q] = alone({ x: -15 + dx, y: 70, vx: 0 }); let hit = false, top = 0, amp = 0; for (let i = 0; i < 1200 && !S.dead; i++) { Flap.step(S, DT, rnd); if (q.ux || q.uy) hit = true; if (hit) { top = Math.max(top, S.y); amp = Math.max(amp, Math.hypot(q.ox, q.oy)); } }
    assert.ok(hit && top < 62, `отскок до ${top}`); assert.ok(amp > .3 && amp < 8, `размах кольца ${amp}`); assert.ok(Math.abs(S.w) > .3, 'закрутился'); const [T, p] = alone({ y: 50, x: -60, vx: 0, w: 9 }, { ...q });
    for (let i = 0; i < 120 * 6; i++) { T.x = -60; T.y = 50; T.vy = 0; Flap.step(T, DT, rnd); } assert.ok(!p.ox && !p.oy && !p.ot && !p.ux && !p.uy && !p.ut, 'кольцо остановилось'); assert.ok(T.w < 1 && T.w > 0, 'вращение гаснет');
  }
});
test('флаппи мячик: обод не проскочить ни на какой скорости', () => {
  const r = rnd(7); for (let i = 0; i < 1500; i++) {
    const v = 100 + r() * 1500, f = r() * 6.28, mv = i % 3 ? 'y' : '', [S, q] = alone({}, { th: (r() - .5) * .9, mv, amp: mv ? 8 : 0, per: 2.4, ph: r() * 6 }), [cx, cy] = Flap.at(q, 0), e = i % 2 ? 1 : -1, ex = cx + e * q.a * Math.cos(q.th), ey = cy + e * q.a * Math.sin(q.th), l = Math.min(30, 9 + v * DT * .5);
    if (ey + Math.sin(f) * l < 5 || ey + Math.sin(f) * l > 93 || ex + Math.cos(f) * l > 15) continue; Object.assign(S, { x: ex + Math.cos(f) * l, y: ey + Math.sin(f) * l, vx: -Math.cos(f) * v, vy: -Math.sin(f) * v }); if (Math.hypot(S.x - 2 * cx + ex, S.y - 2 * cy + ey) < 8) continue;
    let was = 0; for (let j = 0; j < 40 && !S.dead && !was; j++) { Flap.step(S, DT, rnd); if (S.ev.some((x) => x.k === 'rim')) was = 1; } assert.ok(was, `пролетел сквозь обод: v=${v | 0}, угол ${f.toFixed(2)}`);
    if (!S.dead) for (const s of [-1, 1]) { const [x, y] = Flap.at(q, S.t), a = Flap.tilt(q); assert.ok(q.gone || Math.hypot(S.x - x - s * q.a * Math.cos(a), S.y - y - s * q.a * Math.sin(a)) > Flap.R + Flap.TUBE - 1.2, 'мяч застрял в ободе'); }
  }
});
test('флаппи мячик: взмах, скорость, одинаковые партии, сохранение прежней версии', () => {
  const free = (o) => alone({ x: -1e4, y: 50, ...o })[0], a = free({ vy: -60 }), b = free({ vy: 0 }), c = free({ vy: 40 }); for (const s of [a, b, c]) { s.was = s.vy; s.since = 9; Flap.flap(s); } assert.ok(a.vy > 25 && a.vy < b.vy && b.vy < c.vy && c.vy < Flap.V, 'толчок, а не одна и та же скорость'); assert.ok(a.vy + 60 > b.vy && b.vy > c.vy - 40);
  const d = free({ vy: -10 }), e = free({ vy: -10 }); d.since = 9; e.since = .03; Flap.flap(d); Flap.flap(e); assert.ok(e.vy < d.vy, 'частый взмах слабее'); const z = free({}); for (let i = 0; i < 600; i++) { if (i % 6 === 0) Flap.flap(z); Flap.step(z, DT, rnd); assert.ok(z.vy <= Flap.V && z.y <= Flap.TOP && z.vx < 2 * Flap.speed(z)); }
  const h = free({ vx: -25 }), t = []; for (let i = 0; i < 360; i++) { if (h.y < 48 && h.vy < 0) Flap.flap(h); Flap.step(h, DT, rnd); if (i % 60 === 59) t.push(h.vx); } assert.ok(t[0] < 12 && t[5] > .8 * Flap.speed(h) && t[1] > t[0] && t[2] > t[1], 'после удара назад скорость возвращается плавно ' + t);
  const play = (seed) => { const s = Flap.make(seed, rnd), log = []; for (let i = 0; i < 4000 && !s.dead; i++) { const q = s.rings.find((x) => !x.done); const [cx, cy] = Flap.at(q, s.t); if (i < 3000 && s.y < cy + 7 && s.vy < 5 && Math.abs(s.x - cx) > 8) Flap.flap(s); Flap.step(s, DT, rnd); log.push(...s.ev.map((x) => x.k)); s.ev.length = 0; } return [plain(s), log]; }, seen = new Set(); for (let i = 31; i < 39; i++) { const p = play(i); assert.deepEqual(p, play(i), 'одинаковые нажатия — одинаковая партия'); p[1].forEach((x) => seen.add(x)); } assert.ok(seen.has('rim') && seen.has('pass') && seen.has('dead'));
  /* Так сохраняла партию версия 7.2: ни вращения, ни качания. */
  const old = { seed: 7, t: 12.5, x: 200, y: 51, vx: 22.4, vy: -8, since: .3, rings: [{ k: 4, x: 215, y: 40, a: 11.4, th: .15, mv: '', amp: 0, per: 3.3, ph: 1, hit: false, done: false, gone: false }, { k: 5, x: 262, y: 46, a: 11.2, th: 0, mv: 'y', amp: 4, per: 3.2, ph: 2, hit: false, done: false, gone: false }], n: 6, got: 4, clean: 2, mult: 3, score: 9, dead: '', last: { x: 262, y: 46 } }, o = Flap.load(plain(old), rnd);
  assert.deepEqual([o.score, o.got, o.mult, o.x, o.rings[0].x], [9, 4, 3, 200, 215]); for (let i = 0; i < 500 && !o.dead; i++) { if (o.y < 48 && o.vy < 0) Flap.flap(o); Flap.step(o, DT, rnd); assert.ok([o.x, o.y, o.vx, o.vy, o.w, o.ang, ...o.rings.flatMap((q) => Flap.at(q, o.t))].every(Number.isFinite)); } assert.ok(o.rings.length > 3, 'дальше кольца создаются');
  const g = Flap.make(3, rnd), k = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [i, g.rings[i].a])); assert.ok(k[0] > 10 && k[0] < 11 && k[4] > 9.8 && Flap.speed(g) < 20, 'начало легче');
});
test('флаппи мячик: падение как на Земле, кольцо — почти настоящее', () => {
  for (const [m, sec] of [[.5, .319], [1, .452], [1.2, .495]]) { const [S] = alone({ x: -1e4, y: 60 }); let t = 0; while (S.y > 60 - m * Flap.METER && !S.dead) { Flap.step(S, 1 / 960, rnd); t += 1 / 960; } assert.ok(Math.abs(t - sec) < .006, `${m} м за ${t.toFixed(3)} с, на Земле ${sec}`); }
  const S = Flap.make(9, rnd), cm = (a) => (a - Flap.TUBE) * 2 / Flap.METER * 100; assert.ok(cm(S.rings[0].a) < 56, `первое кольцо ${cm(S.rings[0].a)} см`); while (S.n < 160) { S.x = S.last.x - 250; S.y = 50; S.vy = 0; S.rings = [{ x: 1e9, k: -1 }]; Flap.step(S, DT, rnd); } const a = S.rings.at(-1).a; assert.ok(cm(a) > 45 && cm(a) < 47, `дальние ${cm(a)} см, настоящее — 45,7`);
});

const Run = load('ballrun', 'Run');
/** Пройти дорогу до отметки goal поиском вширь: вбок не быстрее 7 единиц в секунду, решения — раз в 0,1 с. */
function runBot(seed, goal) {
  const base = Run.make(seed, rnd); while (base.end < goal + 60) { base.z = base.end; const o = base.obs, p = base.pits; base.obs = []; base.pits = []; base.gems = []; base.y = 5; base.dead = ''; Run.step(base, DT, rnd); base.obs = o.concat(base.obs); base.pits = p.concat(base.pits); }
  let l = [{ ...Run.make(seed, rnd), obs: [], pits: [], gems: [] }], far = 0;
  while (far < goal) {
    const z = l[0].z, obs = base.obs.filter((o) => o.z < z + 8 && o.z + o.d > z - 3), pits = base.pits.filter((o) => o.z < z + 8 && o.z + o.d > z - 3), was = l[0];
    l = spread(l, (s) => [-1, 0, 1].flatMap((a) => (s.air < .05 ? [0, 1] : [0]).flatMap((j) => { const q = Run.clone(s); q.obs = obs; q.pits = pits; if (j) Run.jump(q); for (let i = 0; i < 12 && !q.dead; i++) { q.tx = q.x + a * 7 / 17; Run.step(q, DT); } return q.dead ? [] : [q]; })), (s) => `${Math.round(s.x / .25)}|${Math.round(s.y / .3)}|${Math.round(s.vy / 3)}`);
    if (!l.length) return { ok: false, z, obs, pits, x: was.x }; far = l[0].z;
  }
  return { ok: true };
}
test('бег шара: до 3000 м всегда есть проход', () => { for (let seed = +process.env.FROM || 1; seed <= (+process.env.SEEDS || 6); seed++) { const r = runBot(seed * 77, 3000); assert.ok(r.ok, `зерно ${seed}: ${JSON.stringify(r)}`); } });
test('бег шара: прыжок, провал, удар, кристаллы, сохранение', () => {
  const mk = (o) => ({ ...Run.make(1, rnd), obs: [], pits: [], gems: [], end: 1e9, ...o }), go = (s, n, jump) => { for (let i = 0; i < n && !s.dead; i++) { if (i === jump) Run.jump(s); Run.step(s, DT, rnd); } return s.dead; }, box = (o) => ({ x: 0, z: 5, w: 1.3, h: 1.3, d: 1.3, mv: null, ...o });
  assert.equal(go(mk({ obs: [box()] }), 200), 'hit'); assert.equal(go(mk({ obs: [box({ x: 2 })] }), 200), '', 'мимо куба'); assert.equal(go(mk({ pits: [{ z: 5, d: 4, x0: -3.5, x1: 3.5 }] }), 200), 'fall'); assert.equal(go(mk({ pits: [{ z: 5, d: 4, x0: -3.5, x1: 3.5 }] }), 200, 25), '', 'провал перепрыгнут');
  assert.equal(go(mk({ obs: [box({ w: 7, h: .7, d: .7 })] }), 200, 20), '', 'барьер перепрыгнут'); assert.equal(go(mk({ pits: [{ z: 5, d: 9, x0: 1, x1: 3.5 }] }), 200), '', 'по мостику'); const g = mk({ gems: [{ x: 0, y: .5, z: 4, got: false }] }); go(g, 60); assert.equal(g.bonus, Run.GEM); assert.equal(Run.score(g), Math.floor(g.z) + 5);
  const s = Run.make(9, rnd), a = Run.make(9, rnd); assert.deepEqual(plain(s.obs), plain(a.obs)); const b = Run.load(plain({ ...s, z: 40, end: Math.max(s.end, 60) }), rnd); assert.ok(b.z === 40); assert.throws(() => Run.load({ ...plain(s), obs: [{ x: 1 }] }, rnd)); assert.throws(() => Run.load({}, rnd));
});

const Helix = load('helix', 'Helix');
/** Пройти башню до площадки goal без разгона (combo обнуляется), крутя не быстрее 230° в секунду. */
function helixBot(S, goal) {
  let l = [S], far = 0; while (far < goal) {
    l = spread(l, (s) => [-1, 0, 1].flatMap((d) => { const q = Helix.clone(s); q.fl = s.fl.slice(); for (let j = 0; j < 8 && !q.dead && !q.won; j++) { q.a += d * 4 * DT; Helix.step(q, DT); q.combo = 0; } return q.dead ? [] : [q]; }), (s) => `${s.i}|${Math.round(Helix.mod(s.a, Helix.TAU) / .12)}|${Math.round(s.y * 3)}|${Math.round(s.vy / 5)}`);
    if (!l.length) return { ok: false, far }; if (l.some((s) => s.won)) return { ok: true, t: l.find((s) => s.won).t }; far = Math.max(...l.map((s) => s.i)); l = l.filter((s) => s.i >= far - 1); if (l[0].t > 400) return { ok: false, far, long: true };
  }
  return { ok: true };
}
/* Площадки создаются по очереди из одного источника случайности, поэтому для поиска вширь создаём их все заранее. */
const tower = (seed, lvl, n) => { const S = Helix.make(seed, lvl, rnd); for (S.i = 0; S.i < n; S.i++) { S.y = -S.i * Helix.GAP - .01; S.vy = -1; const f = S.fl[S.i]; S.fl[S.i] = { ...f, s: f.s.map(() => 0) }; Helix.step(S, DT); S.fl[S.i - 1] = f; S.i--; } S.i = 0; return { ...Helix.make(seed, lvl, rnd), fl: S.fl }; };
test('прыгучий мячик: все 60 уровней проходятся, в бесконечной башне путь есть до 150-й площадки', (t) => {
  const from = +process.env.FROM || 1, to = +process.env.LEVELS || 60; const times = []; for (let n = from; n <= to; n++) { const k = Helix.total(n), r = helixBot(tower(0, n, k), k + 1); assert.ok(r.ok, `уровень ${n}: ${JSON.stringify(r)}`); times.push((r.t / k).toFixed(2)); } t.diagnostic('секунд на площадку: ' + times.join(' '));
  for (let seed = 1; seed <= 3; seed++) { const r = helixBot(tower(seed * 99, 0, 160), 150); assert.ok(r.ok, `зерно ${seed}: ${JSON.stringify(r)}`); }
});
test('прыгучий мячик: отскок, просвет, шипы, разгон, финиш, сохранение', () => {
  const mk = (k, o) => { const S = Helix.make(1, 0, rnd); S.fl = S.fl.map((f) => ({ ...f, sp: 0, s: f.s.map(() => k) })); return { ...S, ...o, ev: [] }; }, go = (s, n) => { for (let i = 0; i < n && !s.dead && !s.won; i++) Helix.step(s, DT); return s; };
  const a = go(mk(1), 60); assert.equal(a.hits, 1); assert.ok(a.vy > 0 || a.y > 0); assert.equal(go(mk(2), 90).dead, 'spike'); const b = go(mk(0), 130); assert.ok(b.i >= 3 && b.combo === b.i && b.score === b.i * (b.i + 1) / 2);
  const c = go(mk(2, { combo: 3 }), 60); assert.ok(!c.dead && c.i === 1 && c.combo === 0, 'после трёх пролётов разбивает и опасную'); assert.ok(go(mk(3), 90).won);
  const s = Helix.make(5, 0, rnd); for (let i = 0; i < 40; i++) { s.i++; s.y = -s.i * Helix.GAP + 1; } s.i = 3; const d = Helix.load(plain(Helix.pack({ ...s, score: 7 })), 0, rnd), e = Helix.make(5, 0, rnd); assert.deepEqual(plain(d.fl.slice(0, 9)), plain(e.fl.slice(0, 9)), 'после загрузки площадки те же'); assert.equal(d.score, 7); assert.throws(() => Helix.load({ seed: 1 }, 0, rnd)); assert.throws(() => Helix.load({ ...Helix.pack(s), i: 1e9 }, 0, rnd));
});
