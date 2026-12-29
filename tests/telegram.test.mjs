/* Telegram: подключение бота, обязательная привязка, забытый пароль, смена, приглашения, напоминания, сбои.
 * Настоящего Telegram нет: его играет fakeTelegram в supabase-stack.mjs. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';

const skip = missing() || false;
let S, T, boss;
const logs = [], real = { error: console.error, log: console.log };
before(async () => { if (skip) return; for (const k in real) console[k] = (...a) => { logs.push(a.map(String).join(' ')); }; S = await startStack(); T = S.tg; boss = await enter(ADMIN.login, ADMIN.password); });
after(async () => { Object.assign(console, real); await S?.stop(); });
const t = (name, fn) => test(name, { skip }, fn);

const seen = [];                                                            // все ответы сервера: токена в них быть не должно
async function http(token, path, body, headers = {}) {
  const r = await fetch(S.url + path, { method: 'POST', body: JSON.stringify(body ?? {}), headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json', ...headers } });
  const txt = await r.text(); seen.push(txt); let d = null; try { d = txt ? JSON.parse(txt) : null; } catch { d = txt; }
  return { status: r.status, data: d };
}
async function rpc(who, fn, args = {}) {
  const r = await http(who?.token, '/rest/v1/rpc/' + fn, args);
  if (r.status >= 300) throw Object.assign(new Error(r.data?.message || r.status), { status: r.status, hint: r.data?.hint });
  return r.data;
}
const PASS = 'надёжный-пароль-1', GATE = { hint: 'TELEGRAM_REQUIRED' };
const account = async (body, who, headers) => (await http(who?.token, '/functions/v1/account', body, headers)).data;
const setup = async (body, who = boss) => (await http(who?.token, '/functions/v1/telegram/setup', body)).data;
const signIn = async (login, password = PASS) => (await http(null, '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password })).data;
async function enter(login, password) { const s = await signIn(login, password); assert.ok(s.access_token, JSON.stringify(s)); const r = await rpc({ token: s.access_token }, 'session_start'); return { token: s.access_token, refresh: s.refresh_token, ...r.data }; }
let n = 0, chat = 5000;
async function player(name = 'Игрок') { const login = 'tg_user' + ++n, r = await account({ action: 'register', login, password: PASS, name }); assert.equal(r.ok, true, r.error); return enter(login); }
async function link(p, id = ++chat) { const l = await rpc(p, 'telegram_link'); await T.say(id, '/start ' + l.url.split('start=')[1]); await T.tap(id, 'Да, это я'); assert.equal((await rpc(p, 'telegram_state')).linked, true); return Object.assign(p, { chat: id }); }
const linked = async (name) => link(await player(name));
const connect = async (token = T.token) => { const r = await setup({ action: 'connect', token }); assert.equal(r.ok, true, r.error); };
const status = () => S.sql('select status from private.telegram');
const tries = () => S.sql('delete from private.tg_tries');
const quiet = (p, on, from = 0, to = 23) => rpc(p, 'telegram_prefs', { p_quiet: on, p_from: from, p_to: to });
const code = (id) => /<code>(\d{6})<\/code>/.exec(T.last(id).text)[1];
const until = async (fn) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail('не дождались'); };

t('бот не подключён: всё как прежде, привязывать нечего', async () => {
  const p = await player();
  assert.equal(await rpc(null, 'telegram_on'), false); assert.equal((await rpc(p, 'current_profile')).gate, false); await rpc(p, 'push_saves', { p_items: [] });
  await assert.rejects(rpc(p, 'telegram_link'), { hint: 'TELEGRAM_OFF' }); assert.equal((await account({ action: 'forgot', login: p.login })).code, 'TELEGRAM_OFF');
  assert.equal(await S.flush(), 200); assert.equal(await S.flush('чужой'.length + 'x'), 401);
});

t('подключение: только администратор, токен проверяется и нигде не показывается', async () => {
  const p = await player();
  assert.equal((await setup({ action: 'connect', token: T.token }, null)).code, 'FORBIDDEN'); assert.equal((await setup({ action: 'connect', token: T.token }, p)).code, 'FORBIDDEN');
  for (const x of ['', 'abc', '12345678:' + 'z'.repeat(35), '../getMe']) assert.equal((await setup({ action: 'connect', token: x })).code, 'BAD_TOKEN');
  T.fail = (m) => (m === 'getMe' ? 'drop' : null); assert.equal((await setup({ action: 'connect', token: T.token })).code, 'ERROR');
  T.fail = (m) => (m === 'setWebhook' ? { code: 500 } : null); assert.equal((await setup({ action: 'connect', token: T.token })).code, 'ERROR'); T.fail = null; assert.equal(status(), 'off');
  await connect(); const a = await rpc(boss, 'admin_telegram'); assert.equal(a.status, 'on'); assert.equal(a.works, true); assert.equal(a.bot, 'kuapp_test_bot');
  assert.equal(await rpc(null, 'telegram_on'), true);
  for (const fn of ['tg_token', 'tg_claim', 'tg_hook', 'tg_connect', 'tg_reset_ask', 'tg_reset_check', 'tg_flush_ok', 'tg_change_ask', 'tg_allow']) for (const who of [null, p, boss]) assert.ok((await http(who?.token, '/rest/v1/rpc/' + fn, {})).status >= 400, fn);
  assert.equal(S.sql("select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public','private') and p.proname like 'tg\\_%' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))"), '0');
});

t('шлюз: без привязки сервер не пускает, а профиль, привязка и выход работают', async () => {
  const p = await player('Новичок'), rows = async (path) => (await fetch(S.url + '/rest/v1/' + path, { headers: { apikey: S.key, authorization: 'Bearer ' + p.token } }));
  const me = await rpc(p, 'current_profile'); assert.equal(me.gate, true); assert.equal(me.login, p.login); assert.equal((await rpc(p, 'telegram_state')).gate, true); await rpc(p, 'online_leave');
  for (const [fn, a] of [['push_saves', { p_items: [{ key: 'snake_x', value: '1' }] }], ['submit_score', { p_app_id: 'snake', p_raw_score: 1, p_xp: 1 }], ['room_create', { p_game: 'tictac_u', p_state: {} }], ['online_ping', {}], ['my_access', {}], ['update_profile', { p_name: 'Другой' }], ['diary_log', {}], ['telegram_prefs', {}], ['players_find', {}]])
    await assert.rejects(rpc(p, fn, a), GATE, fn);
  const r = await rows('player_saves?select=key'); assert.ok(r.status >= 400, 'пустой список прежний сайт принял бы за пустое облако'); assert.match((await r.json()).message, /Telegram/);
  assert.equal(S.sql(`begin; select set_config('request.jwt.claims', '{"sub":"' || auth_uid || '","iat":4000000000}', true) is null from public.players where id = '${p.playerId}'; select private.can_listen('player:${p.playerId}'); rollback`).split('\n').at(-1), 'f');
  await rpc(boss, 'online_ping'); await rpc(null, 'my_access'); await rpc(null, 'room_list', { p_game: null });      // администратор и гость — как прежде
  assert.equal((await rpc(boss, 'current_profile')).gate, false);
  await link(p); await rpc(p, 'push_saves', { p_items: [] }); assert.equal((await rpc(p, 'current_profile')).gate, false); assert.equal((await rows('player_saves?select=key')).status, 200);
});

t('пропуск Claude: без привязки не действует, после неё — снова', async () => {
  const p = await player(); S.sql(`update public.players set tg_ok = true where id = '${p.playerId}'`);
  await rpc(p, 'connect_approve', { p_client: 'c', p_name: 'Claude', p_redirect: 'https://claude.ai/api/mcp/auth_callback', p_challenge: 'x'.repeat(43), p_scope: 'finance' });
  const key = S.sql(`select private.connect_issue((select max(id) from private.connect_grants where player_id = '${p.playerId}'), 'a', interval '1 hour')`);
  await rpc(null, 'finance_pull', { p_token: key }); S.sql(`update public.players set tg_ok = false where id = '${p.playerId}'`);
  await assert.rejects(rpc(null, 'finance_pull', { p_token: key }), GATE); await link(p); await rpc(null, 'finance_pull', { p_token: key });
});

t('привязка: код одноразовый, живёт 10 минут, спрашивает «Да, это я», в базе только отпечаток', async () => {
  const p = await player('Айгуль <b>'), q = await player('Второй'), c = ++chat;
  const l = await rpc(p, 'telegram_link'), start = l.url.split('start=')[1];
  assert.match(l.url, /^https:\/\/t\.me\/kuapp_test_bot\?start=KU[A-Z2-9]{8}$/); assert.ok(!S.sql('select string_agg(c::text, chr(10)) from private.tg_codes c').includes(start));
  await T.say(c, '/start KUAAAABBBB'); assert.match(T.last(c).text, /не подходит/);
  await T.say(c, '/start ' + start); assert.match(T.last(c).text, new RegExp(p.login)); assert.equal((await rpc(p, 'telegram_state')).code, 'ask'); assert.equal((await rpc(p, 'telegram_state')).linked, false);
  await T.say(c + 100, '/start ' + start); assert.match(T.last(c + 100).text, /не подходит/, 'код уже открыт другим чатом');
  const data = T.last(c).keys[0].callback_data, from = { id: c + 100, is_bot: false, first_name: 'Чужой' };
  await T.update({ callback_query: { id: 'x', from, message: { message_id: 1, chat: { id: c + 100, type: 'private' } }, data } }); assert.equal((await rpc(p, 'telegram_state')).linked, false, 'чужой чат подтвердить не может');
  await T.tap(c, 'Нет'); assert.equal((await rpc(p, 'telegram_state')).code, 'no'); await T.say(c, '/start ' + start); assert.match(T.last(c).text, /не подходит/);
  const l2 = await rpc(p, 'telegram_link'); await T.say(c, l2.code.toLowerCase()); await T.tap(c, 'Да, это я'); assert.match(T.last(c).text, /^Готово/);      // код можно ввести руками
  await T.tap(c, 'Да, это я'); await T.say(c, '/start ' + l2.url.split('start=')[1]); assert.match(T.last(c).text, /не подходит/, 'повтор');
  await assert.rejects(rpc(p, 'telegram_link'), { hint: 'LINKED' });
  const l3 = await rpc(q, 'telegram_link'); S.sql(`update private.tg_codes set expires_at = now() - interval '1 second' where player_id = '${q.playerId}'`);
  await T.say(++chat, '/start ' + l3.url.split('start=')[1]); assert.match(T.last(chat).text, /не подходит/); assert.equal((await rpc(q, 'telegram_state')).code, 'old');
});

t('один Telegram — один аккаунт, даже при двух нажатиях сразу', async () => {
  const a = await linked('Первый'), b = await player('Второй');
  const l = await rpc(b, 'telegram_link'); await T.say(a.chat, '/start ' + l.url.split('start=')[1]); assert.match(T.last(a.chat).text, /уже привязан к аккаунту/); assert.equal((await rpc(b, 'telegram_state')).code, 'busy');
  const c = await player(), d = await player(), id = ++chat, datas = [];
  for (const p of [c, d]) { await T.say(id, '/start ' + (await rpc(p, 'telegram_link')).url.split('start=')[1]); datas.push(T.last(id).keys[0].callback_data); }
  const press = (data) => T.update({ callback_query: { id: 'r', from: { id, is_bot: false, first_name: 'Р' }, message: { message_id: 1, chat: { id, type: 'private' } }, data } });
  await Promise.all(datas.map(press)); assert.equal(S.sql(`select count(*) from private.tg_links where user_id = ${id}`), '1');
  assert.equal(S.sql(`select count(*) from public.players where id in ('${c.playerId}', '${d.playerId}') and tg_ok`), '1');
});

t('подделанный запрос не проходит, повтор update_id ничего не делает, чужое не роняет', async () => {
  const id = ++chat, m = { message: { message_id: 1, from: { id, is_bot: false, first_name: 'А' }, chat: { id, type: 'private' }, text: '/start' } };
  for (const s of ['', 'x', 'z'.repeat(64)]) assert.equal(await T.update(m, s), 401); assert.equal(T.of(id).length, 0);
  assert.equal(await T.update({ ...m, update_id: 777 }), 200); assert.equal(await T.update({ ...m, update_id: 777 }), 200); assert.equal(T.of(id).length, 1);
  for (const u of [{}, { message: { chat: { id: -5, type: 'group' }, from: { id: 5 }, text: '/start' } }, { callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data: "y:'; drop" } }, { callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } } } }, { poll: {} }]) assert.equal(await T.update(u), 200, JSON.stringify(u));
  assert.equal((await fetch(S.url + '/functions/v1/telegram/hook', { method: 'POST', body: 'мусор' })).status, 400);
});

t('перебор стартовых кодов: после десяти промахов чат ждёт час', async () => {
  const id = ++chat; for (let i = 0; i < 10; i++) await T.say(id, '/start KUAAAAAAA' + 'ABCDEFGHJK'[i]);
  const p = await player(); await T.say(id, '/start ' + (await rpc(p, 'telegram_link')).url.split('start=')[1]); assert.match(T.last(id).text, /Слишком много/); assert.equal((await rpc(p, 'telegram_state')).code, 'new');
});

t('забытый пароль: код, новый пароль, выход везде, повтор кода не проходит', async () => {
  tries(); const p = await linked('Забывчивый'); await rpc(p, 'push_saves', { p_items: [] });
  assert.deepEqual(await account({ action: 'forgot', login: p.login.toUpperCase() }), { ok: true }); await until(() => /Код для нового пароля/.test(T.last(p.chat).text)); const c = code(p.chat);
  assert.ok(!S.sql('select string_agg(x::text, chr(10)) from private.tg_codes x').includes(c)); assert.ok(!S.sql('select coalesce(string_agg(x::text, chr(10)), chr(32)) from private.tg_outbox x').includes(`>${c}<`));
  assert.equal((await account({ action: 'reset', login: p.login, code: c, password: '123' })).code, 'BAD_PASSWORD');       // плохой пароль код не тратит
  assert.deepEqual(await account({ action: 'reset', login: p.login, code: c.slice(0, 3) + ' ' + c.slice(3), password: 'совсем-новый-1' }), { ok: true });
  await assert.rejects(rpc(p, 'push_saves', { p_items: [] }), { hint: 'AUTH_REQUIRED' }); assert.equal((await http(null, '/auth/v1/token?grant_type=refresh_token', { refresh_token: p.refresh })).status, 400);
  assert.ok((await signIn(p.login)).error_code); const s = await enter(p.login, 'совсем-новый-1'); await rpc(s, 'push_saves', { p_items: [] });      // войти можно сразу
  assert.equal((await account({ action: 'reset', login: p.login, code: c, password: 'ещё-один-новый' })).code, 'CODE_OLD');
  await S.flush(); assert.match(T.last(p.chat).text, /Пароль изменён/);
});

t('забытый пароль: по ответам не понять, есть ли логин; перебор и частота ограничены', async () => {
  tries(); const p = await linked(), q = await player(), ghost = 'nobody_here';                                          // q без Telegram
  const at = async (login) => { const r = []; r.push(await account({ action: 'forgot', login })); r.push(await account({ action: 'forgot', login }));
    for (let i = 0; i < 6; i++) r.push(await account({ action: 'reset', login, code: '00000' + i, password: 'новый-пароль-12' })); return JSON.stringify(r); };
  const answers = [await at(p.login), await at(ghost), await at(q.login)]; assert.equal(answers[0], answers[1]); assert.equal(answers[0], answers[2]);
  assert.match(answers[0], /через минуту/); assert.match(answers[0], /Осталось попыток: 4/); assert.match(answers[0], /CODE_OLD/);
  await until(() => /Код для нового/.test(T.last(p.chat).text)); assert.equal((await account({ action: 'reset', login: p.login, code: code(p.chat), password: 'новый-пароль-12' })).code, 'CODE_OLD', 'пять промахов сжигают код');
  S.sql("update private.tg_tries set at = at - interval '2 minutes'"); assert.equal((await account({ action: 'forgot', login: p.login })).ok, true);
  for (let i = 0; i < 3; i++) { S.sql("update private.tg_tries set at = at - interval '2 minutes'"); await account({ action: 'forgot', login: p.login }); }
  S.sql("update private.tg_tries set at = at - interval '2 minutes'"); assert.equal((await account({ action: 'forgot', login: p.login })).code, 'TOO_MANY', 'пять в час');
  const ip = { 'x-forwarded-for': '10.0.0.9' }; let last; for (let i = 0; i < 21; i++) last = await account({ action: 'forgot', login: 'ip_probe' + i }, null, ip); assert.equal(last.code, 'TOO_MANY', 'двадцать с адреса');
});

t('забытый пароль: «Это не я» гасит код; два запроса с одним кодом — один успех', async () => {
  tries(); const p = await linked(), had = T.of(p.chat).length; await account({ action: 'forgot', login: p.login }); await until(() => T.of(p.chat).length > had); const c = code(p.chat); await T.tap(p.chat, 'Это не я');
  assert.equal((await account({ action: 'reset', login: p.login, code: c, password: 'новый-пароль-12' })).code, 'CODE_OLD');
  tries(); await account({ action: 'forgot', login: p.login }); await until(() => /<code>/.test(T.last(p.chat).text)); const c2 = code(p.chat);
  const two = await Promise.all([1, 2].map((i) => account({ action: 'reset', login: p.login, code: c2, password: 'пароль-гонки-' + i }))); assert.equal(two.filter((x) => x.ok).length, 1);
});

t('смена Telegram: код в прежний чат, прежний получает прощание', async () => {
  tries(); const p = await linked(), old = p.chat; assert.equal((await account({ action: 'tg-code' })).ok, false);
  assert.equal((await account({ action: 'tg-code' }, p)).ok, true); await until(() => /меняет Telegram/.test(T.last(old).text));
  assert.equal((await rpc(p, 'telegram_change', { p_code: '000000' === code(old) ? '1' : '000000' })).code, 'BAD_CODE'); await assert.rejects(rpc(p, 'telegram_link'), { hint: 'LINKED' });
  assert.equal((await rpc(p, 'telegram_change', { p_code: code(old) })).ok, true); await link(p); await S.flush();
  assert.match(T.last(old).text, /привязан другой Telegram/); assert.equal(S.sql(`select user_id from private.tg_links where player_id = '${p.playerId}'`), String(p.chat)); await assert.rejects(rpc(p, 'telegram_link'), { hint: 'LINKED' });
});

t('прежнего чата нет: пароль, решение администратора, «Это не я» из прежнего чата', async () => {
  tries(); const p = await linked('Потерял'), old = p.chat;
  assert.equal((await account({ action: 'tg-request', password: 'не тот', why: 'x' }, p)).code, 'BAD_PASSWORD'); assert.equal((await account({ action: 'tg-request', password: PASS, why: 'Новый <i>номер</i>' }, p)).ok, true); await S.flush();
  assert.match(T.last(old).text, /без кода/); assert.equal((await rpc(p, 'telegram_state')).request, 'wait'); await assert.rejects(rpc(p, 'telegram_link'), { hint: 'LINKED' });
  await T.tap(old, 'Это не я, отменить'); assert.equal((await rpc(p, 'telegram_state')).request, null); await assert.rejects(rpc(boss, 'admin_telegram_decide', { p_id: p.playerId, p_yes: true }), /уже нет/);
  await account({ action: 'tg-request', password: PASS, why: 'Новый номер' }, p); assert.equal((await rpc(boss, 'admin_telegram')).requests[0].why, 'Новый номер');
  await rpc(boss, 'admin_telegram_decide', { p_id: p.playerId, p_yes: true }); assert.equal((await rpc(p, 'telegram_state')).request, 'ok'); await link(p); assert.notEqual(p.chat, old);
  S.sql('delete from private.tg_links where user_id is null'); await account({ action: 'tg-request', password: PASS, why: '' }, p); await rpc(boss, 'admin_telegram_decide', { p_id: p.playerId, p_yes: false }); assert.equal((await rpc(p, 'telegram_state')).request, null);
});

t('исключение: администратор разрешает вход без Telegram и убирает', async () => {
  const p = await player('Без телефона'); await rpc(p, 'telegram_ask'); const row = async () => (await rpc(boss, 'admin_telegram_people', { p_find: p.login }))[0]; assert.ok((await row()).asked);
  await rpc(boss, 'admin_telegram_exempt', { p_id: p.playerId, p_on: true }); await rpc(p, 'push_saves', { p_items: [] }); assert.equal((await row()).exempt, true); assert.equal((await row()).asked, null);
  await rpc(boss, 'admin_telegram_exempt', { p_id: p.playerId, p_on: false }); await assert.rejects(rpc(p, 'push_saves', { p_items: [] }), GATE);
});

t('администратору: свой Telegram, проверка связи, сообщение о каждом новом игроке — не в тихие часы', async () => {
  assert.equal((await setup({ action: 'test' })).code, 'NOT_LINKED'); await link(boss); await quiet(boss, false);
  assert.equal((await setup({ action: 'test' })).ok, true); assert.match(T.last(boss.chat).text, /Проверка связи/);
  const p = await player('Бакыт'); await S.flush(); assert.match(T.last(boss.chat).text, /Новый игрок/); assert.match(T.last(boss.chat).text, new RegExp(`Бакыт, логин ${p.login}`));
  await quiet(boss, true, 0, 23); if (S.sql("select extract(hour from now() at time zone 'Asia/Bishkek') < 23") === 't') { const had = T.of(boss.chat).length; await player('Ночной'); await S.flush(); assert.equal(T.of(boss.chat).length, had); } await quiet(boss, false);
});

t('приглашение не в сети: Telegram, комната ждёт 10 минут, отказ, опоздание, лимиты', async () => {
  const p = await linked('Зовущий'), q = await linked('Гость'); await quiet(q, false); await rpc(p, 'online_ping');
  const room = () => rpc(p, 'room_create', { p_game: 'tictac_u', p_state: {} }); let r = await room();
  const f = await rpc(p, 'players_find', { p_find: 'гость' }); assert.equal(f.find((x) => x.id === q.playerId).online, false); assert.ok(!JSON.stringify(f).includes('telegram') && !JSON.stringify(f).includes(q.login));
  const i = await rpc(p, 'invite_send', { p_to: q.playerId, p_room: r.id }); assert.equal(i.via, 'telegram'); await S.flush(); const m = T.last(q.chat); assert.match(m.text, /Зовущий зовёт в игру/); assert.match(m.keys[0].url, new RegExp(`\\?play=tictac&room=${r.id}$`));
  await assert.rejects(rpc(p, 'invite_send', { p_to: q.playerId, p_room: r.id }), /часто|уже отправлено/);
  await T.tap(q.chat, 'Не сейчас'); assert.equal(S.sql(`select payload->>'name' from realtime.sent where topic='player:${p.playerId}' and event='declined' order by 1 limit 1`), 'Гость');
  // пришёл по кнопке: хозяина на сайте нет — ему сообщение и возврат в комнату
  S.sql("update private.tg_outbox set created_at = created_at - interval '20 minutes'"); await rpc(p, 'invite_send', { p_to: q.playerId, p_room: r.id });
  assert.equal(await rpc(q, 'room_back', { p_id: r.id }), null); await rpc(p, 'online_leave'); await rpc(q, 'room_join', { p_id: r.id, p_player: '' }); await S.flush(); assert.match(T.last(p.chat).text, /уже в комнате/);
  const back = await rpc(p, 'room_back', { p_id: r.id }); assert.equal(back.seat, 0); assert.ok(back.token); assert.equal(back.status, 'playing');
  // не дождалась: комната закрыта, кнопка другая
  S.sql("update private.tg_outbox set created_at = created_at - interval '20 minutes'"); await rpc(q, 'online_leave'); r = await room(); await rpc(p, 'invite_send', { p_to: q.playerId, p_room: r.id }); await S.flush(); S.sql(`update private.rooms set wait_until = now() - interval '1 second' where id = '${r.id}'`);
  await assert.rejects(rpc(q, 'room_join', { p_id: r.id, p_player: '' }), /уже закрыта/); await S.flush(); assert.match(T.last(q.chat).text, /уже закрылась/); assert.equal(T.last(q.chat).keys[0].text, 'Позвать в ответ'); assert.equal(S.sql(`select status from private.rooms where id = '${r.id}'`), 'closed');
  // три одному за день
  S.sql("update private.tg_outbox set created_at = created_at - interval '20 minutes'"); r = await room(); await assert.rejects(rpc(p, 'invite_send', { p_to: q.playerId, p_room: r.id }), /На сегодня/);
  // нет Telegram, выключено, ночь — ответ один и тот же
  const none = await player(), off = await linked(), night = await linked(), why = []; await rpc(off, 'telegram_prefs', { p_off: ['net'] }); await quiet(night, true, 0, 23);
  if (S.sql("select extract(hour from now() at time zone 'Asia/Bishkek') < 23") === 't') { for (const x of [none, off, night]) why.push(await rpc(p, 'invite_send', { p_to: x.playerId, p_room: r.id }).catch((e) => e.hint + e.message)); assert.equal(new Set(why).size, 1); assert.match(why[0], /UNREACHABLE/); }
});

t('напоминания: точное время дневника — и ночью, остальное ждёт утра; выключатели и /stop', async () => {
  const p = await linked('Помнящий'), id = p.playerId, remind = (app, key, text, ago = '1 minute') => S.sql(`select private.remind('${id}', '${app}', '${key}', now() - interval '${ago}', '${text}')`), count = () => T.of(p.chat).length;
  await quiet(p, true, 0, 23); const night = S.sql("select extract(hour from now() at time zone 'Asia/Bishkek') < 23") === 't'; let had = count();
  remind('finance', 'a', 'Масло: пора'); remind('diary', 'b', 'Позвонить <маме>'); await S.flush(); if (night) assert.equal(count(), had + 1);
  assert.match(T.last(p.chat).text, /Мой дневник.*\n?Позвонить &lt;маме&gt;/s); await S.flush(); if (night) { assert.equal(count(), had + 1, 'второй раз не приходит'); await quiet(p, false); await S.flush(); assert.match(T.last(p.chat).text, /Масло/); }
  await quiet(p, false); had = count(); remind('diary', 'c', 'Раз'); remind('finance', 'd', 'Два'); await Promise.all([S.flush(), S.flush(), S.flush()]); assert.equal(count(), had + 1, 'несколько сразу — одним сообщением, без повторов'); assert.match(T.last(p.chat).text, /Раз[\s\S]*Два|Два[\s\S]*Раз/);
  remind('diary', 'e', 'Отложить'); await S.flush(); await T.tap(p.chat, 'Напомнить через час'); assert.equal(S.sql(`select count(*) from private.reminders where player_id = '${id}' and key = '~e' and due_at > now() + interval '59 minutes'`), '1');
  await rpc(p, 'telegram_prefs', { p_off: ['diary'] }); had = count(); remind('diary', 'f', 'Тихо'); await S.flush(); assert.equal(count(), had);
  await rpc(p, 'telegram_prefs', { p_off: [] }); await T.say(p.chat, '/stop'); assert.equal((await rpc(p, 'telegram_state')).stopped, true); had = count(); remind('diary', 'g', 'Стоп'); await S.flush(); assert.equal(count(), had);
  tries(); await account({ action: 'forgot', login: p.login }); await until(() => count() > had); assert.match(T.last(p.chat).text, /Код для нового/, 'коды /stop не выключает');
  await T.say(p.chat, '/start'); assert.equal((await rpc(p, 'telegram_state')).stopped, false); await T.say(p.chat, '/reminders'); assert.match(T.last(p.chat).text, /Мой дневник: да/); had = count(); remind('diary', 'h', 'Старое', '2 days'); await S.flush(); assert.equal(count(), had);
  await assert.rejects(rpc(p, 'telegram_prefs', { p_off: ['чужое'] })); await assert.rejects(rpc(p, 'telegram_prefs', { p_from: 24 }));
});

t('«Мой учёт»: напоминание по пробегу один раз «скоро» и один раз «пора»', async () => {
  const p = await linked('Водитель'); await quiet(p, false); const rev = {}, save = async (key, value) => { const r = await rpc(p, 'push_saves', { p_items: [{ key, value: JSON.stringify(value), base: rev[key] || 0 }] }); assert.equal(r[0].ok, true); rev[key] = Number(S.sql(`select rev from public.player_saves where player_id = '${p.playerId}' and key = '${key}'`)); return r; };
  const log = (km) => save('finance_auto', { v: 1, cars: [{ id: 'C1', n: 'Авто' }], log: [{ id: 'O1', d: '2026-01-01', c: 'C1', km: 1000 }, { id: 'O2', d: '2026-02-01', c: 'C1', km }] }), had = () => T.of(p.chat).filter((m) => /Мой учёт/.test(m.text)).length;
  await save('finance_extra', { v: 1, pcats: [], prods: [], buys: [], ev: [{ id: 'V1', n: 'Замена масла', km: 5000, b: 500, c: 'C1', x: 'секретное примечание 9000 сом', ok: 0 }] }); await log(2000); await S.flush(); assert.equal(had(), 0);
  await log(4600); await S.flush(); assert.equal(had(), 1); assert.match(T.last(p.chat).text, /Замена масла: осталось 400 км/); assert.ok(!/секрет|сом/.test(T.last(p.chat).text)); await log(4700); await S.flush(); assert.equal(had(), 1);
  await log(5001); await S.flush(); assert.equal(had(), 2); assert.match(T.last(p.chat).text, /Замена масла: пора/); await save('finance_auto', { v: 1, cars: 'мусор', log: 5 });
});

t('сбои: 429 ждёт, 403 не выгоняет, 500 повторяется, отзыв токена снимает требование', async () => {
  const p = await linked('Упорный'), id = p.playerId, say = (x) => S.sql(`select private.tg_say(${p.chat}, '${x}', null, 'msg', '${id}')`), due = () => S.sql("update private.tg_outbox set due_at = now() where sent_at is null and dead is null; update private.telegram set pause_until = null"); await quiet(p, false);
  const has = (x) => T.of(p.chat).filter((m) => m.text === x).length, send = (r) => { T.fail = (m) => (m === 'sendMessage' ? r : null); };
  say('позже'); send({ code: 429, retry: 40 }); await S.flush(); T.fail = null; await S.flush(); assert.equal(has('позже'), 0); assert.ok(Number(S.sql('select extract(epoch from pause_until - now()) from private.telegram')) > 30); due(); await S.flush(); assert.equal(has('позже'), 1); assert.equal(status(), 'on');
  say('повтор'); send({ code: 500 }); await S.flush(); T.fail = null; assert.equal(status(), 'on'); due(); await S.flush(); assert.equal(has('повтор'), 1);
  say('закрыто'); send({ code: 403 }); await S.flush(); T.fail = null; assert.equal((await rpc(p, 'telegram_state')).active, false); await rpc(p, 'push_saves', { p_items: [] }); assert.equal((await rpc(boss, 'admin_telegram')).issues[0].text, 'бот остановлен');
  await T.say(p.chat, '/start'); assert.equal((await rpc(p, 'telegram_state')).active, true); await T.update({ my_chat_member: { from: { id: p.chat, is_bot: false }, chat: { id: p.chat, type: 'private' }, new_chat_member: { status: 'kicked' } } }); assert.equal((await rpc(p, 'telegram_state')).active, false); await T.say(p.chat, '/start');
  // токен отозван: непривязанный входит по паролю, потом всё возвращается
  const q = await player(); await assert.rejects(rpc(q, 'push_saves', { p_items: [] }), GATE); say('после ремонта'); T.fail = () => ({ code: 401 }); await S.flush();
  assert.equal(status(), 'down'); await rpc(q, 'push_saves', { p_items: [] }); assert.equal(await rpc(null, 'telegram_on'), false); const a = await rpc(boss, 'admin_telegram'); assert.equal(a.works, false); assert.match(a.error, /отозван/); assert.ok(a.down);
  T.fail = null; await S.flush(); assert.equal(status(), 'on'); assert.equal(has('после ремонта'), 1); await assert.rejects(rpc(q, 'push_saves', { p_items: [] }), GATE);
  // серия обрывов подряд
  for (let i = 0; i < 3; i++) { say('обрыв' + i); T.fail = () => 'drop'; await S.flush(); due(); } assert.equal(status(), 'down'); T.fail = null; await S.flush(); assert.equal(status(), 'on');
  // расписание молчит 15 минут — требование тоже снимается; вебхук увели — бот считается неработающим
  S.sql("update private.telegram set ok_at = now() - interval '16 minutes'"); await rpc(q, 'push_saves', { p_items: [] }); await S.flush(); await assert.rejects(rpc(q, 'push_saves', { p_items: [] }), GATE);
  const h = T.hooks.get(12345678), url = h.url; h.url = 'https://чужой'; S.sql("update private.telegram set ok_at = now() - interval '5 minutes'"); await S.flush(); assert.equal(status(), 'down'); h.url = url; await S.flush(); assert.equal(status(), 'on');
});

t('замена и отключение бота; токена нет ни в ответах, ни в журналах', async () => {
  const p = await linked(), q = await player(); await connect(T.token2); assert.equal((await rpc(boss, 'admin_telegram')).bot, 'kuapp_second_bot'); assert.equal(T.hooks.size, 1); await rpc(p, 'push_saves', { p_items: [] });
  // опоздавший ответ по прежнему токену новому боту не мешает
  S.sql(`select public.tg_done(now() - interval '1 day', '[]'), public.tg_health(now() - interval '1 day', false, 401)`); assert.equal(status(), 'on');
  assert.equal((await setup({ action: 'disconnect' })).ok, true); assert.equal(status(), 'off'); await rpc(q, 'push_saves', { p_items: [] }); assert.equal(T.hooks.size, 0);
  const all = [...seen, ...logs, S.sql("select coalesce(string_agg(e::text, chr(10)), chr(32)) from public.app_events e"), S.sql('select t::text from private.telegram t'), S.sql("select string_agg(name || coalesce(secret, ''), ' ') from vault.secrets")].join('\n');
  for (const x of [T.token, T.token2, 'AAAAAAAAAAAAAAAAAAAA', 'BBBBBBBBBBBBBBBBBBBB']) assert.ok(!all.includes(x), 'токен виден'); await connect(); assert.equal(status(), 'on');
});

t('удалённый аккаунт освобождает Telegram', async () => {
  const p = await linked(), id = p.chat; await rpc(p, 'delete_my_account', { p_login: p.login }); assert.equal(S.sql(`select count(*) from private.tg_links where user_id = ${id}`), '0'); await link(await player(), id);
});

t('Студия языка: напоминание раз в день, занятие его отменяет, после пяти без ответа замолкает; замечания видит администратор', async () => {
  const none = await player(), p = await linked('Ученица'), id = p.playerId, due = () => S.sql(`select due_at > now() from private.reminders where player_id = '${id}' and app = 'dictionary' and key = 'daily' and sent_at is null`);
  const fire = async () => { S.sql(`update private.reminders set due_at = now() - interval '1 minute' where player_id = '${id}' and app = 'dictionary'`); const had = T.of(p.chat).length; await S.flush(); await S.flush(); return T.of(p.chat).slice(had); };
  await assert.rejects(rpc(none, 'lang_remind'), GATE); assert.equal((await rpc(boss, 'lang_remind')).telegram, S.sql(`select exists (select 1 from private.tg_links where player_id = '${boss.playerId}' and active)`) === 't'); await assert.rejects(rpc(null, 'lang_remind'));
  await quiet(p, false); for (const x of ['25:00', '7:5', 'утром']) await assert.rejects(rpc(p, 'lang_remind', { p_at: x }), /19:30/);
  assert.deepEqual(await rpc(p, 'lang_remind', { p_at: '19:30' }), { at: '19:30', telegram: true }); assert.equal(due(), 't');
  assert.equal(S.sql(`select to_char(due_at at time zone 'Asia/Bishkek', 'HH24:MI') from private.reminders where player_id = '${id}' and app = 'dictionary'`), '19:30');
  await rpc(p, 'lang_studied'); assert.equal(S.sql(`select (due_at at time zone 'Asia/Bishkek')::date = (now() at time zone 'Asia/Bishkek')::date + 1 from private.reminders where player_id = '${id}' and app = 'dictionary'`), 't', 'сегодня уже занимались');
  const said = []; for (let i = 0; i < 5; i++) { const m = await fire(); assert.equal(m.length, 1, 'сообщение ' + i); said.push(m[0].text); assert.equal(due() || 'нет', i < 4 ? 't' : 'нет'); }
  assert.match(said[0], /Студия языка/); assert.match(said[4], /Больше не напоминаю/); assert.equal((await fire()).length, 0);
  await rpc(p, 'lang_studied'); assert.equal(due(), 't', 'вернулся — напоминания тоже'); assert.deepEqual(await rpc(p, 'lang_remind', { p_at: '' }), { at: null, telegram: true }); assert.equal((await fire()).length, 0);

  await rpc(p, 'lang_report', { p_item: 'a0-01.1:gap2', p_note: 'тут подходят оба' }); await rpc(p, 'lang_report', { p_item: 'a0-01.1:gap2', p_note: 'исправлено' }); await rpc(none, 'lang_report', { p_item: "w:i'm" }).catch(() => {});
  for (const x of ['', '<b>', 'я']) await assert.rejects(rpc(p, 'lang_report', { p_item: x }), /Непонятное/); await assert.rejects(rpc(p, 'lang_reports'), /администратор/); await assert.rejects(rpc(null, 'lang_report', { p_item: 'a0-01.1:gap2' }));
  const l = await rpc(boss, 'lang_reports'), mine = l.filter((x) => x.item === 'a0-01.1:gap2'); assert.equal(mine.length, 1); assert.equal(mine[0].note, 'исправлено'); assert.ok(!(await rpc(boss, 'lang_reports', { p_done: mine[0].id })).some((x) => x.id === mine[0].id));
});
