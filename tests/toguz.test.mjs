/* «Тогуз коргоол»: раскладка, взятия, туз, конец партии, запись, сила уровней. Курс «Школы логики» — в конце файла. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = f => fs.readFileSync(new URL('../apps/' + f, import.meta.url), 'utf8'), box = vm.createContext({});
const { makeToguz, makeToguzAI } = vm.runInContext(src('toguz/js/rules.js') + '\n;' + src('toguz/js/ai.js') + '\n;({ makeToguz, makeToguzAI })', box);
const T = makeToguz(), A = makeToguzAI(T), arr = a => Array.from(a), random = n => () => (n = n * 16807 % 2147483647) / 2147483647, Z = (o = {}) => Array.from({ length: 9 }, (_, i) => o[i + 1] || 0);
const after = (me, foe, o, hole) => { const a = T.make(Z(me), Z(foe), o); return T.after(a, hole - 1); };

test('начало: 9 лунок по 9, всего 162, девять ходов', () => { const a = T.start(); assert.equal(T.total(a), 162); assert.equal(T.legal(a).length, 9); assert.equal(T.turn(a), 0); });

test('раскладка: первый — в ту же лунку, дальше по кругу через сторону соперника', () => {
  const a = T.after(T.start(), 8);                                       // девятая лунка: 9 коргоолов, последний — в восьмую соперника, стало 10
  assert.deepEqual(arr(a), [9, 9, 9, 9, 9, 9, 9, 9, 1, 10, 10, 10, 10, 10, 10, 10, 0, 9, 10, 0, -1, -1, 1]);
  const L = T.look(T.start(), 8); assert.equal(L.way.length, 9); assert.equal(L.way[0], 8); assert.equal(L.last, 16); assert.equal(L.take, 10);
  const b = after({ 5: 20 }, { 1: 9 }, {}, 5); assert.equal(b[4], 2, 'двадцать: круг и ещё два'); assert.equal(b[5], 2); assert.equal(T.total(b), 29);
});

test('один коргоол переходит в следующую лунку; из девятой — к сопернику', () => {
  const a = after({ 3: 1, 4: 2 }, { 1: 1 }, {}, 3); assert.deepEqual([a[2], a[3]], [0, 3], 'в своей лунке ничего не берут');
  const b = after({ 9: 1, 1: 1 }, { 1: 1 }, {}, 9); assert.equal(b[9], 0); assert.equal(T.kaz(b, 0), 2, 'стало два — взяли');
});

test('взятие: только чётное, только у соперника, только по последнему', () => {
  assert.equal(T.kaz(after({ 8: 3, 1: 1 }, { 1: 5 }, {}, 8), 0), 6); assert.equal(T.kaz(after({ 8: 3, 1: 1 }, { 1: 4 }, {}, 8), 0), 0, 'пять — нечётное'); assert.equal(T.kaz(after({ 6: 3, 8: 1 }, { 1: 1 }, {}, 6), 0), 0, 'чётное в своей лунке');
  assert.equal(T.kaz(after({ 8: 4, 1: 1 }, { 1: 5, 2: 4 }, {}, 8), 0), 0, 'мимоходом ничего не берут');
});

test('туз: ровно три, один за партию, не в девятой и не напротив', () => {
  const t = (foe, o, hole = 8, n = 3) => after({ [hole]: n, 1: 1 }, foe, o, hole);
  let a = t({ 1: 2 }); assert.equal(T.tuz(a, 0), 9); assert.equal(T.kaz(a, 0), 3); assert.equal(a[9], 0);
  a = t({ 1: 2 }, { tuz: [4, -1] }); assert.equal(a[9], 3, 'второй туз не даётся'); assert.equal(T.kaz(a, 0), 0);
  a = t({ 1: 2 }, { tuz: [-1, 0] }); assert.equal(a[9], 3, 'туз соперника под тем же номером'); assert.equal(T.tuz(a, 0), -1);
  a = t({ 9: 2 }, {}, 9, 10); assert.equal(a[17], 3, 'девятая лунка тузом не бывает'); assert.equal(T.tuz(a, 0), -1);
  a = T.after(T.make([1, 2, 0], [1, 1, 3], { s: 1, tuz: [-2, -2] }), 2); assert.equal(a[1], 3, 'игра без туза'); assert.equal(T.tuz(a, 1), -2);
});

test('туз: всё, что падает, уходит хозяину, даже чужим ходом; ходить из него нельзя', () => {
  let a = after({ 9: 4, 1: 1 }, { 3: 3 }, { tuz: [1, -1] }, 9); assert.equal(a[10], 0); assert.equal(T.kaz(a, 0), 5, 'один в туз по дороге и четыре взятием');
  a = after({ 9: 3, 1: 1 }, { 2: 0, 4: 5 }, { tuz: [1, -1] }, 9); assert.equal(T.kaz(a, 0), 1, 'последний упал в туз — взят только он');
  a = T.after(T.make(Z({ 5: 1 }), Z({ 1: 5, 3: 2 }), { s: 1, tuz: [3, -1] }), 0); assert.equal(T.kaz(a, 0), 1, 'соперник сам отдаёт коргоол в наш туз'); assert.equal(a[12], 0); assert.ok(!T.legal(T.make(Z({ 5: 1 }), Z({ 1: 5 }), { s: 1, tuz: [3, -1] })).includes(3));
});

test('конец: больше половины, поровну, ходить нечем', () => {
  assert.equal(T.over(T.start()), null);
  assert.equal(T.over(T.make(Z({ 1: 5 }), Z({ 1: 75 }), { kaz: [82, 0] })).win, 0); assert.equal(T.over(T.make(Z(), Z(), { kaz: [81, 81] })).win, -1); assert.equal(T.over(T.make(Z({ 1: 1 }), Z({ 2: 1 }), { kaz: [80, 80] })), null);
  const e = T.over(T.make(Z(), Z({ 1: 30 }), { kaz: [70, 62] })); assert.deepEqual([e.win, ...arr(e.k)], [1, 70, 92]); assert.equal(e.why, 'нет ходов');
});

test('случайные партии: коргоолов всегда 162, партия кончается, запись её повторяет', () => {
  const r = random(7); let empty = 0;
  for (let n = 0; n < 1500; n++) {
    const g = T.game(); while (!g.over) { T.play(g, g.legal[Math.floor(r() * g.legal.length)]); assert.equal(T.total(g.a), 162); for (const s of [0, 1]) { const t = T.tuz(g.a, s); if (t >= 0) { assert.equal(g.a[t], 0, 'туз пуст'); assert.ok((t >= 9) === (s === 0) && t % 9 !== 8); } } assert.ok(T.tuz(g.a, 0) < 0 || T.tuz(g.a, 0) - 9 !== T.tuz(g.a, 1)); assert.ok(g.m.length < 1000); }
    if (g.why === 'нет ходов') { empty++; assert.equal(g.a[18] + g.a[19], 162); } assert.equal(g.win, g.a[18] > g.a[19] ? 0 : g.a[18] < g.a[19] ? 1 : -1);
    if (n % 50 === 0) { const q = T.replay(g.m.join('')); assert.equal(T.key(q.a), T.key(g.a)); assert.equal(q.win, g.win); assert.equal(T.replay(g.m.join('') + '1'), null, 'после конца ходов нет'); }
  }
  assert.ok(empty > 20, String(empty));
});

test('запись: чужое и испорченное не принимается, сдача', () => { assert.equal(T.replay('0'), null); assert.equal(T.replay('зз'), null); assert.equal(T.replay(5), null); assert.equal(T.replay('1'.repeat(4000)), null); const g = T.replay('3-'); assert.ok(g.over); assert.equal(g.win, 0); assert.ok(T.replay('3')); });

test('одна и та же позиция в третий раз: партия кончается, остаток делится', () => { const g = T.game(); g.a = T.make(Z({ 1: 1 }), Z({ 1: 1 }), { kaz: [80, 80] }); g.legal = T.legal(g.a); const a = T.after(g.a, 0); g.seen = { [T.key(a)]: 2 }; T.play(g, 0); assert.ok(g.over); assert.equal(g.why, 'повтор'); assert.equal(g.win, -1); });

test('компьютер: ходит по правилам и берёт, что дают', () => {
  const a = T.make(Z({ 1: 3, 8: 3, 5: 2 }), Z({ 1: 9, 5: 4 }), { kaz: [60, 60] }); assert.equal(A.think(a, 'hard', () => .5, 200).m, 7); const q = A.think(T.make(Z({ 4: 7 }), Z({ 1: 4 }), {}), 'easy'); assert.equal(q.m, 3); assert.equal(A.think(T.make(Z(), Z({ 1: 4 }), {}), 'mid'), null);
});

test('уровни: каждый следующий сильнее', { timeout: 120000 }, () => {
  const r = random(11), match = (x, y, ms, n) => { let w = 0; for (let i = 0; i < n; i++) { const g = T.game(), f = i % 2; T.play(g, Math.floor(r() * 9)); while (!g.over) T.play(g, A.think(g.a, T.turn(g.a) === f ? x : y, r, ms).m); w += g.win === f ? 1 : g.win < 0 ? .5 : 0; } return w / n; };
  for (const [x, y, ms, n] of [['mid', 'easy', 30, 16], ['hard', 'mid', 30, 12], ['master', 'hard', 40, 10]]) { const v = match(x, y, ms, n); assert.ok(v >= .7, `${x} против ${y}: ${v}`); }
});

/* ── Курс в «Школе логики» ── */
const kid = (() => { const box = vm.createContext({}), f = ['toguz/js/rules.js', 'toguz/js/ai.js', 'kidschool/js/logic-toguz.js', 'kidschool/js/courses-toguz.js'].map(n => fs.readFileSync(new URL('../apps/' + n, import.meta.url), 'utf8')); return vm.runInContext('const COURSES = [], GAMES = [];\n' + f.join('\n;\n') + '\n;({ COURSES, GAMES, TgKid, Toguz })', box); })();
const C = kid.COURSES[0], KT = kid.Toguz, TK = kid.TgKid, of = t => C.steps.filter(s => s.t === t);

test('курс: у каждой ступени от восьми обязательных шагов, задания 0 и 3 ступени не общие', () => {
  for (const a of '0123') assert.ok(C.steps.filter(s => !s.more && s.a.includes(a)).length >= 8, `ступень ${a}: ${C.steps.filter(s => !s.more && s.a.includes(a)).length}`);
  assert.ok(!C.steps.some(s => s.a.includes('0') && s.a.includes('3'))); assert.equal(kid.GAMES[0].id, 'toguz');
  for (const s of C.steps) assert.doesNotMatch(s.p + (s.h || '') + (s.no || ''), /[()«»…—=+×:]{2}|[()=+×]/, s.id);
});

test('курс: в позициях верное число лунок, у полной доски 162 коргоола', () => {
  for (const s of C.steps) if (s.me) { const n = s.me.length; assert.equal(s.foe.length, n, s.id); assert.ok(n >= 3 && n <= 9); if (n === 9) assert.equal(KT.total(TK.pos(s)), 162, s.id); if (s.tuz?.[0]) assert.equal(s.foe[s.tuz[0] - 1], 0, s.id); if (s.tuz?.[1]) assert.equal(s.me[s.tuz[1] - 1], 0, s.id); }
});

test('курс: в задании на ход верный ответ один, а выбор есть', () => {
  for (const s of of('tgmove')) { const a = TK.pos(s), ok = TK.good(s), l = KT.legal(a); assert.equal(ok.length, 1, s.id + ': ' + [...ok]); assert.ok(l.length >= 2, s.id); if (s.goal === 'safe') assert.ok(TK.risk(TK.pass(a)) >= 4, s.id + ' — угроза есть'); if (s.goal === 'most') assert.ok([...l].filter(m => KT.look(a, m).take).length >= 2, s.id); }
  for (const s of of('tglast')) assert.ok(s.me[s.from - 1] > 0, s.id);
  for (const s of of('tgcount')) { assert.ok(s.o.includes(TK.count(s)), `${s.id}: ${TK.count(s)}`); assert.equal(new Set(s.o).size, s.o.length); }
});

test('курс: задачи на несколько ходов решаются и не решаются короче', () => {
  for (const s of of('tgplan')) { const a = TK.pos(s), w = TK.solo(a, s.k, s.get); assert.ok(w && w.length === s.k, s.id); let b = a; for (const m of w) { assert.ok([...KT.legal(b)].includes(m)); b = TK.again(KT.after(b, m)); } assert.ok(KT.kaz(b, 0) >= s.get, s.id); }
  for (const s of of('tgduo')) {
    const a = TK.pos(s), ok = TK.firsts(a, s.get); assert.equal(ok.length, 1, s.id + ': ' + [...ok]); assert.ok(TK.best(a) < s.get, s.id + ' — в один ход не выходит');
    const b = KT.after(a, ok[0]); for (const r of KT.legal(b)) assert.ok(TK.best(KT.after(b, r)) >= s.get, `${s.id}: ответ ${r + 1}`);            // цель достижима при любом ответе, а не только при показанном
  }
});
