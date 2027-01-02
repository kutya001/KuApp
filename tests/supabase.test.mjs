/* Проверка базы через настоящий Data API: аккаунты, права, очки, журнал, сохранения, комнаты, приглашения, управление, словарь, маркет, миры. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';

const skip = missing() || false;
let S;
before(async () => { if (!skip) S = await startStack(); });
after(async () => { await S?.stop(); });
const t = (name, fn) => test(name, { skip }, fn);

async function http(token, method, path, body, headers = {}) {
  const r = await fetch(S.url + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json', ...headers } });
  const txt = await r.text(); let d = null; try { d = txt ? JSON.parse(txt) : null; } catch { d = txt; }
  return { status: r.status, data: d };
}
async function rpc(token, fn, args = {}) {
  const r = await http(token, 'POST', '/rest/v1/rpc/' + fn, args);
  if (r.status >= 300) throw Object.assign(new Error(r.data?.message || r.status), { status: r.status, hint: r.data?.hint });
  return r.data;
}
const PASS = 'надёжный-пароль-1';
let n = 0;
const account = async (body, token, headers) => (await http(token, 'POST', '/functions/v1/account', body, headers)).data;
async function token(login, password = PASS) { return (await http(null, 'POST', '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password })).data; }
async function enter(login, password) { const s = await token(login, password); assert.ok(s.access_token, JSON.stringify(s)); const r = await rpc(s.access_token, 'session_start'); return { token: s.access_token, refresh: s.refresh_token, ...r, ...r.data }; }
/** Новый игрок; admin: true — администратор стенда. */
async function login({ name = 'Игрок', admin = false } = {}) {
  if (admin) return enter(ADMIN.login, ADMIN.password);
  const id = 'user' + ++n, r = await account({ action: 'register', login: id, password: PASS, name }); assert.equal(r.ok, true, r.error);
  return enter(id);
}

t('регистрация: логин, имя и пароль проверяются, повтор не проходит', async () => {
  const p = await login({ name: '  <b>Аня</b>  Ли ' });
  assert.match(p.playerId, /^P-[A-Z2-9]{6}$/); assert.equal(p.name, 'bАня/b Ли'); assert.equal(p.role, 'player'); assert.match(p.login, /^user\d+$/);
  const reg = (x) => account({ action: 'register', login: 'new_user', password: PASS, name: 'Имя', ...x });
  for (const [x, code] of [[{ login: 'ab' }, 'BAD_LOGIN'], [{ login: 'Вася' }, 'BAD_LOGIN'], [{ login: '-abc' }, 'BAD_LOGIN'], [{ login: 'admin' }, 'BAD_LOGIN'], [{ login: 'admin1' }, 'BAD_LOGIN'], [{ name: ' ' }, 'BAD_NAME'],
    [{ password: '1234567' }, 'BAD_PASSWORD'], [{ password: '12345678' }, 'BAD_PASSWORD'], [{ password: 'я'.repeat(40) }, 'BAD_PASSWORD'], [{ password: undefined }, 'BAD_PASSWORD'], [{ login: 'new_user', password: 'new_user' }, 'BAD_PASSWORD'],
    [{ login: p.login }, 'LOGIN_TAKEN'], [{ login: p.login.toUpperCase() }, 'LOGIN_TAKEN'], [{ action: 'взлом' }, 'INVALID']]) assert.equal((await reg(x)).code, code, JSON.stringify(x));
  const two = await Promise.all([reg({ login: 'race' }), reg({ login: 'race' })]);
  assert.equal(two.filter((r) => r.ok).length, 1); assert.equal(S.sql("select count(*) from public.players where login = 'race'"), '1');
});
t('регистрация: в обход функции нельзя, с одного адреса — не больше 10 в час', async () => {
  const before = S.sql('select count(*) from auth.users');
  for (const b of [{}, { email: 'x@players.kuapp.invalid', password: PASS }, { email: 'x@x.kg', password: PASS, data: { ticket: '00000000-0000-0000-0000-000000000000' } }]) assert.equal((await http(null, 'POST', '/auth/v1/signup', b)).status, 500);
  assert.equal(S.sql('select count(*) from auth.users'), before);
  assert.ok((await http(null, 'POST', '/rest/v1/rpc/signup_begin', { p_login: 'abc', p_name: 'abc' })).status >= 400);
  assert.equal((await http(null, 'POST', '/auth/v1/admin/users', { email: 'a@b' })).status, 403);
  const r = []; for (let i = 0; i < 11; i++) r.push((await account({ action: 'register', login: 'flood' + i, password: PASS, name: 'Имя' }, null, { 'x-forwarded-for': '1.2.3.4' })).code || 'ok');
  assert.deepEqual(r, [...Array(10).fill('ok'), 'TOO_MANY']);
});
t('вход: неверный пароль, профиль, смена имени, удаление себя', async () => {
  const p = await login(); assert.equal((await token(p.login, 'не тот пароль')).error_code, 'invalid_credentials');
  assert.equal((await rpc(p.token, 'current_profile')).login, p.login); assert.equal(await rpc(null, 'current_profile'), null);
  assert.equal((await rpc(p.token, 'update_profile', { p_name: ' Новое <имя> ' })).name, 'Новое имя'); await assert.rejects(rpc(p.token, 'update_profile', { p_name: 'я' }));
  await rpc(p.token, 'push_saves', { p_items: [{ key: 'a', value: '1' }] });
  await assert.rejects(rpc(p.token, 'delete_my_account', { p_login: 'другой' })); await rpc(p.token, 'delete_my_account', { p_login: p.login });
  assert.equal(await rpc(p.token, 'current_profile'), null); assert.equal((await token(p.login)).error_code, 'invalid_credentials');
  assert.equal(S.sql(`select (select count(*) from public.players where id='${p.playerId}') + (select count(*) from public.player_saves where player_id='${p.playerId}') + (select count(*) from public.app_events where who='${p.playerId}')`), '0');
  const a = await login({ admin: true }); await assert.rejects(rpc(a.token, 'delete_my_account', { p_login: ADMIN.login }));
});
t('управление: блокировка и выход действуют сразу, новый пароль, аккаунт прежнему игроку', async () => {
  const a = await login({ admin: true }), p = await login();
  await rpc(a.token, 'admin_update_player', { p_id: p.playerId, p_status: 'blocked' });
  assert.equal(await rpc(p.token, 'current_profile'), null); await assert.rejects(rpc(p.token, 'submit_score', { p_app_id: 'x', p_raw_score: 1, p_xp: 1 }), { hint: 'AUTH_REQUIRED' });
  assert.equal((await enter(p.login)).code, 'BLOCKED');
  await rpc(a.token, 'admin_update_player', { p_id: p.playerId, p_status: 'active' }); await new Promise((r) => setTimeout(r, 2100));
  const again = await enter(p.login); assert.equal(again.playerId, p.playerId); assert.equal(await rpc(p.token, 'current_profile'), null, 'старый токен не оживает');
  assert.equal((await account({ action: 'password', playerId: p.playerId, password: 'другой пароль 2' }, again.token)).code, 'FORBIDDEN');
  assert.equal((await account({ action: 'password', playerId: p.playerId, password: 'другой пароль 2' })).code, 'FORBIDDEN');
  assert.deepEqual(await account({ action: 'password', playerId: p.playerId, password: 'другой пароль 2' }, a.token), { ok: true });
  assert.equal(await rpc(again.token, 'current_profile'), null); assert.equal((await http(null, 'POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: again.refresh })).status, 400);
  assert.equal((await token(p.login)).error_code, 'invalid_credentials'); await new Promise((r) => setTimeout(r, 2100)); assert.equal((await enter(p.login, 'другой пароль 2')).ok, true);
  await assert.rejects(rpc(a.token, 'admin_update_player', { p_id: a.playerId, p_role: 'player' })); await assert.rejects(rpc(a.token, 'admin_delete_player', { p_id: a.playerId }));
  S.sql("insert into public.players(id,name,total_xp) values ('P-ABCDEF','Старый',70)");
  assert.equal((await account({ action: 'create', login: 'starik', password: PASS, name: 'Старый', playerId: 'P-ABCDEF' }, a.token)).ok, true);
  const old = await enter('starik'); assert.equal(old.playerId, 'P-ABCDEF'); assert.equal(old.total_xp, 70);
  assert.equal((await account({ action: 'create', login: 'starik2', password: PASS, name: 'Старый', playerId: 'P-ABCDEF' }, a.token)).code, 'NOT_FOUND');
  const list = await rpc(a.token, 'admin_players', { p_find: 'STARIK' }); assert.equal(list.total, 1); assert.equal(list.rows[0].id, 'P-ABCDEF'); assert.equal(list.rows[0].account, true);
  assert.equal((await rpc(a.token, 'admin_players', { p_find: '%' })).total, 0); assert.equal((await rpc(a.token, 'admin_players', { p_filter: 'admin' })).rows[0].login, ADMIN.login);
  assert.ok((await rpc(a.token, 'admin_overview')).players > 3); await rpc(a.token, 'admin_delete_player', { p_id: 'P-ABCDEF' }); assert.equal((await token('starik')).error_code, 'invalid_credentials');
});
t('права: служебное закрыто, таблицы нельзя менять напрямую', async () => {
  const p = await login(), q = await login();
  for (const tb of ['players', 'scores', 'app_events', 'play_time', 'matches', 'game_stats', 'player_saves', 'content_docs', 'market_products']) {
    const r = await http(p.token, 'POST', '/rest/v1/' + tb, {}); assert.ok([401, 403].includes(r.status), tb + ' ' + r.status);
    const u = await http(p.token, 'PATCH', '/rest/v1/' + tb + '?select=*', { x: 1 }); assert.ok(u.status >= 400, tb);
  }
  assert.deepEqual((await http(p.token, 'GET', '/rest/v1/players?select=id')).data, [{ id: p.playerId }]);
  assert.deepEqual((await http(p.token, 'GET', '/rest/v1/app_events')).data, []);
  assert.deepEqual((await http(p.token, 'GET', '/rest/v1/players?id=eq.' + q.playerId)).data, []);
  assert.equal((await http(null, 'GET', '/rest/v1/players')).status, 401);
  const args = { admin_update_player: { p_id: q.playerId, p_role: 'admin' }, admin_end_sessions: { p_id: q.playerId }, admin_delete_player: { p_id: q.playerId }, admin_account: { p_id: q.playerId, p_action: 'password' }, admin_overview: {}, admin_players: {}, admin_player: { p_id: q.playerId }, admin_kid_set: { p_id: q.playerId, p_set: { on: true } }, admin_kid_extra: { p_id: q.playerId, p_minutes: 5 },
    admin_rooms: {}, admin_access: {}, admin_access_app: { p_app: 'snake' }, admin_access_set: { p_items: [{ who: 'guest', app: 'snake', open: false }] }, admin_close_room: { p_id: 'AAAA' }, admin_telegram: {}, admin_telegram_people: {}, admin_telegram_exempt: { p_id: q.playerId, p_on: true }, admin_telegram_decide: { p_id: q.playerId, p_yes: true }, save_doc: { p_path: 'workouts/a.json', p_content: {} }, delete_doc: { p_path: 'workouts/a.json' } };
  const all = S.sql("select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'admin%'").split(',');
  assert.deepEqual(all, Object.keys(args).filter((k) => k.startsWith('admin')).sort(), 'новую функцию admin_* добавьте в проверку');
  for (const fn in args) await assert.rejects(rpc(p.token, fn, args[fn]), { hint: 'FORBIDDEN' }, fn);
  for (const fn of ['signup_begin', 'end_sessions', 'delete_account', 'write_event', 'random_code', 'send']) await assert.rejects(rpc(p.token, fn, {}));
  // каждая функция public без входа либо закрыта, либо явно разрешена гостю
  assert.equal(S.sql("select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and has_function_privilege('anon', p.oid, 'execute')"),
    'connect_scope,connect_token,current_profile,diary_commit,diary_find,diary_index,diary_list_save,diary_log,diary_read,diary_task_delete,diary_task_list,diary_task_save,diary_task_status,diary_undo,dict_rating,finance_commit,finance_log,finance_pull,log_event,my_access,ratings,room_get,room_leave,room_list,room_move,room_reset,session_stats,telegram_on');
  assert.equal(S.sql("select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and has_function_privilege('authenticated', p.oid, 'execute')"), 'can_listen,current_player,is_admin');
  assert.equal(S.sql("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind='r' and not c.relrowsecurity"), '0');
});
t('доступ: общие правила, личные отметки, новое приложение, проверки сервера и журнал', async () => {
  const a = await login({ admin: true }), p = await login({ name: 'Первый' }), q = await login({ name: 'Второй' });
  const mine = (u) => rpc(u?.token, 'my_access'), set = (...items) => rpc(a.token, 'admin_access_set', { p_items: items.map(([who, app, open]) => ({ who, app, open })) });
  const FRESH = ['kidschool', 'chess', 'company', 'battleship', 'flapball', 'onefill', 'sand', 'tower', 'escape', 'colorfill', 'ballrun', 'arrows', 'helix', 'paintmaze', 'woodblock', 'dots', 'checkers', 'durak', 'spider', 'skyhop', 'rubezh', 'toguz', 'namaz'];      // вышли после 6.0: администратор ещё не открыл
  const ids = JSON.parse(readFileSync(new URL('../apps/index.json', import.meta.url), 'utf8')).categories.flatMap((c) => c.games.map((g) => g.id)).filter((id) => !FRESH.includes(id)).sort();
  try {
    for (const u of [null, p]) { const m = await mine(u); assert.deepEqual([...m.open].sort(), ids); assert.deepEqual(m.later, []); assert.equal(m.all, false); }
    assert.equal((await mine(a)).all, true);
    await set(['guest', 'farm', false], ['guest', 'diary', false], ['user', 'diary', false], [p.playerId, 'diary', true], [p.playerId, 'tictac', false], [p.playerId, 'snake', false]);
    const g = await mine(null); assert.deepEqual(g.later, ['farm']); assert.ok(!g.open.includes('farm') && !g.open.includes('diary')); assert.ok(!JSON.stringify(g).includes('diary'), 'закрытое гостю не называется');
    const m = await mine(p); assert.ok(m.open.includes('diary') && m.open.includes('farm') && !m.open.includes('snake')); assert.deepEqual(m.later, []); assert.ok(!(await mine(q)).open.includes('diary'));
    // сервер не верит меню
    const no = (u, fn, args) => assert.rejects(rpc(u.token, fn, args), { hint: 'NO_ACCESS' }, fn), sc = { p_app_id: 'snake', p_raw_score: 1, p_xp: 1 };
    await no(p, 'submit_score', sc); await rpc(q.token, 'submit_score', sc); await no(q, 'submit_score', { ...sc, p_app_id: 'неизвестное' });
    await rpc(p.token, 'online_ping'); await rpc(q.token, 'online_ping'); await no(p, 'room_create', { p_game: 'tictac_u', p_state: {} }); await no(p, 'room_quick', { p_game: 'tictac' });
    const r = await rpc(q.token, 'room_create', { p_game: 'tictac_u', p_state: {} }); await no(p, 'room_join', { p_id: r.id, p_player: '' });
    const sees = async (u) => (await rpc(u?.token, 'room_list', { p_game: null })).rooms.some((o) => o.id === r.id); assert.equal(await sees(p), false); assert.equal(await sees(null), true);
    await assert.rejects(rpc(q.token, 'invite_send', { p_to: p.playerId, p_room: r.id }), /не открыта/);
    await set(['user', 'marketplace', false], ['user', 'dictionary', false]); await no(q, 'market_open', {}); await no(q, 'dict_submit_quiz', { p_words_learned: 1, p_quiz_score: 1 });
    const ask = { p_client: 'c', p_name: 'Claude', p_redirect: 'https://claude.ai/api/mcp/auth_callback', p_challenge: 'x'.repeat(43) };
    await no(q, 'connect_approve', { ...ask, p_scope: 'finance diary' }); await rpc(q.token, 'connect_approve', { ...ask, p_scope: 'finance' }); await rpc(p.token, 'connect_approve', { ...ask, p_scope: 'finance diary' });
    // выданное раньше подключение перестаёт открывать закрытое, а остальное работает
    const gid = S.sql(`select max(id) from private.connect_grants where player_id = '${p.playerId}'`), key = S.sql(`select private.connect_issue(${gid}, 'a', interval '1 hour')`);
    await rpc(null, 'diary_index', { p_token: key }); await set([p.playerId, 'diary', false]); await assert.rejects(rpc(null, 'diary_index', { p_token: key }), { hint: 'NO_ACCESS' }); await rpc(null, 'finance_pull', { p_token: key });
    // новое видит только администратор; «как у всех» убирает личную отметку
    await set([p.playerId, 'newgame', true]); assert.ok((await mine(p)).open.includes('newgame')); assert.ok(!JSON.stringify([await mine(q), await mine(null)]).includes('newgame'));
    await set([p.playerId, 'newgame', null], ['user', 'newgame', true]); assert.ok((await mine(q)).open.includes('newgame')); assert.deepEqual((await mine(null)).later.includes('newgame'), true);
    // таблица
    const d = await rpc(a.token, 'admin_access', { p_find: p.login }); assert.equal(d.total, 1); assert.deepEqual(d.rows[0].own, { diary: false, snake: false, tictac: false }); assert.deepEqual(d.rules.farm, { guest: false, user: true });
    const own = await rpc(a.token, 'admin_access', { p_own: true }); assert.deepEqual(own.rows.map((x) => x.id), [p.playerId]); assert.equal((await rpc(a.token, 'admin_access')).rows[0].admin, true);
    assert.deepEqual((await rpc(a.token, 'admin_access_app', { p_app: 'snake' })).rows, [{ id: p.playerId, name: 'Первый', open: false, kid: false }]);
    // всё или ничего, администратору закрыть нельзя
    for (const bad of [[['user', 'tetris', false], ['P-НЕТ', 'tetris', false]], [['user', 'tetris', null]], [[a.playerId, 'tetris', false]], [['user', '', true]], []]) await assert.rejects(set(...bad));
    assert.ok((await mine(q)).open.includes('tetris'));
    assert.match(S.sql("select string_agg(details || '/' || app_id, '; ') from public.app_events where type = 'admin_access'"), /Без регистрации: закрыто — diary, farm\/platform/);
    // заблокированный — как гость; удаление игрока убирает отметки
    await rpc(a.token, 'admin_delete_player', { p_id: p.playerId }); assert.equal(S.sql(`select count(*) from private.access_own where player_id = '${p.playerId}'`), '0');
  } finally { S.sql("delete from private.access_own; delete from private.access_rules where app_id = 'newgame'; update private.access_rules set guest = true, member = true"); }
});
t('очки: опыт считает сервер, рекорд, предел в день, повтор запроса', async () => {
  const p = await login(), total = async () => (await rpc(p.token, 'current_profile')).total_xp;
  const fin = (o = {}) => rpc(p.token, 'game_finish', { p_app: 'snake', p_key: crypto.randomUUID(), ...o });
  // прежняя копия сайта: сколько бы ни прислала, это одна партия
  await Promise.all([1, 2, 3, 4].map(() => rpc(p.token, 'submit_score', { p_app_id: 'snake', p_raw_score: 10.5, p_xp: 900 }))); assert.equal(await total(), 20);
  for (const xp of [-1, 1e6 + 1, null]) await assert.rejects(rpc(p.token, 'submit_score', { p_app_id: 'snake', p_raw_score: 0, p_xp: xp }));
  await assert.rejects(rpc(null, 'submit_score', { p_app_id: 'snake', p_raw_score: 0, p_xp: 1 })); await assert.rejects(rpc(null, 'game_finish', { p_app: 'snake', p_key: crypto.randomUUID() }));
  const g = (r) => [r.reason, r.xp];
  assert.deepEqual(g(await fin({ p_score: 10 })), ['play', 5]); assert.deepEqual(g(await fin({ p_score: 11 })), ['record', 30]); assert.deepEqual(g(await fin({ p_score: 11 })), ['play', 5]);
  assert.deepEqual(g(await fin({ p_result: 'win', p_score: 3 })), ['win', 20]); assert.deepEqual(g(await fin({ p_score: 5, p_mode: 'быстро' })), ['play', 5]);
  assert.deepEqual(g(await fin({ p_result: 'win' })), ['win', 15]); assert.deepEqual(g(await fin({ p_result: 'win' })), ['win', 0]); assert.equal(await total(), 100);          // предел в день
  // меньше — лучше; другая игра — свой предел; повтор той же партии не начисляет
  const k = crypto.randomUUID(), m = { p_app: 'minesweeper', p_lower: true, p_mode: 'easy' }; await fin({ ...m, p_score: 90, p_result: 'win' });
  assert.deepEqual(g(await fin({ ...m, p_score: 60, p_result: 'win', p_key: k })), ['record', 30]); assert.deepEqual(g(await fin({ ...m, p_score: 1, p_key: k })), ['repeat', 30]); assert.equal(await total(), 150);
  for (const bad of [{ p_result: 'много' }, { p_result: null }, { p_key: null }]) await assert.rejects(fin(bad));
  assert.equal((await rpc(p.token, 'current_profile')).rated_xp, 0);
});
t('напоминания: поставить, передвинуть, убрать', async () => {
  const p = await login(), set = (due, text = 'Дело') => S.sql(`select private.remind('${p.playerId}', 'diary', 't1', ${due}, '${text}')`), row = () => S.sql(`select text || '/' || (sent_at is null) from private.reminders where player_id = '${p.playerId}'`);
  await set("'2030-01-01'"); S.sql('update private.reminders set sent_at = now()'); await set("'2030-01-01'", 'Новое имя'); assert.equal(row(), 'Новое имя/false'); await set("'2030-01-02'"); assert.equal(row(), 'Дело/true'); await set('null'); assert.equal(row(), '');
});
t('журнал: гость не подделает игрока и вход; статистика обезличена', async () => {
  const p = await login(), a = await login({ admin: true });
  await rpc(p.token, 'log_event', { p_app_id: 'snake', p_type: 'session', p_details: '120' });
  await rpc(null, 'log_event', { p_app_id: 'snake', p_type: 'session', p_details: '999999', p_guest: 'Гость ABCDEF' });
  await rpc(null, 'log_event', { p_app_id: 'x', p_type: 'login', p_details: 'фальшивка', p_guest: p.playerId });
  const ev = (await http(a.token, 'GET', '/rest/v1/app_events?order=id.desc&limit=2')).data;
  assert.equal(ev[0].type, 'app_login'); assert.equal(ev[0].who, 'Гость'); assert.equal(ev[1].details, '86400');
  const pub = JSON.stringify(await rpc(null, 'session_stats')); assert.ok(!pub.includes(p.playerId)); assert.match(pub, /Игрок [0-9A-F]{5}/);
  const mine = (await rpc(p.token, 'session_stats')).find((r) => r.is_me); assert.equal(mine.who, p.playerId); assert.equal(mine.seconds, 120);
  assert.ok((await rpc(a.token, 'session_stats')).some((r) => r.who === p.playerId));
});
t('сохранения: версия, конфликт, удаление, чужие не видны', async () => {
  const p = await login(), q = await login(); const push = (tok, ...i) => rpc(tok, 'push_saves', { p_items: i });
  assert.deepEqual(await push(p.token, { key: 'snake_best', value: '10', base: 0 }), [{ key: 'snake_best', ok: true, rev: 1 }]);
  assert.equal((await push(p.token, { key: 'snake_best', value: '20', base: 1 }))[0].rev, 2);
  assert.deepEqual(await push(p.token, { key: 'snake_best', value: '15', base: 1 }), [{ key: 'snake_best', ok: false, rev: 2, value: '20' }]);
  assert.equal((await push(p.token, { key: 'snake_best', value: '20', base: 0 }))[0].ok, true);
  assert.equal((await push(p.token, { key: 'snake_best', value: null, base: 2 }))[0].rev, 3);
  assert.deepEqual((await http(q.token, 'GET', '/rest/v1/player_saves')).data, []);
  await assert.rejects(push(null, { key: 'a', value: '1' }));
});
t('документы: пишет только администратор, версия защищает от перезаписи', async () => {
  const a = await login({ admin: true }); const path = 'workouts/Утро 1.json';
  assert.equal(await rpc(a.token, 'save_doc', { p_path: path, p_content: { a: 1 } }), 1);
  assert.equal(await rpc(a.token, 'save_doc', { p_path: path, p_content: { a: 2 }, p_base: 1 }), 2);
  await assert.rejects(rpc(a.token, 'save_doc', { p_path: path, p_content: { a: 3 }, p_base: 1 }), { hint: 'CONFLICT' });
  assert.deepEqual((await http(null, 'GET', '/rest/v1/content_docs?select=content')).data, [{ content: { a: 2 } }]);
  await assert.rejects(rpc(a.token, 'save_doc', { p_path: '../x.json', p_content: {} }));
  await rpc(a.token, 'delete_doc', { p_path: path, p_base: 2 });
});
t('комнаты: полная партия, устаревший ход, раунд, выход', async () => {
  const [p, q] = [await login({ name: 'Аня' }), await login({ name: 'Аня' })]; await rpc(p.token, 'online_ping');
  const c = await rpc(p.token, 'room_create', { p_game: 'tictac', p_player: 'Чужое имя', p_state: { b: [] }, p_meta: { label: '3x3' } });
  assert.match(c.id, /^[A-Z2-9]{4}$/); assert.equal(c.seat, 0); assert.equal(c.status, 'waiting');
  assert.equal((await rpc(null, 'room_list', { p_game: 'tictac' })).rooms[0].id, c.id);
  const j = await rpc(q.token, 'room_join', { p_id: c.id.toLowerCase(), p_player: 'Аня' });
  assert.deepEqual(j.players, ['Аня', 'Аня (2)']); assert.equal(j.seat, 1); assert.equal(j.status, 'playing'); assert.equal(j.ver, 2);
  await assert.rejects(rpc((await login()).token, 'room_join', { p_id: c.id, p_player: 'x' }), /уже идёт/); await assert.rejects(rpc(p.token, 'room_join', { p_id: c.id, p_player: 'x' }), /ваша комната/);
  const mv = (tok, ver, turn, x = {}) => rpc(null, 'room_move', { p_id: c.id, p_token: tok, p_ver: ver, p_state: { b: [1] }, p_turn: turn, p_move: { i: 0 }, ...x });
  await assert.rejects(mv(j.token, 2, 0), /не ваш ход/); await assert.rejects(mv('00000000-0000-0000-0000-000000000000', 2, 0), /не участник/);
  assert.equal((await mv(c.token, 1, 1)).stale, true);
  const m = await mv(c.token, 2, 1); assert.equal(m.turn, 1); assert.deepEqual(m.lastMove.move, { i: 0 }); assert.equal(m.token, undefined); assert.equal(m.state, undefined);
  assert.equal((await rpc(null, 'room_get', { p_id: c.id, p_ver: 3 })).unchanged, true);
  assert.equal((await rpc(null, 'room_get', { p_id: c.id, p_ver: 2, p_token: j.token })).seat, 1);
  assert.equal((await mv(j.token, 3, 0, { p_finished: true })).status, 'finished');
  const rs = (tok) => rpc(null, 'room_reset', { p_id: c.id, p_token: tok, p_state: {}, p_round: 1, p_turn: 1 });
  assert.equal((await rs(c.token)).round, 2); assert.equal((await rs(j.token)).round, 2);
  await assert.rejects(mv(j.token, 5, 0, { p_state: { s: 'x'.repeat(61000) } }), /слишком большое/);
  const l = await rpc(null, 'room_leave', { p_id: c.id, p_token: j.token }); assert.equal(l.status, 'closed'); assert.equal(l.leftBy, 1);
  await assert.rejects(rs(c.token), /покинул/); await assert.rejects(rpc(null, 'room_create', { p_game: 'x', p_player: 'x', p_state: {} }));
  assert.ok(Number(S.sql(`select count(*) from realtime.sent where topic='room:${c.id}' and payload ? 'state' and not payload ? 'token'`)) >= 4);
});
t('итоги партии: оба подтвердили или проигравший признал; один раз за раунд', async () => {
  const [p, q] = [await login({ name: 'Первый' }), await login({ name: 'Второй' })];
  const c = await rpc(p.token, 'room_create', { p_game: 'tictac_u', p_state: {} }), j = await rpc(q.token, 'room_join', { p_id: c.id, p_player: '' });
  const res = (r, winner, round) => rpc(r === c ? p.token : q.token, 'room_result', { p_id: c.id, p_token: r.token, p_round: round, p_winner: winner }), stat = (id) => S.sql(`select wins||'/'||losses||'/'||draws from public.game_stats where player_id='${id}' and game='tictac'`);
  const end = (tok, ver) => rpc(null, 'room_move', { p_id: c.id, p_token: tok, p_ver: ver, p_state: {}, p_turn: 1, p_finished: true }), again = (round) => rpc(null, 'room_reset', { p_id: c.id, p_token: c.token, p_state: {}, p_round: round, p_turn: 0 });
  assert.equal(await res(c, 1, 1), false, 'партия ещё не доиграна'); await end(c.token, 2);
  assert.equal(await res(c, 0, 1), false, 'одной победы на словах мало'); assert.equal(await res(j, 1, 1), false, 'спорный итог'); assert.equal(stat(p.playerId), '');
  assert.equal(await res(j, 0, 1), true); assert.equal(await res(j, 0, 1), true); assert.equal(stat(p.playerId), '1/0/0'); assert.equal(stat(q.playerId), '0/1/0');
  const r2 = await again(1); await end(c.token, r2.ver); assert.equal(await res(c, -1, 2), false); assert.equal(await res(j, -1, 2), true); assert.equal(stat(p.playerId), '1/0/1');
  // рейтинговый опыт: только победителю и не больше трёх раз в день с одним соперником
  const xp = async (u) => { const v = await rpc(u.token, 'current_profile'); return [v.total_xp, v.rated_xp]; }; assert.deepEqual(await xp(p), [30, 20]); assert.deepEqual(await xp(q), [10, 0]);
  const h = await rpc(q.token, 'online_home'); assert.deepEqual(h.recent.map((m) => m.result), ['d', 'l']); assert.equal(h.recent[0].name, 'Первый');
  assert.equal((await rpc(q.token, 'ratings')).wins.find((x) => x.name === 'Первый').wins, 1); assert.ok(!JSON.stringify(await rpc(null, 'ratings')).includes('Первый'));
  for (let i = 3; i <= 6; i++) { const v = await again(i - 1); await end(c.token, v.ver); assert.equal(await res(j, 0, i), true); }
  assert.equal((await xp(p))[1], 60); assert.equal((await xp(p))[0], 100);
});
t('быстрая игра и приглашения', async () => {
  const [p, q, x] = [await login({ name: 'Зов' }), await login({ name: 'Гость1' }), await login()]; const quick = (u, state) => rpc(u.token, 'room_quick', { p_game: 'wallrush', p_state: state });
  assert.equal(await quick(p), null); for (const u of [p, q]) await rpc(u.token, 'online_ping', { p_app: 'wallrush' });
  const c = await quick(p, { a: 1 }); assert.equal(c.status, 'waiting'); assert.equal(await quick(p), null, 'к себе не подсаживает');
  const j = await quick(q); assert.equal(j.id, c.id); assert.equal(j.seat, 1); assert.deepEqual(j.state, { a: 1 });
  const pair = await Promise.all([quick(p, {}), quick(q, {})]); assert.equal(pair[0].id, pair[1].id, 'двое одновременно встречаются');
  // приглашение: комната не видна посторонним
  const r = await rpc(p.token, 'room_create', { p_game: 'reversi_6', p_state: {}, p_meta: { label: '6×6' }, p_open: false });
  assert.deepEqual((await rpc(q.token, 'room_list', { p_game: 'reversi_6' })).rooms, []);
  await assert.rejects(rpc(p.token, 'invite_send', { p_to: x.playerId, p_room: r.id }), /вышел/); await assert.rejects(rpc(q.token, 'invite_send', { p_to: p.playerId, p_room: r.id }), /закрыта/);
  await rpc(p.token, 'invite_send', { p_to: q.playerId, p_room: r.id }); await assert.rejects(rpc(p.token, 'invite_send', { p_to: q.playerId, p_room: r.id }), /часто/);
  const [i] = (await rpc(q.token, 'online_ping')).invites; assert.equal(i.name, 'Зов'); assert.equal(i.app, 'reversi'); assert.equal(i.label, '6×6'); assert.equal(i.room, r.id);
  assert.equal(S.sql(`select payload->>'id' from realtime.sent where topic='player:${q.playerId}' and event='invite'`), i.id);
  await rpc(x.token, 'invite_decline', { p_id: i.id }); assert.equal((await rpc(q.token, 'online_ping')).invites.length, 1); await rpc(q.token, 'invite_decline', { p_id: i.id });
  assert.equal(S.sql(`select payload->>'name' from realtime.sent where topic='player:${p.playerId}' and event='declined'`), 'Гость1'); assert.equal((await rpc(q.token, 'online_ping')).invites.length, 0);
  // каналы: слушать может только участник
  const hear = (u, topic) => S.sql(`set request.jwt.claims = '${JSON.stringify({ sub: S.sql(`select auth_uid from public.players where id='${u.playerId}'`), iat: 4e9 })}'; select private.can_listen('${topic}')`);
  assert.deepEqual([hear(p, 'room:' + r.id), hear(q, 'room:' + r.id), hear(q, 'player:' + q.playerId), hear(p, 'player:' + q.playerId), hear(p, 'другое')], ['t', 'f', 't', 'f', 'f']);
  const a = await login({ admin: true }); assert.ok((await rpc(a.token, 'admin_rooms')).some((o) => o.id === r.id)); await rpc(a.token, 'admin_close_room', { p_id: r.id });
  await assert.rejects(rpc(q.token, 'room_join', { p_id: r.id, p_player: '' }), /закрыта/); await rpc(q.token, 'online_leave'); assert.ok(!(await rpc(p.token, 'online_players')).some((o) => o.id === q.playerId));
});
t('словарь: гость читает, игрок меняет, рейтинг свой', async () => {
  const p = await login(); const ret = { prefer: 'return=representation' };
  assert.equal((await http(null, 'POST', '/rest/v1/dict_languages', { code: 'ru', name: 'Русский' })).status, 401);
  assert.equal((await http(p.token, 'POST', '/rest/v1/dict_languages', { code: 'ru', name: 'Русский' })).status, 201);
  const w = (await http(p.token, 'POST', '/rest/v1/dict_words', { category: 'g', lang_from: 'ru', word_from: 'да', lang_to: 'en', word_to: 'yes' }, ret)).data[0];
  assert.equal((await http(p.token, 'PATCH', '/rest/v1/dict_words?id=eq.' + w.id, { word_to: 'yeah' }, ret)).data[0].word_to, 'yeah');
  assert.equal((await http(null, 'GET', '/rest/v1/dict_words')).data.length, 1);
  await rpc(p.token, 'dict_submit_quiz', { p_words_learned: 3, p_quiz_score: 80 }); await rpc(p.token, 'dict_submit_quiz', { p_words_learned: 5, p_quiz_score: 140 });
  const r = (await rpc(p.token, 'dict_rating'))[0]; assert.equal(r.quizzes_done, 2); assert.equal(r.quiz_score, 100); assert.equal(r.login, 'Игрок'); assert.equal(r.is_me, true);
  assert.match((await rpc(null, 'dict_rating'))[0].login, /^Игрок /);
});
t('маркет: товар, заявка по шагам, чат, уведомления, чужие контакты скрыты', async () => {
  const s = await login({ name: 'Продавец' }), b = await login({ name: 'Покупатель' }), x = await login();
  const prod = { category: 'goods', type: 'materials', group: 'brick', name: 'Кирпич', price: 14.5, unit: 'шт', chars: { a: 'б' } };
  await assert.rejects(rpc(s.token, 'market_save_product', { p: prod }), /продавец/);
  await rpc(s.token, 'market_save_profile', { p: { role: 'seller', email: 's@x.kg', phone: '+996555000000', emailVerified: true, verified: 2 } });
  let d = await rpc(s.token, 'market_save_product', { p: prod }); const pid = d.products[0].id;
  d = await rpc(b.token, 'market_open'); const seller = d.users.find((u) => u.id !== d.me);
  assert.equal(d.products[0].price, 14.5); assert.equal(seller.email, ''); assert.equal(seller.phone, '');
  await rpc(b.token, 'market_view_product', { p_id: pid });
  d = await rpc(b.token, 'market_create_request', { p_product: pid, p_quantity: 10, p_comment: 'к дому' }); const r = d.requests[0];
  assert.equal(r.totalPrice, 145); assert.equal(d.users.find((u) => u.id === seller.id).phone, '+996555000000');
  await assert.rejects(rpc(b.token, 'market_set_request_status', { p_id: r.id, p_status: 'completed' }));
  await assert.rejects(rpc(x.token, 'market_set_request_status', { p_id: r.id, p_status: 'rejected' }), /не найдена/);
  d = await rpc(s.token, 'market_open'); assert.match(d.notifications[0].text, /Покупатель/); assert.equal(d.products[0].views, 1);
  for (const st of ['assigned', 'processing', 'completed']) await rpc(s.token, 'market_set_request_status', { p_id: r.id, p_status: st });
  await assert.rejects(rpc(x.token, 'market_delete_product', { p_id: 'не uuid' }));
  await rpc(x.token, 'market_delete_product', { p_id: pid }); assert.equal((await rpc(x.token, 'market_open')).products.length, 1);
  await assert.rejects(rpc(x.token, 'market_save_product', { p: { ...prod, id: pid } }), /не найден/);
  d = await rpc(b.token, 'market_open_chat', { p_with: seller.id }); const chat = d.chats[0].id;
  await rpc(b.token, 'market_send_message', { p_chat: chat, p_text: 'Здравствуйте' }); await assert.rejects(rpc(x.token, 'market_send_message', { p_chat: chat, p_text: 'x' }));
  assert.equal((await rpc(s.token, 'market_open')).chats[0].messages[0].text, 'Здравствуйте'); assert.equal((await rpc(x.token, 'market_open')).chats.length, 0);
  assert.equal((await rpc(b.token, 'market_read_notifications')).notifications.every((n) => n.read), true);
  await rpc(s.token, 'market_delete_product', { p_id: pid }); assert.equal((await rpc(b.token, 'market_open')).requests[0].productId, null);
});
t('КуКрафт: свои миры, чужие недоступны', async () => {
  const p = await login(), q = await login(); const up = { prefer: 'resolution=merge-duplicates' };
  for (const at of [1, 2]) assert.ok((await http(p.token, 'POST', '/rest/v1/kucraft_worlds', { world_id: 'w1', meta: { name: 'Мир' }, data: '{}', saved_at: at }, up)).status < 300);
  assert.equal((await http(p.token, 'GET', '/rest/v1/kucraft_worlds')).data[0].saved_at, 2);
  assert.deepEqual((await http(q.token, 'GET', '/rest/v1/kucraft_worlds')).data, []);
  assert.equal((await http(q.token, 'POST', '/rest/v1/kucraft_worlds', { player_id: p.playerId, world_id: 'w9', meta: {} })).status, 403);
});

/* На сервере включён safeupdate: update и delete без where в запросах сайта он отклоняет. На стенде этого модуля нет, поэтому смотрим сам текст функций. */
test('функции базы не меняют таблицы без where', { skip }, () => {
  const all = JSON.parse(S.sql("select json_agg(json_build_object('f', p.proname, 's', p.prosrc)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private')"));
  const bad = all.flatMap(({ f, s }) => (s.replace(/--[^\n]*/g, '').replace(/\/\*[^]*?\*\//g, '').match(/\b(?:update\s+(?!set\b)[\w.]+(?:\s+(?:as\s+)?\w+)?\s+set\b|delete\s+from\s+[\w.]+)[^;]*/gi) || [])
    .filter((q) => !/\bwhere\b/i.test(q)).map((q) => f + ': ' + q.slice(0, 80)));
  assert.ok(all.length > 200); assert.deepEqual(bad, []);
});
