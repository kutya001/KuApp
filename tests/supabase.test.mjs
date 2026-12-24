/* Проверка базы через настоящий Data API: вход, права, очки, журнал, сохранения, комнаты, словарь, маркет, миры. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, missing, CODES } from './supabase-stack.mjs';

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
const anon = async () => (await http(null, 'POST', '/auth/v1/signup', {})).data.access_token;
async function login(code = CODES.player, extra = {}) {
  const token = await anon(); const r = await rpc(token, 'login_with_code', { p_code: code, ...extra });
  assert.equal(r.ok, true, r.error); return { token, ...r.data };
}

t('вход: новый игрок, профиль, выход', async () => {
  const p = await login(CODES.player, { p_name: '  <b>Аня</b> ' });
  assert.match(p.playerId, /^P-[A-Z2-9]{6}$/); assert.equal(p.name, 'bАня/b'); assert.equal(p.role, 'player'); assert.equal(p.secret.length, 48);
  assert.equal((await rpc(p.token, 'current_profile')).login, p.login);
  await rpc(p.token, 'logout_player'); assert.equal(await rpc(p.token, 'current_profile'), null);
  assert.equal(await rpc(null, 'current_profile'), null);
});
t('вход: без анонимной сессии и с пустым кодом', async () => {
  await assert.rejects(rpc(null, 'login_with_code', { p_code: CODES.player }));
  const r = await rpc(await anon(), 'login_with_code', { p_code: ' ' }); assert.equal(r.code, 'BAD_CODE');
});
t('повторный вход: свой секрет подходит, чужой ID без секрета — нет', async () => {
  const p = await login();
  const again = await login(CODES.player, { p_player_id: p.playerId, p_secret: p.secret }); assert.equal(again.playerId, p.playerId);
  const r = await rpc(await anon(), 'login_with_code', { p_code: CODES.player, p_player_id: p.playerId }); assert.equal(r.code, 'OTHER_DEVICE');
});
t('перенос на другое устройство — один раз', async () => {
  const p = await login(); const { code } = await rpc(p.token, 'create_link_code');
  const t2 = await anon(); const r = await rpc(t2, 'login_with_link', { p_code: code.toLowerCase().replace(/^(.{4})/, '$1-') });
  assert.equal(r.data.playerId, p.playerId); assert.ok(r.data.secret);
  assert.equal((await rpc(await anon(), 'login_with_link', { p_code: code })).code, 'BAD_CODE');
});
t('перенесённый из таблицы игрок забирает свой ID первым входом', async () => {
  S.sql("insert into public.players(id,name,total_xp) values ('P-ABCDEF','Старый',70)");
  const p = await login(CODES.player, { p_player_id: 'P-ABCDEF' }); assert.equal(p.total_xp, 70); assert.equal(p.name, 'Старый');
  assert.equal((await rpc(await anon(), 'login_with_code', { p_code: CODES.player, p_player_id: 'P-ABCDEF' })).code, 'OTHER_DEVICE');
});
t('лимит неверных кодов на известный ID', async () => {
  const p = await login(); const tok = await anon(); const a = { p_code: 'не тот', p_player_id: p.playerId, p_secret: p.secret };
  for (let i = 0; i < 5; i++) assert.equal((await rpc(tok, 'login_with_code', a)).code, 'BAD_CODE');
  assert.equal((await rpc(tok, 'login_with_code', { ...a, p_code: CODES.player })).code, 'TOO_MANY');
});
t('ID администратора нельзя занять по коду игрока; заблокированный не входит', async () => {
  const a = await login(CODES.admin); assert.equal(a.role, 'admin');
  assert.equal((await rpc(await anon(), 'login_with_code', { p_code: CODES.player, p_player_id: a.playerId, p_secret: a.secret })).code, 'ADMIN_ID');
  const p = await login(); await rpc(a.token, 'admin_update_player', { p_id: p.playerId, p_status: 'blocked' });
  assert.equal(await rpc(p.token, 'current_profile'), null);
  await assert.rejects(rpc(p.token, 'submit_score', { p_app_id: 'x', p_raw_score: 1, p_xp: 1 }), { hint: 'AUTH_REQUIRED' });
  assert.equal((await rpc(await anon(), 'login_with_code', { p_code: CODES.player, p_player_id: p.playerId, p_secret: p.secret })).code, 'BLOCKED');
  await assert.rejects(rpc(a.token, 'admin_update_player', { p_id: a.playerId, p_role: 'player' }));
});
t('код для входа от администратора: игрок возвращается под своим ID после сброса устройств', async () => {
  const a = await login(CODES.admin), p = await login();
  await rpc(a.token, 'admin_reset_devices', { p_id: p.playerId }); assert.equal(await rpc(p.token, 'current_profile'), null);
  const { code } = await rpc(a.token, 'admin_create_link_code', { p_id: p.playerId }), tk = await anon();
  assert.equal((await rpc(tk, 'login_with_link', { p_code: code })).data.playerId, p.playerId);
  assert.equal((await rpc(await anon(), 'login_with_link', { p_code: code })).code, 'BAD_CODE');
});
t('права: служебное закрыто, таблицы нельзя менять напрямую', async () => {
  const p = await login(), q = await login();
  for (const tb of ['players', 'scores', 'app_events', 'player_saves', 'content_docs', 'market_products']) {
    const r = await http(p.token, 'POST', '/rest/v1/' + tb, {}); assert.ok([401, 403].includes(r.status), tb + ' ' + r.status);
    const u = await http(p.token, 'PATCH', '/rest/v1/' + tb + '?select=*', { x: 1 }); assert.ok(u.status >= 400, tb);
  }
  assert.deepEqual((await http(p.token, 'GET', '/rest/v1/players?select=id')).data, [{ id: p.playerId }]);
  assert.deepEqual((await http(p.token, 'GET', '/rest/v1/app_events')).data, []);
  assert.deepEqual((await http(p.token, 'GET', '/rest/v1/players?id=eq.' + q.playerId)).data, []);
  assert.equal((await http(null, 'GET', '/rest/v1/players')).status, 401);
  for (const fn of ['admin_update_player', 'admin_set_access_code', 'admin_reset_devices', 'admin_create_link_code', 'save_doc', 'delete_doc']) {
    const args = { admin_update_player: { p_id: q.playerId, p_role: 'admin' }, admin_set_access_code: { p_role: 'admin', p_code: 'qwerty1' }, admin_reset_devices: { p_id: q.playerId }, admin_create_link_code: { p_id: q.playerId }, save_doc: { p_path: 'workouts/a.json', p_content: {} }, delete_doc: { p_path: 'workouts/a.json' } }[fn];
    await assert.rejects(rpc(p.token, fn, args), { hint: 'FORBIDDEN' }, fn);
  }
  for (const fn of ['set_access_code', 'write_event', 'bind_session', 'random_code']) await assert.rejects(rpc(p.token, fn, {}));
  // каждая функция public без входа либо закрыта, либо явно разрешена гостю
  assert.equal(S.sql("select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and has_function_privilege('anon', p.oid, 'execute')"),
    'current_profile,dict_rating,log_event,room_get,room_leave,room_list,room_move,room_reset,session_stats');
  assert.equal(S.sql("select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and has_function_privilege('authenticated', p.oid, 'execute')"), 'current_player,is_admin');
  assert.equal(S.sql("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind='r' and not c.relrowsecurity"), '0');
});
t('очки: сумма XP и границы', async () => {
  const p = await login();
  await Promise.all([1, 2, 3, 4].map(() => rpc(p.token, 'submit_score', { p_app_id: 'snake', p_raw_score: 10.5, p_xp: 5.4 })));
  assert.equal((await rpc(p.token, 'current_profile')).total_xp, 20);
  for (const xp of [-1, 1e6 + 1, null]) await assert.rejects(rpc(p.token, 'submit_score', { p_app_id: 'snake', p_raw_score: 0, p_xp: xp }));
  await assert.rejects(rpc(null, 'submit_score', { p_app_id: 'snake', p_raw_score: 0, p_xp: 1 }));
});
t('журнал: гость не подделает игрока и вход; статистика обезличена', async () => {
  const p = await login(), a = await login(CODES.admin);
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
  const a = await login(CODES.admin); const path = 'workouts/Утро 1.json';
  assert.equal(await rpc(a.token, 'save_doc', { p_path: path, p_content: { a: 1 } }), 1);
  assert.equal(await rpc(a.token, 'save_doc', { p_path: path, p_content: { a: 2 }, p_base: 1 }), 2);
  await assert.rejects(rpc(a.token, 'save_doc', { p_path: path, p_content: { a: 3 }, p_base: 1 }), { hint: 'CONFLICT' });
  assert.deepEqual((await http(null, 'GET', '/rest/v1/content_docs?select=content')).data, [{ content: { a: 2 } }]);
  await assert.rejects(rpc(a.token, 'save_doc', { p_path: '../x.json', p_content: {} }));
  await rpc(a.token, 'delete_doc', { p_path: path, p_base: 2 });
});
t('коды доступа: смена администратором', async () => {
  const a = await login(CODES.admin);
  await assert.rejects(rpc(a.token, 'admin_set_access_code', { p_role: 'player', p_code: '123321' }));
  await assert.rejects(rpc(a.token, 'admin_set_access_code', { p_role: 'player', p_code: CODES.admin }));
  await rpc(a.token, 'admin_set_access_code', { p_role: 'player', p_code: 'new-player' });
  await login('new-player'); await rpc(a.token, 'admin_set_access_code', { p_role: 'player', p_code: CODES.player });
});
t('комнаты: полная партия, устаревший ход, раунд, выход', async () => {
  const [p, q] = [await login(), await login()];
  const c = await rpc(p.token, 'room_create', { p_game: 'tictac', p_player: 'Аня', p_state: { b: [] }, p_meta: { label: '3x3' } });
  assert.match(c.id, /^[A-Z2-9]{4}$/); assert.equal(c.seat, 0); assert.equal(c.status, 'waiting');
  assert.equal((await rpc(null, 'room_list', { p_game: 'tictac' })).rooms[0].id, c.id);
  const j = await rpc(q.token, 'room_join', { p_id: c.id.toLowerCase(), p_player: 'Аня' });
  assert.deepEqual(j.players, ['Аня', 'Аня (2)']); assert.equal(j.seat, 1); assert.equal(j.status, 'playing'); assert.equal(j.ver, 2);
  await assert.rejects(rpc(p.token, 'room_join', { p_id: c.id, p_player: 'x' }), /уже идёт/);
  const mv = (tok, ver, turn, x = {}) => rpc(null, 'room_move', { p_id: c.id, p_token: tok, p_ver: ver, p_state: { b: [1] }, p_turn: turn, p_move: { i: 0 }, ...x });
  await assert.rejects(mv(j.token, 2, 0), /не ваш ход/); await assert.rejects(mv('00000000-0000-0000-0000-000000000000', 2, 0), /не участник/);
  assert.equal((await mv(c.token, 1, 1)).stale, true);
  const m = await mv(c.token, 2, 1); assert.equal(m.turn, 1); assert.deepEqual(m.lastMove.move, { i: 0 }); assert.equal(m.token, undefined);
  assert.equal((await rpc(null, 'room_get', { p_id: c.id, p_ver: 3 })).unchanged, true);
  assert.equal((await rpc(null, 'room_get', { p_id: c.id, p_ver: 2, p_token: j.token })).seat, 1);
  assert.equal((await mv(j.token, 3, 0, { p_finished: true })).status, 'finished');
  const rs = (tok) => rpc(null, 'room_reset', { p_id: c.id, p_token: tok, p_state: {}, p_round: 1, p_turn: 1 });
  assert.equal((await rs(c.token)).round, 2); assert.equal((await rs(j.token)).round, 2);
  await assert.rejects(mv(j.token, 5, 0, { p_state: { s: 'x'.repeat(61000) } }), /слишком большое/);
  const l = await rpc(null, 'room_leave', { p_id: c.id, p_token: j.token }); assert.equal(l.status, 'closed'); assert.equal(l.leftBy, 1);
  await assert.rejects(rs(c.token), /покинул/); await assert.rejects(rpc(null, 'room_create', { p_game: 'x', p_player: 'x', p_state: {} }));
  assert.ok(Number(S.sql(`select count(*) from realtime.sent where topic='room:${c.id}'`)) >= 4);
});
t('словарь: гость читает, игрок меняет, рейтинг свой', async () => {
  const p = await login(); const ret = { prefer: 'return=representation' };
  assert.equal((await http(null, 'POST', '/rest/v1/dict_languages', { code: 'ru', name: 'Русский' })).status, 401);
  assert.equal((await http(await anon(), 'POST', '/rest/v1/dict_languages', { code: 'ru', name: 'Русский' })).status, 403);
  assert.equal((await http(p.token, 'POST', '/rest/v1/dict_languages', { code: 'ru', name: 'Русский' })).status, 201);
  const w = (await http(p.token, 'POST', '/rest/v1/dict_words', { category: 'g', lang_from: 'ru', word_from: 'да', lang_to: 'en', word_to: 'yes' }, ret)).data[0];
  assert.equal((await http(p.token, 'PATCH', '/rest/v1/dict_words?id=eq.' + w.id, { word_to: 'yeah' }, ret)).data[0].word_to, 'yeah');
  assert.equal((await http(null, 'GET', '/rest/v1/dict_words')).data.length, 1);
  await rpc(p.token, 'dict_submit_quiz', { p_words_learned: 3, p_quiz_score: 80 }); await rpc(p.token, 'dict_submit_quiz', { p_words_learned: 5, p_quiz_score: 140 });
  const r = (await rpc(p.token, 'dict_rating'))[0]; assert.equal(r.quizzes_done, 2); assert.equal(r.quiz_score, 100); assert.equal(r.login, p.playerId);
  assert.match((await rpc(null, 'dict_rating'))[0].login, /^Игрок /);
});
t('маркет: товар, заявка по шагам, чат, уведомления, чужие контакты скрыты', async () => {
  const s = await login(CODES.player, { p_name: 'Продавец' }), b = await login(CODES.player, { p_name: 'Покупатель' }), x = await login();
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
