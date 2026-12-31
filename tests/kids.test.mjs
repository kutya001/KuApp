/* Детский режим через настоящий Data API: права, список приложений, время, игра по сети, чат. Ребёнок зовёт функции напрямую, мимо экрана. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';

const skip = missing() || false;
let S, a, n = 0;
const t = (name, fn) => test(name, { skip }, fn);
async function http(token, method, path, body) {
  const r = await fetch(S.url + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json' } });
  const txt = await r.text(); let d = null; try { d = txt ? JSON.parse(txt) : null; } catch { d = txt; }
  return { status: r.status, data: d };
}
async function rpc(u, fn, args = {}) {
  const r = await http(u?.token, 'POST', '/rest/v1/rpc/' + fn, args);
  if (r.status >= 300) throw Object.assign(new Error(r.data?.message || r.status), { status: r.status, hint: r.data?.hint });
  return r.data;
}
const PASS = 'надёжный-пароль-1';
async function enter(login, password = PASS) {
  const s = (await http(null, 'POST', '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password })).data;
  const u = { token: s.access_token }; return Object.assign(u, (await rpc(u, 'session_start')).data);
}
async function person(name) { const login = 'kid' + ++n; const r = (await http(null, 'POST', '/functions/v1/account', { action: 'register', login, password: PASS, name })).data; assert.ok(r.ok, r.error); return enter(login); }
const set = (u, p) => rpc(a, 'admin_kid_set', { p_id: u.playerId, p_set: p });
async function kid(name, p = {}) { const u = await person(name); await set(u, { on: true, ...p }); return u; }
const open = (...items) => rpc(a, 'admin_access_set', { p_items: items.map(([who, app, v, sure]) => ({ who, app, open: v, sure })) });
const room = (u, game = 'tictac', x = {}) => rpc(u, 'room_create', { p_game: game, p_state: { b: 1 }, ...x });
const finish = (u, app) => rpc(u, 'game_finish', { p_app: app, p_key: crypto.randomUUID(), p_result: 'win' });
const spent = (u, sec, out = '1 hour') => S.sql(`insert into private.kid_days (player_id, day, seconds, out_at) values ('${u.playerId}', private.kid_day(), ${sec}, now() - interval '${out}') on conflict (player_id, day) do update set seconds = excluded.seconds, out_at = excluded.out_at, running = false, seen_at = now()`);
const used = (u) => Number(S.sql(`select coalesce(sum(seconds), 0) from private.kid_days where player_id = '${u.playerId}'`));
const T = { hint: 'KID_TIME' }, N = { hint: 'KID_NET' }, NO = { hint: 'NO_ACCESS' };

before(async () => { if (skip) return; S = await startStack(); a = await enter(ADMIN.login, ADMIN.password); });
after(async () => { await S?.stop(); });

t('список: только детский набор, правила «для всех» и прежний личный доступ не действуют', async () => {
  const p = await person('Ребёнок'); await open([p.playerId, 'finance', true]);
  assert.ok((await rpc(p, 'my_access')).open.includes('snake'));
  await set(p, { on: true });
  const m = await rpc(p, 'my_access'); assert.deepEqual([m.all, m.later], [false, []]); assert.ok(m.open.includes('chess') && m.open.includes('kidschool'));
  for (const x of ['finance', 'company', 'diary', 'marketplace', 'snake', 'durak']) assert.ok(!m.open.includes(x), x);
  assert.deepEqual([m.kid.chat, m.kid.net, m.kid.left, m.kid.stop], [false, false, null, null]);
  await assert.rejects(finish(p, 'snake'), NO); await assert.rejects(rpc(p, 'submit_score', { p_app_id: 'snake', p_raw_score: 1, p_xp: 1 }), NO);
  await assert.rejects(rpc(p, 'connect_approve', { p_client: 'x', p_name: 'x', p_redirect: 'https://claude.ai/api/mcp/auth_callback', p_challenge: 'A'.repeat(43), p_scope: 'finance' }), NO);
  await assert.rejects(rpc(p, 'company_list'), NO); await assert.rejects(rpc(p, 'connect_approve', { p_client: 'x', p_name: 'x', p_redirect: 'https://claude.ai/api/mcp/auth_callback', p_challenge: 'A'.repeat(43), p_scope: 'diary' }), NO);
  await assert.rejects(finish(p, 'marketplace'), NO); assert.equal((await finish(p, 'chess')).reason, 'win');
  // общее правило ребёнку ничего не открывает
  await open(['user', 'snake', true], ['user', 'newgame', true]); assert.ok(!(await rpc(p, 'my_access')).open.some((x) => x === 'snake' || x === 'newgame'));
  // взрослое — только с подтверждением; всё или ничего
  await assert.rejects(open([p.playerId, 'snake', true], [p.playerId, 'diary', true]), { hint: 'KID_ADULT' }); assert.ok(!(await rpc(p, 'my_access')).open.includes('snake'));
  await open([p.playerId, 'diary', true, true], [p.playerId, 'snake', true]); assert.ok((await rpc(p, 'my_access')).open.includes('diary')); await open([p.playerId, 'diary', null]); assert.ok(!(await rpc(p, 'my_access')).open.includes('diary'));
  // выключили — прежний доступ на месте, включили — прежний детский список
  await set(p, { on: false }); const back = await rpc(p, 'my_access'); assert.ok(back.open.includes('finance') && back.open.includes('snake') && !back.kid);
  await open([p.playerId, 'finance', null]); await set(p, { on: true }); assert.ok((await rpc(p, 'my_access')).open.includes('snake'), 'список не начинается заново');
});

t('ребёнок не меняет своих настроек и не снимает режим', async () => {
  const k = await kid('Хитрец', { minutes: 30 }), id = k.playerId, me = `/rest/v1/players?id=eq.${id}`;
  for (const [fn, x] of [['admin_kid_set', { p_id: id, p_set: { on: false } }], ['admin_kid_extra', { p_id: id, p_minutes: 60 }], ['admin_player', { p_id: id }], ['admin_access_set', { p_items: [{ who: id, app: 'snake', open: true }] }], ['admin_players', {}], ['admin_overview', {}]]) await assert.rejects(rpc(k, fn, x), { hint: 'FORBIDDEN' }, fn);
  for (const fn of ['kid_touch', 'kid_state', 'kid_stop', 'is_kid', 'can_open', 'chat_allowed']) await assert.rejects(rpc(k, fn, { p_player: id }));
  for (const x of ['kids', 'kid_apps', 'kid_days']) assert.ok((await http(k.token, 'GET', `/rest/v1/${x}`)).status >= 400, x);
  assert.ok((await http(k.token, 'PATCH', me, { role: 'admin' })).status >= 400);
  await assert.rejects(rpc(k, 'delete_my_account', { p_login: k.login }), /удаляет администратор/);
  await assert.rejects(rpc(a, 'admin_update_player', { p_id: id, p_role: 'admin' }), /детский режим/); await assert.rejects(set(a, { on: true }), /не может быть/);
  assert.equal(await rpc(await person('Взрослый'), 'kid_beat', { p_app: 'chess' }), null); await assert.rejects(rpc(null, 'kid_beat', {}));
  for (const bad of [{ minutes: 1 }, { minutes: 2000 }, { from: 600 }, { from: 600, to: 600 }, { from: 600, to: null }, { from: -1, to: 5 }, { admin: true }, []]) await assert.rejects(set(k, bad), undefined, JSON.stringify(bad));
  assert.equal(S.sql(`select active::text || minutes from private.kids where player_id = '${id}'`), 'true30');
});

t('Telegram: ребёнок входит без привязки, взрослый — нет', async () => {
  const k = await person('Без телефона'), id = k.playerId;
  S.sql("update private.telegram set status = 'on', ok_at = now()");
  try {
    await assert.rejects(rpc(k, 'my_access'), { hint: 'TELEGRAM_REQUIRED' });
    await set(k, { on: true }); assert.equal((await rpc(k, 'my_access')).all, false); assert.equal((await rpc(k, 'current_profile')).gate, false);
    await rpc(a, 'admin_telegram_exempt', { p_id: id, p_on: false }); assert.ok((await rpc(k, 'my_access')).kid, 'снятое исключение ребёнка не запирает');
    await set(k, { on: false }); await assert.rejects(rpc(k, 'my_access'), { hint: 'TELEGRAM_REQUIRED' });
  } finally { S.sql("update private.telegram set status = 'off'"); }
});

t('время: сигналы не удваиваются, молчание не помогает, счёт устройства не больше прошедшего', async () => {
  const k = await kid('Игрок', { minutes: 30 }), beat = (app = 'chess', p = 0) => rpc(k, 'kid_beat', { p_app: app, p_played: p }), ago = (s) => S.sql(`update private.kid_days set seen_at = now() - interval '${s} seconds' where player_id = '${k.playerId}'`);
  assert.equal((await beat()).used, 0, 'первый сигнал ничего не прибавляет');
  await Promise.all(Array.from({ length: 12 }, () => beat())); assert.ok(used(k) <= 2, 'частые сигналы времени не прибавляют');
  let was = used(k); ago(30); await Promise.all([beat(), beat(), beat(), beat()]); assert.ok(Math.abs(used(k) - was - 30) <= 2, 'четыре вкладки — одно время');
  was = used(k); ago(5000); await beat(); assert.ok(Math.abs(used(k) - was - 90) <= 2, 'уснувший телефон — не больше полутора минут');
  was = used(k); ago(100); await beat('chess', 5000); assert.ok(Math.abs(used(k) - was - 100) <= 2, 'больше прошедшего не засчитать');
  await beat(''); was = used(k); ago(600); await beat(); assert.equal(used(k), was, 'в меню время не идёт');
  await beat(''); ago(600); await beat('', 200); assert.ok(Math.abs(used(k) - was - 200) <= 2, 'сыграно без связи');
  was = used(k); await beat('chess', -500); assert.ok(used(k) >= was, 'назад не отмотать');
  assert.equal((await beat('snake')).closed, true); assert.equal((await beat('chess')).closed, false);
});

t('время вышло: пять минут на итог, потом сервер отказывает; прибавка и часы', async () => {
  const k = await kid('Поздно', { minutes: 30, net: true }), pal = await person('Друг');
  spent(k, 1700); let r = await room(k); await rpc(pal, 'room_join', { p_id: r.id, p_player: '' });
  const move = () => rpc(k, 'room_move', { p_id: r.id, p_token: r.token, p_ver: null, p_state: { b: Math.random() }, p_turn: 0 });
  await move(); spent(k, 1800, '1 minute'); await move(); assert.equal((await finish(k, 'chess')).reason, 'win', 'доиграть можно'); await assert.rejects(room(k), T, 'новую партию — нет');
  assert.deepEqual([(await rpc(k, 'my_access')).kid.stop, (await rpc(k, 'my_access')).kid.left], ['time', 0]);
  spent(k, 1800, '6 minutes'); await assert.rejects(move(), T); await assert.rejects(finish(k, 'chess'), T); await assert.rejects(rpc(k, 'chess_mine'), T);
  assert.equal((await http(null, 'POST', '/rest/v1/rpc/room_move', { p_id: r.id, p_token: r.token, p_ver: null, p_state: { b: 7 }, p_turn: 0 })).data.hint, 'KID_TIME', 'ход без входа, по одному пропуску комнаты');
  assert.equal((await rpc(k, 'room_leave', { p_id: r.id, p_token: r.token })).status, 'closed', 'выйти можно всегда');
  // прибавка только на сегодня
  assert.equal((await rpc(a, 'admin_kid_extra', { p_id: k.playerId, p_minutes: 15 })).left, 900); r = await room(k); assert.ok(r.id);
  await assert.rejects(rpc(a, 'admin_kid_extra', { p_id: pal.playerId, p_minutes: 15 })); await assert.rejects(rpc(a, 'admin_kid_extra', { p_id: k.playerId, p_minutes: 9999 }));
  // часы: сейчас по Бишкеку, минута дня
  const now = Number(S.sql("select extract(hour from now() at time zone 'Asia/Bishkek') * 60 + extract(minute from now() at time zone 'Asia/Bishkek')")), at = (m) => (now + m + 1440) % 1440;
  let s = await set(k, { minutes: null, from: at(-60), to: at(60) }); assert.ok(s.left > 3400 && s.left <= 3600 && !s.stop, JSON.stringify(s));
  s = await set(k, { from: at(-120), to: at(-60) }); assert.deepEqual([s.stop, s.left], ['hours', 0]); await assert.rejects(finish(k, 'chess'), T);
  s = await set(k, { from: at(-120), to: at(-2) }); assert.equal(s.stop, 'hours'); await finish(k, 'chess'); await assert.rejects(room(k), T);
  s = await set(k, { from: at(120), to: at(60) }); assert.equal(s.stop, null, 'промежуток через полночь'); s = await set(k, { from: null, to: null }); assert.deepEqual([s.stop, s.left], [null, null]);
});

t('ходы по сети тратят время и без сигналов оболочки', async () => {
  const k = await kid('Молчун', { minutes: 30, net: true }), pal = await person('Пал'), r = await room(k); await rpc(pal, 'room_join', { p_id: r.id, p_player: '' });
  const was = used(k); S.sql(`update private.kid_days set seen_at = now() - interval '60 seconds' where player_id = '${k.playerId}'`);
  await rpc(k, 'room_move', { p_id: r.id, p_token: r.token, p_ver: null, p_state: { b: 2 }, p_turn: 0 }); assert.ok(Math.abs(used(k) - was - 60) <= 2);
});

t('сеть: незнакомые закрыты с обеих сторон, знакомые — можно, переключатель открывает всем', async () => {
  const k = await kid('Малыш'), dad = await person('Папа'), x = await person('Чужой');
  for (const u of [k, dad, x]) await rpc(u, 'online_ping', {});
  const names = async (u) => [...await rpc(u, 'online_players'), ...await rpc(u, 'players_find', {})].map((p) => p.name);
  assert.deepEqual(await names(k), []); assert.ok(!(await names(x)).includes('Малыш') && (await names(x)).includes('Папа'));
  await assert.rejects(room(k), N); const open1 = await room(x); assert.deepEqual((await rpc(k, 'room_list', { p_game: null })).rooms, []);
  await assert.rejects(rpc(k, 'room_join', { p_id: open1.id, p_player: '' }), N); await assert.rejects(rpc(k, 'room_quick', { p_game: 'tictac' }), N);
  await assert.rejects(rpc(x, 'invite_send', { p_to: k.playerId, p_room: open1.id }), N);
  // папа в списке: зовёт, играет; чужой не войдёт даже по коду
  await set(k, { friends: [dad.playerId, k.playerId, 'P-НЕТ'] }); assert.equal(S.sql(`select cardinality(friends) from private.kids where player_id = '${k.playerId}'`), '1');
  assert.ok((await names(k)).includes('Папа') && !(await names(k)).includes('Чужой') && (await names(dad)).includes('Малыш'));
  const mine = await room(k, 'tictac', { p_open: true }); assert.equal(S.sql(`select is_open from private.rooms where id = '${mine.id}'`), 'f', 'в общий список комната не попадает');
  await assert.rejects(rpc(x, 'room_join', { p_id: mine.id, p_player: '' }), N); await assert.rejects(rpc(k, 'invite_send', { p_to: x.playerId, p_room: mine.id }), N);
  await rpc(k, 'invite_send', { p_to: dad.playerId, p_room: mine.id }); assert.equal((await rpc(dad, 'room_join', { p_id: mine.id, p_player: '' })).status, 'playing');
  await rpc(k, 'room_move', { p_id: mine.id, p_token: mine.token, p_ver: null, p_state: { b: 3 }, p_turn: 0 });
  await set(k, { friends: [] }); await assert.rejects(rpc(k, 'room_move', { p_id: mine.id, p_token: mine.token, p_ver: null, p_state: { b: 4 }, p_turn: 0 }), N, 'запрет действует и на начатую партию');
  // закрытая игра закрыта и по сети
  await set(k, { net: true }); await assert.rejects(room(k, 'durak'), NO); await assert.rejects(rpc(k, 'durak_quick'), NO); assert.equal((await rpc(k, 'room_quick', { p_game: 'tictac' })).status, 'playing'); assert.ok((await names(x)).includes('Малыш'));
});

t('серверные игры: «Дурак» и шахматы, выход со стола и ребёнок-хозяин', async () => {
  const k = await kid('Картёжник', { minutes: 30 }), x = await person('Чужой 2'), dad = await person('Папа 2'); await open([k.playerId, 'durak', true], ['user', 'durak', true], ['user', 'chess', true]);
  for (const u of [k, x, dad]) await rpc(u, 'online_ping', {});
  const tab = await room(x, 'durak', { p_meta: { size: 2 } }); await assert.rejects(rpc(k, 'durak_join', { p_id: tab.id }), N); await assert.rejects(rpc(k, 'durak_quick'), N);
  await set(k, { friends: [dad.playerId] }); const c = await room(k, 'chess'); await assert.rejects(rpc(x, 'room_join', { p_id: c.id, p_player: '' }), N); await rpc(dad, 'room_join', { p_id: c.id, p_player: '' });
  const d = await room(k, 'durak', { p_meta: { size: 2 } }); await rpc(dad, 'durak_join', { p_id: d.id }); spent(k, 1800); await rpc(k, 'room_leave', { p_id: d.id, p_token: d.token });
  assert.equal(S.sql(`select status from private.rooms where id = '${d.id}'`), 'finished', 'выход из партии после конца времени');
});

t('чат: ребёнку закрыт, пока администратор не откроет', async () => {
  const k = await kid('Болтун'), ok = (id) => S.sql(`select private.chat_allowed('${id}')`);
  assert.equal(ok(k.playerId), 'f'); await set(k, { chat: true }); assert.equal(ok(k.playerId), 't'); await set(k, { chat: false }); assert.equal(ok(k.playerId), 'f'); await set(k, { on: false }); assert.equal(ok(k.playerId), 't');
  assert.equal(S.sql('select private.chat_allowed(null)'), 'f');
});

t('управление: карточка, отбор, сводка, журнал; удаление стирает всё', async () => {
  const k = await kid('Карточка', { minutes: 40, from: 540, to: 1200 }), p = await person('Просто'); await open([p.playerId, 'snake', false]);
  const c = await rpc(a, 'admin_player', { p_id: k.playerId }); assert.deepEqual([c.name, c.kid, c.state.minutes, c.state.from, c.state.to, c.own.chess, c.own.finance], ['Карточка', true, 40, 540, 1200, true, undefined]);
  assert.deepEqual((await rpc(a, 'admin_player', { p_id: p.playerId })).own, { snake: false }); await assert.rejects(rpc(a, 'admin_player', { p_id: 'P-НЕТ' }));
  const l = await rpc(a, 'admin_players', { p_filter: 'kid' }); assert.ok(l.rows.length && l.rows.every((x) => x.kid)); assert.equal((await rpc(a, 'admin_players', { p_find: k.login })).total, 1);
  const o = await rpc(a, 'admin_overview'); assert.ok(o.kids.some((x) => x.id === k.playerId) && Array.isArray(o.rules) && o.tg.status === 'off');
  const row = (await rpc(a, 'admin_access', { p_find: k.login })).rows[0]; assert.ok(row.kid && row.own.chess); assert.ok((await rpc(a, 'admin_access_app', { p_app: 'chess' })).rows.some((x) => x.id === k.playerId && x.open));
  assert.match(S.sql(`select details from public.app_events where type = 'admin_kid' and details like '${k.playerId}%' order by id desc limit 1`), /детский режим включён.*|40/);
  await rpc(k, 'kid_beat', { p_app: 'chess' }); await rpc(a, 'admin_delete_player', { p_id: k.playerId });
  assert.equal(S.sql(`select (select count(*) from private.kids where player_id='${k.playerId}') + (select count(*) from private.kid_apps where player_id='${k.playerId}') + (select count(*) from private.kid_days where player_id='${k.playerId}')`), '0');
});
