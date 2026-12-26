/* «Сыпучий песок», «Деревянные блоки», «Побег»: правила, одинаковая партия от одного зерна, сохранение, решаемость всех уровней. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const load = (files, name) => { const c = vm.createContext({ console }); vm.runInContext(files.map((f) => fs.readFileSync(new URL('../apps/' + f, import.meta.url), 'utf8')).join('\n') + `\nglobalThis.OUT = ${name};`, c); return c.OUT; };
const Sand = load(['sand/js/logic.js'], 'Sand'), Wood = load(['woodblock/js/logic.js'], 'Wood'), { Park, LEVELS } = load(['escape/js/logic.js', 'escape/js/levels.js'], '{ Park, LEVELS }');
const plain = (v) => JSON.parse(JSON.stringify(v));
/* Та же случайность, что K.rnd в каркасе. */
const rnd = (s) => { let a = s >>> 0; const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; r.int = (n) => r() * n | 0; r.mix = (l) => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = r.int(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; }; return r; };

/* ── Песок ── */
const DT = 1 / 120, count = (S) => S.g.reduce((a, v) => a + (v ? 1 : 0), 0);
/** Партия, в которой каждая фигура бросается в место, выбранное из зерна. */
function sandGame(seed, ticks, after) { const S = Sand.create(rnd(seed)), r = rnd(seed + 9); let did = null; const ev = []; for (let t = 0; t < ticks && !S.over; t++) { if (S.cur && S.cur !== did && !S.flash && S.cur.y > 0) { did = S.cur; if (r() < .5) Sand.turn(S); Sand.moveTo(S, r.int(60)); Sand.drop(S); } Sand.step(S, DT); ev.push(...S.ev); S.ev = []; if (after) after(S, t); } return { S, ev }; }

test('песок: фигура рассыпается ровно в 256 песчинок, горка осыпается и успокаивается', () => {
  const S = Sand.create(rnd(3)); Sand.drop(S); for (let t = 0; t < 1200 && !S.pieces; t++) Sand.step(S, DT); assert.equal(count(S), 256); S.cur = null; for (let t = 0; t < 600; t++) Sand.step(S, DT); assert.equal(count(S), 256, 'песок не пропадает и не берётся из воздуха'); assert.equal(S.awake, false);
  for (let y = 0; y < Sand.H - 1; y++) for (let x = 0; x < Sand.W; x++) if (S.g[y * Sand.W + x]) for (const d of [0, -1, 1]) if (x + d >= 0 && x + d < Sand.W && (!d || !S.g[y * Sand.W + x + d])) assert.ok(S.g[(y + 1) * Sand.W + x + d], `песчинка ${x},${y} ещё может осыпаться`);
});
test('песок: полоса от стены до стены исчезает, с разрывом — нет; чужой цвет остаётся', () => {
  const fresh = (gap) => { const S = Sand.create(rnd(1)); S.cur = null; for (let y = 134; y < 140; y++) for (let x = 0; x < 80; x++) if (x !== gap) S.g[y * 80 + x] = 1 << 3; else S.g[y * 80 + x] = 2 << 3; for (let x = 10; x < 20; x++) S.g[133 * 80 + x] = 3 << 3; S.awake = S.moved = true; return S; };
  const a = fresh(-1); let ev = []; for (let t = 0; t < 200; t++) { Sand.step(a, DT); ev.push(...a.ev); a.ev = []; } assert.equal(count(a), 10); assert.deepEqual(ev.map((e) => e.t), ['flash', 'clear']); assert.equal(ev[1].n, 480); assert.equal(a.score, 120);
  const b = fresh(40); for (let t = 0; t < 200; t++) Sand.step(b, DT); assert.equal(count(b), 490); assert.equal(b.score, 0);
});
test('песок: одинаковое зерно и действия — одинаковая партия; фигуры не зависят от того, как лежит песок', () => {
  const a = sandGame(77, 6000).S, b = sandGame(77, 6000).S; assert.deepEqual(plain(Sand.pack(a)), plain(Sand.pack(b))); assert.ok(a.pieces > 10);
  const seq = (still) => { const S = Sand.create(rnd(5)), l = []; for (let k = 0; k < 8; k++) { l.push([S.nxt.col, plain(S.nxt.c)]); if (still) Sand.moveTo(S, 0); Sand.drop(S); for (const n = S.pieces; S.pieces === n;) Sand.step(S, DT); S.g.fill(0); } return l; }; assert.deepEqual(seq(true), seq(false));
});
test('песок: случайные партии доходят до конца, полосы, цепочки и уровни случаются, шаг быстрый', (t) => {
  let clears = 0, best = 0, lvl = 0, steps = 0; const t0 = performance.now(); for (let s = 1; s <= 12; s++) { const { S, ev } = sandGame(s * 101, 120 * 900, () => { steps++; }); assert.ok(S.over); assert.equal(ev.filter((e) => e.t === 'over').length, 1); clears += ev.filter((e) => e.t === 'clear').length; best = Math.max(best, S.bestChain); lvl = Math.max(lvl, S.level); }
  const ms = (performance.now() - t0) / steps; t.diagnostic(`полос ${clears}, цепочка ${best}, уровень ${lvl}, шаг ${ms.toFixed(4)} мс`); assert.ok(clears > 40 && best >= 2 && lvl >= 3); assert.ok(ms < .5);
});
test('песок: поворот и движение не заводят фигуру в стену и песок', () => {
  const r = rnd(4); sandGame(8, 5000, (S) => { if (!S.cur) return; const k = r.int(12); if (k === 0) Sand.turn(S); if (k === 1) Sand.moveTo(S, r.int(80)); assert.ok(!Sand.hits(S, S.cur.c, S.cur.x, S.cur.y)); });
});
test('песок: сохранение возвращает партию, испорченное — отвергается', () => {
  const { S } = sandGame(21, 3000), o = plain(Sand.pack(S)), q = Sand.unpack(o, rnd(1)); assert.equal(count(q), count(S)); assert.ok(S.g.every((v, i) => v >> 3 === q.g[i] >> 3)); assert.deepEqual([q.score, q.level, q.cur.x, q.cur.col], [S.score, S.level, S.cur.x, S.cur.col]); assert.ok(JSON.stringify(o).length < 30000);
  for (const bad of [null, {}, { ...o, g: 'ab' }, { ...o, g: o.g + 'a' }, { ...o, g: 5 }, { ...o, nxt: null }, { ...o, score: 'x' }, { ...o, cur: { ...o.cur, x: 79 } }, { ...o, cur: { ...o.cur, c: [[0, 0]] } }]) assert.throws(() => Sand.unpack(bad, rnd(1)));
});

/* ── Деревянные блоки ── */
const empty = () => Array(81).fill(0);
test('блоки: 27 линий и квадратов, строка + столбец + квадрат убираются вместе', () => {
  assert.equal(Wood.UNITS.length, 27); for (const u of Wood.UNITS) assert.equal(new Set(u).size, 9); const cover = empty(); Wood.UNITS.flat().forEach((i) => cover[i]++); assert.ok(cover.every((n) => n === 3));
  const b = empty(); for (const u of [Wood.UNITS[0], Wood.UNITS[1], Wood.UNITS[2]]) for (const i of u) b[i] = 2; b[0] = 0; b[80] = 1; const r = Wood.put(b, Wood.SHAPES[0], 0, 0, 3); assert.equal(r.units, 3); assert.equal(r.cells.length, 21); assert.equal(r.b.filter(Boolean).length, 1);
  const sq = empty(); for (let y = 3; y < 6; y++) for (let x = 3; x < 6; x++) sq[y * 9 + x] = 1; const big = Wood.SHAPES.find((s) => s.n === 9); assert.equal(Wood.put(empty(), big, 3, 3, 1).units, 1, 'фигура 3×3 в квадрате сразу исчезает'); assert.equal(Wood.put(empty(), big, 2, 3, 1).units, 0);
});
test('блоки: фигуры разные, связные по клеткам, очки считаются', () => {
  assert.equal(new Set(Wood.SHAPES.map((s) => s.c.join('|'))).size, Wood.SHAPES.length); for (const s of Wood.SHAPES) { assert.equal(Math.max(...s.c.map((q) => q[0])) + 1, s.w); assert.equal(Math.max(...s.c.map((q) => q[1])) + 1, s.h); }
  const one = Wood.SHAPES[0]; assert.deepEqual([Wood.points(one, 0, 0), Wood.points(one, 1, 1), Wood.points(one, 2, 1), Wood.points(one, 3, 1), Wood.points(one, 1, 3), Wood.points(one, 1, 99), Wood.points(one, 1, 1, true)], [1, 19, 55, 109, 28, 37, 119]);
});
test('блоки: в каждой раздаче есть фигура, которая помещается; раздача одинакова от зерна', (t) => {
  let deals = 0, all = 0, moves = 0, slow = 0; for (let seed = 1; seed <= 30; seed++) { const r = rnd(seed + 500); let b = empty(), i = 0, tray = []; for (;;) { if (!tray.length) { const t0 = performance.now(); tray = plain(Wood.deal(b, seed, i, rnd)); slow = Math.max(slow, performance.now() - t0); assert.deepEqual(tray, plain(Wood.deal(b, seed, i, rnd))); i++; deals++; assert.ok(!Wood.stuck(b, tray)); if (Wood.solvable(b, tray, { n: 4000 })) all++; }
    const opts = []; tray.forEach((k, j) => { const s = Wood.SHAPES[k]; for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (Wood.fits(b, s, x, y)) opts.push([j, x, y]); }); assert.equal(!opts.length, Wood.stuck(b, tray)); if (!opts.length) break; const m = opts.map((o) => [Wood.put(b, Wood.SHAPES[tray[o[0]]], o[1], o[2], 1).units + r(), o]).sort((p, q) => q[0] - p[0])[0][1]; b = plain(Wood.put(b, Wood.SHAPES[tray[m[0]]], m[1], m[2], 1).b); tray.splice(m[0], 1); assert.ok(++moves < 1e5); } }
  t.diagnostic(`раздач ${deals}, целиком ставится ${all}, самая долгая ${slow.toFixed(1)} мс`); assert.ok(all / deals > .8);
  const almost = Array(81).fill(1); almost[40] = 0; assert.ok(!Wood.stuck(almost, Wood.deal(almost, 5, 90, rnd)), 'даже в единственную клетку что-то помещается');
});

/* ── Побег ── */
test('побег: не меньше ста разных уровней по возрастанию, каждый решается ровно за указанный минимум', (t) => {
  assert.ok(LEVELS.length >= 100); assert.equal(new Set(LEVELS.map((q) => q.map)).size, LEVELS.length); let slow = 0;
  LEVELS.forEach((q, n) => {
    const cars = Park.parse(q.map), pos = cars.map((c) => c.p), t0 = performance.now(), r = Park.solve(cars, pos); slow = Math.max(slow, performance.now() - t0); assert.ok(r, `уровень ${n + 1} не решается`); assert.equal(r.length, q.min, `уровень ${n + 1}`); assert.ok(!n || q.min >= LEVELS[n - 1].min);
    for (const [i, to] of r) { const [a, b] = Park.range(cars, pos, i); assert.ok(to >= a && to <= b && to !== pos[i]); pos[i] = to; assert.ok(Park.valid(cars, pos)); } assert.equal(pos[0], Park.OUT); const f = Park.flip(q.map), fc = Park.parse(f); assert.equal(Park.solve(fc, fc.map((c) => c.p)).length, q.min, 'вверх ногами — та же трудность');
  });
  assert.ok(LEVELS[0].min <= 5 && LEVELS.at(-1).min >= 40, 'от простого до трудного'); t.diagnostic(`уровней ${LEVELS.length}, ходов ${LEVELS[0].min}…${LEVELS.at(-1).min}, самое долгое решение ${slow.toFixed(0)} мс`); assert.ok(LEVELS.filter((q) => q.min >= 7 && q.min <= 12).length >= 20, 'запас для гонки');
});
test('побег: звёзды, неверные стоянки, тупик', () => {
  assert.deepEqual([5, 6, 8, 9].map((n) => Park.stars(n, 5)), [3, 2, 2, 1]); for (const bad of ['', '.'.repeat(36), 'A' + '.'.repeat(35), 'AA'.padEnd(36, 'b'), 'A.A'.padEnd(36, '.'), '.....BB'.padEnd(12, '.') + 'AA'.padEnd(24, '.'), null]) assert.throws(() => Park.parse(bad));
  const map = '..B.....B.....B...AA.C.....C.....C..'; assert.throws(() => Park.parse('.....A' + 'A'.padEnd(30, '.'))); const wall = Park.parse('...B.....B..AA.B.....C.....C.....C..'); assert.equal(Park.solve(wall, wall.map((c) => c.p)), null, 'столбец занят целиком — выхода нет'); assert.ok(Park.parse(map));
});
