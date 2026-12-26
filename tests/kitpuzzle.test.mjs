/* Четыре головоломки: onefill, colorfill, arrows, paintmaze. Каждый уровень решается, решения проверены независимо от самих игр. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, countFlow, rnd } from './kitpuzzle-gen.mjs';
const plain = (v) => JSON.parse(JSON.stringify(v));

test('Заполнять блоки: записанный путь верен, поле растёт, поиск пути работает с любого верного места', () => {
  const { Fill, LEVELS } = load('onefill', 'Fill'); assert.ok(LEVELS.length >= 100); assert.equal(new Set(LEVELS).size, LEVELS.length); let was = 0, r = rnd(3), slow = 0, miss = 0;
  LEVELS.forEach((s, i) => {
    const B = Fill.parse(s), w = B.w; assert.equal(new Set(B.path).size, B.n, `ур. ${i + 1}: без повторов`); assert.ok(Fill.ok(B, B.path)); B.path.forEach((c, j) => { if (j) { const p = B.path[j - 1], d = Math.abs(c % w - p % w) + Math.abs((c / w | 0) - (p / w | 0)); assert.equal(d, 1, `ур. ${i + 1}: шаг в соседнюю клетку`); } });
    assert.ok(w * B.h >= was && w <= 8 && B.h <= 10); was = w * B.h; const cut = B.path.slice(0, 1 + r.int(B.n - 1)), t = performance.now(), p = Fill.solve(B, cut); slow = Math.max(slow, performance.now() - t); if (!p) miss++; else assert.ok(Fill.ok(B, p) && p.length === B.n && cut.every((c, j) => p[j] === c));
  });
  assert.ok(miss <= 3, `не найдено с верного места: ${miss}`); assert.ok(slow < 400, `дольше всего ${slow | 0} мс`);
  const B = Fill.parse(LEVELS[50]); assert.ok(!Fill.ok(B, [])); assert.ok(!Fill.ok(B, [B.start, B.start])); assert.ok(!Fill.ok(B, [B.start, 999])); assert.ok(!Fill.ok(B, null)); assert.equal(Fill.solve(Fill.board(3, 1, [1, 1, 1], [1]), [1]), null, 'невозможное поле');
});

test('Многоцветное заполнение: у каждого уровня ровно одно решение', () => {
  // счётчик сверяем с прямым перебором на маленьких полях
  const slow = (N, dot, k) => { const own = new Set(dot.flatMap((d, c) => (d >= 0 ? [c] : []))), used = new Set(own); let n = 0; const line = (i) => { if (i === k) { n += used.size === N * N; return; } const [a, b] = dot.flatMap((d, c) => (d === i ? [c] : [])); const go = (c) => { for (const q of [c % N ? c - 1 : -1, c % N < N - 1 ? c + 1 : -1, c - N, c + N < N * N ? c + N : -1]) { if (q === b) line(i + 1); else if (q >= 0 && !used.has(q)) { used.add(q); go(q); used.delete(q); } } }; go(a); }; line(0); return n; };
  const r = rnd(4), seen = { 0: 0, 1: 0, many: 0 }; for (let t = 0; t < 1500; t++) { const N = 3 + t % 2, k = 1 + r.int(3), dot = Array(N * N).fill(-1); r.mix([...dot.keys()]).slice(0, k * 2).forEach((c, i) => { dot[c] = i >> 1; }); const n = slow(N, dot, k); assert.equal(countFlow(N, dot), n, `${N}: ${dot}`); seen[n > 1 ? 'many' : n]++; } assert.ok(seen[1] > 20 && seen.many > 20, JSON.stringify(seen));
  const { Flow, LEVELS } = load('colorfill', 'Flow'); assert.ok(LEVELS.length >= 100); assert.equal(new Set(LEVELS).size, LEVELS.length); let was = 0;
  LEVELS.forEach((s, i) => { const F = Flow.parse(s); assert.ok(F.N >= was && F.N <= 9 && F.k <= 9); was = F.N; assert.ok(Flow.won(F, F.sol) && Flow.ok(F, F.sol), `ур. ${i + 1}: решение верно`); assert.equal(new Set(F.sol.flat()).size, F.N ** 2); assert.equal(countFlow(F.N, F.dot), 1, `ур. ${i + 1}: решение одно`); });
  const F = Flow.parse(LEVELS[0]), L = plain(F.sol); assert.ok(!Flow.won(F, L.slice(0, 1).concat(L.slice(1).map(() => [])))); assert.ok(!Flow.ok(F, [L[1], L[0], ...L.slice(2)]), 'чужой цвет'); assert.ok(!Flow.ok(F, L.map(() => L[0]))); assert.ok(!Flow.ok(F, 'нет'));
});

test('Указатели: порядок есть всегда, даже если выпускать свободные стрелки наугад', () => {
  const { Arr, LEVELS } = load('arrows', 'Arr'), r = rnd(9); assert.ok(LEVELS.length >= 100); assert.equal(new Set(LEVELS).size, LEVELS.length); const count = [], fill = [];
  LEVELS.forEach((s, i) => {
    const B = Arr.parse(s), cells = B.list.flatMap((a) => plain(a.c)); assert.equal(new Set(cells).size, cells.length, `ур. ${i + 1}: стрелки не накладываются`); assert.ok(Math.min(...cells) >= 0 && Math.max(...cells) < B.w * B.h); count.push(B.list.length);
    for (const a of B.list) { assert.ok(a.c.length >= 2 && !a.c.some((c) => a.ray.includes(c))); a.c.forEach((c, j) => { if (j) assert.equal(Math.abs(c % B.w - a.c[j - 1] % B.w) + Math.abs((c / B.w | 0) - (a.c[j - 1] / B.w | 0)), 1); }); }
    assert.ok(Arr.order(B)); if (i > 3) assert.ok(Arr.free(B).length < B.list.length, `ур. ${i + 1}: не все свободны сразу`); while (B.left) { const f = Arr.free(B); assert.ok(f.length, `ур. ${i + 1}: тупик`); Arr.remove(B, r.pick(f)); }
  });
  const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length; assert.ok(mean(count.slice(-20)) > mean(count.slice(0, 20)) * 2, 'стрелок становится больше');
  assert.equal(Arr.order(Arr.parse('4x1:0R,3L')), null, 'две стрелки навстречу убрать нельзя');
});

test('Закрась лабиринт: застрять нельзя, записанное решение кратчайшее', () => {
  const { Maze, LEVELS } = load('paintmaze', 'Maze'); assert.ok(LEVELS.length >= 100); assert.equal(new Set(LEVELS).size, LEVELS.length); const par = [];
  LEVELS.forEach((s, i) => {
    const M = Maze.parse(s); let c = M.start; const done = new Set([c]); for (const d of M.sol) { const l = Maze.slide(M, c, d); assert.ok(l.length); l.forEach((q) => done.add(q)); c = l.at(-1); } assert.equal(done.size, M.n, `ур. ${i + 1}: решение красит всё`); assert.ok(Maze.safe(M), `ур. ${i + 1}: без тупиков`); par.push(M.sol.length);
    assert.equal(Maze.solve(M, 0, M.bit([M.start]), 150000).length, M.sol.length, `ур. ${i + 1}: короче нельзя`);
    // запасная подсказка всегда ведёт к незакрашенному и доводит до конца
    let at = 0, paint = M.bit([M.start]), n = 0; for (; !paint.every((v, j) => v === M.full[j]); n++) { assert.ok(n < 200); const w = Maze.near(M, at, paint); assert.ok(w); for (const d of w) { const g = M.stops[at].go.find((q) => q.d === d); paint = paint.map((v, j) => v | g.m[j]); at = g.to; } }
  });
  const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length; assert.ok(mean(par.slice(-20)) > mean(par.slice(0, 20)) * 2.5);
});
