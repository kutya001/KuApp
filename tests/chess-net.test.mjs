/* Шахматы по сети: правила базы сверяются с apps/chess/js/rules.js ход за ходом, партия идёт на настоящей временной базе, а модуль online.js — против неё же. */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { startStack, missing } from './supabase-stack.mjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), C = createRequire(import.meta.url)('../apps/chess/js/rules.js').makeChess();
const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const skip = missing() || false, NO = '00000000-0000-0000-0000-000000000000', wait = (ms) => new Promise((r) => setTimeout(r, ms)); let S, n = 0;

describe('шахматы по сети', { concurrency: 4 }, () => {
before(async () => {
  if (skip) return; S = await startStack();
  S.sql(`insert into private.access_rules values ('chess', false, true);
    create function public.t_speed(p_fen text) returns numeric language plpgsql security definer as $f$ declare a timestamptz := clock_timestamp(); begin for i in 1..20 loop perform private.chess_moves(private.chess_load(p_fen)); end loop; return extract(epoch from clock_timestamp() - a) * 50; end $f$;
    grant execute on function public.t_speed(text) to anon;
    create function public.t_line(p_moves text[], p_fen text) returns jsonb language plpgsql security definer as $f$
    declare s jsonb := jsonb_build_object('fen', coalesce(p_fen, private.chess_start()), 'moves', '[]'::jsonb, 'rep', '[]'::jsonb); o jsonb := '[]'; m text; p private.chess_pos;
    begin s := s || jsonb_build_object('rep', jsonb_build_array(private.chess_key(private.chess_load(s ->> 'fen'))));
      foreach m in array p_moves || '-'::text loop p := private.chess_load(s ->> 'fen');
        o := o || jsonb_build_object('fen', s -> 'fen', 'l', (select coalesce(jsonb_agg(x order by x collate "C"), '[]') from unnest(private.chess_moves(p)) x), 'chk', private.chess_check(p), 'end', private.chess_done(s));
        if m <> '-' then s := private.chess_step(s, m); end if; end loop; return o; end $f$; grant execute on function public.t_line(text[], text) to anon; notify pgrst, 'reload schema'`);
  for (let i = 0; ; i++) { try { await rpc(null, 't_line', { p_moves: [], p_fen: null }); break; } catch (e) { if (i > 100) throw e; await wait(100); } }      // PostgREST перечитывает список функций не сразу
});
after(async () => { await S?.stop(); });
const t = (name, fn) => test(name, { skip }, fn);
async function http(token, path, body) {
  const r = await fetch(S.url + path, { method: 'POST', body: JSON.stringify(body), headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json' } });
  const d = await r.json().catch(() => null); if (r.status >= 300) throw Object.assign(new Error(d?.message || d?.error || String(r.status)), { hint: d?.hint, code: d?.code || r.status }); return d;
}
const rpc = (token, fn, args = {}) => http(token, '/rest/v1/rpc/' + fn, args);
async function player(name = 'Игрок') {
  const login = 'chs' + ++n, password = 'надёжный-пароль-1'; assert.ok((await http(null, '/functions/v1/account', { action: 'register', login, password, name })).ok);
  const s = await http(null, '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password }); return { t: s.access_token, ...(await rpc(s.access_token, 'session_start')).data };
}
const two = () => Promise.all(['Азат', 'Бакыт'].map(player));
/** Комната на двоих; хозяин — место 0 и белые, если не сказано иначе. */
async function room(who, meta = {}) {
  const a = await rpc(who[0].t, 'room_create', { p_game: 'chess', p_state: { ph: 'over', win: 0 }, p_meta: { color: 'w', ...meta } }), b = await rpc(who[1].t, 'room_join', { p_id: a.id, p_player: '' }), key = [a.token, b.token];
  const R = { id: a.id, key, last: b, w: b.state.white, call: (i, fn, args = {}) => rpc(who[i].t, fn, { p_id: a.id, p_token: key[i], ...args }), get: (i = 0) => R.call(i, 'room_get'), leave: (i) => R.call(i, 'room_leave'),
    /** Сходить: место определяется по очереди. */
    go: async (m, o = {}) => { const g = R.last, ply = o.ply ?? g.state.moves.length, i = o.seat ?? g.turn; const r = await R.call(i, 'chess_move', { p_round: o.round ?? g.round, p_ply: ply, p_move: m }); R.last = r; return r; },
    all: async (line) => { for (const m of line.split(' ')) await R.go(m); return R.last; }, act: async (i, a, round) => { const r = await R.call(i, 'chess_act', { p_round: round ?? R.last.round, p_act: a }); R.last = r; return r; },
    set: (o, extra = '') => { S.sql(`begin; set local kuapp.chess = 'on'; update private.rooms set state = state || '${JSON.stringify(o)}'${extra} where id = '${a.id}'; commit`); return R.get().then((g) => (R.last = g)); } };
  return R;
}
const stat = (u) => S.sql(`select wins || '-' || losses || '-' || draws || ' ' || coalesce(elo::text, '') from public.game_stats where game = 'chess' and player_id = '${u.playerId}'`);
const FOOL = 'f2f3 e7e5 g2g4 d8h4';

for (const part of [0, 1, 2]) t(`правила базы совпадают с rules.js: случайные партии, часть ${part + 1}`, async () => {
  for (let k = part * 14; k < part * 14 + 14; k++) {
    const r = rng(k + 7), F = C.load(), keys = [C.key(F)], moves = [], want = []; let e = '';
    for (;;) { e = C.over(F, keys); const l = C.moves(F); want.push({ fen: C.save(F), l: l.map(C.uci).sort(), chk: C.check(F), end: e }); if (e || moves.length > 150) break;
      const hit = l.filter((m) => F.b[C.to(m)] || C.kind(m) === 1 || C.kind(m) === 2 || C.promo(m)), m = hit.length && r() < .35 ? hit[Math.floor(r() * hit.length)] : l[Math.floor(r() * l.length)]; moves.push(C.uci(m)); C.make(F, m); keys.push(C.key(F)); }
    assert.deepEqual(await rpc(null, 't_line', { p_moves: moves, p_fen: null }), want, 'партия ' + k);
  }
});
t('скорость: все ходы сложной позиции база находит за доли секунды', async () => { const ms = await rpc(null, 't_speed', { p_fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1' }); console.log('мс на позицию: ' + ms); assert.ok(ms < 150, 'мс: ' + ms); });
t('правила: рокировка, превращение, взятие на проходе со связкой, мат, пат, ничьи', async () => {
  for (const [fen, line] of [['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 'e1c1 e8g8'], ['r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'a8a1'], ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 'e2e4'], ['8/8/8/8/k2Pp2Q/8/8/3K4 b - d3 0 1', ''], ['n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1', 'g2h1n'],
    ['7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', ''], ['6k1/5ppp/8/8/8/8/8/R6K w - - 0 1', 'a1a8'], ['8/8/4k3/8/8/2B5/8/4K2b w - - 0 1', ''], ['8/8/4k3/8/8/2B5/8/4K1b1 w - - 0 1', ''], ['8/8/4k3/8/8/2N5/8/4K1n1 w - - 0 1', ''], ['8/8/4k3/8/8/2R5/8/4K3 w - - 99 90', 'c3c4'], ['4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'h1g1 e8e7 g1h1 e7e8 h1g1 e8e7 g1h1 e7e8 h1g1']]) {
    const moves = line ? line.split(' ') : [], F = C.load(fen), keys = [C.key(F)], want = []; for (const m of [...moves, '-']) { want.push({ fen: C.save(F), l: C.moves(F).map(C.uci).sort(), chk: C.check(F), end: C.over(F, keys) }); if (m !== '-') { C.make(F, C.byUci(F, m)); keys.push(C.key(F)); } }
    assert.deepEqual(await rpc(null, 't_line', { p_moves: moves, p_fen: fen }), want, fen);
  }
});

t('комната: настройки чистит сервер, начало, цвет, подпись, чужие варианты игры', async () => {
  const p = await two(), mk = (p_meta) => rpc(p[0].t, 'room_create', { p_game: 'chess', p_state: { win: 0 }, p_meta });
  let g = await mk({ color: 'b', base: 300, inc: 3, label: '<b>', лишнее: 1 }); assert.deepEqual(g.state, { ph: 'wait', color: 'b', base: 300, inc: 3 }); assert.deepEqual(g.meta, { color: 'b', base: 300, inc: 3, label: '5 мин + 3 с, вам белые' });
  for (const m of [null, [], 'x', { base: 77, inc: 3 }, { base: '1;drop' }]) { g = await mk(m); assert.deepEqual(g.meta, { color: 'r', base: 0, inc: 0, label: 'без часов' }); }
  for (const p_game of ['chess2', 'chess_x']) await assert.rejects(rpc(p[0].t, 'room_create', { p_game, p_state: {} }), /Нет такой игры/);
  const R = await room(p, { color: 'b', base: 600, inc: 5 }); g = R.last; assert.equal(g.status, 'playing'); assert.equal(g.seat, 1); assert.equal(g.turn, 1); assert.equal(g.state.white, 1); assert.deepEqual(g.state.clk, [600000, 600000]); assert.deepEqual(g.state.elo, [1200, 1200]); assert.deepEqual(g.state.moves, []);
  const seen = new Set(); for (let i = 0; i < 16; i++) seen.add((await room(p, { color: 'r' })).w); assert.equal(seen.size, 2, 'случайный цвет бывает разным');
});
t('ходы: по очереди, только участник, только по правилам, двойная отправка', async () => {
  const p = await two(), x = await player('Чужой'), R = await room(p), mv = (tok, key, a = {}) => rpc(tok, 'chess_move', { p_id: R.id, p_token: key, p_round: 1, p_ply: 0, p_move: 'e2e4', ...a });
  await assert.rejects(R.go('e7e5', { seat: 1 }), /не ваш ход/); for (const m of ['e2e5', 'e7e5', 'e1g1', 'a1a3', 'e2e4q']) await assert.rejects(R.go(m), /Так пойти нельзя/); for (const m of ['', 'e2', 'e2e9', 'E2E4', "e2e4'", null]) await assert.rejects(mv(p[0].t, R.key[0], { p_move: m }), /Непонятный ход/);
  await assert.rejects(mv(x.t, NO), /не участник/); await assert.rejects(mv(x.t, R.key[0]), /не участник/); await assert.rejects(mv(p[1].t, R.key[0]), /не участник/); await assert.rejects(mv(null, R.key[0]));
  const both = await Promise.all([mv(p[0].t, R.key[0]), mv(p[0].t, R.key[0])]); assert.deepEqual(both.map((g) => [g.state.moves, !!g.stale]), [[['e2e4'], false], [['e2e4'], false]]); assert.equal(both[0].ver, both[1].ver, 'второй раз ход не сделан');
  let g = await mv(p[0].t, R.key[0], { p_move: 'd2d4' }); assert.equal(g.stale, true); g = await mv(p[1].t, R.key[1]); assert.equal(g.stale, true, 'чужой ход своим не считается'); g = await mv(p[1].t, R.key[1], { p_round: 5, p_ply: 1, p_move: 'e7e5' }); assert.equal(g.stale, true); assert.equal(g.state.moves.length, 1);
  R.last = await R.get(1); g = await R.go('e7e5'); assert.equal(g.lastMove.move, 'e7e5'); assert.equal(g.lastMove.by, 1); assert.equal(g.state.fen, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
  for (const [fn, a] of [['room_move', { p_ver: g.ver, p_state: { win: 0 }, p_turn: 0, p_finished: true }], ['room_reset', { p_state: {}, p_round: 1 }]]) await assert.rejects(R.call(0, fn, a), /ведёт сервер/); await assert.rejects(R.call(0, 'room_race', { p_round: 1 }), /не гонка/);
  assert.equal(await R.call(0, 'room_result', { p_round: 1, p_winner: 0 }), false); assert.equal(stat(p[0]), '');
});
t('мат: итог, опыт и рейтинг один раз; после конца ходить нельзя', async () => {
  const p = await two(), R = await room(p), g = await R.all(FOOL); assert.equal(g.status, 'finished'); assert.deepEqual([g.state.ph, g.state.win, g.state.why, g.state.elo, g.state.gain, g.state.dl], ['over', 1, 'mate', [1200, 1200], [-20, 20], null]);
  assert.equal(stat(p[0]), '0-1-0 1180'); assert.equal(stat(p[1]), '1-0-0 1220'); assert.equal((await rpc(p[1].t, 'current_profile')).rated_xp, 20);
  assert.equal(await R.call(0, 'room_result', { p_round: 1, p_winner: 0 }), true); await R.act(0, 'resign'); await R.act(1, 'claim'); assert.equal((await R.go('a2a3', { seat: 0 })).stale, true); await R.leave(1); await R.leave(0); assert.equal(stat(p[0]), '0-1-0 1180'); assert.equal(stat(p[1]), '1-0-0 1220');
  const top = await rpc(p[1].t, 'chess_rating'); assert.deepEqual([top.me.elo, top.me.wins, top.me.losses, top.me.draws], [1220, 1, 0, 0]); assert.ok(top.top.find((x) => x.is_me && x.elo === 1220 && x.games === 1)); const x = await player('Новый'); assert.deepEqual((await rpc(x.t, 'chess_rating')).me, { elo: 1200, wins: 0, losses: 0, draws: 0, place: null });
  await assert.rejects(rpc(p[0].t, 'chess_elo', { p_player: p[1].playerId })); assert.equal((await fetch(`${S.url}/rest/v1/game_stats?player_id=eq.${p[0].playerId}`, { method: 'PATCH', body: '{"elo":3000}', headers: { apikey: S.key, authorization: 'Bearer ' + p[0].t, 'content-type': 'application/json' } })).status, 403);
});
t('часы: первые ходы без часов, время базы, прибавка, опоздавший ход, просрочка по заявке', async () => {
  const p = await two(), R = await room(p, { base: 180, inc: 2 }); let g = R.last; assert.ok(g.state.dl - g.state.at === 60000); await R.set({ at: g.state.at - 30000 }); g = await R.go('e2e4'); assert.deepEqual(g.state.clk, [180000, 180000]); assert.ok(Math.abs(g.state.dl - g.now - 60000) < 1500);
  g = await R.go('e7e5'); assert.equal(g.state.dl - g.state.at, 180000); await R.set({ at: g.state.at - 10000, dl: g.state.dl - 10000 }); g = await R.go('g1f3'); assert.ok(Math.abs(g.state.clk[0] - 172000) < 1500, 'минус 10 с, плюс 2 с: ' + g.state.clk[0]); assert.equal(g.state.clk[1], 180000); assert.equal(g.state.dl - g.state.at, 180000);
  const same = await R.act(0, 'claim'); assert.equal(same.ver, g.ver, 'раньше срока заявка ничего не меняет'); await R.set({ dl: g.now - 5 }); g = await R.go('b8c6'); assert.equal(g.late, true); assert.deepEqual([g.status, g.state.why, g.state.win, g.state.moves.length, g.state.clk[1]], ['finished', 'time', 0, 3, 0]); assert.equal(stat(p[0]), '1-0-0 1220');
  const Q = await room(p, { base: 180 }); await Q.all('e2e4 e7e5'); await Q.set({ dl: 1 }); const [a, b] = await Promise.all([Q.act(0, 'claim'), Q.act(1, 'claim')]); assert.equal(a.ver, b.ver); assert.deepEqual([a.state.win, a.state.why], [1, 'time']); assert.equal(stat(p[1]).split(' ')[0], '1-1-0', 'две заявки разом считаются один раз');
});
t('просрочка: у соперника один король — ничья; первый ход не сделан — партия отменена; без часов ждёт сутки', async () => {
  const p = await two(), R = await room(p, { base: 300 }); await R.all('e2e4 e7e5'); await R.set({ fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 40', dl: 1 }); let g = await R.act(0, 'claim'); assert.deepEqual([g.state.win, g.state.why], [-1, 'bare']); assert.equal(stat(p[0]), '0-0-1 1200');
  const Q = await room(p, { base: 300 }); await Q.go('e2e4'); await Q.set({ dl: 1 }); g = await Q.act(0, 'claim'); assert.deepEqual([g.status, g.state.win, g.state.why], ['finished', null, 'abort']); assert.equal(stat(p[0]), '0-0-1 1200');
  const L = await room(p); await L.all('e2e4 e7e5'); g = L.last; assert.equal(g.state.dl - g.state.at, 86400000); S.sql(`update private.rooms set updated_at = updated_at - interval '30 hours' where id = '${L.id}'`); assert.equal((await rpc(p[1].t, 'room_back', { p_id: L.id })).token, L.key[1], 'через 30 часов комната жива');
  assert.ok((await rpc(p[0].t, 'chess_mine')).some((x) => x.id === L.id && x.mine && x.white && x.name === 'Бакыт' && x.ply === 2)); await L.set({ dl: 1 }); g = await L.act(1, 'claim'); assert.deepEqual([g.state.win, g.state.why], [1, 'gone']); assert.deepEqual((await rpc(p[0].t, 'chess_mine')).filter((x) => x.id === L.id), []);
});
t('ничья: предложение, отказ, отказ ходом, частые предложения, согласие; троекратное повторение', async () => {
  const p = await two(), R = await room(p); await assert.rejects(R.act(0, 'draw'), /после первых/); await R.all('e2e4 e7e5'); let g = await R.act(0, 'draw'); assert.equal(g.state.draw, 0); assert.equal((await R.act(0, 'draw')).status, 'playing', 'сам с собой не согласится'); g = await R.act(1, 'nodraw'); assert.equal(g.state.draw, null); await assert.rejects(R.act(0, 'draw'), /недавно/);
  await R.act(1, 'draw'); g = await R.go('g1f3'); assert.equal(g.state.draw, null, 'ответный ход — отказ'); await R.all('g8f6 f3g1 f6g8 b1c3'); g = await R.act(0, 'draw'); await R.go('b8c6'); await assert.rejects(R.act(0, 'draw'), /недавно/); await R.all('a2a3 a7a6'); await R.set({ draw: 0 }); await R.go('g1f3'); assert.equal(R.last.state.draw, 0, 'свой ход предложение не снимает'); g = await R.act(1, 'draw'); assert.deepEqual([g.state.win, g.state.why, g.state.gain], [-1, 'agree', [0, 0]]);
  const Q = await room(p); g = await Q.all('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'); assert.deepEqual([g.state.win, g.state.why], [-1, 'triple']); assert.equal(stat(p[0]), '0-0-2 1200');
});
t('сдача, отмена до второго хода, выход посреди партии, закрытие', async () => {
  const p = await two(), R = await room(p); let g = await R.act(1, 'resign'); assert.deepEqual([g.state.win, g.state.why], [null, 'abort']); assert.equal(stat(p[0]), '');
  const Q = await room(p); await Q.all('e2e4 e7e5'); g = await Q.act(0, 'resign'); assert.deepEqual([g.state.win, g.state.why], [1, 'resign']);
  const L = await room(p); await L.all('e2e4 e7e5'); g = await L.leave(1); assert.deepEqual([g.status, g.state.win, g.state.why, g.state.left], ['finished', 0, 'leave', [false, true]]); await assert.rejects(L.act(0, 'again'), /вышел/); assert.equal((await L.leave(0)).status, 'closed'); assert.equal(stat(p[0]).split(' ')[0], '1-1-0'); assert.equal(stat(p[1]).split(' ')[0], '1-1-0');
  assert.equal(S.sql(`select count(*) from public.matches where game = 'chess' and '${p[0].playerId}' in (p1, p2)`), '2');
});
t('взять ход назад: просьба, отказ, согласие в свой и чужой ход, с часами нельзя', async () => {
  const p = await two(), R = await room(p); await assert.rejects(R.act(0, 'back'), /ещё не ходили/); await R.go('e2e4'); let g = await R.act(0, 'back'); assert.equal(g.state.back, 0); g = await R.act(1, 'noback'); assert.equal(g.state.back, null); await R.act(0, 'back'); g = await R.act(1, 'back'); assert.deepEqual([g.state.moves, g.turn, g.state.back], [[], 0, null]);
  await R.all('e2e4 d7d5 e4d5 d8d5'); await R.act(0, 'back'); g = await R.act(1, 'back'); assert.deepEqual([g.state.moves, g.turn], [['e2e4', 'd7d5'], 0]); assert.equal(g.state.fen, 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'); assert.equal((await R.go('b1c3', { ply: 4 })).stale, true); R.last = await R.get();
  await R.act(1, 'back'); g = await R.go('e4e5'); assert.equal(g.state.back, null, 'ход снимает просьбу'); assert.ok(!('was' in g.state)); const Q = await room(p, { base: 300 }); await Q.all('e2e4 e7e5'); await assert.rejects(Q.act(0, 'back'), /с часами/);
});
t('реванш: цвета меняются, оба сразу, прошлый раунд не портит новый', async () => {
  const p = await two(), R = await room(p, { base: 300 }); await R.all(FOOL); let g = await R.act(0, 'again'); assert.deepEqual([g.status, g.state.again], ['finished', [true, false]]); g = await R.act(1, 'again'); assert.deepEqual([g.status, g.round, g.state.white, g.turn, g.state.moves, g.state.elo, g.lastMove], ['playing', 2, 1, 1, [], [1180, 1220], null]);
  assert.equal((await R.act(0, 'resign', 1)).status, 'playing', 'сдача прошлой партии'); g = await R.all('e2e4 e7e5'); g = await R.act(1, 'resign'); assert.equal(g.state.win, 0); assert.equal(stat(p[0]).split(' ')[0], '1-1-0'); const b = await Promise.all([R.act(0, 'again'), R.act(1, 'again')]); assert.equal(Math.max(...b.map((x) => x.round)), 3); g = await R.get(); assert.deepEqual([g.round, g.state.white, g.status], [3, 0, 'playing']);
});
t('посторонний ничего не видит, закрытое приложение не пускает, быстрая игра', async () => {
  const p = await two(), x = await player('Чужой'), R = await room(p); for (const [tok, key] of [[x.t, NO], [null, NO], [x.t, null], [null, null]]) await assert.rejects(rpc(tok, 'room_get', { p_id: R.id, p_token: key }), /не участник/); assert.equal(await rpc(x.t, 'room_back', { p_id: R.id }), null); assert.deepEqual(await rpc(x.t, 'chess_mine'), []); await assert.rejects(rpc(x.t, 'chess_act', { p_id: R.id, p_token: NO, p_round: 1, p_act: 'resign' }), /не участник/); await assert.rejects(R.act(0, 'x'), /Неизвестное/);
  for (const f of ['chess_mine', 'chess_rating']) await assert.rejects(rpc(null, f)); for (const f of ['chess_put', 'chess_over', 'chess_late']) await assert.rejects(rpc(p[0].t, f));
  S.sql(`insert into private.access_own (player_id, app_id, open) values ('${x.playerId}', 'chess', false)`); const deny = (q) => assert.rejects(q, (e) => e.hint === 'NO_ACCESS'); await deny(rpc(x.t, 'room_create', { p_game: 'chess', p_state: {} })); await deny(rpc(x.t, 'chess_mine')); await deny(rpc(x.t, 'chess_rating')); const w = await rpc(p[0].t, 'room_create', { p_game: 'chess', p_state: {}, p_open: false }); await deny(rpc(x.t, 'room_join', { p_id: w.id, p_player: '' }));
  await rpc(p[0].t, 'online_ping'); const o1 = await rpc(p[0].t, 'room_create', { p_game: 'chess', p_state: {}, p_meta: { color: 'b', base: 180 } }), q = await rpc(p[1].t, 'room_quick', { p_game: 'chess' }); assert.deepEqual([q.id, q.status, q.seat, q.state.white, q.state.base], [o1.id, 'playing', 1, 1, 180]);
  const tg = S.sql(`select private.tg_title('chess') || private.tg_title('company') || private.tg_title('durak')`); assert.equal(tg, 'ШахматыУчёт компанийДурак');
  const o = await rpc(p[0].t, 'room_create', { p_game: 'tictac', p_state: { a: 1 } }); assert.deepEqual((await rpc(null, 'room_get', { p_id: o.id })).state, { a: 1 }, 'остальные игры видны как раньше');
});

/** Страница игрока без экрана: kunet.js и online.js против той же базы. */
function page(u) {
  const box = { console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Date, document: { hidden: false }, sessionStorage: {}, addEventListener() {}, KuCloud: { user: { name: u.name }, down: 0, lose: 0, rpc: async (fn, a) => { if (box.KuCloud.down > 0) { box.KuCloud.down--; throw new TypeError('Failed to fetch'); } const r = await rpc(u.t, fn, a); if (box.KuCloud.lose > 0 && fn === 'chess_move') { box.KuCloud.lose--; throw new TypeError('Failed to fetch'); } return r; } } };
  box.window = box; box.parent = box; vm.createContext(box); vm.runInContext(['shared/js/kunet.js', 'apps/chess/js/rules.js', 'apps/chess/js/online.js'].map(read).join('\n;\n') + '\n;this.Net = ChessNet', box); const N = box.Net, log = []; for (const e of ['peer', 'end', 'error']) N.on(e, (x) => log.push([e, JSON.parse(JSON.stringify(x))])); return { N, log, cloud: box.KuCloud };
}
const until = async (f, what) => { for (let i = 0; i < 150; i++) { if (f()) return; await wait(100); } assert.fail('не дождались: ' + what); };
t('online.js: партия двух страниц — вход, ходы, потеря связи, ничья, назад, мат, реванш, возвращение', async () => {
  const p = await two(), a = page(p[0]), b = page(p[1]), v = await a.N.create({ color: 'w' }); assert.equal(v.phase, 'wait'); assert.equal(v.label, 'без часов, вам чёрные'); let q = await b.N.join(v.id); assert.deepEqual([q.phase, q.me, q.mine, q.foe], ['play', -1, false, 'Азат']); await until(() => a.N.state.phase === 'play', 'соперник вошёл'); assert.deepEqual(a.log, [['peer', { type: 'join' }]]); assert.equal(a.N.state.me, 1);
  const go = async (x, y, m) => { const k = x.N.state.moves.length; assert.ok(await x.N.move(m), m); await until(() => y.N.state.moves.length === k + 1, m); }; assert.equal(await a.N.move('e2e5'), false); assert.equal(await b.N.move('e7e5'), false); const one = a.N.move('e2e4'); assert.equal(a.N.state.pending, true); assert.equal(a.N.state.mine, false); assert.ok(await one); assert.equal(a.N.state.pending, false); await until(() => b.N.state.mine, 'ход пришёл');
  b.cloud.down = 1; await go(b, a, 'e7e5'); a.cloud.lose = 1; await go(a, b, 'g1f3'); assert.equal(a.N.state.moves.length, 3, 'ответ потерялся — ход один'); await a.N.draw(); await until(() => b.N.state.draw === 'foe', 'ничья предложена'); await b.N.draw(false); await until(() => a.log.some(([, x]) => x.type === 'nodraw'), 'отказ'); await a.N.takeback(); await until(() => b.N.state.back === 'foe', 'просьба'); await b.N.takeback(); await until(() => a.N.state.moves.length === 2, 'ход снят'); assert.ok(a.log.some(([, x]) => x.type === 'backed')); assert.equal(a.N.state.fen.split(' ')[0], 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
  await a.N.leave(); assert.equal(a.N.state, null); const m = await a.N.mine(); assert.equal(m[0].id, v.id); q = await a.N.resume(v.id); assert.deepEqual([q.mine, q.moves.length], [true, 2]); await go(a, b, 'f2f3'); await go(b, a, 'd8h4'); assert.equal(a.N.state.S.s, 1); await go(a, b, 'g2g3'); await go(b, a, 'h4g3'); await go(a, b, 'h2g3'); await b.N.resign(); await until(() => a.N.state.end, 'конец'); const e = a.log.filter(([k]) => k === 'end'); assert.deepEqual(e, [['end', { win: 'win', why: 'resign', res: '1-0', elo: 1220, gain: 20, foeElo: 1180 }]]); assert.equal(b.N.state.end.win, 'loss');
  await b.N.rematch(); await until(() => a.N.state.again.foe, 'реванш'); await a.N.rematch(); await until(() => b.N.state.phase === 'play', 'новая партия'); assert.deepEqual([a.N.state.me, b.N.state.me, b.N.state.mine, b.N.state.elo.foe, b.N.state.moves.length], [-1, 1, true, 1220, 0]); await b.N.resign(); await until(() => a.N.state.end, 'отмена'); assert.equal(a.N.state.end.win, 'abort'); await b.N.leave(); await until(() => a.N.state.left, 'ушёл'); assert.ok(a.log.some(([, x]) => x.type === 'leave')); await a.N.leave(); assert.deepEqual([...a.log, ...b.log].filter(([k]) => k === 'error').map(([, x]) => x.type).filter((k) => k !== 'net'), []);
});
t('online.js: часы — отсчёт по серверу, просрочку заявляет страница сама', async () => {
  const p = await two(), a = page(p[0]), b = page(p[1]), v = await a.N.create({ color: 'w', base: 180, inc: 2 }); await b.N.join(v.id); await until(() => a.N.state.phase === 'play', 'вход'); let c = a.N.clock(); assert.deepEqual([c.w, c.b, c.run], [180000, 180000, 1]); assert.ok(c.first > 50000 && c.first <= 60000);
  await a.N.move('e2e4'); await until(() => b.N.state.mine, 'ход'); await b.N.move('e7e5'); await until(() => a.N.state.mine, 'ответ'); c = a.N.clock(); assert.equal(c.first, null); await wait(700); const d = a.N.clock(); assert.ok(c.w - d.w > 500 && d.b === 180000);
  S.sql(`begin; set local kuapp.chess = 'on'; update private.rooms set state = state || jsonb_build_object('dl', private.ms(now()) + 1500), ver = ver + 1 where id = '${v.id}'; commit`); await until(() => a.N.state.end && b.N.state.end, 'просрочка'); assert.deepEqual([a.N.state.end.win, a.N.state.end.why, b.N.state.end.win], ['loss', 'time', 'win']); await a.N.leave(); await b.N.leave();
});
});
