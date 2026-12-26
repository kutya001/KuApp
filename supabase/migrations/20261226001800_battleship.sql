/* «Морской бой» по сети. Комнаты общие (private.rooms), но партию ведёт только сервер:
 *   · расстановки лежат в закрытой private.battle_fleets, в комнате — лишь то, что видно обоим;
 *   · выстрел проверяет battle_shoot: очередь, клетка, время; сам отмечает попадания и считает итог;
 *   · обычные room_move и room_reset для этой игры отклоняет триггер, начальное состояние тоже ставит он.
 * Состояние комнаты: ph — place | play | over; m[место] — отметки на поле игрока (0 нет, 1 мимо, 2 попал, 3 пусто вокруг потопленного);
 *   sunk[место] — потопленные корабли; dl — до какого времени ждём (мс); skip — пропуски подряд; fleets — обе расстановки, только после конца. */

create table private.battle_fleets (
  room_id  text not null references private.rooms (id) on delete cascade,
  round    integer not null,
  seat     smallint not null check (seat in (0, 1)),
  fleet    jsonb not null,
  shots    smallint[] not null default '{}',             -- выстрелы по этому флоту по порядку: y * 10 + x
  primary key (room_id, round, seat)
);
alter table private.battle_fleets enable row level security;      -- без политик: только функции ниже
revoke all on private.battle_fleets from public, anon, authenticated;

create function private.battle_new(p_first integer, p_wait boolean) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('ph', 'place', 'ready', '[false,false]'::jsonb, 'm', jsonb_build_array(repeat('0', 100), repeat('0', 100)), 'sunk', '[[],[]]'::jsonb,
    'skip', '[0,0]'::jsonb, 'shots', '[0,0]'::jsonb, 'good', '[0,0]'::jsonb, 'again', '[false,false]'::jsonb, 'first', p_first,
    'dl', case when p_wait then private.ms(now() + interval '90 seconds') end, 'win', null, 'why', '', 'fleets', null)
$$;

create function private.battle_cells(s jsonb) returns integer[]
language sql immutable set search_path = ''
as $$
  select array_agg(((s ->> 'y')::integer + case when (s ->> 'v')::boolean then k else 0 end) * 10 + (s ->> 'x')::integer + case when (s ->> 'v')::boolean then 0 else k end order by k)
  from generate_series(0, (s ->> 'l')::integer - 1) k
$$;
-- Клетки и всё вокруг них в пределах поля
create function private.battle_around(p_cells integer[]) returns integer[]
language sql immutable set search_path = ''
as $$
  select array_agg(distinct (c / 10 + dy) * 10 + c % 10 + dx) from unnest(p_cells) c, generate_series(-1, 1) dx, generate_series(-1, 1) dy
  where c / 10 + dy between 0 and 9 and c % 10 + dx between 0 and 9
$$;

-- Проверить расстановку: 1×4, 2×3, 3×2, 4×1, всё на поле, корабли не касаются даже углами. Возвращает только нужные поля
create function private.battle_check(p jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare s jsonb; v_out jsonb := '[]'; v_busy integer[] := '{}'; v_cells integer[]; v_l integer[] := '{}'; x integer; y integer; l integer; v boolean;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) <> 10 then raise exception 'Нужно расставить все десять кораблей'; end if;
  for s in select e from jsonb_array_elements(p) e loop
    if jsonb_typeof(s) <> 'object' or coalesce(s ->> 'x', '') !~ '^[0-9]$' or coalesce(s ->> 'y', '') !~ '^[0-9]$' or coalesce(s ->> 'l', '') !~ '^[1-4]$'
      or coalesce(jsonb_typeof(s -> 'v'), '') <> 'boolean' then raise exception 'Расстановка неверна'; end if;
    x := (s ->> 'x')::integer; y := (s ->> 'y')::integer; l := (s ->> 'l')::integer; v := (s ->> 'v')::boolean and l > 1;
    if (case when v then y else x end) + l > 10 then raise exception 'Корабль выходит за край поля'; end if;
    s := jsonb_build_object('x', x, 'y', y, 'l', l, 'v', v); v_cells := private.battle_cells(s);
    if v_cells && v_busy then raise exception 'Корабли не должны касаться друг друга'; end if;
    v_busy := v_busy || private.battle_around(v_cells); v_l := v_l || l; v_out := v_out || s;
  end loop;
  if (select array_agg(q order by q) from unnest(v_l) q) <> array[1, 1, 1, 1, 2, 2, 2, 3, 3, 4] then raise exception 'Состав флота неверный'; end if;
  return v_out;
end $$;

create function private.battle_random() returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare v_out jsonb; v_busy integer[]; s jsonb; n integer;
begin
  loop
    v_out := '[]'; v_busy := '{}';
    foreach n in array array[4, 3, 3, 2, 2, 2, 1, 1, 1, 1] loop
      select q into s from (select jsonb_build_object('x', x, 'y', y, 'l', n, 'v', v) as q from generate_series(0, 9) x, generate_series(0, 9) y, (values (false), (true)) t (v)
        where (n > 1 or not v) and case when v then y else x end + n <= 10) t where not private.battle_cells(q) && v_busy order by random() limit 1;
      exit when not found;
      v_out := v_out || s; v_busy := v_busy || private.battle_around(private.battle_cells(s));
    end loop;
    if jsonb_array_length(v_out) = 10 then return v_out; end if;
  end loop;
end $$;

-- Партия окончена: теперь можно показать обе расстановки
create function private.battle_over(r private.rooms, s jsonb, p_winner integer, p_why text) returns jsonb
language sql stable set search_path = ''
as $$
  select s || jsonb_build_object('ph', 'over', 'win', p_winner, 'why', p_why, 'dl', null,
    'fleets', (select jsonb_agg(f.fleet order by f.seat) from private.battle_fleets f where f.room_id = r.id and f.round = r.round))
$$;
-- Засчитать итог. Если у кого-то нет аккаунта, партия сыграна, но опыта нет
create function private.battle_count(r private.rooms, p_winner integer) returns void
language plpgsql volatile set search_path = ''
as $$
begin
  if (select count(*) from public.players where id = any (r.pids)) = 2 then perform private.count_match(r.game, r.pids, p_winner); end if;
end $$;

/* Сторож комнат. Функции боя ставят метку kuapp.battle на время своей записи; всё остальное, что меняет комнату «Морского боя»,
 * проходит здесь: вход соперника запускает часы, уход из начатого боя — поражение, чужое состояние не принимается. */
create function private.battle_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- «battleship2» или «battleship_x» считались бы той же игрой, но без проверок сервера
  if tg_op = 'INSERT' and new.game <> 'battleship' then raise exception 'Нет такой игры'; end if;
  if tg_op = 'INSERT' then new.state := private.battle_new(floor(random() * 2)::integer, false); new.turn := 0; return new; end if;
  if current_setting('kuapp.battle', true) = 'on' then return new; end if;
  if new.status = 'closed' then
    new.state := old.state; new.turn := old.turn;
    if old.status = 'playing' and old.state ->> 'ph' = 'play' and new.left_by in (0, 1) then
      new.state := private.battle_over(old, old.state, 1 - new.left_by, 'leave'); new.done := old.round; new.counted := old.round;
      perform private.battle_count(old, 1 - new.left_by);
    end if;
  elsif new.round <> old.round or new.state is distinct from old.state or new.turn <> old.turn or new.last_move is distinct from old.last_move or new.done <> old.done or new.counted <> old.counted then
    raise exception 'В «Морском бое» партию ведёт сервер';
  elsif cardinality(new.tokens) > cardinality(old.tokens) then
    new.state := private.battle_new((old.state ->> 'first')::integer, true);
  end if;
  return new;
end $$;
create trigger battle_guard_new before insert on private.rooms for each row when (new.game like 'battleship%') execute function private.battle_guard();
create trigger battle_guard_set before update on private.rooms for each row when (old.game = 'battleship') execute function private.battle_guard();

create function private.battle_save(r private.rooms, s jsonb, p_turn integer, p_last jsonb default null) returns private.rooms
language plpgsql volatile set search_path = ''
as $$
declare v_over boolean := s ->> 'ph' = 'over'; v_was integer := r.counted;
begin
  perform set_config('kuapp.battle', 'on', true);
  update private.rooms set state = s, turn = p_turn, last_move = coalesce(p_last, last_move), ver = ver + 1, updated_at = now(),
    status = case when v_over then 'finished' else status end, done = case when v_over then round else done end, counted = case when v_over then round else counted end
  where id = r.id returning * into r;
  perform set_config('kuapp.battle', '', true);
  if v_over and v_was < r.round then perform private.battle_count(r, (s ->> 'win')::integer); end if;
  perform private.room_notify(r);
  return r;
end $$;

create function private.battle_start(s jsonb) returns jsonb
language sql stable set search_path = ''
as $$ select s || jsonb_build_object('ph', 'play', 'ready', '[true,true]'::jsonb, 'dl', private.ms(now() + interval '30 seconds')) $$;

-- Время вышло? Недостающие расстановки — случайные, пропущенный ход — сопернику, третий пропуск подряд — поражение. Секунда — на дорогу
create function private.battle_tick(r private.rooms) returns private.rooms
language plpgsql volatile set search_path = ''
as $$
declare s jsonb := r.state; v_skip integer;
begin
  if r.status <> 'playing' or s ->> 'dl' is null or private.ms(now()) < (s ->> 'dl')::bigint + 1000 then return r; end if;
  if s ->> 'ph' = 'place' then
    insert into private.battle_fleets (room_id, round, seat, fleet) select r.id, r.round, x, private.battle_random() from generate_series(0, 1) x
    where not (s -> 'ready' ->> x)::boolean on conflict do nothing;
    return private.battle_save(r, private.battle_start(s), (s ->> 'first')::integer);
  end if;
  v_skip := (s -> 'skip' ->> r.turn)::integer + 1;
  s := jsonb_set(s, array['skip', r.turn::text], to_jsonb(v_skip));
  if v_skip >= 3 then return private.battle_save(r, private.battle_over(r, s, 1 - r.turn, 'skip'), r.turn); end if;
  return private.battle_save(r, s || jsonb_build_object('dl', private.ms(now() + interval '30 seconds')), 1 - r.turn,
    jsonb_build_object('by', r.turn, 'move', '{"skip":true}'::jsonb, 'at', private.ms(now())));
end $$;

-- Ответ игроку: комната и его собственный флот
create function private.battle_view(r private.rooms, p_seat integer) returns jsonb
language sql stable set search_path = ''
as $$
  select private.room_json(r, p_seat) || jsonb_build_object('fleet', (select f.fleet from private.battle_fleets f where f.room_id = r.id and f.round = r.round and f.seat = p_seat))
$$;
create function private.battle_seat(r private.rooms, p_token uuid) returns integer
language plpgsql stable set search_path = ''
as $$
declare v_seat integer := private.room_seat(r, p_token);
begin
  if r.game <> 'battleship' or v_seat < 0 then raise exception 'Вы не участник этой комнаты'; end if;
  return v_seat;
end $$;
create function private.battle_me() returns text
language plpgsql stable set search_path = ''
as $$ declare v_me text := private.require_player(); begin perform private.require_app(v_me, 'battleship'); return v_me; end $$;

/* Готов к бою. Повтор после обрыва связи ничего не меняет: действует первая принятая расстановка. */
create function public.battle_place(p_id text, p_token uuid, p_round integer, p_fleet jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.battle_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.battle_seat(r, p_token); s jsonb;
begin
  r := private.battle_tick(r); s := r.state;
  if r.status = 'waiting' then raise exception 'Соперник ещё не присоединился'; end if;
  if r.status <> 'playing' or s ->> 'ph' <> 'place' or p_round is distinct from r.round or (s -> 'ready' ->> v_seat)::boolean then return private.battle_view(r, v_seat); end if;
  insert into private.battle_fleets (room_id, round, seat, fleet) values (r.id, r.round, v_seat, private.battle_check(p_fleet));
  s := jsonb_set(s, array['ready', v_seat::text], 'true');
  if (s -> 'ready' ->> (1 - v_seat))::boolean then r := private.battle_save(r, private.battle_start(s), (s ->> 'first')::integer); else r := private.battle_save(r, s, r.turn); end if;
  return private.battle_view(r, v_seat);
end $$;

/* Выстрел. p_ver — версия, которую видел игрок: если комната уже другая, вернёт её с пометкой stale, а выстрела не будет. */
create function public.battle_shoot(p_id text, p_token uuid, p_ver integer, p_x integer, p_y integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.battle_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.battle_seat(r, p_token); v_foe integer := 1 - v_seat;
  s jsonb; m text; v_ship jsonb; v_cells integer[]; i integer; c integer; v_res text := 'miss'; v_shots integer;
begin
  r := private.battle_tick(r); s := r.state;
  if p_ver is distinct from r.ver then return private.battle_view(r, v_seat) || '{"stale":true}'; end if;
  if r.status <> 'playing' or s ->> 'ph' <> 'play' then raise exception 'Бой сейчас не идёт'; end if;
  if r.turn <> v_seat then raise exception 'Сейчас не ваш ход'; end if;
  if p_x is null or p_y is null or p_x not between 0 and 9 or p_y not between 0 and 9 then raise exception 'Такой клетки нет'; end if;
  i := p_y * 10 + p_x; m := s -> 'm' ->> v_foe;
  if substr(m, i + 1, 1) <> '0' then raise exception 'Сюда уже стреляли'; end if;
  update private.battle_fleets set shots = shots || i::smallint where room_id = r.id and round = r.round and seat = v_foe returning cardinality(shots) into v_shots;
  select e into v_ship from private.battle_fleets f, jsonb_array_elements(f.fleet) e
  where f.room_id = r.id and f.round = r.round and f.seat = v_foe and i = any (private.battle_cells(e));
  m := overlay(m placing case when v_ship is null then '1' else '2' end from i + 1 for 1);
  if v_ship is not null then
    v_res := 'hit'; v_cells := private.battle_cells(v_ship);
    if (select bool_and(substr(m, q + 1, 1) = '2') from unnest(v_cells) q) then
      v_res := 'sunk';
      foreach c in array private.battle_around(v_cells) loop if substr(m, c + 1, 1) = '0' then m := overlay(m placing '3' from c + 1 for 1); end if; end loop;
      s := jsonb_set(s, array['sunk', v_foe::text], (s -> 'sunk' -> v_foe) || v_ship);
    end if;
    s := jsonb_set(s, array['good', v_seat::text], to_jsonb((s -> 'good' ->> v_seat)::integer + 1));
  end if;
  s := jsonb_set(jsonb_set(jsonb_set(s, array['m', v_foe::text], to_jsonb(m)), array['skip', v_seat::text], '0'), array['shots', v_seat::text], to_jsonb(v_shots));
  if jsonb_array_length(s -> 'sunk' -> v_foe) = 10 then s := private.battle_over(r, s, v_seat, '');
  else s := s || jsonb_build_object('dl', private.ms(now() + interval '30 seconds')); end if;
  r := private.battle_save(r, s, case when v_res = 'miss' then v_foe else v_seat end,
    jsonb_build_object('by', v_seat, 'move', jsonb_build_object('x', p_x, 'y', p_y, 'r', v_res), 'at', private.ms(now())));
  return private.battle_view(r, v_seat);
end $$;

/* Соперник молчит дольше положенного (или я сам): проверить время. Раньше срока ничего не меняет. */
create function public.battle_claim(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.battle_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.battle_seat(r, p_token);
begin
  return private.battle_view(private.battle_tick(r), v_seat);
end $$;

/* Комната и свой флот. Без кода — моя незаконченная партия (после обрыва или перезапуска) вместе с пропуском в неё; нет такой — null. */
create function public.battle_state(p_id text default null, p_token uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.battle_me(); r private.rooms; v_seat integer;
begin
  if p_id is null then
    select * into r from private.rooms where pids @> array[v_me] and game = 'battleship' and status = 'playing' and updated_at > now() - interval '10 minutes' order by updated_at desc limit 1;
    if r.id is null then return null; end if;
    v_seat := array_position(r.pids, v_me) - 1;
    return private.battle_view(r, v_seat) || jsonb_build_object('token', r.tokens[v_seat + 1]);
  end if;
  select * into r from private.rooms where id = upper(btrim(p_id)) and updated_at > now() - interval '6 hours';
  if r.id is null then raise exception 'Комната не найдена или истекла'; end if;
  return private.battle_view(r, private.battle_seat(r, p_token));
end $$;

/* Ещё партия. Новый раунд начнётся, когда согласятся оба: иначе отошедший от телефона проиграл бы по времени. */
create function public.battle_again(p_id text, p_token uuid, p_round integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.battle_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.battle_seat(r, p_token); s jsonb := r.state; v_new boolean;
begin
  if r.status = 'closed' then raise exception 'Соперник покинул комнату'; end if;
  if r.status <> 'finished' or p_round is distinct from r.round then return private.battle_view(r, v_seat); end if;
  s := jsonb_set(s, array['again', v_seat::text], 'true'); v_new := (s -> 'again' ->> (1 - v_seat))::boolean;
  if v_new then s := private.battle_new(1 - (s ->> 'first')::integer, true); delete from private.battle_fleets where room_id = r.id; end if;
  perform set_config('kuapp.battle', 'on', true);
  update private.rooms set state = s, round = round + v_new::integer, status = case when v_new then 'playing' else status end, last_move = case when v_new then null else last_move end,
    ver = ver + 1, updated_at = now() where id = r.id returning * into r;
  perform set_config('kuapp.battle', '', true);
  perform private.room_notify(r);
  return private.battle_view(r, v_seat);
end $$;

revoke all on function private.battle_new(integer, boolean), private.battle_cells(jsonb), private.battle_around(integer[]), private.battle_check(jsonb), private.battle_random(),
  private.battle_over(private.rooms, jsonb, integer, text), private.battle_count(private.rooms, integer), private.battle_guard(), private.battle_save(private.rooms, jsonb, integer, jsonb),
  private.battle_start(jsonb), private.battle_tick(private.rooms), private.battle_view(private.rooms, integer), private.battle_seat(private.rooms, uuid), private.battle_me(),
  public.battle_place(text, uuid, integer, jsonb), public.battle_shoot(text, uuid, integer, integer, integer), public.battle_claim(text, uuid),
  public.battle_state(text, uuid), public.battle_again(text, uuid, integer) from public, anon, authenticated;
-- играть по сети можно только с аккаунтом, как и в других играх
grant execute on function public.battle_place(text, uuid, integer, jsonb), public.battle_shoot(text, uuid, integer, integer, integer), public.battle_claim(text, uuid),
  public.battle_state(text, uuid), public.battle_again(text, uuid, integer) to authenticated;
