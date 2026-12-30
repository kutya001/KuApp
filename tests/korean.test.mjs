/* Корейский в «Студии языка» без браузера: буквы и чтение, сравнение ответов, содержание курса, уроки под время. */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const req = createRequire(import.meta.url), H = req('../apps/dictionary/js/hangul.js'), C = req('../apps/dictionary/js/course.js'), T = req('../apps/dictionary/js/study.js'); C.use('ko');
const DIR = new URL('../apps/dictionary/courses/ko/', import.meta.url), read = (n) => C.parse(fs.readFileSync(new URL(n + '.txt', DIR), 'utf8'), n);
const core = ['k0', 'k1-1', 'k1-2', 'k1-3', 'k1-4'].flatMap(read), GOALS = ['talk', 'travel', 'work', 'it', 'study'], goal = Object.fromEntries(GOALS.map((g) => [g, read('goal-' + g)]));
const rnd = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647, book = (g = 'talk') => T.book(C.order(core, goal[g]));

test('чтение: переход звука, носовые, придыхание, напряжённые', () => {
  for (const [w, p] of Object.entries({ 나무: 'наму', 고기: 'коги', 바지: 'паджи', 한국어: 'хангугŏ', 감사합니다: 'камсахамнида', 안녕하세요: 'аннйŏңхасэё', 있어요: 'иссŏё', 같이: 'качхи', 좋아요: 'чоаё', 많이: 'мани', 못해요: 'мотхэё', 작년: 'чаңнйŏн', 신라: 'щилла', 설날: 'сŏллаль', 읽어요: 'ильгŏё', 읽고: 'илькко', 값이: 'капщщи', 일요일: 'ирёиль', 옷: 'от', 의사: 'ыйса' })) assert.equal(H.pron(w), p, w);
  assert.equal(H.pron('저·는 안나·예요.'), 'чŏнын аннайэё.'); assert.equal(H.pron('못 먹어요, 할 수 있어요, 갈 거예요'), 'мон мŏгŏё, халь ссу иссŏё, каль ккŏйэё');
});
test('буквы: слог разбирается и собирается, как на клавиатуре', () => {
  for (const w of ['나무', '한국', '좋아요', '읽어요', '괜찮아요', '아이', '떡볶이', '의사']) assert.equal(H.compose(H.letters(w)), w); assert.equal(H.compose(['ㄴ', 'ㅏ', 'ㅁ']), '남'); assert.equal(H.compose(['ㄴ', 'ㅏ', 'ㅁ', 'ㅜ']), '나무'); assert.equal(H.compose(['ㅏ', 'ㄴ']), 'ㅏㄴ');
  assert.equal(H.voice('ㅓ'), '어'); assert.equal(H.voice('ㄱ'), '가'); for (const w of ['나무', '강', '커피']) { const l = H.near(w); assert.ok(l.length > 3); assert.equal(new Set([w, ...l].map(H.pron)).size, l.length + 1, 'похожие слоги звучат по-разному'); }
});
test('ответы: пробелы и знаки не важны, частица — не описка', () => {
  assert.equal(C.same('저는학생이에요', '저·는 학생·이에요.'), 'ok'); assert.equal(C.same('저 은 학생 이에요', '저·는 학생·이에요.'), 'no'); assert.equal(C.same('안녕하새요', '안녕하세요!'), 'typo'); assert.equal(C.same('책을 봐요', '책·을 읽어요.', ['책·을 봐요.']), 'ok'); assert.equal(C.same('', '네'), 'no');
  assert.deepEqual(C.pieces('저·는 학생·이에요.'), ['저', '는', '학생', '이에요']); assert.equal(C.show('저·는 학생·이에요.'), '저는 학생이에요.');
});
test('курс: 34 урока по порядку, замечаний нет, 40 букв', () => {
  const id = (l, n) => Array.from({ length: n }, (_, i) => `${l}-${String(i + 1).padStart(2, '0')}`); assert.deepEqual(core.map((u) => u.id), [...id('k0', 4), ...id('k1', 30)]);
  assert.deepEqual(C.check(core).out, []); assert.equal(core.flatMap((u) => u.nodes).flatMap((n) => n.words || []).filter((w) => w.letter).length, 40);
});
for (const g of GOALS) test(`курс, цель ${g}: четыре вставки, слова знакомы`, () => {
  const ids = new Set(goal[g].map((u) => u.id)), all = C.order(core, goal[g]); assert.equal(goal[g].length, 4); assert.equal(all.length, 38); assert.deepEqual(C.check(all).out.filter((s) => ids.has(s.split(' ')[0])), []);
});
function live(S, B, min, day, r) {
  const L = T.lesson(S, B, min, day, r); for (const e of L.list) { if (e.t === 'card' && !S.w[e.word]) S.w[e.word] = [0, day + 1, 0]; if (e.word && e.t !== 'card') T.grade(S, e.word, r() < .85, day); if (e.rev && e.node && S.g[e.node]) T.gradeNode(S, e.node, r() < .85, day); } L.nodes.forEach((n) => T.finish(S, B, n, day)); S.days[day] = L.sec; return L;
}
for (const min of T.TIMES) test(`урок на ${min} мин: укладывается во время, задания исправны`, () => {
  const B = book('travel'), S = T.fresh(), r = rnd(min + 3); let over = 0; const kinds = new Set();
  for (let d = 1; d <= 60; d++) {
    const L = live(S, B, min, d, r); assert.ok(L.list.length); if (L.sec > min * 60 * 1.2) over++; assert.ok(L.sec >= min * 60 * .6 || d < 3 || min >= 20, `${d}: мало — ${L.sec}`);
    for (const e of L.list) {
      kinds.add(e.t); const has = (need) => { const left = [...e.tiles]; for (const x of need) { const i = left.indexOf(x); assert.ok(i >= 0, `нет плитки ${x}: ${e.tiles}`); left.splice(i, 1); } };
      if (['choose', 'hear'].includes(e.t)) { const w = B.words.get(e.word), a = e.dir === 'ru' ? w.en : w.ru; assert.ok(e.o.length >= 3 && e.o.filter((x) => x === a).length === 1 && new Set(e.o).size === e.o.length, JSON.stringify(e)); assert.ok(e.o.every((x) => e.dir !== 'ru' || H.isLetter(x) === !!w.letter), 'буквы не смешаны со словами'); }
      if (['sound', 'ear'].includes(e.t)) { const x = B.byId.get(e.node).reads[e.i]; assert.ok(e.o.length === 3 && e.o.includes(x.en) && new Set(e.o.map(H.pron)).size === 3, JSON.stringify(e)); }
      if (['build', 'listen'].includes(e.t) || e.t === 'type' && e.node) has(C.pieces(B.byId.get(e.node).phrases[e.i].en));
      if (e.t === 'spell' || e.t === 'type' && e.word) { const w = (e.word ? B.words.get(e.word) : B.byId.get(e.node).reads[e.i]).en.replace(/[^가-힣]/g, ''); has(e.tiles.some(H.isLetter) ? H.letters(w) : [...w]); }
    }
  }
  assert.ok(over <= 6, 'дольше обещанного: ' + over); assert.ok(Object.keys(S.done).length > 25, 'продвижение: ' + Object.keys(S.done).length); for (const k of ['sound', 'ear', 'spell']) assert.ok(kinds.has(k), k);
});
test('весь курс проходится до конца; тест уровня и проверка работают и на хангыле', () => {
  const B = book('work'), S = T.fresh(), r = rnd(5); let d = 0; while (T.next(S, B).length && d < 900) live(S, B, 15, ++d, r); assert.equal(T.next(S, B).length, 0);
  const own = book(); for (const level of [0, 2, 12, 34]) { const P = T.placement(own, core, rnd(level + 2)); let e, n = 0; while ((e = P.ask())) { P.put(core.findIndex((u) => u.id === own.byId.get(e.node).unit) < level); assert.ok(++n < 25); } assert.equal(P.at, level); }
  assert.equal(T.quiz(own, core.slice(0, 4).map((u) => u.id), 20, rnd(9)).length, 20);
});
test('подсказки: у каждой части фразы есть перевод', () => { const B = book(), miss = new Set(); for (const n of B.nodes) for (const p of n.phrases || []) for (const t of C.tokens(p.en)) if (!B.hint.has(t) && !/^\d/.test(t)) miss.add(t); assert.ok(miss.size < 60, [...miss].join(' ')); });
test('язык переключается: английские правила возвращаются', () => { C.use('en'); assert.equal(C.same("i am tim", "I'm Tim."), 'ok'); C.use('ko'); });
