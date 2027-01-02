/* «Школа логики»: счёт, весы, фигуры, отличия, загадки. Каждое задание решается, ответ единственный, у каждой ступени своя дорожка. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = f => fs.readFileSync(new URL('../apps/kidschool/js/' + f, import.meta.url), 'utf8'), box = vm.createContext({});
const { Think: K, COURSES, TH_SCENES, TH_SPRITES } = vm.runInContext('const COURSES = [];\n' + src('logic-think.js') + '\n;' + src('courses-think.js') + '\n;({ Think, COURSES, TH_SCENES, TH_SPRITES })', box);
const all = COURSES.flatMap(c => c.steps.map(s => ({ ...s, tag: c.id + '/' + s.id }))), of = (...t) => all.filter(s => t.includes(s.t)), arr = a => JSON.parse(JSON.stringify(a)), one = (l, tag) => assert.equal(l.length, 1, `${tag}: решений ${l.length}`);

test('курсы: пять, по 16–26 шагов, у каждой ступени не меньше шести обязательных', () => {
  assert.deepEqual(arr(COURSES.map(c => c.id)), ['count', 'scale', 'shape', 'diff', 'house']);
  for (const c of COURSES) { assert.ok(c.steps.length >= 16 && c.steps.length <= 26, c.id + ' ' + c.steps.length); assert.equal(new Set(c.steps.map(s => s.id)).size, c.steps.length); for (const a of c.ages) assert.ok(c.steps.filter(s => !s.more && s.a.includes(a)).length >= 6, `${c.id}, ступень ${a}`); }
  for (const s of all) { assert.ok(s.p.length <= 125 && s.h.length <= 90, `${s.tag}: ${s.p.length}, ${s.h.length}`); assert.doesNotMatch(s.p + s.h, /[()/*]/, s.tag); if (s.a === '3') assert.doesNotMatch(s.p, /!|ой,/i, s.tag); }
});

test('счёт: ответы считаются и единственные', () => {
  assert.equal(K.val('2*(3+4)-10/5'), 12); assert.deepEqual(arr(K.fill({ k: 'pyr', b: '?/7 ?/3 ? 5' })), [[16, 7, 9, 3, 4, 5]]);
  for (const s of of('numTally')) assert.ok(K.tally(s) > 0 && K.near(K.tally(s)).includes(K.tally(s)), s.tag);
  for (const s of of('numMore')) assert.ok(K.more(s) >= 0, s.tag); for (const s of of('numEven')) assert.ok((s.l[0] + s.l[1]) % 2 === 0 && s.l[0] !== s.l[1], s.tag);
  for (const s of of('numCalc')) assert.ok(K.val(s.e) >= 0 && Number.isInteger(K.val(s.e)), s.tag); for (const s of of('numPick')) one(K.pick(s), s.tag);
  for (const s of of('numFill')) { const l = K.fill(s); one(l, s.tag); const f = K.cellsOf(s).flat(); assert.equal(l[0].length, f.length); assert.ok(f.filter(x => x === null).length >= 2, s.tag); f.forEach((x, i) => assert.ok(x === null || x === l[0][i], s.tag)); }
});

test('весы: ответ следует из того, что нарисовано', () => {
  for (const s of of('scHeavy')) assert.ok(K.heavy(s), s.tag); for (const s of of('scRank')) { const r = K.rank(s); assert.ok(r, s.tag); assert.deepEqual(arr(r), arr(Object.keys(s.w)).sort((a, b) => s.w[a] - s.w[b]), s.tag); }
  for (const s of of('scBal')) { const l = K.balance(s); assert.ok(l.length, s.tag); if (!s.u) one(l, s.tag); } for (const s of of('scSwap')) { const l = K.swap(s); one(l, s.tag); assert.ok(Number.isInteger(l[0]) && l[0] > 0, s.tag); }
  assert.ok(K.balance({ q: '', to: 0, g: [1] }).length); for (let n = 1; n <= 40; n++) assert.equal(K.balance({ to: n, g: [1, 3, 9, 27], both: 1 }).length, 1);
});

test('фальшивая монета: хватает ровно стольких взвешиваний, план находит её против самых трудных ответов', () => {
  const plan = (n, sign, w) => K.plan(...K.count(K.coins({ n, sign })), w);
  assert.ok(plan(9, 'light', 2) && !plan(10, 'light', 2) && plan(27, 'light', 3) && plan(12, '', 3) && !plan(14, '', 3));
  for (const s of of('scCoin')) { assert.ok(!plan(s.n, s.sign, s.w - 1), s.tag + ': можно быстрее'); let st = K.coins(s); for (let w = s.w; w && K.left(st) > 1; w--) { const p = K.place(st, w); assert.equal(p.L.length, p.R.length); st = K.answer(st, p.L, p.R, w - 1).s; } assert.equal(K.left(st), 1, s.tag); }
  /* каждое взвешивание честное: пусть фальшивая k и знак z, ответ весов их не исключает, если совпал с настоящим */
  for (let k = 0; k < 12; k++) for (const z of ['h', 'l']) { let st = K.coins({ n: 12 }); for (let w = 3; w && K.left(st) > 1; w--) { const p = K.place(st, w), d = z === 'h' ? 1 : -1, r = p.L.includes(k) ? d : p.R.includes(k) ? -d : 0; st = K.after(st, p.L, p.R, r); } assert.equal(K.left(st), 1); assert.notEqual(st[k], 'g'); }
});

test('танграм: силуэт складывается, площадь совпадает, все части нужны', () => {
  const area = k => K.quarts(K.turned(k)).length; assert.equal([...'AABCCSP'].reduce((n, k) => n + area(k), 0), 64);
  for (const s of of('shTan')) { const way = K.tangram(s), full = K.region(s); assert.ok(way, s.tag); assert.equal(way.length, s.set.length, s.tag); assert.equal([...s.set].reduce((n, k) => n + area(k), 0), full.size, s.tag); const c = way.flatMap(p => [...p.c]); assert.equal(new Set(c).size, full.size, s.tag); if (s.turn) assert.equal(s.turn.length, s.set.length); assert.ok([...s.set].every(k => K.PIECES[k])); }
});

test('фигуры: верный вариант один и не повторяется', () => {
  assert.equal(K.spin('ab/cd', 'r90'), 'ca/db'); assert.equal(K.spin('ab/cd', 'r90,r270'), 'ab/cd'); assert.equal(K.spin('ab/cd', 'mx'), 'ba/dc');
  for (const s of of('shShade', 'shLack', 'shTurn', 'shCubes')) { if (s.t === 'shCubes' && !s.o) continue; const r = K.shape(s); assert.ok(r.ok >= 0, s.tag); assert.ok(r.o.length >= 3, s.tag); assert.equal(new Set(r.o).size, r.o.length, s.tag); }
  /* кубик сложен из 11 разных развёрток; полоса 2×3 не складывается */
  assert.ok(K.fold('.x../xxxx/.x..').cube && !K.fold('xxx/xxx').cube && K.fold('xxx../..xxx').cube); assert.equal(K.against('.A../BCDE/.F..', 'A'), 'F'); assert.equal(K.against('.A../BCDE/.F..', 'B'), 'D');
  for (const s of of('shNet')) { if (s.ask === 'against') { assert.ok(K.fold(s.net).cube); assert.notEqual(K.against(s.net, s.q), s.q); } else { const r = K.shape(s); assert.ok(r.ok >= 0, s.tag + ' ' + r.ok); if (s.net) assert.ok(K.fold(s.net).cube, s.tag); } }
  for (const s of of('shCubes')) if (s.m) assert.ok(!K.hidden(s.m), s.tag + ': столбик не видно'); else assert.ok(K.cubes({ ...s, ask: 'min' }) < K.cubes({ ...s, ask: 'max' }) && Math.max(...s.f) === Math.max(...s.s), s.tag);
  assert.equal(K.cubes({ f: '11', s: '11', ask: 'min' }), 2); assert.equal(K.cubes({ f: '21', s: '12', ask: 'max' }), 5);
});

test('отличия: детали есть, меняются по-настоящему и не сливаются', () => {
  const at = (s, d) => TH_SCENES[s].p[d.id].split(' ');
  for (const [k, s] of Object.entries(TH_SCENES)) for (const [id, v] of Object.entries(s.p)) { const p = v.split(' '); assert.equal(p.length, 6, k + '/' + id); assert.ok(TH_SPRITES[p[0]], k + '/' + id); assert.ok(+p[1] > 5 && +p[1] < 235 && +p[2] > 5 && +p[2] < 165, k + '/' + id); }
  for (const s of of('dfScene')) { const D = K.diffs(s); assert.equal(new Set(D.map(d => d.id)).size, D.length, s.tag); for (const d of D) { assert.ok(TH_SCENES[s.s].p[d.id], `${s.tag}: ${d.id}`); assert.match(d.op, /^[-cfsbmvr]$/, s.tag); if (d.op === 'c') assert.notEqual(at(s.s, d)[4], at(s.s, d)[5], `${s.tag}: ${d.id}`); } D.forEach((a, i) => D.slice(i + 1).forEach(b => { const p = at(s.s, a), q = at(s.s, b); assert.ok(Math.hypot(p[1] - q[1], p[2] - q[2]) > 15, `${s.tag}: ${a.id} и ${b.id} рядом`); })); }
  for (const s of of('dfSpot')) { assert.equal(K.lone(K.spot(s)), s.at, s.tag); assert.notEqual(s.cell, s.alt); } for (const s of of('dfTwin')) assert.ok(K.twins(s.l), s.tag);
  for (const s of of('dfLaw')) { const r = K.law(s); assert.ok(r, s.tag); assert.equal(s.b.split(' ').length, 8); assert.ok(!s.o.includes(r), s.tag); assert.equal(new Set(s.o).size, s.o.length); }
});

test('кто где живёт: расстановка одна, каждая подсказка нужна, подсказки шага выводятся', () => {
  for (const s of of('hmHome')) {
    const l = K.homes(s); one(l, s.tag); assert.ok(l[0].flat().every(Boolean), s.tag); assert.deepEqual(arr(K.broken(s, l[0])), [], s.tag); s.c.forEach((c, i) => { assert.ok(s.say || c[1], s.tag); const q = { ...s, c: s.c.filter((_, k) => k !== i) }; assert.ok(K.homes(q).length === 2 || s.c.length === 1, `${s.tag}: подсказка ${c[0]} лишняя`); });
    const g = K.empty(s); let n = 0; for (let d; (d = K.deduce(s, g));) { assert.equal(d.v, l[0][d.r][d.c], s.tag); g[d.r][d.c] = d.v; assert.ok(++n < 20); } assert.ok(n >= 2, s.tag);
  }
});

test('рыцари, лжецы и сундуки: расклад единственный', () => {
  for (const s of of('hmLiar')) { const l = K.liars(s); one(l, s.tag); const v = Object.values(l[0]); assert.ok(v.includes(true) && v.includes(false), s.tag); } for (const s of of('hmChest')) one(K.chest(s), s.tag);
});
