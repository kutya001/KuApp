/* Markdown дневника (apps/diary/js/md.js) и теги (tags.js): виды кусков, вредные строки, скорость на длинном тексте. Имена и тексты выдуманы. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const PAGES = [{ id: 7, title: 'Мама' }, { id: 9, title: 'Тимур' }]; let DB = [];
globalThis.esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`); globalThis.ic = n => `<svg data-i="${n}"></svg>`; globalThis.plural = (n, a) => a;
globalThis.Store = { ver: 1, named: t => PAGES.find(p => p.title.toLowerCase() === t.toLowerCase()) || null, all: () => DB };
for (const f of ['text', 'edit', 'md', 'tags', 'plans']) await import(`../apps/diary/js/${f}.js`);
const M = globalThis.DiaryMd, E = globalThis.DiaryEdit, T = globalThis.Tags, H = (s, ...a) => M.html(s, ...a), L = (...l) => l.join('\n'), has = (s, ...x) => { const h = H(s); for (const y of x) assert.ok(h.includes(y), `нет «${y}» в:\n${h}`); return h; }, not = (s, ...x) => { const h = H(s); for (const y of x) assert.ok(!h.includes(y), `лишнее «${y}» в:\n${h}`); return h; };

test('внутри строки: жирный, курсив, выделение, зачёркнутый', () => {
  const I = { 'а **б** в': 'а <strong>б</strong> в', '*а* и _б_': '<em>а</em> и <em>б</em>', '__а__ ==б== ~~в~~': '<strong>а</strong> <mark>б</mark> <del>в</del>', '***а***': '<em><strong>а</strong></em>', '**а *б* в**': '<strong>а <em>б</em> в</strong>', '_а **б** в_': '<em>а <strong>б</strong> в</em>',
    'слова_с_подчёркиванием и snake_case_name': 'слова_с_подчёркиванием и snake_case_name', '__init__.py и a__b__c': '<strong>init</strong>.py и a__b__c', '2 * 3 * 4': '2 * 3 * 4', 'a == b и c == d': 'a == b и c == d', '**не закрыт': '**не закрыт', '* один*': null, '\\*не курсив\\*': '*не курсив*', '\\# и \\[ \\\\': '# и [ \\', 'C:\\Папка': 'C:\\Папка',
    '**а _б** в_': '<strong>а _б</strong> в_', '~одна~ тильда': '~одна~ тильда', 'видно %%скрыто%% видно': 'видно  видно', 'один<br>два<BR/>три': 'один<br>два<br>три' };
  for (const [s, h] of Object.entries(I)) if (h !== null) assert.equal(M.inline(s), h, s);
});
test('код внутри строки: ничего не оформляется, двойные апострофы', () => {
  assert.equal(M.inline('`**а** [[Мама]] #т <b>`'), '<code>**а** [[Мама]] #т &#60;b&#62;</code>'); assert.equal(M.inline('`` a `b` c ``'), '<code>a `b` c</code>'); assert.equal(M.inline('`не закрыт **а**'), '`не закрыт <strong>а</strong>'); assert.equal(M.inline('``а` б'), '``а` б'); assert.equal(M.inline('**жирный `код*` ещё**'), '<strong>жирный <code>код*</code> ещё</strong>'); assert.equal(M.inline('\\`а`'), '`а`');
});
test('ссылки: только http(s), страницы, картинки, голые адреса', () => {
  const A = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
  assert.equal(M.inline('[сайт](https://a.kg/x?a=1&b=2)'), A('https://a.kg/x?a=1&#38;b=2', 'сайт')); assert.equal(M.inline('[с **ж**](https://a.kg "Подсказка")'), A('https://a.kg', 'с <strong>ж</strong>')); assert.equal(M.inline('[в](https://ru.wikipedia.org/wiki/А_(б))'), A('https://ru.wikipedia.org/wiki/А_(б)', 'в'));
  assert.equal(M.inline('Смотри https://a.kg/b_c_d, и (https://b.kg/x).'), `Смотри ${A('https://a.kg/b_c_d', 'https://a.kg/b_c_d')}, и (${A('https://b.kg/x', 'https://b.kg/x')}).`); assert.equal(M.inline('**https://a.kg**'), `<strong>${A('https://a.kg', 'https://a.kg')}</strong>`); assert.equal(M.inline('<https://a.kg>'), A('https://a.kg', 'https://a.kg'));
  assert.equal(M.inline('[[Мама|маме]] и [[Тимур]], [[Никто|никому]]'), '<a role="link" tabindex="0" data-go="7">маме</a> и <a role="link" tabindex="0" data-go="9">Тимур</a>, никому'); assert.equal(M.inline('[[Мама#Детство]]'), '<a role="link" tabindex="0" data-go="7">Мама#Детство</a>');
  const pic = M.inline('![Закат](https://a.kg/1.jpg)'); assert.ok(!pic.includes('<img') && pic.includes('Закат') && pic.includes('class="pic"'), pic); assert.ok(M.inline('[![знак](https://a.kg/b.svg)](https://a.kg)').startsWith('<a href="https://a.kg"')); assert.equal(M.inline('[глава](#глава) и [файл](docs/a.md)'), 'глава и файл');
  for (const s of ['[плохо](javascript:alert(1))', '[плохо](data:text/html,x)', '[плохо](vbscript:x)', '![x](file:///etc/passwd)', '[плохо](JaVaScRiPt:alert(1))']) assert.ok(!M.inline(s).includes('<a'), s);
});
test('заголовки: решётками и подчёркиванием, черта, абзацы', () => {
  assert.equal(H('# Раз ##\n## Два\n###### Шесть'), '<h1>Раз</h1><h2>Два</h2><h4>Шесть</h4>'); assert.equal(H('Раз\n===\nДва\n---\nтекст'), '<h1>Раз</h1><h2>Два</h2><p>текст</p>'); assert.equal(H('один\nдва\n---'), '<p>один<br>два</p><hr>', 'под несколькими строками — черта'); assert.equal(H('а\n\n---\n***\n* * *'), '<p>а</p><hr><hr><hr>'); assert.equal(H('#нет заголовка').includes('<h'), false);
  assert.equal(H('a\nб\\\nв'), '<p>a<br>б<br>в</p>'); assert.deepEqual(E.outline(L('# А', '```', '# не заголовок', '```', 'Б', '---', '> ## в цитате')), [{ n: 0, l: 1, t: 'А' }, { n: 4, l: 2, t: 'Б' }]);
});
test('блок кода: язык, ничего внутри не оформляется, тильды, незакрытый', () => {
  const h = has(L('```js', 'const a = "<b>"; // [[Мама]] **x** #тег', '', '- [ ] не дело', '```', 'после'), 'class="code"', '<small>js</small>', 'data-act="copyCode"', '<i class="k-k">const</i>', '&#60;b&#62;', '<i class="k-c">// [[Мама]] **x** #тег</i>', '- [ ] не дело', '<p>после</p>'); assert.ok(!/<strong|data-go|data-act="tick"|data-tag/.test(h));
  assert.ok(has(L('~~~', '```', 'а', '~~~'), '```\nа</code>')); assert.ok(has(L('````md', '```', 'б', '```', '````'), '```\nб\n```</code>')); assert.ok(has(L('```', 'без конца', '# и это код'), 'без конца\n# и это код</code>')); assert.equal(H('``` не `код`').includes('<pre'), false);
  const text = h => h.match(/<code>([^]*?)<\/code>/)[1].replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (x, n) => String.fromCharCode(n)), src = ['if (a < 1 && b) { /* раз', '  два */ return `x${1}`; }', '\t# "незакрыта', "it's"]; for (const g of ['js', 'py', 'sql', 'sh', 'неизвестно', '']) for (const mark of [false, true]) assert.equal(text(H(L('```' + g, ...src, '```'), true, null, mark)), L(...src), 'код виден буква в букву: ' + g);
});
test('списки: вложенные, с кодом и абзацами внутри пункта, галочки', () => {
  const h = H(L('- раз', '  продолжение', '', '  ещё абзац', '  ```', '  код', '    глубже', '  ```', '  - внутри', '- [ ] дело', '- [x] сделано', '1) первый', '2) второй'), true);
  assert.ok(h.includes('<li>раз<div class="sub"><p>продолжение</p><p>ещё абзац</p><div class="code">')); assert.ok(h.includes('<code>код\n  глубже</code>')); assert.ok(h.includes('style="--deep:1">внутри</li>')); assert.ok(h.includes('data-line="9"') && h.includes('aria-checked="true"')); assert.ok(h.includes('<ol><li value="1">первый</li><li value="2">второй</li></ol>'));
  assert.equal(H('- а\n- б\n\n- в'), '<ul><li>а</li><li>б</li></ul><ul><li>в</li></ul>'); assert.equal(H('- а\nпосле'), '<ul><li>а</li></ul><p>после</p>', 'строка без отступа — уже не пункт'); assert.equal(H('- раз\n\n  > цитата'), '<ul><li>раз<div class="sub"><blockquote><p>цитата</p></blockquote></div></li></ul>');
  const got = []; H(L('- [ ] план', '- [x] готово', '> - [ ] в цитате', '```', '- [ ] в коде', '```', '+ [ ] плюсом'), true, (l, n) => { got.push([l, n]); return ''; }); assert.deepEqual(got, [['план', 0]], 'срок показываем только у настоящих планов');
});
test('цитаты и выносные блоки', () => {
  assert.equal(H('> раз\n> два\n>\n> > глубже'), '<blockquote><p>раз<br>два</p><blockquote><p>глубже</p></blockquote></blockquote>');
  const h = has(L('> [!warning] Осторожно, **лёд**', '> - [ ] песок', '> ```', '> код', '> ```'), 'class="call c-warn"', '<span>Осторожно, <strong>лёд</strong></span>', '<code>код</code>', 'песок'); assert.ok(!h.includes('blockquote')); assert.ok(H('> [!todo]\n> - [ ] а', true).includes('data-line="1"')); assert.equal(E.flip('> - [ ] а'), '> - [x] а');
  has('> [!tip]-\n> спрятано', '<details class="call c-tip">', '<span>Совет</span>'); has('> [!faq]+ Почему\n> так', '<details class="call c-ask" open>'); has('> [!IMPORTANT]\n> а', 'c-key', 'Важно'); has('> [!рецепт]\n> а', 'c-note', 'Рецепт'); has('> [!note] а\n> > [!danger] б\n> > в', 'c-note', 'c-bad');
  for (const [w, c] of Object.entries({ note: 'note', info: 'info', tip: 'tip', hint: 'tip', warning: 'warn', caution: 'warn', danger: 'bad', error: 'bad', bug: 'bug', quote: 'cite', example: 'case', todo: 'todo', success: 'done', question: 'ask', failure: 'fail', abstract: 'sum', tldr: 'sum' })) has(`> [!${w}] x`, 'c-' + c);
});
test('таблицы, сноски, примечания, свойства', () => {
  has('| А | Б |\n|:-:|--:|\n| `a|b` | [[Мама|маме]] |', 'text-align:center', '<code>a|b</code>', 'data-go="7"'); assert.equal(E.table(['|' + ' '.repeat(9), '| - |'], 0) === undefined, false);
  const h = has(L('Раз[^1] и два[^б], снова[^1], нет[^нет], сразу^[в строке].', '', '[^1]: Первая', '  продолжение', '[^б]: **Вторая**', '[^в]: Лишняя'), 'data-n="1"', 'data-n="2"', 'data-n="3"', '[^нет]', 'data-foot="1"', '<p>Первая<br>продолжение</p>', '<strong>Вторая</strong>', 'Лишняя'); assert.ok(h.indexOf('data-foot') > h.indexOf('нет')); assert.ok(H('[^а]: про [^а]').includes('data-foot="1"'), 'сноска на саму себя не зацикливается');
  assert.equal(H('%%\nскрыто\n# и это\n%%\nвидно'), '<p>видно</p>'); assert.equal(H('%% без конца\nвидно').includes('видно'), true); assert.equal(H('а %%б%%'), '<p>а </p>'); assert.equal(H('%%только это%%'), '');
  const y = has(L('---', 'title: "Поход"', 'tags: [горы, лето/2026]', 'aliases:', '  - Выход', 'site: https://a.kg', '---', '# Текст'), '<dl class="yaml">', 'Поход', 'data-tag="горы"', 'data-tag="лето/2026"', 'Выход', '<h1>Текст</h1>'); assert.ok(!y.includes('title:')); assert.equal(H('---\nпросто текст\n---').includes('yaml'), false); assert.equal(H('---\n\nа\n\n---').includes('yaml'), false); assert.deepEqual(E.count('---\ntitle: А\n---\nдва слова').words, 2);
});
test('номера строк — по исходному тексту', () => {
  const s = L('---', 'a: b', '---', '# Раз', '', 'абзац', 'ещё', '- пункт', '  - [ ] дело', '> цитата', '> > глубже', '```', 'код', '```', '| а | б |', '|---|---|', 'Конец'), h = H(s, true, null, true), n = [...h.matchAll(/data-l="(\d+)"/g)].map(m => +m[1]); assert.deepEqual(n, [0, 3, 5, 7, 8, 9, 9, 10, 10, 11, 12, 14, 16]); assert.ok(h.includes('data-line="8"')); assert.ok(H('а\r\n\r\n- [ ] б\r\n', true).includes('data-line="2"'));
  const Z = M.parse(s).Z; assert.equal(Z[1].k, 'yaml'); assert.equal(Z[12].k, 'code'); assert.deepEqual(Z[12].of, [11, 13]); assert.equal(Z[10].q, 2); assert.equal(Z[10].at, 4);
});

/* ── Вредное ── */
const OKAY = /^<\/?(?:p|br|h[1-4]|hr|ul|ol|li|strong|em|del|mark|code|pre|i|b|a|div|span|sup|section|header|small|button|svg|table|thead|tbody|tr|th|td|blockquote|details|summary|dl|dt|dd)(?: (?:class|style|data-[a-z]+|href|target|rel|role|tabindex|type|value|open|aria-[a-z]+)(?:="[^"<>]*")?)*>$/;
function clean(s) { const h = H(s, true, null, true); for (const t of h.match(/<[^>]*>?/g) || []) assert.match(t, OKAY, `из «${s.slice(0, 80)}» вышло ${t}`); for (const m of h.matchAll(/href="([^"]*)"/g)) assert.match(m[1], /^https?:\/\//i); for (const m of h.matchAll(/style="([^"]*)"/g)) assert.match(m[1], /^(?:--deep:\d|text-align:(?:center|right))$/); return h; }
test('вредные строки остаются текстом', () => {
  const BAD = ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '"><svg onload=alert(1)>', "'onmouseover='alert(1)", '[a](https://x" onclick="alert(1))', '[a](https://x.kg/"onclick="x)', '![a" onerror="x](https://x.kg/1.png)', '[[Мама|<img src=x onerror=1>]]', '[[" onclick="x]]', '```"><script>\nx\n```', '```js\n</code><script>alert(1)</script>\n```', '> [!note" onclick="x] <b>t</b>', '> [!tip] <img src=x onerror=1>', '#тег"onclick="x', '<https://x.kg/"onclick="x>', 'https://x.kg/"onclick="x', '---\n<b>: <script>\ntags: ["><script>alert(1)</script>]\nx: https://a.kg/"><script>\n---', '| <script> | b |\n|---|---|\n| <img src=x> | "x |', '[^"><script>]: x\n\n[^"><script>]', 'a^[<script>x</script>]', '<br onclick=x>', '[x](<javascript:alert(1)>)', '[x](https://a.kg "t" onclick=x)', '<!--><script>x</script>-->', '\u0000<b>\u0001', '&lt;script&gt;', '&#60;script&#62;', '- [x] <script>', '1. <iframe src=x>'];
  for (const s of BAD) for (const w of ['', '> ', '- ', '# ', '**', '| a |\n|---|\n| ', '[^1]: ']) clean(w + s);
  assert.equal(H('&lt;b&gt;'), '<p>&#38;lt;b&#38;gt;</p>');
});
test('случайная смесь знаков: разметка цела, строки на месте', () => {
  const W = ['*', '**', '_', '__', '~~', '==', '`', '``', '```', '~~~', '[', ']', '(', ')', '[[', ']]', '|', '#', '# ', '> ', '- ', '- [ ] ', '1. ', '%%', '^[', '[^1]', '[^1]: ', '---', '===', '\n', '\n\n', '  ', '\t', '\\', '<', '>', '"', 'слово', 'https://a.kg/x', 'Мама', '[!tip]- ', '!', ':', '\r']; let r = 7; const rnd = n => (r = r * 48271 % 2147483647) % n;
  for (let i = 0; i < 6000; i++) { let s = ''; for (let k = rnd(28) + 1; k--;) s += W[rnd(W.length)]; const h = clean(s), st = []; for (const m of h.matchAll(/<(\/?)([a-z0-9]+)[^>]*>/g)) { if (/^(?:br|hr)$/.test(m[2])) continue; if (m[1]) assert.equal(st.pop(), m[2], JSON.stringify(s)); else st.push(m[2]); } assert.equal(st.length, 0, JSON.stringify(s)); M.face(s); T.put(s, ['а']); for (const x of M.spans(s)) assert.ok(x.a < x.b && x.b <= s.length && x.hide.every(([a, b]) => a >= x.a && b <= x.b && a <= b), JSON.stringify(s)); }
});
test('200 тысяч знаков: время растёт вместе с длиной, а не быстрее', () => {
  const N = 200000, full = u => u.repeat(Math.ceil(N / u.length)).slice(0, N), time = f => { const a = performance.now(); f(); return performance.now() - a; };
  const usual = full(L('## Глава', 'Текст про **поход** и [[Мама|маму]], [сайт](https://a.kg) и `код`, #тег.', '- [ ] дело', '  - внутри', '> [!tip] Совет', '> текст', '', '```js', 'const a = 1;', '```', '| а | б |', '|---|---|', '| 1 | 2 |', '')); const t = time(() => H(usual, true, null, true)); assert.ok(t < 1500, 'обычный текст: ' + t);
  for (const u of ['[', '[[', '![', '[a](', '[a](https://x', '*a ', '**a _b ', '_', '`', '`` ` ', '==a ', '~~a ', '<', '#', '%%', '%% \n', '^[', '[^1]', '[^1]: a\n', '> ', '>', '> > \n', '- ', '- \n', '  - a\n', '\n', ' ', '\t- a\n', '```\n', '~~~ \n', '|', '| a ', '|-', '- - ', '-  ', '* ', '\\', '(', ')', 'https://a.kg/))', 'a_b_c', '---\n', 'a\n---\n', '===\n', '/*', '"a', '[x [a] ', '# #', '#a/', 'a: b\n', '[!tip]', '<br', '<https://x']) for (const pre of ['', '> ', '| a |\n|---|\n| ']) { const s = (pre + full(u)).slice(0, N), ms = time(() => { M.parse(s); H(s, true, null, true); M.face(s); T.split(s); E.outline(s); M.facts(s); }); assert.ok(ms < 2000, `${JSON.stringify(pre + u)}: ${Math.round(ms)} мс`); }
});

/* ── Теги ── */
test('теги из текста и свойств', () => {
  assert.deepEqual(T.of('Был #работа/сайт и #Дом-2, снова #дом-2. (#лето) # не тег, №#5 #2026 a#b https://a.kg/#якорь `#код` [[Мама#Детство]] \\#нет'), ['работа/сайт', 'Дом-2', 'лето']); assert.deepEqual(T.of('## Заголовок #важно\n```\n#нет\n```\n%%\n#нет2\n%%\n> - [ ] дело #да'), ['важно', 'да']); assert.deepEqual(T.of('---\ntags:\n  - горы\n  - "#лето/2026"\n---\n#зима'), ['горы', 'лето/2026', 'зима']); assert.deepEqual(T.of('---\ntags: один, два три\n---'), ['один', 'два', 'три']); assert.deepEqual(T.of('#ёлка #елка'), ['ёлка']); assert.deepEqual(T.of(null), []);
});
test('поле пишет теги в одно место и возвращает текст как был', () => {
  assert.equal(T.put('Текст', ['работа', 'Мой проект']), '#работа #Мой-проект\n\nТекст'); assert.equal(T.put('#работа #дом\n\nТекст', ['дом']), '#дом\n\nТекст'); assert.equal(T.put('#дом\n\nТекст', []), 'Текст'); assert.equal(T.put('', ['#а']), '#а\n\n', 'у пустой заметки под тегами сразу есть место для текста'); assert.equal(T.put('#а\n\n', []), '');
  assert.equal(T.put('Был на #даче', ['даче', 'лето']), '#лето\n\nБыл на #даче', 'тег внутри фразы второй раз не пишем'); assert.equal(T.put('Был на #даче', []), 'Был на #даче', 'и сами из фразы не убираем'); assert.equal(T.put('---\ntitle: А\ntags: [б]\n---\nТекст', ['б', 'в']), '---\ntitle: А\ntags: [б, в]\n---\nТекст'); assert.equal(T.put('---\ntags:\n  - б\n  - г\nx: 1\n---\nТекст', ['в']), '---\ntags: [в]\nx: 1\n---\nТекст'); assert.equal(T.put('---\ntitle: А\n---\nТекст', ['б']), '---\ntitle: А\n---\n\n#б\n\nТекст'); assert.equal(T.put('---\ntitle: А\n---\n\n#б\n\nТекст', []), '---\ntitle: А\n---\n\nТекст');
  for (const s of ['Текст', '#а #б\n\nТекст', '\n\nТекст', '---\ntags: [а]\n---\nТ', '## З\n- [ ] д', '```\n#а\n```']) { assert.equal(T.put(s, T.split(s).own), s, 'без перемен — буква в букву'); const t = T.put(s, ['x', 'y/z']); assert.equal(T.put(t, ['x', 'y/z']), t); assert.ok(['x', 'y/z'].every(x => T.of(t).includes(x))); }
  assert.equal(T.clean(' #Мой  проект! '), 'Мой-проект'); assert.equal(T.clean('2026'), ''); assert.equal(T.clean('/а//б/'), 'а/б');
});
test('все теги дневника, дерево и отбор', () => {
  DB = [{ id: 1, title: 'А', body: '#работа/сайт #работа/сайт' , at: '1' }, { id: 2, title: 'Б', body: '#Работа', at: '2' }, { id: 3, title: 'В', body: '#дом', at: '3' }]; globalThis.Store.ver++; assert.deepEqual(T.all(), [{ tag: 'дом', n: 1 }, { tag: 'Работа', n: 1 }, { tag: 'работа/сайт', n: 1 }]);
  const t = T.tree(); assert.deepEqual(t.map(x => [x.name, x.n, x.kids.map(k => [k.tag, k.n])]), [['дом', 1, []], ['работа', 2, [['работа/сайт', 1]]]]); assert.deepEqual(T.pages('работа').map(p => p.id), [2, 1]); assert.deepEqual(T.pages('работа/сайт').map(p => p.id), [1]);
  DB = DB.slice(0, 1); globalThis.Store.ver++; assert.deepEqual(T.all().map(x => x.tag), ['работа/сайт'], 'скрытая страница уносит свои теги');
});
test('начало текста и сведения', () => {
  assert.equal(M.face(L('---', 'a: b', '---', '#тег #ещё', '', 'Был **дома** и ==рад==.', '```', 'код', '```', '> [!tip] Совет', '> дня')), 'Был дома и рад. Совет. дня.'); assert.deepEqual(M.facts(L('- [x] а', '- [ ] б', '> - [ ] в', 'https://a.kg [x](https://b.kg) ![y](https://c.kg/1.png)', '```', '- [ ] г https://d.kg', '```')), { all: 3, done: 1, urls: 2, pics: 1, code: 1, heads: 0 });
});
test('кнопки «Код» и «Выносной блок», Enter внутри блока', () => {
  const go = (r, d) => d.slice(0, r.from) + r.insert + d.slice(r.to); assert.equal(go(E.fence('а\nб', 0, 3), 'а\nб'), '```\nа\nб\n```'); assert.equal(go(E.fence('```x```', 0, 7), '```x```').startsWith('````\n'), true); assert.equal(go(E.call('а', 0, 1), 'а'), '> [!note]\n> а'); assert.equal(go(E.call('> [!note] x', 4, 4), '> [!note] x'), '> [!tip] x');
  const en = s => { const p = s.indexOf('¦'), d = s.replace('¦', ''), r = E.enter(d, p); return r && go(r, d); }; assert.equal(en('> - раз¦'), '> - раз\n> - '); assert.equal(en('> - ¦'), '> '); assert.equal(en('> > а¦'), '> > а\n> > '); assert.equal(en('1) а¦'), '1) а\n2) ');
});
