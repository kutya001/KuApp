-- KuApp · игра между игроками: кто на сайте, приглашения, быстрая игра, итоги партий.
--
-- Скорость
--   · Ход приходит сопернику вместе с состоянием через закрытый канал Realtime «room:<код>» — второго запроса нет.
--   · Приглашение приходит в личный канал «player:<ID>». Подписаться может только участник, писать в каналы — только база.
--   · «На сайте» — одна короткая запись в минуту на игрока; тяжёлые списки запрашиваются, только пока открыт раздел.

-- ───────────────────────── Кто на сайте ─────────────────────────

create unlogged table private.online (                  -- после сбоя сервера заполнится заново за минуту
  player_id text primary key references public.players (id) on delete cascade,
  app_id    text not null default '' check (char_length(app_id) <= 64),
  seen_at   timestamptz not null default now()
) with (fillfactor = 70);
create index online_seen_idx on private.online (seen_at desc);
alter table private.online enable row level security;

create function private.is_online(p_seen timestamptz) returns boolean
language sql stable set search_path = '' as $$ select coalesce(p_seen > now() - interval '110 seconds', false) $$;

-- ───────────────────────── Комнаты: игроки и итоги ─────────────────────────

alter table private.rooms
  add column pids     text[] not null default '{}',      -- игроки по местам
  add column is_open  boolean not null default true,     -- видна в списке и в быстрой игре
  add column done     integer not null default 0,        -- последний доигранный раунд
  add column counted  integer not null default 0,        -- последний раунд, попавший в итоги
  add column claims   smallint[] not null default '{null,null}';
create index rooms_pids_idx on private.rooms using gin (pids);

create table public.matches (
  id         bigint generated always as identity primary key,
  game       text not null,
  p1         text not null references public.players (id) on delete cascade,
  p2         text not null references public.players (id) on delete cascade,
  winner     smallint not null check (winner between -1 and 1),      -- −1 ничья, 0 — p1, 1 — p2
  created_at timestamptz not null default now()
);
create index matches_p1_idx on public.matches (p1, id desc);
create index matches_p2_idx on public.matches (p2, id desc);
create index matches_created_idx on public.matches (created_at);
create table public.game_stats (
  player_id text not null references public.players (id) on delete cascade,
  game      text not null,
  wins      integer not null default 0,
  losses    integer not null default 0,
  draws     integer not null default 0,
  primary key (player_id, game)
);
create index game_stats_wins_idx on public.game_stats (wins desc);

create table private.invites (
  id         uuid primary key default gen_random_uuid(),
  from_id    text not null references public.players (id) on delete cascade,
  to_id      text not null references public.players (id) on delete cascade,
  room_id    text not null references private.rooms (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (from_id, to_id)
);
create index invites_to_idx on private.invites (to_id, created_at desc);
create index invites_room_idx on private.invites (room_id);
alter table private.invites enable row level security;

alter table public.matches    enable row level security;
alter table public.game_stats enable row level security;
revoke all on public.matches, public.game_stats from anon, authenticated;
grant select on public.matches, public.game_stats to authenticated;
create policy matches_read on public.matches for select to authenticated
  using ((select private.current_player()) in (p1, p2) or (select private.is_admin()));
create policy game_stats_read on public.game_stats for select to authenticated
  using (player_id = (select private.current_player()) or (select private.is_admin()));

-- «tictac_u» → «tictac», «billiard2» → «billiard»: варианты одной игры считаются вместе
create function private.game_app(p_game text) returns text
language sql immutable set search_path = '' as $$ select regexp_replace(p_game, '(_.*|\d+)$', '') $$;

-- ───────────────────────── Каналы ─────────────────────────

create function private.can_listen(p_topic text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_topic like 'player:%' then substr(p_topic, 8) = private.current_player()
    when p_topic like 'room:%' then exists (select 1 from private.rooms r where r.id = substr(p_topic, 6) and private.current_player() = any (r.pids))
    else false end
$$;
grant execute on function private.can_listen(text) to authenticated;
create policy kuapp_listen on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select private.can_listen((select realtime.topic()))));

create function private.send(p_topic text, p_event text, p_payload jsonb) returns void
language plpgsql set search_path = ''
as $$
begin
  perform realtime.send(p_payload, p_event, p_topic, true);
exception when others then null;                        -- Realtime недоступен — игра продолжит работать на опросе
end $$;

drop function private.room_notify(text, integer);
create function private.room_notify(r private.rooms) returns void
language sql set search_path = ''
as $$ select private.send('room:' || r.id, 'changed', private.room_json(r, -1)) $$;

-- ───────────────────────── Комнаты ─────────────────────────

-- Имя берётся из профиля: назваться чужим именем нельзя. p_player оставлен для прежних версий игр.
create function private.room_name(p_id text) returns text
language sql stable set search_path = ''
as $$ select private.public_name(id, name, true) from public.players where id = p_id $$;

drop function public.room_create(text, text, jsonb, jsonb);
create function public.room_create(p_game text, p_player text default '', p_state jsonb default null, p_meta jsonb default null, p_open boolean default true) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_me text := private.require_player(); v_token uuid := gen_random_uuid();
begin
  if p_game is null or p_game !~ '^[a-z0-9_]{1,24}$' then raise exception 'Некорректный идентификатор игры'; end if;
  perform private.room_check_state(p_state);
  if octet_length(coalesce(p_meta, 'null'::jsonb)::text) > 4000 then raise exception 'Состояние слишком большое'; end if;
  delete from private.rooms where updated_at < now() - interval '6 hours';
  -- прошлая комната без соперника больше не нужна
  update private.rooms set status = 'closed', left_by = 0, ver = ver + 1 where pids @> array[v_me] and status = 'waiting';
  for i in 1..20 loop
    insert into private.rooms (id, game, names, tokens, pids, state, meta, is_open)
    values (private.random_code(4), p_game, array[private.room_name(v_me)], array[v_token], array[v_me], p_state, p_meta, coalesce(p_open, true))
    on conflict do nothing returning * into r;
    if r.id is not null then return private.room_json(r, 0) || jsonb_build_object('token', v_token); end if;
  end loop;
  raise exception 'Не удалось создать код комнаты, попробуйте ещё раз';
end $$;

create function private.room_enter(r private.rooms, p_me text) returns jsonb
language plpgsql set search_path = ''
as $$
declare v_token uuid := gen_random_uuid(); v_name text := private.room_name(p_me);
begin
  if r.names[1] = v_name then v_name := v_name || ' (2)'; end if;
  update private.rooms set names = names || v_name, tokens = tokens || v_token, pids = pids || p_me, status = 'playing', ver = ver + 1, updated_at = now()
  where id = r.id returning * into r;
  delete from private.invites where room_id = r.id;
  perform private.room_notify(r);
  return private.room_json(r, 1) || jsonb_build_object('token', v_token);
end $$;

create or replace function public.room_join(p_id text, p_player text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_me text := private.require_player();
begin
  select * into r from private.rooms where id = upper(btrim(p_id)) and updated_at > now() - interval '6 hours' for update;
  if r.id is null or r.status = 'closed' then raise exception 'Комната % не найдена или уже закрыта', upper(left(btrim(coalesce(p_id, '')), 8)); end if;
  if r.pids @> array[v_me] then raise exception 'Это ваша комната — код нужен сопернику'; end if;
  if r.status <> 'waiting' or cardinality(r.tokens) >= 2 then raise exception 'В комнате уже идёт игра'; end if;
  return private.room_enter(r, v_me);
end $$;

-- Быстрая игра: войти к тому, кто ждёт, а если никого — создать комнату. Без p_state только ищет (null — никого нет).
create function public.room_quick(p_game text, p_state jsonb default null, p_meta jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_me text := private.require_player();
begin
  perform pg_advisory_xact_lock(hashtext('quick:' || p_game));      -- двое одновременно не разойдутся по разным комнатам
  select q.* into r from private.rooms q join private.online o on o.player_id = q.pids[1]
  where q.game = p_game and q.status = 'waiting' and q.is_open and q.created_at > now() - interval '30 minutes'
    and q.pids[1] <> v_me and private.is_online(o.seen_at)
  order by q.created_at limit 1 for update of q skip locked;
  if r.id is not null then return private.room_enter(r, v_me); end if;
  if p_state is null then return null; end if;
  return public.room_create(p_game, '', p_state, p_meta, true);
end $$;

create or replace function public.room_move(p_id text, p_token uuid, p_ver integer, p_state jsonb, p_turn integer, p_move jsonb default null, p_finished boolean default false)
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
    status = case when p_finished then 'finished' else status end, done = case when p_finished then round else done end,
    ver = ver + 1, updated_at = now()
  where id = r.id returning * into r;
  perform private.room_notify(r);
  return private.room_json(r, v_seat) - 'state';        -- своё состояние у клиента уже есть
end $$;

create or replace function public.room_reset(p_id text, p_token uuid, p_state jsonb, p_round integer default null, p_turn integer default 0) returns jsonb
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
    status = 'playing', last_move = null, claims = '{null,null}', ver = ver + 1, updated_at = now()
  where id = r.id returning * into r;
  perform private.room_notify(r);
  return private.room_json(r, v_seat);
end $$;

create or replace function public.room_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_seat integer;
begin
  select * into r from private.rooms where id = upper(btrim(p_id)) for update;
  if r.id is null then return '{"closed":true}'; end if;
  v_seat := private.room_seat(r, p_token);
  if v_seat < 0 then raise exception 'Вы не участник этой комнаты'; end if;
  if r.status = 'closed' then return private.room_json(r, v_seat); end if;
  update private.rooms set status = 'closed', left_by = v_seat, ver = ver + 1, updated_at = now() where id = r.id returning * into r;
  perform private.room_notify(r);
  return private.room_json(r, v_seat);
end $$;

-- p_game = null — комнаты всех игр. Видны, пока создатель на сайте.
create or replace function public.room_list(p_game text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('now', private.ms(now()), 'rooms', coalesce(jsonb_agg(
    jsonb_build_object('id', t.id, 'game', t.game, 'host', case when me.id is null then private.alias(t.pids[1]) else t.names[1] end,
      'created', private.ms(t.created_at), 'meta', t.meta) order by t.created_at desc), '[]'))
  from (select r.* from private.rooms r join private.online o on o.player_id = r.pids[1]
        where (p_game is null or r.game = p_game) and r.status = 'waiting' and r.is_open and r.created_at > now() - interval '30 minutes'
          and private.is_online(o.seen_at) order by r.created_at desc limit 50) t
  cross join (select private.current_player() as id) me
  where me.id is null or t.pids[1] <> me.id
$$;

-- Итог партии сообщают оба. Засчитывается, когда ответы совпали или проигравший сам признал поражение.
create function public.room_result(p_id text, p_token uuid, p_round integer, p_winner integer) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms := private.room_lock(p_id); v_seat integer := private.room_seat(r, p_token);
begin
  if v_seat < 0 or p_winner is null or p_winner not between -1 and 1 or r.done <> p_round or r.round <> p_round or cardinality(r.pids) < 2 then return false; end if;
  if r.counted >= p_round then return true; end if;
  r.claims[v_seat + 1] := p_winner;
  if p_winner <> 1 - v_seat and r.claims[2 - v_seat] is distinct from p_winner then
    update private.rooms set claims = r.claims where id = r.id;
    return false;
  end if;
  update private.rooms set claims = r.claims, counted = p_round where id = r.id;
  insert into public.matches (game, p1, p2, winner) values (r.game, r.pids[1], r.pids[2], p_winner);
  insert into public.game_stats as g (player_id, game, wins, losses, draws)
  select r.pids[s + 1], private.game_app(r.game), (p_winner = s)::integer, (p_winner = 1 - s)::integer, (p_winner = -1)::integer
  from generate_series(0, 1) s order by 1
  on conflict (player_id, game) do update set wins = g.wins + excluded.wins, losses = g.losses + excluded.losses, draws = g.draws + excluded.draws;
  return true;
end $$;

-- ───────────────────────── Приглашения ─────────────────────────

create function private.invite_json(i private.invites) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', i.id, 'from', i.from_id, 'name', private.room_name(i.from_id), 'room', r.id, 'game', r.game, 'app', private.game_app(r.game),
    'label', r.meta ->> 'label', 'at', private.ms(i.created_at))
  from private.rooms r where r.id = i.room_id and r.status = 'waiting'
$$;

create function public.invite_send(p_to text, p_room text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); i private.invites;
begin
  if p_to = v_me then raise exception 'Пригласить можно только другого игрока'; end if;
  if not exists (select 1 from private.rooms where id = p_room and pids[1] = v_me and status = 'waiting') then raise exception 'Комната уже закрыта'; end if;
  if not exists (select 1 from private.online o join public.players p on p.id = o.player_id where p.id = p_to and p.status = 'active' and private.is_online(o.seen_at)) then
    raise exception 'Игрок уже вышел с сайта';
  end if;
  if (select count(*) from private.invites where from_id = v_me and created_at > now() - interval '1 minute') >= 10
     or exists (select 1 from private.invites where from_id = v_me and to_id = p_to and room_id = p_room and created_at > now() - interval '10 seconds') then
    raise exception 'Слишком часто. Подождите немного';
  end if;
  insert into private.invites (from_id, to_id, room_id) values (v_me, p_to, p_room)
  on conflict (from_id, to_id) do update set id = gen_random_uuid(), room_id = excluded.room_id, created_at = now() returning * into i;
  perform private.send('player:' || p_to, 'invite', private.invite_json(i));
  return jsonb_build_object('id', i.id);
end $$;

create function public.invite_decline(p_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); i private.invites;
begin
  delete from private.invites where id = p_id and to_id = v_me returning * into i;
  if i.id is not null then
    perform private.send('player:' || i.from_id, 'declined', jsonb_build_object('name', private.room_name(v_me), 'by', v_me, 'room', i.room_id));
  end if;
end $$;

-- ───────────────────────── Раздел «Онлайн» ─────────────────────────

-- Отметка «я на сайте» (раз в минуту) и приглашения, если мгновенный канал не сработал.
create function public.online_ping(p_app text default '') returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.current_player();
begin
  if v_me is null then return null; end if;
  insert into private.online (player_id, app_id) values (v_me, left(coalesce(p_app, ''), 64))
  on conflict (player_id) do update set app_id = excluded.app_id, seen_at = now();
  update public.players set last_seen = now() where id = v_me and (last_seen is null or last_seen < now() - interval '5 minutes');
  return jsonb_build_object(
    'online', (select count(*) from private.online where private.is_online(seen_at)),
    'invites', (select coalesce(jsonb_agg(j order by j ->> 'at' desc) filter (where j is not null), '[]')
                from (select private.invite_json(i) as j from private.invites i where i.to_id = v_me and i.created_at > now() - interval '3 minutes') t));
end $$;

create function public.online_leave() returns void
language sql volatile security definer set search_path = ''
as $$ delete from private.online where player_id = private.current_player() $$;

create function public.online_players() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', private.public_name(t.id, t.name, true), 'xp', t.total_xp, 'app', t.app_id) order by t.seen_at desc), '[]')
  from (select p.id, p.name, p.total_xp, o.app_id, o.seen_at from private.online o join public.players p on p.id = o.player_id
        where private.is_online(o.seen_at) and p.status = 'active' and p.id <> private.current_player()
        order by o.seen_at desc limit 60) t
$$;

create function public.online_home() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with me as (select private.require_player() as id)
  select jsonb_build_object(
    'players', public.online_players(),
    'rooms', public.room_list(null) -> 'rooms',
    'stats', (select coalesce(jsonb_agg(jsonb_build_object('app', g.game, 'wins', g.wins, 'losses', g.losses, 'draws', g.draws) order by g.wins + g.losses + g.draws desc), '[]')
              from public.game_stats g where g.player_id = me.id),
    'recent', (select coalesce(jsonb_agg(jsonb_build_object('app', private.game_app(m.game), 'name', private.room_name(case when m.p1 = me.id then m.p2 else m.p1 end),
                 'result', case when m.winner = -1 then 'd' when (m.winner = 0) = (m.p1 = me.id) then 'w' else 'l' end, 'at', private.ms(m.created_at)) order by m.id desc), '[]')
               from (select * from ((select * from public.matches where p1 = me.id order by id desc limit 10)
                     union all (select * from public.matches where p2 = me.id order by id desc limit 10)) u order by id desc limit 10) m))
  from me
$$;

-- Две таблицы лидеров: опыт и победы по сети. Гостям — без имён.
create function public.ratings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with me as (select private.current_player() as id)
  select jsonb_build_object(
    'xp', (select coalesce(jsonb_agg(jsonb_build_object('name', private.public_name(t.id, t.name, me.id is not null), 'xp', t.total_xp, 'is_me', t.id is not distinct from me.id) order by t.total_xp desc), '[]')
           from (select * from public.players where status = 'active' and total_xp > 0 order by total_xp desc limit 50) t),
    'my_place', (select 1 + (select count(*) from public.players q where q.status = 'active' and q.total_xp > p.total_xp) from public.players p where p.id = me.id),
    'wins', (select coalesce(jsonb_agg(jsonb_build_object('name', private.public_name(p.id, p.name, me.id is not null), 'wins', t.w, 'losses', t.l, 'draws', t.d, 'is_me', p.id is not distinct from me.id) order by t.w desc, t.l), '[]')
             from (select player_id, sum(wins) w, sum(losses) l, sum(draws) d from public.game_stats group by player_id order by 2 desc, 3 limit 50) t
             join public.players p on p.id = t.player_id and p.status = 'active'))
  from me
$$;

grant execute on function public.room_create(text, text, jsonb, jsonb, boolean), public.room_quick(text, jsonb, jsonb), public.room_result(text, uuid, integer, integer),
  public.invite_send(text, text), public.invite_decline(uuid), public.online_ping(text), public.online_leave(), public.online_players(), public.online_home() to authenticated;
grant execute on function public.ratings() to anon, authenticated;
