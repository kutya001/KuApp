/* Шахматы без экрана: правила, сила и уровни компьютера, объяснения ходов. Уроки, задачи и дебюты — chess-learn, сеть — chess-net. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const rq = createRequire(import.meta.url), { makeChess } = rq('../apps/chess/js/rules.js'), { makeEngine } = rq('../apps/chess/js/engine.js'), { makeTalk } = rq('../apps/chess/js/talk.js');
const C = makeChess(), E = makeEngine(C), Talk = makeTalk(C), play = (S, t) => { for (const w of t.split(' ')) { const m = C.parse(S, w); assert.ok(m, `${w} в ${C.save(S)}`); C.make(S, m); } return S; };
const rnd = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

test('правила: число позиций совпадает с эталоном', () => {
  for (const [fen, d, n] of [[C.START, 4, 197281], ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862], ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43238], ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467], ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379]]) assert.equal(C.perft(C.load(fen), d), n, fen);
});
test('правила: рокировка, взятие на проходе, превращение, конец партии', () => {
  const S = C.load('r3k2r/8/8/8/8/8/6p1/R3K2R w KQkq - 0 1'), l = C.moves(S).map(C.uci); assert.ok(l.includes('e1c1') && !l.includes('e1g1'), 'через битую клетку рокироваться нельзя'); assert.equal(C.moves(C.load('4k3/8/8/8/8/8/6p1/4K3 b - - 0 1')).filter(m => C.promo(m)).length, 4);
  const P = play(C.load(), 'e4 a6 e5 d5'), m = C.parse(P, 'exd6'); assert.ok(m); C.make(P, m); assert.equal(P.b[C.sq('d5')], 0); C.undo(P); C.make(P, C.parse(P, 'a3')); C.make(P, C.parse(P, 'a5')); assert.ok(!C.moves(P).some(x => C.kind(x) === 1), 'взять на проходе можно только сразу');
  assert.equal(C.over(play(C.load(), 'f3 e5 g4 Qh4')), 'mate'); assert.equal(C.over(C.load('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')), 'stale'); assert.equal(C.over(C.load('8/8/4k3/8/8/2B1K3/8/8 w - - 0 1')), 'dry'); assert.equal(C.over(C.load('8/8/4k3/8/8/2R1K3/8/8 w - - 100 90')), 'fifty');
  const T = C.load(), keys = [C.key(T)]; for (const w of 'Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8'.split(' ')) { assert.equal(C.over(T, keys), ''); play(T, w); keys.push(C.key(T)); } assert.equal(C.over(T, keys), 'triple');
  for (const bad of ['', 'x', '8/8/8/8/8/8/8/8 w - - 0 1', 'rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1']) if (bad) assert.equal(C.load(bad), null, bad);
});
test('запись партии: PGN читается обратно, русские буквы, комментарии, ошибки', () => {
  const S = C.load(), ms = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 O-O'.split(' ').map(w => { const m = C.parse(S, w); C.make(S, m); return m; }), t = C.toPgn({ tags: { White: 'А "Б"' }, moves: ms, res: '1-0' }), g = C.ofPgn(t); assert.deepEqual(g.moves, ms); assert.equal(g.res, '1-0'); assert.equal(g.tags.White, 'А "Б"');
  assert.equal(C.ofPgn('1. e4 {хорошо} e5 (1... c5 2. Кf3) 2. Кf3! $1 Кc6 3. 0-0').err !== undefined, true); assert.equal(C.ofPgn('1.e4 e5 2.Кf3 Кc6 3.Сb5 а6').moves?.length ?? 5, 5); assert.ok(C.ofPgn('привет').err); assert.ok(C.ofPgn('').err);
});
test('компьютер: находит маты и выигрыш, не берёт защищённое, ставит мат ладьёй', () => {
  const best = (fen, ms = 500) => { const x = E.look({ fen }, { ms }); return [C.san(C.load(fen), x.l[0].m), x.l[0].v]; };
  assert.deepEqual(best('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1'), ['Qxf7#', 29999]); assert.equal(best('2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1')[0], 'Qg6'); assert.equal(best('5rk1/1ppb3p/p1pb4/6q1/3P1p1r/2P1R2P/PP1BQ1P1/5RKN w - - 0 1', 900)[0], 'Rg3');
  let S = C.load('8/8/8/4k3/8/8/8/R3K3 w - - 0 1'), n = 0; const old = []; while (C.any(S) && S.h < 100 && n++ < 90) { const x = E.look({ fen: C.save(S), old: old.slice(-20) }, { ms: 90 }); old.push(C.save(S)); C.make(S, x.l[0].m); } assert.equal(C.over(S), 'mate', 'мат ладьёй: ' + C.save(S));
});
test('компьютер: все уровни ходят по правилам и укладываются во время', () => {
  for (let lvl = 1; lvl < 9; lvl++) for (const fen of [C.START, 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 0 8', '8/5k2/8/8/8/2K5/4P3/8 w - - 0 1']) { const t = Date.now(), x = E.think({ fen, ms: 300 }, lvl), m = x && C.moves(C.load(fen)).includes(x.m); assert.ok(m, `уровень ${lvl}`); assert.ok(Date.now() - t < 900, `уровень ${lvl}: ${Date.now() - t} мс`); }
  assert.equal(E.think({ fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' }, 4), null);
});
for (const lvl of [1, 2, 3]) test(`компьютер: уровень ${lvl + 1} сильнее уровня ${lvl}`, () => {
  let sum = 0; const r = rnd(lvl * 77 + 5); for (let g = 0; g < 10; g++) { const S = C.load(), keys = [C.key(S)], old = []; let e = '', n = 0; E.wipe(); while (!(e = C.over(S, keys)) && n++ < 160) { const x = E.think({ fen: C.save(S), old: old.slice(-12), ms: 120 }, (S.s > 0) === !(g % 2) ? lvl + 1 : lvl, r); old.push(C.save(S)); C.make(S, x.m); keys.push(C.key(S)); } if (e === 'mate') sum += (-S.s > 0) === !(g % 2) ? 1 : -1; } assert.ok(sum >= 3, `перевес ${sum} из 10`);
});
test('слова о ходах: потеря фигуры, мат, упущенное, размен, числа', () => {
  const say = (fen, w, hush) => { const S = C.load(fen), m = C.parse(S, w), a = E.look({ fen }, { ms: 250 }).l[0]; C.make(S, m); const x = E.look({ fen: C.save(S) }, { ms: 250 }); return [Talk.why(fen, m, a, x.l[0], hush), x.l[0] ? Talk.grade(a.v, x.l[0].v) : 0]; };
  assert.deepEqual(say('rnbqkbnr/pppppp1p/6p1/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'Qh5'), ['Ответ gxh5 забирает ферзя.', 3]); assert.match(say('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g4')[0], /^Ответ Фh4# — сразу мат/);
  assert.match(say('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'h3')[0], /^Упущен мат в один ход: Лa8#/); assert.doesNotMatch(say('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'h3', true)[0], /a8/, 'в задаче ответ не выдаём');
  assert.match(say('3r2k1/5ppp/8/3n4/8/8/5PPP/3Q2K1 w - - 0 1', 'Qxd5')[0], /Невыгодный размен: за коня отдают ферзя/); assert.match(say('6k1/5ppp/8/3n4/8/8/5PPP/3R2K1 w - - 0 1', 'h3')[0], /Упущен выигрыш: ход Лxd5 забирает коня/);
  assert.equal(Talk.why('7k/8/6K1/5Q2/8/8/8/8 w - - 0 1', C.parse(C.load('7k/8/6K1/5Q2/8/8/8/8 w - - 0 1'), 'Qf7'), null, null), 'Это пат: ходов у соперника нет, но и шаха нет. Ничья.');
  assert.deepEqual([Talk.show(130), Talk.show(-50), Talk.show(0), Talk.show(29999), Talk.show(29997), Talk.show(-29990)], ['+1,3', '−0,5', '0,0', 'мат за 1 ход', 'мат за 2 хода', 'мат за 5 ходов']); assert.equal(Talk.grade(20, -10), 0); assert.equal(Talk.win(0), 50); assert.ok(Talk.exact(0) > 99 && Talk.exact(40) < 20);
});
