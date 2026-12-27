/* «Дурак» по сети: правила базы сверяются с apps/durak/js/rules.js ход за ходом, партия идёт на настоящей временной базе. */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';

const D = createRequire(import.meta.url)('../apps/durak/js/rules.js');
const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const skip = missing() || false; let S, n = 0;
const NO = '00000000-0000-0000-0000-000000000000';

describe('дурак по сети', { concurrency: 4 }, () => {
before(async () => {
  if (skip) return; S = await startStack();
  S.sql(`insert into private.access_rules values ('durak', true, true);
    create function public.t_replay(p_deal jsonb, p_moves jsonb) returns jsonb language plpgsql security definer as $f$
    declare f jsonb := private.durak_deal((p_deal ->> 0)::integer, (p_deal ->> 1)::boolean, array(select x::integer from jsonb_array_elements_text(p_deal -> 2) with ordinality e (x, i) order by i)); v_out jsonb := jsonb_build_array(f); m jsonb; g jsonb; b jsonb;
    begin
      for m in select e from jsonb_array_elements(p_moves) with ordinality q (e, i) order by i loop
        b := null;      -- запрещённый ход база тоже должна отклонить
        if m ? 'bad' then b := private.durak_apply(f, (m -> 'bad' ->> 's')::integer, m -> 'bad' ->> 'a', (m -> 'bad' ->> 'c')::integer, (m -> 'bad' ->> 'i')::integer); end if;
        g := private.durak_auto(f, (f ->> 'turn')::integer); f := private.durak_apply(f, (f ->> 'turn')::integer, m ->> 'a', (m ->> 'c')::integer, (m ->> 'i')::integer);
        v_out := v_out || jsonb_build_object('auto', g, 'bad', b) || f; if f is null then exit; end if;
      end loop; return v_out; end $f$; grant execute on function public.t_replay(jsonb, jsonb) to anon; notify pgrst, 'reload schema'`);
});
after(async () => { await S?.stop(); });
const t = (name, fn) => test(name, { skip }, fn);
async function http(token, path, body) {
  const r = await fetch(S.url + path, { method: 'POST', body: JSON.stringify(body), headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json' } });
  const d = await r.json().catch(() => null); if (r.status >= 300) throw Object.assign(new Error(d?.message || d?.error || String(r.status)), { hint: d?.hint }); return d;
}
const rpc = (token, fn, args = {}) => http(token, '/rest/v1/rpc/' + fn, args);
async function player(name = 'Игрок') {
  const login = 'dur' + ++n, password = 'надёжный-пароль-1'; assert.ok((await http(null, '/functions/v1/account', { action: 'register', login, password, name })).ok);
  const s = await http(null, '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password }); return { t: s.access_token, ...(await rpc(s.access_token, 'session_start')).data };
}
const players = (k) => Promise.all(Array.from({ length: k }, (_, i) => player('Игрок ' + 'АБВГДЕ'[i])));
/** Стол: первый — хозяин, остальные вошли. */
async function table(who, meta = {}) {
  const a = await rpc(who[0].t, 'room_create', { p_game: 'durak', p_state: { ph: 'over' }, p_meta: { size: 4, ...meta } }), key = [a.token]; let last = a;
  for (const p of who.slice(1)) { last = await rpc(p.t, 'durak_join', { p_id: a.id }); key.push(last.token); }
  const R = { id: a.id, who, key, last, call: (i, fn, args = {}) => rpc(who[i].t, fn, { p_id: a.id, p_token: key[i], ...args }), start: (bots = false) => R.call(0, 'durak_start', { p_bots: bots }),
    get: () => rpc(null, 'room_get', { p_id: a.id }), leave: (i) => R.call(i, 'room_leave'), state: (i) => R.call(i, 'durak_state'),
    late: () => S.sql(`begin; set local kuapp.durak = 'on'; update private.rooms set state = state || '{"dl":1}' where id = '${a.id}'; commit`),
    full: () => JSON.parse(S.sql(`select private.durak_full(r) from private.rooms r where id = '${a.id}'`)),
    /** Подменить карты: дальше партия предсказуема. */
    rig: (o) => { const f = { ...R.full(), ...o }; S.sql(`begin; set local kuapp.durak = 'on'; update private.durak_hands set deck = '${JSON.stringify(f.stock)}', hands = '${JSON.stringify(f.hands)}' where room_id = '${a.id}';
      update private.rooms set turn = ${f.turn}, state = state || '${JSON.stringify({ ...Object.fromEntries(Object.entries(o).filter(([k]) => !['stock', 'hands', 'turn'].includes(k))), cnt: f.hands.map((h) => h.length), deck: f.stock.length })}' where id = '${a.id}'; commit`); },
    /** Ходит тот, чья очередь, простым ходом. */
    step: async (g) => { g = g || await R.get(); const m = D.auto(R.full(), g.turn); return R.call(g.turn, 'durak_move', { p_ver: g.ver, p_a: m.a, p_c: m.c ?? null, p_i: m.i ?? null }); } };
  return R;
}
/** Конец в два хода: место 0 кладёт семёрку пик, место 1 бьёт восьмёркой и остаётся с тузом; остальные уже вышли. Козырь — черви. */
const finale = (k, fool = 1) => { const w = fool ? 0 : 1; return { hands: Array.from({ length: k }, (_, i) => (i === w ? [1] : i === fool ? [2, 17] : [])), stock: [], trump: 27, tbl: [], att: w, def: fool, turn: w, max: 6, lim: 2, take: false, pass: Array(k).fill(false), out: Array.from({ length: k }, (_, i) => i).filter((i) => i > 1) }; };
async function end(R, k, fool = 1) { R.rig(finale(k, fool)); let g = await R.get(); const w = 1 - fool; g = await R.call(w, 'durak_move', { p_ver: g.ver, p_a: 'put', p_c: 1 }); return R.call(fool, 'durak_move', { p_ver: g.ver, p_a: 'beat', p_c: 2, p_i: 0 }); }
const xp = async (u) => { const v = await rpc(u.t, 'current_profile'); return [v.total_xp, v.rated_xp]; };
const stat = (u) => S.sql(`select wins || '-' || losses || '-' || draws from public.game_stats where game = 'durak' and player_id = '${u.playerId}'`);

for (const part of [0, 1, 2]) t(`правила базы совпадают с rules.js: 80 партий, часть ${part + 1}`, async () => {
  const jobs = [];
  for (let k = part * 80; k < part * 80 + 80; k++) {
    const r = rng(k + 1), N = 2 + k % 3, tr = k % 4 > 1, deck = D.shuffle(r), F = D.deal(N, tr, deck), moves = [], want = [strip(F)];
    while (F.ph === 'play') {
      const L = D.legal(F, F.turn), auto = D.auto(F, F.turn), m = r() < .6 ? auto : L[Math.floor(r() * L.length)], q = { a: m.a, c: m.c, i: m.i };
      if (r() < .3) { const b = { s: Math.floor(r() * N), a: ['put', 'beat', 'move', 'take', 'pass', 'x'][Math.floor(r() * 6)], c: Math.floor(r() * 36), i: Math.floor(r() * 7) }; if (!D.apply(D.copy(F), b.s, b)) q.bad = b; }
      moves.push(q); want.push({ auto: JSON.parse(JSON.stringify(auto)), bad: null }); assert.ok(D.apply(F, F.turn, m)); want.push(strip(F));
    }
    jobs.push([k, want, [N, tr, deck], moves]);
  }
  const got = []; for (const [, , p_deal, p_moves] of jobs) got.push(await rpc(null, 't_replay', { p_deal, p_moves }));      // не через psql: он держит весь процесс, и соседние проверки теряют связь
  assert.equal(got.length, 80); jobs.forEach(([k, want], i) => assert.deepEqual(got[i], want, 'партия ' + k));
});
function strip(F) { const { bin, kn, ...o } = JSON.parse(JSON.stringify(F)); return o; }

t('стол: состояние ставит сервер, вход до полного стола, имена, повторный вход, начало', async () => {
  const p = await Promise.all(['Азат', 'Азат', 'Азат', 'Бакыт', 'Лишний'].map(player)), R = await table(p.slice(0, 1), { size: 4, tr: true, bots: 'да', label: 'переводной', чужое: 1 }); let g = R.last;
  assert.deepEqual(g.state, { ph: 'wait', size: 4, tr: true, bots: false, names: ['Азат'], host: 0 }); assert.deepEqual(g.meta, { label: 'переводной', size: 4, tr: true, bots: false }); assert.equal(g.status, 'waiting');
  for (const m of [null, [], 'x', { size: 9 }, { size: '1; drop' }]) { const c = await rpc(p[4].t, 'room_create', { p_game: 'durak', p_state: {}, p_meta: m }); assert.equal(c.state.size, 4); assert.equal(c.state.tr, false); }
  for (const game of ['durak2', 'durak_x']) await assert.rejects(rpc(p[4].t, 'room_create', { p_game: game, p_state: {} }), /Нет такой игры/);
  await assert.rejects(R.start(true), /ещё один игрок/); await assert.rejects(rpc(p[1].t, 'room_join', { p_id: R.id, p_player: '' }), /иначе/);
  g = await rpc(p[1].t, 'durak_join', { p_id: R.id.toLowerCase() }); assert.equal(g.seat, 1); assert.equal(g.status, 'waiting'); const again = await rpc(p[1].t, 'durak_join', { p_id: R.id }); assert.equal(again.token, g.token); assert.equal(again.ver, g.ver, 'повтор ничего не меняет');
  await assert.rejects(rpc(p[1].t, 'durak_start', { p_id: R.id, p_token: g.token }), /хозяин/);
  g = await rpc(p[2].t, 'durak_join', { p_id: R.id }); assert.equal(g.seat, 2); assert.equal(g.status, 'waiting'); g = await rpc(p[3].t, 'durak_join', { p_id: R.id }); assert.equal(g.seat, 3);
  assert.equal(g.status, 'playing', 'стол полон — раздали'); assert.deepEqual(g.state.names, ['Азат', 'Азат (2)', 'Азат (3)', 'Бакыт']); assert.equal(g.hand.length, 6); assert.deepEqual(g.state.cnt, [6, 6, 6, 6]); assert.equal(g.state.deck, 12); assert.ok(g.state.dl - g.now <= 30000 && g.state.dl - g.now > 28000);
  await assert.rejects(rpc(p[4].t, 'durak_join', { p_id: R.id }), /уже идёт игра/); assert.equal((await R.start(true)).ver, g.ver, 'второй «Начать» ничего не меняет');
  await assert.rejects(rpc(p[4].t, 'durak_join', { p_id: 'ZZZZ' }), /не найдена/);
});
t('карты других и колода не видны ни в комнате, ни в ответах, ни в канале; прямые обращения закрыты', async () => {
  const p = await players(4), R = await table(p.slice(0, 3)); let g = await R.start(true); assert.deepEqual(g.state.names.slice(3), ['Компьютер']); assert.deepEqual(g.state.bot, [false, false, false, true]);
  const ok = (a, seat) => { const f = R.full(); assert.ok(!/"(stock|hands)"/.test(JSON.stringify(a)), 'нет колоды и рук'); if (seat >= 0) assert.deepEqual(a.hand, f.hands[seat]); else assert.ok(!('hand' in a)); };
  for (let i = 0; i < 12; i++) {
    ok(await rpc(p[0].t, 'room_get', { p_id: R.id, p_token: R.key[0] }), -1); ok(await R.get(), -1); for (const s of [0, 1, 2]) ok(await R.state(s), s); ok(await rpc(p[1].t, 'durak_state'), 1);
    g = await R.get(); if (g.state.bot[g.turn]) { R.late(); g = await R.call(0, 'durak_tick'); } else g = await R.step(g); ok(g, g.seat);
  }
  const sent = S.sql(`select payload from realtime.sent where topic = 'room:${R.id}'`).split('\n').map((l) => JSON.parse(l)); assert.ok(sent.length >= 14); for (const m of sent) { assert.ok(!/"(stock|hands|hand|token|tokens|pids)"/.test(JSON.stringify(m))); }
  await assert.rejects(rpc(p[3].t, 'durak_state', { p_id: R.id, p_token: NO }), /не участник/); await assert.rejects(rpc(p[3].t, 'durak_state', { p_id: R.id }), /не участник/); assert.equal(await rpc(p[3].t, 'durak_state'), null);
  for (const fn of ['durak_full', 'durak_view', 'durak_auto', 'durak_begin', 'durak_count']) await assert.rejects(rpc(p[0].t, fn, {}));
  const r = await fetch(S.url + '/rest/v1/durak_hands', { headers: { apikey: S.key, authorization: 'Bearer ' + p[0].t } }); assert.ok(r.status >= 400);
  assert.equal(S.sql("select relrowsecurity::text || (select count(*) from pg_policies where tablename = 'durak_hands') from pg_class where relname = 'durak_hands'"), 'true0');
  const rights = (role) => S.sql(`select coalesce(string_agg(n.nspname || '.' || p.proname, ',' order by p.proname), '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'durak%' and has_function_privilege('${role}', p.oid, 'execute')`);
  assert.equal(rights('anon'), ''); assert.equal(rights('authenticated'), ['again', 'back', 'join', 'move', 'quick', 'start', 'state', 'tick'].map((f) => 'public.durak_' + f).join(','));
  assert.equal(S.sql("select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'durak%' and (n.nspname = 'public') <> p.prosecdef and p.proname <> 'durak_guard'"), '0'); assert.equal(S.sql("select has_table_privilege('authenticated', 'private.durak_hands', 'select')"), 'f');
  await assert.rejects(rpc(null, 'durak_quick'), /./);
  assert.equal(S.sql("select private.tg_title('durak') || ',' || private.tg_title('dots') || ',' || private.tg_title('battleship') || ',' || private.tg_title('x') || has_function_privilege('anon', 'private.tg_title(text)', 'execute')"), 'Дурак,Точки и коробочки,Морской бой,KuAppfalse');
});
t('ход: очередь, правила, старая версия, два хода разом, обходные пути закрыты', async () => {
  const p = await players(2), R = await table(p, { size: 2 }); let g = R.last; assert.equal(g.status, 'playing'); const me = g.turn, foe = 1 - me, f = R.full(), h = f.hands[me], mv = (s, a, c, i, ver) => R.call(s, 'durak_move', { p_ver: ver ?? g.ver, p_a: a, p_c: c ?? null, p_i: i ?? null });
  await assert.rejects(mv(foe, 'put', f.hands[foe][0]), /не ваш ход/); await assert.rejects(mv(me, 'put', f.hands[foe][0]), /Так пойти нельзя/); await assert.rejects(mv(me, 'pass'), /Так пойти/); await assert.rejects(mv(me, null), /Так пойти/); await assert.rejects(mv(me, 'put', 99), /Так пойти/);
  assert.equal((await mv(me, 'put', h[0], null, g.ver - 1)).stale, true); assert.equal((await R.get()).ver, g.ver);
  const two = await Promise.all([mv(me, 'put', h[0]), mv(me, 'put', h[1])]); assert.equal(two.filter((r) => r.stale).length, 1); g = await R.get(); assert.equal(g.state.tbl.length, 1); assert.equal(g.lastMove.move.a, 'put'); assert.equal(g.lastMove.move.auto, false); assert.equal(g.state.hv[me], 1 + 1); assert.equal(g.state.hv[foe], 1);
  const st = { ...g.state, fool: foe, ph: 'over' };
  for (const s of [0, 1]) {
    await assert.rejects(R.call(s, 'room_move', { p_ver: g.ver, p_state: st, p_turn: s, p_move: null, p_finished: true })); await assert.rejects(R.call(s, 'room_reset', { p_state: st, p_round: 1, p_turn: s }));
    assert.equal(await R.call(s, 'room_result', { p_round: 1, p_winner: s }), false);
  }
  assert.equal((await R.get()).ver, g.ver); await assert.rejects(rpc(p[foe].t, 'durak_move', { p_id: R.id, p_token: NO, p_ver: g.ver, p_a: 'take' }), /не участник/); await assert.rejects(rpc(p[foe].t, 'durak_state', { p_id: 'ZZZZ', p_token: NO }), /не найдена/);
  g = await mv(foe, 'take'); assert.ok(g.state.take || g.state.dt.took);
});
t('партия целиком на двоих, троих и четверых: доигрывается, карты сходятся', async () => {
  const p = await players(4);
  await Promise.all([[0, 1], [2, 3]].map(async ([a, b], k) => { const R = await table([p[a], p[b]], { size: 2, tr: !!k }); let g = R.last, i = 0; while (g.status === 'playing') { assert.ok(++i < 600); g = await R.step(g); if (g.status === 'playing') { const f = R.full(); assert.equal(f.hands.flat().length + f.stock.length + f.disc + f.tbl.flat().filter((c) => c !== null).length, 36); assert.deepEqual(g.state.cnt, f.hands.map((h) => h.length)); assert.equal(g.state.deck, f.stock.length); } }
    assert.equal(g.status, 'finished'); assert.equal(g.state.ph, 'over'); assert.equal(g.state.dl, null); assert.ok(Array.isArray(g.state.hands)); assert.equal(g.state.why, ''); }));
  const R = await table(p.slice(0, 3)); let g = await R.start(false), i = 0; assert.equal(g.state.n, 3); assert.equal(g.state.deck, 18); while (g.status === 'playing') { assert.ok(++i < 800); g = await R.step(g); } assert.equal(g.state.out.length, g.state.fool < 0 ? 3 : 2);
  const Q = await table(p.slice(0, 2)); g = await Q.start(true); assert.deepEqual(g.state.names.slice(2), ['Компьютер', 'Компьютер 2']); i = 0;
  while (g.status === 'playing') { assert.ok(++i < 900); g = await Q.get(); if (g.status !== 'playing') break; if (g.state.bot[g.turn]) { assert.ok(g.state.dl - g.now <= 1200); S.sql(`begin; set local kuapp.durak = 'on'; update private.rooms set state = state || '{"dl":1}' where id = '${Q.id}'; commit`); g = await Q.call(0, 'durak_tick'); } else g = await Q.step(g); } assert.equal(g.status, 'finished');
});
t('время: раньше срока ничего, пропуск — ход за игрока, два подряд — «отошёл», возвращение', async () => {
  const p = await players(2), R = await table(p, { size: 2 }); let g = R.last; const v = g.ver, lazy = g.turn; assert.equal((await R.call(1 - lazy, 'durak_tick')).ver, v);
  // у ленивого всегда есть чем ходить: проверяем пропуски подряд на его собственных решениях
  let miss = 0; for (let i = 0; i < 60 && miss < 2; i++) { g = await R.get(); if (g.turn === lazy) { R.late(); g = await R.call(1 - lazy, 'durak_tick'); miss++; assert.equal(g.state.miss[lazy], miss); assert.equal(g.lastMove.by, lazy); assert.equal(g.lastMove.move.auto, true); } else g = await R.step(g); }
  assert.equal(g.state.away[lazy], true); while (g.turn !== lazy) { g = await R.step(await R.get()); assert.equal(g.status, 'playing'); } assert.ok(g.state.dl - g.now <= 1200, 'за отошедшего ходит компьютер');
  g = await R.call(lazy, 'durak_back'); assert.equal(g.state.away[lazy], false); assert.equal(g.state.miss[lazy], 0); assert.ok(g.state.dl - g.now > 28000); assert.equal((await R.call(lazy, 'durak_back')).ver, g.ver);
  R.late(); const many = await Promise.all([0, 1, 0, 1].map((s) => R.call(s, 'durak_tick'))); assert.equal(new Set(many.map((m) => m.ver)).size, 1, 'четыре просьбы разом — один ход'); assert.equal(many[0].ver, g.ver + 1);
});
t('уход из-за стола до начала: место освобождается, хозяином становится следующий, новая комната не закрывает чужой стол', async () => {
  const p = await players(4), R = await table(p.slice(0, 3)); await R.leave(0); let g = await R.state(1); assert.equal(g.status, 'waiting'); assert.equal(g.seat, 0); assert.deepEqual(g.players, ['Игрок Б', 'Игрок В']); assert.deepEqual(g.state.names, g.players); assert.equal((await R.state(2)).seat, 1); await assert.rejects(R.state(0), /не участник/);
  const own = await rpc(p[2].t, 'room_create', { p_game: 'durak', p_state: {}, p_meta: {} }); g = await R.state(1); assert.equal(g.status, 'waiting', 'гость открыл свой стол — чужой не закрылся'); assert.deepEqual(g.players, ['Игрок Б']);
  g = await rpc(p[3].t, 'durak_join', { p_id: R.id }); assert.equal(g.seat, 1); await rpc(p[3].t, 'durak_join', { p_id: own.id }); assert.deepEqual((await R.state(1)).players, ['Игрок Б'], 'сел за другой стол — здесь его больше нет');
  await R.leave(1); assert.equal((await R.get()).status, 'closed'); await assert.rejects(rpc(p[0].t, 'durak_join', { p_id: R.id }), /закрыта/);
});
t('уход из партии: за вышедшего ходит компьютер, последний человек победил, вышедший не вернётся', async () => {
  const p = await players(3), R = await table(p, { size: 3 }); let g = R.last; assert.equal(g.status, 'playing'); await R.leave(2); g = await R.get(); assert.equal(g.status, 'playing'); assert.equal(g.leftBy, -1); assert.deepEqual(g.state.left, [false, false, true]);
  await assert.rejects(R.state(2), /вышли/); await assert.rejects(rpc(p[2].t, 'durak_join', { p_id: R.id }), /вышли/); assert.equal(await rpc(p[2].t, 'durak_state'), null); assert.equal((await R.leave(2)).ver, g.ver, 'второй выход ничего не меняет');
  for (let i = 0; i < 40; i++) { g = await R.get(); if (g.turn === 2) break; g = await R.step(g); } assert.equal(g.turn, 2); assert.ok(g.state.dl - g.now <= 1200); R.late(); g = await R.call(0, 'durak_tick'); assert.equal(g.lastMove.by, 2);
  await R.leave(0); g = await R.state(1); assert.equal(g.status, 'finished'); assert.deepEqual([g.state.ph, g.state.fool, g.state.why], ['over', 0, 'leave']); assert.equal(g.state.hands.length, 3);
  assert.deepEqual(await Promise.all(p.map(xp)), [[0, 0], [25, 20], [0, 0]]); assert.deepEqual(p.map(stat), ['0-1-0', '1-0-0', '0-1-0']); assert.equal(await R.call(1, 'room_result', { p_round: 1, p_winner: 1 }), true); assert.deepEqual(await xp(p[1]), [25, 20]);
  await assert.rejects(R.call(1, 'durak_again', { p_round: 1 }), /Все вышли/); await R.leave(1); assert.equal((await R.get()).status, 'closed');
});
t('кто уже скинул карты, уходит без поражения, а остальные доигрывают', async () => {
  const p = await players(3), R = await table(p, { size: 3 }); R.rig(finale(3)); await R.leave(2); let g = await R.get(); assert.equal(g.status, 'playing'); g = await R.call(0, 'durak_move', { p_ver: g.ver, p_a: 'put', p_c: 1 }); g = await R.call(1, 'durak_move', { p_ver: g.ver, p_a: 'beat', p_c: 2, p_i: 0 });
  assert.equal(g.status, 'finished'); assert.equal(g.state.fool, 1); assert.deepEqual(p.map(stat), ['1-0-0', '0-1-0', '1-0-0']); assert.deepEqual(await Promise.all(p.map(xp)), [[25, 20], [5, 0], [25, 20]]);
  assert.equal(S.sql(`select count(*) from public.matches where p2 = '${p[1].playerId}' and game = 'durak'`), '2');
});
t('итог: ничья, дурак-компьютер, не больше трёх рейтинговых побед в день над одним и тем же', async () => {
  const p = await players(2), R = await table(p, { size: 2 }), f = finale(2); f.hands = [[1], [2]]; f.lim = 1; R.rig(f); let g = await R.get(); g = await R.call(0, 'durak_move', { p_ver: g.ver, p_a: 'put', p_c: 1 }); g = await R.call(1, 'durak_move', { p_ver: g.ver, p_a: 'beat', p_c: 2, p_i: 0 });
  assert.equal(g.state.fool, -1); assert.deepEqual(p.map(stat), ['0-0-1', '0-0-1']); assert.deepEqual(await xp(p[0]), [5, 0]);
  for (let k = 2; k <= 5; k++) { await R.call(0, 'durak_again', { p_round: k - 1 }); g = await R.call(1, 'durak_again', { p_round: k - 1 }); assert.equal(g.round, k); assert.equal(g.status, 'playing'); await end(R, 2); }
  assert.deepEqual(await xp(p[0]), [100, 60], 'не больше 100 в день, рейтинг — за три победы'); assert.deepEqual(p.map(stat), ['4-0-1', '0-4-1']);
  const q = await players(2), Q = await table(q); await Q.start(true); const h = finale(4); h.hands = [[], [], [1], [2, 17]]; Object.assign(h, { out: [0, 1], att: 2, def: 3, turn: 2 }); Q.rig(h); Q.late(); await Q.call(0, 'durak_tick'); Q.late(); g = await Q.call(0, 'durak_tick');
  assert.equal(g.state.fool, 3); assert.deepEqual(await Promise.all(q.map(xp)), [[25, 0], [25, 0]]); assert.deepEqual(q.map(stat), ['1-0-0', '1-0-0']); assert.equal(S.sql(`select count(*) from public.matches where '${q[0].playerId}' in (p1, p2)`), '0');
});
t('ещё партия: когда согласны все оставшиеся; место вышедшего занимает компьютер; повтор и старый раунд ничего не меняют', async () => {
  const p = await players(3), R = await table(p, { size: 3 }); await assert.rejects(R.call(0, 'durak_again', { p_round: null }).then((g) => { assert.equal(g.round, 1); throw new Error('ок'); }), /ок/); await end(R, 3);
  let g = await R.call(0, 'durak_again', { p_round: 1 }); assert.equal(g.status, 'finished'); assert.deepEqual(g.state.again, [true, false, false]); assert.equal((await R.call(0, 'durak_again', { p_round: 1 })).ver, g.ver); await R.call(1, 'durak_again', { p_round: 1 }); await R.leave(2); assert.equal((await R.get()).status, 'finished');
  g = await R.call(0, 'durak_again', { p_round: 1 }); assert.equal(g.round, 2); assert.equal(g.status, 'playing'); assert.deepEqual(g.state.bot, [false, false, true]); assert.deepEqual(g.state.left, [false, false, false]); assert.deepEqual(g.state.names, ['Игрок А', 'Игрок Б', 'Компьютер']); assert.equal(g.state.why, ''); assert.ok(!('hands' in g.state)); assert.equal(g.hand.length, 6);
  assert.equal((await R.call(1, 'durak_again', { p_round: 1 })).ver, g.ver); await assert.rejects(R.state(2), /вышли/); assert.equal(await rpc(p[2].t, 'durak_state'), null); assert.equal(S.sql(`select count(*) from private.durak_hands where room_id = '${R.id}'`), '1');
  await end(R, 3, 0); assert.deepEqual(p.map(stat), ['1-1-0', '1-1-0', '1-0-0'], 'вышедшему второй раунд не засчитан');
});
t('быстрая игра, приглашение и общие списки; возвращение в партию после обрыва', async () => {
  const p = await players(4); assert.equal(await rpc(p[1].t, 'durak_quick'), null); await rpc(p[0].t, 'online_ping', { p_app: 'durak' }); const R = await table([p[0]], { size: 3, label: '3 места' });
  assert.deepEqual((await rpc(p[1].t, 'room_list', { p_game: 'durak' })).rooms.map((r) => [r.id, r.meta.label]), [[R.id, '3 места']]); const q = await rpc(p[1].t, 'durak_quick'); assert.equal(q.id, R.id); assert.equal(q.seat, 1); assert.equal(await rpc(p[1].t, 'durak_quick'), null, 'второй раз за свой же стол не сажает');
  await rpc(p[2].t, 'online_ping', { p_app: '' }); await rpc(p[3].t, 'online_ping', { p_app: '' }); await rpc(p[0].t, 'invite_send', { p_to: p[2].playerId, p_room: R.id }); await rpc(p[0].t, 'invite_send', { p_to: p[3].playerId, p_room: R.id }); await assert.rejects(rpc(p[1].t, 'invite_send', { p_to: p[2].playerId, p_room: R.id }), /закрыта/);
  // звали через Telegram: ждём до срока; пришедший снимает срок, хозяину — сообщение, партия ещё не началась
  S.sql(`update private.rooms set wait_until = now() + interval '5 minutes' where id = '${R.id}'`); await R.call(0, 'durak_state'); const c = await rpc(p[2].t, 'durak_join', { p_id: R.id }); assert.equal(c.status, 'playing'); assert.equal(S.sql(`select wait_until is null from private.rooms where id = '${R.id}'`), 't');
  assert.equal(S.sql(`select count(*) from realtime.sent where topic = 'player:${p[0].playerId}' and event = 'joined'`), '1'); assert.equal(S.sql(`select count(*) from private.invites where room_id = '${R.id}'`), '0');
  const back = await rpc(p[1].t, 'durak_state'); assert.equal(back.id, R.id); assert.equal(back.token, q.token); assert.equal(back.hand.length, 6); assert.equal((await rpc(p[1].t, 'room_back', { p_id: R.id })).seat, 1);
  const L = await table([p[3]]); S.sql(`update private.rooms set wait_until = now() - interval '1 second' where id = '${L.id}'`); await assert.rejects(rpc(p[2].t, 'durak_join', { p_id: L.id }), /не найдена/);
});
t('доступ: игра закрыта — функции не работают; закрытие администратором закрывает стол целиком', async () => {
  const p = await players(2), R = await table(p); const s = await http(null, '/auth/v1/token?grant_type=password', { email: ADMIN.login + '@players.kuapp.invalid', password: ADMIN.password });
  await rpc(s.access_token, 'admin_close_room', { p_id: R.id }); assert.equal((await R.get()).status, 'closed'); await assert.rejects(R.start(), /закрыта/);
  const Q = await table(p, { size: 2 }); await rpc(s.access_token, 'admin_close_room', { p_id: Q.id }); const g = await Q.get(); assert.equal(g.status, 'closed'); assert.equal(g.state.ph, 'play'); assert.deepEqual(p.map(stat), ['', '']);
  S.sql(`insert into private.access_own (player_id, app_id, open) values ('${p[0].playerId}', 'durak', false)`); for (const [fn, a] of [['durak_quick', {}], ['durak_state', {}], ['durak_join', { p_id: Q.id }]]) await assert.rejects(rpc(p[0].t, fn, a), /./, fn);
});
});
