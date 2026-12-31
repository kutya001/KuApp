/* «Студия языка» без браузера: наборы (разбор, проверка содержания, задания), сжатая запись, слияние, очки, серия, цели и достижения, перечни файлов. */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
import { readAll, listOf, DIR } from '../scripts/pack-check.mjs'; import { INDEX, list, linked } from '../scripts/course-check.mjs';
const req = createRequire(import.meta.url), js = (n) => req(`../apps/dictionary/js/${n}.js`), C = js('course'), T = js('study'), P = js('packs'), L = js('save'), G = js('game'), FIX = fileURLToPath(new URL('./fixtures/packs/', import.meta.url));
const rnd = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647, pack = (l, n) => { C.use(l); return P.parse(fs.readFileSync(path.join(FIX, l, n + '.txt'), 'utf8'), n); };
const book = (...packs) => { const B = T.book([]); packs.forEach((p) => p.items.forEach((w) => B.extra.set(w.key, w))); return B; };

test('перечни уроков и наборов совпадают с файлами (обновить: course-check --write, pack-check --write)', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync(INDEX, 'utf8')), list()); assert.ok(linked(), 'строки prefetch в index.html'); const now = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8')); for (const l of ['en', 'ko']) assert.deepEqual(now[l], listOf(l, readAll(l).packs), l);
});
test('содержание готовых наборов: замечаний нет', () => { for (const l of ['en', 'ko']) assert.deepEqual(readAll(l).out.slice(0, 20), [], l); });
test('разбор: слова, формы, фразы, грамматика; ошибка — с номером строки', () => {
  const w = pack('en', 'words-1'); assert.equal(w.items.length, 24); assert.equal(w.secs.length, 2); assert.equal(w.items[0].key, 'the'); assert.equal(w.items[2].pos, 'n');
  const v = pack('en', 'irregular'); assert.deepEqual(v.items.find((x) => x.en === 'be').forms, ['was / were', 'been']); assert.equal(v.items[0].key, 'irregular:cut'); assert.ok(pack('en', 'job-it').items.at(-1).long); assert.equal(pack('en', 'grammar').secs[0].gaps.length, 6);
  assert.throws(() => P.parse('* a | б', 'f'), /f:1/); assert.throws(() => P.parse('# words-1 | Имя\n## 1–50\n* only', 'f'), /f:3/); assert.throws(() => P.parse('# grammar | Имя\n## Тема\n_ нет пропуска | a | b', 'f'), /f:3/);
});
test('проверка содержания замечает ошибки', () => {
  C.use('en'); const bad = P.check(P.parse('# job-it | IT | о чём | 💻\n## А\n* bug | ошибка\n* bug | жук\n* баг | ошибка\n* fix | fix', 'job-it'), 'en').join('\n'); for (const re of [/уже есть в строке 3/, /не тот язык: «баг»/, /перевод не по-русски: «fix»/, /слов 4, нужно 80–120/, /рабочих фраз 0/]) assert.match(bad, re);
  const g = P.check(P.parse('# grammar | Г | о | ⏳\n## Т | когда\n_ I ___ | am | am / is | да', 'grammar'), 'en').join('\n'); assert.match(g, /повтор среди ответов/); assert.match(g, /мало пропусков/); assert.match(g, /нет формулы/);
  const one = pack('en', 'words-1'), two = { ...one, id: 'words-2' }; assert.equal(P.clash([one, two]).length, 24);
});
for (const l of ['en', 'ko']) test(`задания наборов исправны: ${l}`, () => {
  for (const name of ['words-1', 'job-it', 'irregular']) for (let seed = 1; seed < 9; seed++) {
    const p = pack(l, name), B = book(p), S = T.fresh(), r = rnd(seed); let day = 100;
    const ok = (list) => { assert.ok(list.length); for (const e of list) { const w = e.word && T.wordOf(B, e.word); if (['choose', 'hear'].includes(e.t)) { const a = e.dir === 'ru' ? w.en : w.ru; assert.ok(e.o.length >= 3 && e.o.filter((x) => x === a).length === 1 && new Set(e.o).size === e.o.length, JSON.stringify(e)); } if (e.t === 'form') assert.ok(e.o.length >= 3 && new Set(e.o).size === e.o.length && e.o.includes(w.forms[e.k]) && !e.o.some((x) => x !== w.forms[e.k] && P.variants(w.forms[e.k]).includes(x)), JSON.stringify(e)); if (e.t === 'build') { const left = [...e.tiles]; for (const x of C.pieces(e.x.en)) { const i = left.indexOf(x); assert.ok(i >= 0); left.splice(i, 1); } } } };
    for (let d = 0; d < 6; d++, day++) { const list = P.learn(B, S, p.items, day, r); if (!list.length) break; ok(list); assert.ok(list.filter((e) => e.t === 'card').length <= P.NEW); for (const e of list) if (e.word) { T.meet(S, B, e.word, day); if (e.t !== 'card') T.grade(S, e.word, r() < .9, day); } }
    assert.ok(P.count(S, p.items).met >= Math.min(10, p.items.length) * .6); for (const m of ['flip', 'choose', 'type', 'hear', ...(p.kind === 'forms' ? ['forms'] : [])]) ok(P.drill(B, S, p.items, m, r));
  }
  const g = pack(l, 'grammar'), ex = P.grammar(g, g.secs[0], rnd(3)); assert.ok(ex.length >= 6 && ex.every((e) => e.topic === P.topicKey(g, g.secs[0]))); C.use('en');
});
test('память общая: слово из набора в уроке сохраняет силу, повторение приходит из обоих мест', () => {
  C.use('en'); const p = pack('en', 'words-1'), unit = C.parse('# a0-01 | Т | Могу | 💧\n## Тема\n= This is water. | Это вода.\n! Правило.\n* water | вода\n> Water. | Вода.', 'a0'), B = T.book(unit), S = T.fresh(); p.items.forEach((w) => B.extra.set(w.key, w));
  S.x.water = [4, 90, 0]; S.x.house = [2, 95, 0]; assert.deepEqual(T.dueWords(S, B, 100), ['house', 'water']); T.meet(S, B, 'water', 100); assert.deepEqual(S.w.water, [4, 90, 0]); assert.equal('water' in S.x, false); T.grade(S, 'house', true, 100); assert.deepEqual(S.x.house, [3, 107, 0]); assert.equal(T.learned(S), 2);
});
test('запись 5000 слов компактна и читается обратно; мусор не ломает', () => {
  const x = {}, r = rnd(5); for (let i = 0; i < 5000; i++) x['word' + i.toString(36)] = [Math.floor(r() * 8), 20800 + Math.floor(r() * 160), r() < .2 ? 2 : 0]; const s = L.pack(x); assert.ok(s.length < 60000, 'знаков: ' + s.length); assert.deepEqual(L.unpack(s), x);
  const S = T.fresh(); S.x = { house: [3, 107, 1] }; S.gm.xp[5] = 9; S.pk['words-1'] = 100; S.tp['grammar:X'] = [80, 5]; assert.deepEqual(T.load(T.dump(S)), S); for (const bad of [5, null, [], 'мусор', '9|a\n|\n3zz', { a: 1 }]) assert.doesNotThrow(() => T.load({ on: true, x: bad, gm: bad, pk: bad, tp: bad }));
  const old = T.load('{"v":1,"on":true,"goal":"talk","min":5,"done":{"a0-01.1":3},"w":{"hello":[2,5,0]},"g":{},"days":{"3":60}}'); assert.deepEqual(old.x, {}); assert.deepEqual(old.w.hello, [2, 5, 0]);
});
test('слияние двух устройств: ничего не теряется, порядок не важен, повтор ничего не меняет', () => {
  const mk = (f) => { const S = T.fresh(); S.on = true; f(S); return S; }, a = mk((S) => { S.done['a0-01.1'] = 5; S.w.tea = [3, 107, 1]; S.x.house = [1, 101, 0]; S.days[100] = 60; S.gm.xp[100] = 30; S.gm.best['speed:x'] = [12, 100]; S.gm.best['pairs:x'] = [-20, 100]; S.min = 10; }), b = mk((S) => { S.done['a0-01.2'] = 6; S.w.tea = [1, 110, 0]; S.x.house = [2, 104, 0]; S.x.river = [1, 100, 0]; S.days[100] = 90; S.days[99] = 30; S.gm.xp[100] = 20; S.gm.xp[99] = 5; S.gm.best['speed:x'] = [9, 99]; S.gm.best['pairs:x'] = [-15, 99]; S.gm.ach.start = 99; });
  const m = T.load(L.merge(T.dump(a), T.dump(b))), n = T.load(L.merge(T.dump(b), T.dump(a))); assert.deepEqual(Object.keys(m.done).sort(), ['a0-01.1', 'a0-01.2']); assert.deepEqual(m.w.tea, [1, 110, 1]); assert.deepEqual(m.x.house, [2, 104, 0]); assert.ok(m.x.river); assert.equal(m.days[100], 90); assert.deepEqual(m.gm.xp, { 99: 5, 100: 30 }); assert.equal(m.gm.best['speed:x'][0], 12); assert.equal(m.gm.best['pairs:x'][0], -15); assert.equal(m.min, 10); assert.equal(m.gm.ach.start, 99);
  for (const k of ['done', 'w', 'x', 'days', 'gm']) assert.deepEqual(m[k], n[k], k); assert.deepEqual(T.load(L.merge(T.dump(m), T.dump(b))).w, m.w); assert.equal(L.merge('мусор', '{}'), null);
});
test('серия: заморозка закрывает пропуск, запас ограничен, долгий перерыв начинает заново', () => {
  const S = (l) => { const s = T.fresh(); l.forEach((d) => { s.days[d] = 60; }); return s; }, q = (l, d) => { const x = G.streak(S(l), d); return [x.n, x.best, x.ice]; };
  assert.deepEqual(q([], 10), [0, 0, 1]); assert.deepEqual(q([8, 9, 10], 10), [3, 3, 1]); assert.deepEqual(q([8, 9], 10), [2, 2, 1]); assert.deepEqual(q([8, 10], 10), [2, 2, 0]); assert.deepEqual(q([7, 10], 10), [1, 1, 0]); assert.deepEqual(q([1, 2, 3, 4, 5, 7, 8], 8), [7, 7, 1]); assert.deepEqual(q(Array.from({ length: 40 }, (_, i) => i), 39), [40, 40, 3]); assert.deepEqual(q([1, 2, 3], 30), [0, 3, 0]); assert.deepEqual(G.streak(S([8, 10]), 10).cold, [9]);
});
test('очки, уровни, цели, испытание, достижения: каждое — один раз', () => {
  const S = T.fresh(), d = 20800; assert.equal(G.level(0).n, 1); assert.equal(G.level(60).n, 2); assert.equal(G.level(1e6).to, null); assert.ok(G.ACH.length >= 36); assert.equal(new Set(G.ACH.map((a) => a[0])).size, G.ACH.length);
  S.days[d] = 400; S.done['a0-01.1'] = d; G.hit(S, d, { right: 220, hear: 60, typed: 60, rep: 90, fresh: 60, topic: 8, game: 8, clean: 1 }); const one = G.settle(S, d, 5, {}), xp = G.total(S); assert.equal(one.goals.length, 3); assert.ok(one.all && one.ach.length > 3); assert.deepEqual(G.settle(S, d, 5, {}).ach, []); assert.equal(G.total(S), xp, 'второй раз не платим');
  assert.equal(G.goals(S, d + 1, 5).filter((g) => g.done).length, 0); assert.equal(G.weekOf(20800 + 7) - G.weekOf(20800), 1); const ids = new Set(); for (let i = 0; i < 60; i++) { const g = G.goals(S, d + i, 5); assert.equal(g.length, 3); assert.notEqual(g[1].text, g[2].text); ids.add(g[1].text); } assert.equal(ids.size, 8);
  assert.deepEqual(G.record(S, d, 'speed:x', 5), { was: undefined }); assert.equal(G.record(S, d, 'speed:x', 5), null); assert.deepEqual(G.record(S, d, 'speed:x', 8), { was: 5 });
});
test('ответ: «;» и «,» делят значения, скобки не обязательны; ненадёжное чтение не показываем', () => {
  assert.deepEqual(T.senses('кухня (в ресторане); плита, печь'), ['кухня', 'плита', 'печь']); C.use('ko'); assert.equal(P.pron({ pack: 'words-4', en: '국경' }), ''); assert.equal(P.pron({ pack: 'words-4', en: '국경', pron: 'куккён' }), 'куккён'); assert.ok(P.pron({ pack: 'words-1', en: '물' })); C.use('en');
});
for (const l of ['en', 'ko']) test(`наборы вместе с курсом: верный ответ всегда среди вариантов: ${l}`, () => {
  C.use(l); const { packs } = readAll(l), units = list()[l].filter((n) => !n.startsWith('goal')).flatMap((n) => C.parse(fs.readFileSync(new URL(`../apps/dictionary/courses/${l}/${n}.txt`, import.meta.url), 'utf8'), n)); C.use(l); const B = T.book(units), r = rnd(4); packs.forEach((p) => p.items.forEach((w) => B.extra.set(w.key, w)));
  for (const p of packs.filter((x) => x.kind !== 'grammar')) for (const s of p.secs) { const S = T.fresh(); for (const e of [...P.learn(B, S, s.items, 1, r), ...P.drill(B, S, s.items, 'choose', r, 60), ...P.drill(B, S, s.items, 'hear', r, 60)]) if (['choose', 'hear'].includes(e.t)) { const w = T.wordOf(B, e.word), a = e.dir === 'ru' ? w.en : w.ru; assert.equal(e.o.filter((x) => x === a).length, 1, `${p.id} ${e.word}: ${a} / ${e.o}`); assert.ok(e.o.length >= 3); } } C.use('en');
});
