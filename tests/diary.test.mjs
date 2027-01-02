/* «Мой дневник»: дополнение текста (text.js), база, права подключения и инструменты Claude. Люди и события выдуманы. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';
import { clock } from '../supabase/functions/finance/diary.js';
const T = globalThis.DiaryText, K = globalThis.DiaryKin;

test('дополнение: новое — под свой заголовок, прежнее не меняется, повтор строки не удваивается', () => {
  const a = T.merge('', '## Мысли\nСпокойно.\n\n## События\n- Утро', true); assert.equal(a, '## События\n- Утро\n\n## Мысли\nСпокойно.');
  const b = T.merge(a, '## события\n- Утро\n- Вечер\n## Планы\n- [ ] Позвонить', true); assert.equal(b, '## События\n- Утро\n- Вечер\n\n## Мысли\nСпокойно.\n\n## Планы\n- [ ] Позвонить');
  assert.equal(T.merge(b, 'Просто строка', true), b.replace('- Вечер', '- Вечер\n\nПросто строка')); assert.equal(T.merge('- Факт', '- Ещё факт'), '- Факт\n- Ещё факт');
  assert.equal(T.merge('- Факт\n\n## Истории\nОдна.', '## Истории\nДве.'), '- Факт\n\n## Истории\nОдна.\n\nДве.'); assert.equal(T.merge('Текст', ''), 'Текст');
  const odd = 'вступление\n\n### мелкий\n1. раз\n\n## А\n\n## Б\nтекст $& $1'; assert.equal(T.build(T.parts(odd)), 'вступление\n\n### мелкий\n1. раз\n\n## А\n\n## Б\nтекст $& $1');
});
test('ссылки и поиск: другое имя, склонение, ё', () => {
  const P = [{ section: 'day', title: 'Мама', names: [] }, { id: 1, section: 'family', title: 'Мама', names: ['Нина Петровна'], body: 'Пёк пироги', words: [{ text: 'про озеро' }] }];
  assert.deepEqual(T.links('[[Мама]] и [[Тимур|Тимуром]], [[Мама|маме]]'), ['Мама', 'Тимур']); assert.equal(T.named(P, 'нина  петровна').id, 1); assert.equal(T.named(P, 'Папа'), null);
  for (const q of ['маму', 'пек', 'озера', 'пироги мама']) assert.ok(T.found(P[1], q), q); assert.ok(!T.found(P[1], 'поход')); assert.ok(!T.found(P[1], ' , '));
  assert.equal(T.plain('## Да\n- [x] **Раз** [[Мама|маме]]\n> два'), 'Раз маме два');
});

/* Выдуманная семья: [id, имя, пол]. */
const clan = () => { const P = [['Я', 'm'], ['Папа', 'm'], ['Мама', 'f'], ['Сестра', 'f'], ['Дед', 'm'], ['Прадед', 'm'], ['Дядя', 'm'], ['Кузина', 'f'], ['Жена', 'f'], ['Тёща', 'f'], ['Сын', 'm'], ['Племянник', 'm'], ['Зять', 'm'], ['Внучка', 'f']].map(([title, sex], i) => ({ id: i + 1, section: i ? 'family' : 'me', self: !i, title, sex, names: [], links: [], own: null, day: null }));
  const at = t => P.find(p => p.title === t), par = (a, ...k) => k.forEach(x => at(a).links.push({ to: at(x).id, kind: 'parent' })); par('Папа', 'Я', 'Сестра'); par('Мама', 'Я', 'Сестра'); par('Дед', 'Папа', 'Дядя'); par('Прадед', 'Дед'); par('Дядя', 'Кузина'); par('Тёща', 'Жена'); par('Я', 'Сын'); par('Жена', 'Сын'); par('Сестра', 'Племянник'); par('Сын', 'Внучка');
  at('Я').links.push({ to: at('Жена').id, kind: 'spouse' }); at('Жена').links.push({ to: 1, kind: 'spouse' }); at('Зять').links.push({ to: at('Сестра').id, kind: 'spouse' }); return { P, at }; };
test('родство: выводится из родителей, супругов и детей', () => {
  const { P, at } = clan(), L = K.links(P), kin = K.kin(K.family(P, L), 1), is = t => kin.get(at(t).id); assert.equal(L.filter(l => l.kind === 'spouse').length, 2);       // записанная с обеих сторон — одна
  for (const [t, v] of [['Папа', 'папа'], ['Дед', 'отец папы'], ['Прадед', 'отец дедушки'], ['Дядя', 'брат папы'], ['Кузина', 'двоюродная сестра по папе'], ['Жена', 'жена'], ['Тёща', 'мать жены'], ['Племянник', 'племянник, сын сестры'], ['Зять', 'муж сестры'], ['Внучка', 'внучка']]) assert.equal(is(t), v, t);
  const back = K.kin(K.family(P, L), at('Дед').id); assert.equal(back.get(1), 'внук'); assert.equal(back.get(at('Внучка').id), 'праправнучка');
});
test('связи: чего записать нельзя', () => {
  const { P, at } = clan(), L = K.links(P), no = (kind, a, b) => K.problem(P, L, { kind, a: at(a).id, b: at(b).id }); assert.match(no('parent', 'Я', 'Прадед'), /предком/); assert.match(no('parent', 'Дядя', 'Я'), /оба родителя/); assert.match(no('friend', 'Я', 'Я'), /саму с собой/); assert.match(no('place', 'Я', 'Дед'), /не место/); assert.match(no('about', 'Я', 'Дед'), /только заметку/); assert.equal(no('friend', 'Я', 'Дед'), '');
  assert.equal(K.role({ kind: 'boss', a: 1, b: 3 }, at('Мама')), 'подчинённая'); assert.equal(K.role({ kind: 'other', a: 1, b: 3, word: 'сосед' }, at('Мама')), 'сосед');
});

const skip = missing() || false, t = (name, fn) => test(name, { skip }, fn), PASS = 'надёжный-пароль-1', BACK = 'https://claude.ai/api/mcp/auth_callback'; let S, n = 0;
const DAY = 864e5, noon = Date.parse('2026-12-25T06:00:00Z');                 // 12:00 в Бишкеке
before(async () => { if (!skip) S = await startStack(); clock.now = () => noon; }); after(async () => { await S?.stop(); });
const http = async (path, o = {}, token) => { const r = await fetch(S.url + path, { redirect: 'manual', ...o, headers: { apikey: S.key, ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json', ...o.headers } }), x = await r.text(); let data; try { data = JSON.parse(x); } catch { data = x; } return { status: r.status, data }; };
const post = (path, body, token) => http(path, { method: 'POST', body: JSON.stringify(body) }, token), rpc = (token, fn, a = {}) => post('/rest/v1/rpc/' + fn, a, token), sha = v => crypto.createHash('sha256').update(v).digest('base64url');
async function player(admin) {
  const login = admin ? ADMIN.login : 'dia' + ++n; if (!admin) assert.equal((await post('/functions/v1/account', { action: 'register', login, password: PASS, name: 'Игрок' })).data.ok, true);
  return { login, token: (await post('/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password: admin ? ADMIN.password : PASS })).data.access_token };
}
async function connect(p, scope = 'diary') {
  const client = (await post('/api/oauth/register', { client_name: 'Claude', redirect_uris: [BACK] })).data.client_id, verifier = crypto.randomBytes(32).toString('base64url');
  const code = (await rpc(p.token, 'connect_approve', { p_client: client, p_name: 'Claude', p_redirect: BACK, p_challenge: sha(verifier), ...(scope ? { p_scope: scope } : {}) })).data;
  const r = await http('/api/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: client, redirect_uri: BACK, code_verifier: verifier }).toString() });
  assert.equal(r.status, 200); assert.equal(r.data.scope, scope || 'finance'); return r.data.access_token;
}
const mcp = (token, method, params) => post('/api/mcp', { jsonrpc: '2.0', id: 1, method, params }, token);
const call = async (token, name, args = {}) => { const r = (await mcp(token, 'tools/call', { name, arguments: args })).data.result, x = r.content[0].text; return r.isError ? { error: x } : JSON.parse(x); };
const pull = async (p, since = 0) => (await rpc(p.token, 'diary_pull', { p_since: since })).data;
const ready = async () => { const p = await player(); return { p, k: await connect(p) }; };
const day = (text, o = {}) => ({ words: 'сказано: ' + text, entries: [{ section: 'day', day: '2026-12-25', title: 'День', text, ...o }] });

t('права: прежнее подключение дневник не открывает, дневник не открывает учёт', async () => {
  const p = await player(), fin = await connect(p, ''), dia = await connect(p), both = await connect(p, 'finance diary'), names = async k => (await mcp(k, 'tools/list')).data.result.tools.map(x => x.name.split('_')[0]);
  assert.deepEqual([...new Set(await names(fin))], ['finance']); assert.deepEqual([...new Set(await names(dia))], ['diary']); assert.equal((await names(both)).length, (await names(fin)).length + (await names(dia)).length);
  assert.match((await call(fin, 'diary_overview')).error, /Мой дневник/); assert.match((await call(dia, 'finance_overview')).error, /Мой учёт/); assert.ok((await rpc(null, 'finance_pull', { p_token: dia })).status >= 400);
  const about = async k => (await mcp(k, 'initialize', {})).data.result.instructions; assert.match(await about(fin), /«Мой дневник» не разрешён/); assert.match(await about(dia), /«Мой учёт» не разрешён/); assert.doesNotMatch(await about(both), /не разрешён/);
  for (const s of ['', 'admin', 'diary finance', null]) assert.ok((await rpc(p.token, 'connect_approve', { p_client: 'x', p_name: 'x', p_redirect: BACK, p_challenge: sha('x'), p_scope: s })).status >= 400, String(s));
  assert.deepEqual((await rpc(p.token, 'connect_list')).data.map(g => g.scope), ['finance diary', 'diary', 'finance']);
});
t('закрыто: гость, чужой игрок и администратор дневника не видят, таблицы закрыты', async () => {
  const { p, k } = await ready(), w = await call(k, 'diary_write', day('- Секрет')), id = w.pages[0].id, boss = await player(true), other = await ready();
  for (const [who, tok] of [['гость', null], ['пропуск как вход', k]]) for (const [fn, a] of [['diary_pull', {}], ['diary_log', {}], ['diary_undo', { p_id: w.action }], ['diary_commit', { p_items: [{ section: 'notes', title: 'x', body: 'x' }], p_note: '' }]]) assert.ok((await rpc(tok, fn, a)).status >= 400, who + ' ' + fn);
  for (const tok of ['kua_' + '0'.repeat(64), '', 'x']) for (const [fn, a] of [['diary_index', {}], ['diary_read', { p_ids: [id] }], ['diary_find', { p_query: 'секрет' }], ['diary_log', {}], ['diary_undo', { p_id: w.action }]]) assert.ok((await rpc(null, fn, { ...a, p_token: tok })).status >= 400, fn);
  for (const q of [boss, other.p]) { assert.equal((await pull(q)).pages.length, 0); assert.equal((await rpc(q.token, 'diary_log', { p_page: id })).data.length, 0); assert.ok((await rpc(q.token, 'diary_undo', { p_id: w.action })).status >= 400); assert.equal((await rpc(q.token, 'diary_commit', { p_items: [{ id, base: 1, section: 'day', day: '2026-12-25', title: '', body: 'чужое' }], p_note: '' })).data.ok, false); }
  assert.deepEqual((await rpc(null, 'diary_read', { p_ids: [id], p_token: other.k })).data, []); assert.equal((await call(other.k, 'diary_search', { query: 'секрет' })).found, 0); assert.match((await call(other.k, 'diary_read', { id })).error, /нет/);
  for (const tb of ['diary_pages', 'diary_actions', 'diary_versions']) for (const tok of [p.token, boss.token]) assert.ok((await http('/rest/v1/' + tb, {}, tok)).status >= 400);
  assert.equal((await pull(p)).pages[0].body, '## События\n- Секрет');
});
t('запись: дополняет и раскладывает по страницам, слова владельца рядом, повтор просьбы не удваивает', async () => {
  const { p, k } = await ready(), words = 'Сдали проект, Тимур зовёт в поход. Мама работала в библиотеке.';
  const a = { words, entries: [{ section: 'day', day: '2026-12-25', title: 'Сдали проект', text: '## События\n- Сдали проект\n- [[Тимур]] зовёт в поход, с [[Папа|папой]]' }, { section: 'family', title: 'Мама', about: 'Мама', also_called: ['Нина Петровна'], text: '- **Работала:** в библиотеке' }, { section: 'people', title: 'Тимур', text: '- Друг' }] };
  const r = await call(k, 'diary_write', a); assert.equal(r.status, 'saved'); assert.equal(r.pages.length, 3); assert.ok(r.pages.every(x => x.created)); assert.deepEqual(r.links_without_page, ['Папа']); assert.equal((await call(k, 'diary_write', a)).status, 'already_saved');
  const more = await call(k, 'diary_write', { words: 'Вечером гулял', entries: [{ section: 'day', day: '2026-12-25', title: 'Проект и прогулка', text: '## События\n- Гулял\n## Мысли\nХорошо.' }, { section: 'people', title: 'нина петровна', text: '## Истории\n**Каталог.** Переписала сама.' }] });
  assert.deepEqual(more.pages.map(x => x.created), [false, false]); assert.deepEqual(more.pages[0].under, ['События', 'Мысли']);
  const all = (await pull(p)).pages, d = all.find(x => x.day), m = all.find(x => x.title === 'Мама'); assert.equal(all.length, 3); assert.equal(m.section, 'family'); assert.match(m.body, /библиотеке\n\n## Истории\n\*\*Каталог/);
  assert.equal(d.title, 'Проект и прогулка'); assert.equal(d.body, '## События\n- Сдали проект\n- [[Тимур]] зовёт в поход, с [[Папа|папой]]\n- Гулял\n\n## Мысли\nХорошо.'); assert.deepEqual(d.words.map(w => w.text), [words, 'Вечером гулял']);
  for (const [bad, re] of [[{ words: 'x', entries: [] }, /записей/], [{ words: ' ', entries: a.entries }, /дословно/], [day('- x', { day: '2026-02-30' }), /ГГГГ/], [day('- x', { day: '2026-12-26' }), /не наступил/], [day('- x', { section: 'другое' }), /Раздел/], [{ words: 'x', entries: [{ section: 'me', text: 'x' }] }, /название/]]) assert.match((await call(k, 'diary_write', bad)).error, re);
  const like = await call(k, 'diary_write', { words: 'x', entries: [{ section: 'people', title: 'Тимур Асанов', text: 'x' }] }); assert.equal(like.status, 'needs_confirmation'); assert.equal(like.similar[0].title, 'Тимур'); assert.equal((await call(k, 'diary_write', { words: 'x', entries: [{ section: 'people', title: 'Тимур Асанов', text: 'x', new_page: true }] })).status, 'saved');
});
t('полночь: без названного дня не записываем', async () => {
  const { p, k } = await ready(); clock.now = () => Date.parse('2026-12-25T19:30:00Z');                       // 01:30 26 декабря в Бишкеке
  try {
    const o = await call(k, 'diary_overview'); assert.equal(o.today, '2026-12-26'); assert.match(o.after_midnight, /2026-12-25/); const r = await call(k, 'diary_write', day('- Ночь')); assert.equal(r.status, 'needs_day'); assert.match(r.ask, /вчера, 2026-12-25 \(пятница\)/); assert.equal((await pull(p)).pages.length, 0);
    assert.equal((await call(k, 'diary_write', { ...day('- Ночь'), day_named: true })).status, 'saved'); assert.equal((await call(k, 'diary_write', day('- Давно', { day: '2026-12-01' }))).status, 'saved');
  } finally { clock.now = () => noon; }
  assert.equal((await call(k, 'diary_overview')).after_midnight, undefined);
});
t('правка и удаление — только после «да», ссылки со старым названием работают', async () => {
  const { p, k } = await ready(); await call(k, 'diary_write', { words: 'x', entries: [{ section: 'people', title: 'Тимур', text: '- Друг\n- Любит $1 горы' }, { section: 'day', day: '2026-12-24', title: 'Да', text: '- [[Тимур]] звонил\n- [ ] Ответить' }] });
  const e = { title: 'Тимур', replace: '- Любит $1 горы', with: '- Любит $& озёра' }, r = await call(k, 'diary_edit', e); assert.equal(r.status, 'needs_confirmation'); assert.equal(r.changes.text.was, e.replace); assert.match((await pull(p)).pages.find(x => x.title === 'Тимур').body, /горы/);
  assert.equal((await call(k, 'diary_edit', { ...e, confirmed: true })).status, 'saved'); assert.equal((await pull(p)).pages.find(x => x.title === 'Тимур').body, '- Друг\n- Любит $& озёра');
  for (const [a, re] of [[{ title: 'Тимур', replace: 'нет такого', with: '' }, /нет/], [{ title: 'Тимур', replace: '- ', with: '' }, /2 раза/], [{ title: 'Тимур' }, /Что исправить/], [{ title: 'Тимура', about: 'x' }, /Похожие: Тимур/], [{ day: '2026-12-24', new_day: '2027-01-01' }, /не позже/], [{ title: 'Тимур', new_section: 'day' }, /Перенести/], [{ title: 'Тимур', new_title: 'Тимур' }, /нечего/]]) assert.match((await call(k, 'diary_edit', { ...a, confirmed: true })).error, re);
  await call(k, 'diary_edit', { title: 'Тимур', new_title: 'Тимур Асанов', confirmed: true }); const t2 = (await pull(p)).pages.find(x => x.section === 'people'); assert.deepEqual(t2.names, ['Тимур']); assert.equal((await call(k, 'diary_read', { title: 'тимур' })).pages[0].title, 'Тимур Асанов');
  await call(k, 'diary_edit', { day: '2026-12-24', new_day: '2026-12-23', confirmed: true }); assert.equal((await call(k, 'diary_read', { day: '2026-12-23' })).found, 1); assert.match((await call(k, 'diary_read', { day: '2026-12-24' })).error, /нет/);
  assert.equal((await call(k, 'diary_delete', { day: '2026-12-23' })).status, 'needs_confirmation'); const del = await call(k, 'diary_delete', { day: '2026-12-23', confirmed: true }); assert.equal(del.status, 'saved'); assert.ok((await pull(p)).pages.some(x => x.gone)); assert.equal((await call(k, 'diary_overview')).days_total, 0);
  assert.equal((await call(k, 'diary_undo', { action: del.action })).status, 'undone'); assert.equal((await call(k, 'diary_overview')).days_total, 1);
});
t('отмена и версии: по одному назад, поздняя правка мешает ранней отмене, слова отменённого скрыты', async () => {
  const { p, k } = await ready(), a = await call(k, 'diary_write', day('- Один')), b = await call(k, 'diary_write', day('- Два')), c = await call(k, 'diary_write', day('- Три'));
  assert.match((await call(k, 'diary_undo', { action: a.action })).error, /потом меняли/); for (const x of [c, b]) assert.equal((await call(k, 'diary_undo', { action: x.action })).status, 'undone'); assert.match((await call(k, 'diary_undo', { action: b.action })).error, /уже отменено/);
  let d = (await pull(p)).pages[0]; assert.equal(d.body, '## События\n- Один'); assert.equal(d.words.length, 1); assert.equal((await call(k, 'diary_undo', { action: a.action })).status, 'undone'); assert.ok((await pull(p)).pages[0].gone); assert.match((await call(k, 'diary_undo', { action: 999999 })).error, /нет/);
  assert.equal((await call(k, 'diary_write', day('- Один'))).status, 'saved', 'отменённую просьбу можно повторить'); d = (await pull(p)).pages.find(x => !x.gone); await rpc(p.token, 'diary_commit', { p_items: [{ ...d, base: d.rev, body: 'На сайте' }], p_note: 'Исправлено' });
  const h = await call(k, 'diary_history', { day: '2026-12-25' }); assert.deepEqual([h.actions[0].by, h.actions[0].text_before], ['пользователь на сайте', '## События\n- Один']); assert.equal((await call(k, 'diary_history')).actions.length, 8);
  const id = (await call(k, 'diary_overview')).last_days[0].id; for (let i = 0; i < 55; i++) await rpc(p.token, 'diary_commit', { p_items: [{ id, base: 2 + i, section: 'day', day: '2026-12-25', title: '', body: 'v' + i }], p_note: 'v' }); assert.equal(S.sql(`select count(*) from private.diary_versions where page_id = ${id} and before is not null`), '50');
});
t('сайт и Claude одновременно: чужая правка не теряется', async () => {
  const { p, k } = await ready(); await call(k, 'diary_write', day('- Раз')); const d = (await pull(p)).pages[0], seq = (await pull(p)).seq; await call(k, 'diary_write', day('- Два'));
  const send = o => rpc(p.token, 'diary_commit', { p_items: [{ ...d, base: d.rev, ...o }], p_note: 'x' }); assert.equal((await send({ body: 'старое' })).data.ok, false); const now = (await pull(p, seq)).pages; assert.equal(now.length, 1); assert.match(now[0].body, /Два/); assert.equal((await pull(p, (await pull(p)).seq)).pages.length, 0);
  assert.equal((await rpc(p.token, 'diary_commit', { p_items: [{ section: 'day', day: '2026-12-25', body: 'второй' }], p_note: '' })).data.taken, true); const w = await Promise.all(Array.from({ length: 6 }, (_, i) => call(k, 'diary_write', day('- П' + i)))); assert.ok(w.filter(x => x.status === 'saved').length >= 4); const body = (await pull(p)).pages[0].body; w.forEach((x, i) => assert.equal(body.includes('- П' + i), x.status === 'saved'));
  for (const bad of [{ section: 'нет', title: 'x' }, { section: 'day', title: 'x' }, { section: 'day', day: 'завтра' }, { section: 'me', title: ' ' }, { section: 'me', day: '2026-01-01', title: 'x' }, { section: 'me', title: 'x', body: 'я'.repeat(200001) }]) assert.ok((await rpc(p.token, 'diary_commit', { p_items: [bad], p_note: '' })).status >= 400, JSON.stringify(bad).slice(0, 60));
  assert.ok((await rpc(p.token, 'diary_commit', { p_items: [], p_note: '' })).status >= 400);
});
t('поиск и чтение: склонения, свои слова, промежуток, длинная страница', async () => {
  const { p, k } = await ready(); await call(k, 'diary_write', { words: 'ездили на озеро', entries: [{ section: 'day', day: '2026-12-20', title: 'Поездка', text: '- Ездил с мамой' }] }); await call(k, 'diary_write', day('- Ёлка, 100% готова'));
  for (const [q, d] of [['мама', '2026-12-20'], ['озера', '2026-12-20'], ['елку', '2026-12-25'], ['ПОЕЗДКИ', '2026-12-20']]) assert.deepEqual((await call(k, 'diary_search', { query: q })).pages.map(x => x.day), [d], q);
  assert.equal((await call(k, 'diary_search', { query: 'мама елка' })).found, 0); assert.equal((await call(k, 'diary_search', { query: '% _ \\' })).found, 0); assert.equal((await call(k, 'diary_search', { query: 'мама', from: '2026-12-21' })).found, 0); assert.match((await call(k, 'diary_search', { query: 'озеро' })).pages[0].lines[0], /озеро/);
  assert.deepEqual((await call(k, 'diary_read', { from: '2026-12-01', to: '2026-12-31', with_words: true })).pages.map(x => [x.day, x.my_words.length]), [['2026-12-20', 1], ['2026-12-25', 1]]);
  const long = 'абв '.repeat(30000).trim(); await rpc(p.token, 'diary_commit', { p_items: [{ section: 'me', title: 'Детство', body: long }], p_note: '' }); const one = (await call(k, 'diary_read', { title: 'Детство' })).pages[0], two = (await call(k, 'diary_read', { title: 'Детство', offset: one.next.offset })).pages[0]; assert.equal(one.markdown + two.markdown, long); assert.equal(two.next, undefined);
  S.sql(`insert into private.diary_pages (player_id, section, title) select id, 'notes', 'n' || i from public.players, generate_series(1, 205) i where login = '${p.login}'`); const first = await pull(p), rest = await pull(p, first.seq); assert.deepEqual([first.pages.length, first.more, rest.pages.length, rest.more], [200, true, 8, false]);
});
t('отключение и удаление аккаунта: доступ пропадает сразу, страницы стираются', async () => {
  const { p, k } = await ready(); await call(k, 'diary_write', day('- x')); await rpc(p.token, 'connect_revoke'); assert.equal((await mcp(k, 'tools/list')).status, 401); assert.equal((await mcp(k, 'tools/call', { name: 'diary_overview' })).status, 401);
  const count = () => S.sql(`select (select count(*) from private.diary_pages x join public.players p on p.id = x.player_id where p.login = '${p.login}') + (select count(*) from private.diary_pages x where not exists (select 1 from public.players p where p.id = x.player_id))`); assert.equal(count(), '1');
  const r = await rpc(p.token, 'delete_my_account', { p_login: p.login }); assert.ok(r.status < 300, JSON.stringify(r.data)); assert.equal(count(), '0');
});
t('протокол: описания инструментов', async () => {
  const { k } = await ready(), l = (await mcp(k, 'tools/list')).data.result.tools; assert.equal(l.length, 16); for (const x of l) { assert.ok(x.title && x.description && x.inputSchema.additionalProperties === false); assert.equal(x.annotations.readOnlyHint, /overview|read|search|history|links|timeline|list$/.test(x.name), x.name); }
  for (const [name, a] of [['diary_read', {}], ['diary_search', {}], ['diary_edit', { id: 'x', about: 'y' }], ['diary_undo', {}], ['diary_read', { from: 'x' }]]) assert.ok((await call(k, name, a)).error, name); assert.equal((await mcp(k, 'tools/call', { name: 'diary_нет' })).data.error.code, -32602);
});

/* ── Связи, главы, личное (5.8) ── */
const put = (p, items, note = 'x') => rpc(p.token, 'diary_commit', { p_items: items, p_note: note }), item = (section, title, o = {}) => ({ section, title, body: 'Текст: ' + title, ...o });
const LK = (...links) => ({ links: links.map(([who, is, of, o]) => ({ who, is, of, ...o })) });
t('связи: запись, обе стороны, повтор, новые страницы, правка после «да», отмена', async () => {
  const { p, k } = await ready(); await call(k, 'diary_write', { words: 'о себе', entries: [{ section: 'me', title: 'Обо мне', text: 'Живу у озера', years: '1996', sex: 'm' }, { section: 'people', title: 'Азат', text: '- Рыбак' }, { section: 'people', title: 'Тимур', text: '- Повар' }] });
  const r = await call(k, 'diary_link', LK(['Азат', 'друг', 'Тимур', { note: 'вместе учились', since: '2014' }], ['Тимур', 'начальник', 'я'], ['Азат', 'место', 'Политех', { word: 'учился', create: 'places' }], ['Роза', 'мама', 'я', { create: 'family' }], ['Лена', 'соседка', 'Азат', { create: 'people' }])); assert.equal(r.status, 'saved', JSON.stringify(r)); assert.equal(r.links.length, 5); assert.deepEqual(r.created.map(c => c.title), ['Политех', 'Роза', 'Лена']);
  const all = await call(k, 'diary_links'); assert.equal(all.total, 5); assert.deepEqual(all.links.find(l => l.who === 'Азат' && l.of === 'Тимур'), { who: 'Азат', is: 'друг', of: 'Тимур', since: '2014', note: 'вместе учились' }); assert.equal(all.links.find(l => l.who === 'Лена').is, 'соседка');
  const rosa = (await call(k, 'diary_read', { title: 'Роза' })).pages[0]; assert.equal(rosa.relation, 'мама'); assert.equal(rosa.sex, 'f'); assert.equal((await call(k, 'diary_overview')).family[0].relation, 'мама'); assert.equal((await call(k, 'diary_read', { title: 'я' })).pages[0].self, true);
  assert.equal((await call(k, 'diary_link', LK(['Тимур', 'друг', 'Азат']))).status, 'nothing_new'); assert.match((await call(k, 'diary_link', LK(['Никто', 'друг', 'Азат']))).error, /create/); assert.match((await call(k, 'diary_link', LK(['я', 'папа', 'Роза']))).error, /предком/);
  const ed = LK(['Азат', 'друг', 'Тимур', { since: '2015' }]), sure = await call(k, 'diary_link', ed); assert.equal(sure.status, 'needs_confirmation'); assert.equal((await call(k, 'diary_link', { ...ed, confirmed: true })).status, 'saved'); assert.equal((await call(k, 'diary_links', { title: 'Тимур' })).links[0].since, '2015');
  const rm = LK(['Тимур', 'друг', 'Азат', { remove: true }]); assert.equal((await call(k, 'diary_link', rm)).status, 'needs_confirmation'); const gone = await call(k, 'diary_link', { ...rm, confirmed: true }); assert.equal(gone.status, 'saved', JSON.stringify(gone)); assert.equal((await call(k, 'diary_links')).total, 4);
  assert.equal((await call(k, 'diary_undo', { action: gone.action })).status, 'undone'); assert.equal((await call(k, 'diary_links')).total, 5); assert.equal((await pull(p)).pages.find(x => x.title === 'Азат').body, '- Рыбак');
});
t('связи: чужая страница и мусор не проходят, прежнее приложение связей не стирает', async () => {
  const { p } = await ready(), other = await player(), alien = (await put(other, [item('people', 'Чужой')])).data.pages[0].id, r = (await put(p, [item('people', 'Раз', { sex: 'm', years: '1990' }), item('people', 'Два', { links: [{ to: -1, kind: 'friend', note: 'n' }, { to: -1, kind: 'friend' }, { to: alien, kind: 'friend' }, { to: -9, kind: 'friend' }] })])).data; assert.equal(r.ok, true);
  const get = async t => (await pull(p)).pages.find(x => x.title === t); let two = await get('Два'); assert.deepEqual(two.links, [{ to: r.pages[0].id, kind: 'friend', word: '', since: '', note: 'n' }]);
  for (const links of ['x', {}, [{ to: r.pages[0].id, kind: 'враг' }], [{ to: 'abc', kind: 'friend' }]]) assert.ok((await put(p, [item('people', 'Три', { links })])).status >= 400, JSON.stringify(links)); assert.ok((await put(p, [item('people', 'Три', { sex: 'x' })])).status >= 400); assert.equal((await pull(p)).pages.length, 2);
  await put(p, [{ id: two.id, base: two.rev, section: 'people', day: null, title: 'Два', note: '', names: [], body: 'из старого' }]); two = await get('Два'); assert.equal(two.links.length, 1); assert.equal(two.body, 'из старого');
  assert.equal((await put(p, [item('notes', 'Чья-то глава', { own: alien })])).data.ok, true); assert.equal((await get('Чья-то глава')).own, null);
});
t('главы: одинаковые названия у разных людей, перенос и удаление вместе с человеком', async () => {
  const { p, k } = await ready(), w = async (title, chapter_of, o = {}) => call(k, 'diary_write', { words: title, entries: [{ section: chapter_of ? 'family' : 'me', title, text: 'Текст ' + (chapter_of || 'мой'), ...(chapter_of ? { chapter_of } : {}), ...o }] });
  await w('Обо мне'); await w('Детство', null, { years: '1996–2003' }); await call(k, 'diary_write', { words: 'x', entries: [{ section: 'family', title: 'Мама', text: 'Мама' }] }); const c = await w('Детство', 'Мама', { years: '1971' }); assert.equal(c.status, 'saved', JSON.stringify(c)); await w('Детство', 'Мама'); await w('Детство', null);
  const l = (await pull(p)).pages, me = l.find(x => x.self), mum = l.find(x => x.title === 'Мама'), kids = l.filter(x => x.title === 'Детство'); assert.equal(kids.length, 2); assert.deepEqual(kids.map(x => x.own).sort(), [me.id, mum.id].sort()); assert.equal((await call(k, 'diary_read', { title: 'Детство' })).pages[0].markdown, 'Текст мой\n\nТекст мой');
  assert.equal((await call(k, 'diary_read', { title: 'Мама' })).pages[0].chapters.length, 1); await call(k, 'diary_edit', { title: 'Мама', new_section: 'people', confirmed: true }); assert.equal((await pull(p)).pages.find(x => x.own === mum.id).section, 'people');
  const d = await call(k, 'diary_delete', { title: 'Мама' }); assert.deepEqual(d.with_chapters, ['Детство']); const x = await call(k, 'diary_delete', { title: 'Мама', confirmed: true }); assert.equal((await pull(p)).pages.filter(q => !q.gone).length, 2); await call(k, 'diary_undo', { action: x.action }); assert.equal((await pull(p)).pages.filter(q => !q.gone).length, 4);
});
t('личное: Claude не видит страницу, её главы и название в журнале без прямой просьбы', async () => {
  const { p, k } = await ready(), h = (await put(p, [item('people', 'Тайный Гость', { hidden: true }), item('people', 'Обычный', { links: [{ to: -1, kind: 'friend' }] })], 'Создано: Тайный Гость')).data; await put(p, [item('people', 'Глава тайного', { own: h.pages[0].id })], 'Глава тайного');
  const v = await call(k, 'diary_overview'); assert.equal(v.personal_hidden, 2); for (const [n, a] of [['diary_overview'], ['diary_links'], ['diary_history'], ['diary_search', { query: 'текст' }], ['diary_read', { title: 'Обычный' }]]) assert.doesNotMatch(JSON.stringify(await call(k, n, a)), /[Тт]айн/, n);
  assert.match((await call(k, 'diary_read', { title: 'Тайный Гость' })).error, /Личное/); assert.match((await call(k, 'diary_read', { id: h.pages[0].id })).error, /нет/); assert.equal((await call(k, 'diary_read', { title: 'Тайный Гость', personal: true })).pages[0].personal, true); assert.equal((await call(k, 'diary_search', { query: 'тайный', personal: true })).found, 2);
  const m = { title: 'Обычный', mark_personal: true }; assert.equal((await call(k, 'diary_edit', m)).status, 'needs_confirmation'); assert.equal((await call(k, 'diary_edit', { ...m, confirmed: true })).status, 'saved'); assert.equal((await call(k, 'diary_overview')).people.length, 0);
});
t('связи: обе страницы новые, в любом порядке', async () => {
  const { p, k } = await ready(), c = { create: 'family' }, r = await call(k, 'diary_link', LK(['Роза', 'мама', 'Алмаз', c], ['Сапар', 'папа', 'Роза', c], ['Алмаз', 'папа', 'Нур', c], ['Нур', 'друг', 'Бек', { create: 'people' }])); assert.equal(r.status, 'saved', JSON.stringify(r)); assert.equal(r.created.length, 5);
  const l = (await call(k, 'diary_links')).links.map(x => `${x.who} ${x.is} ${x.of}`).sort(); assert.deepEqual(l, ['Алмаз папа Нур', 'Нур друг Бек', 'Роза мама Алмаз', 'Сапар папа Роза']); assert.equal((await call(k, 'diary_read', { title: 'Сапар' })).pages[0].relatives.find(x => x.title === 'Нур').is, 'правнук');
  assert.equal((await call(k, 'diary_undo', { action: r.action })).status, 'undone'); assert.equal((await pull(p)).pages.filter(x => !x.gone).length, 0);
});

/* ── Хронология (5.9) ── */
const W = globalThis.DiaryDates;
test('даты из текста: день, месяц, год, период; похожее на дату не берём', () => {
  for (const [s, d, e = ''] of [['Родился: 14 мая 1996, Каракол', '1996-05-14'], ['в марте 2020 ушли', '2020-03'], ['Марат 1968', '1968'], ['2018 – сейчас', '2018', 'now'], ['с 2008 по 2015 учился', '2008', '2015'], ['1938–2015', '1938', '2015'], ['09.2018–06.2019', '2018-09', '2019-06'], ['2008-2015', '2008', '2015'], ['12.04.1996 г.', '1996-04-12'], ['1 сентября 2003 года', '2003-09-01'], ['2023-05-01', '2023-05-01'], ['с мая 2019 по настоящее время', '2019-05', 'now'], ['в 2008, кажется', '2008'], ['2015–2008', '2015'], ['маяк 2001', '2001'], ['14 мая 1996 и в 2020', '1996-05-14']]) assert.deepEqual(W.find(s), { d, e }, s);
  for (const s of ['купил за 2000 сом', '31.02.2020', 'дом № 1998', '+996 555 1998', 'код 20201', 'в 90-х', '14 мая', '1998,5', '', 'пробежал 2000 м²']) if (!/996/.test(s)) assert.equal(W.find(s), null, s);
  for (const [d, e, y] of [['2008', '', '2008'], ['2008-05', '', '05.2008'], ['2008-05-14', '', '14.05.2008'], ['2018-09', 'now', '09.2018 – сейчас'], ['2018-09-01', '2019-06-30', '09.2018–06.2019']]) { const { years } = W.set({ dates: {} }, 'page', { d, e }); assert.equal(years, y); assert.ok(years.length <= 20); assert.equal(W.find(years).d, d.slice(0, e ? 7 : 10)); }
});
const life = () => { const pg = (id, section, title, o = {}) => ({ id, section, title, day: null, note: '', names: [], body: '', years: '', sex: '', own: null, self: false, hidden: false, links: [], dates: {}, ...o }); return [
  pg(1, 'me', 'Обо мне', { self: true, sex: 'm', years: '1996', body: '- **Родился:** 14 мая 1996, Каракол\n- **Любит:** горы' }), pg(2, 'me', 'Школа', { own: 1, years: '2003–2014', body: 'В марте 2005 переехали. В 2010 г. Санжар сел рядом. Потом стало легче.' }), pg(3, 'family', 'Дед', { sex: 'm', years: '1938–2015', body: '## Истории\n**Мост.** Чинил трое суток.\nБыло это в мае 1968.\n**Старые часы.** Дата неизвестна.' }),
  pg(4, 'notes', 'Рецепт', { body: 'Рис с вечера', links: [{ to: 3, kind: 'about', word: '', since: '', note: '' }] }), pg(5, 'people', 'Санжар', { links: [{ to: 1, kind: 'friend', word: '', since: '2010', note: 'сосед по парте' }] }), pg(6, 'day', 'Поход', { day: '2024-06-15', body: '- Шли с [[Санжар|Санжаром]]\n## Планы\n- [ ] Море в 2025 году' }), pg(7, 'notes', 'План', { years: '2031', body: '' })]; };
test('хронология: что попадает на ленту, что без даты, отбор по человеку', () => {
  const P = life(), L = K.links(P), r = W.events(P, L, '2026-12-26'), see = l => l.map(x => `${x.d || '?'}${x.e ? '…' + x.e : ''} ${x.t}`);
  assert.deepEqual(see(r.on), ['1938 Родился Дед', '1968-05 Мост', '1996-05-14 Родился', '2003…2014 Школа', '2005-03 В марте 2005 переехали.', '2010 В 2010 г. Санжар сел рядом.', '2010 Санжар', '2015 Не стало: Дед', '2024-06-15 Поход']); assert.deepEqual(see(r.none), ['? Старые часы', '? Рецепт']);
  const of = (id, l) => l.filter(x => W.about(x, id, P, L)).map(x => x.t); assert.deepEqual(of(5, r.on), ['Санжар', 'Поход']); assert.deepEqual(of(3, r.none), ['Старые часы', 'Рецепт']); assert.ok(of(1, r.on).includes('Школа'));
  const old = r.none[0], fix = x => W.events(P.map(p => p.id === old.p ? { ...p, ...W.set(p, old.key, x) } : p), L, '2026-12-26'); assert.ok(see(fix({ d: '1970', e: '' }).on).includes('1970 Старые часы')); assert.deepEqual(see(fix(null).none), ['? Рецепт']); assert.deepEqual(W.reset({ dates: { born: null, page: null, 's:Мост': null } }), { 's:Мост': null });
});
t('поправки дат: хранятся со страницей, мусор не проходит, прежнее приложение их не стирает, отмена возвращает', async () => {
  const { p } = await ready(), get = async () => (await pull(p)).pages.find(x => !x.gone), dates = { 's:Мост': { d: '1968-05', e: '' }, page: null }, a = (await put(p, [item('notes', 'Раз', { dates })])).data; assert.deepEqual((await get()).dates, dates);
  const send = async o => { const x = await get(); return put(p, [{ id: x.id, base: x.rev, section: 'notes', day: null, title: 'Раз', note: '', names: [], body: 'текст', ...o }]); };
  for (const bad of ['x', [], { k: { d: '20' } }, { k: { d: '2020-13' } }, { k: { d: '2020', e: 'потом' } }, { k: 'x' }, { ['k'.repeat(81)]: null }]) assert.ok((await send({ dates: bad })).status >= 400, JSON.stringify(bad));
  await send({}); assert.deepEqual((await get()).dates, dates); const c = (await send({ dates: {} })).data; assert.deepEqual((await get()).dates, {}); await rpc(p.token, 'diary_undo', { p_id: c.id }); assert.deepEqual((await get()).dates, dates); assert.equal(a.ok, true);
});
t('хронология для Claude: по годам и о человеке, даты без даты, правка после «да», личное скрыто', async () => {
  const { p, k } = await ready(); await call(k, 'diary_write', { words: 'x', entries: [{ section: 'me', title: 'Обо мне', text: '- **Родился:** 14 мая 1996' }, { section: 'family', title: 'Дед', years: '1938–2015', text: '## Истории\n**Мост.** Чинил трое суток.\n\n**Часы.** Купил в 1970 году.' }, { section: 'notes', title: 'Рецепт', text: 'Рис с вечера' }] }); await call(k, 'diary_write', { words: 'x', entries: [{ section: 'me', title: 'Школа', years: '2003–2014', text: 'Кружок' }] }); await put(p, [item('people', 'Тайный Гость', { hidden: true, years: '1990' })]);
  const T1 = await call(k, 'diary_timeline'), what = r => r.events.map(x => x.what); assert.deepEqual(what(T1), ['Родился Дед', 'Часы', 'Родился', 'Школа', 'Не стало: Дед']); assert.equal(T1.undated_total, 2); assert.deepEqual(what(await call(k, 'diary_timeline', { from: '2010', to: '2010' })), ['Школа']); assert.deepEqual(what(await call(k, 'diary_timeline', { from: '1996-05', to: '1996-05' })), ['Родился']); assert.deepEqual(what(await call(k, 'diary_timeline', { from: '1996-06', to: '1996-12' })), []); assert.deepEqual(what(await call(k, 'diary_timeline', { about: 'Дед' })), ['Родился Дед', 'Часы', 'Не стало: Дед']);
  assert.ok(what(await call(k, 'diary_timeline', { personal: true })).includes('Родился Тайный Гость')); assert.match((await call(k, 'diary_timeline', { about: 'Тайный Гость' })).error, /Личное/); assert.match((await call(k, 'diary_timeline', { from: 'давно' })).error, /ГГГГ/);
  const no = (await call(k, 'diary_timeline', { undated: true })).undated, [bridge, rice] = ['Мост', 'Рецепт'].map(n => no.find(x => x.what === n)), set = (dates, o = {}) => call(k, 'diary_date', { words: 'x', dates, ...o }), at = (x, o) => ({ page: x.page, key: x.key, ...o });
  const r = await set([at(bridge, { date: '1968-05' }), at(rice, { not_needed: true })]); assert.equal(r.status, 'saved', JSON.stringify(r)); const now = await call(k, 'diary_timeline', { from: '1968', to: '1968' }); assert.deepEqual(what(now), ['Мост']); assert.equal(now.undated_total, 0);
  assert.equal((await set([at(bridge, { date: '1968-05' })])).status, 'nothing_new'); const y = [at(bridge, { date: '1969' })]; assert.equal((await set(y)).status, 'needs_confirmation'); assert.equal((await set(y, { confirmed: true })).status, 'saved'); assert.deepEqual(what(await call(k, 'diary_timeline', { from: '1969', to: '1969' })), ['Мост']);
  for (const [d, re] of [[at(bridge, { date: '2031' }), /не наступила/], [at(bridge, { date: '2020-02-31' }), /ГГГГ/], [at(bridge, { date: '1970', until: '1969' }), /раньше/], [{ page: bridge.page, key: 'нет', date: '1970' }, /нет/], [{ page: 99999999, key: 'page', date: '1970' }, /нет/]]) assert.match((await set([d])).error, re);
  assert.equal((await set([at(rice, { date: '2019', until: 'сейчас' })])).status, 'saved'); assert.equal((await pull(p)).pages.find(x => x.title === 'Рецепт').years, '2019 – сейчас'); assert.equal((await pull(p)).pages.find(x => x.title === 'Дед').body.includes('1969'), false);
});

/* ── Работа и задачи (7.0) ── */
const job = async (k, title = 'Кофейня', o = {}) => (await call(k, 'diary_write', { words: 'Работаю там', entries: [{ section: 'work', title, about: 'Управляющий', text: 'Работаю с марта.', ...o }] })).pages[0].id;
const task = (p, x, o = {}) => rpc(p.token, 'diary_task_save', { p_task: x, ...o }), bells = p => { const r = S.sql(`select coalesce(json_agg(json_build_object('key', r.key, 'at', to_char(r.due_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD HH24:MI'), 'text', r.text) order by r.key), '[]') from private.reminders r join public.players p on p.id = r.player_id where p.login = '${p.login}' and r.app = 'diary'`); return JSON.parse(r); };
const mine = async p => (await rpc(p.token, 'diary_task_list', {})).data.tasks;

t('работа: страница, записи по дням с одинаковыми названиями, поиск, лента, перенос запрещён', async () => {
  const { p, k } = await ready(), id = await job(k), add = (o, e = {}) => call(k, 'diary_write', { words: 'Рассказал: ' + JSON.stringify(o), entries: [{ section: 'work', job: 'кофейня', title: 'Планёрка', text: 'Обсудили зерно.', ...o }], ...e });
  const a = await add({ topic: 'Поставщики', day: '2026-12-24' }); assert.equal(a.status, 'saved', JSON.stringify(a)); assert.equal((await add({ text: 'Обсудили смены.' })).pages[0].created, true); assert.equal((await add({ day: '2026-12-24', text: 'И меню.' })).pages[0].created, false);
  const all = (await rpc(p.token, 'diary_pull', { p_v: 2 })).data.pages, notes = all.filter(x => x.own === id); assert.deepEqual(notes.map(x => [x.title, x.work.on, x.note]).sort(), [['Планёрка', '2026-12-24', 'Поставщики'], ['Планёрка', '2026-12-25', '']]); assert.match(notes.find(x => x.work.on === '2026-12-24').body, /зерно[^]*меню/);
  assert.match((await add({ job: 'Нет такой' })).error, /Есть: Кофейня/); assert.match((await add({ day: '24.12' })).error, /ГГГГ/); assert.deepEqual((await call(k, 'diary_search', { query: 'зерно', from: '2026-12-24', to: '2026-12-24' })).pages.map(x => [x.job, x.work_day]), [[id, '2026-12-24']]);
  assert.deepEqual((await call(k, 'diary_timeline', { section: 'work' })).events.map(x => [x.date, x.from]), [['2026-12-24', 'Кофейня'], ['2026-12-25', 'Кофейня']]); assert.deepEqual((await call(k, 'diary_read', { id })).pages[0].notes.map(x => x.day), ['2026-12-25', '2026-12-24']);
  assert.equal((await call(k, 'diary_overview')).work[0].last_notes.length, 2); assert.match((await call(k, 'diary_edit', { id, new_section: 'notes' })).error, /не переносят/); assert.match((await call(k, 'diary_edit', { id: notes[0].id, chapter_of: '' })).error, /Главой/);
  assert.equal((await call(k, 'diary_edit', { id: notes[0].id, new_day: '2026-12-20', confirmed: true })).status, 'saved'); assert.equal((await rpc(p.token, 'diary_pull', { p_v: 2 })).data.pages.find(x => x.id === notes[0].id).work.on, '2026-12-20');
  // и напрямую в базу: раздел не сменить, чужого хозяина не поставить, цвет — только из набора
  const J = all.find(x => x.id === id), put = o => rpc(p.token, 'diary_commit', { p_items: [{ id, base: J.rev, title: 'Кофейня', body: '', section: 'work', ...o }], p_note: 'x' }); assert.ok((await put({ section: 'notes' })).status >= 400); assert.ok((await put({ own: notes[0].id })).status >= 400);
  assert.ok((await rpc(p.token, 'diary_commit', { p_items: [{ section: 'work', title: 'Запись', own: 99999999 }], p_note: '' })).status >= 400); assert.equal((await put({ work: { color: 'red', x: 1 } })).data.ok, true); assert.deepEqual((await rpc(p.token, 'diary_pull', { p_v: 2 })).data.pages.find(x => x.id === id).work, {});
});
t('работа: приложение из старого кэша её не получает и испортить не может', async () => {
  const { p, k } = await ready(); const id = await job(k); await call(k, 'diary_write', day('- День')); const old = await pull(p); assert.deepEqual(old.pages.filter(x => !x.gone).map(x => x.section), ['day']); assert.deepEqual(old.pages.find(x => x.id === id), { id, gone: true });
  assert.equal((await rpc(p.token, 'diary_commit', { p_items: [{ section: 'notes', title: 'кофейня', body: '' }], p_note: '' })).data.ok, true, 'место или заметка могут называться так же'); assert.equal((await rpc(p.token, 'diary_commit', { p_items: [{ section: 'work', title: 'кофейня', body: '' }], p_note: '' })).data.taken, true); assert.ok((await rpc(p.token, 'diary_commit', { p_items: [{ id, base: 1, section: 'notes', title: 'Кофейня', body: '' }], p_note: '' })).status >= 400);
});
t('удаление работы: записи и задачи уходят и возвращаются вместе с ней', async () => {
  const { p, k } = await ready(), id = await job(k); for (let i = 1; i < 4; i++) await call(k, 'diary_write', { words: 'x' + i, entries: [{ section: 'work', job: 'Кофейня', title: 'Запись ' + i, text: 'Текст' }] }); await task(p, { title: 'Заказ', page: id, day: '2030-05-10', remind: 'morn' }); assert.equal(bells(p).length, 1);
  const ask = await call(k, 'diary_delete', { id }); assert.deepEqual([ask.status, ask.with_notes, ask.with_tasks], ['needs_confirmation', 3, 1]); const del = await call(k, 'diary_delete', { id, confirmed: true }); assert.equal(del.status, 'saved'); const live = async () => (await rpc(p.token, 'diary_pull', { p_v: 2 })).data.pages.filter(x => !x.gone).length;
  assert.equal(await live(), 0); assert.equal(bells(p).length, 0); assert.equal((await call(k, 'diary_task_list')).found, 0); assert.equal((await call(k, 'diary_undo', { action: del.action })).status, 'undone'); assert.equal(await live(), 4); assert.equal(bells(p).length, 1); assert.equal((await call(k, 'diary_task_list')).found, 1);
});
t('задачи: создать, исправить, отметить, удалить, отменить; повтор и устаревшая версия', async () => {
  const { p } = await ready(), a = (await task(p, { title: '  Заказать \n зерно ', note: 'Пять кило', day: '2030-05-10', time: '15:00', remind: 'hour' }, { p_req: 'r1' })).data, id = a.task.id; assert.equal(a.ok, true, JSON.stringify(a)); assert.deepEqual([a.task.title, a.task.day, a.task.time, a.task.bell, a.task.status, a.task.rev], ['Заказать зерно', '2030-05-10', '15:00', '2030-05-10T14:00', 'new', 1]);
  assert.equal((await task(p, { title: 'Заказать зерно' }, { p_req: 'r1' })).data.again, true); assert.equal((await mine(p)).length, 1);
  const b = (await task(p, { id, base: 1, title: 'Заказать зерно у Бека' })).data; assert.deepEqual([b.task.time, b.task.note, b.task.bell], ['15:00', 'Пять кило', '2030-05-10T14:00']); assert.equal((await task(p, { id, base: 1, title: 'Старое' })).data.ok, false);
  const done = (await rpc(p.token, 'diary_task_status', { p_id: id, p_base: 2, p_status: 'done' })).data; assert.equal(done.task.status, 'done'); assert.match(done.task.done, /^\d{4}-/); assert.equal((await rpc(p.token, 'diary_undo', { p_id: b.id })).status >= 400, true); assert.deepEqual((await rpc(p.token, 'diary_undo', { p_id: done.id })).data.tasks, 1);
  let now = (await mine(p))[0]; assert.deepEqual([now.status, now.done, now.rev], ['new', null, 4]); assert.equal((await rpc(p.token, 'diary_undo', { p_id: b.id })).status, 200); now = (await mine(p))[0]; assert.equal(now.title, 'Заказать зерно');
  const del = (await rpc(p.token, 'diary_task_delete', { p_id: id, p_base: now.rev })).data; assert.deepEqual(await mine(p), [{ id, gone: true }]); assert.equal(bells(p).length, 0); await rpc(p.token, 'diary_undo', { p_id: del.id }); assert.equal((await mine(p))[0].title, 'Заказать зерно'); assert.equal(bells(p).length, 1);
  const log = (await rpc(p.token, 'diary_log', {})).data; assert.ok(log.some(x => x.note === 'Новая задача: Заказать зерно' && x.tasks[0].id === id)); await rpc(p.token, 'diary_commit', { p_items: [{ section: 'day', day: '2026-12-25', body: 'x' }], p_note: 'x' }); assert.ok((await rpc(p.token, 'diary_log', {})).data.length > log.length, 'запись страницы журнал задач не стирает');
  for (const x of [{ title: '' }, { title: 'x', day: '2030-02-30' }, { title: 'x', day: '10.05.2030' }, { title: 'x', status: 'later' }, { title: 'x', remind: 'often', day: '2030-01-01' }, { title: 'x', page: 99999999 }, { title: 'x', day: '2030-01-01', time: '25:00' }]) assert.ok((await task(p, x)).status >= 400, JSON.stringify(x));
  const since = (await rpc(p.token, 'diary_task_list', {})).data.seq; await task(p, { title: 'Вторая' }); const next = (await rpc(p.token, 'diary_task_list', { p_since: since })).data; assert.deepEqual(next.tasks.map(x => x.title), ['Вторая']); assert.equal((await rpc(p.token, 'diary_pull', { p_v: 2 })).data.tasks, next.seq);
});
t('напоминания: за час, в 9:00, своё время; готовое, удалённое, прошедшее и личное не напоминаем', async () => {
  const { p, k } = await ready(), id = await job(k), one = async x => { const r = (await task(p, x)).data; assert.ok(r.ok, JSON.stringify(r)); const b = bells(p).find(y => y.key === 'task:' + r.task.id); return [r.task, b]; };
  let [a, b] = await one({ title: 'Оплатить аренду', note: 'Секретная подробность', page: id, day: '2030-05-10', time: '18:00', remind: 'hour' }); assert.deepEqual([b.at, b.text], ['2030-05-10 17:00', 'Оплатить аренду\nСрок: 10 мая, 18:00']);
  [, b] = await one({ title: 'Обновить меню', day: '2030-05-10', remind: 'morn' }); assert.deepEqual([b.at, b.text], ['2030-05-10 09:00', 'Обновить меню\nСрок: 10 мая']); [, b] = await one({ title: 'Без часа', day: '2030-05-10', remind: 'hour' }); assert.equal(b.at, '2030-05-10 09:00'); [, b] = await one({ title: 'Позвонить', remind: 'own', bell: '2030-05-09T20:15' }); assert.deepEqual([b.at, b.text], ['2030-05-09 20:15', 'Позвонить']);
  [, b] = await one({ title: 'Не просил', day: '2030-05-10' }); assert.equal(b, undefined); [, b] = await one({ title: 'Уже было', day: '2024-05-10', remind: 'morn' }); assert.equal(b, undefined); const at = t => bells(p).find(x => x.key === 'task:' + t.id);
  let r = (await task(p, { id: a.id, base: a.rev, time: '20:00' })).data; assert.equal(at(a).at, '2030-05-10 19:00', 'сдвинули срок — сдвинулось и напоминание'); r = (await rpc(p.token, 'diary_task_status', { p_id: a.id, p_base: r.task.rev, p_status: 'done' })).data; assert.equal(at(a), undefined); r = (await rpc(p.token, 'diary_task_status', { p_id: a.id, p_base: r.task.rev, p_status: 'doing' })).data; assert.ok(at(a));
  // «Личное»: напоминание убирается, новое не ставится, в журнале Claude названия нет; снова видно — возвращается
  const hide = async on => { const x = (await rpc(p.token, 'diary_pull', { p_v: 2 })).data.pages.find(y => y.id === id); assert.equal((await rpc(p.token, 'diary_commit', { p_items: [{ id, base: x.rev, section: 'work', title: x.title, body: x.body, hidden: on }], p_note: 'Личное' })).data.ok, true); };
  await hide(true); assert.equal(at(a), undefined); const [s, sb] = await one({ title: 'Тайная встреча', page: id, day: '2030-05-11', remind: 'morn' }); assert.equal(sb, undefined); assert.equal((await call(k, 'diary_task_list', { query: 'тайная' })).found, 0); assert.match((await call(k, 'diary_task_done', { id: s.id })).error, /нет/); assert.equal(JSON.stringify(await call(k, 'diary_history')).includes('Тайная'), false); assert.equal(JSON.stringify((await rpc(null, 'diary_log', { p_token: k })).data).includes('Тайная'), false);
  assert.equal((await call(k, 'diary_task_list', { query: 'тайная', personal: true })).found, 1); assert.equal((await call(k, 'diary_overview')).tasks.open, 5); await hide(false); assert.ok(at(a) && at(s));
  // ждущее отправки не теряется, когда страницу работы меняют уже после срока
  S.sql(`update private.diary_tasks set remind_at = now() - interval '1 minute' where id = ${a.id}; update private.reminders set due_at = (select remind_at from private.diary_tasks where id = ${a.id}) where key = 'task:${a.id}'`); const x = (await mine(p)).find(y => y.id === a.id); await task(p, { id: a.id, base: x.rev, note: 'ещё' }); assert.ok(at(a));
});
t('задачи закрыты: гость, чужой игрок и администратор их не видят и не меняют', async () => {
  const { p, k } = await ready(), id = await job(k), a = (await task(p, { title: 'Моё дело', page: id })).data, boss = await player(true), other = await ready(), T1 = a.task.id;
  const tries = [['diary_task_list', {}], ['diary_task_save', { p_task: { title: 'x' } }], ['diary_task_status', { p_id: T1, p_base: 1, p_status: 'done' }], ['diary_task_delete', { p_id: T1, p_base: 1 }]];
  for (const [fn, x] of tries) { assert.ok((await rpc(null, fn, x)).status >= 400, 'гость ' + fn); for (const tok of ['kua_' + '0'.repeat(64), '', 'x']) assert.ok((await rpc(null, fn, { ...x, p_token: tok })).status >= 400, fn); }
  for (const q of [boss, other.p]) { assert.deepEqual(await mine(q), []); assert.equal((await rpc(q.token, 'diary_task_status', { p_id: T1, p_base: 1, p_status: 'done' })).data.ok, false); assert.equal((await rpc(q.token, 'diary_task_delete', { p_id: T1, p_base: 1 })).data.ok, false); assert.equal((await task(q, { id: T1, base: 1, title: 'чужое' })).data.ok, false); assert.ok((await task(q, { title: 'x', page: id })).status >= 400); assert.ok((await rpc(q.token, 'diary_undo', { p_id: a.id })).status >= 400); }
  assert.equal((await call(other.k, 'diary_task_list')).found, 0); assert.match((await call(other.k, 'diary_task_done', { id: T1 })).error, /нет/); for (const tb of ['diary_tasks', 'diary_task_versions', 'reminders']) for (const tok of [p.token, boss.token]) assert.ok((await http('/rest/v1/' + tb, {}, tok)).status >= 400);
  assert.deepEqual((await mine(p)).map(x => [x.title, x.rev]), [['Моё дело', 1]]);
});
t('задачи для Claude: новые сразу, правка и удаление — после «да», отметка сразу', async () => {
  const { p, k } = await ready(); await job(k); const put = a => call(k, 'diary_task_save', { words: 'сказано', ...a }), one = await put({ title: 'Заказать зерно', job: 'Кофейня', day: '2026-12-25', time: '15:00', remind: 'hour' }), id = one.task.id; assert.equal(one.status, 'saved', JSON.stringify(one)); assert.deepEqual([one.task.job, one.task.remind_at, one.task.weekday], ['Кофейня', '2026-12-25 14:00', 'пятница']);
  assert.equal((await put({ title: 'Заказать зерно', job: 'Кофейня', day: '2026-12-25', time: '15:00', remind: 'hour' })).status, 'already_saved'); await put({ title: 'Старое', day: '2026-12-20' }); await put({ title: 'Когда-нибудь' }); const see = async (when, o = {}) => (await call(k, 'diary_task_list', { when, ...o })).tasks.map(x => x.title);
  assert.deepEqual(await see('today'), ['Заказать зерно']); assert.deepEqual(await see('overdue'), ['Старое']); assert.deepEqual(await see('no_date'), ['Когда-нибудь']); assert.deepEqual(await see('open'), ['Старое', 'Заказать зерно', 'Когда-нибудь']); assert.deepEqual(await see('all', { job: 'кофейня' }), ['Заказать зерно']); assert.deepEqual(await see('all', { query: 'зерна' }), ['Заказать зерно']);
  const q = await put({ id, day: '2026-12-26' }); assert.equal(q.status, 'needs_confirmation'); assert.deepEqual(q.changes.day, { was: '2026-12-25', now: '2026-12-26' }); assert.equal((await mine(p)).find(x => x.id === id).day, '2026-12-25'); const e = await put({ id, day: '2026-12-26', confirmed: true }); assert.deepEqual([e.task.day, e.task.remind_at], ['2026-12-26', '2026-12-26 14:00']);
  assert.equal((await call(k, 'diary_task_done', { id })).task.status, 'done'); assert.equal((await call(k, 'diary_task_done', { id })).status, 'nothing_new'); assert.deepEqual(await see('done'), ['Заказать зерно']); assert.equal((await call(k, 'diary_task_delete', { id })).status, 'needs_confirmation'); const del = await call(k, 'diary_task_delete', { id, confirmed: true }); assert.equal(del.status, 'saved'); assert.deepEqual(await see('done'), []); assert.equal((await call(k, 'diary_undo', { action: del.action })).tasks, 1); assert.deepEqual(await see('done'), ['Заказать зерно']);
  for (const [x, re] of [[{}, /названи/], [{ title: 'x', day: 'завтра' }, /ГГГГ/], [{ title: 'x', day: '2026-12-26', time: '25:00' }, /ЧЧ/], [{ title: 'x', time: '10:00' }, /дня/], [{ title: 'x', remind: 'hour' }, /срока/], [{ title: 'x', day: '2026-12-26', remind: 'hour' }, /За час/], [{ title: 'x', remind: '2026-12-25 11:00' }, /прошло/], [{ title: 'x', job: 'Банк' }, /Есть: Кофейня/], [{ id: 1e9, title: 'x' }, /нет/], [{ id }, /Менять нечего/]]) assert.match((await put(x)).error, re, JSON.stringify(x));
});

/* ── Планы и задачи обо всём (7.1) ── */
const P = globalThis.DiaryPlans, FROM = '2026-12-25', pg = (id, section, title, o = {}) => ({ id, section, title, names: [], own: null, self: false, hidden: false, ...o });
test('планы: срок из слов', () => {
  for (const [s, d, h = ''] of [['Поехать к сестре 27 декабря', '2026-12-27'], ['В больницу понедельник 28 декабря в 10:00', '2026-12-28', '10:00'], ['5 января', '2027-01-05'], ['к 10.01', ''], ['отчёт 10.01.2027', '2027-01-10'], ['завтра в 3 часа', '2026-12-26', '15:00'], ['послезавтра в 7 вечера', '2026-12-27', '19:00'], ['через неделю', '2027-01-01'], ['через 2 месяца', '2027-02-25'], ['в пятницу', '2027-01-01'], ['в следующую среду', '2026-12-30'], ['до 28 числа', '2026-12-28'], ['сегодня', FROM],
    ['каждый понедельник', ''], ['31 февраля', ''], ['14 мая 1996 было', ''], ['отдать 5.12 сом', ''], ['в 18:00', '']]) assert.deepEqual(P.due(s, FROM), { day: d, time: h }, s);
  assert.equal(P.due('завтра', '1996-05-14').day, '', 'день из далёкого прошлого срока не даёт');
});
test('планы: о ком, квадратики, странные строки', () => {
  const L = [pg(1, 'me', 'Я', { self: true }), pg(2, 'family', 'Айгуль'), pg(3, 'people', 'Тимур Асанов'), pg(4, 'places', 'Политех'), pg(5, 'people', 'Тайный', { hidden: true }), pg(6, 'people', 'Детство', { own: 5 }), pg(7, 'work', 'Кофейня')], kin = new Map([[2, 'сестра']]), who = s => P.who(s, L, kin);
  assert.deepEqual(who('К сестре на день рождения'), [2]); assert.deepEqual(who('Позвонить Тимуру'), [3]); assert.deepEqual(who('[[Политех]]: забрать диплом с [[Тимур Асанов|Тимуром]]').sort(), [3, 4]); assert.deepEqual(who('В [[Кофейня]] с [[Никто]]'), []);
  assert.deepEqual(who('Позвонить Тайному'), [], 'личного человека по имени не узнаём'); assert.deepEqual(who('Позвонить [[Тайный|ему]]'), [5]); assert.deepEqual(who('Дописать [[Детство]]'), [5], 'глава — о её хозяине');
  assert.equal(P.tidy('## Планы\n- старое', '## События\n- было\n## Планы\n- старое\n- новое\n- [x] готово'), '## События\n- было\n## Планы\n- старое\n- [ ] новое\n- [x] готово');
  assert.deepEqual(P.lines('- [ ] **\n- [ ] .\n- [ ]\n* [X] Дело\n- [ ] Дело').map(x => [x.line, x.done]), [['Дело', true]]); const long = P.make('я' + '😀'.repeat(300), FROM, L, kin).title; assert.equal([...long].length, 200); assert.ok(long.isWellFormed());
});
test('планы: что делать с задачами после правки текста', () => {
  const T1 = { id: 7, src: 1, line: 'Позвонить в банк 27 декабря', title: 'Позвонить в банк', day: '2027-02-01', time: null, status: 'new', remind: 'morn', refs: [9] }, ops = (a, b, l = [T1]) => P.ops(a, b, FROM, l, [pg(2, 'people', 'Тимур')], new Map()), was = '- [ ] ' + T1.line;
  assert.deepEqual(ops(was, was + '\nещё текст'), []); assert.deepEqual(ops(was, was.replace('[ ]', '[x]')), [{ id: 7, status: 'done' }]); assert.deepEqual(ops(was, ''), [{ id: 7, gone: true }]); assert.deepEqual(ops('', '- [x] Уже сделал'), []);
  assert.deepEqual(ops(was, '- [ ] Позвонить в банк утром 27 декабря'), [{ id: 7, line: 'Позвонить в банк утром 27 декабря', title: 'Позвонить в банк утром 27 декабря' }], 'срок, перенесённый вручную, не трогаем'); assert.deepEqual(ops(was, was.replace('27', '28')).map(x => [x.id, x.day]), [[7, '2026-12-28']]);
  assert.deepEqual(ops(was, was + ' с Тимуром')[0].refs, [9, 2], 'люди, добавленные в задаче, остаются'); assert.deepEqual(ops(was, was.replace('27', '28'), []), [], 'удалённая задача от правки строки не возвращается'); assert.equal(ops('', '- [ ] Новое дело 5 января')[0].remind, 'morn');
});

const plan = (k, text, o) => call(k, 'diary_write', day('## Планы\n' + text, o)), body = async p => (await pull(p)).pages.find(x => x.day && !x.gone)?.body, alive = async p => (await mine(p)).filter(x => !x.gone), edit = (k, was, now, o = {}) => call(k, 'diary_edit', { day: FROM, replace: was, with: now, confirmed: true, ...o });
t('планы через Claude: создание, повтор, правка, удаление строки и дня, одна отмена', async () => {
  const { p, k } = await ready(); await call(k, 'diary_write', { words: 'x', entries: [{ section: 'family', title: 'Айгуль', text: '- Сестра' }] }); const text = '- Поехать к [[Айгуль|Айгуль]] 10 мая 2030\n- [ ] Купить чай', a = await plan(k, text);
  assert.equal(a.status, 'saved', JSON.stringify(a)); assert.deepEqual(a.tasks, [{ task: 'Поехать к Айгуль 10 мая 2030', is: 'новая', day: '2030-05-10', about: ['Айгуль'] }, { task: 'Купить чай', is: 'новая' }]); assert.equal(await body(p), '## Планы\n- [ ] Поехать к [[Айгуль|Айгуль]] 10 мая 2030\n- [ ] Купить чай');
  assert.deepEqual(bells(p).map(b => b.at), ['2030-05-10 09:00']); assert.equal((await plan(k, text)).status, 'already_saved'); const twice = await call(k, 'diary_write', { ...day('## Планы\n' + text), words: 'повторил другими словами' }); assert.equal(twice.tasks, undefined); assert.equal((await alive(p)).length, 2);
  const see = (await call(k, 'diary_task_list', { about: 'Айгуль' })).tasks; assert.deepEqual([see.length, see[0].about, see[0].from_day, see[0].remind_at], [1, ['Айгуль'], FROM, '2030-05-10 09:00']); assert.equal((await call(k, 'diary_overview')).tasks.open, 2);
  // правка: сначала показать, потом записать; срок, перенесённый в задаче, опечатка не сбивает
  const q = await edit(k, '10 мая 2030', '11 мая 2030', { confirmed: false }); assert.equal(q.status, 'needs_confirmation'); assert.deepEqual([q.tasks[0].is, q.tasks[0].day, q.tasks[0].was_day], ['изменена', '2030-05-11', '2030-05-10']); assert.equal((await alive(p)).find(x => x.day).day, '2030-05-10');
  const e = await edit(k, '10 мая 2030', '11 мая 2030'); assert.equal(e.tasks[0].is, 'изменена'); assert.equal(bells(p)[0].at, '2030-05-11 09:00'); const tea = (await alive(p)).find(x => x.title === 'Купить чай'); await task(p, { id: tea.id, base: tea.rev, day: '2030-06-01' });
  await edit(k, 'Купить чай', 'Купить зелёный чай'); let now = (await alive(p)).find(x => x.id === tea.id); assert.deepEqual([now.title, now.day], ['Купить зелёный чай', '2030-06-01']);
  const cut = await edit(k, '\n- [ ] Купить зелёный чай', ''); assert.deepEqual(cut.tasks.map(x => [x.task, x.is]), [['Купить зелёный чай', 'удалена']]); assert.equal((await alive(p)).length, 1); assert.equal((await call(k, 'diary_undo', { action: cut.action })).tasks, 1); assert.match(await body(p), /зелёный/); assert.equal((await alive(p)).length, 2);
  const ask = await call(k, 'diary_delete', { day: FROM }); assert.deepEqual(ask.tasks.map(x => x.is), ['удалена', 'удалена']); const del = await call(k, 'diary_delete', { day: FROM, confirmed: true }); assert.equal(del.tasks.length, 2); assert.equal((await alive(p)).length, 0); assert.equal(bells(p).length, 0);
  assert.equal((await call(k, 'diary_undo', { action: del.action })).status, 'undone'); assert.equal((await alive(p)).length, 2); assert.equal(bells(p).length, 1); assert.match(await body(p), /зелёный/);
});
t('планы: отметка в задаче и галочка в тексте — одно и то же', async () => {
  const { p, k } = await ready(); await plan(k, '- [ ] Полить цветы\n- [ ] Полить цветы у соседа'); const [a] = await alive(p), d = await call(k, 'diary_task_done', { id: a.id }); assert.equal(await body(p), '## Планы\n- [x] Полить цветы\n- [ ] Полить цветы у соседа');
  assert.equal((await call(k, 'diary_undo', { action: d.action })).status, 'undone'); assert.equal(await body(p), '## Планы\n- [ ] Полить цветы\n- [ ] Полить цветы у соседа'); assert.equal((await alive(p))[0].status, 'new');
  const e = await edit(k, '- [ ] Полить цветы у', '- [x] Полить цветы у'); assert.deepEqual(e.tasks.map(x => [x.task, x.is]), [['Полить цветы у соседа', 'готова']]); assert.equal((await alive(p)).filter(x => x.status === 'done').length, 1); const u = await edit(k, '- [x]', '- [ ]'); assert.equal(u.tasks[0].is, 'снова открыта');
  const s = (await rpc(p.token, 'diary_task_status', { p_id: a.id, p_base: 3, p_status: 'doing' })).data; assert.equal(s.ok, true); assert.doesNotMatch(await body(p), /\[x\]/); await call(k, 'diary_task_delete', { id: a.id, confirmed: true }); assert.match(await body(p), /Полить цветы\n/, 'удаление задачи текст не меняет');
  await edit(k, '- [ ] Полить цветы\n', '- [ ] Полить все цветы\n'); assert.equal((await alive(p)).length, 1, 'удалённая задача сама не возвращается');
});
t('планы с сайта: diary_commit с plans, чужие задачи, старое приложение', async () => {
  const { p } = await ready(), other = await player(), alien = (await task(other, { title: 'Чужая' })).data.task.id, base = { section: 'day', day: FROM, title: '', body: '- [ ] Дело' }, one = { line: 'Дело', title: 'Дело', day: '2030-05-10', time: '', remind: 'morn', refs: [] };
  const a = (await put(p, [{ ...base, plans: [one, one] }])).data, id = a.pages[0].id; assert.equal(a.plans, 1); let [x] = await alive(p); assert.deepEqual([x.src, x.line, x.day, x.remind, x.hidden], [id, 'Дело', '2030-05-10', 'morn', false]);
  const b = (await put(p, [{ ...base, id, base: 1, body: '- [ ] Другое', plans: [{ id: alien, gone: true }, { id: x.id, line: 'Другое', title: 'Другое' }, { id: x.id, gone: true }] }])).data; assert.equal(b.plans, 1); [x] = await alive(p); assert.deepEqual([x.title, x.line, x.day], ['Другое', 'Другое', '2030-05-10']); assert.equal((await alive(other)).length, 1);
  await rpc(p.token, 'diary_undo', { p_id: b.id }); [x] = await alive(p); assert.deepEqual([x.title, x.line, await body(p)], ['Дело', 'Дело', '- [ ] Дело']);
  const who = (await put(p, [item('people', 'Азат')])).data.pages[0].id; x = (await task(p, { id: x.id, base: x.rev, refs: [who] })).data.task; x = (await task(p, { id: x.id, base: x.rev, title: 'Из старого кэша' })).data.task; assert.deepEqual([x.refs, x.src, x.line], [[who], id, 'Дело']);
  const rev = (await pull(p)).pages.find(y => y.id === id).rev; assert.equal((await put(p, [{ ...base, id, base: rev, body: 'без планов' }])).data.ok, true); assert.deepEqual((await alive(p)).map(y => [y.title, y.refs]), [['Из старого кэша', [who]]]); assert.equal((await put(p, [item('notes', 'Не день', { plans: [one] })])).data.plans, 0);
  assert.ok((await put(p, [{ ...base, id, base: rev + 1, plans: [{ ...one, line: 'Ещё', day: 'завтра' }] }])).status >= 400); assert.equal((await pull(p)).pages.find(y => y.id === id).body, 'без планов', 'плохая задача не оставляет половину записи');
});
t('о ком задача: свои страницы, не больше десяти, имена для Claude', async () => {
  const { p, k } = await ready(), other = await player(), alien = (await put(other, [item('people', 'Чужой')])).data.pages[0].id, J = await job(k), ids = (await put(p, Array.from({ length: 11 }, (_, i) => item('people', 'Гость ' + (i + 1))))).data.pages.map(x => x.id), me = (await put(p, [item('me', 'Обо мне', { self: true })])).data.pages[0].id, ch = (await put(p, [item('people', 'Глава', { own: ids[0] })])).data.pages[0].id;
  let x = (await task(p, { title: 'Встреча', refs: [ids[1], alien, 99999999, J, ch, ids[0], ids[1], me] })).data.task; assert.deepEqual(x.refs, [ids[1], ids[0], me]); assert.equal((await task(p, { title: 'Все', refs: ids })).data.task.refs.length, 10);
  const save = a => call(k, 'diary_task_save', { words: 'x', ...a }), n = await save({ title: 'Подарок', about: ['Гость 1', 'я'] }); assert.deepEqual(n.task.about, ['Гость 1', 'Обо мне'], JSON.stringify(n)); const id = n.task.id;
  for (const [about, re] of [[['Никто'], /нет/], [['Кофейня'], /job/], [['Глава'], /глава/], [Array.from({ length: 11 }, (_, i) => 'Гость ' + (i + 1)), /десяти/]]) assert.match((await save({ title: 'x', about })).error, re);
  const q = await save({ id, about: ['Гость 2'] }); assert.deepEqual(q.changes, { about: { was: ['Гость 1', 'Обо мне'], now: ['Гость 2'] } }); assert.match((await save({ id, about: ['я', 'Гость 1'] })).error, /Менять нечего/); assert.equal((await save({ id, about: [], confirmed: true })).task.about, undefined);
  assert.deepEqual((await call(k, 'diary_task_list', { about: 'Гость 11' })).found, 0); assert.deepEqual((await call(k, 'diary_task_list', { about: 'я' })).tasks.map(y => y.title), ['Встреча']); assert.match((await call(k, 'diary_task_list', { about: 'Никто' })).error, /нет/);
});
t('личное в планах: задача скрыта от Claude, напоминания нет; отметку сняли — всё возвращается', async () => {
  const { p, k } = await ready(), id = (await put(p, [item('people', 'Рустам Тайнов')])).data.pages[0].id, set = async o => { const x = (await pull(p)).pages.find(y => y.id === id); assert.equal((await put(p, [{ ...x, base: x.rev, ...o }], 'Правка')).data.ok, true); }, a = await plan(k, '- [ ] Встретить Рустама 10 мая 2030');
  assert.deepEqual(a.tasks[0].about, ['Рустам Тайнов']); assert.equal(bells(p).length, 1); const seq = (await rpc(p.token, 'diary_task_list', {})).data.seq; await set({ hidden: true }); assert.equal(bells(p).length, 0); assert.equal((await call(k, 'diary_task_list')).found, 0); assert.equal((await rpc(p.token, 'diary_task_list', { p_since: seq })).data.tasks[0].hidden, true, 'сайт узнаёт, что задача стала личной');
  assert.equal((await call(k, 'diary_task_list', { personal: true })).found, 1); await set({ hidden: false }); assert.equal(bells(p).length, 1); assert.equal((await call(k, 'diary_task_list')).found, 1); await set({ hidden: true });
  // по имени личного не узнаём, а прямая ссылка делает личной и задачу: название не уйдёт в Telegram
  const r = await plan(k, '- [ ] Подарок 11 мая 2030 для [[Рустам Тайнов|него]]\n- [ ] Позвонить Рустаму'); assert.deepEqual(r.tasks, [{ task: 'Позвонить Рустаму', is: 'новая' }]); assert.equal(r.personal_tasks, 1); assert.equal(bells(p).length, 0); const gift = (await alive(p)).find(x => x.title.startsWith('Подарок')); assert.deepEqual([gift.refs, gift.hidden], [[id], true]); assert.equal((await call(k, 'diary_task_list')).found, 1);
  const e = await edit(k, 'Подарок 11', 'Подарок 12'); assert.deepEqual([e.tasks, e.personal_tasks], [undefined, 1]); assert.equal((await alive(p)).find(x => x.id === gift.id).day, '2030-05-12'); assert.doesNotMatch(JSON.stringify(await call(k, 'diary_history')), /Тайнов|Подарок/); assert.equal((await call(k, 'diary_delete', { day: FROM, personal: true })).tasks.length, 3);
  // страница стала главой личного человека — её задача тоже личная
  const own = (await put(p, [item('people', 'Хозяин', { hidden: true }), item('people', 'Поездки')])).data.pages, T2 = (await task(p, { title: 'Билеты', refs: [own[1].id], day: '2030-07-01', remind: 'morn' })).data.task; assert.equal(bells(p).length, 1); const y = (await pull(p)).pages.find(z => z.id === own[1].id); await put(p, [{ ...y, base: y.rev, own: own[0].id }]); assert.equal(bells(p).length, 0); assert.equal((await alive(p)).find(z => z.id === T2.id).hidden, true);
});
t('план со ссылкой на личную работу или её запись — тоже личный', async () => {
  const { p, k } = await ready(), W = (await put(p, [item('work', 'Тайная работа', { hidden: true }), item('work', 'Обычная работа')])).data.pages; await put(p, [item('work', 'Черновик сделки', { own: W[0].id, work: { on: FROM } })]);
  const r = await plan(k, '- [ ] Встреча 10 мая 2030 по [[Тайная работа|делу]]\n- [ ] Отчёт 11 мая 2030 про [[Черновик сделки]]\n- [ ] План 12 мая 2030 для [[Обычная работа|работы]]'); assert.equal(r.personal_tasks, 2); assert.equal(r.tasks.length, 1);
  assert.deepEqual((await alive(p)).map(x => [x.day, x.hidden, x.refs]).sort(), [['2030-05-10', true, [W[0].id]], ['2030-05-11', true, [W[0].id]], ['2030-05-12', false, []]]); assert.equal(bells(p).length, 1, 'название личного плана в Telegram не уйдёт');
});
t('прежние планы: один раз, без дублей, только для владельца', async () => {
  const { p, k } = await ready(), other = await ready(), boss = await player(true), src = (await put(p, [{ section: 'day', day: FROM, title: '', body: '- [ ] Раз\n- [ ] Два 10 мая 2030\n- [x] Три' }])).data.pages[0].id, L = (await pull(p)).pages, left = P.left(L, await alive(p), new Map()); assert.deepEqual(left.map(x => [x.src, x.from, x.title, x.day]), [[src, FROM, 'Раз', ''], [src, FROM, 'Два 10 мая 2030', '2030-05-10']]); assert.equal((await pull(p)).plans, false);
  for (const tok of [null, k]) assert.ok((await rpc(tok, 'diary_plans', { p_items: left })).status >= 400); assert.ok((await rpc(null, 'diary_plans', { p_items: left, p_token: k })).status >= 400); for (const q of [other.p, boss]) { assert.equal((await rpc(q.token, 'diary_plans', { p_items: left })).data.made, 0); assert.equal((await alive(q)).length, 0); } assert.equal((await alive(p)).length, 0); assert.equal((await pull(p)).plans, false);
  for (const bad of [null, {}, 'x', [{ ...left[0], day: 'завтра' }]]) assert.ok((await rpc(p.token, 'diary_plans', { p_items: bad })).status >= 400, JSON.stringify(bad)); assert.equal((await pull(p)).plans, false);
  const r = (await rpc(p.token, 'diary_plans', { p_items: [...left, left[0]] })).data; assert.equal(r.made, 2); assert.equal((await pull(p)).plans, true); assert.equal(bells(p).length, 1); const again = (await rpc(p.token, 'diary_plans', { p_items: left })).data; assert.deepEqual([again.made, again.id], [0, null]); assert.deepEqual(P.left(L, await alive(p), new Map()), []);
  assert.equal((await rpc(p.token, 'diary_undo', { p_id: r.id })).data.tasks, 2); assert.equal((await alive(p)).length, 0); const none = (await rpc(other.p.token, 'diary_plans', { p_items: [] })).data; assert.deepEqual([none.ok, none.made], [true, 0]); assert.equal((await pull(other.p)).plans, true); assert.ok((await http('/rest/v1/diary_state', {}, p.token)).status >= 400);
});

/* ── 7.3: быстрое добавление и свои списки ── */
test('быстрая строка: срок и время — из слов, а название остаётся чистым', () => {
  const q = (s, day = FROM, fix) => { const x = P.quick(s, FROM, day, fix); return [x.title, x.day, x.time, x.remind]; };      // 25.12.2026 — пятница
  for (const [s, ...want] of [
    ['Молоко', 'Молоко', FROM, '', 'none'], ['позвонить сестре завтра в 15:00', 'Позвонить сестре', '2026-12-26', '15:00', 'morn'], ['Позвонить завтра в 15', 'Позвонить', '2026-12-26', '15:00', 'morn'], ['завтра в 15 позвонить', 'Позвонить', '2026-12-26', '15:00', 'morn'],
    ['Позвонить в 18:30', 'Позвонить', FROM, '18:30', 'hour'], ['Записаться в бассейн 2 января', 'Записаться в бассейн', '2027-01-02', '', 'morn'], ['Врач 30.12 в 9.30', 'Врач', '2026-12-30', '09:30', 'morn'], ['Утро: завтра в 8 вечера кино', 'Утро: кино', '2026-12-26', '20:00', 'morn'],
    ['Отчёт за сегодня', 'Отчёт за сегодня', FROM, '', 'none'], ['завтра', 'Завтра', '2026-12-26', '', 'morn'], ['Поездка 5-6 января', 'Поездка 5-6 января', '2027-01-05', '', 'morn'], ['Купить в 5 магазинах', 'Купить в 5 магазинах', FROM, '', 'none'], ['купить 3 кг мяса', 'Купить 3 кг мяса', FROM, '', 'none'],
  ]) assert.deepEqual(q(s), want, s);
  assert.deepEqual(q('Позвонить завтра', '2026-12-30', true), ['Позвонить завтра', '2026-12-30', '', 'morn'], 'день кнопкой главнее слов'); assert.deepEqual(q('Когда-нибудь', ''), ['Когда-нибудь', '', '', 'none']);
});
t('списки: завести, переименовать, убрать, чужие недоступны, отмена возвращает список', async () => {
  const p = await player(), o = await player(), save = (u, id, title) => rpc(u.token, 'diary_list_save', { p_id: id, p_title: title }), a = (await save(p, null, '  Покупки  ')).data; assert.deepEqual((await pull(p)).lists, [{ id: a.id, title: 'Покупки', home: 'all' }]); assert.deepEqual((await pull(o)).lists, []);
  for (const [u, id, title, why] of [[p, null, 'покупки', /уже есть/], [p, null, '  ', /Напишите/], [p, null, 'я'.repeat(41), /длинное/], [o, a.id, 'Моё', /нет/]]) { const r = await save(u, id, title); assert.ok(r.status >= 400); assert.match(JSON.stringify(r.data), why); }
  assert.ok((await rpc(o.token, 'diary_list_drop', { p_id: a.id })).status >= 400); assert.ok((await rpc(null, 'diary_list_save', { p_id: null, p_title: 'Гость' })).status >= 400); assert.ok((await task(o, { title: 'В чужой', list: a.id })).status >= 400); assert.ok((await http('/rest/v1/diary_lists', {}, p.token)).status >= 400);
  const x = (await task(p, { title: 'Молоко', list: a.id })).data.task; assert.equal(x.list, a.id); const y = (await task(p, { id: x.id, base: x.rev, title: 'Кефир' })).data; assert.equal(y.task.list, a.id, 'прежнее приложение список не сбрасывает');
  const z = (await task(p, { id: x.id, base: y.task.rev, list: null })).data; assert.equal(z.task.list, null); await rpc(p.token, 'diary_undo', { p_id: z.id }); assert.equal((await alive(p))[0].list, a.id);
  assert.equal((await save(p, a.id, 'Рынок')).data.title, 'Рынок'); assert.equal((await rpc(p.token, 'diary_list_drop', { p_id: a.id })).data.tasks, 1); const l = await pull(p); assert.deepEqual(l.lists, []); assert.equal((await alive(p))[0].list, null);
  const b = (await save(p, null, 'Дом')).data, twice = await Promise.all([1, 2].map(() => task(p, { title: 'Один раз', list: b.id }, { p_req: 'quick-1' }))); assert.ok(twice.every(r => r.data.ok)); assert.equal((await alive(p)).filter(q => q.title === 'Один раз').length, 1, 'повтор запроса не создаёт вторую');
});
t('списки через Claude: по названию, новый — только по просьбе', async () => {
  const { p, k } = await ready(), save = o => call(k, 'diary_task_save', { words: 'x', ...o }); assert.match((await save({ title: 'Молоко', list: 'Покупки' })).error, /Списка «Покупки» нет.*new_list/); assert.equal((await alive(p)).length, 0); assert.deepEqual((await pull(p)).lists, []);
  const r = await save({ title: 'Молоко', list: 'Покупки', new_list: true }); assert.equal(r.status, 'saved', JSON.stringify(r)); assert.equal((await pull(p)).lists.length, 1); await save({ title: 'Хлеб', list: 'покупки', new_list: true }); assert.equal((await pull(p)).lists.length, 1); await save({ title: 'Позвонить' });
  const l = await call(k, 'diary_task_list', { list: 'Покупки' }); assert.deepEqual([l.found, l.lists, l.tasks[0].list], [2, ['Личные', 'Работа', 'Общее', 'Общее / Покупки'], 'Общее / Покупки']); assert.equal((await call(k, 'diary_task_list')).found, 3); assert.match((await call(k, 'diary_task_list', { list: 'Дом' })).error, /Есть: Личные, Работа, Общее, Общее \/ Покупки/);
  const id = l.tasks[0].id, ask = await save({ id, list: '' }); assert.notEqual(ask.status, 'saved'); assert.ok((await alive(p)).find(x => x.id === id).list); await save({ id, list: '', confirmed: true }); assert.equal((await alive(p)).find(x => x.id === id).list, null);
});

/* ── 7.6: основные списки и подсписки ── */
test('основной список задачи: подсписок, ручной выбор, работа, люди, остальное', () => {
  const pages = { 1: { section: 'work' }, 2: { section: 'people' }, 3: { section: 'family' }, 4: { section: 'me' }, 5: { section: 'places' } }, get = id => pages[id], L = [{ id: 7, title: 'Отчёты', home: 'work' }, { id: 8, title: 'Прежний' }], h = t => P.home(t, L, get);
  for (const [t, want] of [[{}, 'all'], [{ page: 1 }, 'work'], [{ refs: [2] }, 'me'], [{ refs: [3] }, 'me'], [{ refs: [4] }, 'me'], [{ refs: [5] }, 'all'], [{ refs: [5, 2] }, 'me'], [{ page: 1, refs: [2] }, 'work'], [{ refs: [1, 2] }, 'work'], [{ refs: [99] }, 'all'],
    [{ page: 1, home: 'me' }, 'me'], [{ refs: [2], home: 'all' }, 'all'], [{ list: 7, home: 'me' }, 'work'], [{ list: 8, page: 1 }, 'all'], [{ list: 99, page: 1 }, 'work']]) assert.equal(h(t), want, JSON.stringify(t));
  assert.deepEqual([{ page: 1 }, { page: 1, home: 'me' }, { page: 1, list: 7 }, {}].map(t => P.inJob(t, L, get)), [true, false, false, false]);
});
t('подсписки: основной список, перенос, одинаковые названия в разных, удаление оставляет задачи в том же списке', async () => {
  const p = await player(), save = (id, title, home) => rpc(p.token, 'diary_list_save', { p_id: id, p_title: title, ...(home ? { p_home: home } : {}) }), one = async id => (await alive(p)).find(x => x.id === id);
  const a = (await save(null, 'Встречи', 'work')).data, b = (await save(null, 'Встречи', 'me')).data; assert.deepEqual([a.home, b.home], ['work', 'me'], 'одно название в двух списках'); assert.match(JSON.stringify((await save(null, 'встречи', 'me')).data), /уже есть/); assert.ok((await save(null, 'Х', 'other')).status >= 400);
  assert.match(JSON.stringify((await save(a.id, 'Встречи', 'me')).data), /уже есть/); assert.equal((await save(a.id, 'Созвоны')).data.home, 'work', 'прежнее приложение основной список не меняет'); assert.equal((await save(a.id, 'Созвоны', 'all')).data.home, 'all');
  const x = (await task(p, { title: 'Кино', list: b.id, home: 'work' })).data.task; assert.deepEqual([x.list, x.home], [b.id, null], 'место называет подсписок'); await rpc(p.token, 'diary_list_drop', { p_id: b.id }); let y = await one(x.id); assert.deepEqual([y.list, y.home], [null, 'me']);
  y = (await task(p, { id: x.id, base: y.rev, title: 'Театр' })).data.task; assert.equal(y.home, 'me', 'правка без поля выбор не сбрасывает'); const z = (await task(p, { id: x.id, base: y.rev, home: 'all' })).data; assert.equal(z.task.home, 'all'); await rpc(p.token, 'diary_undo', { p_id: z.id }); y = await one(x.id); assert.equal(y.home, 'me', 'отмена возвращает выбор');
  assert.equal((await task(p, { id: x.id, base: y.rev, home: '' })).data.task.home, null); assert.ok((await task(p, { title: 'x', home: 'other' })).status >= 400);
});
t('подсписки через Claude: место само, полное название, перенос, работа', async () => {
  const { p, k } = await ready(), save = o => call(k, 'diary_task_save', { words: 'x', ...o }), at = async o => { const r = await save(o); assert.equal(r.status, 'saved', JSON.stringify(r)); return r.task; };
  await call(k, 'diary_write', { entries: [{ section: 'work', title: 'Кофейня', about: 'Старший', text: 'Начал' }, { section: 'people', title: 'Азат', text: 'Друг' }], words: 'x' });
  assert.equal((await at({ title: 'Зерно', job: 'Кофейня' })).list, 'Работа / Кофейня'); assert.equal((await at({ title: 'Подарок', about: ['Азат'] })).list, 'Личные'); const m = await at({ title: 'Молоко' }); assert.equal(m.list, 'Общее');
  assert.equal((await at({ title: 'Свод', list: 'Работа / Отчёты', new_list: true })).list, 'Работа / Отчёты'); assert.deepEqual((await pull(p)).lists.map(l => [l.title, l.home]), [['Отчёты', 'work']]); assert.equal((await at({ title: 'Меню', list: 'Кофейня' })).job, 'Кофейня', 'название работы — это и есть её подсписок');
  const see = async list => (await call(k, 'diary_task_list', { list })).tasks.map(x => x.title).sort(); assert.deepEqual(await see('Работа'), ['Зерно', 'Меню', 'Свод']); assert.deepEqual(await see('Работа / Кофейня'), ['Зерно', 'Меню']); assert.deepEqual(await see('отчёты'), ['Свод']); assert.deepEqual(await see('Личные'), ['Подарок']); assert.deepEqual(await see('Общее'), ['Молоко']);
  const ask = await save({ id: m.id, list: 'Личные' }); assert.equal(ask.status, 'needs_confirmation'); assert.match(JSON.stringify(ask), /"was":"Общее","now":"Личные"/); assert.equal((await save({ id: m.id, list: 'Личные', confirmed: true })).task.list, 'Личные'); assert.match((await save({ id: m.id, list: 'Личные', confirmed: true })).error, /Менять нечего/);
  assert.equal((await save({ id: m.id, list: '', confirmed: true })).task.list, 'Общее', 'пусто — снова само');
});

test('планы: галочка в блоке кода — пример, а не задача', () => {
  const B = '```', body = `- [ ] до\n${B}md\n- [ ] в коде\n~~~\n${B}\n~~~\n- [x] тоже\n~~~\n- [ ] после`;
  assert.deepEqual(DiaryPlans.lines(body).map(x => [x.n, x.line]), [[0, 'до'], [8, 'после']]);
  assert.deepEqual(DiaryPlans.lines(`${B}\n- [ ] забыли закрыть`).map(x => x.line), ['забыли закрыть']);
  assert.equal(DiaryPlans.tidy('', `## Планы\n${B}\n- код\n${B}\n- дело`), `## Планы\n${B}\n- код\n${B}\n- [ ] дело`);
});

test('важная задача: звёздочка на сайте и у Claude, отмена, прежнее приложение', async () => {
  const { p, k } = await ready(), save = o => call(k, 'diary_task_save', { words: 'x', ...o }), star = async id => (await mine(p)).find(t => t.id === id).star;
  const a = (await save({ title: 'Обычная', day: '2026-12-20' })).task, b = (await save({ title: 'Главная', important: true })).task; assert.equal(b.important, true); assert.equal(a.important, undefined, 'без слова пользователя важности нет');
  let l = await call(k, 'diary_task_list', {}); assert.equal(l.tasks[0].title, 'Главная', 'важная — первой'); l = await call(k, 'diary_task_list', { when: 'important' }); assert.deepEqual(l.tasks.map(t => t.title), ['Главная']); assert.equal((await call(k, 'diary_overview', {})).tasks.important, 1);
  const ask = await save({ id: a.id, important: true }); assert.deepEqual(ask.changes.important, { was: false, now: true }, JSON.stringify(ask)); assert.equal(await star(a.id), false, 'без «да» не меняем'); const done = await save({ id: a.id, important: true, confirmed: true }); assert.equal(await star(a.id), true);
  assert.match((await save({ id: a.id, important: true })).error, /Менять нечего/);
  const t = (await mine(p)).find(x => x.id === a.id); await task(p, { id: a.id, base: t.rev, title: 'Обычная, но срочная' }); assert.equal(await star(a.id), true, 'прежнее приложение поля не присылает — звёздочка остаётся');
  await task(p, { id: a.id, base: t.rev + 1, star: false }); assert.equal(await star(a.id), false); const last = S.sql(`select max(action_id) from private.diary_task_versions where task_id = ${a.id}`); await rpc(p.token, 'diary_undo', { p_id: +last }); assert.equal(await star(a.id), true, 'отмена вернула звёздочку'); assert.ok(done.action);
});
