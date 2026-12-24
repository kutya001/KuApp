-- KuApp · комнаты сетевой игры (крестики-нолики, реверси, бильярд, судоку, осада стен).
-- Место в комнате подтверждает токен, выданный при создании или входе. Таблица закрыта: только функции room_*.

create table private.rooms (
  id         text primary key,
  game       text not null,
  status     text not null default 'waiting' check (status in ('waiting', 'playing', 'finished', 'closed')),
  names      text[] not null,
  tokens     uuid[] not null,
  turn       smallint not null default 0,
  ver        integer not null default 1,
  round      integer not null default 1,
  state      jsonb,
  meta       jsonb,
  last_move  jsonb,
  left_by    smallint not null default -1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rooms_open_idx on private.rooms (game, created_at desc) where status = 'waiting';
create index rooms_updated_idx on private.rooms (updated_at);
alter table private.rooms enable row level security;

create function private.ms(p timestamptz) returns bigint
language sql immutable set search_path = '' as $$ select floor(extract(epoch from p) * 1000)::bigint $$;

create function private.room_json(r private.rooms, p_seat integer) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'game', r.game, 'status', r.status, 'players', to_jsonb(r.names), 'seat', p_seat,
    'turn', r.turn, 'ver', r.ver, 'round', r.round, 'state', r.state, 'meta', r.meta, 'lastMove', r.last_move,
    'leftBy', r.left_by, 'created', private.ms(r.created_at), 'updated', private.ms(r.updated_at), 'now', private.ms(now()))
$$;

create function private.room_seat(r private.rooms, p_token uuid) returns integer
language sql immutable set search_path = '' as $$ select coalesce(array_position(r.tokens, p_token), 0) - 1 $$;

-- Комната для изменения: строка заблокирована до конца запроса.
create function private.room_lock(p_id text) returns private.rooms
language plpgsql set search_path = ''
as $$
declare r private.rooms;
begin
  select * into r from private.rooms where id = upper(btrim(p_id)) and updated_at > now() - interval '6 hours' for update;
  if r.id is null then raise exception 'Комната не найдена или истекла'; end if;
  return r;
end $$;

create function private.room_check_state(p_state jsonb) returns void
language plpgsql immutable set search_path = ''
as $$ begin if octet_length(coalesce(p_state, 'null'::jsonb)::text) > 60000 then raise exception 'Состояние слишком большое'; end if; end $$;

-- Сигнал сопернику «есть новая версия». Само состояние не рассылается: клиент забирает его через room_get.
-- Если Realtime недоступен, игра продолжает работать на опросе.
create function private.room_notify(p_id text, p_ver integer) returns void
language plpgsql set search_path = ''
as $$
begin
  perform realtime.send(jsonb_build_object('ver', p_ver), 'changed', 'room:' || p_id, false);
exception when others then null;
end $$;

create function public.room_create(p_game text, p_player text, p_state jsonb, p_meta jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_token uuid := gen_random_uuid(); v_name text := coalesce(nullif(left(btrim(p_player), 32), ''), 'Игрок');
begin
  perform private.require_player();
  if p_game is null or p_game !~ '^[a-z0-9_]{1,24}$' then raise exception 'Некорректный идентификатор игры'; end if;
  perform private.room_check_state(p_state);
  if octet_length(coalesce(p_meta, 'null'::jsonb)::text) > 4000 then raise exception 'Состояние слишком большое'; end if;
  delete from private.rooms where updated_at < now() - interval '6 hours';
  for i in 1..20 loop
    insert into private.rooms (id, game, names, tokens, state, meta)
    values (private.random_code(4), p_game, array[v_name], array[v_token], p_state, p_meta)
    on conflict do nothing returning * into r;
    if r.id is not null then return private.room_json(r, 0) || jsonb_build_object('token', v_token); end if;
  end loop;
  raise exception 'Не удалось создать код комнаты, попробуйте ещё раз';
end $$;

create function public.room_join(p_id text, p_player text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_token uuid := gen_random_uuid(); v_name text := coalesce(nullif(left(btrim(p_player), 32), ''), 'Игрок');
begin
  perform private.require_player();
  select * into r from private.rooms where id = upper(btrim(p_id)) and updated_at > now() - interval '6 hours' for update;
  if r.id is null then raise exception 'Комната % не найдена или уже закрыта', upper(left(btrim(coalesce(p_id, '')), 8)); end if;
  if r.status <> 'waiting' or cardinality(r.tokens) >= 2 then raise exception 'В комнате уже идёт игра'; end if;
  if r.names[1] = v_name then v_name := v_name || ' (2)'; end if;
  update private.rooms set names = names || v_name, tokens = tokens || v_token, status = 'playing', ver = ver + 1, updated_at = now()
  where id = r.id returning * into r;
  perform private.room_notify(r.id, r.ver);
  return private.room_json(r, 1) || jsonb_build_object('token', v_token);
end $$;

create function public.room_get(p_id text, p_ver integer default null, p_token uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare r private.rooms;
begin
  select * into r from private.rooms where id = upper(btrim(p_id)) and updated_at > now() - interval '6 hours';
  if r.id is null then raise exception 'Комната не найдена или истекла'; end if;
  if p_ver = r.ver then
    return jsonb_build_object('unchanged', true, 'ver', r.ver, 'status', r.status, 'now', private.ms(now()));
  end if;
  return private.room_json(r, private.room_seat(r, p_token));
end $$;

create function public.room_move(p_id text, p_token uuid, p_ver integer, p_state jsonb, p_turn integer, p_move jsonb default null, p_finished boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms := private.room_lock(p_id); v_seat integer := private.room_seat(r, p_token);
begin
  perform private.room_check_state(p_state);
  perform private.room_check_state(p_move);
  if v_seat < 0 then raise exception 'Вы не участник этой комнаты'; end if;
  if r.status <> 'playing' then raise exception 'Игра не идёт (%)', r.status; end if;
  if r.turn <> v_seat then raise exception 'Сейчас не ваш ход'; end if;
  if p_ver is not null and p_ver <> r.ver then return private.room_json(r, v_seat) || '{"stale":true}'; end if;
  update private.rooms set state = p_state, turn = case when p_turn = 1 then 1 else 0 end,
    last_move = jsonb_build_object('by', v_seat, 'move', p_move, 'at', private.ms(now())),
    status = case when p_finished then 'finished' else status end, ver = ver + 1, updated_at = now()
  where id = r.id returning * into r;
  perform private.room_notify(r.id, r.ver);
  return private.room_json(r, v_seat);
end $$;

-- Идемпотентно: если партия p_round уже закончена другим игроком, вернёт текущую комнату.
create function public.room_reset(p_id text, p_token uuid, p_state jsonb, p_round integer default null, p_turn integer default 0) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms := private.room_lock(p_id); v_seat integer := private.room_seat(r, p_token);
begin
  perform private.room_check_state(p_state);
  if v_seat < 0 then raise exception 'Вы не участник этой комнаты'; end if;
  if r.status = 'closed' then raise exception 'Соперник покинул комнату'; end if;
  if cardinality(r.tokens) < 2 then raise exception 'Соперник ещё не присоединился'; end if;
  if r.round <> coalesce(p_round, r.round) then return private.room_json(r, v_seat); end if;
  update private.rooms set round = round + 1, state = p_state, turn = case when p_turn = 1 then 1 else 0 end,
    status = 'playing', last_move = null, ver = ver + 1, updated_at = now()
  where id = r.id returning * into r;
  perform private.room_notify(r.id, r.ver);
  return private.room_json(r, v_seat);
end $$;

create function public.room_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_seat integer;
begin
  select * into r from private.rooms where id = upper(btrim(p_id)) for update;
  if r.id is null then return '{"closed":true}'; end if;
  v_seat := private.room_seat(r, p_token);
  if v_seat < 0 then raise exception 'Вы не участник этой комнаты'; end if;
  update private.rooms set status = 'closed', left_by = v_seat, ver = ver + 1, updated_at = now() where id = r.id returning * into r;
  perform private.room_notify(r.id, r.ver);
  return private.room_json(r, v_seat);
end $$;

create function public.room_list(p_game text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('now', private.ms(now()), 'rooms', coalesce(jsonb_agg(
    jsonb_build_object('id', t.id, 'host', t.names[1], 'created', private.ms(t.created_at), 'meta', t.meta) order by t.created_at desc), '[]'))
  from (select * from private.rooms where game = p_game and status = 'waiting' and created_at > now() - interval '30 minutes'
        order by created_at desc limit 50) t
$$;

grant execute on function public.room_create(text, text, jsonb, jsonb), public.room_join(text, text) to authenticated;
grant execute on function public.room_get(text, integer, uuid), public.room_move(text, uuid, integer, jsonb, integer, jsonb, boolean),
  public.room_reset(text, uuid, jsonb, integer, integer), public.room_leave(text, uuid), public.room_list(text) to anon, authenticated;
