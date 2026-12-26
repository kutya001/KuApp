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
  for (let seed = +process.env.FROM || 1; seed <= (+process.env.SEEDS || 4); seed++) {
    const g = Flap.make(seed * 1013, rnd), all = []; while (g.n < 64) { g.x = g.last.x - 250; g.y = 50; g.vy = 0; const n = g.n; g.rings.length = 0; g.rings.push({ x: 1e9, k: -1 }); Flap.step(g, DT, rnd); for (const r of g.rings) if (r.k >= n) all[r.k] = r; }
    const first = Flap.make(seed * 1013, rnd); for (const r of first.rings) all[r.k] = r; first.last = { x: 1e9 };
    const near = (s) => { const l = []; for (let k = Math.max(0, s.got - 1); k < s.got + 2; k++) { const o = s.rings.find((r) => r.k === k); l.push({ ...(o || all[k]) }); } return { ...s, rings: l, ev: [] }; };
    let l = [first], best = 0;
    while (best < 60) {
      const was = l[0]; l = spread(l, (s) => [0, 1].flatMap((f) => { if (f && s.vy > 22) return []; const q = near(s); if (f) Flap.flap(q); for (let j = 0; j < 7 && !q.dead; j++) Flap.step(q, DT, rnd); return q.dead || q.rings.some((r) => r.hit) ? [] : [q]; }), (s) => `${s.got}|${Math.round(s.y / 2)}|${Math.round(s.vy / 10)}`);
      assert.ok(l.length, `зерно ${seed}: тупик после кольца ${best} ${JSON.stringify(was.rings)}`); best = Math.max(...l.map((s) => s.got)); l = l.filter((s) => s.got >= best - 1);
    }
  }
});
test('флаппи мячик: счёт, серия, промах, земля, сохранение', () => {
  const S = Flap.make(5, rnd), q = S.rings[0]; S.x = q.x - 1; S.y = q.y + 6; S.vy = -20; while (!S.got) Flap.step(S, DT, rnd); assert.deepEqual([S.score, S.mult, S.clean], [2, 2, 1], 'чистое — сразу ×2');
  const r = S.rings[1]; S.x = r.x - r.a - 1.5; S.y = r.y + 7; S.vy = -20; S.vx = 24; while (!S.got || (S.got < 2 && !S.dead)) Flap.step(S, DT, rnd); if (S.got === 2) assert.deepEqual([S.mult, S.score], [1, 3], 'задел обод — серия сначала');
  const m = Flap.make(5, rnd); for (let i = 0; i < 9999 && !m.dead; i++) { if (m.y < 80) Flap.flap(m); Flap.step(m, DT, rnd); } assert.equal(m.dead, 'miss'); assert.ok(Math.abs(m.x - m.rings[0].x - Flap.MISS) < 1);
  const f = Flap.make(5, rnd); while (!f.dead) Flap.step(f, DT, rnd); assert.equal(f.dead, 'ground');
  const u = Flap.make(5, rnd); u.x = u.rings[0].x - 1; u.y = u.rings[0].y - 6; Flap.flap(u); for (let i = 0; i < 20; i++) Flap.step(u, DT, rnd); assert.equal(u.got, 0, 'снизу вверх не считается');
  const { ev, ...s } = plain(S); s.dead = ''; const b = Flap.load(plain(s), rnd); assert.equal(b.score, S.score); assert.throws(() => Flap.load({ ...s, x: 'a' }, rnd)); assert.throws(() => Flap.load({ ...s, rings: [{}] }, rnd));
  const a = Flap.make(77, rnd), c = Flap.make(77, rnd); assert.deepEqual(plain(a), plain(c), 'одно зерно — одни кольца');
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
