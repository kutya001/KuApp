/* Правила редактора дневника (apps/diary/js/edit.js): списки, выделение, таблицы, оглавление. Черта «|» в примерах — курсор, «‹›» — выделение. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('../apps/diary/js/text.js'); await import('../apps/diary/js/edit.js'); await import('../apps/diary/js/md.js'); const D = globalThis.DiaryEdit, T = globalThis.DiaryText;
const read = s => { const a = s.indexOf('‹'); if (a < 0) { const i = s.indexOf('¦'); return [s.replace('¦', ''), i, i]; } return [s.replace(/[‹›]/g, ''), a, s.indexOf('›') - 1]; };
const show = (doc, r) => { if (!r) return null; const t = doc.slice(0, r.from) + r.insert + doc.slice(r.to), a = Math.min(r.a, r.b), b = Math.max(r.a, r.b); assert.ok(a >= 0 && b <= t.length, 'выделение внутри текста'); return a === b ? t.slice(0, a) + '¦' + t.slice(a) : t.slice(0, a) + '‹' + t.slice(a, b) + '›' + t.slice(b); };
const run = (s, f) => { const [d, a, b] = read(s); return show(d, f(d, a, b)); };

test('Enter продолжает список, на пустом пункте заканчивает', () => {
  const E = s => run(s, D.enter);
  assert.equal(E('- раз¦'), '- раз\n- ¦'); assert.equal(E('- ра¦з'), '- ра\n- ¦з'); assert.equal(E('- [x] дело¦'), '- [x] дело\n- [ ] ¦'); assert.equal(E('  - раз¦'), '  - раз\n  - ¦');
  assert.equal(E('- раз\n- ¦'), '- раз\n¦'); assert.equal(E('- раз\n  - ¦'), '- раз\n- ¦'); assert.equal(E('- [ ] ¦\nдальше'), '¦\nдальше');
  assert.equal(E('1. раз¦\n2. два\n3. три\n\n5. другой'), '1. раз\n2. ¦\n3. два\n4. три\n\n5. другой'); assert.equal(E('9. раз¦'), '9. раз\n10. ¦'); assert.equal(E('1. ра¦з\n2. два'), '1. ра\n2. ¦з\n3. два');
  assert.equal(E('> слова¦'), '> слова\n> ¦'); assert.equal(E('> слова\n> ¦'), '> слова\n¦'); assert.equal(E('текст¦'), null); assert.equal(E('¦- раз'), null); assert.equal(E('## Глава¦'), null);
});
test('Backspace после значка убирает его целиком', () => {
  const B = s => run(s, D.back); assert.equal(B('- ¦раз'), '¦раз'); assert.equal(B('- [ ] ¦раз'), '¦раз'); assert.equal(B('## ¦Глава'), '¦Глава'); assert.equal(B('  - ¦раз'), '- ¦раз'); assert.equal(B('> ¦раз'), '¦раз'); assert.equal(B('- р¦аз'), null); assert.equal(B('¦раз'), null);
});
test('жирный, курсив, зачёркнутый: ставятся и снимаются, не задевая друг друга', () => {
  const W = (s, m) => run(s, (d, a, b) => D.wrap(d, a, b, m));
  assert.equal(W('один ‹два› три', '**'), 'один **‹два›** три'); assert.equal(W('один **‹два›** три', '**'), 'один ‹два› три'); assert.equal(W('один ‹**два**› три', '**'), 'один ‹два› три'); assert.equal(W('сло¦во', '**'), '**‹слово›**');
  assert.equal(W('**‹два›**', '*'), '***‹два›***'); assert.equal(W('***‹два›***', '*'), '**‹два›**'); assert.equal(W('***‹два›***', '**'), '*‹два›*'); assert.equal(W('*‹два›*', '**'), '***‹два›***'); assert.equal(W('‹ два ›', '~~'), ' ~~‹два›~~ '); assert.equal(W('а ¦', '**'), 'а **¦**'); assert.equal(W('а **¦**', '**'), 'а ¦');
  assert.equal(W('‹- раз\n\n- [ ] два›', '**'), '- ‹**раз**\n\n- [ ] **два**›'); assert.equal(W('‹- **раз**\n- **два**›', '**'), '- ‹раз\n- два›'); assert.equal(W('‹   ›', '**'), null);
});
test('виды строк: заголовок по кругу, списки, дела, цитата, сдвиг', () => {
  const L = (s, k) => run(s, (d, a, b) => D.lines(d, a, b, k));
  assert.equal(L('Гла¦ва', 'h'), '## Гла¦ва'); assert.equal(L('## Гла¦ва', 'h'), '### Гла¦ва'); assert.equal(L('### Гла¦ва', 'h'), 'Гла¦ва'); assert.equal(L('¦', 'ul'), '- ¦'); assert.equal(L('¦', 'todo'), '- [ ] ¦');
  assert.equal(L('‹раз\n\nдва›', 'ul'), '- ‹раз\n\n- два›'); assert.equal(L('‹- раз\n- два›', 'ul'), '‹раз\nдва›'); assert.equal(L('‹- раз\n- два›', 'ol').replace(/[‹›]/g, ''), '1. раз\n2. два'); assert.equal(L('  - ра¦з', 'todo'), '  - [ ] ра¦з'); assert.equal(L('- [x] ра¦з', 'ul'), '- ра¦з'); assert.equal(L('ра¦з', 'quote'), '> ра¦з'); assert.equal(L('> ра¦з', 'quote'), 'ра¦з');
  assert.equal(L('- ра¦з', 'in'), '  - ра¦з'); assert.equal(L('  - ра¦з', 'out'), '- ра¦з'); assert.equal(L('- ра¦з', 'out'), null); assert.equal(L('ра¦з', 'in'), null); assert.equal(L('          - ра¦з', 'in'), null, 'глубже пяти не сдвигаем');
  assert.equal(D.flip('- [ ] дело'), '- [x] дело'); assert.equal(D.flip('  - [х] дело'), '  - [ ] дело'); assert.equal(D.flip('- пункт'), '- пункт');
});
test('таблица: разбор, ссылка с чертой внутри, вставка и новая строка', () => {
  assert.deepEqual(D.cells('| [[Мама|маме]] | а \\| б | `x|y` |'), ['[[Мама|маме]]', 'а | б', '`x|y`']); const t = D.table(['| А | Б |', '|:-:|--:|', '| 1 |', '| 2 | 3 | 4 |', 'конец'], 0); assert.deepEqual(t.rows, [['А', 'Б'], ['1', ''], ['2', '3']]); assert.equal(t.n, 4); assert.deepEqual(t.align, ['center', 'right']);
  assert.equal(D.table(['а | б', 'в | г'], 0), null); assert.equal(D.table(['| а |', '---'], 0), null); assert.equal(D.table(['|а|б|', '|--|'], 0), null);
  const I = (s, x, sel) => run(s, d => D.block(d, read(s)[1], x, sel)); assert.equal(I('раз¦', D.TABLE, 'Столбец 1'), 'раз\n\n| ‹Столбец 1› | Столбец 2 |\n| --- | --- |\n|  |  |\n\n'); assert.equal(I('раз\n¦\nдва', '---'), 'раз\n\n---\n¦\nдва'); assert.equal(I('¦', '---'), '---\n\n¦');
  assert.equal(run('| А | Б |\n| --- | --- |\n| 1 | 2 |¦', D.enter), '| А | Б |\n| --- | --- |\n| 1 | 2 |\n| ¦ |  |'); assert.equal(run('| А | Б |\n| --- | --- |\n|  |  |¦', D.enter), '| А | Б |\n| --- | --- |\n¦'); assert.equal(run('| просто |¦', D.enter), null);
  assert.equal(T.lead('| А | Б |\n| --- | --- |\n| ~~1~~ | [[Мама|маме]] |'), 'А, Б. 1, маме.', 'в списке страниц нет черт');
});
test('оформление строки, оглавление, счётчик', () => {
  const S = s => D.spans(s).map(x => [x.k, s.slice(x.a, x.b), x.hide.map(([a, b]) => s.slice(a, b)).join('·')]);
  assert.deepEqual(S('**Раз** и *два*, ~~три~~'), [['strong', '**Раз**', '**·**'], ['em', '*два*', '*·*'], ['del', '~~три~~', '~~·~~']]); assert.deepEqual(S('***оба***').map(x => x[0]).sort(), ['em', 'strong']); assert.deepEqual(S('`**код**`'), [['code', '`**код**`', '`·`']]);
  assert.deepEqual(S('к [[Мама|маме]] и [[Азат]]'), [['page', '[[Мама|маме]]', '[[Мама|·]]'], ['page', '[[Азат]]', '[[·]]']]); assert.deepEqual(S('[сайт](https://a.kg/x)'), [['url', '[сайт](https://a.kg/x)', '[·](https://a.kg/x)']]); assert.deepEqual(S('2 * 3 * 4'), []); assert.deepEqual(S('[плохо](javascript:1)'), []);
  assert.deepEqual(D.outline('# А\nтекст\n### [[Мама|О маме]] ##\n#нет'), [{ n: 0, l: 1, t: 'А' }, { n: 2, l: 3, t: 'О маме' }]); assert.deepEqual(D.count('- [ ] Кто-то **сказал** [[Мама|маме]]').words, 3); assert.deepEqual(D.count(''), { words: 0, signs: 0 });
});
