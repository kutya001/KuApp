/* «Шашки» и «Точки и коробочки»: правила, ничьи, записи партий и сила компьютера. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const load = (app, names) => { const G = vm.createContext({ console }); vm.runInContext(['rules', 'ai'].map(f => fs.readFileSync(new URL(`../apps/${app}/js/${f}.js`, import.meta.url), 'utf8')).join('\n') + `\nObject.assign(globalThis, { ${names} });`, G); return G; };
const { Checkers: C, makeCheckersAI } = load('checkers', 'Checkers, makeCheckersAI'), { Dots: D, makeDotsAI } = load('dots', 'Dots, makeDotsAI'), plain = v => JSON.parse(JSON.stringify(v));
const seed = n => () => (n = n * 48271 % 2147483647) / 2147483647, sq = s => C.at(8 - s[1], 'abcdefgh'.indexOf(s[0]));
const board = (w, b) => { const l = C.start().fill(0), put = (t, v) => t.split(' ').filter(Boolean).forEach(q => { l[sq(q.slice(-2))] = q.length > 2 ? 2 * v : v; }); put(w, 1); put(b, -1); return l; };
const show = l => plain(l.map(m => [m.f, ...m.p].map(C.name).join(':') + (m.k ? '+' : ''))).sort();

test('шашки: число позиций от начальной совпадает с известным для русских шашек', () => {
  const count = (b, s, d) => { const l = C.moves(b, s); if (d === 1) return l.length; let n = 0; for (const m of l) { C.make(b, m); n += count(b, -s, d - 1); C.undo(b, m); } return n; };
  const b = C.start(), was = b.join(); assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(d => count(b, 1, d)), [7, 49, 302, 1469, 7482, 37986, 190146]); assert.equal(b.join(), was, 'после отмены ходов доска прежняя');
});
test('шашки: взятия — назад, обязательные, любое на выбор, турецкий удар, дамка посреди серии', () => {
  assert.deepEqual(show(C.moves(board('e5 a1', 'd4 h8'), 1)), ['e5:c3'], 'простая бьёт назад, другие ходы запрещены');
  assert.deepEqual(show(C.moves(board('c3', 'd4 d6 f6 b4'), 1)).map(s => s.length), [5, 8, 8], 'короткое взятие тоже можно выбрать');
  assert.deepEqual(show(C.moves(board('a5', 'b6 d6'), 1)), ['a5:c7:e5'], 'прошла мимо последнего ряда — простая');
  assert.deepEqual(show(C.moves(board('c5', 'd6 f6'), 1)), ['c5:e7:g5']);
  const k = C.moves(board('b6', 'c7 e7'), 1); assert.ok(k.length && k.every(m => m.k && m.c.length === 2), 'дошла до последнего ряда — дальше бьёт как дамка'); assert.deepEqual(show(k), ['b6:d8:f6+', 'b6:d8:g5+', 'b6:d8:h4+']);
  assert.deepEqual(show(C.moves(board('Da1', 'c3 f6'), 1)), ['a1:d4:g7', 'a1:d4:h8', 'a1:e5:g7', 'a1:e5:h8'], 'дамка бьёт через пустые поля');
  assert.deepEqual(show(C.moves(board('Da1', 'c3 e3'), 1)), ['a1:d4:f2', 'a1:d4:g1'], 'остановиться нужно там, откуда можно бить ещё'); assert.equal(C.moves(board('Da1', 'c3 d4'), 1)[0].c.length, 0, 'через две подряд прыгать нельзя');
  // турецкий удар: побитая шашка остаётся на доске до конца хода и загораживает путь
  for (const m of C.moves(board('Dc1', 'e3 g3 f6 c7 d4 b6'), 1)) assert.equal(new Set(m.c).size, m.c.length, 'одну шашку дважды не бьют');
});
test('шашки: конец партии — без ходов, трижды та же позиция, 15 ходов дамками', () => {
  const g = C.game(), set = (b, s) => { g.b = b; g.s = s; g.legal = C.moves(b, s); g.seen = {}; g.seen[C.key(g)] = 1; g.calm = 0; g.over = false; }, go = t => { const l = t.split(' ').map(sq), m = g.legal.find(q => q.f === l[0] && q.t === l[1]); assert.ok(m, t); C.play(g, m); };
  set(board('g3', 'h4 a3'), 1); g.b[sq('a3')] = 0; go('g3 f4'); assert.ok(!g.over); set(board('c3', 'd4'), 1); go('c3 e5'); assert.deepEqual([g.over, g.win], [true, 1]);
  set(board('b2 c1 h2', 'a3'), 1); go('h2 g3'); assert.ok(g.over && g.win === 1, 'запертой шашке ходить некуда — поражение');
  set(board('Da1', 'Dh2'), 1); for (const m of ['a1 b2', 'h2 g1', 'b2 a1', 'g1 h2', 'a1 b2', 'h2 g1', 'b2 a1']) go(m); assert.ok(!g.over); go('g1 h2'); assert.deepEqual([g.over, g.win, g.why], [true, 0, 'позиция повторилась трижды']);
  set(board('Da1', 'Dh2 a7'), 1); g.calm = 29; go('a1 b2'); assert.deepEqual([g.over, g.win], [true, 0]); set(board('Da1', 'Dh2 a7'), -1); g.calm = 29; go('a7 b6'); assert.ok(!g.over && g.calm === 0, 'ход простой начинает счёт заново');
});
test('шашки: запись партии восстанавливает её, невозможные ходы не принимаются', () => {
  const r = seed(5); for (let i = 0; i < 60; i++) { const g = C.game(); for (let k = 0; k < 160 && !g.over; k++) C.play(g, g.legal[r() * g.legal.length | 0]); const q = C.replay([...g.m]); assert.deepEqual([q.b.join(), q.s, q.over, q.win, q.calm], [g.b.join(), g.s, g.over, g.win, g.calm]); if (g.over) assert.equal(C.replay([...g.m, 'kg']), null, 'после конца ходов нет'); }
  for (const bad of [['zz'], ['kg', 'kg'], ['ko'], [''], [null], 'kg']) assert.equal(C.replay(bad), null, String(bad)); const s = C.replay([C.code(C.game().legal[0]), '-']); assert.deepEqual([s.over, s.win], [true, 1], 'сдались чёрные');
});
test('шашки: компьютер видит взятие и выигрыш, уровни отличаются по силе', t => {
  const A = makeCheckersAI(C), best = (b, s, lvl) => A.think({ b: Array.from(b), s, calm: 0 }, lvl, () => .9, 400).c;
  for (const lvl of ['mid', 'hard', 'master']) { const b = board('c3 e3 g3', 'b6 h6 f6'), m = C.moves(b, 1).find(q => C.code(q) === best(b, 1, lvl)); assert.ok(m, lvl); }
  const duel = (a, z, n, ms) => { let w = 0; const r = seed(77); for (let i = 0; i < n; i++) { const g = C.game(); while (!g.over && g.m.length < 220) { const l = C.distinct(g.legal), who = g.s > 0 === (i % 2 === 0) ? a : z, c = g.m.length < 4 ? C.code(l[r() * l.length | 0]) : A.think({ b: Array.from(g.b), s: g.s, calm: g.calm }, who, r, ms).c; C.play(g, g.legal.find(m => C.code(m) === c)); } w += g.over && g.win ? (g.win > 0 === (i % 2 === 0) ? 1 : 0) : .5; } return w / n; };
  const a = duel('mid', 'easy', 16, 60), b = duel('hard', 'mid', 12, 60); t.diagnostic(`средний против лёгкого ${a}, трудный против среднего ${b}`); assert.ok(a > .8 && b > .65, `${a} ${b}`);
});

test('точки: линии, коробочки, ход ещё раз, конец и запись', () => {
  for (const n of [4, 5, 6]) { const T = D.table(n); assert.equal(T.E, 2 * n * (n + 1)); assert.ok(T.eb.every(l => l.length === 1 || l.length === 2)); for (let b = 0; b < n * n; b++) assert.equal(new Set(plain(T.be[b])).size, 4); }
  const g = D.game(4), [a, b, c, d] = D.table(4).be[0]; for (const e of [a, b, c]) D.play(g, e); assert.equal(g.s, 1); assert.deepEqual(plain(D.play(g, d)), [0]); assert.deepEqual([g.s, g.own[0], ...g.sc], [1, 1, 0, 1], 'замкнул — ходит ещё'); assert.equal(D.play(g, d), null, 'занятую линию нельзя');
  const r = seed(9); for (let i = 0; i < 60; i++) { const n = 4 + i % 3, q = D.game(n, i % 2); while (!q.over) D.play(q, r() * q.T.E | 0); assert.equal(q.sc[0] + q.sc[1], n * n); const s = D.pack(q.m), z = D.replay(n, i % 2, D.unpack(s)); assert.deepEqual([z.win, ...z.sc], [q.win, ...q.sc]); assert.ok(s.length <= 168); assert.equal(D.replay(n, i % 2, [...D.unpack(s), 0]), null); }
  for (const bad of ['0', '0000', 'zz', '!!', null, '--00', 'a'.repeat(500)]) { const l = D.unpack(bad); assert.equal(l && D.replay(4, 0, l), null, String(bad).slice(0, 9)); } assert.equal(D.replay(4, 0, D.unpack('00--')).win, 0);
});
test('точки: сильный в концовках играет почти как полный перебор', t => {
  const A = makeDotsAI(D), r = seed(21), n = 4, T = D.table(n); let ok = 0, lost = 0; const N = 40;
  for (let i = 0; i < N; i++) {
    const g = D.game(n); while (g.m.length < T.E - 14) { const f = [...Array(T.E).keys()].filter(x => !g.e[x]), s = f.filter(x => T.eb[x].every(b => g.c[b] < 2)), l = s.length ? s : f; D.play(g, l[r() * l.length | 0]); }
    const free = [...Array(T.E).keys()].filter(x => !g.e[x]), c = Uint8Array.from(g.c), memo = new Map(), add = x => T.eb[x].filter(y => ++c[y] === 4).length, sub = x => { for (const y of T.eb[x]) c[y]--; };
    const V = m => { if (!m) return 0; let b = memo.get(m); if (b !== undefined) return b; b = -99; free.forEach((x, j) => { if (!(m >> j & 1)) return; const k = add(x), q = V(m ^ 1 << j); b = Math.max(b, k ? k + q : -q); sub(x); }); memo.set(m, b); return b; };
    let m = (1 << free.length) - 1, got = 0, turn = 1; const best = V(m); for (const x of A.think(n, [...g.m], 'hard', r, 300)) { assert.equal(turn, 1, 'после отданного хода линий нет'); const k = add(x); got += k; if (!k) turn = -1; m ^= 1 << free.indexOf(x); } const v = got + turn * V(m); if (v === best) ok++; else lost += best - v;
  }
  t.diagnostic(`лучший ход в ${ok} из ${N}, потеряно коробочек: ${lost}`); assert.ok(ok >= N * .9);
});
test('точки: уровни отличаются по силе', t => {
  const A = makeDotsAI(D), r = seed(4), duel = (a, z, n, N) => { let w = 0; for (let i = 0; i < N; i++) { const g = D.game(n, i % 2); while (!g.over) for (const x of A.think(n, [...g.m], g.s ? z : a, r, 50)) assert.ok(D.play(g, x), 'линия свободна'); w += g.win === 0 ? 1 : g.win < 0 ? .5 : 0; } return w / N; };
  const a = duel('mid', 'easy', 5, 100), b = duel('hard', 'mid', 5, 10), c = duel('hard', 'mid', 6, 5); t.diagnostic(`средний против лёгкого ${a}, трудный против среднего ${b} и ${c}`); assert.ok(a > .85 && b >= .8 && c >= .7, `${a} ${b} ${c}`);
});
