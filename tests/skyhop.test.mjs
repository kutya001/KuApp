/* «Выше облаков»: физика прыжка, опоры, помощники и опасности, сохранение и проходимость. Решатель играет настоящими правилами, решает раз в 0,1 с и обходится без змея, тумара и порывов. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const file = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'), Sky = new Function(file('apps/skyhop/js/logic.js') + '\nreturn Sky;')();
const rnd = new Function('return ' + file('shared/js/ku-game.js').match(/K\.rnd = (s => .*?return r; });/)[1].replace(/;$/, ''))();
const DT = 1 / 120, plain = (v) => JSON.parse(JSON.stringify(v));
const alone = (o, plats = [], more = {}) => ({ ...Sky.make(1, rnd), plats: plats.map((p) => ({ k: 0, x: 50, y: 0, w: 20, t: 'rock', amp: 0, per: 4, ph: 0, hit: -1, main: true, ...p })), items: [], foes: [], last: { x: 50, y: 1e9 }, cam: -1e6, ...more, ...o });
/* Нижний край кадра отодвигаем, чтобы проверять полёт сам по себе; real — оставить как в игре. */
const go = (S, sec, c = 0) => { for (let i = 0; i < sec / DT && !S.dead; i++) { if (!S.real) S.cam = -1e6; Sky.step(S, DT, typeof c === 'function' ? c(S) : c, rnd); } return S; };
const until = (S, c) => { for (let i = 0; i < 600 && !S.hops; i++) go(S, DT, c); assert.ok(S.hops, 'не приземлился'); return S; };

/** Поиск вширь лучом: из каждого состояния — влево, прямо, вправо на 0,1 с; остаются лучшие по достигнутой ступени. Гора создаётся заранее, шагу достаются только опоры рядом. */
function climb(seed, goal) {
  const base = Sky.make(seed, rnd), plats = [], foes = [], seen = new Set(), up = goal * Sky.METER + 200, S0 = Sky.clone(base);
  while (true) { for (const p of [...base.plats, ...base.foes]) if (!seen.has(p)) { seen.add(p); (p.w ? plats : foes).push(p); } if (base.last.y > up) break; base.cam += 200; Sky.fill(base, rnd); }
  const cell = (l) => { const m = []; for (const p of l) for (let c = Math.max(0, Math.floor((p.y - 60) / 40)); c <= (p.y + 60) / 40; c++) (m[c] = m[c] || []).push(p); return m; }, P = cell(plats), F = cell(foes);
  let l = [{ ...S0, items: [], last: { x: 0, y: 1e9 }, hits: new Map() }], best = 0;
  for (let turn = 0; turn < 9000 && best < goal; turn++) {
    const m = new Map(); for (const s of l) { const c0 = Math.max(0, Math.floor(s.y / 40)); for (const c of [-1, 0, 1]) {
      const src = P[c0] || [], q = { ...s, foes: F[c0] || [], ev: [], plats: src.map((p) => p.t === 'ice' || p.t === 'crumb' ? { ...p, hit: s.hits.has(p) ? s.hits.get(p) : -1 } : p) }; for (let i = 0; i < 12 && !q.dead; i++) Sky.step(q, DT, c, rnd); if (q.dead || q.dizzy) continue;
      const k = `${q.stand}|${Math.round(q.x / 5)}|${Math.round(q.y / 5)}|${Math.round(q.vy / 40)}|${Math.round(q.vx / 50)}`; if (m.has(k)) continue; m.set(k, q); src.forEach((p, i) => { const h = q.plats[i].hit; if (h >= 0 && h !== s.hits.get(p)) { q.hits = new Map(q.hits); q.hits.set(p, h); } });
    } }
    l = [...m.values()]; if (!l.length) return { ok: false, best }; best = Math.max(...l.map((s) => Sky.metres(s))); if (l.length > 36) { l = l.map((s, i) => [s, i * 7919 % 1009]).sort((a, b) => b[0].stand - a[0].stand || a[1] - b[1]).map((q) => q[0]); const n = {}; l = l.filter((s) => (n[s.stand] = (n[s.stand] || 0) + 1) <= 24).slice(0, 120); }
  }
  return { ok: best >= goal, best, t: l[0].t };
}
test('выше облаков: до 1500 м всегда есть путь обычными прыжками, без помощников', (t) => {
  for (let seed = +process.env.FROM || 1; seed <= (+process.env.SEEDS || 3); seed++) { const r = climb(seed * 1009, 1500); assert.ok(r.ok, `зерно ${seed}: ${JSON.stringify(r)}`); t.diagnostic(`зерно ${seed}: ${r.t.toFixed(0)} с`); }
});
test('выше облаков: ступени не дальше обычного прыжка, запас по времени есть и для самых дальних', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const S = Sky.make(seed * 31, rnd), main = new Map(); for (let i = 0; i < 60; i++) { for (const p of S.plats) if (p.main) main.set(p.k, p); S.cam += 120; Sky.fill(S, rnd); }
    for (let k = 1; k < main.size - 1; k++) { const a = main.get(k - 1), b = main.get(k), dy = b.y - a.y; assert.ok(dy > 10 && dy < Sky.APEX * .87, `подъём ${dy}`); const air = (Sky.HOP + Math.sqrt(Sky.HOP ** 2 - 2 * Sky.G * dy)) / Sky.G, need = Math.abs(Sky.gap(b.x, a.x)) + a.amp + b.amp - b.w / 2; assert.ok(need < Sky.VMAX * (air - .18), `ступень ${k}: ${need} за ${air}`); }
  }
});
test('выше облаков: прыжок по законам тяготения, инерция, переход через край', () => {
  const S = alone({ y: 0, vy: Sky.HOP }, [{ y: 0 }]); let top = 0, t = 0; while (S.hops < 1 && t < 5) { go(S, DT); top = Math.max(top, S.y); t += DT; } assert.ok(Math.abs(top - Sky.APEX) < .6, `высота ${top}`); assert.ok(Math.abs(t - 2 * Sky.HOP / Sky.G) < .02); assert.equal(S.vy, Sky.HOP); assert.equal(S.y, 0);
  const a = alone({ y: 500, vy: 0 }); go(a, 1.5, 1); assert.ok(a.vx > Sky.VMAX * .97 && a.vx <= Sky.VMAX, 'предел скорости'); const v = a.vx; go(a, .1, 0); assert.ok(a.vx > v * .5 && a.vx < v, 'отпустили — едет по инерции'); go(a, 2, 0); assert.ok(Math.abs(a.vx) < 1);
  const b = alone({ x: 98, y: 500, vx: 100 }); go(b, .1); assert.ok(b.x < 12, 'вышел справа — появился слева ' + b.x); assert.equal(Sky.gap(2, 98), 4); const e = alone({ x: 99, y: 5, vy: -50 }, [{ x: 3, y: 0, w: 14 }]); go(e, .2); assert.equal(e.hops, 1, 'опора у края держит с обеих сторон');
  const up = alone({ y: -5, vy: 100 }, [{ y: 0 }]); go(up, .1); assert.equal(up.hops, 0, 'снизу опора пропускает'); const fast = alone({ y: 60, vy: -900 }, [{ y: 0 }]); go(fast, .2); assert.equal(fast.hops, 1, 'на любой скорости не проскочить');
});
test('выше облаков: войлок, осыпь, лёд, едущая опора', () => {
  const jump = (y, type) => { const S = alone({ y, vy: 0 }, [{ y: 0, t: type }]); return until(S, 0).vy; }; assert.equal(jump(30, 'rock'), jump(90, 'rock')); assert.ok(jump(30, 'felt') > 195 && jump(15, 'felt') < jump(30, 'felt') && jump(300, 'felt') === Sky.CAP, 'войлок упругий, но не бесконечно');
  const c = alone({ y: 1, vy: -10 }, [{ y: 0, t: 'crumb' }]); go(c, .9); assert.equal(c.hops, 1); go(c, .4); assert.ok(c.hops === 1 && c.y < 0, 'осыпь выдерживает один прыжок'); const i = alone({ y: 1, vy: -10 }, [{ y: 0, t: 'ice' }]); go(i, 1.1); assert.equal(i.hops, 2, 'лёд успевает вытолкнуть дважды'); go(i, 1.2); assert.ok(i.hops === 2 && i.y < 0 && Sky.gone(i.plats[0], i.t)); go(i, 2); assert.ok(!Sky.gone(i.plats[0], i.t), 'лёд намёрз снова'); assert.ok(Sky.wide({ t: 'ice', w: 20, hit: 0 }, 1) < 12);
  const m = alone({ y: 20, vy: -1, t: 0 }, [{ y: 0, t: 'move', amp: 15, per: 4 }]); until(m, () => Math.sign(Sky.gap(Sky.px(m.plats[0], m.t), m.x)) * .5);
});
test('выше облаков: цветы дают порыв, змей поднимает, тумар спасает один раз, гроза и вихрь', () => {
  const f = alone({ y: 0, vy: 0, gust: 0 }, [], { items: Array.from({ length: 5 }, (_, i) => ({ t: 'flower', x: 50, y: 3 + i })) }); go(f, .02); assert.deepEqual([f.flowers, f.gust, f.items.length], [5, 1, 0]); f.vy = -80; assert.ok(Sky.gust(f)); assert.deepEqual([f.vy, f.gust], [Sky.HOP, 0]); assert.equal(Sky.gust(f), false, 'запас кончился');
  const k = alone({ y: 0, vy: 0 }, [], { items: [{ t: 'kite', x: 50, y: 4 }], foes: [{ t: 'storm', x: 50, y: 60, amp: 0, per: 1, ph: Sky.CYCLE - .5, r: 9 }] }); go(k, Sky.FLY); assert.ok(k.y > 200 && !k.dead, 'змей проносит мимо грозы'); assert.equal(Sky.gust(k), false);
  const s = alone({ y: 0, vy: -200, charm: true, real: true }, [], { cam: 0 }); go(s, .2); assert.ok(!s.dead && !s.charm && s.vy > 150, 'тумар вернул'); go(s, 3); assert.equal(s.dead, 'fall'); assert.equal(s.ev.filter((e) => e.k === 'dead').length, 1);
  const storm = (ph) => go(alone({ y: 0, vy: 30, t: 0 }, [], { foes: [{ t: 'storm', x: 50, y: 6, amp: 0, per: 1, ph, r: 7.5 }] }), .05).dead; assert.equal(storm(Sky.CYCLE - .5), 'storm'); assert.equal(storm(0), '', 'тёмная туча безвредна');
  const w = go(alone({ y: 0, vy: 90, x: 52 }, [], { foes: [{ t: 'whirl', x: 50, y: 6, amp: 0, per: 1, ph: 0, r: 5 }] }), .05); assert.ok(!w.dead && w.dizzy > 0 && w.vx > 90 && w.vy < 41);
});
test('выше облаков: одно зерно и одни движения — одна партия; сохранение продолжает её, испорченное отвергается', () => {
  const steer = (S) => { const p = S.plats.filter((q) => q.main && q.k === S.stand + 1)[0]; return p ? Math.max(-1, Math.min(1, Sky.gap(Sky.px(p, S.t), S.x) / 6)) : 0; }, play = (n) => { const S = Sky.make(77, rnd); for (let i = 0; i < n && !S.dead; i++) Sky.step(S, DT, steer(S), rnd); S.ev = []; return S; };
  assert.deepEqual(plain(play(4000)), plain(play(4000))); const a = play(2500); assert.ok(!a.dead && Sky.metres(a) > 40, 'простой ход вверх ' + Sky.metres(a)); const o = plain(a), b = Sky.load(plain(o), rnd); assert.deepEqual([b.x, b.y, b.top, b.gust, b.stand, b.plats.length], [a.x, a.y, a.top, a.gust, a.stand, a.plats.length]); for (const S of [a, b]) { S.safe = 0; for (let i = 0; i < 1200; i++) Sky.step(S, DT, steer(S), rnd); } assert.deepEqual([a.x, a.y, a.n], [b.x, b.y, b.n], 'дальше те же горы');
  for (const bad of [null, {}, { ...o, x: 'a' }, { ...o, plats: [] }, { ...o, plats: [{ t: 'rock' }] }, { ...o, items: [{ t: 'zzz', x: 1, y: 1 }] }, { ...o, last: null }, { ...o, y: o.cam - 50 }, { ...o, last: { x: 1, y: 1e9 } }]) assert.throws(() => Sky.load(plain(bad), rnd));
});
test('выше облаков: зоны по высоте, сложность растёт, память не копится', () => {
  assert.deepEqual([0, 149, 150, 700, 1300, 9999].map(Sky.zone), [0, 0, 1, 3, 5, 5]); const S = Sky.make(4, rnd), w = S.plats.slice(1, 9).reduce((a, p) => a + p.w, 0) / 8; for (let i = 0; i < 400; i++) { S.y = S.cam + 100; S.vy = 0; Sky.step(S, DT, 0, rnd); } const e = S.plats.filter((p) => p.main).slice(-8).reduce((a, p) => a + p.w, 0) / 8; assert.ok(e < w * .8, `${w} → ${e}`); assert.ok(S.plats.length < 90 && S.items.length < 90 && S.foes.length < 30);
});
