// «Паук»: раскладка, ходы, сборка ряда, раздача, отмена, подсказка, сохранение.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), S = require('../apps/spider/js/rules.js');
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const deal = (n, seed) => S.start(n, S.shuffle(rng(seed)));
const table = P => JSON.stringify([P.cols, P.down, P.left, P.done, P.hist.length]);
const all = P => [...P.cols.flat(), ...P.done.flat(), ...P.deck.slice(104 - P.left * 10)];
/** Стол из заданных столбцов: карта — [старшинство 1…13, масть 0…n−1]; номера подбираются без повторов. */
const set = (n, cols, o = {}) => {
  const used = new Set(), id = ([r, s]) => { for (let k = s; k < 8; k += n) { const c = k * 13 + r - 1; if (!used.has(c)) { used.add(c); return c; } } throw Error('нет такой карты'); };
  const P = S.start(n, S.shuffle(rng(1))); P.cols = Array.from({ length: 10 }, (_, i) => (cols[i] || []).map(id)); P.down = P.cols.map((c, i) => (o.down || [])[i] || 0); P.left = o.left ?? 0; return P;
};
const run = (a, b, s = 0) => Array.from({ length: a - b + 1 }, (_, i) => [a - i, s]);

test('паук: раскладка — 54 карты, верхние открыты, пять раздач, карты по мастям поровну', () => {
  for (const n of [1, 2, 4]) for (let k = 0; k < 40; k++) {
    const P = deal(n, k); assert.deepEqual(P.cols.map(c => c.length), [6, 6, 6, 6, 5, 5, 5, 5, 5, 5]); assert.deepEqual(P.down, [5, 5, 5, 5, 4, 4, 4, 4, 4, 4]);
    assert.equal(P.left, 5); assert.equal(new Set(all(P)).size, 104); assert.equal(S.score(P), 500);
    const by = {}; for (const c of all(P)) { const q = S.suit(P, c) + ':' + S.rank(c); by[q] = (by[q] || 0) + 1; } assert.equal(Object.keys(by).length, 13 * n); assert.ok(Object.values(by).every(v => v === 8 / n));
  }
});
test('паук: переносится только открытая цепочка одной масти, на старшую на единицу карту или в пустой столбец', () => {
  const P = set(2, [[[9, 0], [5, 0], [4, 0], [3, 1]], [[6, 1]], [[4, 0]], [[7, 0], [6, 0], [5, 0]], [[8, 1]], [], [[2, 0]], [[1, 0]], [[1, 1]], [[13, 0]]], { down: [1] });
  const can = (f, i, t) => S.can(P, { f, i, t });
  assert.ok(!can(0, 1, 1), 'сверху чужая масть'); assert.ok(can(0, 3, 2), 'на чужую масть можно'); assert.ok(can(3, 0, 4)); assert.ok(can(3, 1, 5), 'часть цепочки в пустой столбец'); assert.ok(!can(3, 0, 1), 'семёрка на шестёрку нельзя');
  assert.ok(!can(9, 0, 7), 'король на туза нельзя'); assert.ok(!can(0, 0, 5), 'закрытую нельзя'); assert.ok(!can(3, 0, 3)); assert.ok(!can(5, 0, 1), 'из пустого'); for (const m of [null, {}, { f: 0, i: 3, t: 10 }, { f: -1, i: 0, t: 1 }, { f: 0, i: 9, t: 2 }, { f: 0, i: 1.5, t: 2 }]) assert.ok(!S.can(P, m));
  const was = table(P); assert.equal(S.apply(P, { f: 9, i: 0, t: 7 }), null); assert.equal(table(P), was); assert.equal(P.steps, 0);
  assert.ok(S.apply(P, { f: 0, i: 3, t: 2 })); assert.ok(S.apply(P, { f: 0, i: 1, t: 1 })); assert.equal(P.down[0], 0, 'девятка вскрылась'); assert.equal(S.score(P), 498);
});
test('паук: полный ряд уходит сам, под ним вскрывается карта, плюс 100 очков; отмена возвращает', () => {
  const P = set(1, [[[4, 0], ...run(13, 5)], run(4, 1), [[2, 0]]], { down: [1] }), was = table(P), r = S.apply(P, { f: 1, i: 0, t: 0 });
  assert.equal(r.got.length, 1); assert.equal(r.mid.cols[0].length, 14); assert.equal(P.done.length, 1); assert.deepEqual(P.done[0].map(S.rank), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]); assert.equal(P.cols[0].length, 1); assert.equal(P.down[0], 0); assert.equal(S.score(P), 599);
  assert.ok(S.undo(P)); assert.equal(table(P), was); assert.equal(S.score(P), 498);
  const Q = set(2, [run(13, 5), run(4, 1, 1)]); assert.equal(S.apply(Q, { f: 1, i: 0, t: 0 }).got.length, 0, 'разные масти ряд не собирают');
});
test('паук: раздача — по карте на столбец, при пустом столбце нельзя, рядов может собраться несколько', () => {
  const P = deal(1, 3), top = P.deck.slice(54, 64); assert.ok(S.apply(P, { deal: true })); assert.deepEqual(P.cols.map(c => c.at(-1)), top); assert.equal(P.left, 4); assert.equal(S.score(P), 499); for (let i = 0; i < 4; i++) S.apply(P, { deal: true }); assert.equal(P.left, 0); assert.equal(S.apply(P, { deal: true }), null, 'колода кончилась');
  const Q = set(1, [run(13, 1).slice(0, 12), run(13, 1).slice(0, 12), ...[5, 5, 5, 5, 7, 7, 7].map(r => [[r, 0]]), []], { left: 5 }); assert.ok(!S.canDeal(Q)); assert.equal(S.apply(Q, { deal: true }), null);
  Q.cols[9] = Q.cols[8].splice(0); Q.cols[8] = [Q.cols[7][0]]; const aces = [], rest = []; for (const c of Q.deck) (S.rank(c) ? rest : aces).push(c); Q.deck = [...rest.slice(0, 54), ...aces, ...rest.slice(54)]; const was = table(Q), r = S.apply(Q, { deal: true });
  assert.equal(r.got.length, 2); assert.equal(Q.done.length, 2); assert.deepEqual([Q.cols[0].length, Q.cols[1].length], [0, 0]); S.undo(Q); assert.equal(table(Q), was);
  const few = set(1, [run(9, 1)], { left: 1 }); assert.ok(S.canDeal(few), 'карт меньше десяти: заполнить столбцы нечем, раздать можно');
});
test('паук: отмена случайной партии возвращает каждое состояние', () => {
  for (let k = 0; k < 90; k++) {
    const n = [1, 2, 4][k % 3], r = rng(k + 500), P = deal(n, k), st = [table(P)];
    for (let i = 0; i < 250; i++) { const a = S.moves(P), m = S.canDeal(P) && (!a.length || r() < .04) ? { deal: true } : a[r() * a.length | 0]; if (!m) break; assert.ok(S.apply(P, m)); assert.equal(new Set(all(P)).size, 104); assert.ok(P.cols.every((c, j) => c.length ? P.down[j] < c.length : P.down[j] === 0)); st.push(table(P)); }
    const steps = P.steps; while (P.hist.length) { assert.equal(table(P), st.pop()); S.undo(P); } assert.equal(table(P), st[0]); assert.equal(P.steps, steps * 2); assert.equal(S.undo(P), null);
  }
});
test('паук: подсказка всегда допустима, не меняет стол и не ходит по кругу', () => {
  const wins = { 1: 0, 2: 0, 4: 0 };
  for (let k = 0; k < 60; k++) {
    const n = [1, 2, 4][k % 3], P = deal(n, k); let plan = [], i = 0;
    for (; i < 900 && !S.won(P); i++) {
      const was = table(P), steps = P.steps; let m = plan.shift(); if (!m) { const h = S.hint(P); assert.equal(table(P), was); assert.equal(P.steps, steps); if (!h) break; m = h.deal ? h : h.m; plan = (h.plan || []).slice(); }
      if (!m.deal) assert.ok(S.can(P, m)); assert.ok(S.apply(P, m), JSON.stringify(m));
    }
    assert.ok(i < 900, 'подсказки зациклились'); wins[n] += S.won(P);
  }
  console.log('по одним подсказкам сошлось из 20:', JSON.stringify(wins)); assert.ok(wins[1] >= 5);
});
test('паук: подсказка — сначала своя масть, честный отказ, пустой столбец перед раздачей', () => {
  let P = set(2, [[[2, 1], [5, 0]], [[6, 1]], [[6, 0]], ...Array(7).fill([[13, 0]]).map((c, i) => [[13, i % 2]])], { down: [1] }); assert.deepEqual(S.hint(P).m, { f: 0, i: 1, t: 2 });
  P = set(1, Array(10).fill([[13, 0]]).map((c, i) => [[i < 8 ? 13 : 2, 0]])); assert.equal(S.hint(P), null);
  P.left = 1; assert.deepEqual(S.hint(P), { deal: true });
  P = set(4, [[[9, 0], [13, 0]], [[13, 1]], [[13, 2]], [[13, 3]], [[13, 0]], [[13, 1]], [[13, 2]], [[13, 3]], [[9, 1]], []], { left: 1 }); const h = S.hint(P); assert.ok(h.m && P.cols[h.m.t].length === 0 && S.can(P, h.m));
});
test('паук: касание выбирает лучший ход цепочки', () => {
  const P = set(2, [[[8, 0], [7, 0], [6, 0]], [[9, 1]], [[9, 0]], [[7, 1]], [], ...Array(4).fill([[1, 0]]), [[1, 1]]]);
  assert.deepEqual(S.best(P, 0, 0), { f: 0, i: 0, t: 2 }, 'на свою масть'); assert.deepEqual(S.best(P, 0, 2), { f: 0, i: 0, t: 2 }, 'за последнюю карту — вся цепочка'); assert.equal(S.best(P, 4, 0), null);
  const Q = set(1, [[[5, 0]], [], ...Array(8).fill([[13, 0]])]); assert.equal(S.best(Q, 0, 0), null, 'столбец целиком в пустой столбец — бессмысленно');
});
test('паук: сохранение восстанавливает партию с отменой, испорченное не открывается', () => {
  const P = deal(2, 9), r = rng(4); for (let i = 0; i < 40; i++) { const a = S.moves(P); S.apply(P, a.length && r() > .1 ? a[r() * a.length | 0] : { deal: true }); } S.undo(P); S.undo(P);
  const good = JSON.parse(JSON.stringify(S.save(P))), Q = S.restore(good); assert.equal(table(Q), table(P)); assert.equal(Q.steps, P.steps); while (Q.hist.length) S.undo(Q); assert.deepEqual(Q.cols, deal(2, 9).cols);
  const bad = [null, 5, 'x', {}, [], { ...good, v: 2 }, { ...good, n: 3 }, { ...good, deck: good.deck.slice(1) }, { ...good, deck: good.deck.map(() => 1) }, { ...good, deck: good.deck.map(String) }, { ...good, log: null }, { ...good, log: [[0, 0, 1], ...good.log] }, { ...good, log: [null] }, { ...good, log: Array(9).fill(0) }, { ...good, steps: -1 }, { ...good, steps: '9' }, { ...good, steps: 1 }];
  for (const b of bad) assert.equal(S.restore(b), null, JSON.stringify(b)?.slice(0, 60));
});
