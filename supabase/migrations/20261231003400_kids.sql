-- KuApp · детский режим: отдельный список приложений, время, игра по сети и чат ребёнка.
--
-- Как устроено
--   1. Детским аккаунт делает только администратор (admin_kid_set). Общие правила доступа и access_own на ребёнка не действуют:
--      открыто ровно то, что записано в kid_apps. Новое приложение само не появится.
--   2. can_open — «есть ли в списке», require_app — ещё и «не вышло ли время». После конца времени пять минут можно доиграть и записать итог.
--   3. Время считает сервер: оболочка раз в полминуты зовёт kid_beat, прибавляется прошедшее с прошлого сигнала.
--      Поэтому вторая вкладка, второй телефон и частые вызовы времени не удваивают. Ход по сети — тоже сигнал: молчащая копия сайта время не сэкономит.
--   4. Партии по сети сторожит триггер на private.rooms, приглашения — на private.invites: какой бы функцией ни вошли, проверка одна.
--   5. Telegram ребёнку не нужен: tg_ok держит триггер.

create table private.kids (
  player_id text primary key references public.players (id) on delete cascade,
  active    boolean not null default false,
  minutes   integer check (minutes between 5 and 1440),                                  -- сколько можно в день; null — без ограничения
  from_min  integer check (from_min between 0 and 1439),                                 -- с какой до какой минуты дня; null — в любое время
  to_min    integer check (to_min between 0 and 1439),
  chat      boolean not null default false,
  net       boolean not null default false,                                              -- играть по сети с кем угодно
  friends   text[] not null default '{}',                                                -- с этими можно всегда
  check ((from_min is null) = (to_min is null) and from_min is distinct from to_min or from_min is null and to_min is null)
);
create table private.kid_apps (                                                          -- строка есть — открыто
  player_id text not null references public.players (id) on delete cascade,
  app_id    text not null check (char_length(app_id) between 1 and 64),
  primary key (player_id, app_id)
);
create table private.kid_days (
  player_id text not null references public.players (id) on delete cascade,
  day       date not null,
  seconds   integer not null default 0,
  extra     integer not null default 0,                                                  -- сколько минут администратор добавил на этот день
  running   boolean not null default false,
  seen_at   timestamptz not null default now(),
  out_at    timestamptz,                                                                 -- когда минуты кончились
  primary key (player_id, day)
);
alter table private.kids enable row level security;                                      -- без политик: читают и пишут только функции ниже
alter table private.kid_apps enable row level security;
alter table private.kid_days enable row level security;
revoke all on private.kids, private.kid_apps, private.kid_days from public, anon, authenticated;

/* ── Правила ── */
create function private.is_kid(p_player text) returns boolean
language sql stable set search_path = '' as $$ select exists (select 1 from private.kids k where k.player_id = p_player and k.active) $$;
-- С чего начинается список ребёнка
create function private.kid_first() returns text[]
language sql immutable set search_path = '' as $$ select array['kidschool', 'tictac', 'memory', 'checkers', 'chess', 'dots', 'reversi', 'fifteen', 'watersort', 'onefill', 'paintmaze', 'mathcross'] $$;
-- Взрослое: ребёнку открывается только отдельным подтверждённым действием
create function private.kid_adult(p_app text) returns boolean
language sql immutable set search_path = '' as $$ select p_app in ('finance', 'company', 'diary', 'marketplace') $$;
create function private.kid_day() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Bishkek')::date $$;
-- Секунд до конца разрешённых часов: 0 — сейчас нельзя, null — часы не заданы. Промежуток может переходить через полночь
create function private.kid_hours(k private.kids, p_at timestamptz) returns integer
language sql stable set search_path = ''
as $$
  select case when k.from_min is null then null
    when case when k.from_min < k.to_min then t.s >= k.from_min * 60 and t.s < k.to_min * 60 else t.s >= k.from_min * 60 or t.s < k.to_min * 60 end then (k.to_min * 60 - t.s + 86400) % 86400
    else 0 end
  from (select extract(epoch from (p_at at time zone 'Asia/Bishkek')::time)::integer as s) t
$$;
-- Почему ребёнку сейчас нельзя: time — вышли минуты, hours — не те часы, null — можно. p_late — ещё идут пять минут, чтобы доиграть
create function private.kid_stop(p_player text, p_late boolean default false) returns text
language sql stable set search_path = ''
as $$
  select case
    when k.minutes is not null and coalesce(d.seconds, 0) >= (k.minutes + coalesce(d.extra, 0)) * 60 and not (p_late and coalesce(d.out_at > now() - interval '5 minutes', false)) then 'time'
    when private.kid_hours(k, now()) = 0 and not (p_late and private.kid_hours(k, now() - interval '5 minutes') > 0) then 'hours' end
  from private.kids k left join private.kid_days d on d.player_id = k.player_id and d.day = private.kid_day()
  where k.player_id = p_player and k.active
$$;
create function private.kid_check(p_player text, p_late boolean) returns void
language plpgsql stable set search_path = ''
as $$
declare v text := private.kid_stop(p_player, p_late);
begin
  if v is not null then raise exception '%', case v when 'time' then 'На сегодня время вышло. Продолжим завтра' else 'Сейчас не время для игр' end using errcode = 'P0001', hint = 'KID_TIME'; end if;
end $$;
-- Можно ли этим двоим играть вместе и видеть друг друга
create function private.kid_may(a text, b text) returns boolean
language sql stable set search_path = ''
as $$ select not exists (select 1 from private.kids k where k.active and not k.net and (k.player_id = a and not b = any (k.friends) or k.player_id = b and not a = any (k.friends))) $$;

create or replace function private.can_open(p_player text, p_app text) returns boolean
language sql stable set search_path = ''
as $$
  select case when p_player is null then coalesce((select r.guest from private.access_rules r where r.app_id = p_app), false)
    when private.is_kid(p_player) then exists (select 1 from private.kid_apps a where a.player_id = p_player and a.app_id = p_app)
    else exists (select 1 from public.players p where p.id = p_player and p.role = 'admin')
      or coalesce((select o.open from private.access_own o where o.player_id = p_player and o.app_id = p_app),
                  (select r.member from private.access_rules r where r.app_id = p_app), false) end
$$;
create or replace function private.require_app(p_player text, p_app text) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not private.can_open(p_player, p_app) then raise exception 'Нет доступа. Попросите администратора открыть его' using errcode = 'P0001', hint = 'NO_ACCESS'; end if;
  perform private.kid_check(p_player, true);
end $$;
-- Чат: ребёнку — только если администратор открыл. Имя и вид функции общие с чатом (миграция 3300)
create or replace function private.chat_allowed(p_player text) returns boolean
language sql stable set search_path = ''
as $$ select exists (select 1 from public.players p where p.id = p_player and p.status = 'active') and coalesce((select k.chat from private.kids k where k.player_id = p_player and k.active), true) $$;

/* ── Время ── */
/* Учесть время. p_run — игра продолжается; p_played — сколько секунд ребёнок играл с прошлого сигнала по счёту устройства (без связи).
 * Больше, чем прошло на самом деле, не прибавится. */
create function private.kid_touch(p_player text, p_run boolean, p_played integer default 0) returns void
language plpgsql volatile set search_path = ''
as $$
declare d private.kid_days; k private.kids; v_gap integer; v_add integer;
begin
  select * into k from private.kids where player_id = p_player and active;
  if k.player_id is null then return; end if;
  insert into private.kid_days (player_id, day, seen_at) values (p_player, private.kid_day(), private.day_start()) on conflict do nothing;
  select * into d from private.kid_days where player_id = p_player and day = private.kid_day() for update;
  v_gap := greatest(0, floor(extract(epoch from clock_timestamp() - d.seen_at)))::integer;
  v_add := least(v_gap, greatest(case when d.running then 90 else 0 end, least(greatest(coalesce(p_played, 0), 0), 86400)));
  update private.kid_days set seconds = seconds + v_add, running = p_run,
    seen_at = case when v_gap > 0 then seen_at + make_interval(secs => v_gap) else seen_at end,      -- доли секунды не теряются при частых вызовах
    out_at = case when k.minutes is null or seconds + v_add < (k.minutes + extra) * 60 then null else coalesce(out_at, now()) end
  where player_id = p_player and day = d.day;
end $$;
create function private.kid_state(p_player text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('minutes', k.minutes, 'extra', coalesce(d.extra, 0), 'used', coalesce(d.seconds, 0), 'from', k.from_min, 'to', k.to_min, 'chat', k.chat, 'net', k.net,
    'friends', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', private.public_name(p.id, p.name, true)) order by p.name), '[]') from public.players p where p.id = any (k.friends) and p.status = 'active'),
    'stop', private.kid_stop(p_player),
    'left', least(case when k.minutes is not null then greatest(0, (k.minutes + coalesce(d.extra, 0)) * 60 - coalesce(d.seconds, 0)) end, private.kid_hours(k, now())))
  from private.kids k left join private.kid_days d on d.player_id = k.player_id and d.day = private.kid_day()
  where k.player_id = p_player and k.active
$$;
-- Сигнал оболочки: p_app — что открыто, пусто — ничего. Ответ — состояние; closed — это приложение ребёнку закрыли
create function public.kid_beat(p_app text default '', p_played integer default 0) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player();
begin
  if not private.is_kid(v_me) then return null; end if;
  perform private.kid_touch(v_me, coalesce(p_app, '') <> '', p_played);
  return private.kid_state(v_me) || jsonb_build_object('closed', coalesce(p_app, '') <> '' and not private.can_open(v_me, p_app));
end $$;

/* ── Игра по сети ── */
create function private.kid_room() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_who text; q text; k private.kids;
begin
  if new.status = 'closed' or not exists (select 1 from private.kids where active and player_id = any (new.pids)) then return new; end if;      -- выйти можно всегда
  if tg_op = 'INSERT' or cardinality(new.pids) > cardinality(old.pids) then v_who := new.pids[cardinality(new.pids)];
  elsif new.state is distinct from old.state or new.last_move is distinct from old.last_move or new.round <> old.round then
    v_who := coalesce(private.tg_me(), case when new.last_move is distinct from old.last_move then new.pids[(new.last_move ->> 'by')::integer + 1] end);      -- ход по одному пропуску комнаты, без входа, — тоже ход ребёнка
    if not v_who = any (new.pids) then return new; end if;
  else return new; end if;
  select * into k from private.kids where player_id = v_who and active;
  if k.player_id is not null then
    perform private.kid_check(v_who, not (tg_op = 'INSERT' or cardinality(new.pids) > cardinality(old.pids)));
    if tg_op = 'INSERT' and not k.net then
      if cardinality(k.friends) = 0 then raise exception 'Игра по сети закрыта. Попроси взрослых открыть её' using errcode = 'P0001', hint = 'KID_NET'; end if;
      new.is_open := false;                                                              -- в списке и в быстрой игре такой комнаты нет
    end if;
  end if;
  foreach q in array new.pids loop
    if q <> v_who and not private.kid_may(v_who, q) then
      raise exception '%', case when k.player_id is null then 'Это детский аккаунт: играть с ним могут только те, кого разрешили взрослые' else 'С этим игроком играть нельзя. Попроси взрослых разрешить' end using errcode = 'P0001', hint = 'KID_NET';
    end if;
  end loop;
  if k.player_id is not null then perform private.kid_touch(v_who, true); end if;
  return new;
end $$;
create trigger a_kid_room before insert or update on private.rooms for each row execute function private.kid_room();      -- «a» — раньше сторожей отдельных игр

create function private.kid_invite() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.kid_may(new.from_id, new.to_id) then
    raise exception '%', case when private.is_kid(new.from_id) then 'Звать можно только тех, кого разрешили взрослые' else 'Это детский аккаунт: звать его могут только те, кого разрешили взрослые' end using errcode = 'P0001', hint = 'KID_NET';
  end if;
  return new;
end $$;
create trigger kid_invite before insert or update on private.invites for each row execute function private.kid_invite();

-- Ребёнок и незнакомые не видят друг друга в списках
create or replace function public.room_list(p_game text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('now', private.ms(now()), 'rooms', coalesce(jsonb_agg(
    jsonb_build_object('id', t.id, 'game', t.game, 'host', case when me.id is null then private.alias(t.pids[1]) else t.names[1] end,
      'created', private.ms(t.created_at), 'meta', t.meta) order by t.created_at desc), '[]'))
  from (select r.* from private.rooms r join private.online o on o.player_id = r.pids[1]
        where (p_game is null or r.game = p_game) and r.status = 'waiting' and r.is_open and private.can_open((select private.current_player()), private.game_app(r.game)) and r.created_at > now() - interval '30 minutes'
          and private.is_online(o.seen_at) and private.kid_may((select private.current_player()), r.pids[1]) order by r.created_at desc limit 50) t
  cross join (select private.current_player() as id) me
  where me.id is null or t.pids[1] <> me.id
$$;
create or replace function public.online_players() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', private.public_name(t.id, t.name, true), 'xp', t.total_xp, 'app', t.app_id) order by t.seen_at desc), '[]')
  from (select p.id, p.name, p.total_xp, o.app_id, o.seen_at from private.online o join public.players p on p.id = o.player_id
        where private.is_online(o.seen_at) and p.status = 'active' and p.id <> private.current_player() and private.kid_may((select private.current_player()), p.id)
        order by o.seen_at desc limit 60) t
$$;
create or replace function public.players_find(p_find text default '') returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.require_player(); v text := lower(btrim(left(coalesce(p_find, ''), 40))); v_like text := '%' || replace(replace(replace(v, '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', private.public_name(t.id, t.name, true), 'xp', t.total_xp, 'online', t.here, 'app', case when t.here then t.app_id end, 'seen', t.last_seen)
      order by t.here desc, t.last_seen desc nulls last, t.id), '[]')
    from (select p.id, p.name, p.total_xp, p.last_seen, o.app_id, private.is_online(o.seen_at) as here from public.players p left join private.online o on o.player_id = p.id
      where p.status = 'active' and p.id <> v_me and p.auth_uid is not null and (v = '' or lower(p.name) like v_like or p.login = v) and private.kid_may(v_me, p.id)
      order by 6 desc, p.last_seen desc nulls last, p.id limit 30) t);
end $$;

/* ── Аккаунт ребёнка ── */
create function private.kid_player() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if private.is_kid(new.id) then
    if new.role = 'admin' then raise exception 'Сначала выключите детский режим'; end if;
    new.tg_ok := true;
  end if;
  return new;
end $$;
create trigger kid_player before update of role, tg_ok on public.players for each row execute function private.kid_player();

create or replace function public.delete_my_account(p_login text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player();
begin
  if private.is_admin() then raise exception 'Администратор не может удалить себя: сначала передайте роль'; end if;
  if private.is_kid(v_player) then raise exception 'Детский аккаунт удаляет администратор'; end if;
  if not exists (select 1 from public.players where id = v_player and login = lower(btrim(p_login))) then raise exception 'Логин введён неверно'; end if;
  perform private.delete_account(v_player);
end $$;

-- Признак в профиле: детский вид включается сразу, даже если ответ о доступе не пришёл
create or replace function private.profile_json(p_id text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('login', p.login, 'playerId', p.id, 'name', p.name, 'role', p.role, 'total_xp', p.total_xp, 'rated_xp', p.rated_xp, 'created_at', p.created_at, 'kid', private.is_kid(p.id))
  from public.players p where p.id = p_id
$$;

/* ── Меню: добавлен детский список и поле kid ── */
create or replace function public.my_access() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.current_player();
begin
  if private.is_kid(v_me) then
    return jsonb_build_object('all', false, 'later', '[]'::jsonb, 'kid', private.kid_state(v_me), 'open', (select coalesce(jsonb_agg(app_id order by app_id), '[]') from private.kid_apps where player_id = v_me));
  end if;
  if private.is_admin() then return '{"all":true,"open":[],"later":[]}'; end if;
  return (select jsonb_build_object('all', false, 'open', coalesce(jsonb_agg(t.app_id order by t.app_id) filter (where t.mine), '[]'),
      'later', coalesce(jsonb_agg(t.app_id order by t.app_id) filter (where v_me is null and not t.mine and t.member), '[]'))
    from (select a.app_id, private.can_open(v_me, a.app_id) as mine, coalesce(r.member, false) as member
      from (select app_id from private.access_rules union select app_id from private.access_own where player_id = v_me) a left join private.access_rules r on r.app_id = a.app_id) t);
end $$;

/* ── Управление ── */
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'players', (select count(*) from public.players),
    'new_week', (select count(*) from public.players where created_at > now() - interval '7 days'),
    'active_day', (select count(*) from public.players where last_seen > now() - interval '1 day'),
    'blocked', (select count(*) from public.players where status = 'blocked'),
    'nologin', (select count(*) from public.players where auth_uid is null),
    'online', (select count(*) from private.online where private.is_online(seen_at)),
    'rooms', (select count(*) from private.rooms where status = 'playing' and updated_at > now() - interval '10 minutes'),
    'matches_day', (select count(*) from public.matches where created_at > now() - interval '1 day'),
    'matches', (select count(*) from public.matches),
    'rules', (select coalesce(jsonb_agg(app_id), '[]') from private.access_rules),
    'tg', (select jsonb_build_object('status', t.status, 'works', private.tg_required(), 'requests', (select count(*) from private.tg_requests where ok_at is null),
        'asked', (select count(*) from private.tg_people s join public.players p on p.id = s.player_id where s.asked_at is not null and not s.exempt and not p.tg_ok)) from private.telegram t),
    'kids', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'login', p.login, 'state', private.kid_state(p.id), 'app', case when private.is_online(o.seen_at) then o.app_id end) order by p.name), '[]')
      from private.kids k join public.players p on p.id = k.player_id left join private.online o on o.player_id = p.id where k.active));
end $$;

create function private.admin_row(p public.players) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'login', p.login, 'name', p.name, 'role', p.role, 'status', p.status, 'xp', p.total_xp, 'created', p.created_at, 'seen', p.last_seen,
    'online', coalesce(private.is_online(o.seen_at), false), 'app', o.app_id, 'account', p.auth_uid is not null, 'kid', private.is_kid(p.id),
    'wins', (select coalesce(sum(g.wins), 0) from public.game_stats g where g.player_id = p.id),
    'games', (select coalesce(sum(g.wins + g.losses + g.draws), 0) from public.game_stats g where g.player_id = p.id))
  from (select 1) x left join private.online o on o.player_id = p.id
$$;
create or replace function public.admin_players(p_find text default '', p_filter text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_find text := '%' || replace(replace(replace(lower(btrim(coalesce(p_find, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%'; v_out jsonb;
begin
  perform private.require_admin();
  with f as (
    select p.id, p.last_seen, coalesce(private.is_online(o.seen_at), false) as here from public.players p left join private.online o on o.player_id = p.id
    where (v_find = '%%' or lower(p.name) like v_find or p.login like v_find or lower(p.id) like v_find)
      and case p_filter when 'online' then private.is_online(o.seen_at) when 'admin' then p.role = 'admin' when 'blocked' then p.status = 'blocked' when 'kid' then private.is_kid(p.id)
            when 'nologin' then p.auth_uid is null when 'new' then p.created_at > now() - interval '7 days' else true end
  ), t as (select * from f order by here desc, last_seen desc nulls last, id limit 50 offset greatest(0, coalesce(p_offset, 0)))
  select jsonb_build_object('total', (select count(*) from f), 'rows', coalesce(jsonb_agg(private.admin_row(p) order by t.here desc, t.last_seen desc nulls last, t.id), '[]')) into v_out
    from t join public.players p on p.id = t.id;
  return v_out;
end $$;

-- Карточка игрока: всё об одном человеке одним запросом
create function public.admin_player(p_id text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare p public.players; v_kid private.kids;
begin
  perform private.require_admin();
  select * into p from public.players where id = p_id;
  if p.id is null then raise exception 'Игрок не найден'; end if;
  select * into v_kid from private.kids where player_id = p_id;
  return private.admin_row(p) || jsonb_build_object(
    'own', case when coalesce(v_kid.active, false) then (select coalesce(jsonb_object_agg(a.app_id, true), '{}') from private.kid_apps a where a.player_id = p_id)
      else (select coalesce(jsonb_object_agg(o.app_id, o.open), '{}') from private.access_own o where o.player_id = p_id) end,
    'rules', (select coalesce(jsonb_object_agg(r.app_id, jsonb_build_object('guest', r.guest, 'user', r.member)), '{}') from private.access_rules r),
    'first', to_jsonb(private.kid_first()), 'state', private.kid_state(p_id),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'seconds', d.seconds) order by d.day desc), '[]') from (select * from private.kid_days where player_id = p_id order by day desc limit 7) d),
    'tg', jsonb_build_object('on', (select t.status <> 'off' from private.telegram t), 'name', (select l.name from private.tg_links l where l.player_id = p_id),
      'exempt', coalesce((select s.exempt from private.tg_people s where s.player_id = p_id), false), 'asked', exists (select 1 from private.tg_people s where s.player_id = p_id and s.asked_at is not null and not s.exempt)));
end $$;

/* Детский режим. p_set — только то, что меняется: on, minutes, from, to (минуты дня), chat, net, friends (ID игроков). null снимает ограничение.
 * Первое включение открывает начальный набор; выключили и включили снова — список прежний. */
create function public.admin_kid_set(p_id text, p_set jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin(); p public.players; v_new boolean; v_friends text[]; v_min integer; v_from integer; v_to integer;
begin
  select * into p from public.players where id = p_id for update;
  if p.id is null then raise exception 'Игрок не найден'; end if;
  if p.role = 'admin' then raise exception 'Администратор не может быть ребёнком'; end if;
  if jsonb_typeof(p_set) is distinct from 'object' or exists (select 1 from jsonb_object_keys(p_set) x where x not in ('on', 'minutes', 'from', 'to', 'chat', 'net', 'friends')) then raise exception 'Настройка указана неверно'; end if;
  insert into private.kids (player_id) values (p_id) on conflict do nothing;
  v_new := (p_set ->> 'on')::boolean and not exists (select 1 from private.kid_apps where player_id = p_id) and not (select active from private.kids where player_id = p_id);
  v_min := (p_set ->> 'minutes')::integer; v_from := (p_set ->> 'from')::integer; v_to := (p_set ->> 'to')::integer;
  if v_min not between 5 and 1440 then raise exception 'Время в день — от 5 минут'; end if;
  if p_set ? 'from' <> p_set ? 'to' or (v_from is null) <> (v_to is null) or v_from = v_to or v_from not between 0 and 1439 or v_to not between 0 and 1439 then raise exception 'Укажите начало и конец времени'; end if;
  if p_set ? 'friends' then
    select coalesce(array_agg(distinct q.id), '{}') into v_friends from jsonb_array_elements_text(case when jsonb_typeof(p_set -> 'friends') = 'array' then p_set -> 'friends' else '[]' end) x join public.players q on q.id = x and q.id <> p_id;
    if cardinality(v_friends) > 50 then raise exception 'Не больше 50 человек'; end if;
  end if;
  update private.kids set active = coalesce((p_set ->> 'on')::boolean, active), chat = coalesce((p_set ->> 'chat')::boolean, chat), net = coalesce((p_set ->> 'net')::boolean, net), friends = coalesce(v_friends, friends),
    minutes = case when p_set ? 'minutes' then v_min else minutes end, from_min = case when p_set ? 'from' then v_from else from_min end, to_min = case when p_set ? 'to' then v_to else to_min end
  where player_id = p_id;
  if v_new then insert into private.kid_apps (player_id, app_id) select p_id, a from unnest(private.kid_first()) a on conflict do nothing; end if;
  if p_set ? 'on' then      -- у ребёнка tg_ok всегда true (триггер), взрослому возвращается прежнее правило
    update public.players set tg_ok = exists (select 1 from private.tg_links where player_id = p_id) or coalesce((select s.exempt from private.tg_people s where s.player_id = p_id), false) where id = p_id;
  end if;
  if p_set ? 'minutes' then update private.kid_days set out_at = null where player_id = p_id and day = private.kid_day(); end if;
  perform private.write_event(v_admin, 'platform', 'admin_kid', p_id || ': ' || (select string_agg(case x.key when 'on' then case when x.value = 'true' then 'детский режим включён' else 'детский режим выключен' end
      when 'minutes' then 'минут в день: ' || coalesce(v_min::text, 'без ограничения') when 'from' then 'часы: ' || coalesce(to_char(make_time(v_from / 60, v_from % 60, 0), 'HH24:MI') || '–' || to_char(make_time(v_to / 60, v_to % 60, 0), 'HH24:MI'), 'любые')
      when 'chat' then case when x.value = 'true' then 'чат открыт' else 'чат закрыт' end when 'net' then case when x.value = 'true' then 'игра с незнакомыми открыта' else 'игра с незнакомыми закрыта' end
      when 'friends' then 'с кем играть: ' || cardinality(v_friends) end, ', ') from jsonb_each_text(p_set) x where x.key <> 'to'));
  return private.kid_state(p_id);
end $$;
-- Добавить (или убрать, если меньше нуля) минуты только на сегодня
create function public.admin_kid_extra(p_id text, p_minutes integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  if not private.is_kid(p_id) then raise exception 'Это не детский аккаунт'; end if;
  if p_minutes is null or p_minutes not between -600 and 600 then raise exception 'Не больше 10 часов за раз'; end if;
  insert into private.kid_days (player_id, day, extra, seen_at) values (p_id, private.kid_day(), greatest(0, p_minutes), private.day_start())
  on conflict (player_id, day) do update set extra = least(1440, greatest(0, private.kid_days.extra + p_minutes)), out_at = null;
  perform private.write_event(v_admin, 'platform', 'admin_kid', p_id || ': на сегодня ' || case when p_minutes < 0 then '−' else '+' end || abs(p_minutes) || ' мин');
  return private.kid_state(p_id);
end $$;

create or replace function public.admin_access(p_find text default '', p_own boolean default false, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_find text := '%' || replace(replace(replace(lower(btrim(coalesce(p_find, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform private.require_admin();
  return (
    with f as (
      select p.*, private.is_kid(p.id) as kid from public.players p
      where (v_find = '%%' or lower(p.name) like v_find or p.login like v_find or lower(p.id) like v_find)
        and (not coalesce(p_own, false) or private.is_kid(p.id) or exists (select 1 from private.access_own o where o.player_id = p.id))
    )
    select jsonb_build_object('rules', (select coalesce(jsonb_object_agg(r.app_id, jsonb_build_object('guest', r.guest, 'user', r.member)), '{}') from private.access_rules r),
      'players', (select count(*) from public.players), 'total', (select count(*) from f), 'first', to_jsonb(private.kid_first()),
      'rows', coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'login', t.login, 'admin', t.role = 'admin', 'blocked', t.status = 'blocked', 'kid', t.kid,
        'own', case when t.kid then (select coalesce(jsonb_object_agg(a.app_id, true), '{}') from private.kid_apps a where a.player_id = t.id)
          else (select coalesce(jsonb_object_agg(o.app_id, o.open), '{}') from private.access_own o where o.player_id = t.id) end)
        order by t.role = 'admin' desc, t.last_seen desc nulls last, t.id), '[]'))
    from (select * from f order by role = 'admin' desc, last_seen desc nulls last, id limit 50 offset greatest(0, coalesce(p_offset, 0))) t);
end $$;
create or replace function public.admin_access_app(p_app text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object('can', count(*) filter (where private.can_open(p.id, p_app)), 'players', count(*),
      'rows', coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kid', private.is_kid(p.id), 'open', case when private.is_kid(p.id) then true else o.open end) order by p.name, p.id)
        filter (where p.role <> 'admin' and case when private.is_kid(p.id) then private.can_open(p.id, p_app) else o.open is not null end), '[]'))
    from public.players p left join private.access_own o on o.player_id = p.id and o.app_id = p_app);
end $$;

/* p_items: [{who, app, open, sure}]; who — guest, user или ID игрока; open = null — игроку снова как у всех, ребёнку — закрыто. Всё или ничего.
 * sure = true — подтверждение: без него взрослое приложение ребёнку не открыть. */
create or replace function public.admin_access_set(p_items jsonb) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin(); it record; v_role text; v_kid boolean;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 5000 then raise exception 'Некорректный список изменений'; end if;
  for it in select x.who, x.app, x.open, x.sure from jsonb_to_recordset(p_items) x(who text, app text, open boolean, sure boolean) order by 1, 2 loop
    if it.who is null or coalesce(char_length(it.app), 0) not between 1 and 64 then raise exception 'Некорректный список изменений'; end if;
    if it.who in ('guest', 'user') then
      if it.open is null then raise exception 'Общее правило — открыто или закрыто'; end if;
      insert into private.access_rules as r (app_id, guest, member) values (it.app, it.who = 'guest' and it.open, it.who = 'user' and it.open)
      on conflict (app_id) do update set guest = case when it.who = 'guest' then it.open else r.guest end, member = case when it.who = 'user' then it.open else r.member end;
    else
      select role, private.is_kid(id) into v_role, v_kid from public.players where id = it.who;
      if v_role is null then raise exception 'Игрок не найден'; end if;
      if v_role = 'admin' then raise exception 'Администратору всегда открыто всё'; end if;
      if v_kid then
        if not coalesce(it.open, false) then delete from private.kid_apps where player_id = it.who and app_id = it.app;
        elsif private.kid_adult(it.app) and not coalesce(it.sure, false) and not private.can_open(it.who, it.app) then raise exception 'Это взрослое приложение. Ребёнку его открывают только отдельно' using errcode = 'P0001', hint = 'KID_ADULT';
        else insert into private.kid_apps (player_id, app_id) values (it.who, it.app) on conflict do nothing; end if;
      elsif it.open is null then delete from private.access_own where player_id = it.who and app_id = it.app;
      else insert into private.access_own (player_id, app_id, open) values (it.who, it.app, it.open) on conflict (player_id, app_id) do update set open = excluded.open; end if;
    end if;
  end loop;
  -- в журнале — по строке на человека и действие
  perform private.write_event(v_admin, case when count(*) = 1 then min(x.app) else 'platform' end, 'admin_access',
      case x.who when 'guest' then 'Без регистрации' when 'user' then 'С регистрацией' else x.who end || case when x.open then ': открыто' when not x.open then ': закрыто' else ': как у всех' end
      || case when count(*) > 1 then ' — ' || string_agg(x.app, ', ' order by x.app) else '' end)
    from jsonb_to_recordset(p_items) x(who text, app text, open boolean) group by x.who, x.open;
end $$;

/* ── Права ── */
revoke all on function private.is_kid(text), private.kid_first(), private.kid_adult(text), private.kid_day(), private.kid_hours(private.kids, timestamptz), private.kid_stop(text, boolean), private.kid_check(text, boolean),
  private.kid_may(text, text), private.chat_allowed(text), private.kid_touch(text, boolean, integer), private.kid_state(text), private.kid_room(), private.kid_invite(), private.kid_player(), private.admin_row(public.players) from public, anon, authenticated;
revoke all on function public.kid_beat(text, integer), public.admin_player(text), public.admin_kid_set(text, jsonb), public.admin_kid_extra(text, integer) from public, anon, authenticated;
grant execute on function public.kid_beat(text, integer), public.admin_player(text), public.admin_kid_set(text, jsonb), public.admin_kid_extra(text, integer) to authenticated;
