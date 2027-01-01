/* Чат от игрока к игроку: чужие глаза, блокировка, дети, метка игры, частота, повтор отправки, запрет писать, Telegram, переход со старого чата. Всё — на настоящей временной базе. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID as uuid } from 'node:crypto';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';

const skip = missing() || false, NO = '00000000-0000-0000-0000-000000000000', PASS = 'надёжный-пароль-1';
let S, T, boss, n = 0, chat = 9000;
before(async () => { if (skip) return; S = await startStack(); T = S.tg; boss = await enter(ADMIN.login, ADMIN.password); await rpc(boss, 'admin_access_set', { p_items: ['durak', 'checkers'].map((app) => ({ who: 'user', app, open: true })) }); });
after(async () => { await S?.stop(); });
const t = (name, fn) => test(name, { skip }, fn);
async function http(token, path, body, st = S) {
  const r = await fetch(st.url + path, { method: 'POST', body: JSON.stringify(body ?? {}), headers: { apikey: st.key, authorization: 'Bearer ' + (token || st.key), 'content-type': 'application/json' } });
  return { status: r.status, data: await r.json().catch(() => null) };
}
async function rpc(who, fn, args = {}) { const r = await http(who?.token, '/rest/v1/rpc/' + fn, args, who?.st); if (r.status >= 300) throw Object.assign(new Error(r.data?.message || r.status), { status: r.status, hint: r.data?.hint, code: r.data?.code }); return r.data; }
async function enter(login, password = PASS, st = S) { const s = (await http(null, '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password }, st)).data, u = { token: s.access_token, st }; return { ...u, ...(await rpc(u, 'session_start')).data }; }
async function player(name, st = S) { const login = 'chat' + ++n, r = (await http(null, '/functions/v1/account', { action: 'register', login, password: PASS, name }, st)).data; assert.ok(r.ok, r.error); return enter(login, PASS, st); }
const say = (from, to, text, o = {}) => rpc(from, 'chat_write', { p_id: uuid(), p_to: to.playerId, p_text: text, ...o });
const talk = (who, other, o = {}) => rpc(who, 'chat_talk', { p_with: other.playerId, ...o }), texts = (f) => f.items.map((m) => m.text), unread = async (who) => (await rpc(who, 'online_ping')).chat;
const slow = () => S.sql("update private.chat_letters set created_at = created_at - interval '2 minutes'");      // чтобы ограничение частоты не мешало следующему тесту
const kid = (u, p) => rpc(boss, 'admin_kid_set', { p_id: u.playerId, p_set: p });
async function room(a, b, game = 'tictac') { const x = await rpc(a, 'room_create', { p_game: game, p_state: {} }), y = b && await rpc(b, 'room_join', { p_id: x.id, p_player: '' }); return { id: x.id, a: { p_room: x.id, p_token: x.token }, b: y && { p_room: x.id, p_token: y.token } }; }
const hear = (who, topic) => S.sql(`select set_config('request.jwt.claims', '{"sub":"' || auth_uid || '","iat":4102444800}', true) from public.players where id = '${who.playerId}'; select private.can_listen('${topic}')`).split('\n').at(-1);
const NP = { hint: 'NO_PLAYER' }, NM = { hint: 'NOT_MEMBER' };

t('гостю чат закрыт целиком, таблицы и внутренние функции — всем', async () => {
  const p = await player('Азат');
  for (const [fn, args] of [['chat_list', {}], ['chat_find', {}], ['chat_talk', { p_with: p.playerId }], ['chat_table', { p_room: 'AAAA', p_token: NO }], ['chat_write', { p_id: uuid(), p_to: p.playerId, p_text: 'я' }], ['chat_erase', { p_id: 1 }], ['chat_block', { p_player: p.playerId }],
    ['chat_feed', {}], ['chat_send', { p_id: uuid(), p_text: 'я' }], ['chat_delete', { p_id: 1 }], ['chat_mute', { p_player: 'x' }], ['chat_muted', {}], ['chat_prefs', { p_notify: true }]]) await assert.rejects(rpc(null, fn, args), { code: '42501' }, fn);
  assert.equal(S.sql("select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'private' and p.proname like 'chat\\_%' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))"), '0');
  assert.equal(S.sql("select count(*) from pg_class where relname in ('chat_messages', 'chat_people', 'chat_letters', 'chat_talks') and relrowsecurity and not has_table_privilege('authenticated', oid, 'select') and not has_table_privilege('anon', oid, 'select')"), '4');
  await assert.rejects(rpc(p, 'chat_muted'), { hint: 'FORBIDDEN' }); await assert.rejects(rpc(p, 'chat_mute', { p_player: boss.playerId }), { hint: 'FORBIDDEN' });
});

t('двое: порции вперёд и назад, непрочитанное, список разговоров, повтор той же отправки не удваивает', async () => {
  const a = await player('Айдай'), b = await player('Бакыт'), c = await player('Третий'); assert.equal(await unread(b), 0); assert.deepEqual((await rpc(b, 'chat_list')).talks, []);
  const id = uuid(), one = { p_id: id, p_to: b.playerId, p_text: '  Привет!\r\n\n\n\nКто играет?  ' }, m1 = await rpc(a, 'chat_write', one), again = await rpc(a, 'chat_write', { ...one, p_text: 'другое' });
  assert.equal(m1.text, 'Привет!\n\nКто играет?'); assert.equal(again.id, m1.id); assert.equal(again.text, m1.text); assert.equal(m1.who, a.playerId); assert.equal(m1.game, null);
  await assert.rejects(rpc(a, 'chat_write', { ...one, p_to: c.playerId }), /занят/); assert.equal((await rpc(c, 'chat_write', { p_id: id, p_to: a.playerId, p_text: 'моё' })).text, 'моё', 'чужой номер ничего не раскрывает');
  const twin = { p_id: uuid(), p_to: b.playerId, p_text: 'разом' }, all = await Promise.all([1, 2, 3, 4].map(() => rpc(a, 'chat_write', twin))); assert.equal(new Set(all.map((x) => x.id)).size, 1); await rpc(a, 'chat_erase', { p_id: all[0].id });
  for (let i = 2; i <= 4; i++) await say(a, b, 'текст ' + i);
  assert.equal(await unread(b), 4); assert.equal(await unread(a), 1, 'своё — не новое');
  let f = await talk(b, a, { p_limit: 2 }); assert.deepEqual(texts(f), ['текст 3', 'текст 4']); assert.equal(f.more, true); assert.equal(f.with.name, 'Айдай'); assert.deepEqual(f.games, []);
  f = await talk(b, a, { p_limit: 2, p_before: f.items[0].id }); assert.deepEqual(texts(f), [m1.text, 'текст 2']); assert.equal(f.more, false); assert.equal(await unread(b), 4, 'без отметки «на экране» ничего не прочитано');
  f = await talk(b, a, { p_after: m1.id, p_limit: 2, p_read: true }); assert.deepEqual(texts(f), ['текст 2', 'текст 3']); assert.equal(f.more, true); assert.equal(f.unread, 1);
  await talk(b, a, { p_read: true }); assert.equal(await unread(b), 0);
  slow(); await say(b, c, 'а тебе другое'); await say(c, b, 'и тебе'); const l = await rpc(b, 'chat_list');
  assert.deepEqual(l.talks.map((x) => [x.name, x.last.text, x.last.mine, x.unread]), [['Третий', 'и тебе', false, 1], ['Айдай', 'текст 4', false, 0]]); assert.equal(l.unread, 1);
  assert.equal(S.sql("select count(*) from realtime.sent where topic like 'chat:%' and payload::text ~ 'Привет|текст|тебе'"), '0', 'в канал текст не уходит');
  assert.equal(S.sql(`select count(distinct topic) from realtime.sent where event = 'new' and payload ->> 'id' = '${m1.id}'`), '2', 'сигнал — только двоим'); slow();
});

t('третий игрок и администратор ничего не читают и не слушают', async () => {
  const [a, b, c] = [await player('Первый'), await player('Второй'), await player('Чужой')], R = await room(a, b), m = await say(a, b, 'секрет', R.a);
  for (const who of [c, boss]) {
    for (const other of [a, b]) assert.deepEqual(texts(await talk(who, other)), []);
    assert.ok(!JSON.stringify(await rpc(who, 'chat_list')).includes('секрет')); await assert.rejects(rpc(who, 'chat_table', R.a), NM); await assert.rejects(rpc(who, 'chat_erase', { p_id: m.id }), { hint: 'FORBIDDEN' });
    for (const x of ['chat:' + a.playerId, 'chat:' + b.playerId, 'chat:' + R.id, 'chat:all', 'chat:%', 'chat:']) assert.equal(hear(who, x), 'f', x);
  }
  assert.equal(hear(a, 'chat:' + a.playerId), 't'); assert.equal(hear(a, 'chat:' + b.playerId), 'f', 'и собеседника слушать нельзя'); assert.equal(hear(a, 'chat:all'), 'f'); assert.equal(hear(a, 'chat:' + R.id), 'f');
  // ни одна функция, доступная администратору, текста не отдаёт: таблицу читают только функции чата
  const open = ['chat_block', 'chat_erase', 'chat_list', 'chat_table', 'chat_talk', 'chat_write']; assert.equal(S.sql("select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.prosrc like '%chat_letters%'"), open.join());
  slow();
});

t('кому нельзя: себе, неизвестному, заблокированному администратором; запрос мимо правил', async () => {
  const [a, b] = [await player('Пишущий'), await player('Ушедший')];
  for (const to of [a.playerId, 'P-НЕТ', '', null, "x' or true --"]) { await assert.rejects(rpc(a, 'chat_write', { p_id: uuid(), p_to: to, p_text: 'я' }), NP, String(to)); await assert.rejects(rpc(a, 'chat_talk', { p_with: to }), NP); await assert.rejects(rpc(a, 'chat_block', { p_player: to }), NP); }
  await say(a, b, 'до'); await rpc(boss, 'admin_update_player', { p_id: b.playerId, p_status: 'blocked' });
  await assert.rejects(say(a, b, 'после'), NP); const f = await talk(a, b); assert.deepEqual([texts(f), f.with.can], [['до'], false], 'прежняя переписка читается'); await assert.rejects(rpc(b, 'chat_list')); assert.ok(!(await rpc(a, 'chat_find', { p_find: 'Ушедший' })).length);
  const c = await player('Никто'); await rpc(boss, 'admin_update_player', { p_id: c.playerId, p_status: 'blocked' }); await assert.rejects(talk(a, c), NP, 'без переписки — будто его нет'); slow();
});

t('поиск: те же люди, что в приглашениях, и ничего лишнего', async () => {
  const a = await player('Ищущий'), b = await player('100%_Имя'); await rpc(b, 'online_ping');
  const r = await rpc(a, 'chat_find', { p_find: '100%_' }); assert.deepEqual(r, [{ id: b.playerId, name: '100%_Имя', online: true }]); assert.equal((await rpc(a, 'chat_find', { p_find: b.login })).length, 1); assert.equal((await rpc(a, 'chat_find', { p_find: b.login.slice(0, -1) + '_' })).length, 0);
  const ids = (x) => x.map((p) => p.id).sort(); assert.deepEqual(ids(await rpc(a, 'chat_find')), ids(await rpc(a, 'players_find')));
});

t('текст хранится как есть, но без управляющих знаков; длина ограничена', async () => {
  const a = await player('<b>Хакер</b>'), b = await player('Цель'), evil = '<img src=x onerror=alert(1)> </script> javascript:1';
  assert.equal((await say(a, b, evil)).text, evil); assert.equal((await say(a, b, 'а\u202Eб\u0007в\u2066г')).text, 'а б в г');
  for (const x of ['', '   ', '\n\n', '\u200B', null]) await assert.rejects(say(a, b, x), { hint: 'EMPTY' });
  await assert.rejects(say(a, b, 'я'.repeat(501)), { hint: 'TOO_LONG' }); assert.equal((await say(a, b, 'я'.repeat(500))).text.length, 500); slow();
});

t('из партии: метка игры и комнаты, отбор по игре; переписка жива после удаления комнаты', async () => {
  const [a, b] = [await player('Хозяин'), await player('Гость')], R = await room(a, b, 'tictac_u');
  const m = await say(a, b, 'ходи', R.a); assert.deepEqual([m.game, m.gameName, m.room], ['tictac', 'Крестики-нолики', R.id]); await say(b, a, 'хожу', R.b); await say(a, b, 'из меню');
  let tab = await rpc(b, 'chat_table', R.b); assert.deepEqual([tab.game, tab.people, tab.last.text, tab.last.name], ['tictac', [{ id: a.playerId, name: 'Хозяин', blocked: false, unread: 1 }], 'ходи', 'Хозяин']);
  await talk(b, a, { p_game: 'tictac', p_read: true }); assert.equal((await rpc(b, 'chat_table', R.b)).people[0].unread, 0); assert.equal(await unread(b), 1, 'написанное из меню остаётся непрочитанным: в игре его не видно');
  await rpc(b, 'room_leave', { p_id: R.id, p_token: R.b.p_token }); await say(a, b, 'спасибо за игру', R.a); await assert.rejects(say(b, a, 'я ушёл', R.b), NM, 'ушедший из комнаты метку не ставит');
  S.sql(`delete from private.rooms where id = '${R.id}'`); await assert.rejects(say(a, b, 'комнаты нет', R.a), NM); slow();
  const Q = await room(a, b, 'checkers'); await say(b, a, 'теперь шашки', Q.b);
  const f = await talk(a, b); assert.deepEqual(texts(f), ['ходи', 'хожу', 'из меню', 'спасибо за игру', 'теперь шашки']); assert.deepEqual(f.games.map((g) => g.name), ['Шашки', 'Крестики-нолики']);
  assert.deepEqual(texts(await talk(a, b, { p_game: 'tictac' })), ['ходи', 'хожу', 'спасибо за игру']); assert.deepEqual(texts(await talk(a, b, { p_game: 'checkers' })), ['теперь шашки']); assert.deepEqual(f.items.map((x) => x.room), [R.id, R.id, null, R.id, Q.id]);
  S.sql("update private.rooms set updated_at = now() - interval '7 hours'"); await rpc(a, 'room_create', { p_game: 'tictac', p_state: {} }); assert.equal(S.sql(`select count(*) from private.rooms where id = '${Q.id}'`), '0', 'старую комнату база убрала сама'); assert.deepEqual(texts(await talk(b, a, { p_game: 'checkers' })), ['теперь шашки']); slow();
});

t('метку игры не подделать, не сидя в комнате', async () => {
  const [a, b, c] = [await player('Хозяин 2'), await player('Гость 2'), await player('Чужой 2')], R = await room(a, b), mine = await room(c, null), count = () => S.sql('select count(*) from private.chat_letters'), was = count();
  for (const [who, to, o] of [[c, a, R.a], [c, a, R.b], [c, a, { p_room: R.id }], [c, a, { p_room: R.id, p_token: NO }], [c, a, { p_room: R.id, p_token: mine.a.p_token }], [c, a, mine.a], [boss, a, R.a], [a, b, { p_room: R.id }], [a, b, R.b], [a, c, R.a], [a, b, { p_room: 'ZZZZ', p_token: R.a.p_token }], [a, b, { p_room: '', p_token: NO }]])
    await assert.rejects(say(who, to, 'пустите', o), NM, JSON.stringify(o));
  assert.equal(count(), was); for (const [who, o] of [[c, R.a], [a, R.b], [a, { p_room: R.id, p_token: NO }], [boss, R.b]]) await assert.rejects(rpc(who, 'chat_table', o), NM);
  assert.deepEqual((await rpc(c, 'chat_table', mine.a)).people, [], 'пока никто не вошёл, писать некому'); slow();
});

t('«Дурак»: за столом трое — выбираешь, кому; вышедший из-за стола метку не ставит', async () => {
  const P = [await player('Один'), await player('Два'), await player('Три')]; for (const p of P) await rpc(p, 'online_ping');
  const r = await rpc(P[0], 'room_create', { p_game: 'durak', p_state: {}, p_meta: { size: 3 } }), seats = [{ p_room: r.id, p_token: r.token }]; for (const p of P.slice(1)) seats.push({ p_room: r.id, p_token: (await rpc(p, 'durak_join', { p_id: r.id })).token });
  assert.deepEqual((await rpc(P[0], 'chat_table', seats[0])).people.map((x) => x.name), ['Два', 'Три']);
  const m = await say(P[0], P[2], 'только тебе', seats[0]); assert.equal(m.gameName, 'Дурак'); assert.equal((await rpc(P[1], 'chat_table', seats[1])).last, null); assert.deepEqual(texts(await talk(P[1], P[0])), []); assert.equal((await rpc(P[2], 'chat_table', seats[2])).people[0].unread, 1);
  await rpc(P[1], 'room_leave', { p_id: r.id, p_token: seats[1].p_token }); await assert.rejects(say(P[1], P[0], 'я ещё тут', seats[1]), NM); await say(P[1], P[0], 'из меню можно'); slow();
});

t('блокировка: сообщения не приходят ни из меню, ни из партии; снимается', async () => {
  const [a, b] = [await player('Навязчивый'), await player('Спокойный')], R = await room(a, b); await say(a, b, 'эй'); assert.equal(await unread(b), 1);
  await rpc(b, 'chat_block', { p_player: a.playerId }); assert.equal(await unread(b), 0); for (const o of [{}, R.a]) await assert.rejects(say(a, b, 'эй эй', o), { hint: 'BLOCKED' }); await assert.rejects(say(b, a, 'а я напишу'), { hint: 'BLOCKED' });
  assert.equal((await talk(b, a)).with.blocked, true); const g = await talk(a, b); assert.deepEqual([g.with.blocked, g.with.can], [false, true], 'заранее не сообщаем'); assert.equal((await rpc(b, 'chat_list')).talks[0].blocked, true);
  const c = await player('Незнакомец'); await rpc(b, 'chat_block', { p_player: c.playerId }); assert.ok((await rpc(b, 'chat_list')).talks.some((x) => x.id === c.playerId && x.blocked && !x.last), 'заблокированный без переписки виден, чтобы снять'); assert.deepEqual((await rpc(c, 'chat_list')).talks, []);
  await rpc(b, 'chat_block', { p_player: a.playerId, p_on: false }); await say(a, b, 'спасибо', R.a); assert.equal(await unread(b), 1); await rpc(a, 'chat_block', { p_player: b.playerId, p_on: false }); slow();
});

t('детский режим: пишут только те, с кем разрешено играть, в обе стороны', async () => {
  const [k, dad, x] = [await player('Малыш'), await player('Папа'), await player('Незнакомый')]; await say(x, k, 'до режима'); await kid(k, { on: true, friends: [dad.playerId] });
  const names = async (u) => (await rpc(u, 'chat_find')).map((p) => p.name);
  for (const u of [dad, x]) { assert.ok(!(await names(u)).includes('Малыш')); await assert.rejects(say(u, k, 'привет'), NP); await assert.rejects(talk(u, k), NP); } await assert.rejects(rpc(k, 'chat_list'), { hint: 'CHAT_OFF' }); await assert.rejects(say(k, dad, 'пап'), { hint: 'CHAT_OFF' }); assert.equal(await unread(k), null); assert.equal(hear(k, 'chat:' + k.playerId), 'f');
  await rpc(boss, 'admin_access_set', { p_items: [{ who: k.playerId, app: 'tictac', open: true }] }); const R = await room(k, dad); assert.deepEqual((await rpc(dad, 'chat_table', R.b)).people, [], 'играть можно, чат закрыт — кнопки у папы нет'); await assert.rejects(say(dad, k, 'сынок', R.b), NP);
  await kid(k, { chat: true }); assert.deepEqual(await names(k), ['Папа']); assert.ok((await names(dad)).includes('Малыш') && !(await names(x)).includes('Малыш'));
  await say(dad, k, 'привет, сынок', R.b); await say(k, dad, 'привет'); await assert.rejects(say(x, k, 'привет'), NP); await assert.rejects(say(k, x, 'привет'), NP); assert.equal(await unread(k), 1, 'старое от незнакомого не считается');
  assert.deepEqual((await rpc(k, 'chat_list')).talks.map((q) => q.name), ['Папа'], 'прежний разговор с незнакомым скрыт'); assert.deepEqual((await rpc(x, 'chat_list')).talks, []); await assert.rejects(talk(k, x), NP);
  await kid(k, { friends: [] }); await assert.rejects(say(dad, k, 'а теперь?'), NP); await assert.rejects(talk(dad, k), NP); await kid(k, { net: true }); assert.deepEqual(texts(await talk(dad, k)), ['привет, сынок', 'привет'], 'разрешили — переписка на месте'); await say(x, k, 'можно'); slow();
});

t('частота: пять подряд, двадцать в минуту — на всех вместе; удалённые тоже считаются', async () => {
  const a = await player('Быстрый'), to = [await player('К1'), await player('К2')], sent = []; for (let i = 0; i < 5; i++) sent.push(await say(a, to[i % 2], 'раз ' + i)); await assert.rejects(say(a, to[1], 'шестое'), { hint: 'TOO_MANY' });
  await rpc(a, 'chat_erase', { p_id: sent[0].id }); await assert.rejects(say(a, to[0], 'шестое'), { hint: 'TOO_MANY' });
  const both = await Promise.allSettled(Array.from({ length: 8 }, () => say(a, to[0], 'разом'))); assert.equal(both.filter((x) => x.status === 'fulfilled').length, 0);
  for (let k = 0; k < 3; k++) { S.sql("update private.chat_letters set created_at = created_at - interval '11 seconds'"); for (let i = 0; i < 5; i++) await say(a, to[0], 'ещё'); }
  S.sql("update private.chat_letters set created_at = created_at - interval '11 seconds'"); await assert.rejects(say(a, to[0], 'двадцать первое'), { hint: 'TOO_MANY' }); slow();
});

t('встречные отправки разом: номера по порядку, никто не зависает', async () => {
  const [a, b] = [await player('Туда'), await player('Обратно')]; const r = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? say(a, b, 'т' + i) : say(b, a, 'о' + i)))); assert.equal(new Set(r.map((x) => x.id)).size, 10);
  const f = await talk(a, b); assert.equal(f.items.length, 10); assert.equal(S.sql(`select count(*) from private.chat_talks where last_id = ${Math.max(...r.map((x) => x.id))}`), '2'); slow();
});

t('удаление: своё — сам, чужое — никто, даже администратор; у обоих пропадает с экрана', async () => {
  const [a, b] = [await player('Автор'), await player('Другой')], m = await say(a, b, 'ой'), k = await say(a, b, 'останется');
  for (const who of [b, boss]) await assert.rejects(rpc(who, 'chat_erase', { p_id: m.id }), { hint: 'FORBIDDEN' }); await assert.rejects(rpc(a, 'chat_erase', { p_id: 999999 }), { hint: 'FORBIDDEN' });
  await rpc(a, 'chat_erase', { p_id: m.id }); await rpc(a, 'chat_erase', { p_id: m.id }); const f = await talk(b, a); assert.deepEqual(texts(f), ['останется']); assert.deepEqual(f.gone, [m.id]); assert.equal(f.unread, 1); assert.equal(S.sql(`select text from private.chat_letters where id = ${m.id}`), '');
  await rpc(a, 'chat_erase', { p_id: k.id }); assert.deepEqual((await rpc(b, 'chat_list')).talks, []); slow();
});

t('запрет писать: читать можно, писать нельзя нигде; снимается', async () => {
  const [a, b] = [await player('Шумный'), await player('Тихий')], R = await room(a, b);
  await rpc(boss, 'chat_mute', { p_player: a.playerId, p_hours: 1 }); await assert.rejects(say(a, b, 'я'), { hint: 'MUTED' }); await assert.rejects(say(a, b, 'я', R.a), { hint: 'MUTED' });
  assert.ok((await talk(a, b)).me.muted > Date.now()); assert.ok((await rpc(a, 'chat_list')).me.muted); assert.deepEqual((await rpc(boss, 'chat_muted')).map((x) => x.name), ['Шумный']);
  await rpc(boss, 'chat_mute', { p_player: a.playerId, p_hours: 0 }); await say(a, b, 'спасибо'); await rpc(boss, 'chat_mute', { p_player: a.playerId }); await assert.rejects(say(a, b, 'я'), { hint: 'MUTED' });
  await rpc(boss, 'chat_mute', { p_player: a.playerId, p_hours: 0 }); await assert.rejects(rpc(boss, 'chat_mute', { p_player: boss.playerId }), /Себе/); slow();
});

t('хранение: 1000 последних на пару, срока нет, чужие пары не задеты', async () => {
  const [a, b, c] = [await player('Архив'), await player('Архив 2'), await player('Архив 3')]; await say(a, c, 'другая пара');
  S.sql(`insert into private.chat_letters (uid, from_id, to_id, text, created_at) select gen_random_uuid(), case when i % 2 = 0 then '${a.playerId}' else '${b.playerId}' end, case when i % 2 = 0 then '${b.playerId}' else '${a.playerId}' end, 'x' || i, now() - interval '400 days' from generate_series(1, 1100) i`);
  await say(a, b, 'новое'); const cnt = (q) => S.sql(`select count(*) from private.chat_letters where text in (${q})`); assert.equal(S.sql(`select count(*) from private.chat_letters where '${b.playerId}' in (from_id, to_id)`), '1000'); assert.deepEqual([cnt("'x101'"), cnt("'x102'"), cnt("'другая пара'")], ['0', '1', '1']);
  await rpc(boss, 'admin_delete_player', { p_id: a.playerId }); assert.equal(S.sql(`select (select count(*) from private.chat_letters where '${a.playerId}' in (from_id, to_id)) + (select count(*) from private.chat_talks where '${a.playerId}' in (player_id, other_id))`), '0', 'вместе с аккаунтом исчезает и переписка');
});

t('у каждой сетевой игры есть название для метки', () => {
  for (const app of fs.readdirSync(new URL('../apps/', import.meta.url)).filter((x) => { try { return fs.readFileSync(new URL(`../apps/${x}/index.html`, import.meta.url), 'utf8').includes('kunet.js'); } catch { return false; } })) assert.notEqual(S.sql(`select private.chat_game('${app}')`), 'Игра', app);
});

t('уведомления: по просьбе, только адресату и с его настройками; не чаще положенного', async () => {
  S.sql('delete from private.chat_letters'); const P = {}; for (const k of ['Автор', 'Да', 'Выкл', 'Стоп', 'Бот', 'Ночь', 'Без']) P[k] = await player(k); const ring = (from, to, text = 'привет') => say(P[from], P[to], text, { p_notify: true }), hour = () => S.sql("update private.chat_letters set created_at = created_at - interval '11 minutes'"), queue = () => S.sql("select count(*) from private.tg_outbox where kind = 'chat'");
  assert.equal((await ring('Автор', 'Да')).told, 0, 'бота нет'); S.sql('delete from private.chat_letters');
  assert.equal((await http(boss.token, '/functions/v1/telegram/setup', { action: 'connect', token: T.token })).data.ok, true);
  const link = async (p) => { const l = await rpc(p, 'telegram_link'); p.chat = ++chat; await T.say(p.chat, '/start ' + l.url.split('start=')[1]); await T.tap(p.chat, 'Да, это я'); await rpc(p, 'telegram_prefs', { p_quiet: false }); };
  for (const k of ['Автор', 'Да', 'Выкл', 'Стоп', 'Бот', 'Ночь']) await link(P[k]);
  await rpc(P['Выкл'], 'chat_prefs', { p_notify: false }); assert.deepEqual((await rpc(P['Выкл'], 'telegram_state')).off, ['chat']); assert.equal((await rpc(P['Выкл'], 'chat_list')).me.notify, false); await rpc(P['Стоп'], 'telegram_prefs', { p_stopped: true });
  S.sql(`update private.tg_links set active = false where player_id = '${P['Бот'].playerId}'; update private.tg_people set quiet = true, quiet_from = extract(hour from now() at time zone 'Asia/Bishkek'), quiet_to = (extract(hour from now() at time zone 'Asia/Bishkek')::int + 3) % 24 where player_id = '${P['Ночь'].playerId}'`);
  await assert.rejects(rpc(P['Без'], 'chat_list'), { hint: 'TELEGRAM_REQUIRED' }); await assert.rejects(say(P['Без'], P['Да'], 'я'), { hint: 'TELEGRAM_REQUIRED' });
  assert.equal((await say(P['Автор'], P['Да'], 'тихо')).told, null); assert.equal(queue(), '0');
  const one = { p_id: uuid(), p_to: P['Да'].playerId, p_text: '<a href="x">Заходи</a> на evil.com, @friend /stop & всё', p_notify: true }; assert.equal((await rpc(P['Автор'], 'chat_write', one)).told, 1); await rpc(P['Автор'], 'chat_write', one); assert.equal(queue(), '1', 'повтор уведомления не удваивает');
  await S.flush(); const got = T.last(P['Да'].chat); assert.match(got.text, /<b>Автор пишет вам<\/b>/); assert.ok(got.text.includes('&lt;a href=')); assert.ok(!got.text.includes('<a')); assert.ok(!/evil\.com|@friend|\/stop/.test(got.text), 'ссылки, имена и команды не нажимаются');
  assert.ok(got.keys.some((k) => k.text === 'Открыть чат' && k.url.endsWith('/?go=chat'))); for (const k of ['Автор', 'Выкл', 'Стоп', 'Бот', 'Ночь']) assert.ok(!/пишет вам/.test(T.last(P[k].chat)?.text || ''), k);
  assert.equal((await ring('Автор', 'Да')).told, -1); assert.equal((await ring('Да', 'Автор')).told, -1, 'общее ограничение: раз в минуту');
  for (const k of ['Выкл', 'Стоп', 'Бот', 'Без']) { hour(); S.sql('update private.chat_letters set notified = null'); assert.equal((await ring('Автор', k)).told, 0, k); }
  hour(); S.sql('update private.chat_letters set notified = null'); const last = await ring('Автор', 'Ночь'); assert.equal(last.told, 1); assert.equal(S.sql(`select due_at > now() from private.tg_outbox where ref = 'letter:${last.id}'`), 't', 'ждёт утра'); hour(); assert.equal((await ring('Да', 'Ночь')).told, 0, 'прежнее ещё ждёт утра');
  await rpc(P['Автор'], 'chat_erase', { p_id: last.id }); assert.equal(S.sql(`select count(*) from private.tg_outbox where ref = 'letter:${last.id}'`), '0', 'удалили до отправки — не уйдёт');
  hour(); S.sql('update private.chat_letters set notified = null'); await ring('Автор', 'Ночь'); await rpc(P['Ночь'], 'chat_block', { p_player: P['Автор'].playerId }); assert.equal(S.sql("select count(*) from private.tg_outbox where kind = 'chat' and sent_at is null"), '0', 'заблокировал — уведомление не придёт');
  hour(); const R = await room(P['Автор'], P['Да']); assert.equal((await say(P['Автор'], P['Да'], 'в игре', { ...R.a, p_notify: true })).told, null, 'из партии уведомлений нет');
  hour(); S.sql(`insert into private.chat_letters (uid, from_id, to_id, text, notified, created_at) select gen_random_uuid(), '${P['Автор'].playerId}', '${P['Да'].playerId}', 'x', 1, now() - interval '2 hours' from generate_series(1, 5)`); assert.equal((await ring('Автор', 'Да', 'шестое за день')).told, -1);
  await T.say(P['Да'].chat, '/reminders'); assert.match(T.last(P['Да'].chat).text, /Сообщения в чате: да/); S.sql("update private.telegram set status = 'off'");
});

t('переход: в базе уже есть общие и комнатные сообщения, открыта старая копия сайта', async () => {
  const st = await startStack({ until: '20261231003600' });
  try {
    const a = await player('Старый', st), b = await player('Старая', st), old = (who, text, o = {}) => rpc(who, 'chat_send', { p_id: uuid(), p_text: text, ...o });
    const x = await rpc(a, 'room_create', { p_game: 'tictac', p_state: {} }), y = await rpc(b, 'room_join', { p_id: x.id, p_player: '' }), A = { p_room: x.id, p_token: x.token }, B = { p_room: x.id, p_token: y.token };
    await old(a, 'всем привет'); const mine = await old(a, 'ходи', A); await old(b, 'хожу', B); assert.equal((await rpc(b, 'chat_feed', B)).items.length, 2);
    st.migrate(); for (let i = 0; i < 50; i++) { try { await rpc(a, 'chat_list'); break; } catch (e) { if (e.code !== 'PGRST202') throw e; await new Promise((r) => setTimeout(r, 100)); } }      // Data API перечитывает список функций
    for (const o of [{}, A]) { await assert.rejects(rpc(a, 'chat_feed', o), { hint: 'CHAT_OFF', message: /Общего чата больше нет/ }); await assert.rejects(old(a, 'ещё', o), { hint: 'CHAT_OFF' }); } await assert.rejects(rpc(a, 'chat_feed', { p_after: 0, p_limit: 100, p_read: true }), { hint: 'CHAT_OFF' }); await assert.rejects(rpc(a, 'chat_delete', { p_id: mine.id }), { hint: 'CHAT_OFF' });
    assert.equal(st.sql("select string_agg(text, ',' order by id) from private.chat_messages"), 'всем привет,ходи,хожу', 'прежнее не тронуто'); assert.equal((await rpc(b, 'online_ping')).chat, 0, 'счётчик старого сайта получает число'); assert.ok(!JSON.stringify([await rpc(b, 'chat_list'), await talk(b, a)]).includes('привет'));
    await say(a, b, 'по-новому', A); assert.equal((await rpc(b, 'online_ping')).chat, 1); assert.deepEqual(texts(await talk(b, a, { p_game: 'tictac' })), ['по-новому']); await rpc(a, 'room_leave', { p_id: x.id, p_token: x.token });
  } finally { await st.stop(); }
});
