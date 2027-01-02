/* «Поделиться» с KuApp: приём формы (platform/js/share.js), описания приложений и разбор присланного (apps/diary/js/inbox.js, первая часть). Тексты выдуманы. */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
await import('../apps/diary/js/text.js'); await import('../platform/js/share.js'); await import('../apps/diary/js/inbox.js');
const D = globalThis.DiaryInbox, S = globalThis.KuShare, T = globalThis.DiaryText, json = f => JSON.parse(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const buf = (...a) => Uint8Array.from(a.flat()).buffer, utf = s => new TextEncoder().encode(s), win = s => [...s].map(c => { const n = c.codePointAt(0); return n < 128 ? n : c === 'ё' ? 0xb8 : c === '—' ? 0x97 : n - 0x410 + 0xc0; });
const file = (name, text, o = {}) => ({ kind: 'file', name, data: buf([...utf(text)]), ...o }), msg = (text, title = '', url = '') => ({ kind: 'text', title, text, url });

test('описания: адрес приёма внутри области, на Android фильтр ловит ссылки и .md', () => {
  const at = 'https://site/', list = [[json('manifest.json'), at], [json('links/a/diary.json'), at + 'links/a/']];
  for (const [m, base] of list) {
    const t = m.share_target, url = new URL(t.action, base), scope = new URL(m.scope, base); assert.ok(url.href.startsWith(scope.href), url.href); assert.ok(S.mine(url.pathname));
    assert.deepEqual([t.method, t.enctype, t.params.title, t.params.text, t.params.url, t.params.files.length, t.params.files[0].name], ['POST', 'multipart/form-data', 'title', 'text', 'url', 1, 'files']);
    for (const x of ['text/plain', 'text/markdown', 'application/octet-stream', '.md', '.markdown', '.txt']) assert.ok(t.params.files[0].accept.includes(x), x);
    assert.ok(!t.params.files[0].accept.some(x => x.includes('*')), 'KuApp не должен быть в меню для любых файлов');
    assert.ok(new URL(m.file_handlers[0].action, base).href.startsWith(scope.href)); assert.deepEqual(m.file_handlers[0].accept['text/markdown'], ['.md', '.markdown']);
    const back = json('vercel.json').redirects.find(r => r.source === url.pathname); assert.deepEqual([back.statusCode, back.destination], [303, scope.pathname + '?share=lost'], 'без Service Worker — понятный ответ, а не ошибка хостинга');
  }
  for (const f of ['manifest.json', 'links/a/diary.json']) assert.deepEqual(json(f).share_target.params, json('manifest.json').share_target.params);
  assert.ok(!json('links/a/snake.json').share_target); for (const p of ['/app/', '/app/shared', '/a/snake/share', '/api/share']) assert.ok(!S.mine(p), p);
});

test('форма: каждый файл — своя запись, текст — ещё одна, пустое не берём', async () => {
  const form = o => { const f = new FormData(); for (const [k, v] of o) f.append(k, v); return S.units(k => f.get(k), k => f.getAll(k)); }, md = (n, t = 'x') => ['files', new File([t], n, { type: 'text/markdown' })];
  let r = await form([['title', 'Статья'], ['text', 'https://example.com/a'], ['url', ''], ['files', new File([], '')]]); assert.deepEqual(r.map(x => [x.kind, x.title, x.text]), [['text', 'Статья', 'https://example.com/a']]);
  r = await form([md('а.md'), md('б.txt')]); assert.deepEqual(r.map(x => [x.kind, x.name, x.data.byteLength]), [['file', 'а.md', 1], ['file', 'б.txt', 1]]);
  assert.equal((await form([['title', 'а.md'], ['text', 'а.md'], md('а.md')])).length, 1, 'имя файла в тексте — не запись'); assert.equal((await form([['text', 'Смотри'], md('а.md')])).length, 2);
  r = await form([md('big.md', 'я'.repeat(S.FILE))]); assert.ok(r[0].bad === 'big' && !r[0].data); assert.equal((await form(Array.from({ length: 30 }, (x, i) => md(i + '.md')))).length, 20); assert.deepEqual(await form([['text', '  ']]), []);
});

test('кодировки: UTF-8, метка, windows-1251, UTF-16; двоичное — не текст', () => {
  const s = 'Список дел — всё: хлеб, молоко'; assert.equal(D.decode(buf([...utf(s)])), s); assert.equal(D.decode(buf([0xef, 0xbb, 0xbf, ...utf(s)])), s); assert.equal(D.decode(buf(win(s))), s);
  const u16 = [0xff, 0xfe, ...[...s].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]; assert.equal(D.decode(buf(u16)), s); assert.equal(D.decode(buf([...utf('а\r\nб\rв')])), 'а\nб\nв'); assert.equal(D.decode(buf([...utf('Көчө, үй, ң')])), 'Көчө, үй, ң');
  assert.equal(D.decode(buf([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13])), null); assert.equal(D.decode(buf(Array.from({ length: 4000 }, (x, i) => 1 + i * 7919 % 255))), null, 'мусор без нулевых байтов');
  assert.equal(D.open({ kind: 'file', name: 'фото.txt', data: buf([255, 216, 255, 224, 0, 16]) }).bad, 'binary'); assert.equal(D.open(file('п.md', ' \n')).bad, 'empty'); assert.equal(D.open(file('д.md', 'я'.repeat(200001))).bad, 'long'); assert.ok(!D.open(file('д.md', 'я'.repeat(200000))).bad);
});

test('.md: название из YAML, заголовка или имени файла; заголовок не повторяется', () => {
  const p = (t, n = 'папка/план работ.md') => { const r = D.parse(n, t); return [r.title, r.text]; };
  assert.deepEqual(p('# Поход\n\nВзять нож\n\n## Еда\n- рис'), ['Поход', 'Взять нож\n\n## Еда\n- рис']); assert.deepEqual(p('\n\n## **Поход** ##\nтекст'), ['Поход', 'текст']); assert.deepEqual(p('Поход\n=====\nтекст'), ['Поход', 'текст']);
  assert.deepEqual(p('просто текст\nещё'), ['план работ', 'просто текст\nещё']); assert.deepEqual(p('вступление\n\n## Раздел\nтекст'), ['план работ', 'вступление\n\n## Раздел\nтекст'], 'раздел из середины — не название');
  assert.deepEqual(p('```\n# комментарий\n```\nтекст')[0], 'план работ', 'решётка в коде — не заголовок');
  let r = D.parse('a.md', '---\ntitle: "Мой план"\ntags: [дом, \'#сад\']\n---\n\n# Мой план\n\nтекст'); assert.deepEqual([r.title, r.text, r.tags], ['Мой план', 'текст', ['дом', 'сад']]);
  r = D.parse('a.md', '---\ntitle: План\nauthor: Кто-то\ntags:\n  - один\n  - два\n---\n# Другое\nтекст'); assert.deepEqual([r.title, r.text, r.tags], ['План', '---\nauthor: Кто-то\n---\n\n# Другое\nтекст', ['один', 'два']], 'незнакомые свойства и другой заголовок остаются');
  assert.deepEqual(p('---\nтекст\n---\nещё')[1], '---\nтекст\n---\nещё', 'черта — не свойства'); assert.equal(p('# ' + 'я'.repeat(300))[0].length, 120); assert.deepEqual(p('# План [[Мама]] | 2\nx')[0], 'План Мама 2');
});

test('ссылка из «Поделиться»: лежит в text, название — из title, текста или адреса', () => {
  const m = (...a) => { const r = D.open(msg(...a)); return [r.title, r.text]; };
  assert.deepEqual(m('https://example.com/a', 'Статья'), ['Статья', '[Статья](https://example.com/a)']); assert.deepEqual(m('', 'Статья', 'https://example.com/a'), ['Статья', '[Статья](https://example.com/a)']);
  assert.deepEqual(m('Рецепт плова https://example.com/p?x=1&y=(2).'), ['Рецепт плова', '[Рецепт плова](https://example.com/p?x=1&y=%282%29)']);
  assert.deepEqual(m('https://www.example.com/a'), ['example.com', '[example.com](https://www.example.com/a)']); assert.deepEqual(m('Цитата из статьи\nвторая строка\nhttps://example.com/a', 'Статья'), ['Статья', 'Цитата из статьи\nвторая строка\n\n[Статья](https://example.com/a)']);
  assert.deepEqual(m('Купить хлеб'), ['Купить хлеб', 'Купить хлеб']); assert.deepEqual(m('Список\nхлеб\nрис'), ['Список', 'хлеб\nрис']); assert.deepEqual(m('https://a.example https://b.example', 'Две'), ['Две', 'https://a.example https://b.example']);
  assert.ok(!m('x', 'y', 'javascript:alert(1)')[1].includes(']('), 'не http — не ссылка');
});

test('день: строка — пункт, длинное — под подзаголовком и не трогает чужие части', () => {
  const add = (t, x) => DiaryText.merge('## События\n- Утро\n\n## Мысли\nМоё', D.day({ title: t, text: x }), true);
  assert.equal(add('Статья', '[Статья](https://example.com/a)'), '## События\n- Утро\n- [Статья](https://example.com/a)\n\n## Мысли\nМоё'); assert.equal(D.day({ title: 'Звонок', text: 'завтра' }), '## События\n- Звонок: завтра'); assert.equal(D.day({ title: 'Звонок', text: '' }), '## События\n- Звонок');
  const r = T.parts(add('План', '# Раздел\n## Мысли\nчужое\n```sh\n## код\n```')).filter(p => p.h); assert.deepEqual(r.map(p => p.h), ['События', 'Мысли']); assert.equal(r[1].text, 'Моё'); assert.match(r[0].text, /### План\n### Раздел\n### Мысли\nчужое/);
});

test('задача: ссылка — обычным адресом, название не повторяется в примечании', () => {
  assert.deepEqual(D.task({ title: 'Статья', text: '[Статья](https://example.com/a)' }), { title: 'Статья', note: 'https://example.com/a' }); assert.deepEqual(D.task({ title: 'Прочитать', text: 'к среде\n\n[Статья](https://example.com/a)' }), { title: 'Прочитать', note: 'к среде\n\nСтатья: https://example.com/a' });
  assert.deepEqual(D.task({ title: 'Хлеб', text: 'Хлеб' }), { title: 'Хлеб', note: '' });
});

test('повтор после обрыва: дошедшее узнаём, недошедшее — нет', () => {
  const W = { all: [{ title: 'План', body: 'текст', section: 'notes' }, { day: '2027-01-02', title: '', body: '## События\n- Утро\n- Звонок: завтра' }], tasks: [{ title: 'Хлеб', note: '' }] };
  assert.ok(D.done({ to: 'note', title: 'План', text: 'текст' }, W)); assert.ok(!D.done({ to: 'note', title: 'План', text: 'другое' }, W)); assert.ok(D.done({ to: 'task', title: 'Хлеб', note: '' }, W)); assert.ok(!D.done(undefined, W));
  const s = { to: 'day', day: '2027-01-02', title: 'Звонок', text: 'завтра' }; assert.ok(D.done(s, W)); assert.ok(!D.done({ ...s, text: 'сегодня' }, W)); assert.ok(!D.done({ ...s, day: '2027-01-03' }, W));
  const taken = new Set(['план']); assert.deepEqual([D.free('План', taken), D.free('План', taken), D.free('Дом', taken)], ['План 2', 'План 3', 'Дом']);
});
