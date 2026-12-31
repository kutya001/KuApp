/* «Студия языка» без браузера: содержание курса, сравнение ответов, повторение, подбор урока под время, тест уровня. */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const req = createRequire(import.meta.url), C = req('../apps/dictionary/js/course.js'), T = req('../apps/dictionary/js/study.js');
const DIR = new URL('../apps/dictionary/courses/en/', import.meta.url), read = (n) => C.parse(fs.readFileSync(new URL(n + '.txt', DIR), 'utf8'), n);
const FILES = ['a0', ...['a1', 'a2', 'b1'].flatMap((l) => [1, 2, 3].map((n) => l + '-' + n)), 'b2-1', 'b2-2'], COUNT = { a0: 10, a1: 24, a2: 18, b1: 18, b2: 12 }, core = FILES.flatMap(read), N = core.length, GOALS = ['talk', 'travel', 'work', 'it', 'study'], goal = Object.fromEntries(GOALS.map((g) => [g, read('goal-' + g)]));
const rnd = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const book = (g = 'talk') => T.book(C.order(core, goal[g]));

test('курс: 82 урока от A0 до B2 по порядку, замечаний к содержанию нет', () => {
  assert.deepEqual(core.map((u) => u.id), Object.entries(COUNT).flatMap(([l, n]) => Array.from({ length: n }, (_, i) => l + '-' + String(i + 1).padStart(2, '0'))));
  assert.deepEqual(C.check(core).out, []);
});
for (const g of GOALS) test(`курс, цель ${g}: четыре вставки на своих местах, слова знакомы`, () => {
  const ids = new Set(goal[g].map((u) => u.id)), all = C.order(core, goal[g]); assert.equal(goal[g].length, 4); assert.equal(all.length, N + 4);
  assert.deepEqual(C.check(all).out.filter((s) => ids.has(s.split(' ')[0])), []);
});
test('курс: непонятная строка и строка не на месте — ошибка с номером', () => {
  assert.throws(() => C.parse('# x-1 | Имя | Могу | 👋\n## Тема\n%% что-то', 'f'), /f:3/); assert.throws(() => C.parse('# x-1 | Имя | Могу | 👋\n* a | б', 'f'), /f:2/); assert.throws(() => C.parse('## Тема', 'f'), /f:1/);
});
test('ответы: краткие формы, регистр, знаки и описки', () => {
  assert.equal(C.same("i am tim", "I'm Tim."), 'ok'); assert.equal(C.same("It is not a cat", "It's not a cat."), 'ok'); assert.equal(C.same("isn't it cold?", 'Is not it cold?'), 'ok');
  assert.equal(C.same('I cant swim', "I can't swim."), 'no'); assert.equal(C.same("I can’t swim", "I can't swim."), 'ok'); assert.equal(C.same('I like cofee', 'I like coffee.'), 'typo');
  assert.equal(C.same('He like tea', 'He likes tea.'), 'no'); assert.equal(C.same('She is here', 'He is here.'), 'no'); assert.equal(C.same('', 'Yes'), 'no'); assert.equal(C.same('a small cafe', 'A small café.'), 'ok'); assert.equal(C.same("Tom's car", 'Toms car'), 'no');
  assert.equal(C.same('Hello Tim', 'Hi, Tim!', ['Hello, Tim!']), 'ok');
});
test('повторение: сроки растут, раз в день, ошибка возвращает слово завтра', () => {
  const S = T.fresh(); let d = 100; T.grade(S, 'tea', true, d); assert.deepEqual(S.w.tea, [1, 101, 0]); T.grade(S, 'tea', true, d); assert.deepEqual(S.w.tea, [1, 101, 0]);
  const seen = []; for (let i = 0; i < 7; i++) { d = S.w.tea[1]; T.grade(S, 'tea', true, d); seen.push(S.w.tea[1] - d); } assert.deepEqual(seen, [3, 7, 16, 35, 80, 160, 160]);
  T.grade(S, 'tea', false, d); assert.deepEqual(S.w.tea, [5, d + 1, 1]);
});
test('сохранение: мусор не ломает, старое читается', () => {
  for (const x of [null, '', '{', '[]', '5', '{"w":5,"done":[1],"min":7,"goal":"x","pace":"a","set":null}']) { const s = T.load(x); assert.equal(s.min, 5); assert.equal(s.goal, 'talk'); assert.deepEqual(s.w, {}); assert.equal(s.pace, 1); assert.equal(s.set.sound, true); }
  const s = T.fresh(); s.on = true; s.min = 15; s.goal = 'it'; s.w.tea = [2, 50, 1]; s.done['a0-01.1'] = 9; s.days[9] = 60; assert.deepEqual(T.load(JSON.stringify(s)), s);
});

/** Пройти день: ответить на всё, каждое слово — верно с вероятностью p. */
function live(S, B, min, day, r, p = .85) {
  const L = T.lesson(S, B, min, day, r); for (const e of L.list) { if (e.t === 'card' && !S.w[e.word]) S.w[e.word] = [0, day + 1, 0]; if (e.word && e.t !== 'card') T.grade(S, e.word, r() < p, day); if (e.rev && e.node && S.g[e.node]) T.gradeNode(S, e.node, r() < p, day); } L.nodes.forEach((n) => T.finish(S, B, n, day)); S.days[day] = L.sec; return L;
}
for (const min of T.TIMES) test(`урок на ${min} мин: укладывается во время, задания исправны, новое не душит`, () => {
  const B = book('travel'), S = T.fresh(), r = rnd(min + 3); let over = 0;
  for (let d = 1; d <= 60; d++) {
    const L = live(S, B, min, d, r); assert.ok(L.list.length, 'пустой урок'); if (L.sec > min * 60 * 1.2) over++; assert.ok(L.sec >= min * 60 * .6 || d < 3 || min >= 20, `${d}: мало — ${L.sec}`);
    for (const e of L.list) {
      if (['choose', 'hear'].includes(e.t)) { const w = B.words.get(e.word), a = e.dir === 'ru' ? w.en : w.ru; assert.ok(e.o.length >= 3 && e.o.length <= 4 && e.o.filter((x) => x === a).length === 1 && new Set(e.o).size === e.o.length, JSON.stringify(e)); }
      if (e.t === 'gap') { const g = B.byId.get(e.node).gaps[e.i]; assert.ok(e.o.includes(g.a) && e.o.length > 1); }
      if (['build', 'listen'].includes(e.t)) { const p = B.byId.get(e.node).phrases[e.i], left = e.tiles.map((x) => x.toLowerCase()); for (const w of p.en.split(/\s+/).map((x) => x.replace(/^[^\w'’]+|[^\w'’]+$/g, '').toLowerCase()).filter(Boolean)) { const i = left.indexOf(w); assert.ok(i >= 0, `нет плитки ${w}: ${e.tiles}`); left.splice(i, 1); } }
      if (e.t === 'pairs') assert.ok(e.words.length >= 3 && new Set(e.words.map((k) => B.words.get(k).ru)).size === e.words.length);
    }
    const steps = L.nodes.filter((n) => B.byId.get(n).kind === 'step').length; if (d > 1 && min <= 5) assert.ok(steps <= 1);
  }
  assert.ok(over <= 6, 'дольше обещанного: ' + over); assert.ok(Object.keys(S.done).length > 25, 'продвижение: ' + Object.keys(S.done).length);
});
test('весь курс проходится до конца, прогноз честный, дальше — повторение', () => {
  const B = book('work'), S = T.fresh(), r = rnd(5), a0 = T.forecast(S, B, 'a0', 15); let d = 0, at0 = 0; while (T.next(S, B).length && d < 900) { live(S, B, 15, ++d, r); if (!at0 && !T.next(S, B).some((n) => n.unit.startsWith('a0') || n.unit === 'work-1')) at0 = d; }
  assert.equal(T.next(S, B).length, 0); assert.ok(at0 >= a0 * .5 && at0 <= a0 * 2, `прогноз ${a0}, вышло ${at0}`); assert.equal(T.forecast(S, B, 'a1', 15), 0); const L = T.lesson(S, B, 5, d + 30, r); assert.ok(L.list.length > 5 && !L.nodes.length);
});
test('подсказки: у слов фраз есть перевод', () => {
  const B = book(); let miss = new Set(), all = 0; for (const n of B.nodes) for (const p of n.phrases || []) for (const t of C.tokens(p.en)) { all++; if (!B.hint.has(t) && !/^\d/.test(t)) miss.add(t); } assert.ok(miss.size < 120, [...miss].join(' '));
});
test('входной тест: находит место новичка, знатока и человека посередине', () => {
  const B = book(); for (const level of [0, 5, 17, 34, 60, N]) { const P = T.placement(B, core, rnd(level + 2)); let e, n = 0; while ((e = P.ask())) { P.put(core.findIndex((u) => u.id === B.byId.get(e.node).unit) < level); assert.ok(++n < 25); } assert.equal(P.at, level); }
  const S = T.fresh(); T.skip(S, B, B.units.slice(0, 5).map((u) => u.id), 50); assert.equal(B.unit.get(T.next(S, B)[0].unit).id, 'a0-06'); const due = Object.values(S.w).map((w) => w[1]); assert.ok(Math.min(...due) > 50 && Math.max(...due) <= 72); assert.equal(T.dueWords(S, B, 50).length, 0);
});
test('проверка уровня: 20 разных вопросов по разным урокам', () => { const B = book(), q = T.quiz(B, core.slice(10).map((u) => u.id), 20, rnd(9)); assert.equal(q.length, 20); assert.equal(new Set(q.map((e) => e.t + e.node + e.i)).size, 20); assert.ok(new Set(q.map((e) => B.byId.get(e.node).unit)).size >= 18); });
test('другое слово с тем же переводом засчитывается', () => { const B = book(); assert.equal(T.sameWord(B, 'hello', 'hi'), 'ok'); assert.equal(T.sameWord(B, 'bye', 'hello'), 'no'); });
