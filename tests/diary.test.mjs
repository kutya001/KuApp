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
  const { k } = await ready(), l = (await mcp(k, 'tools/list')).data.result.tools; assert.equal(l.length, 12); for (const x of l) { assert.ok(x.title && x.description && x.inputSchema.additionalProperties === false); assert.equal(x.annotations.readOnlyHint, /overview|read|search|history|links|timeline$/.test(x.name), x.name); }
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
