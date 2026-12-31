// Шахматы: уроки, задачи и дебюты — каждый ход законен, каждое решение верно. Полная проверка задач движком: node tests/chess-gen.mjs check
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { wrong, theme } from './chess-gen.mjs';
const require = createRequire(import.meta.url), C = require('../apps/chess/js/rules.js').makeChess(), E = require('../apps/chess/js/engine.js').makeEngine(C);
const { LESSONS } = require('../apps/chess/js/lessons.js'), { PUZZLES } = require('../apps/chess/js/puzzles.js'), { OPENINGS, readOpenings } = require('../apps/chess/js/openings.js');
const FIELDS = { say: ['key', 'arr'], show: ['line'], move: ['ok', 'yes', 'no', 'miss', 'hint', 'reply', 'rule'], line: ['line', 'yes', 'miss', 'hint', 'alt', 'rule'], pick: ['ok', 'yes', 'miss', 'hint'], go: ['stars', 'piece', 'yes', 'hint'] };
const steps = LESSONS.flatMap(s => s.list.flatMap(l => l.steps.map((q, i) => ({ q, at: `${l.id}, шаг ${i + 1}` })))), cell = (s, at) => assert.ok(C.sq(s) >= 0, `${at}: клетка ${s}`);
/** Оценка хода для того, кто ходит. */
const value = (S, m) => { C.make(S, m); const k = C.over(S), v = k ? k === 'mate' ? E.MATE : 0 : -E.look({ fen: C.save(S) }, { d: 7, ms: 250 }).l[0].v; C.undo(S); return v; };

test('уроки: шесть разделов, около сорока уроков, тексты короткие, поля известные', () => {
  assert.equal(LESSONS.length, 6); const ids = LESSONS.flatMap(s => [s.id, ...s.list.map(l => s.id + '/' + l.id)]), all = LESSONS.flatMap(s => s.list); assert.equal(new Set(ids).size, ids.length); assert.equal(new Set(all.map(l => l.id)).size, all.length); assert.ok(all.length >= 40, `уроков ${all.length}`);
  for (const s of LESSONS) { assert.ok(s.name && s.sub && s.piece > 0 && s.piece < 7); for (const l of s.list) { assert.ok(l.name.length <= 34, l.name); assert.ok(l.steps.length > 3 && l.steps.length < 8, l.id); assert.ok(l.steps.some(q => q.t !== 'say' && q.t !== 'show'), `${l.id}: нет заданий`); } }
  for (const { q, at } of steps) {
    assert.ok(FIELDS[q.t], at); for (const f in q) assert.ok(['t', 'h', 'p', 'fen', 'key', 'arr', ...FIELDS[q.t]].includes(f), `${at}: поле ${f}`); assert.ok(q.h && q.h.length <= 40, `${at}: заголовок`); assert.ok(q.p && q.p.length <= 220, `${at}: текст ${q.p.length}`);
    for (const x of [q.yes, q.miss, q.hint, ...Object.values(q.no || {})]) assert.ok(x === undefined || x.length > 3 && x.length <= 160, `${at}: ${x}`); if (q.t !== 'say' && q.t !== 'show') assert.ok(q.yes && q.hint, at);
  }
});
test('уроки: позиции настоящие, клетки и ходы законны', () => {
  for (const { q, at } of steps) {
    const S = C.load(q.fen); assert.ok(S, `${at}: позиция`); for (const k of q.key || []) cell(k, at); for (const [a, b, k] of q.arr || []) { cell(a, at); cell(b, at); assert.ok(['hint', 'good', 'bad'].includes(k), at); }
    if (q.t === 'pick') { q.ok.forEach(k => cell(k, at)); assert.equal(new Set(q.ok).size, q.ok.length); }
    if (q.t === 'move') { assert.ok(q.miss, at); for (const u of [...q.ok, ...Object.keys(q.no || {})]) assert.ok(C.byUci(S, u), `${at}: ${u}`); for (const u of Object.keys(q.no || {})) assert.ok(!q.ok.includes(u), at); if (q.reply) { C.make(S, C.byUci(S, q.ok[0])); assert.ok(C.byUci(S, q.reply), `${at}: ответ`); } }
    if (q.line) { if (q.t === 'line') assert.ok(q.line.length % 2, `${at}: кончается ходом ученика`); q.line.forEach((u, i) => { const m = C.byUci(S, u); assert.ok(m, `${at}: ${u}`); for (const x of q.alt && q.alt[i] || []) assert.ok(C.byUci(S, x), at); C.make(S, m); }); }
    if (/^Мат(?!а)/.test(q.yes || '') && q.t !== 'pick') for (const l of q.t === 'line' ? [q.line] : q.ok.map(u => [u])) { const T = C.load(q.fen); l.forEach(u => C.make(T, C.byUci(T, u))); assert.equal(C.over(T), 'mate', at); }
  }
});
test('уроки: фигура проходит все клетки, не попадая под удар и не давая шах', () => {
  for (const { q, at } of steps.filter(x => x.q.t === 'go')) {
    const S = C.load(q.fen), me = S.s; let i = C.sq(q.piece); assert.equal(Math.sign(S.b[i]), me, at);
    for (const star of q.stars) {
      const goal = C.sq(star), seen = new Map([[i, 0]]), line = [i]; while (line.length && !seen.has(goal)) { const j = line.shift(), v = S.b[i]; S.b[i] = 0; S.b[j] = v; for (const m of C.moves(S)) { const t = C.to(m); if (C.from(m) !== j || seen.has(t)) continue; C.make(S, m); const ok = !C.check(S) && !C.attacked(S, t, S.s); C.undo(S); if (ok) { seen.set(t, seen.get(j) + 1); line.push(t); } } S.b[j] = 0; S.b[i] = v; }
      assert.equal(seen.get(goal), 1, `${at}: до ${star} один ход`); S.b[goal] = S.b[i]; S.b[i] = 0; i = goal;
    }
  }
});
test('уроки: верный ход — действительно лучший, а «плохой» хуже', () => {
  for (const { q, at } of steps) {
    if (q.rule || q.t !== 'move' && q.t !== 'line') continue; const S = C.load(q.fen);
    for (const [i, u] of (q.t === 'move' ? [q.ok[0]] : q.line).entries()) { if (!(i & 1)) { const top = E.look({ fen: C.save(S) }, { d: 8, ms: 400 }).l[0]; for (const x of q.t === 'move' ? q.ok : [u, ...q.alt && q.alt[i] || []]) { const v = value(S, C.byUci(S, x)); assert.ok(v >= top.v - (q.ok && q.ok.length > 4 ? 160 : 70), `${at}: ${x} ${v}, лучше ${C.uci(top.m)} ${top.v}`); if (top.v > E.MATE - 3 && i === 0 && q.t === 'move') assert.equal(v, E.MATE, `${at}: мат в один ход`); } if (q.t === 'move') { const v = value(S, C.byUci(S, q.ok[0])); for (const x in q.no || {}) assert.ok(value(S, C.byUci(S, x)) < v, `${at}: ${x} не хуже`); } } C.make(S, C.byUci(S, u)); }
  }
});
test('уроки: пешечные окончания проверены полным разбором', () => {
  /* Выигрыш в игре «король и пешка против короля»: от превращения назад. */
  const sq = [...Array(120).keys()].filter(i => !(i & 0x88)), won = new Set(), pos = [], key = S => [sq.find(i => S.b[i] === C.P), S.k[0], S.k[1], S.s].join();
  for (const p of sq) { if (p >> 4 < 1 || p >> 4 > 6) continue; for (const w of sq) for (const b of sq) for (const s of [1, -1]) {
    if (w === b || w === p || b === p) continue; const S = { b: new Int8Array(128), s, c: 0, ep: -1, h: 0, n: 1, k: [w, b], z1: 0, z2: 0, u: [] }; S.b[p] = C.P; S.b[w] = C.K; S.b[b] = -C.K; if (C.attacked(S, s > 0 ? b : w, s)) continue; const next = [], k = key(S);
    for (const m of C.moves(S)) { C.make(S, m); if (C.promo(m) === C.Q) { if (!C.moves(S).some(x => C.to(x) === C.to(m)) && (C.any(S) || C.check(S))) won.add(k); } else if (!C.promo(m)) next.push(key(S)); C.undo(S); } pos.push([k, s, next]);
  } }
  for (let more = true; more;) { more = false; for (const [k, s, n] of pos) if (!won.has(k) && (s > 0 ? n.some(x => won.has(x)) : n.length && n.every(x => won.has(x)))) { won.add(k); more = true; } }
  let seen = 0; for (const { q, at } of steps) { if (q.t !== 'move' || q.rule && !at.startsWith('opposition')) continue; const S = C.load(q.fen); if (sq.filter(i => S.b[i]).length !== 3 || !sq.some(i => S.b[i] === C.P) || C.promo(C.byUci(S, q.ok[0]))) continue; seen++; const good = C.moves(S).filter(m => { C.make(S, m); const w = won.has(key(S)); C.undo(S); return w === S.s > 0; }).map(C.uci); assert.ok(q.ok.every(u => good.includes(u)), `${at}: верно ${good}`); if (!q.rule && at.startsWith('opposition')) assert.deepEqual([...good].sort(), [...q.ok].sort(), at); } assert.ok(seen > 3, `позиций ${seen}`);
});
test('задачи: счёт, виды, законность, маты единственные', () => {
  const n = {}; let white = 0; for (const z of PUZZLES) { n[z.k] = (n[z.k] || 0) + 1; const S = C.load(z.fen); assert.ok(S, z.id); if (S.s > 0) white++; assert.match(z.id, new RegExp(`^${z.k}-\\d{3}$`)); assert.ok(z.r >= 500 && z.r <= 1900, z.id); assert.ok(z.th && z.th === theme(z.fen, z.line, z.k), z.id); assert.ok(z.line.length % 2, z.id); for (const u of z.line) { const m = C.byUci(S, u); assert.ok(m, `${z.id}: ${u}`); C.make(S, m); } if (z.k[0] === 'm') { assert.equal(C.over(S), 'mate', z.id); assert.equal(z.line.length, +z.k[1] * 2 - 1); assert.equal(wrong(z), '', z.id); } }
  assert.ok(PUZZLES.length >= 190, `задач ${PUZZLES.length}`); assert.ok(n.m1 >= 45 && n.m2 >= 45 && n.m3 >= 20 && n.win >= 50 && n.save >= 15, JSON.stringify(n)); assert.ok(Math.abs(white / PUZZLES.length - .5) < .06, `за белых ${white}`); assert.equal(new Set(PUZZLES.map(z => z.fen.split(' ')[0])).size, PUZZLES.length); assert.ok(new Set(PUZZLES.map(z => z.th)).size >= 12);
  for (const k in n) { const l = PUZZLES.filter(z => z.k === k).map(z => z.r); assert.deepEqual(l, [...l].sort((a, b) => a - b), k); }
});
test('задачи: выигрыш и спасение — выборочно движком', () => { for (const z of PUZZLES.filter((z, i) => z.k.length > 2 && i % 9 === 0)) { E.wipe(); assert.equal(wrong(z, 10), '', z.id); } });
test('дебюты: десять, ходы законны, подсказки к своим ходам, позиция в конце не хуже', () => {
  readOpenings(C); assert.equal(OPENINGS.length, 10); assert.equal(new Set(OPENINGS.map(o => o.id)).size, 10);
  for (const o of OPENINGS) {
    assert.ok(o.name && o.idea.length <= 260 && o.plan.length === 3 && o.alts.length > 0 && o.alts.length < 4, o.id);
    for (const v of [o.main, ...o.alts]) {
      const S = C.load(), at = `${o.id}, ${v.name || 'главная'}`; if (v === o.main) assert.ok(v.line.length >= 16 && v.line.length <= 24, `${at}: ${v.line.length}`); for (const u of v.line) { const m = C.byUci(S, u); assert.ok(m, `${at}: ${u}`); C.make(S, m); }
      for (const i in v.notes) { assert.ok(+i < v.line.length && (i % 2 === 0) === (o.side > 0), `${at}: подсказка ${i}`); assert.ok(v.notes[i].length <= 160, at); } if (v === o.main) for (let i = o.side > 0 ? 0 : 1; i < v.line.length; i += 2) assert.ok(v.notes[i], `${at}: нет подсказки к ходу ${i}`);
      const e = E.look({ fen: C.save(S) }, { d: 8, ms: 700 }).l[0].v * S.s * o.side; assert.ok(e > -120, `${at}: ${e}`);
    }
  }
});
