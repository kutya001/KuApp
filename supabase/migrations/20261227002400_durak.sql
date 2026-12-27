/* «Дурак» по сети: от двух до четырёх человек, пустые места может занять компьютер. Комнаты общие (private.rooms), но партию ведёт только сервер:
 *   · колода и карты на руках лежат в закрытой private.durak_hands; в комнате — лишь то, что видно всем;
 *   · ход проверяет durak_move, за компьютер и отошедшего ходит durak_tick, итог считает сервер;
 *   · вход — durak_join и durak_quick (обычный room_join рассчитан на двоих); выход — обычный room_leave, его разбирает сторож durak_guard.
 * Правила — те же, что в apps/durak/js/rules.js (карта — число 0…35: масть = c / 9, старшинство = c % 9); сверяет tests/durak-net.test.mjs.
 * Состояние комнаты, пока ждём: ph 'wait', size — мест, tr — переводной, bots — пустые места компьютеру, names.
 * В игре и после: ph 'play' | 'over', n, names, bot — место компьютера, left — человек вышел, away — дважды подряд не успел (за обоих ходит компьютер), miss — пропуски подряд,
 *   cnt — карт на руках, hv — версия каждой руки, trump, deck — осталось в колоде, tbl, att, def, max, lim, take, pass, out, fool, why ('' | 'leave'), bout, disc,
 *   dt — чем кончился прошлый заход, dl — до какого времени ждём (мс), again — кто хочет ещё; hands — все карты, только после конца. */

create table private.durak_hands (
  room_id  text not null references private.rooms (id) on delete cascade,
  round    integer not null,
  deck     jsonb not null,             -- колода: берут с начала, последняя — козырь
  hands    jsonb not null,             -- [место][карты]
  primary key (room_id, round)
);
alter table private.durak_hands enable row level security;      -- без политик: только функции ниже
revoke all on private.durak_hands from public, anon, authenticated;

/* ── Правила: партия F — jsonb с теми же полями, что в rules.js ── */
create function private.durak_beats(p_trump integer, d integer, a integer) returns boolean
language sql immutable set search_path = ''
as $$ select case when d / 9 = a / 9 then d % 9 > a % 9 else d / 9 = p_trump / 9 end $$;
create function private.durak_worth(p_trump integer, c integer) returns integer
language sql immutable set search_path = '' as $$ select c % 9 + case when c / 9 = p_trump / 9 then 20 else 0 end $$;

create function private.durak_next(f jsonb, s integer) returns integer
language sql immutable set search_path = ''
as $$
  select coalesce((select q from (select k, (s + k) % (f ->> 'n')::integer as q from generate_series(1, (f ->> 'n')::integer) k) t where not (f -> 'out') @> to_jsonb(q) order by k limit 1), s)
$$;
-- Есть ли на столе карта того же достоинства
create function private.durak_on_table(f jsonb, c integer) returns boolean
language sql immutable set search_path = ''
as $$ select exists (select 1 from jsonb_array_elements(f -> 'tbl') p, jsonb_array_elements_text(p) x where x is not null and x::integer % 9 = c % 9) $$;
create function private.durak_open(f jsonb) returns integer
language sql immutable set search_path = ''
as $$ select count(*)::integer from jsonb_array_elements(f -> 'tbl') p where p -> 1 = 'null' $$;

create function private.durak_deal(p_n integer, p_tr boolean, p_deck integer[]) returns jsonb
language sql immutable set search_path = ''
as $$
  with a as (select p_deck[36] as trump, coalesce((select (i - 1) / 6 from unnest(p_deck) with ordinality d (c, i) where i <= p_n * 6 and c / 9 = p_deck[36] / 9 order by c % 9 limit 1), 0)::integer as att)
  select jsonb_build_object('n', p_n, 'tr', p_tr, 'trump', trump, 'stock', to_jsonb(p_deck[p_n * 6 + 1:36]),
    'hands', (select jsonb_agg(to_jsonb(p_deck[s * 6 + 1:s * 6 + 6]) order by s) from generate_series(0, p_n - 1) s),
    'tbl', '[]'::jsonb, 'att', att, 'def', (att + 1) % p_n, 'turn', att, 'max', 5, 'lim', 5, 'take', false, 'pass', to_jsonb(array_fill(false, array[p_n])),
    'out', '[]'::jsonb, 'fool', null, 'ph', 'play', 'bout', 1, 'disc', 0) from a
$$;

-- Заход окончен: карты в отбой или отбивавшемуся, добор, кто вышел, кому ходить
create function private.durak_end(f jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare n integer := (f ->> 'n')::integer; d integer := (f ->> 'def')::integer; h jsonb := f -> 'hands'; st jsonb := f -> 'stock'; v_out jsonb := f -> 'out'; v_cards jsonb; v_order integer[]; q integer; k integer; v_left integer[]; v_att integer;
begin
  select jsonb_agg(x order by i, j) into v_cards from jsonb_array_elements(f -> 'tbl') with ordinality p (e, i), jsonb_array_elements(e) with ordinality y (x, j) where x <> 'null';
  select array_agg(t.s order by t.k) into v_order from (select g.k, ((f ->> 'att')::integer + g.k) % n as s from generate_series(0, n - 1) g (k)) t where t.s <> d and not v_out @> to_jsonb(t.s);
  v_order := v_order || d;
  if (f ->> 'take')::boolean then h := jsonb_set(h, array[d::text], (h -> d) || v_cards);
  else f := f || jsonb_build_object('disc', (f ->> 'disc')::integer + jsonb_array_length(v_cards)); end if;
  foreach q in array v_order loop
    k := least(6 - jsonb_array_length(h -> q), jsonb_array_length(st));
    if k > 0 then
      h := jsonb_set(h, array[q::text], (h -> q) || (select jsonb_agg(x order by i) from jsonb_array_elements(st) with ordinality e (x, i) where i <= k));
      st := coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(st) with ordinality e (x, i) where i > k), '[]');
    end if;
  end loop;
  foreach q in array v_order loop if jsonb_array_length(h -> q) = 0 then v_out := v_out || to_jsonb(q); end if; end loop;
  f := f || jsonb_build_object('hands', h, 'stock', st, 'out', v_out, 'tbl', '[]'::jsonb, 'pass', to_jsonb(array_fill(false, array[n])));
  v_left := array(select s from generate_series(0, n - 1) s where not v_out @> to_jsonb(s) order by s);
  if cardinality(v_left) < 2 then return f || jsonb_build_object('take', false, 'ph', 'over', 'fool', coalesce(v_left[1], -1)); end if;
  v_att := case when (f ->> 'take')::boolean or v_out @> to_jsonb(d) then private.durak_next(f, d) else d end; q := private.durak_next(f, v_att);
  return f || jsonb_build_object('take', false, 'att', v_att, 'def', q, 'turn', v_att, 'max', 6, 'lim', least(6, jsonb_array_length(h -> q)), 'bout', (f ->> 'bout')::integer + 1);
end $$;
-- Кто ещё может подкинуть: по кругу от того, кто ходил. Некому — заход окончен
create function private.durak_ask(f jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare n integer := (f ->> 'n')::integer; q integer;
begin
  if jsonb_array_length(f -> 'tbl') < (f ->> 'lim')::integer then
    for k in 0..n - 1 loop
      q := ((f ->> 'att')::integer + k) % n;
      if q <> (f ->> 'def')::integer and not (f -> 'out') @> to_jsonb(q) and not (f -> 'pass' ->> q)::boolean
        and exists (select 1 from jsonb_array_elements_text(f -> 'hands' -> q) c where private.durak_on_table(f, c::integer)) then return f || jsonb_build_object('turn', q); end if;
    end loop;
  end if;
  return private.durak_end(f);
end $$;

create function private.durak_can_put(f jsonb, s integer, c integer) returns boolean
language sql immutable set search_path = ''
as $$
  select f ->> 'ph' = 'play' and (f ->> 'turn')::integer = s and (f ->> 'def')::integer <> s and (f -> 'hands' -> s) @> to_jsonb(c)
    and (jsonb_array_length(f -> 'tbl') = 0 or private.durak_on_table(f, c) and jsonb_array_length(f -> 'tbl') < (f ->> 'lim')::integer)
$$;
create function private.durak_can_move(f jsonb, s integer, c integer) returns boolean
language sql immutable set search_path = ''
as $$
  select (f ->> 'tr')::boolean and f ->> 'ph' = 'play' and (f ->> 'turn')::integer = s and (f ->> 'def')::integer = s and not (f ->> 'take')::boolean
    and jsonb_array_length(f -> 'tbl') > 0 and private.durak_open(f) = jsonb_array_length(f -> 'tbl') and (f -> 'hands' -> s) @> to_jsonb(c) and c % 9 = (f -> 'tbl' -> 0 ->> 0)::integer % 9
    and jsonb_array_length(f -> 'tbl') + 1 <= least((f ->> 'max')::integer, jsonb_array_length(f -> 'hands' -> private.durak_next(f, s)))
$$;

/* Ход места s. Нельзя — null. */
create function private.durak_apply(f jsonb, s integer, a text, c integer default null, i integer default null) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare v_none jsonb := to_jsonb(array_fill(false, array[(f ->> 'n')::integer])); v_def boolean := (f ->> 'def')::integer = s; v_tbl jsonb := f -> 'tbl'; q integer;
begin
  if f ->> 'ph' <> 'play' or (f ->> 'turn')::integer is distinct from s or a is null then return null; end if;
  if a in ('put', 'beat', 'move') then
    if c is null or c not between 0 and 35 or not (f -> 'hands' -> s) @> to_jsonb(c) then return null; end if;
    if a = 'put' then if not private.durak_can_put(f, s, c) then return null; end if;
    elsif a = 'move' then if not private.durak_can_move(f, s, c) then return null; end if;
    elsif not v_def or (f ->> 'take')::boolean or i is null or i < 0 or i >= jsonb_array_length(v_tbl) or v_tbl -> i -> 1 <> 'null' or not private.durak_beats((f ->> 'trump')::integer, c, (v_tbl -> i ->> 0)::integer) then return null; end if;
    f := jsonb_set(f, array['hands', s::text], coalesce((select jsonb_agg(x order by k) from jsonb_array_elements(f -> 'hands' -> s) with ordinality e (x, k) where x <> to_jsonb(c)), '[]'));
    if a = 'beat' then
      f := jsonb_set(f, array['tbl', i::text, '1'], to_jsonb(c));
      return case when private.durak_open(f) = 0 then private.durak_ask(f) else f end;
    end if;
    f := f || jsonb_build_object('tbl', v_tbl || jsonb_build_array(jsonb_build_array(c, null)));
    if a = 'put' then
      if (f ->> 'take')::boolean then return private.durak_ask(f); end if;
      return f || jsonb_build_object('pass', v_none, 'turn', f -> 'def');
    end if;
    q := private.durak_next(f, s);
    return f || jsonb_build_object('att', s, 'def', q, 'turn', q, 'pass', v_none, 'lim', least((f ->> 'max')::integer, jsonb_array_length(f -> 'hands' -> q)));
  elsif a = 'take' then
    if not v_def or (f ->> 'take')::boolean or jsonb_array_length(v_tbl) = 0 then return null; end if;
    return private.durak_ask(f || jsonb_build_object('take', true, 'pass', v_none));
  elsif a = 'pass' then
    if v_def or jsonb_array_length(v_tbl) = 0 then return null; end if;
    return private.durak_ask(jsonb_set(f, array['pass', s::text], 'true'));
  end if;
  return null;
end $$;

/* Простой разумный ход за компьютер и отошедшего. Смотрит только в карты этого места и на стол. */
create function private.durak_auto(f jsonb, s integer) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare t integer := (f ->> 'trump')::integer; n integer := jsonb_array_length(f -> 'stock'); c integer; v_first jsonb; v_used integer[] := '{}'; p jsonb; k integer := -1;
begin
  if s <> (f ->> 'def')::integer then
    select y::integer into c from jsonb_array_elements_text(f -> 'hands' -> s) with ordinality w (y, z) where private.durak_can_put(f, s, y::integer) order by private.durak_worth(t, y::integer), z limit 1;
    if c is not null and (n = 0 or jsonb_array_length(f -> 'tbl') = 0 or c / 9 <> t / 9 and (not (f ->> 'take')::boolean or c % 9 < 5)) then return jsonb_build_object('a', 'put', 'c', c); end if;
    return '{"a":"pass"}';
  end if;
  select y::integer into c from jsonb_array_elements_text(f -> 'hands' -> s) with ordinality w (y, z) where private.durak_can_move(f, s, y::integer) order by private.durak_worth(t, y::integer), z limit 1;
  if c is not null and (c / 9 <> t / 9 or n = 0) then return jsonb_build_object('a', 'move', 'c', c); end if;
  for p in select e from jsonb_array_elements(f -> 'tbl') with ordinality q (e, o) order by o loop
    k := k + 1; continue when p -> 1 <> 'null';
    select y::integer into c from jsonb_array_elements_text(f -> 'hands' -> s) with ordinality w (y, z)
    where y::integer <> all (v_used) and private.durak_beats(t, y::integer, (p ->> 0)::integer) order by private.durak_worth(t, y::integer), z limit 1;
    if c is null or n > 4 and c / 9 = t / 9 and c % 9 > 5 then return '{"a":"take"}'; end if;
    v_used := v_used || c; v_first := coalesce(v_first, jsonb_build_object('a', 'beat', 'c', c, 'i', k));
  end loop;
  return coalesce(v_first, '{"a":"take"}');
end $$;

/* ── Комната ── */
-- Имя, которого за столом ещё нет: «Азат», «Азат (2)», «Азат (3)»
create function private.durak_name(p_names text[], p_name text) returns text
language sql immutable set search_path = ''
as $$ select case when k = 1 then p_name else p_name || ' (' || k || ')' end from generate_series(1, 9) k where (case when k = 1 then p_name else p_name || ' (' || k || ')' end) <> all (p_names) order by k limit 1 $$;
create function private.durak_bot_name(p_names text[]) returns text
language sql immutable set search_path = ''
as $$ select case when k = 1 then 'Компьютер' else 'Компьютер ' || k end from generate_series(1, 9) k where (case when k = 1 then 'Компьютер' else 'Компьютер ' || k end) <> all (p_names) order by k limit 1 $$;
-- За это место сейчас ходит компьютер
create function private.durak_is_auto(s jsonb, x integer) returns boolean
language sql immutable set search_path = '' as $$ select (s -> 'bot' ->> x)::boolean or (s -> 'left' ->> x)::boolean or (s -> 'away' ->> x)::boolean $$;
-- Места людей, которые не вышли
create function private.durak_here(s jsonb) returns integer[]
language sql immutable set search_path = ''
as $$ select array(select x from generate_series(0, (s ->> 'n')::integer - 1) x where not (s -> 'bot' ->> x)::boolean and not (s -> 'left' ->> x)::boolean order by x) $$;

-- Что видно всем: новая партия F поверх прежнего состояния s. h0 — руки до хода
create function private.durak_pub(s jsonb, f jsonb, h0 jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select s || (f - 'stock' - 'hands' - 'turn') || jsonb_build_object('deck', jsonb_array_length(f -> 'stock'),
    'cnt', (select jsonb_agg(jsonb_array_length(h) order by i) from jsonb_array_elements(f -> 'hands') with ordinality e (h, i)),
    'hv', (select jsonb_agg(coalesce((s -> 'hv' ->> (i - 1)::integer)::integer, 0) + (h is distinct from h0 -> (i - 1)::integer)::integer order by i) from jsonb_array_elements(f -> 'hands') with ordinality e (h, i)),
    'dt', case when h0 is not null and (f ->> 'ph' = 'over' or f ->> 'bout' <> s ->> 'bout') then jsonb_build_object('bout', s -> 'bout', 'took', f ->> 'disc' = s ->> 'disc', 'def', s -> 'def') else s -> 'dt' end)
    || case when f ->> 'ph' = 'over' then jsonb_build_object('hands', f -> 'hands', 'dl', null)
       else jsonb_build_object('dl', private.ms(now()) + case when private.durak_is_auto(s, (f ->> 'turn')::integer) then 1200 else 30000 end) end
$$;
-- Партия целиком: видимое вместе с колодой и руками
create function private.durak_full(r private.rooms) returns jsonb
language sql stable set search_path = ''
as $$
  select (select jsonb_object_agg(k, r.state -> k) from unnest(array['n', 'tr', 'trump', 'tbl', 'att', 'def', 'max', 'lim', 'take', 'pass', 'out', 'fool', 'ph', 'bout', 'disc']) k)
    || jsonb_build_object('turn', r.turn, 'stock', d.deck, 'hands', d.hands) from private.durak_hands d where d.room_id = r.id and d.round = r.round
$$;

/* Засчитать итог: дурак и вышедшие проиграли, остальные люди победили. Рейтинговый — только за победу над человеком и не больше трёх раз в день с одним и тем же. */
create function private.durak_count(r private.rooms, s jsonb) returns void
language plpgsql volatile set search_path = ''
as $$
declare v_fool integer := (s ->> 'fool')::integer; v_lost integer[]; v_foe text; v_rated boolean; v_res integer; x integer; v_me text;
begin
  perform 1 from public.players where id = any (r.pids) order by id for update;
  v_lost := array(select q from generate_series(0, cardinality(r.pids) - 1) q where not (s -> 'bot' ->> q)::boolean and (q = v_fool or (s -> 'left' ->> q)::boolean and not (s -> 'out') @> to_jsonb(q)) order by q <> v_fool, q);
  v_foe := (select id from public.players where id = r.pids[v_lost[1] + 1]);
  for x in 0..cardinality(r.pids) - 1 loop
    v_me := r.pids[x + 1];
    continue when (s -> 'bot' ->> x)::boolean or not exists (select 1 from public.players where id = v_me);
    v_res := case when x = any (v_lost) then -1 when v_fool = -1 then 0 else 1 end;
    v_rated := v_res = 1 and v_foe is not null and (select count(*) < 3 from public.matches m where m.created_at >= private.day_start() and m.winner in (0, 1)
      and case m.winner when 0 then m.p1 else m.p2 end = v_me and case m.winner when 0 then m.p2 else m.p1 end = v_foe);
    if v_res = 1 and v_foe is not null then insert into public.matches (game, p1, p2, winner) values (r.game, v_me, v_foe, 0); end if;
    insert into public.game_stats as g (player_id, game, wins, losses, draws) values (v_me, 'durak', (v_res = 1)::integer, (v_res = -1)::integer, (v_res = 0)::integer)
    on conflict (player_id, game) do update set wins = g.wins + excluded.wins, losses = g.losses + excluded.losses, draws = g.draws + excluded.draws;
    if v_res = 1 then perform private.give_xp(v_me, 'durak', 'net_win', 25, 0, case when v_rated then 20 else 0 end);
    elsif not (s -> 'left' ->> x)::boolean then perform private.give_xp(v_me, 'durak', 'net', 5); end if;
  end loop;
end $$;

/* Сторож. Функции «Дурака» ставят метку kuapp.durak на время своей записи; всё остальное проходит здесь: начальное состояние ставит сервер,
 * выход из-за стола не закрывает комнату остальным, чужое состояние не принимается. */
create function private.durak_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare s jsonb := old.state; m jsonb; v integer; v_size integer; v_here integer; v_out boolean;
begin
  if tg_op = 'INSERT' then
    if new.game <> 'durak' then raise exception 'Нет такой игры'; end if;      -- «durak2» считался бы той же игрой, но без проверок
    m := case when jsonb_typeof(new.meta) = 'object' then new.meta else '{}' end;
    v_size := case when m ->> 'size' in ('2', '3', '4') then (m ->> 'size')::integer else 4 end;
    new.meta := jsonb_build_object('label', left(case when jsonb_typeof(m -> 'label') = 'string' then m ->> 'label' else '' end, 60), 'size', v_size, 'tr', m -> 'tr' is not distinct from 'true', 'bots', m -> 'bots' is not distinct from 'true');
    new.state := jsonb_build_object('ph', 'wait', 'size', v_size, 'tr', new.meta -> 'tr', 'bots', new.meta -> 'bots', 'names', to_jsonb(new.names), 'host', 0);
    new.turn := 0; return new;
  end if;
  if current_setting('kuapp.durak', true) = 'on' then return new; end if;
  if new.status = 'closed' and new.left_by <> old.left_by and new.left_by >= 0 then
    new.state := s; new.turn := old.turn; v := new.left_by;
    -- прошлые комнаты закрываются с left_by = 0 у всех: кто на самом деле вышел, видно по вошедшему игроку
    if v = 0 then v := coalesce(array_position(old.pids, private.current_player()), 1) - 1; end if;
    if old.status = 'waiting' then
      if cardinality(old.pids) < 2 then return new; end if;
      new.pids := old.pids[1:v] || old.pids[v + 2:]; new.tokens := old.tokens[1:v] || old.tokens[v + 2:]; new.names := old.names[1:v] || old.names[v + 2:];
      new.status := 'waiting'; new.left_by := -1; new.state := s || jsonb_build_object('names', to_jsonb(new.names));
    elsif (s -> 'bot' ->> v)::boolean or (s -> 'left' ->> v)::boolean then return old;
    else
      s := jsonb_set(s, array['left', v::text], 'true'); v_here := cardinality(private.durak_here(s)); v_out := (s -> 'out') @> to_jsonb(v); new.status := old.status;
      if old.status = 'playing' then
        if v_here < 2 and not v_out or v_here = 0 then      -- остался один человек: он победил. Кто уже скинул карты, уходит без поражения
          s := s || jsonb_build_object('ph', 'over', 'fool', v, 'why', 'leave', 'dl', null, 'hands', (select d.hands from private.durak_hands d where d.room_id = old.id and d.round = old.round));
          new.status := case when v_here = 0 then 'closed' else 'finished' end; new.done := old.round; new.counted := old.round;
          perform private.durak_count(old, s);
        elsif old.turn = v then s := s || jsonb_build_object('dl', private.ms(now()) + 1200); end if;
      elsif v_here < 2 then new.status := 'closed'; end if;
      if new.status <> 'closed' then new.left_by := -1; else new.left_by := v; end if;
      new.state := s;
    end if;
    perform private.room_notify(new); return new;
  end if;
  if cardinality(new.tokens) <> cardinality(old.tokens) then raise exception 'За этот стол входят иначе. Обновите страницу'; end if;
  if new.round <> old.round or new.state is distinct from s or new.turn <> old.turn or new.last_move is distinct from old.last_move or new.done <> old.done or new.counted <> old.counted
    or new.status <> old.status and new.status <> 'closed' then raise exception 'В «Дураке» партию ведёт сервер'; end if;
  return new;
end $$;
create trigger durak_guard_new before insert on private.rooms for each row when (new.game like 'durak%') execute function private.durak_guard();
create trigger durak_guard_set before update on private.rooms for each row when (old.game = 'durak') execute function private.durak_guard();

-- Записать партию и разослать новую версию
create function private.durak_save(r private.rooms, f jsonb, s jsonb, p_last jsonb) returns private.rooms
language plpgsql volatile set search_path = ''
as $$
declare v_over boolean := f ->> 'ph' = 'over'; v_was integer := r.counted;
begin
  s := private.durak_pub(s, f, (select d.hands from private.durak_hands d where d.room_id = r.id and d.round = r.round));
  update private.durak_hands set deck = f -> 'stock', hands = f -> 'hands' where room_id = r.id and round = r.round;
  perform set_config('kuapp.durak', 'on', true);
  update private.rooms set state = s, turn = (f ->> 'turn')::integer, last_move = p_last, ver = ver + 1, updated_at = now(),
    status = case when v_over then 'finished' else status end, done = case when v_over then round else done end, counted = case when v_over then round else counted end
  where id = r.id returning * into r;
  perform set_config('kuapp.durak', '', true);
  if v_over and v_was < r.round then perform private.durak_count(r, s); end if;
  perform private.room_notify(r);
  return r;
end $$;

-- Раздать и начать раунд p_round. p_bot — какие места за компьютером
create function private.durak_begin(r private.rooms, p_round integer, p_names text[], p_bot boolean[]) returns private.rooms
language plpgsql volatile set search_path = ''
as $$
declare n integer := cardinality(p_names); f jsonb; s jsonb; v_none jsonb := to_jsonb(array_fill(false, array[n]));
begin
  f := private.durak_deal(n, (r.state ->> 'tr')::boolean, array(select c from generate_series(0, 35) c order by gen_random_uuid()));
  delete from private.durak_hands where room_id = r.id;
  insert into private.durak_hands (room_id, round, deck, hands) values (r.id, p_round, f -> 'stock', f -> 'hands');
  s := jsonb_build_object('size', r.state -> 'size', 'names', to_jsonb(p_names), 'bot', to_jsonb(p_bot), 'left', v_none, 'away', v_none, 'miss', to_jsonb(array_fill(0, array[n])), 'again', v_none, 'why', '', 'dt', null);
  s := private.durak_pub(s, f, null);
  perform set_config('kuapp.durak', 'on', true);
  update private.rooms set state = s, turn = (f ->> 'turn')::integer, round = p_round, status = 'playing', last_move = null, wait_until = null, ver = ver + 1, updated_at = now() where id = r.id returning * into r;
  perform set_config('kuapp.durak', '', true);
  delete from private.invites where room_id = r.id;
  perform private.room_notify(r);
  return r;
end $$;
-- Начать партию за столом, где ждали: свободные места — компьютеру или их просто нет
create function private.durak_open_table(r private.rooms, p_bots boolean) returns private.rooms
language plpgsql volatile set search_path = ''
as $$
declare v_names text[] := r.names; v_bot boolean[] := array_fill(false, array[cardinality(r.names)]);
begin
  while p_bots and cardinality(v_names) < (r.state ->> 'size')::integer loop v_names := v_names || private.durak_bot_name(v_names); v_bot := v_bot || true; end loop;
  return private.durak_begin(r, r.round, v_names, v_bot);
end $$;

-- Ответ игроку: комната и его рука
create function private.durak_view(r private.rooms, p_seat integer) returns jsonb
language sql stable set search_path = ''
as $$ select private.room_json(r, p_seat) || jsonb_build_object('hand', (select d.hands -> p_seat from private.durak_hands d where d.room_id = r.id and d.round = r.round)) $$;
create function private.durak_seat(r private.rooms, p_token uuid) returns integer
language plpgsql stable set search_path = ''
as $$
declare v_seat integer := private.room_seat(r, p_token);
begin
  if r.game <> 'durak' or v_seat < 0 then raise exception 'Вы не участник этой комнаты'; end if;
  if r.state ->> 'ph' <> 'wait' and ((r.state -> 'bot' ->> v_seat)::boolean or (r.state -> 'left' ->> v_seat)::boolean) then raise exception 'Вы больше не участник: вы вышли из этой партии'; end if;
  return v_seat;
end $$;
create function private.durak_me() returns text
language plpgsql stable set search_path = ''
as $$ declare v_me text := private.require_player(); begin perform private.require_app(v_me, 'durak'); return v_me; end $$;

-- Сесть за стол: строка комнаты уже заблокирована. Стол полон — сразу раздаём
create function private.durak_sit(r private.rooms, p_me text) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare v_token uuid := gen_random_uuid(); v_name text := private.durak_name(r.names, private.room_name(p_me)); v_seat integer := cardinality(r.pids); v_tg boolean := r.wait_until is not null; q text;
begin
  -- за другим столом больше не ждём; занятую другим запросом комнату не трогаем, чтобы не заблокировать друг друга
  for q in select id from private.rooms where pids @> array[p_me] and game = 'durak' and status = 'waiting' and id <> r.id for update skip locked loop
    update private.rooms set status = 'closed', left_by = 0, ver = ver + 1, updated_at = now() where id = q;
  end loop;
  perform set_config('kuapp.durak', 'on', true);
  update private.rooms set names = names || v_name, tokens = tokens || v_token, pids = pids || p_me, state = state || jsonb_build_object('names', to_jsonb(names || v_name)), wait_until = null, ver = ver + 1, updated_at = now()
  where id = r.id returning * into r;
  perform set_config('kuapp.durak', '', true);
  delete from private.invites where room_id = r.id and to_id = p_me;
  if v_tg then      -- звали через Telegram: хозяин мог закрыть сайт
    perform private.send('player:' || r.pids[1], 'joined', jsonb_build_object('id', r.id || ':in' || v_seat, 'name', v_name, 'room', r.id, 'app', 'durak'));
    perform private.tg_say(l.user_id, '<b>' || private.tg_esc(v_name) || ': уже в комнате</b>' || chr(10) || private.tg_title('durak'),
      jsonb_build_array(jsonb_build_array(private.tg_url('Играть', '/?play=durak&room=' || r.id))), 'msg', r.pids[1], now(), now() + interval '10 minutes')
    from private.tg_links l where l.player_id = r.pids[1] and l.active;
    perform private.tg_kick();
  end if;
  if cardinality(r.pids) >= (r.state ->> 'size')::integer then r := private.durak_open_table(r, false); else perform private.room_notify(r); end if;
  return private.durak_view(r, v_seat) || jsonb_build_object('token', v_token);
end $$;

/* Войти по коду или приглашению. Уже за этим столом — вернёт своё место. */
create function public.durak_join(p_id text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.durak_me(); r private.rooms; v_seat integer;
begin
  select * into r from private.rooms where id = upper(btrim(p_id)) and game = 'durak' and updated_at > now() - interval '6 hours' for update;
  if r.id is null or r.status = 'closed' or r.status = 'waiting' and r.wait_until < now() then raise exception 'Комната % не найдена или уже закрыта', upper(left(btrim(coalesce(p_id, '')), 8)); end if;
  v_seat := array_position(r.pids, v_me) - 1;
  if v_seat is not null then v_seat := private.durak_seat(r, r.tokens[v_seat + 1]); return private.durak_view(r, v_seat) || jsonb_build_object('token', r.tokens[v_seat + 1]); end if;
  if r.status <> 'waiting' or cardinality(r.tokens) >= (r.state ->> 'size')::integer then raise exception 'В комнате уже идёт игра'; end if;
  return private.durak_sit(r, v_me);
end $$;

/* Быстрая игра: открытый стол, хозяин которого на сайте. Нет такого — null. */
create function public.durak_quick() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.durak_me(); r private.rooms;
begin
  perform pg_advisory_xact_lock(hashtext('quick:durak'));
  select q.* into r from private.rooms q join private.online o on o.player_id = q.pids[1]
  where q.game = 'durak' and q.status = 'waiting' and q.is_open and q.created_at > now() - interval '30 minutes' and not q.pids @> array[v_me]
    and (q.wait_until is null or q.wait_until > now()) and cardinality(q.pids) < (q.state ->> 'size')::integer and private.is_online(o.seen_at)
  order by q.created_at limit 1 for update of q skip locked;
  if r.id is null then return null; end if;
  return private.durak_sit(r, v_me);
end $$;

create function public.durak_start(p_id text, p_token uuid, p_bots boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.durak_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.durak_seat(r, p_token);
begin
  if r.status = 'closed' then raise exception 'Комната уже закрыта'; end if;
  if r.status <> 'waiting' then return private.durak_view(r, v_seat); end if;
  if v_seat <> 0 then raise exception 'Начать может только хозяин стола'; end if;
  if cardinality(r.pids) < 2 then raise exception 'Нужен хотя бы ещё один игрок'; end if;
  return private.durak_view(private.durak_open_table(r, coalesce(p_bots, false)), v_seat);
end $$;

/* Ход. p_ver — версия, которую видел игрок: если комната уже другая, вернёт её с пометкой stale, а хода не будет. */
create function public.durak_move(p_id text, p_token uuid, p_ver integer, p_a text, p_c integer default null, p_i integer default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.durak_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.durak_seat(r, p_token); s jsonb := r.state; f jsonb;
begin
  if p_ver is distinct from r.ver then return private.durak_view(r, v_seat) || '{"stale":true}'; end if;
  if r.status <> 'playing' then raise exception 'Партия сейчас не идёт'; end if;
  if r.turn <> v_seat then raise exception 'Сейчас не ваш ход'; end if;
  f := private.durak_apply(private.durak_full(r), v_seat, p_a, p_c, p_i);
  if f is null then raise exception 'Так пойти нельзя'; end if;
  s := jsonb_set(jsonb_set(s, array['miss', v_seat::text], '0'), array['away', v_seat::text], 'false');
  r := private.durak_save(r, f, s, jsonb_build_object('by', v_seat, 'move', jsonb_build_object('a', p_a, 'c', case when p_a in ('put', 'beat', 'move') then p_c end, 'i', case when p_a = 'beat' then p_i end, 'auto', false), 'at', private.ms(now())));
  return private.durak_view(r, v_seat);
end $$;

/* Время вышло или ходит компьютер: сделать один ход. Просить может любой за столом; раньше срока ничего не меняет. */
create function public.durak_tick(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.durak_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.durak_seat(r, p_token); s jsonb := r.state; f jsonb; m jsonb; v_auto boolean; v_miss integer;
begin
  if r.status <> 'playing' then return private.durak_view(r, v_seat); end if;
  v_auto := private.durak_is_auto(s, r.turn);
  if private.ms(now()) < (s ->> 'dl')::bigint + (case when v_auto then 0 else 1000 end) then return private.durak_view(r, v_seat); end if;
  if not v_auto then
    v_miss := (s -> 'miss' ->> r.turn)::integer + 1; s := jsonb_set(s, array['miss', r.turn::text], to_jsonb(v_miss));
    if v_miss >= 2 then s := jsonb_set(s, array['away', r.turn::text], 'true'); end if;
  end if;
  f := private.durak_full(r); m := private.durak_auto(f, r.turn); f := private.durak_apply(f, r.turn, m ->> 'a', (m ->> 'c')::integer, (m ->> 'i')::integer);
  r := private.durak_save(r, f, s, jsonb_build_object('by', r.turn, 'move', jsonb_build_object('a', m -> 'a', 'c', m -> 'c', 'i', m -> 'i', 'auto', true), 'at', private.ms(now())));
  return private.durak_view(r, v_seat);
end $$;

/* «Я вернулся»: дальше хожу сам. */
create function public.durak_back(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.durak_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.durak_seat(r, p_token); s jsonb := r.state;
begin
  if r.status <> 'playing' or not (s -> 'away' ->> v_seat)::boolean then return private.durak_view(r, v_seat); end if;
  s := jsonb_set(jsonb_set(s, array['miss', v_seat::text], '0'), array['away', v_seat::text], 'false');
  if r.turn = v_seat then s := s || jsonb_build_object('dl', private.ms(now()) + 30000); end if;
  perform set_config('kuapp.durak', 'on', true);
  update private.rooms set state = s, ver = ver + 1, updated_at = now() where id = r.id returning * into r;
  perform set_config('kuapp.durak', '', true);
  perform private.room_notify(r);
  return private.durak_view(r, v_seat);
end $$;

/* Комната и своя рука. Без кода — моя незаконченная партия вместе с пропуском в неё; нет такой — null. */
create function public.durak_state(p_id text default null, p_token uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.durak_me(); r private.rooms; v_seat integer;
begin
  if p_id is null then
    select q.* into r from private.rooms q where q.pids @> array[v_me] and q.game = 'durak' and q.status = 'playing' and q.updated_at > now() - interval '10 minutes'
      and array_position(q.pids, v_me) - 1 = any (private.durak_here(q.state)) order by q.updated_at desc limit 1;
    if r.id is null then return null; end if;
    v_seat := array_position(r.pids, v_me) - 1;
    return private.durak_view(r, v_seat) || jsonb_build_object('token', r.tokens[v_seat + 1]);
  end if;
  select * into r from private.rooms where id = upper(btrim(p_id)) and updated_at > now() - interval '6 hours';
  if r.id is null then raise exception 'Комната не найдена или истекла'; end if;
  return private.durak_view(r, private.durak_seat(r, p_token));
end $$;

/* Ещё партия. Раздаём, когда согласны все, кто остался за столом; места вышедших занимает компьютер. */
create function public.durak_again(p_id text, p_token uuid, p_round integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.durak_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.durak_seat(r, p_token); s jsonb := r.state; v_names text[]; v_bot boolean[]; n integer;
begin
  if r.status = 'closed' or r.status = 'finished' and cardinality(private.durak_here(s)) < 2 then raise exception 'Все вышли'; end if;
  if r.status <> 'finished' or p_round is distinct from r.round then return private.durak_view(r, v_seat); end if;
  s := jsonb_set(s, array['again', v_seat::text], 'true');
  if (select bool_and((s -> 'again' ->> x)::boolean) from unnest(private.durak_here(s)) x) then
    n := (s ->> 'n')::integer; v_bot := array(select not x = any (private.durak_here(s)) from generate_series(0, n - 1) x order by x);
    v_names := array(select case when (s -> 'left' ->> x)::boolean then '' else s -> 'names' ->> x end from generate_series(0, n - 1) x order by x);
    for x in 1..n loop if v_names[x] = '' then v_names[x] := private.durak_bot_name(v_names); end if; end loop;
    r := private.durak_begin(r, r.round + 1, v_names, v_bot);
  elsif s is distinct from r.state then
    perform set_config('kuapp.durak', 'on', true);
    update private.rooms set state = s, ver = ver + 1, updated_at = now() where id = r.id returning * into r;
    perform set_config('kuapp.durak', '', true);
    perform private.room_notify(r);
  end if;
  return private.durak_view(r, v_seat);
end $$;

-- Название игры в сообщениях Telegram: прежний список и «Дурак»
create or replace function private.tg_title(p_app text) returns text
language sql immutable set search_path = ''
as $$ select case p_app when 'diary' then 'Мой дневник' when 'finance' then 'Мой учёт' when 'tictac' then 'Крестики-нолики' when 'reversi' then 'Реверси' when 'billiard' then 'Русский бильярд'
  when 'sudoku' then 'Судоку' when 'wallrush' then 'Wall Rush' when 'battleship' then 'Морской бой' when 'net' then 'Игры по сети'
  when 'flapball' then 'Флаппи мячик' when 'onefill' then 'Заполнять блоки' when 'sand' then 'Сыпучий песок' when 'tower' then 'Башня' when 'escape' then 'Побег'
  when 'colorfill' then 'Многоцветное заполнение' when 'ballrun' then 'Бег шара' when 'arrows' then 'Указатели' when 'helix' then 'Прыгучий мячик' when 'paintmaze' then 'Закрась лабиринт'
  when 'woodblock' then 'Деревянные блоки' when 'checkers' then 'Шашки' when 'dots' then 'Точки и коробочки' when 'durak' then 'Дурак' else 'KuApp' end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.proname like 'durak\_%' loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
  end loop;
end $$;
-- играть по сети можно только с аккаунтом, как и в других играх
grant execute on function public.durak_join(text), public.durak_quick(), public.durak_start(text, uuid, boolean), public.durak_move(text, uuid, integer, text, integer, integer), public.durak_tick(text, uuid),
  public.durak_back(text, uuid), public.durak_state(text, uuid), public.durak_again(text, uuid, integer) to authenticated;
