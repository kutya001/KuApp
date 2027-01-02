/* Шахматные курсы «Школы логики» (chplay, chtac, chpro): каждая позиция законна и решается, неверное не принимается, мат вынужденный и короче не бывает, соперник отвечает по правилам. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = f => fs.readFileSync(new URL('../apps/' + f, import.meta.url), 'utf8');
const { makeChess, makeKidChess, makeEngine, COURSES } = vm.runInContext(['chess/js/rules.js', 'chess/js/engine.js', 'kidschool/js/logic-chess.js', 'kidschool/js/courses.js', 'kidschool/js/courses-chess.js'].map(src).join('\n;\n') + '\n;({ makeChess, makeKidChess, makeEngine, COURSES })', vm.createContext({}));
const C = makeChess(), K = makeKidChess(C), MINE = ['chplay', 'chtac', 'chpro'], mine = MINE.map(id => COURSES.find(c => c.id === id)), steps = (...t) => mine.flatMap(c => c.steps.filter(s => t.includes(s.t)).map(s => ({ ...s, tag: c.id + '/' + s.id })));
const arr = a => JSON.parse(JSON.stringify(a)), need = (c, a) => c.steps.filter(s => !s.more && (!s.a || s.a.includes(a))), names = (l, n) => arr(l).map(i => K.name(i, n)).sort().join(' ');
const play = (S, ms) => ms.forEach(u => { const m = C.byUci(S, u); assert.ok(m, u); C.make(S, m); });

test('курсы на месте: возраст, число шагов, тексты для голоса', () => {
  assert.ok(mine.every(c => c && c.kind === 'chess')); assert.equal(mine.map(c => c.ages).join(), '01,123,23'); assert.ok(mine.reduce((a, c) => a + c.steps.length, 0) >= 95);
  for (const a of '01') assert.ok(need(mine[0], a).length >= 12, a); for (const c of mine) for (const a of c.ages) assert.ok(need(c, a).length >= 8, c.id + a);
  for (const c of mine) for (const s of c.steps) { const tag = c.id + '/' + s.id; for (const x of [s.p, s.h].filter(Boolean)) { assert.doesNotMatch(x, /[()+×"#=/]/, tag); assert.doesNotMatch(x, /(^|[^а-я])(ой|ура|ты [а-я]+л|ты [а-я]+ла)([^а-я]|$)/i, tag); } if (s.b?.includes('/')) { const S = C.load(s.b); assert.ok(S, tag + ': позиция невозможна'); assert.equal(C.save(S).split(' ').slice(0, 2).join(), s.b.split(' ').slice(0, 2).join(), tag); } }
});

test('позиции без ошибок: шах белым — только где это сказано, игра не окончена', () => {
  for (const s of steps('chmove', 'chline', 'chvote', 'chend')) { const S = C.load(s.b); assert.ok(C.any(S), s.tag); assert.equal(S.s, 1, s.tag); assert.equal(C.check(S), /королю шах/.test(s.p), s.tag); if (s.last) { const t = C.sq(s.last.slice(2)); assert.ok(S.b[t] < 0 && !S.b[C.sq(s.last.slice(0, 2))], s.tag + ': последний ход'); } if (/ [KQkq]+ /.test(s.b)) assert.equal(C.save(S).split(' ')[2], s.b.split(' ')[2], s.tag + ': рокировка'); }
});

test('дорога фигуры: путь есть, укладывается в ходы, старт и звёздочки не под боем', () => {
  for (const s of steps('chrun')) { const R = K.run(s), w = K.runPath(R), z = K.runZone(R); assert.ok(w && w.length >= 2 && w.length <= s.max && s.max <= w.length + 3, s.tag); assert.ok(!z.has(R.at), s.tag); let r = R; for (const j of w) { const m = K.runMoves(r).find(x => x.to === j); assert.ok(m && !m.bad, s.tag); r = K.runStep(r, j); } assert.equal(r.stars.size, 0); }
  const R = K.run({ n: 5, at: 'Ra1', stars: 'a5', foes: 'bb3 pc4', walls: '' }), bad = K.runMoves(R).filter(m => m.bad).map(m => K.name(m.to, 5)).sort(); assert.deepEqual(arr(bad), ['a2', 'a4', 'd1']);
});

test('съешь всех: решение есть, но не любой порядок подходит', () => {
  for (const s of steps('chsolo')) { const b = K.set(s.b, s.n), w = K.solo(b, s.n); assert.ok(w, s.tag); assert.equal(w.length, K.left(b) - 1, s.tag); let c = b; for (const m of w) { assert.ok(K.soloMoves(c, s.n).some(x => x[0] === m[0] && x[1] === m[1]), s.tag); c = K.soloGo(c, m); } assert.equal(K.left(c), 1); let ok = 0, all = 0; (function f(x) { if (K.left(x) === 1) { ok++; all++; return; } const l = K.soloMoves(x, s.n); if (!l.length) { all++; return; } for (const m of l) f(K.soloGo(x, m)); })(b); assert.ok(ok < all, s.tag); if (!s.a.includes('0')) assert.ok(ok / all < .2, s.tag); }
});

test('расстановка: решения есть, известные ответы сходятся, подсказка ведёт из любого начала', () => {
  for (const s of steps('chput')) { const P = K.put(s), l = K.putAll(P, [], 500); assert.ok(l.length, s.tag); for (const on of l) assert.ok(K.putOk(P, on), s.tag); assert.ok(!K.putOk(P, l[0].slice(1)), s.tag); }
  const n = (n, piece, k, goal = 'peace') => K.putAll(K.put({ n, piece, k, goal }), [], 1e4).length; assert.equal(n(4, 'Q', 4), 2); assert.equal(n(5, 'Q', 5), 10); assert.equal(n(6, 'Q', 6), 4); assert.equal(n(4, 'R', 4), 24); assert.equal(n(3, 'Q', 3), 0);
});

test('покажи и сосчитай: ответ есть, ход фигуры сходится с настоящими правилами', () => {
  for (const s of steps('chpick')) { const l = K.pick(s); assert.ok(l.length && l.length < (s.n || 8) ** 2 / 2, s.tag); assert.equal(new Set(l).size, l.length); if (!/^(go|checks)/.test(s.goal)) assert.equal(l.length, 1, s.tag); }
  for (const s of steps('chnum')) { const v = K.num(s); assert.equal(s.o.filter(x => x === v).length, 1, `${s.tag}: ${v}`); assert.equal(new Set(s.o).size, s.o.length); assert.ok(s.o.length <= 4, s.tag); }
  const S = C.load('4k3/8/2p5/8/3Q4/8/1P6/4K3 w - - 0 1'), b = K.small(S), mv = (f, t) => C.moves(S).filter(m => C.name(C.from(m)) === f).map(m => C.name(C.to(m))).sort().join(' '); for (const q of ['d4', 'b2']) assert.equal(names(K.go(b, 8, K.at(q)), 8), mv(q));
  assert.equal(K.num({ n: 6, b: 'Rd1 pd4 pe5', goal: 'swap:d4' }), 0); assert.equal(K.num({ n: 6, b: 'Rd1 nd4', goal: 'swap:d4' }), 3);
});

test('бой с пешками: белые выигрывают при любой защите, зевнуть тоже можно', () => {
  for (const s of steps('chgame')) {
    const n = s.n, memo = new Map(), b0 = K.set(s.b, n), w = K.gWin(b0, n, 1, memo); assert.ok(w > 1 && w <= 6, `${s.tag}: ${w}`); const seen = new Set();
    (function all(b, d) { const k = b.join(''); if (seen.has(k)) return; seen.add(k); assert.ok(d < 9, s.tag); const m = K.gGood(b, n, memo)[0]; assert.ok(m, s.tag); const c = K.gGo(b, m), o = K.gOver(c, n, 1); if (o) return assert.equal(o, 1, s.tag); const l = K.gMoves(c, n, -1), r = K.gReply(c, n, memo); assert.ok(l.some(x => x[0] === r[0] && x[1] === r[1]), s.tag); for (const x of l) { const e = K.gGo(c, x), p = K.gOver(e, n, -1); assert.ok(p >= 0, s.tag); if (!p) all(e, d + 1); } })(b0, 0);
  }
  const b = K.set('Pa5 Pb5 Pc5 pa7 pb7 pc7', 8), l = K.gGood(b, 8, new Map()); assert.deepEqual(arr(l).map(m => m.map(i => K.name(i, 8)).join('')), ['b5b6']);
});

test('один ход с целью: верные ходы есть, и их меньше половины', () => {
  for (const s of steps('chmove')) { const ok = K.moveOk(s.b, s.goal), all = C.moves(C.load(s.b)); assert.ok(ok.length && ok.length < all.length / 2, `${s.tag}: ${ok.map(C.uci)}`); if (/castle|ep/.test(s.goal)) assert.equal(ok.length, 1, s.tag); }
  assert.deepEqual(arr(K.moveOk('4r1k1/5ppp/8/4N3/8/3P4/5PPP/6K1 w - - 0 1', 'guard').map(C.uci)).sort(), ['d3d4', 'e5f3', 'f2f4']);
});

/* полный перебор без отсечений и без шахов вперёд — независимая проверка решателя */
const slowMate = (S, n) => C.moves(S).some(m => { C.make(S, m); const l = C.moves(S), r = !l.length ? C.check(S) : n > 1 && l.every(x => { C.make(S, x); const v = slowMate(S, n - 1); C.undo(S); return v; }); C.undo(S); return r; });
test('мат в N: вынужденный, короче нет, первый ход единственный (или равный), любая защита не спасает', () => {
  for (const s of steps('chline').filter(x => x.goal.startsWith('mate'))) {
    const L = K.line(s), ok = K.lineOk(L); assert.ok(ok.length >= 1 && ok.length <= 2, `${s.tag}: ${ok.map(C.uci)}`); if (s.id !== 'a1') assert.equal(ok.length, 1, s.tag); assert.ok(ok.includes(K.lineHint(L)), s.tag); if (L.n > 1) assert.ok(!K.mates(C.load(s.b), L.n - 1), s.tag + ': мат короче'); if (L.n < 3) { assert.ok(slowMate(C.load(s.b), L.n), s.tag); for (const m of C.moves(L.S)) { C.make(L.S, m); const l = C.moves(L.S), v = !l.length ? C.check(L.S) : L.n > 1 && l.every(x => { C.make(L.S, x); const r = slowMate(L.S, L.n - 1); C.undo(L.S); return r; }); C.undo(L.S); assert.equal(v, ok.includes(m), `${s.tag}: ${C.uci(m)}`); } }
    (function all(n) { L.n = n; const m = K.lineHint(L); assert.ok(m, s.tag); C.make(L.S, m); if (!K.lineDone(L)) { assert.ok(n > 1, s.tag); const r = K.lineReply(L); assert.ok(C.moves(L.S).includes(r)); for (const x of C.moves(L.S)) { C.make(L.S, x); all(n - 1); C.undo(L.S); } } C.undo(L.S); })(L.n);
  }
});

test('выигрыш фигуры: ход единственный, приём настоящий, выигранное остаётся', () => {
  const E = makeEngine(C);
  for (const s of steps('chline').filter(x => x.goal.startsWith('win'))) {
    const L = K.line(s), ok = K.lineOk(L), base = L.base; assert.equal(ok.length, 1, `${s.tag}: ${ok.map(C.uci)}`); let n = 0, first = 0;
    for (;;) { const m = K.lineHint(L); assert.ok(m, s.tag); first ||= m; C.make(L.S, m); if (!n && s.th) { const b = K.small(L.S), i = (C.to(m) >> 4) * 8 + (C.to(m) & 7), hit = K.hits(b, 8, i).filter(j => b[j] < 0), king = b.indexOf(-6), rich = v => K.VAL[Math.abs(v)]; if (s.th === 'fork') assert.ok(hit.filter(j => b[j] === -6 || rich(b[j]) > rich(b[i]) || rich(b[j]) >= 5).length >= 2, s.tag); if (s.th === 'pin') assert.ok(hit.some(j => { const c = Int8Array.from(b); c[j] = 0; return K.hits(c, 8, i).includes(king); }), s.tag); if (s.th === 'skewer') { const c = Int8Array.from(b); c[king] = 0; assert.ok(hit.includes(king) && K.hits(c, 8, i).some(j => b[j] < 0 && j !== king && !K.hits(b, 8, i).includes(j)), s.tag); } if (s.th === 'open') assert.ok(C.check(L.S) && !hit.includes(king), s.tag); } n++; if (K.lineDone(L)) break; assert.ok(n <= L.all + 1, s.tag); C.make(L.S, K.lineReply(L)); L.n = Math.max(1, L.n - 1); }
    assert.ok(-K.sum(L.S) - base >= L.v, s.tag); const r = E.look({ fen: s.b, old: [] }, { d: 6, ms: 4000 }); assert.equal(C.uci(r.l[0].m), C.uci(first), s.tag + ': сильный компьютер играет так же');
  }
});

test('выбор хода: ответ один, остальные хуже с запасом', () => {
  const E = makeEngine(C);
  for (const s of steps('chvote')) { const S = C.load(s.b); assert.ok(s.o.length === 3 && s.o.every(u => C.byUci(S, u)), s.tag); const v = s.o.map(u => K.voteRate(s, u)), i = K.vote(s), rest = v.filter((_, j) => j !== i), sign = s.goal === 'bad' ? -1 : 1; assert.ok(rest.every(x => (v[i] - x) * sign >= 2), `${s.tag}: ${v}`); if (s.goal === 'bad') assert.ok(rest.every(x => x >= 0), s.tag);
    const e = s.o.map(u => { const T = C.load(s.b); play(T, [u]); return -E.look({ fen: C.save(T), old: [] }, { d: 5, ms: 3000 }).l[0].v; }); assert.ok(e.every((x, j) => j === i || (e[i] - x) * sign > (s.goal === 'bad' ? 100 : 0)), `${s.tag}: компьютер ${e}`); }
});

test('шах, мат или пат: в заданиях встречаются разные ответы', () => { const a = steps('chstate').map(s => { const S = C.load(s.b); return K.isMate(S) ? 'мат' : K.isStale(S) ? 'пат' : C.check(S) ? 'шах' : 'игра'; }); assert.equal(new Set(a).size, 3, a.join()); });

test('окончания: таблицы верны, цель достижима против лучшей защиты с запасом ходов', () => {
  let max = [0, 0]; for (const [k, v] of [[0, 4], [1, 5]]) { const T = K.table(v); for (let i = 0; i < 64 ** 3; i++) max[k] = Math.max(max[k], T.w(i >> 12, i >> 6 & 63, i & 63)); } assert.deepEqual(max, [16, 10], 'мат ладьёй — не больше 16 ходов, ферзём — 10');
  const rest = f => K.rest(C.load(f)); assert.ok(rest('4k3/8/4K3/4P3/8/8/8/8 w - - 0 1')); assert.equal(rest('k7/8/K7/P7/8/8/8/8 w - - 0 1'), 0); assert.equal(rest('8/8/4k3/8/4K3/4P3/8/8 w - - 0 1'), 0); assert.ok(rest('8/8/4k3/8/4K3/4P3/8/8 b - - 0 1'));
  let s0 = 7; const rnd = n => (s0 = s0 * 16807 % 2147483647) % n; for (let t = 0, k = 0; k < 150 && t < 5e3; t++) { const S = C.load('8/8/8/8/8/8/8/K6k w - - 0 1'), q = [rnd(64), rnd(64), rnd(64)]; if (new Set(q).size < 3) continue; const g = Array(64).fill(''); g[q[0]] = 'K'; g[q[1]] = rnd(2) ? 'Q' : 'R'; g[q[2]] = 'k'; const f = [7, 6, 5, 4, 3, 2, 1, 0].map(y => g.slice(y * 8, y * 8 + 8).map(x => x || '1').join('')).join('/') + ' w - - 0 1', P = C.load(f); if (!P) continue; k++; const d = K.rest(P); for (const n of [1, 2]) assert.equal(K.mates(P, n), d > 0 && d <= n, f); }
  for (const s of steps('chend')) {
    const S = C.load(s.b), hold = s.goal === 'hold', d = K.rest(S); assert.ok(hold ? !d : d > 1 && d < s.max, `${s.tag}: ${d}`); let e = '', n = 0;
    while (!e && n < s.max) { const m = K.endOk(S, s.goal)[0]; assert.ok(m, s.tag); C.make(S, m); n++; e = K.endOver(S, s.goal, m); if (e) break; const r = K.endReply(S, s.goal); assert.ok(C.moves(S).includes(r), s.tag); C.make(S, r); e = K.endOver(S, s.goal, r); } assert.equal(hold ? e || 'win' : e, 'win', s.tag); if (!hold) assert.equal(n, d, s.tag + ': по таблице');
  }
  const S = C.load(steps('chend').find(s => s.goal === 'hold').b), seen = new Set(); (function all(d) { const k = C.save(S).split(' ').slice(0, 2).join(); if (d > 12 || seen.has(k)) return; seen.add(k); const l = K.endOk(S, 'hold'); assert.ok(l.length, k); for (const m of l) { C.make(S, m); if (!K.endOver(S, 'hold', m)) for (const r of C.moves(S)) { C.make(S, r); const e = K.endOver(S, 'hold', r); assert.notEqual(e, 'lose'); if (!e) all(d + 1); C.undo(S); } C.undo(S); } })(0);
});
