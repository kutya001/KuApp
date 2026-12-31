/* Чат: права, чужая комната, частота, повтор отправки, запрет писать, уведомления в Telegram. Всё — на настоящей временной базе. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';

const skip = missing() || false, NO = '00000000-0000-0000-0000-000000000000', PASS = 'надёжный-пароль-1';
let S, T, boss, n = 0, chat = 9000;
before(async () => { if (skip) return; S = await startStack(); T = S.tg; boss = await enter(ADMIN.login, ADMIN.password); });
after(async () => { await S?.stop(); });
const t = (name, fn) => test(name, { skip }, fn);
async function http(token, path, body) {
  const r = await fetch(S.url + path, { method: 'POST', body: JSON.stringify(body ?? {}), headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json' } });
  return { status: r.status, data: await r.json().catch(() => null) };
}
async function rpc(who, fn, args = {}) { const r = await http(who?.token, '/rest/v1/rpc/' + fn, args); if (r.status >= 300) throw Object.assign(new Error(r.data?.message || r.status), { status: r.status, hint: r.data?.hint, code: r.data?.code }); return r.data; }
async function enter(login, password = PASS) { const s = (await http(null, '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password })).data; return { token: s.access_token, ...(await rpc({ token: s.access_token }, 'session_start')).data }; }
async function player(name) { const login = 'chat' + ++n, r = (await http(null, '/functions/v1/account', { action: 'register', login, password: PASS, name })).data; assert.ok(r.ok, r.error); return enter(login); }
const say = (who, text, o = {}) => rpc(who, 'chat_send', { p_id: uuid(), p_text: text, ...o }), feed = (who, o = {}) => rpc(who, 'chat_feed', o), texts = (f) => f.items.map((m) => m.text);
const slow = () => S.sql("update private.chat_messages set created_at = created_at - interval '2 minutes'");      // чтобы ограничение частоты не мешало следующему тесту
async function room(a, b, game = 'tictac') { const x = await rpc(a, 'room_create', { p_game: game, p_state: {} }), y = b && await rpc(b, 'room_join', { p_id: x.id, p_player: '' }); return { id: x.id, a: { p_room: x.id, p_token: x.token }, b: y && { p_room: x.id, p_token: y.token } }; }

t('гостю чат закрыт целиком, таблицы и внутренние функции — всем', async () => {
  const p = await player('Азат');
  for (const [fn, args] of [['chat_feed', {}], ['chat_send', { p_id: uuid(), p_text: 'я' }], ['chat_delete', { p_id: 1 }], ['chat_mute', { p_player: 'x' }], ['chat_muted', {}], ['chat_prefs', { p_notify: true }]]) await assert.rejects(rpc(null, fn, args), { code: '42501' }, fn);
  assert.equal(S.sql("select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'private' and p.proname like 'chat\\_%' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))"), '0');
  assert.equal(S.sql("select count(*) from pg_class where relname in ('chat_messages', 'chat_people') and relrowsecurity and not has_table_privilege('authenticated', oid, 'select') and not has_table_privilege('anon', oid, 'select')"), '2');
  await assert.rejects(rpc(p, 'chat_muted'), { hint: 'FORBIDDEN' }); await assert.rejects(rpc(p, 'chat_mute', { p_player: boss.playerId }), { hint: 'FORBIDDEN' });
});

t('общий чат: порции вперёд и назад, непрочитанное, повтор той же отправки не удваивает', async () => {
  const a = await player('Айдай'), b = await player('Бакыт'); assert.equal((await rpc(b, 'online_ping')).chat, 0);
  const id = uuid(), m1 = await rpc(a, 'chat_send', { p_id: id, p_text: '  Привет!\r\n\n\n\nКто играет?  ' }), again = await rpc(a, 'chat_send', { p_id: id, p_text: 'другое' });
  assert.equal(m1.text, 'Привет!\n\nКто играет?'); assert.equal(again.id, m1.id); assert.equal(again.text, m1.text); assert.equal(m1.name, 'Айдай'); assert.equal(m1.who, a.playerId);
  for (let i = 2; i <= 4; i++) await say(a, 'текст ' + i);
  assert.equal((await rpc(b, 'online_ping')).chat, 4); assert.equal((await rpc(a, 'online_ping')).chat, 0, 'своё — не новое');
  let f = await feed(b, { p_limit: 2 }); assert.deepEqual(texts(f), ['текст 3', 'текст 4']); assert.equal(f.more, true); assert.equal(f.unread, 4);
  f = await feed(b, { p_limit: 2, p_before: f.items[0].id }); assert.deepEqual(texts(f), [m1.text, 'текст 2']); assert.equal(f.more, false);
  f = await feed(b, { p_after: m1.id, p_limit: 2, p_read: true }); assert.deepEqual(texts(f), ['текст 2', 'текст 3']); assert.equal(f.more, true); assert.equal(f.unread, 1);
  await feed(b, { p_read: true, p_before: m1.id + 1 }); assert.equal((await rpc(b, 'online_ping')).chat, 1, 'чтение старого не сдвигает отметку назад');
  await feed(b, { p_read: true }); assert.equal((await rpc(b, 'online_ping')).chat, 0);
  assert.equal(S.sql("select count(*) from realtime.sent where topic = 'chat:all' and payload::text like '%Привет%'"), '0', 'в канал текст не уходит'); slow();
});

t('текст хранится как есть, но без управляющих знаков; длина ограничена', async () => {
  const a = await player('<b>Хакер</b>'), evil = '<img src=x onerror=alert(1)> </script> javascript:1';
  assert.equal((await say(a, evil)).text, evil); assert.equal((await say(a, 'а\u202Eб\u0007в\u2066г')).text, 'а б в г');
  for (const x of ['', '   ', '\n\n', '\u200B', null]) await assert.rejects(say(a, x), { hint: 'EMPTY' });
  await assert.rejects(say(a, 'я'.repeat(501)), { hint: 'TOO_LONG' }); assert.equal((await say(a, 'я'.repeat(500))).text.length, 500); slow();
});

t('комната: читают и пишут только её участники', async () => {
  const [a, b, c] = [await player('Хозяин'), await player('Гость'), await player('Чужой')], R = await room(a, b), mine = await room(c, null);
  await say(a, 'ходи', R.a); await say(b, 'хожу', { ...R.b, p_notify: true }); assert.deepEqual(texts(await feed(b, R.b)), ['ходи', 'хожу']);
  const strangers = [[c, { p_room: R.id }], [c, { p_room: R.id, p_token: NO }], [c, R.a], [c, R.b], [c, { p_room: R.id, p_token: mine.a.p_token }], [boss, R.a], [a, { p_room: R.id }], [a, R.b], [b, R.a], [a, { p_room: 'ZZZZ', p_token: R.a.p_token }], [a, { p_room: '', p_token: NO }], [a, { p_room: 'all', p_token: NO }]];
  for (const [who, o] of strangers) { await assert.rejects(feed(who, o), { hint: 'NOT_MEMBER' }, JSON.stringify(o)); await assert.rejects(say(who, 'пустите', o), { hint: 'NOT_MEMBER' }); }
  assert.ok(!texts(await feed(c)).some((x) => /ход|хож/.test(x)), 'в общую ленту комната не попадает'); assert.equal((await rpc(c, 'online_ping')).chat, 0);
  const hear = (who, topic) => S.sql(`select set_config('request.jwt.claims', '{"sub":"' || auth_uid || '","iat":4102444800}', true) from public.players where id = '${who.playerId}'; select private.can_listen('${topic}')`).split('\n').at(-1);
  assert.equal(hear(a, 'chat:' + R.id), 't'); assert.equal(hear(c, 'chat:' + R.id), 'f'); assert.equal(hear(boss, 'chat:' + R.id), 'f'); assert.equal(hear(c, 'chat:all'), 't'); assert.equal(hear(c, 'chat:%'), 'f');
  assert.equal(S.sql(`select count(*) from realtime.sent where topic = 'chat:${R.id}' and payload::text like '%ход%'`), '0');
  await rpc(b, 'room_leave', { p_id: R.id, p_token: R.b.p_token }); await assert.rejects(say(a, 'ты где', R.a), { hint: 'ROOM_CLOSED' }); const f = await feed(a, R.a); assert.equal(f.open, false); assert.equal(f.items.length, 2);
  S.sql(`delete from private.rooms where id = '${R.id}'`); assert.equal(S.sql(`select count(*) from private.chat_messages where ch = '${R.id}'`), '0', 'вместе с комнатой исчезает и переписка');
  const D = await room(a, b); S.sql(`update private.rooms set state = '{"left":[false,true]}' where id = '${D.id}'`); await assert.rejects(feed(b, D.b), { hint: 'NOT_MEMBER' }, 'вышел из-за стола — переписку больше не видит'); await feed(a, D.a); slow();
});

t('номер отправки нельзя использовать, чтобы увидеть чужое или перенести своё', async () => {
  const [a, b] = [await player('Первый'), await player('Второй')], id = uuid(), R = await room(a, b); await rpc(a, 'chat_send', { p_id: id, p_text: 'тайна', ...R.a });
  assert.equal((await rpc(b, 'chat_send', { p_id: id, p_text: 'моё' })).text, 'моё'); await assert.rejects(rpc(a, 'chat_send', { p_id: id, p_text: 'х' }), /занят/); slow();
});

t('частота: пять подряд, двадцать в минуту; удалённые тоже считаются', async () => {
  const a = await player('Быстрый'), sent = []; for (let i = 0; i < 5; i++) sent.push(await say(a, 'раз ' + i)); await assert.rejects(say(a, 'шестое'), { hint: 'TOO_MANY' });
  await rpc(a, 'chat_delete', { p_id: sent[0].id }); await assert.rejects(say(a, 'шестое'), { hint: 'TOO_MANY' });
  const both = await Promise.allSettled(Array.from({ length: 8 }, () => say(a, 'разом'))); assert.equal(both.filter((x) => x.status === 'fulfilled').length, 0);
  for (let k = 0; k < 3; k++) { S.sql("update private.chat_messages set created_at = created_at - interval '11 seconds'"); for (let i = 0; i < 5; i++) await say(a, 'ещё'); }
  S.sql("update private.chat_messages set created_at = created_at - interval '11 seconds'"); await assert.rejects(say(a, 'двадцать первое'), { hint: 'TOO_MANY' }); slow();
});

t('удаление: своё — сам, любое — администратор; у остальных пропадает с экрана', async () => {
  const [a, b] = [await player('Автор'), await player('Другой')], m = await say(a, 'ой'), k = await say(a, 'грубость');
  await assert.rejects(rpc(b, 'chat_delete', { p_id: m.id }), { hint: 'FORBIDDEN' }); await assert.rejects(rpc(b, 'chat_delete', { p_id: 999999 }), { hint: 'FORBIDDEN' });
  await rpc(a, 'chat_delete', { p_id: m.id }); await rpc(a, 'chat_delete', { p_id: m.id }); await rpc(boss, 'chat_delete', { p_id: k.id });
  const f = await feed(b); assert.ok(!f.items.some((x) => x.id === m.id || x.id === k.id)); assert.ok(f.gone.includes(m.id) && f.gone.includes(k.id)); assert.equal(S.sql(`select string_agg(text, '') from private.chat_messages where id in (${m.id}, ${k.id})`), ''); slow();
});

t('запрет писать: читать можно, писать нельзя нигде; снимается', async () => {
  const [a, b] = [await player('Шумный'), await player('Тихий')], R = await room(a, b);
  await rpc(boss, 'chat_mute', { p_player: a.playerId, p_hours: 1 }); await assert.rejects(say(a, 'я'), { hint: 'MUTED' }); await assert.rejects(say(a, 'я', R.a), { hint: 'MUTED' });
  assert.ok((await feed(a)).me.muted > Date.now()); assert.deepEqual((await rpc(boss, 'chat_muted')).map((x) => x.name), ['Шумный']);
  await rpc(boss, 'chat_mute', { p_player: a.playerId, p_hours: 0 }); await say(a, 'спасибо'); await rpc(boss, 'chat_mute', { p_player: a.playerId }); await assert.rejects(say(a, 'я'), { hint: 'MUTED' });
  await rpc(boss, 'chat_mute', { p_player: a.playerId, p_hours: 0 }); await assert.rejects(rpc(boss, 'chat_mute', { p_player: boss.playerId }), /Себе/); slow();
});

t('кому чат закрыт (детский аккаунт), решает private.chat_allowed', async () => {
  const a = await player('Малыш'), was = S.sql("select pg_get_functiondef('private.chat_allowed(text)'::regprocedure)"); await say(boss, 'для взрослых');
  S.sql(`create or replace function private.chat_allowed(p_player text) returns boolean language sql stable set search_path = '' as $$ select p_player <> '${a.playerId}' $$`);
  await assert.rejects(feed(a), { hint: 'CHAT_OFF' }); await assert.rejects(say(a, 'я'), { hint: 'CHAT_OFF' }); assert.equal((await rpc(a, 'online_ping')).chat, null); S.sql(was); await feed(a); slow();
});

t('хранение: в общем чате 1000 последних и не старше 90 дней', async () => {
  const a = await player('Архив'); S.sql(`insert into private.chat_messages (uid, player_id, text, created_at) select gen_random_uuid(), '${a.playerId}', 'x' || i, now() - interval '1 day' from generate_series(1, 1100) i`);
  S.sql("update private.chat_messages set created_at = now() - interval '91 days' where text = 'x1100'"); await say(a, 'новое'); assert.equal(S.sql("select count(*) from private.chat_messages where ch = 'all'"), '999'); assert.equal(S.sql("select count(*) from private.chat_messages where text in ('x5', 'x1100')"), '0');
});

t('уведомления: по просьбе, только тем, кто привязал и не выключил; не чаще положенного', async () => {
  S.sql('delete from private.chat_messages'); const P = {}; for (const k of ['Автор', 'Да', 'Выкл', 'Стоп', 'Бот', 'Ночь', 'Без']) P[k] = await player(k);
  assert.equal((await say(P['Автор'], 'бота нет', { p_notify: true })).told, 0);
  assert.equal((await http(boss.token, '/functions/v1/telegram/setup', { action: 'connect', token: T.token })).data.ok, true);
  const link = async (p) => { const l = await rpc(p, 'telegram_link'); p.chat = ++chat; await T.say(p.chat, '/start ' + l.url.split('start=')[1]); await T.tap(p.chat, 'Да, это я'); await rpc(p, 'telegram_prefs', { p_quiet: false }); };
  for (const k of ['Автор', 'Да', 'Выкл', 'Стоп', 'Бот', 'Ночь']) await link(P[k]);
  await rpc(P['Выкл'], 'chat_prefs', { p_notify: false }); assert.deepEqual((await rpc(P['Выкл'], 'telegram_state')).off, ['chat']); assert.equal((await feed(P['Выкл'])).me.notify, false); await rpc(P['Стоп'], 'telegram_prefs', { p_stopped: true });
  S.sql(`update private.tg_links set active = false where player_id = '${P['Бот'].playerId}'; update private.tg_people set quiet = true, quiet_from = extract(hour from now() at time zone 'Asia/Bishkek'), quiet_to = (extract(hour from now() at time zone 'Asia/Bishkek')::int + 3) % 24 where player_id = '${P['Ночь'].playerId}'`);
  await assert.rejects(feed(P['Без']), { hint: 'TELEGRAM_REQUIRED' }); slow();
  assert.equal((await say(P['Автор'], 'тихо')).told, null); assert.equal(S.sql("select count(*) from private.tg_outbox where kind = 'chat'"), '0');
  const id = uuid(), text = '<a href="x">Заходи</a> на evil.com, @friend /stop & всё', m = await rpc(P['Автор'], 'chat_send', { p_id: id, p_text: text, p_notify: true }); assert.equal(m.told, 2, 'один сейчас, один утром');
  await rpc(P['Автор'], 'chat_send', { p_id: id, p_text: text, p_notify: true }); assert.equal(S.sql("select count(*) from private.tg_outbox where kind = 'chat'"), '2', 'повтор уведомления не удваивает');
  await S.flush(); const got = T.last(P['Да'].chat); assert.match(got.text, /<b>Автор пишет в чате<\/b>/); assert.ok(got.text.includes('&lt;a href=')); assert.ok(!got.text.includes('<a')); assert.ok(!/evil\.com|@friend|\/stop/.test(got.text), 'ссылки, имена и команды не нажимаются');
  assert.ok(got.keys.some((k) => k.text === 'Открыть чат' && k.url.endsWith('/?go=chat'))); for (const k of ['Автор', 'Выкл', 'Стоп', 'Бот', 'Ночь']) assert.ok(!/пишет в чате/.test(T.last(P[k].chat)?.text || ''), k);
  assert.equal((await say(P['Автор'], 'ещё', { p_notify: true })).told, -1); assert.equal((await say(P['Да'], 'и я', { p_notify: true })).told, -1, 'общее ограничение: раз в минуту'); slow();
  const last = await say(P['Да'], 'второе', { p_notify: true }); assert.equal(last.told, 1, 'кому прежнее ещё ждёт утра, второго не будет'); await rpc(P['Да'], 'chat_delete', { p_id: last.id }); assert.equal(S.sql(`select count(*) from private.tg_outbox where ref = '${last.id}'`), '0', 'удалили до отправки — не уйдёт');
  const R = await room(P['Автор'], P['Да']); S.sql("update private.chat_messages set created_at = created_at - interval '1 hour'"); assert.equal((await say(P['Автор'], 'в игре', { ...R.a, p_notify: true })).told, null, 'из комнаты уведомлений нет');
  S.sql(`insert into private.chat_messages (uid, player_id, text, notified, created_at) select gen_random_uuid(), '${P['Автор'].playerId}', 'x', 1, now() - interval '2 hours' from generate_series(1, 5)`); assert.equal((await say(P['Автор'], 'шестое за день', { p_notify: true })).told, -1);
  await T.say(P['Да'].chat, '/reminders'); assert.match(T.last(P['Да'].chat).text, /Общий чат: да/);
});
