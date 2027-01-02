/* «Школа логики», курсы про алгоритмы: башня, переправа, взломщик кода, ним и спички, программист. Каждое задание решается, ответы считает поиск. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = f => fs.readFileSync(new URL('../apps/kidschool/js/' + f, import.meta.url), 'utf8');
const { KidCode: K, COURSES } = vm.runInContext(['logic-code.js', 'courses.js', 'courses-code.js'].map(src).join('\n;\n') + '\n;({ KidCode, COURSES })', vm.createContext({}));
const IDS = ['hanoi', 'river', 'crack', 'nim', 'prog'], mine = COURSES.filter(c => IDS.includes(c.id)), steps = t => mine.flatMap(c => c.steps.filter(s => s.t === t).map(s => ({ ...s, tag: c.id + '/' + s.id, ages: s.a || c.ages }))), arr = a => JSON.parse(JSON.stringify(a));

test('пять курсов: от 16 до 26 шагов, у каждой ступени от шести обязательных, тексты подходят для голоса', () => {
  assert.equal(mine.length, 5);
  for (const c of mine) {
    assert.ok(c.steps.length >= 16 && c.steps.length <= 26, c.id + ' ' + c.steps.length); assert.equal(new Set(c.steps.map(s => s.id)).size, c.steps.length);
    for (const a of c.ages) assert.ok(c.steps.filter(s => !s.more && (!s.a || s.a.includes(a))).length >= 6, `${c.id}, ступень ${a}`);
    for (const s of c.steps) { assert.ok(s.p && s.p.length <= 125, `${c.id}/${s.id}: p ${s.p.length}`); assert.ok(s.h && s.h.length <= 90, `${c.id}/${s.id}: h ${s.h?.length}`); assert.ok(!/[()\[\]{}→↔×=]/.test(s.p + s.h), `${c.id}/${s.id}: значки`); if (s.a === '3') assert.ok(!/\b(ой|ура|молодец)\b/i.test(s.p)); }
  }
});

test('башня: решается, ограничение ходов достижимо, нечестные ходы запрещены', () => {
  for (const s of steps('hanoi')) { const w = K.hWay(s); assert.ok(w && w.length, s.tag); assert.ok(!s.max || w.length <= s.max && s.max <= w.length + 2, `${s.tag}: ${w.length}`); let p = s.b; for (const m of w) { assert.equal(K.hNo(s, p, ...m), ''); p = K.hGo(p, ...m); } assert.equal(p, s.g); if (s.ages === '0') assert.ok(s.more || w.length <= 5, s.tag); }
  for (let n = 1; n < 7; n++) assert.equal(K.hWay({ b: '0'.repeat(n), g: '2'.repeat(n) }).length, 2 ** n - 1);
  assert.equal(K.hNo({}, '01', 1, 0), 'big'); assert.equal(K.hNo({ rule: 'near' }, '00', 0, 2), 'rule'); assert.equal(K.hNo({ rule: 'ring' }, '00', 2, 0), ''); assert.equal(K.hNo({ rule: 'ring' }, '00', 0, 2), 'rule');
});

test('переправа: решение есть, оно укладывается в ограничение, а самый простой план у старших не проходит', () => {
  for (const s of steps('river')) {
    const w = K.rvWay(s); assert.ok(w, s.tag); if (s.limit) assert.equal(w.cost, s.limit, s.tag); if (s.max) assert.equal(w.length, s.max, `${s.tag}: ${w.length}`);
    let st = K.rvStart(s); for (const g of w) { assert.equal(K.rvSeat(s, g), ''); const r = K.rvGo(s, st, g); assert.equal(r.bad, '', s.tag); st = r.s; } assert.ok(K.rvDone(st));
    if (s.rules) { const bad = new Set(); let q = [K.rvStart(s)], seen = new Set(q); while (q.length) { const x = q.pop(); const here = K.rvAt(s, x, K.rvSide(x)); for (let k = 1; k <= s.cap; k++) for (const g of K.combos(here, k)) if (!K.rvSeat(s, g)) { const r = K.rvGo(s, x, g); if (r.bad) bad.add(r.bad); else if (!seen.has(r.s)) { seen.add(r.s); q.push(r.s); } } } for (const r of s.rules) assert.ok(bad.has(r.t), `${s.tag}: правило ни разу не мешает — ${r.t}`); }
  }
  assert.equal(K.rvWay(steps('river').find(s => s.id === 'd6')).length, 17);
  const naive = { ...steps('river').find(s => s.id === 'd1') }, t = Object.values(naive.time).sort((a, b) => a - b); assert.ok(t[1] + t[0] + t[2] + t[0] + t[3] > naive.limit, 'провожать по одному не успеть');
});

test('взломщик: код один, каждая подсказка нужна; живую игру можно выиграть при любом коде', () => {
  for (const s of steps('crack')) {
    if (s.live) { const w = K.ckWorst(s); assert.ok(w <= s.live, `${s.tag}: ${w}`); continue; }
    const l = K.ckLeft(s, s.clues); assert.equal(l.length, 1, s.tag + ' ' + l); assert.ok(!s.clues.some(c => c[0] === l[0]), s.tag); s.clues.forEach((c, i) => { assert.equal(c[0].length, s.n); assert.ok(K.ckLeft(s, s.clues.filter((_, j) => j !== i)).length > 1, `${s.tag}: строка ${i + 1} лишняя`); });
  }
  assert.deepEqual(arr(K.ckMarks('1146', '5644')), [1, 1]); assert.equal(K.ckSpot('1146', '4411'), 'o.oo'); assert.equal(K.ckSpot('123', '325'), 'ox.');
});

test('ним: верный ход один, в партиях есть выигрыш, соперник ходит по правилам и младшим поддаётся', () => {
  for (const s of steps('nim')) {
    if (s.find) { assert.equal(K.nmGood(s, s.heaps).length, 1, s.tag); assert.ok(K.nmMoves(s, s.heaps).length > 1, s.tag); continue; }
    const first = K.nmWin(s, s.heaps); assert.ok(first || s.pick, s.tag + ' — первым не выиграть');
    for (const me of s.pick ? [true, false] : [true]) { let h = arr(s.heaps), my = me, n = 0; while (K.nmMoves(s, h).length) { const l = K.nmMoves(s, h), m = my ? K.nmGood(s, h)[0] || l[0] : K.nmBot(s, h, s.lvl); assert.ok(l.some(x => x.join() === m.join())); h = K.nmGo(h, m); my = !my; assert.ok(++n < 99); } const won = s.lose ? my : !my; assert.equal(won, me === first || s.lvl < 2, `${s.tag}: ${me ? 'первым' : 'вторым'}`); }
  }
  assert.equal(K.nmWin({}, [1, 3, 5, 7]), false); for (let n = 1; n < 30; n++) assert.equal(K.nmWin({ take: 3 }, [n]), n % 4 !== 0);
  const s = { take: 2, heaps: [7] }; let won = 0; for (let g = 0; g < 200; g++) { let h = [7], my = true, r = g * 7919 + 13; while (h[0]) { const l = K.nmMoves(s, h); r = r * 16807 % 2147483647; h = K.nmGo(h, my ? l[r % l.length] : K.nmBot(s, h, 0)); my = !my; } if (!my) won++; } assert.ok(won > 120, 'случайная игра против «Поддаюсь»: ' + won);
});

test('спички: сначала неверно, решение есть и его не угадать сразу', () => {
  for (const s of steps('stick')) {
    const m = K.stMake(s), l = K.stSolve(s); assert.ok(!K.stOk(s, m.bits), s.tag); assert.ok(l.length >= 1, s.tag); if (s.eq && s.n === 1) assert.equal(l.length, 1, s.tag); for (const [a, b] of l) assert.ok(K.stOk(s, K.stSet(m.bits, a, b)));
    const on = [...m.bits].filter(b => b === '1').length, no = m.bits.length - on, C = (n, k) => k ? n * C(n - 1, k - 1) / k : 1, all = (s.do === 'add' ? 1 : C(on, s.n)) * (s.do === 'take' ? 1 : C(no, s.n)); assert.ok(l.length / all <= .25, `${s.tag}: ${l.length} из ${all}`); if (s.eq) assert.equal(K.eqRead(s, m.bits), s.eq);
  }
  assert.ok(K.eqTrue('8-3+2=7') && !K.eqTrue('05=5') && !K.eqTrue('')); assert.equal(K.squares([3, 3], '1'.repeat(24)).length, 14);
});

test('программист: образец работает на всех полях, помещается и короче решения нет; без нового приёма плашек не хватит', () => {
  for (const s of steps('prog')) {
    const P = K.pgParse(s.way), size = K.pgSize(P); for (const M of K.pgMaps(s)) { assert.equal(K.pgRun(M, P).why, '', s.tag); assert.equal(new Set((s.map || s.maps[0]).split('/').map(r => r.length)).size, 1, s.tag); }
    assert.equal(size, s.max, `${s.tag}: плашек ${size}`); assert.equal(K.pgText(K.pgParse(K.pgText(P))), K.pgText(P)); for (const x of K.pgFlat(P)) assert.ok(s.use.includes(x.b && x.c !== 'x' ? x.k : x.c), `${s.tag}: нет плашки ${x.c}`);
    if (size <= 6 && !s.use.includes('A')) assert.equal(K.pgShort({ ...s, use: s.use.replace(/[wcgh]/g, k => '?' + k + '*' + k) }, size), null, s.tag + ' — есть короче'); if (/[xwcghA]/.test(s.use)) assert.ok((s.maps || [s.map]).some(m => K.pgPlain(K.pgMap(m)) >= size) || s.maps, `${s.tag}: новый приём не нужен`);
    if (s.maps) assert.ok(!K.pgMaps(s).every((M, _, l) => [...M.walls].join() === [...l[0].walls].join() && M.end === l[0].end && M.gems.join() === l[0].gems.join()), s.tag + ' — поля одинаковые');
  }
  for (const s of steps('progbug')) { const b = K.pgBugs(s); assert.equal(b.length, 1, s.tag + ' ' + JSON.stringify(b)); assert.ok(!K.pgOk(s, K.pgParse(s.from))); }
  for (const s of steps('progask')) { const M = K.pgMap(s.map), r = K.pgRun(M, K.pgParse(s.from)); assert.ok(!['bump', 'loop', 'empty'].includes(r.why), s.tag + r.why); assert.notEqual(r.i, M.at, s.tag); }
});

test('бесконечный цикл и ошибки исполнения обрываются с причиной', () => {
  const run = (m, p) => K.pgRun(K.pgMap(m), K.pgParse(p)); assert.equal(run('>..F', '*h[l]').why, 'loop'); assert.equal(run('>..F', '*h[]').why, 'loop'); assert.equal(run('>..F', 'A | A').why, 'loop'); assert.equal(run('>..F', 'A | l A').why, 'loop'); assert.ok(run('>..F', '*h[l]').log.length < 500);
  assert.equal(run('>#.F', 'f').why, 'bump'); assert.equal(run('>..F', 't').why, 'empty'); assert.equal(run('>..F', 'f').why, 'end'); assert.equal(run('>*.F', '3[f]').why, 'gems'); assert.equal(run('>o.F', 'f f f').why, 'paint'); assert.equal(run('>o.F', 'f p f p f').why, 'paint'); assert.equal(run('>..F', '3[f]').why, '');
});

test('вопросы с числом: верный ответ есть среди вариантов один раз', () => { for (const s of steps('codeask')) { assert.equal(s.o.filter(x => x === K.answer(s)).length, 1, `${s.tag}: ${K.answer(s)}`); assert.equal(new Set(s.o).size, s.o.length); } });
