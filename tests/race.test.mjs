/* Гонка по сети (room_race): счёт и время ведёт сервер, победитель один у обоих. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, missing } from './supabase-stack.mjs';

const skip = missing() || false; let S, n = 0;
before(async () => { if (!skip) { S = await startStack(); S.sql("insert into private.access_rules values ('tower', true, true)"); } });
after(async () => { await S?.stop(); });
const t = (name, fn) => test(name, { skip }, fn);
const post = async (token, path, body) => { const r = await fetch(S.url + path, { method: 'POST', body: JSON.stringify(body), headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json' } }), d = await r.json().catch(() => null); if (r.status >= 300) throw new Error(d?.message || r.status); return d; };
const rpc = (token, fn, a = {}) => post(token, '/rest/v1/rpc/' + fn, a);
async function login(name) { const id = 'racer' + ++n, password = 'надёжный-пароль-1'; assert.equal((await post(null, '/functions/v1/account', { action: 'register', login: id, password, name })).ok, true); const s = await post(null, '/auth/v1/token?grant_type=password', { email: id + '@players.kuapp.invalid', password }); return { token: s.access_token, ...await rpc(s.access_token, 'session_start') }; }
async function pair(state = {}) {
  const [p, q] = [await login('Первый'), await login('Второй')], c = await rpc(p.token, 'room_create', { p_game: 'tower', p_state: { kind: 'race', seed: 5, secs: 60, goal: 0, r: [{ s: 0 }, { s: 0 }], ...state } }), j = await rpc(q.token, 'room_join', { p_id: c.id, p_player: '' });
  const go = (w, score, done = false, round = 1) => rpc((w ? q : p).token, 'room_race', { p_id: c.id, p_token: (w ? j : c).token, p_round: round, p_score: score, p_done: done }), res = (w, winner, round = 1) => rpc((w ? q : p).token, 'room_result', { p_id: c.id, p_token: (w ? j : c).token, p_round: round, p_winner: winner });
  return { p, q, c, j, go, res };
}
t('отсчёт начинается, когда оба на месте; счёт не убывает; побеждает больший', async () => {
  const g = await pair(); let r = await g.go(0, 0); assert.equal(r.state.dl, undefined); r = await g.go(1, 0); assert.ok(r.state.dl - r.now > 62000 && r.state.dl - r.now < 64000);
  await g.go(0, 7); r = await g.go(0, 3); assert.equal(r.state.r[0].s, 7, 'меньший счёт не записывается'); assert.equal(r.state.win, undefined);
  r = await g.go(0, 7, true); assert.equal(r.state.win, undefined, 'второй ещё играет'); r = await g.go(0, 900); assert.equal(r.state.r[0].s, 7, 'после «закончил» счёт не растёт');
  r = await g.go(1, 8); assert.deepEqual([r.state.win, r.status], [1, 'finished'], 'обогнал закончившего — победа сразу'); assert.equal((await g.go(0, 99)).state.r[0].s, 7);
  assert.equal(await g.res(1, 1), false); assert.equal(await g.res(0, 1), true); assert.equal((await rpc(g.q.token, 'current_profile')).rated_xp, 20);
});
t('до цели — сразу; ничья; время вышло; реванш', async () => {
  let g = await pair({ goal: 3 }); await g.go(0, 0); await g.go(1, 0); await g.go(1, 2); let r = await g.go(0, 3); assert.equal(r.state.win, 0);
  g = await pair(); await g.go(0, 0); await g.go(1, 0); await g.go(0, 4, true); r = await g.go(1, 4, true); assert.equal(r.state.win, -1);
  const back = await rpc(g.p.token, 'room_reset', { p_id: g.c.id, p_token: g.c.token, p_state: { kind: 'race', seed: 6, secs: 60, goal: 0, r: [{ s: 0 }, { s: 0 }] }, p_round: 1, p_turn: 0 }); assert.equal(back.round, 2); assert.equal((await g.go(0, 50, true, 1)).state.r[0].s, 0, 'запоздалый счёт прошлой партии не попадает в новую');
  await g.go(0, 5, false, 2); await g.go(1, 6, false, 2); S.sql(`update private.rooms set state = jsonb_set(state, '{dl}', '1') where id = '${g.c.id}'`); r = await g.go(0, 500, false, 2); assert.deepEqual([r.state.win, r.state.r[0].s], [1, 5], 'после конца времени счёт не принимается, итог сводит любой из двоих');
});
t('чужой, гость и не та комната — отказ', async () => {
  const g = await pair(), x = await login('Чужой'); await assert.rejects(rpc(x.token, 'room_race', { p_id: g.c.id, p_token: '00000000-0000-0000-0000-000000000000', p_round: 1, p_score: 9 }), /не участник/); await assert.rejects(rpc(null, 'room_race', { p_id: g.c.id, p_token: g.c.token, p_round: 1, p_score: 9 }));
  const h = await pair({ kind: 'другое' }); await assert.rejects(h.go(0, 1), /не гонка/); const r = await g.go(0, -50); assert.equal(r.state.r[0].s, 0); assert.equal((await g.go(0, 2147483647)).state.r[0].s, 100000000);
});
