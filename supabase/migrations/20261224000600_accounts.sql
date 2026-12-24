-- KuApp · аккаунты: логин и пароль вместо общих кодов доступа.
--
-- Как устроен вход
--   1. Регистрация: функция supabase/functions/account берёт билет (signup_begin), создаёт пользователя Supabase Auth
--      с адресом <логин>@players.kuapp.invalid (зона .invalid ничья: писем туда не бывает), триггер по билету заводит игрока. Без билета — отказ.
--   2. Вход: обычный signInWithPassword. Пароли, сессии и защиту от перебора ведёт Supabase Auth.
--   3. Права: private.current_player() находит игрока по auth.uid() одним обращением к индексу; блокировка действует сразу.

-- ───────────────────────── Прежний вход по коду ─────────────────────────

drop function public.login_with_code(text, text, text, text), public.login_with_link(text), public.create_link_code(), public.logout_player(),
  public.admin_reset_devices(text), public.admin_create_link_code(text), public.admin_set_access_code(text, text),
  public.admin_update_player(text, text, text), private.add_device(text), private.bind_session(text), private.set_access_code(text, text);

-- ───────────────────────── Игрок и его аккаунт ─────────────────────────

alter table public.players
  add column login     text unique check (login ~ '^[a-z0-9]([a-z0-9_-]{1,18})[a-z0-9]$'),
  add column auth_uid  uuid unique references auth.users (id) on delete set null,
  add column valid_iat bigint not null default 0;      -- сессии, выданные раньше этой секунды, недействительны
create index players_seen_idx on public.players (last_seen desc nulls last);
create index players_xp_idx on public.players (total_xp desc) where status = 'active';

create or replace function private.current_player() returns text
language sql stable security definer set search_path = ''
as $$
  select p.id from public.players p
  where p.auth_uid = (select auth.uid()) and p.status = 'active'
    and p.valid_iat <= coalesce((select (auth.jwt() ->> 'iat')::bigint), 0)
$$;
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.players p where p.id = private.current_player() and p.role = 'admin') $$;

drop table private.player_sessions, private.player_devices, private.link_codes, private.access_codes, private.login_attempts;

create or replace function private.require_player() returns text
language plpgsql stable set search_path = ''
as $$
declare v text := private.current_player();
begin
  if v is null then raise exception 'Войдите в аккаунт, чтобы продолжить' using errcode = 'P0001', hint = 'AUTH_REQUIRED'; end if;
  return v;
end $$;

create or replace function private.profile_json(p_id text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('login', p.login, 'playerId', p.id, 'name', p.name, 'role', p.role, 'total_xp', p.total_xp, 'created_at', p.created_at)
  from public.players p where p.id = p_id
$$;

create function private.clean_name(p text) returns text
language sql immutable set search_path = ''
as $$ select left(btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[[:cntrl:]<>]', '', 'g'), '\s+', ' ', 'g')), 24) $$;

-- Имя для чужих глаз: вошедшие видят имена друг друга, гости — «Игрок 1A2B3». Логин не виден никому, кроме администратора.
create function private.public_name(p_id text, p_name text, p_logged boolean) returns text
language sql immutable set search_path = ''
as $$ select case when p_logged and p_name <> '' then p_name else private.alias(p_id) end $$;

-- ───────────────────────── Регистрация ─────────────────────────

create table private.signups (
  ticket     uuid primary key default gen_random_uuid(),
  login      text not null,
  name       text not null,
  player_id  text references public.players (id) on delete cascade,      -- выдать аккаунт уже существующему игроку
  ip_hash    text not null,
  used       boolean not null default false,
  created_at timestamptz not null default now()
);
create index signups_ip_idx on private.signups (ip_hash, created_at);
create index signups_created_idx on private.signups (created_at);
create index signups_player_idx on private.signups (player_id);
alter table private.signups enable row level security;

-- Только для функции account (service_role). p_ip пустой — аккаунт создаёт администратор, ограничения не действуют.
create function public.signup_begin(p_login text, p_name text, p_ip text default '', p_player text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_login text := lower(btrim(coalesce(p_login, ''))); v_name text := private.clean_name(p_name); v_ticket uuid;
begin
  if v_login !~ '^[a-z0-9]([a-z0-9_-]{1,18})[a-z0-9]$' then
    return private.fail('BAD_LOGIN', 'Логин — от 3 до 20 знаков: латинские буквы, цифры, дефис и подчёркивание');
  end if;
  if coalesce(p_ip, '') <> '' and v_login ~ '^(admin|administrator|administrat[a-z]*|moderator|support|kuapp|root|system)[0-9_-]*$' then
    return private.fail('BAD_LOGIN', 'Этот логин занят системой, выберите другой');
  end if;
  if char_length(v_name) < 2 then return private.fail('BAD_NAME', 'Имя — от 2 до 24 знаков'); end if;
  if exists (select 1 from public.players where login = v_login) then return private.fail('LOGIN_TAKEN', 'Такой логин уже занят'); end if;
  if p_player is not null and not exists (select 1 from public.players where id = p_player and auth_uid is null) then
    return private.fail('NOT_FOUND', 'Игрок не найден или у него уже есть аккаунт');
  end if;
  delete from private.signups where created_at < now() - interval '1 day';
  if coalesce(p_ip, '') <> '' and (
       (select count(*) from private.signups where ip_hash = p_ip and created_at > now() - interval '1 hour') >= 10
    or (select count(*) from private.signups where created_at > now() - interval '1 hour') >= 300) then
    return private.fail('TOO_MANY', 'Слишком много регистраций подряд. Попробуйте через час');
  end if;
  insert into private.signups (login, name, ip_hash, player_id) values (v_login, v_name, coalesce(p_ip, ''), p_player) returning ticket into v_ticket;
  return jsonb_build_object('ok', true, 'ticket', v_ticket, 'login', v_login);
end $$;

create function private.on_auth_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare s private.signups; v_id text;
begin
  update private.signups set used = true
  where ticket = nullif(new.raw_user_meta_data ->> 'ticket', '')::uuid and not used and created_at > now() - interval '2 minutes'
  returning * into s;
  if s.ticket is null or split_part(coalesce(new.email, ''), '@', 1) <> s.login then raise exception 'Регистрация идёт только через сайт KuApp'; end if;
  if s.player_id is not null then
    update public.players set login = s.login, auth_uid = new.id, name = s.name where id = s.player_id and auth_uid is null returning id into v_id;
    if v_id is null then raise exception 'У игрока уже есть аккаунт'; end if;
  else
    loop
      v_id := 'P-' || private.random_code(6);
      insert into public.players (id, name, login, auth_uid) values (v_id, s.name, s.login, new.id) on conflict (id) do nothing;
      exit when found;
    end loop;
  end if;
  perform private.write_event(v_id, 'platform', 'register', '');
  return null;
end $$;
create trigger kuapp_player after insert on auth.users for each row execute function private.on_auth_user();

-- ───────────────────────── Вход, профиль, удаление ─────────────────────────

-- Первый запрос после ввода пароля: кто вошёл и пускаем ли.
create function public.session_start() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare p public.players;
begin
  select * into p from public.players where auth_uid = auth.uid();
  if p.id is null then return private.fail('AUTH_REQUIRED', 'Аккаунт удалён'); end if;
  if p.status = 'blocked' then return private.fail('BLOCKED', 'Доступ заблокирован администратором'); end if;
  update public.players set last_seen = now() where id = p.id;
  perform private.write_event(p.id, 'platform', 'login', '');
  return jsonb_build_object('ok', true, 'data', private.profile_json(p.id));
end $$;

create function public.update_profile(p_name text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_name text := private.clean_name(p_name);
begin
  if char_length(v_name) < 2 then raise exception 'Имя — от 2 до 24 знаков'; end if;
  update public.players set name = v_name where id = v_player;
  return private.profile_json(v_player);
end $$;

-- Завершить все сессии: новые токены не выдаются, уже выданные перестают действовать.
create function private.end_sessions(p_id text) returns void
language plpgsql set search_path = ''
as $$
declare v_uid uuid;
begin
  update public.players set valid_iat = floor(extract(epoch from now()))::bigint + 1 where id = p_id returning auth_uid into v_uid;
  delete from auth.sessions where user_id = v_uid;
end $$;

create function private.delete_account(p_id text) returns void
language plpgsql set search_path = ''
as $$
declare v_uid uuid;
begin
  delete from public.players where id = p_id returning auth_uid into v_uid;
  if not found then raise exception 'Игрок не найден'; end if;
  update public.app_events set who = 'Удалённый игрок' where who = p_id;
  delete from public.play_time where who = p_id;
  delete from auth.users where id = v_uid;
end $$;

create function public.delete_my_account(p_login text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player();
begin
  if private.is_admin() then raise exception 'Администратор не может удалить себя: сначала передайте роль'; end if;
  if not exists (select 1 from public.players where id = v_player and login = lower(btrim(p_login))) then raise exception 'Логин введён неверно'; end if;
  perform private.delete_account(v_player);
end $$;

-- ───────────────────────── Рейтинг без пересчёта журнала ─────────────────────────

-- Раньше каждый показ рейтинга складывал весь журнал. Теперь сумма ведётся сразу при записи.
create table public.play_time (
  who      text not null check (char_length(who) <= 40),
  app_id   text not null check (char_length(app_id) <= 64),
  sessions integer not null default 0,
  seconds  bigint not null default 0,
  last_at  timestamptz not null default now(),
  primary key (who, app_id)
);
create index play_time_seconds_idx on public.play_time (seconds desc);
alter table public.play_time enable row level security;
revoke all on public.play_time from anon, authenticated;
insert into public.play_time (who, app_id, sessions, seconds, last_at)
select who, app_id, count(*), sum(case when details ~ '^\d{1,9}$' then details::integer else 0 end), max(created_at)
from public.app_events where type = 'session' group by who, app_id;
drop index public.app_events_session_idx;

create or replace function public.log_event(p_app_id text, p_type text, p_details text default '', p_guest text default null) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_who text := private.current_player(); v_type text := left(coalesce(nullif(p_type, ''), 'event'), 40); v_details text := left(coalesce(p_details, ''), 300);
begin
  if v_who is null then
    v_who := case when p_guest ~ '^Гость [A-Z2-9]{6}$' then p_guest else 'Гость' end;
    if (select count(*) from (select 1 from public.app_events
          where created_at > now() - interval '10 minutes' and who like 'Гость%' limit 200) t) >= 200 then return; end if;
  end if;
  if v_type ~* '^(login|register|admin)' then v_type := 'app_' || v_type; end if;
  if v_type = 'session' then
    v_details := case when v_details ~ '^\d{1,9}$' then least(86400, v_details::integer)::text else '0' end;
    insert into public.play_time as t (who, app_id, sessions, seconds) values (v_who, left(coalesce(p_app_id, ''), 64), 1, v_details::integer)
    on conflict (who, app_id) do update set sessions = t.sessions + 1, seconds = t.seconds + excluded.seconds, last_at = now();
  end if;
  perform private.write_event(v_who, p_app_id, v_type, v_details);
end $$;

create or replace function public.session_stats() returns table (who text, name text, is_me boolean, app_id text, sessions bigint, seconds bigint, last_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with me as (select private.current_player() as id, private.is_admin() as adm)
  select case when me.adm or t.who = me.id then t.who else private.alias(t.who) end,
         case when me.id is not null then coalesce(p.name, '') else '' end,
         coalesce(t.who = me.id, false), t.app_id, t.sessions::bigint, t.seconds, t.last_at
  from (select * from public.play_time order by seconds desc limit 2000) t
  cross join me
  left join public.players p on p.id = t.who
  order by t.seconds desc
$$;

create or replace function public.dict_rating() returns table (login text, is_me boolean, words_learned integer, quizzes_done integer, quiz_score integer, last_active date)
language sql stable security definer set search_path = ''
as $$
  select private.public_name(r.player_id, p.name, me.id is not null),
         coalesce(r.player_id = me.id, false), r.words_learned, r.quizzes_done, r.quiz_score, r.last_active
  from public.dict_ratings r join public.players p on p.id = r.player_id cross join (select private.current_player() as id) me
  order by r.words_learned desc, r.quiz_score desc limit 200
$$;

-- ───────────────────────── Права ─────────────────────────

revoke all on function public.signup_begin(text, text, text, text) from public, anon, authenticated;
grant execute on function public.signup_begin(text, text, text, text) to service_role;
grant execute on function public.session_start(), public.update_profile(text), public.delete_my_account(text) to authenticated;
