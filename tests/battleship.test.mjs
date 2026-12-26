/* «Морской бой»: правила, компьютер (не подглядывает и соответствует уровням) и партия по сети на настоящей базе. */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { startStack, missing } from './supabase-stack.mjs';

/* ── Правила и компьютер ── */
const code = ['rules', 'ai'].map((f) => fs.readFileSync(new URL(`../apps/battleship/js/${f}.js`, import.meta.url), 'utf8')).join('\n');
const G = vm.createContext({ console }); vm.runInContext(code + '\nObject.assign(globalThis, { Sea, SeaAI });', G); const { Sea, SeaAI } = G;
const plain = (v) => JSON.parse(JSON.stringify(v));

test('правила: случайный флот верен, выстрел, потопление и клетки вокруг, запрет касания', () => {
  for (let i = 0; i < 500; i++) assert.ok(Sea.valid(Sea.random()));
  assert.ok(!Sea.valid(Sea.random().slice(1))); assert.ok(!Sea.canPlace([{ x: 0, y: 0, l: 2, v: false }], { x: 2, y: 1, l: 1, v: false }), 'углом тоже нельзя'); assert.ok(Sea.canPlace([{ x: 0, y: 0, l: 2, v: false }], { x: 3, y: 1, l: 1, v: false }));
  const b = Sea.side(FLEET); assert.equal(Sea.fire(b, 9, 9).r, 'miss'); assert.equal(Sea.fire(b, 9, 9), null, 'второй раз в ту же клетку нельзя');
  assert.equal(Sea.fire(b, 0, 0).r, 'hit'); assert.equal(b.m[11], 0, 'пока корабль не потоплен, соседние клетки не закрываются'); for (const x of [1, 2]) Sea.fire(b, x, 0); assert.equal(Sea.fire(b, 3, 0).r, 'sunk');
  assert.deepEqual(plain(b.m.slice(10, 16)), [3, 3, 3, 3, 3, 0]); assert.equal(b.m[4], 3);
});
test('компьютер: видит только отметки, а не корабли', () => {
  const src = fs.readFileSync(new URL('../apps/battleship/js/ai.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('function fleet')[0]; assert.doesNotMatch(src, /\.ships|\.fleet/, 'в коде компьютера нет обращения к флоту');
  // одинаковые отметки при разных флотах дают одинаковый выбор
  const seed = (n) => () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (const lvl of ['easy', 'mid', 'hard']) { const view = Sea.view(Sea.side(Sea.random())), v2 = Sea.view(Sea.side(Sea.random())); assert.deepEqual(plain(view), plain(v2)); assert.deepEqual([1, 2, 3].map((n) => SeaAI.aim(view, lvl, seed(n))), [1, 2, 3].map((n) => SeaAI.aim(v2, lvl, seed(n)))); }
});
/* Меньше ~55 выстрелов при случайной расстановке не выходит ни у одного способа поиска: даже если заранее знать место всех кораблей
 * от двух палуб, на четыре одиночных уходит 41 выстрел. Поэтому «сложный» силён ещё и тем, как прячет свой флот. */
for (const [lvl, lo, hi] of [['easy', 65, 71], ['mid', 56.5, 60], ['hard', 50, 56]]) test(`компьютер: уровень ${lvl} — в среднем от ${lo} до ${hi} выстрелов на 2000 партиях`, (t) => {
  let sum = 0;
  for (let i = 0; i < 2000; i++) { const b = Sea.side(Sea.random()); let n = 0; for (;;) { const c = SeaAI.aim(Sea.view(b), lvl); const r = Sea.fire(b, c % 10, c / 10 | 0); assert.ok(r, 'компьютер стреляет только в свободные клетки'); n++; if (r.win) break; } sum += n; }
  t.diagnostic(`${lvl}: ${sum / 2000}`); assert.ok(sum / 2000 >= lo && sum / 2000 <= hi, `${lvl}: ${sum / 2000}`);
});

test('компьютер: сложный выигрывает у обычного заметно чаще половины партий, лёгкий — заметно реже', (t) => {
  const duel = (lvl) => { let w = 0; for (let i = 0; i < 1000; i++) { const a = Sea.side(Sea.random()), f = SeaAI.fleet(lvl), b = Sea.side(f); assert.ok(Sea.valid(f)); let turn = i % 2; for (;;) { const T = turn ? a : b, c = SeaAI.aim(Sea.view(T), turn ? lvl : 'mid'), r = Sea.fire(T, c % 10, c / 10 | 0); if (r.win) break; if (r.r === 'miss') turn = 1 - turn; } w += turn; } return w / 1000; };
  const e = duel('easy'), h = duel('hard'); t.diagnostic(`лёгкий ${e}, сложный ${h}`); assert.ok(e < 0.3 && h > 0.62, `${e} ${h}`);
});

/* ── По сети ── */
const FLEET = [[0, 0, 4], [0, 2, 3], [5, 2, 3], [0, 4, 2], [3, 4, 2], [6, 4, 2], [0, 6, 1], [2, 6, 1], [4, 6, 1], [6, 6, 1]].map(([x, y, l]) => ({ x, y, l, v: false }));
const CELLS = FLEET.flatMap((s) => Array.from({ length: s.l }, (_, i) => [s.x + i, s.y]));
const skip = missing() || false; let S, n = 0;
describe('сеть', () => {                      // стенд поднимается после долгих расчётов: иначе соединения с ним успевают закрыться
before(async () => { if (!skip) { S = await startStack(); S.sql("insert into private.access_rules values ('battleship', true, true)"); } });
after(async () => { await S?.stop(); });
const t = (name, fn) => test(name, { skip }, fn);
async function http(token, path, body) {
  const r = await fetch(S.url + path, { method: 'POST', body: JSON.stringify(body), headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json' } });
  const d = await r.json().catch(() => null); if (r.status >= 300) throw Object.assign(new Error(d?.message || d?.error || String(r.status)), { hint: d?.hint }); return d;
}
const rpc = (token, fn, args = {}) => http(token, '/rest/v1/rpc/' + fn, args);
async function player(name = 'Игрок') {
  const login = 'sea' + ++n, password = 'надёжный-пароль-1'; assert.ok((await http(null, '/functions/v1/account', { action: 'register', login, password, name })).ok);
  const s = await http(null, '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password }); return { t: s.access_token, ...(await rpc(s.access_token, 'session_start')).data };
}
/** Комната на двоих. Возвращает удобные вызовы: seat — место. */
async function room(p, q, state = {}) {
  const a = await rpc(p.t, 'room_create', { p_game: 'battleship', p_state: state }), b = await rpc(q.t, 'room_join', { p_id: a.id, p_player: '' }), who = [p, q], key = [a.token, b.token];
  const R = { id: a.id, who, key, call: (seat, fn, args = {}) => rpc(who[seat].t, fn, { p_id: a.id, p_token: key[seat], ...args }),
    get: () => rpc(null, 'room_get', { p_id: a.id }), place: (seat, fleet = FLEET, round = 1) => R.call(seat, 'battle_place', { p_round: round, p_fleet: fleet }),
    shoot: async (seat, x, y, ver) => R.call(seat, 'battle_shoot', { p_ver: ver ?? (await R.get()).ver, p_x: x, p_y: y }),
    late: () => S.sql(`set kuapp.battle = 'on'; update private.rooms set state = state || '{"dl":1}' where id = '${a.id}'`),
    win: async (seat) => { let g = await R.get(); if (g.turn !== seat) g = await R.shoot(1 - seat, 9, 9, g.ver); const m = g.state.m[1 - seat]; for (const [x, y] of CELLS) if (m[y * 10 + x] === '0') g = await R.shoot(seat, x, y, g.ver); return g; } };
  return R;
}
const ready = async (p, q) => { const R = await room(p, q); await R.place(0); await R.place(1); return R; };
const xp = async (u) => { const v = await rpc(u.t, 'current_profile'); return [v.total_xp, v.rated_xp]; };
const games = () => Number(S.sql('select count(*) from public.matches'));

t('сеть: расстановка проверяется, начальное состояние ставит сервер', async () => {
  const [p, q] = [await player('Первый'), await player('Второй')], c = await rpc(p.t, 'room_create', { p_game: 'battleship', p_state: { ph: 'over', win: 0, m: ['x'] } });
  for (const game of ['battleship2', 'battleship_x']) await assert.rejects(rpc(p.t, 'room_create', { p_game: game, p_state: {} }), /Нет такой игры/, 'та же игра под другим именем обошла бы проверки');
  assert.equal(c.state.ph, 'place'); assert.equal(c.state.dl, null, 'пока соперника нет, часы стоят'); await assert.rejects(rpc(p.t, 'battle_place', { p_id: c.id, p_token: c.token, p_round: 1, p_fleet: FLEET }), /не присоединился/);
  const R = await room(p, q), g = await R.get(); assert.ok(Math.abs(g.state.dl - g.now - 90000) < 3000);
  const mv = (i, o) => FLEET.map((s, k) => (k === i ? { ...s, ...o } : s));
  for (const [bad, why] of [[null, /десять/], [{}, /десять/], [FLEET.slice(1), /десять/], [[...FLEET, FLEET[9]], /десять/], [mv(9, { l: 2 }), /Состав/], [mv(0, { x: 7 }), /край/], [mv(0, { y: 8, v: true }), /край/], [mv(9, { x: 5, y: 7 }), /касаться/], [mv(9, { x: 4, y: 6 }), /касаться/],
    [mv(9, { x: 10 }), /неверна/], [mv(9, { x: -1 }), /неверна/], [mv(9, { x: 1.5 }), /неверна/], [mv(9, { l: 5 }), /неверна/], [mv(9, { v: 'да' }), /неверна/], [mv(9, { x: null }), /неверна/], [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], /неверна/]]) await assert.rejects(R.place(0, bad), why, JSON.stringify(bad));
  const a = await R.place(0, FLEET.map((s) => ({ ...s, note: 'лишнее' }))); assert.deepEqual(a.state.ready, [true, false]); assert.deepEqual(a.fleet[0], FLEET[0]); assert.equal(a.state.ph, 'place');
  assert.deepEqual((await R.place(0, Sea.random())).fleet, FLEET, 'переставить готовый флот нельзя'); await assert.rejects(R.shoot(0, 0, 0), /не идёт/);
  const b = await R.place(1); assert.equal(b.state.ph, 'play'); assert.equal(b.turn, b.state.first); assert.ok(b.state.dl - b.now <= 30000);
  for (let i = 0; i < 40; i++) assert.ok(Sea.valid(JSON.parse(S.sql('select private.battle_random()'))), 'случайная расстановка сервера верна');
});
t('сеть: чужие корабли не видны ни в комнате, ни в канале, ни в ответах', async () => {
  const [p, q, x] = [await player(), await player(), await player()], R = await room(p, q); const secret = Sea.random(); await R.place(1, secret); await R.place(0);
  let g = await R.get(); if (g.turn !== 0) g = await R.shoot(1, 9, 9, g.ver);
  const [w1, w2] = Sea.cells(secret.find((s) => s.l === 4)), hit = await R.shoot(0, ...w1, g.ver); assert.deepEqual(hit.lastMove.move, { x: w1[0], y: w1[1], r: 'hit' }); assert.deepEqual(hit.state.sunk, [[], []], 'раненый корабль не показан');
  const answers = [hit, await R.shoot(0, ...w2, hit.ver), await R.call(0, 'battle_state'), await R.call(0, 'battle_claim'), await R.get(), await rpc(p.t, 'room_get', { p_id: R.id, p_token: R.key[0] }), await rpc(p.t, 'room_get', { p_id: R.id, p_token: R.key[1] }), await rpc(p.t, 'battle_state')];
  for (const a of answers) { assert.equal(a.state.fleets, null); if (a.fleet) assert.deepEqual(a.fleet, FLEET, 'в ответе только свой флот'); const m = [...a.state.m[1]].filter((c) => c === '2').length; assert.ok(m <= 2); assert.ok(!('fleet' in a.state)); }
  const sent = S.sql(`select payload from realtime.sent where topic = 'room:${R.id}'`).split('\n').map((l) => JSON.parse(l)); assert.ok(sent.length >= 5);
  for (const m of sent) { assert.equal(m.state.fleets, null); assert.deepEqual(m.state.sunk, [[], []]); assert.ok(!('fleet' in m) && !('token' in m)); }
  await assert.rejects(rpc(x.t, 'battle_state', { p_id: R.id, p_token: '00000000-0000-0000-0000-000000000000' }), /не участник/); await assert.rejects(rpc(x.t, 'battle_state', { p_id: R.id }), /не участник/); assert.equal(await rpc(x.t, 'battle_state'), null);
  for (const fn of ['battle_random', 'battle_view', 'battle_tick']) await assert.rejects(rpc(p.t, fn, {})); const r = await fetch(S.url + '/rest/v1/battle_fleets', { headers: { apikey: S.key, authorization: 'Bearer ' + p.t } }); assert.ok(r.status >= 400);
  assert.equal(S.sql("select string_agg(c.relname || c.relrowsecurity, ',') from pg_class c where c.relname = 'battle_fleets'"), 'battle_fleetstrue');
});
t('сеть: очередь, повтор клетки, устаревшая версия и два выстрела разом', async () => {
  const [p, q] = [await player(), await player()], R = await ready(p, q); let g = await R.get(); const me = g.turn, foe = 1 - me;
  await assert.rejects(R.shoot(foe, 0, 0, g.ver), /не ваш ход/); await assert.rejects(R.shoot(me, 10, 0, g.ver), /клетки нет/); await assert.rejects(R.shoot(me, -1, 0, g.ver), /клетки нет/);
  await assert.rejects(rpc(R.who[foe].t, 'battle_shoot', { p_id: R.id, p_token: '00000000-0000-0000-0000-000000000000', p_ver: g.ver, p_x: 0, p_y: 0 }), /не участник/);
  assert.equal((await R.shoot(me, 0, 0, g.ver - 1)).stale, true); assert.equal((await R.get()).ver, g.ver, 'устаревший выстрел ничего не меняет');
  const two = await Promise.all([R.shoot(me, 0, 0, g.ver), R.shoot(me, 1, 0, g.ver)]); assert.equal(two.filter((r) => r.stale).length, 1, 'из двух одновременных засчитан один'); g = await R.get(); assert.equal([...g.state.m[foe]].filter((c) => c !== '0').length, 1); assert.equal(g.turn, me, 'попал — стреляет ещё');
  const [x] = [...g.state.m[foe].slice(0, 2)].map((c, i) => (c === '2' ? i : -1)).filter((i) => i >= 0); await assert.rejects(R.shoot(me, x, 0, g.ver), /уже стреляли/);
  for (const c of [0, 1, 2, 3]) if (c !== x) g = await R.shoot(me, c, 0, g.ver); assert.equal(g.lastMove.move.r, 'sunk'); assert.deepEqual(g.state.sunk[foe], [FLEET[0]]); assert.equal(g.state.m[foe].slice(0, 16), '2222300000333330'); await assert.rejects(R.shoot(me, 4, 1, g.ver), /уже стреляли/);
  g = await R.shoot(me, 9, 9, g.ver); assert.equal(g.turn, foe); await assert.rejects(R.shoot(me, 8, 9, g.ver), /не ваш ход/);
  const both = await Promise.allSettled([R.shoot(foe, 9, 9, g.ver), R.shoot(me, 8, 8, g.ver)]); assert.equal(both[0].status, 'fulfilled'); assert.ok(!both[0].value.stale); g = await R.get(); assert.equal(g.state.m[foe][88], '0', 'выстрел не в свой ход не проходит');
});
t('сеть: время вышло — случайная расстановка, пропуск хода, три пропуска подряд — поражение', async () => {
  const [p, q] = [await player(), await player()], R = await room(p, q); let g = await R.call(0, 'battle_claim'); assert.equal(g.state.ph, 'place', 'раньше срока ничего не меняется');
  await R.place(0); R.late(); g = await R.call(0, 'battle_claim'); assert.equal(g.state.ph, 'play'); assert.deepEqual(g.fleet, FLEET); assert.ok(Sea.valid((await R.call(1, 'battle_state')).fleet)); assert.ok(Sea.valid((await R.place(1)).fleet), 'опоздавшему отдаётся его случайный флот');
  // ходит всё время один и тот же: соперник каждый раз мажет, а он молчит
  const lazy = g.turn, act = 1 - lazy; const skipTurn = async () => { R.late(); return R.call(act, 'battle_claim'); };
  g = await skipTurn(); assert.equal(g.turn, act); assert.equal(g.state.skip[lazy], 1); assert.deepEqual(g.lastMove.move, { skip: true });
  const free = () => { const i = [...g.state.m[lazy]].findIndex((c, k) => c === '0' && !JSON.parse(S.sql(`select fleet from private.battle_fleets where room_id='${R.id}' and seat=${lazy}`)).some((s) => Sea.cells(s).some(([x, y]) => y * 10 + x === k))); return [i % 10, i / 10 | 0]; };
  g = await R.shoot(act, ...free(), g.ver); assert.equal(g.turn, lazy); const again = await Promise.all([(R.late(), R.call(0, 'battle_claim')), R.call(1, 'battle_claim')]); assert.equal(Math.max(...again.map((v) => v.state.skip[lazy])), 2, 'два запроса сразу — один пропуск');
  g = await R.get(); const before = games(); R.late(); assert.equal((await R.shoot(act, ...free(), g.ver)).stale, true, 'опоздавший выстрел не засчитан'); g = await R.get(); assert.equal(g.turn, lazy); assert.equal(g.state.skip[act], 1);
  g = await skipTurn(); assert.equal(g.state.ph, 'over'); assert.equal(g.state.win, act); assert.equal(g.state.why, 'skip'); assert.equal(g.status, 'finished'); assert.equal(games(), before + 1); assert.equal(g.state.fleets.length, 2);
  // выстрел обнуляет пропуски
  const T = await ready(p, q); let h = await T.get(); const s = h.turn; T.late(); h = await T.call(0, 'battle_claim'); h = await T.shoot(1 - s, 9, 9, h.ver); h = await T.shoot(s, 9, 9, h.ver); assert.deepEqual(h.state.skip, [0, 0]);
});
t('сеть: итог считает только сервер — подделать его нельзя', async () => {
  const [p, q] = [await player(), await player()], R = await ready(p, q), g = await R.get(), was = games(), me = g.turn;
  const move = (o) => R.call(me, 'room_move', { p_ver: g.ver, p_state: g.state, p_turn: me, p_move: null, p_finished: false, ...o });
  for (const o of [{ p_finished: true }, { p_state: { ...g.state, ph: 'over', win: me } }, { p_turn: 1 - me }, { p_move: { x: 0, y: 0, r: 'miss' } }]) await assert.rejects(move(o), /ведёт сервер/);
  await assert.rejects(R.call(me, 'room_reset', { p_state: {}, p_round: 1, p_turn: me }), /ведёт сервер/); for (const w of [0, 1, -1]) for (const s of [0, 1]) assert.equal(await R.call(s, 'room_result', { p_round: 1, p_winner: w }), false);
  assert.deepEqual(await R.get().then((r) => [r.ver, r.state]), [g.ver, g.state]); assert.equal(games(), was);
  const end = await R.win(1 - me); assert.equal(end.state.win, 1 - me); assert.equal(end.status, 'finished'); assert.deepEqual(end.state.fleets, [FLEET, FLEET], 'после конца видны оба флота'); assert.equal(games(), was + 1);
  for (const s of [0, 1]) await R.call(s, 'room_result', { p_round: 1, p_winner: me }).catch(() => {}); await assert.rejects(R.call(me, 'room_reset', { p_state: {}, p_round: 1, p_turn: 0 }), /ведёт сервер/); await R.call(me, 'room_leave'); assert.equal(games(), was + 1, 'второй раз партия не засчитывается');
  assert.deepEqual(await xp(R.who[1 - me]), [25, 20]); assert.deepEqual(await xp(R.who[me]), [5, 0]);
  assert.equal(S.sql(`select winner from public.matches order by id desc limit 1`), String(1 - me)); assert.equal(S.sql(`select wins || '/' || losses from public.game_stats where game = 'battleship' and player_id = '${R.who[1 - me].playerId}'`), '1/0');
});
t('сеть: реванш по согласию обоих, каждый раунд засчитан один раз, первым ходит другой', async () => {
  const [p, q] = [await player(), await player()], R = await ready(p, q), was = games(); assert.equal((await R.call(0, 'battle_again', { p_round: 1 })).round, 1, 'посреди боя новую партию не начать');
  const first = (await R.get()).state.first; await R.win(0); let g = await R.call(1, 'battle_again', { p_round: 1 }); assert.equal(g.round, 1); assert.deepEqual(g.state.again, [false, true]); assert.equal((await R.call(1, 'battle_again', { p_round: 1 })).round, 1, 'сам с собой не согласится');
  g = await R.call(0, 'battle_again', { p_round: 1 }); assert.equal(g.round, 2); assert.equal(g.status, 'playing'); assert.equal(g.state.ph, 'place'); assert.equal(g.fleet, null); assert.equal(g.state.first, 1 - first); assert.equal((await R.call(1, 'battle_again', { p_round: 1 })).round, 2);
  assert.equal((await R.place(0, FLEET, 1)).state.ready[0], false, 'расстановка прошлого раунда не принимается'); await R.place(0, FLEET, 2); await R.place(1, FLEET, 2); await R.win(1); assert.equal(games(), was + 2);
  await R.call(0, 'room_leave'); await assert.rejects(R.call(1, 'battle_again', { p_round: 2 }), /покинул/);
  for (let i = 0; i < 3; i++) await (await ready(p, q)).win(0); assert.equal((await xp(p))[1], 60, 'рейтинговый — не больше трёх побед в день над одним соперником');
});
t('сеть: уход из начатого боя — поражение, из расстановки — без итога; возвращение после обрыва; доступ', async () => {
  const [p, q] = [await player(), await player()], was = games(); let R = await room(p, q); await R.place(0); await R.call(1, 'room_leave'); assert.equal(games(), was); assert.equal((await R.get()).state.fleets, null);
  R = await ready(p, q); await assert.rejects(rpc(null, 'battle_state'), Error); const back = await rpc(q.t, 'battle_state'); assert.equal(back.id, R.id); assert.equal(back.seat, 1); assert.equal(back.token, R.key[1]); assert.deepEqual(back.fleet, FLEET);
  const l = await R.call(1, 'room_leave'); assert.equal(l.status, 'closed'); assert.equal(l.state.win, 0); assert.equal(l.state.why, 'leave'); assert.equal(games(), was + 1); await R.call(1, 'room_leave'); await R.call(0, 'room_leave'); assert.equal(games(), was + 1); assert.deepEqual(await xp(p), [25, 20]); assert.equal(await rpc(q.t, 'battle_state'), null);
  await assert.rejects(R.shoot(0, 0, 0), /не идёт/);
  // соперник без аккаунта: бой доигрывается, опыта нет
  R = await ready(p, q); S.sql(`update private.rooms set pids = pids[1:1] where id = '${R.id}'`); assert.equal((await R.win(0)).state.win, 0); assert.equal(games(), was + 1);
  S.sql("update private.access_rules set member = false where app_id = 'battleship'");
  try { for (const [fn, a] of [['battle_state', {}], ['battle_place', { p_round: 1, p_fleet: FLEET }], ['battle_shoot', { p_ver: 1, p_x: 1, p_y: 1 }], ['battle_claim', {}], ['battle_again', { p_round: 1 }]]) await assert.rejects(R.call(0, fn, a), { hint: 'NO_ACCESS' }, fn); }
  finally { S.sql("update private.access_rules set member = true where app_id = 'battleship'"); }
});
});
