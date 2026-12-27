/* Визиты и заявки с сайтов владельца: приём без входа, лимиты, права, место по IP, сообщения в Telegram, повторная загрузка таблицы. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';
import { agent } from '../supabase/functions/visits/agent.js';
import { clean } from '../supabase/functions/visits/handler.js';
import '../apps/finance/js/engine.js';

const skip = missing() || false, t = (name, fn) => test(name, { skip }, fn);
let S, T, boss, player; const logs = [], real = console.error;
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', SITE = 'https://kutya001.github.io';
const uid = () => crypto.randomUUID();
let ipN = 1; const freshIp = () => `198.51.${ipN >> 8}.${ipN++ & 255}`;
async function send(body, { ip = freshIp(), origin = SITE, ua = PHONE, method = 'POST', raw, headers = {} } = {}) {
  const r = await fetch(S.url + '/functions/v1/visits', { method, headers: { 'content-type': 'text/plain;charset=UTF-8', ...(origin ? { origin } : {}), 'user-agent': ua, 'x-test-ip': ip, ...headers }, body: method === 'POST' ? raw ?? JSON.stringify(body) : undefined });
  const x = await r.text(); let d = null; try { d = JSON.parse(x); } catch {} return { status: r.status, d, h: r.headers };
}
const open = (o = {}, how) => { const b = { t: 'open', id: uid(), who: uid(), site: 'resume', screen: '390x844', locale: 'ru-RU', tz: 'Asia/Bishkek', lang: 'ru', ...o }; return send(b, how).then((r) => ({ ...r, id: b.id, who: b.who })); };
const lead = (o = {}, how) => send({ t: 'lead', id: uid(), site: 'services', name: 'Тест Тестов', contact: '+996 000 000 000', message: 'Здравствуйте', ...o }, how);
async function http(token, path, body) { const r = await fetch(S.url + path, { method: body === undefined ? 'GET' : 'POST', headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), x = await r.text(); return { status: r.status, data: x ? JSON.parse(x) : null }; }
async function rpc(who, fn, args = {}) { const r = await http(who?.token, '/rest/v1/rpc/' + fn, args); if (r.status >= 300) throw Object.assign(new Error(r.data?.message), { hint: r.data?.hint, status: r.status }); return r.data; }
async function enter(login, password) { const s = (await http(null, '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password })).data; return { token: s.access_token, ...(await rpc({ token: s.access_token }, 'session_start')).data }; }
const row = (id) => JSON.parse(S.sql(`select row_to_json(v) from private.visits v where id = '${id}'`) || 'null');
const free = () => S.sql('delete from private.visit_limits');
const night = (on) => S.sql(`insert into private.tg_people (player_id, quiet, quiet_from, quiet_to) select id, ${on}, h, (h + 2) % 24 from public.players, (select extract(hour from now() at time zone 'Asia/Bishkek')::int h) x where role = 'admin' on conflict (player_id) do update set quiet = excluded.quiet, quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to`);
const CHAT = 777;
before(async () => {
  if (skip) return; console.error = (...a) => logs.push(a.join(' ')); S = await startStack(); T = S.tg; boss = await enter(ADMIN.login, ADMIN.password);
  await http(null, '/functions/v1/account', { action: 'register', login: 'gamer', password: 'надёжный-пароль-1', name: 'Игрок' }); player = await enter('gamer', 'надёжный-пароль-1');
  await http(boss.token, '/functions/v1/telegram/setup', { action: 'connect', token: T.token }); const l = await rpc(boss, 'telegram_link'); await T.say(CHAT, '/start ' + l.url.split('start=')[1]); await T.tap(CHAT, 'Да, это я');
  await rpc(boss, 'admin_telegram_exempt', { p_id: player.playerId, p_on: true }); night(false);
});
after(async () => { console.error = real; await S?.stop(); });

test('кто пришёл: устройство, система, браузер, робот', () => {
  const a = (ua, touch) => { const o = agent(ua, touch); return [o.device, o.model, o.os, o.browser, o.bot]; };
  assert.deepEqual(a(PHONE), ['Mobile', 'iPhone', 'iOS 18.1', 'Safari 18', false]);
  assert.deepEqual(a('Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Instagram 350.1.0'), ['Mobile', 'SM-A546E', 'Android 14', 'Instagram 350', false]);
  assert.deepEqual(a('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'), ['Mobile', '', 'Android 10', 'Chrome 131', false]);
  assert.deepEqual(a('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'), ['Desktop', '', 'Windows 10/11', 'Edge 131', false]);
  assert.deepEqual(a('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', true).slice(0, 2), ['Tablet', 'iPad']);
  for (const ua of ['', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'TelegramBot (like TwitterBot)', 'facebookexternalhit/1.1', 'curl/8', 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0']) assert.equal(agent(ua).bot, true, ua);
});
test('очистка полей: длина, управляющие и невидимые знаки', () => {
  assert.equal(clean('  a\u0000b\u202e\tc  ', 10), 'ab c'); assert.equal(clean('я'.repeat(500), 40).length, 40); assert.equal(clean('1\r\n\n\n\n2\u0007', 50, true), '1\n\n2'); assert.equal(clean({}, 5), ''); assert.equal(clean('a\ud800b', 9), 'ab'); assert.equal([...clean('👍'.repeat(9), 3)].length, 3);
});

t('визит: одна строка; обновление страницы новой не создаёт, уход дополняет её', async () => {
  const r = await open({ src: 'ivanov-bank', ref: 'https://l.instagram.com/x?u=secret', utm_source: 'mail' }, { ip: '203.0.113.77', headers: { 'x-forwarded-for': '1.1.1.1' } }); assert.equal(r.status, 200); assert.deepEqual(r.d, { ok: true }); assert.equal(r.h.get('access-control-allow-origin'), SITE);
  let v = row(r.id); assert.deepEqual([v.ip, v.country, v.city, v.isp, v.device, v.os, v.browser, v.ref, v.src, v.utm_source, v.bot], ['203.0.113.77', 'Kyrgyzstan', 'Bishkek', 'Test Telecom', 'Mobile', 'iOS 18.1', 'Safari 18', 'https://l.instagram.com/x', 'ivanov-bank', 'mail', false], 'IP — от Cloudflare, x-forwarded-for не в счёт');
  assert.deepEqual((await open({ id: r.id, who: r.who, src: 'другое' })).d, { ok: true }); assert.equal(row(r.id).src, 'ivanov-bank'); assert.equal(S.sql(`select count(*) from private.visits where who = '${r.who}'`), '1');
  const go = (o) => send({ t: 'leave', id: r.id, ...o });
  assert.deepEqual((await go({ sec: 40, scroll: 70, sections: ['about', 'skills'], acts: ['pdf'], lang: 'en', city: 'Подмена', ip: '9.9.9.9', at: '2000-01-01' })).d, { ok: true }); await go({ sec: 10, scroll: 20, sections: ['skills', 'contact', '<b>'], acts: ['whatsapp', 'взлом'] });
  v = row(r.id); assert.deepEqual([v.sec, v.scroll, v.sections, v.acts, v.lang, v.city, v.ip], [40, 70, ['about', 'skills', 'contact'], ['pdf', 'whatsapp'], 'en', 'Bishkek', '203.0.113.77']);
  S.sql(`update private.visits set at = now() - interval '7 hours' where id = '${r.id}'`); await go({ sec: 999 }); assert.equal(row(r.id).sec, 40, 'через шесть часов визит закрыт'); assert.deepEqual((await go({ id: uid() })).d, { ok: true }, 'есть ли такой визит, не говорим');
});

t('место: ответ запоминается; сервис молчит или отказал — визит записан, страна есть', async () => {
  S.state.geo.asked.length = 0; await open({}, { ip: '203.0.113.90' }); await open({}, { ip: '203.0.113.90' }); assert.deepEqual(S.state.geo.asked, ['203.0.113.90']);
  for (const mode of ['drop', 'bad']) { S.state.geo.mode = mode; const r = await open({}, { headers: { 'x-test-cc': 'KZ' } }); assert.equal(r.status, 200); const v = row(r.id); assert.deepEqual([v.country, v.city, v.isp], ['Kazakhstan', '', '']); assert.equal(S.sql(`select count(*) from private.visit_ips where ip = '${v.ip}'`), '0'); }
  S.state.geo.mode = '';
});

t('неверное, большое и чужое отклоняется, базу не трогает', async () => {
  const n = S.sql('select (select count(*) from private.visits) + (select count(*) from private.leads)'), is = async (p, status, code) => { const r = await p; assert.equal(r.status, status, JSON.stringify(r.d)); assert.equal(r.d.code, code); };
  await is(open({}, { origin: 'https://evil.example' }), 403, 'ORIGIN'); await is(open({}, { origin: '' }), 403, 'ORIGIN'); await is(send(null, { method: 'GET' }), 405, 'METHOD');
  await is(send(null, { raw: 'не json' }), 400, 'INVALID'); await is(send(null, { raw: 'null' }), 400, 'INVALID'); for (const x of ['read', 'constructor', '__proto__', undefined]) await is(send({ t: x, site: 'resume', id: uid() }), 400, 'INVALID');
  await is(open({ id: '1' }), 400, 'INVALID'); await is(open({ site: 'чужой' }), 400, 'INVALID'); await is(open({ pad: 'x'.repeat(17000) }), 413, 'TOO_LARGE'); await is(send(null, { raw: new Blob(['я'.repeat(9000)]).stream(), }).catch(() => ({ status: 413, d: { code: 'TOO_LARGE' } })), 413, 'TOO_LARGE');
  await is(lead({ name: ' ' }), 400, 'INVALID'); await is(lead({ contact: '' }), 400, 'INVALID'); await is(lead({ website: 'http://spam' }), 400, 'SPAM');
  assert.equal(S.sql('select (select count(*) from private.visits) + (select count(*) from private.leads)'), n);
  const o = await send(null, { method: 'OPTIONS' }); assert.equal(o.status, 204); assert.equal(o.h.get('access-control-allow-origin'), SITE); assert.equal((await send(null, { method: 'OPTIONS', origin: 'https://evil.example' })).h.get('access-control-allow-origin'), null);
  const long = await open({ src: 'я'.repeat(500), screen: 'x', locale: 5, tz: ['a'], utm_medium: '\u0000"; drop table', sections: 'x' }); assert.equal(long.status, 200); const v = row(long.id); assert.deepEqual([v.src.length, v.screen, v.tz, v.utm_medium], [40, '', '', '"; drop table']);
});

t('лимиты: по адресу, у IPv6 — по сети, и общий', async () => {
  const ip = '203.0.113.200', all = await Promise.all(Array.from({ length: 34 }, () => open({}, { ip }))); assert.equal(all.filter((r) => r.status === 200).length, 30); const no = all.find((r) => r.status !== 200); assert.equal(no.status, 429); assert.equal(no.d.code, 'TOO_MANY'); assert.ok(no.h.get('retry-after'));
  assert.equal((await open()).status, 200, 'другим не мешает');
  const six = await Promise.all(Array.from({ length: 7 }, (_, i) => lead({}, { ip: `2001:db8:1:2::${i + 1}` }))); assert.equal(six.filter((r) => r.status === 200).length, 5);
  S.sql("update private.visit_limits set n = 400 where key = 'open'"); assert.equal((await open()).status, 429); free(); assert.equal((await open()).status, 200);
});

t('место дописать не удалось — сообщение уходит вместе с уходом; два визита сразу — одно сообщение', async () => {
  free(); S.sql("delete from private.tg_outbox where kind in ('visit', 'visits', 'lead')"); T.sent.length = 0; const n = async () => { await S.flush(); return T.of(CHAT).length; };
  S.sql('alter function public.visit_ready(uuid, text, text, text, boolean) rename to visit_ready_off'); const a = await open(); assert.equal(a.status, 200); assert.equal(await n(), 0); S.sql('alter function public.visit_ready_off(uuid, text, text, text, boolean) rename to visit_ready');
  S.sql(`update private.visits set at = at - interval '1 minute' where id = '${a.id}'`); await send({ t: 'leave', id: a.id, sec: 9 }); await send({ t: 'leave', id: a.id, sec: 10 }); assert.equal(await n(), 1);
  const who = uid(); await Promise.all([1, 2, 3, 4].map(() => open({ who }))); assert.equal(await n(), 2);
  assert.equal((await open({ ref: 'https://x.example/' + 'a'.repeat(281) + '👍👍', screen: [['1x1']] })).status, 200);
});

t('права: чужой, игрок и пропуск ничего не читают; администратор читает порциями', async () => {
  const l = await lead(); assert.equal(l.status, 200); const [id] = S.sql('select id from private.leads order by at desc limit 1').split('\n');
  for (const [fn, a] of [['visits_pull', {}], ['leads_pull', {}], ['lead_set', { p_id: id, p_status: 'done' }], ['lead_drop', { p_id: id }]]) { await assert.rejects(rpc(player, fn, a), { hint: 'FORBIDDEN' }, fn); assert.ok((await http(null, '/rest/v1/rpc/' + fn, a)).status >= 400, fn); }
  const args = { visit_open: { p_visit: {}, p_ip: '' }, visit_ready: { p_id: id, p_country: '', p_city: '', p_isp: '', p_save: false }, visit_leave: { p_id: id, p_ip: '', p_sec: 1, p_scroll: 1, p_sections: [], p_acts: [], p_lang: '' }, visit_lead: { p_lead: {}, p_ip: '' } };
  for (const fn in args) for (const who of [null, player, boss]) { const r = await http(who?.token, '/rest/v1/rpc/' + fn, args[fn]); assert.ok(r.status === 401 || r.status === 403, fn + r.status); }
  for (const tb of ['visits', 'leads', 'visit_ips']) assert.ok((await http(boss.token, '/rest/v1/' + tb)).status >= 400);
  assert.equal(S.sql("select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace, (values ('anon'), ('authenticated'), ('service_role')) r(x) where n.nspname = 'private' and c.relname in ('visits', 'leads', 'visit_ips', 'visit_limits') and has_table_privilege(r.x, c.oid, 'select, insert, update, delete')"), '0');
  assert.equal(S.sql("select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace, (values ('anon'), ('authenticated'), ('service_role')) r(x) where n.nspname = 'private' and (p.proname like 'visit%' or p.proname like 'lead%') and has_function_privilege(r.x, p.oid, 'execute')"), '0');
  const total = +S.sql('select count(*) from private.visits'), seen = []; let next = {}, last; do { last = await rpc(boss, 'visits_pull', { p_limit: 7, ...(next.before ? { p_before: next.before, p_before_id: next.id } : {}) }); seen.push(...last.rows); next = last.next || {}; } while (last.next);
  assert.equal(seen.length, total); assert.equal(new Set(seen.map((v) => v.id)).size, total); assert.deepEqual(seen.map((v) => v.at), seen.map((v) => v.at).toSorted().reverse()); assert.match(seen[0].at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/); assert.ok(!('told' in seen[0]));
  const old = seen.at(-1).id; await new Promise((r) => setTimeout(r, 50)); const now = S.sql('select clock_timestamp()'); S.sql(`update private.visits set at = now() - interval '1 hour' where id = '${old}'`); await send({ t: 'leave', id: old, sec: 77 }); assert.deepEqual((await rpc(boss, 'visits_pull', { p_since: now })).rows.map((v) => [v.id, v.sec]), [[old, 77]], 'дополненный визит приходит снова');
});

t('заявки: связь с визитом, повтор без второй строки, состояние, удаление; текст хранится как есть', async () => {
  free(); const v = await open({ site: 'services' }), id = uid(), bad = '<img src=x onerror=alert(1)>', o = { id, visit: v.id, name: bad, message: 'Строка 1\n<b>2</b>' };
  assert.deepEqual((await lead(o)).d, { ok: true }); assert.deepEqual((await lead(o)).d, { ok: true }); let r = await rpc(boss, 'leads_pull'), x = r.rows.filter((q) => q.id === id); assert.equal(x.length, 1); assert.deepEqual([x[0].visit, x[0].name, x[0].message, x[0].status, x[0].site], [v.id, bad, 'Строка 1\n<b>2</b>', 'new', 'services']);
  const f = r.fresh; await rpc(boss, 'lead_set', { p_id: id, p_status: 'work' }); r = await rpc(boss, 'leads_pull'); assert.equal(r.fresh, f - 1); assert.equal(r.rows.find((q) => q.id === id).status, 'work'); await assert.rejects(rpc(boss, 'lead_set', { p_id: id, p_status: 'x' }));
  await rpc(boss, 'lead_drop', { p_id: id }); assert.ok(!(await rpc(boss, 'leads_pull')).rows.some((q) => q.id === id)); assert.ok(row(v.id), 'визит остаётся'); await assert.rejects(rpc(boss, 'lead_set', { p_id: id, p_status: 'new' }), /удалена/);
  const lost = uid(); await lead({ id: lost, visit: uid() }); assert.equal((await rpc(boss, 'leads_pull')).rows.find((q) => q.id === lost).visit, null, 'незнакомый визит заявке не мешает');
});

t('Telegram: визит — одно сообщение, повтор и робот молчат, уход молчит, наплыв сворачивается', async () => {
  free(); S.sql("delete from private.tg_outbox where kind in ('visit', 'visits', 'lead')"); T.sent.length = 0; const got = async () => { await S.flush(); return T.of(CHAT).map((m) => m.text); };
  const a = await open({ src: 'ivanov-bank', ref: 'https://t.me/x' }); let m = await got(); assert.equal(m.length, 1); assert.match(m[0], /Резюме открыли по ссылке ivanov-bank[\s\S]*Bishkek, Kyrgyzstan · телефон, iOS · t\.me/);
  await send({ t: 'leave', id: a.id, sec: 5 }); await open({ who: a.who }); await open({}, { ua: 'Googlebot/2.1' }); await open({ auto: true }); assert.equal((await got()).length, 1);
  await open({ who: a.who, site: 'services', src: '<b>x' }); m = await got(); assert.equal(m.length, 2, 'другой сайт — своё сообщение'); assert.match(m[1], /Визитку открыли по ссылке &lt;b&gt;x[\s\S]*уже был/);
  S.sql(`update private.visits set at = at - interval '31 minutes' where who = '${a.who}'`); await open({ who: a.who }); assert.equal((await got()).length, 3, 'через полчаса — снова');
  await Promise.all(Array.from({ length: 25 }, () => open())); m = await got(); assert.equal(m.length, 21); assert.match(m.at(-1) + m.at(-2), /очень много/);
  S.sql("update private.tg_outbox set created_at = created_at - interval '50 minutes' where kind = 'visit' and coalesce(ref, '') <> 'many'"); await open(); S.sql("update private.tg_outbox set created_at = created_at - interval '61 minutes' where kind = 'visit' and coalesce(ref, '') <> 'many'"); await open(); assert.equal((await got()).length, 21, 'после общего — час тишины');
});

t('Telegram: выключатель касается только визитов, /stop заявкам не мешает; ночью — сводка, заявки утром', async () => {
  const reset = () => { free(); S.sql("delete from private.tg_outbox where kind in ('visit', 'visits', 'lead')"); T.sent.length = 0; }, got = async () => { await S.flush(); return T.of(CHAT).map((m) => m.text); };
  reset(); await rpc(boss, 'telegram_prefs', { p_off: ['visits'] }); await open(); await lead({ name: 'А & Б' }); let m = await got(); assert.equal(m.length, 1); assert.match(m[0], /Заявка: визитка[\s\S]*Имя: А &amp; Б[\s\S]*Контакт: \+996[\s\S]*Здравствуйте/);
  await rpc(boss, 'telegram_prefs', { p_off: [], p_stopped: true }); reset(); await open(); await lead({ message: '&'.repeat(2000) }); assert.equal((await got()).length, 1, 'длинная заявка тоже помещается'); await rpc(boss, 'telegram_prefs', { p_stopped: false });
  reset(); night(true); await open({ src: 'утро' }); await open({ site: 'services' }); await open(); await lead(); assert.equal((await got()).length, 0, 'в тихие часы молчим');
  assert.equal(S.sql("select string_agg(kind || count, ',' order by kind) from (select kind, count(*) from private.tg_outbox where kind in ('visit', 'visits', 'lead') group by 1) z"), 'lead1,visits1');
  S.sql("update private.tg_outbox set due_at = now() where kind in ('visits', 'lead')"); m = await got(); assert.equal(m.length, 2); const s = m.find((x) => /Пока вы спали/.test(x)); assert.match(s, /открывали: 3[\s\S]*резюме — 2, визитка — 1[\s\S]*Резюме по ссылке утро/); night(false);
});

t('в журнал функции не попадают ни адреса, ни тексты', async () => {
  const u = S.sql("select 1"); assert.equal(u, '1'); S.sql('alter function public.visit_lead(jsonb, text) rename to visit_lead_off'); const r = await lead({ name: 'Секретное имя' }, { ip: '203.0.113.123' }); S.sql('alter function public.visit_lead_off(jsonb, text) rename to visit_lead');
  assert.equal(r.status, 503); assert.equal(r.d.code, 'ERROR'); assert.ok(logs.length); assert.ok(!/Секретное|203\.0\.113/.test(logs.join('\n')));
});

test('повторная загрузка таблицы: повторов нет, прежние строки не меняются, новые добавлены', () => {
  const C = globalThis.FinCore, cols = ['Дата записи', 'IP-адрес', 'Город', 'Номер визита'], v = { cols: [...cols], rows: [] }, base = [['2026-12-01 10:00:00', '192.0.2.1', 'Бишкек', 1], ['2026-12-01 10:00:00', 'не собирается', '—', 1], ['2026-12-02 11:00:00', 'не собирается', 'Ош', 2]];
  assert.equal(C.addViews(v, cols, base, true), 3); const was = JSON.stringify(v.rows);
  assert.equal(C.addViews(v, cols, base, true), 0); assert.equal(JSON.stringify(v.rows), was);
  const wide = [...cols, 'Новый столбец'], more = [...base.map((r) => [...r, 'x']), ['2026-12-01 10:00:00', 'не собирается', 'Каракол', 5, 'x'], ['2026-12-25 09:00:00', 'не собирается', 'Ош', 1, 'x']];
  assert.equal(C.addViews(v, wide, more, true), 2, 'в таблице появился столбец — старые строки всё равно узнаются'); assert.equal(v.rows.length, 5); assert.equal(JSON.stringify(v.rows.slice(0, 3)), was); assert.deepEqual(v.rows.slice(3).map((r) => r[2]), ['Каракол', 'Ош']);
  assert.equal(C.addViews(v, wide, more, true), 0);
});
