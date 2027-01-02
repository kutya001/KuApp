/* «Школа логики»: каждое задание решается, верный ответ единственный там, где это важно, соперники ходят по правилам и поддаются. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = f => fs.readFileSync(new URL('../apps/' + f, import.meta.url), 'utf8');
/* как на странице: правила соседних приложений подключены скриптами и больше ничего из тех приложений не нужно */
const box = vm.createContext({}), take = (files, names) => vm.runInContext(files.map(src).join('\n;\n') + `\n;({ ${names} })`, box);
const html = src('kidschool/index.html'), files = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1].startsWith('../') ? m[1].replace('../', '') : 'kidschool/' + m[1]).filter(f => /(rules|engine|ai)\.js$|js\/(logic|courses|ages)[\w-]*\.js$/.test(f) && !f.startsWith('../'));      // порядок — как на странице
const { makeChess, makeCheckers, makeKid, makeEngine, makeCheckersAI, COURSES, SETS, GAMES, LEVELS, STAGES, KINDS } = take(files, 'makeChess, makeCheckers, makeKid, makeEngine, makeCheckersAI, COURSES, SETS, GAMES, LEVELS, STAGES, KINDS');
const C = makeChess(), D = makeCheckers(), K = makeKid(C, D), steps = t => COURSES.flatMap(c => c.steps.filter(s => s.t === t).map(s => ({ ...s, tag: c.id + '/' + s.id })));
const arr = a => JSON.parse(JSON.stringify(a)), random = n => () => (n = n * 16807 % 2147483647) / 2147483647;

test('курсы: не меньше шести, в каждом от восьми шагов, номера не повторяются, тексты короткие', () => {
  assert.ok(COURSES.length >= 6); assert.equal(new Set(COURSES.map(c => c.id)).size, COURSES.length);
  for (const c of COURSES) {
    assert.ok(c.steps.length >= 8, c.id); assert.equal(new Set(c.steps.map(s => s.id)).size, c.steps.length, c.id); assert.equal(c.gift.length, 3); assert.ok(c.steps.filter(s => !s.more).length >= 8, c.id);
    for (const s of c.steps) { assert.ok(s.p && s.p.length <= 125, `${c.id}/${s.id}: ${s.p.length}`); assert.ok(['say', 'play'].includes(s.t) || s.h && s.h.length <= 90, `${c.id}/${s.id}: подсказка`); }
  }
  const gifts = [...COURSES.flatMap(c => c.gift), ...GAMES.map(g => g.gift)]; assert.equal(new Set(gifts).size, gifts.length, 'наклейки разные');
});

test('возраст: у каждой ступени своя дорожка, в каждом её курсе от шести шагов', () => {
  assert.equal(STAGES.length, 4); const sets = STAGES.map((_, a) => COURSES.filter(c => c.ages.includes(a)).map(c => c.id).join()); assert.equal(new Set(sets).size, 4, 'дорожки разные');
  for (const c of COURSES) { assert.ok(KINDS[c.kind], c.id); assert.match(c.ages, /^[0-3]+$/, c.id); for (const a of c.ages) assert.ok(c.steps.filter(s => !s.more && (!s.a || s.a.includes(a))).length >= 6, `${c.id}, ступень ${a}`); for (const s of c.steps) if (s.a) assert.ok([...s.a].every(x => c.ages.includes(x)), `${c.id}/${s.id}: a вне курса`); }
});

test('крестики-нолики: у задания есть решение, но подходит не любая клетка', () => {
  for (const s of steps('ttt')) { const ok = K.tttOk(s.b, 'X', s.goal), n = c => s.b.split(c).length - 1; assert.ok(ok.length && ok.length < K.free(s.b).length, s.tag); assert.equal(n('X'), n('O'), s.tag + ' — счёт ходов'); assert.equal(K.over3(s.b), '', s.tag); if (s.goal === 'block') assert.equal(ok.length, 1, s.tag + ' — угроза одна'); if (s.goal === 'fork') assert.ok(!K.wins(s.b, 'X').length && !K.wins(s.b, 'O').length, s.tag); }
});

test('крестики-нолики: соперник поддаётся, а на третьем уровне старается', () => {
  const play = (lvl, r) => { let b = '.........', s = 'X'; while (!K.over3(b)) { b = K.put(b, s === 'X' ? (K.wins(b, 'X')[0] ?? K.wins(b, 'O')[0] ?? K.free(b)[Math.floor(r() * K.free(b).length)]) : K.tttMove(b, 'O', lvl, r), s); s = K.other(s); } return K.over3(b); };
  const r = random(5), won = LEVELS.map((_, l) => { let n = 0; for (let i = 0; i < 300; i++) if (play(l, r) === 'X') n++; return n; });
  assert.ok(won[0] > 200 && won[0] > won[1] && won[1] > won[2] && won[2] > 0, String(won)); assert.ok(K.best('.........', 'X') === 0);
});

test('фигура собирает звёздочки: дорога есть и не длиннее восьми ходов', () => {
  for (const s of steps('hunt')) { const H = K.hunt({ ...s, p: s.piece, foes: (s.foes || '').replace(/([a-h]\d)[a-z]/g, '$1') }), way = K.huntPath(H); assert.ok(way && way.length <= 8, s.tag); assert.ok(H.stars.size + H.foes.size >= 2, s.tag); for (const q of [...H.stars, ...H.foes]) assert.ok(!H.walls.has(q) && q !== H.at && way.includes(q), s.tag); }
  const all = (p, q) => arr(K.reach(p, K.cell(q, 8), 8, new Set(), new Set())).map(i => K.name(i, 8)).sort().join(); // сверка с настоящими правилами
  for (const [p, l] of [['N', 'N'], ['B', 'B'], ['R', 'R'], ['Q', 'Q']]) { const S = C.load(`7k/8/8/8/3${l}4/8/8/K7 w - - 0 1`.replace('3B4', '4B3').replace('3Q4', '5Q2')), at = p === 'B' ? 'e4' : p === 'Q' ? 'f4' : 'd4'; const real = C.moves(S).filter(m => C.name(C.from(m)) === at).map(m => C.name(C.to(m))).sort().join(); assert.equal(all(p, at), real, p); }
});

test('шахматы: позиции читаются, верный ход есть, и он не любой', () => {
  for (const s of steps('chess')) { const S = C.load(s.b); assert.ok(S, s.tag); assert.equal(C.over(S), '', s.tag); const ok = K.chessOk(s.b, s.goal); assert.ok(ok.length, s.tag); assert.ok(s.goal === 'save' ? C.check(S) && C.pseudo(S).length > ok.length : ok.length < C.moves(S).length, s.tag); }
  assert.deepEqual(arr(K.chessOk('6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', 'mate').map(C.uci)), ['g5f7']);
});

test('шашки: ходы заданий есть в настоящих правилах', () => {
  for (const s of steps('men')) {
    const b = K.men(s.b), l = D.moves(b, 1); assert.equal(b.filter(v => v).length, s.b.split(/[,;]/).filter(q => /[a-h]\d/.test(q)).length, s.tag + ' — все шашки на тёмных полях');
    if (s.goal.startsWith('far')) { const to = s.goal.slice(4); let q = [b], n = 0; while (n++ < 3 && !q.some(x => x[D.at(8 - +to[1], to.charCodeAt(0) - 97)])) q = q.flatMap(x => D.moves(x, 1).map(m => { const y = Int8Array.from(x); D.make(y, m); return y; })); assert.equal(n, 3, s.tag); continue; }
    const ok = K.menOk(b, s.goal); assert.ok(ok.length && (ok.length <= l.length), s.tag); if (s.goal === 'safe') assert.ok(ok.length < l.length, s.tag);
  }
});

test('судоку: решение одно, и к нему ведут простые шаги', () => {
  assert.equal(SETS.length, 5);
  for (const s of steps('sud')) { const l = K.sudoku(s.b); assert.equal(l.length, 1, s.tag); assert.match(l[0], /^[1-4]{16}$/); let g = s.b, n = 0; while (g.includes('0')) { const i = K.sudokuEasy(g); assert.ok(i >= 0, s.tag); g = K.put(g, i, l[0][i]); n++; } assert.ok(n > 0 && g === l[0]); for (let i = 0; i < 16; i++) assert.equal(K.clash(g, i, +g[i]).length, 0); assert.ok(!s.more || n >= 10, s.tag); }
});

test('что дальше: ответ следует из правила и есть среди вариантов ровно один раз', () => {
  for (const s of steps('next')) { const ok = K.nextOf(s.q, s.rule); assert.equal(s.o.filter(q => q === ok).length, 1, `${s.tag}: ${ok}`); assert.equal(new Set(s.o).size, s.o.length, s.tag); const [k, n] = s.rule.split(':'); if (k === 'cycle') { const full = s.q.map(q => q === '?' ? ok : q); assert.ok(full.length >= 2 * n, s.tag); full.forEach((q, i) => assert.equal(q, full[i % n], s.tag)); } }
});

test('что лишнее: лишняя картинка одна, и другой ответ не подходит ни по одному признаку', () => {
  for (const s of steps('odd')) { const i = K.oddBy(s.q, s.by); assert.ok(i >= 0, s.tag); for (const by of ['kind', 'color', 'size', 'count', 'turn', 'cat']) { const j = K.oddBy(s.q, by); assert.ok(j < 0 || j === i, `${s.tag}: по признаку ${by} лишняя другая`); } }
});

test('память: картинки разные, верный ответ есть среди вариантов', () => {
  for (const s of steps('pairs')) assert.equal(new Set(s.q).size, s.q.length, s.tag);
  for (const s of steps('order')) for (const q of s.q) assert.equal(s.o.filter(x => x === q).length, 1, s.tag);
  for (const s of steps('gone')) { assert.ok(s.q.includes(s.miss) && s.o.includes(s.miss), s.tag); assert.equal(new Set(s.q).size, s.q.length, s.tag); }
});

test('дорожки: карты ровные, программа находится и помещается в карточки', () => {
  for (const s of steps('road')) {
    const rows = s.map.split('/'); assert.equal(new Set(rows.map(r => r.length)).size, 1, s.tag); assert.equal(s.map.split('H').length, 2, s.tag); assert.equal(s.map.split('F').length, 2, s.tag);
    const p = K.solve(s); assert.ok(p && p.length <= s.max, s.tag); const r = K.run(K.road(s.map), p, s.rep || 1); assert.ok(r.ok && r.bump < 0, s.tag); if (s.many || s.rep > 1) assert.ok(!K.solve({ ...s, many: 0, rep: 0 }), s.tag + ' — без чисел и повторов карточек не хватит');
  }
});

test('пешечный бой: партии кончаются, соперник ходит по правилам и слабее на первом уровне', () => {
  const r = random(9), won = [0, 0, 0];
  for (const lvl of [0, 1, 2]) for (let g = 0; g < 24; g++) { let b = K.pawnStart(), s = 1, n = 0, o = null; while (o === null) { const l = K.pawnMoves(b, s), m = s > 0 ? K.pawnMove(b, 1, 1, r) : K.pawnMove(b, -1, lvl, r); assert.ok(l.some(x => x[0] === m[0] && x[1] === m[1])); b = K.pawnGo(b, m); o = K.pawnOver(b, s); if (o === 1 && s > 0) won[lvl]++; s = -s; assert.ok(++n < 200); } }
  assert.ok(won[0] > won[2] && won[0] >= 14, String(won));
});

test('правила и соперники шахмат и шашек работают отдельно от своих приложений', () => {
  const m = makeEngine(C).think({ fen: C.START, old: [], ms: 60 }, 1).m; assert.ok(C.moves(C.load(C.START)).includes(m)); const g = D.game(), t = makeCheckersAI(D).think({ b: Array.from(g.b), s: 1, calm: 0, old: [] }, 'easy', null, 60); assert.ok(g.legal.some(x => D.code(x) === t.c));
});
