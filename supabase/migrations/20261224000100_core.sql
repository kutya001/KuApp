-- KuApp · ядро: игроки, вход по коду, очки, журнал, облачные сохранения, документы.
--
-- Как устроен доступ
--   1. Браузер входит в Supabase анонимно (auth.signInAnonymously) и получает auth.uid().
--   2. login_with_code() проверяет код доступа и привязывает этот auth.uid() к игроку (P-XXXXXX).
--   3. Все права считаются на сервере через private.current_player() и private.is_admin().
-- Анонимный пользователь Supabase тоже имеет роль authenticated, поэтому «просто authenticated»
-- нигде не считается входом: каждое правило проверяет ещё и игрока.

create schema if not exists private;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- Новые функции по умолчанию доступны всем — отключаем, дальше выдаём права явно.
-- Без «in schema»: встроенное право PUBLIC отзывается только на уровне роли целиком.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public  revoke execute on functions from anon, authenticated;
alter default privileges in schema public  revoke all on tables from anon, authenticated;

-- ───────────────────────── Таблицы ─────────────────────────

create table public.players (
  id         text primary key check (id ~ '^P-[A-Z2-9]{6}$'),
  name       text not null default '' check (char_length(name) <= 40),
  role       text not null default 'player' check (role in ('player', 'admin')),
  status     text not null default 'active' check (status in ('active', 'blocked')),
  total_xp   bigint not null default 0 check (total_xp >= 0),
  created_at timestamptz not null default now(),
  last_seen  timestamptz
);

create table public.scores (
  id         bigint generated always as identity primary key,
  player_id  text not null references public.players (id) on delete cascade,
  app_id     text not null check (char_length(app_id) <= 64),
  raw_score  double precision not null default 0,
  xp         integer not null check (xp between 0 and 1000000),
  created_at timestamptz not null default now()
);
create index scores_player_idx on public.scores (player_id, created_at desc);

create table public.app_events (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  who        text not null check (char_length(who) <= 40),     -- P-XXXXXX, «Гость XXXXXX» или unknown
  app_id     text not null default '' check (char_length(app_id) <= 64),
  type       text not null check (char_length(type) <= 48),
  details    text not null default '' check (char_length(details) <= 300)
);
create index app_events_created_idx on public.app_events (created_at desc);
create index app_events_session_idx on public.app_events (who, app_id) where type = 'session';

-- Сохранения игр: ключ localStorage → значение. value = null означает «удалено».
create table public.player_saves (
  player_id  text not null references public.players (id) on delete cascade,
  key        text not null check (char_length(key) between 1 and 160),
  value      text check (char_length(value) <= 1000000),
  rev        bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (player_id, key)
);

-- Документы, которые раньше лежали файлами в GitHub: программы тренера, их список, каталог приложений.
create table public.content_docs (
  path       text primary key check (path ~ '^(workouts|apps)/[^/]{1,120}\.json$'),
  content    jsonb not null check (pg_column_size(content) <= 1000000),
  version    bigint not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text references public.players (id) on delete set null
);
create index content_docs_updated_by_idx on public.content_docs (updated_by);

-- Служебное: через API недоступно никому.
create table private.access_codes (
  role      text primary key check (role in ('player', 'admin')),
  code_hash text not null,
  set_at    timestamptz not null default now()
);
create table private.login_attempts (
  key text not null,
  at  timestamptz not null default now()
);
create index login_attempts_key_idx on private.login_attempts (key, at);
create table private.player_sessions (
  auth_uid   uuid primary key references auth.users (id) on delete cascade,
  player_id  text not null references public.players (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index player_sessions_player_idx on private.player_sessions (player_id);
-- Секрет устройства: по одному ID (он виден в журнале администратору) войти за чужого игрока нельзя.
create table private.player_devices (
  player_id   text not null references public.players (id) on delete cascade,
  secret_hash bytea not null,
  created_at  timestamptz not null default now(),
  primary key (player_id, secret_hash)
);
create table private.link_codes (
  code_hash  bytea primary key,
  player_id  text not null references public.players (id) on delete cascade,
  expires_at timestamptz not null
);
create index link_codes_player_idx on private.link_codes (player_id);

alter table private.access_codes    enable row level security;
alter table private.login_attempts  enable row level security;
alter table private.player_sessions enable row level security;
alter table private.player_devices  enable row level security;
alter table private.link_codes      enable row level security;

-- ───────────────────────── Кто пришёл ─────────────────────────

create function private.current_player() returns text
language sql stable security definer set search_path = ''
as $$
  select s.player_id
  from private.player_sessions s
  join public.players p on p.id = s.player_id
  where s.auth_uid = (select auth.uid()) and p.status = 'active'
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from private.player_sessions s
    join public.players p on p.id = s.player_id
    where s.auth_uid = (select auth.uid()) and p.status = 'active' and p.role = 'admin'
  )
$$;
grant execute on function private.current_player(), private.is_admin() to anon, authenticated;

-- hint — машинный код ошибки: клиент по нему понимает, что делать.
create function private.require_player() returns text
language plpgsql stable set search_path = ''
as $$
declare v text := private.current_player();
begin
  if v is null then
    raise exception 'Войдите по коду, чтобы продолжить' using errcode = 'P0001', hint = 'AUTH_REQUIRED';
  end if;
  return v;
end $$;

create function private.require_admin() returns text
language plpgsql stable set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Нужны права администратора' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  return private.current_player();
end $$;

-- ───────────────────────── Вспомогательное ─────────────────────────

create function private.random_code(p_len integer) returns text
language sql volatile set search_path = ''
as $$
  -- 32 знака: остаток от деления байта на 32 не даёт перекоса
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(b, i) % 32) + 1, 1), '')
  from (select extensions.gen_random_bytes(p_len) as b) r, generate_series(0, p_len - 1) i
$$;

create function private.write_event(p_who text, p_app text, p_type text, p_details text) returns void
language sql volatile set search_path = ''
as $$
  insert into public.app_events (who, app_id, type, details)
  values (left(p_who, 40), left(coalesce(p_app, ''), 64), left(p_type, 48), left(coalesce(p_details, ''), 300))
$$;

-- Имя игрока для чужих глаз: в открытой статистике нет ни ID, ни имени.
create function private.alias(p_who text) returns text
language sql immutable set search_path = ''
as $$
  select case when p_who like 'P-%' then 'Игрок ' else 'Гость ' end || upper(left(md5('kuapp:' || p_who), 5))
$$;

create function private.profile_json(p_id text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('login', p.id, 'playerId', p.id, 'name', p.name, 'role', p.role, 'total_xp', p.total_xp)
  from public.players p where p.id = p_id
$$;

create function private.set_access_code(p_role text, p_code text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_code text := btrim(coalesce(p_code, ''));
begin
  if p_role is null or p_role not in ('player', 'admin') then raise exception 'Роль: player или admin'; end if;
  if char_length(v_code) < 6 or char_length(v_code) > 64 then raise exception 'Код — от 6 до 64 знаков'; end if;
  if v_code = '123321' then raise exception 'Этот код был опубликован, выберите другой'; end if;
  if exists (select 1 from private.access_codes c where c.role <> p_role and c.code_hash = extensions.crypt(v_code, c.code_hash)) then
    raise exception 'Коды игрока и администратора должны различаться';
  end if;
  insert into private.access_codes (role, code_hash) values (p_role, extensions.crypt(v_code, extensions.gen_salt('bf', 8)))
  on conflict (role) do update set code_hash = excluded.code_hash, set_at = now();
end $$;

create function private.fail(p_code text, p_error text) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('ok', false, 'code', p_code, 'error', p_error) $$;

create function private.add_device(p_player text) returns text
language plpgsql set search_path = ''
as $$
declare v text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into private.player_devices (player_id, secret_hash) values (p_player, sha256(convert_to(v, 'UTF8')));
  return v;
end $$;

create function private.bind_session(p_player text) returns void
language sql set search_path = ''
as $$
  insert into private.player_sessions (auth_uid, player_id) values ((select auth.uid()), p_player)
  on conflict (auth_uid) do update set player_id = excluded.player_id, created_at = now();
  update public.players set last_seen = now() where id = p_player;
$$;

-- ───────────────────────── Вход и выход ─────────────────────────

-- Возвращает {ok:false,code,error} вместо исключения: исключение откатило бы счётчик неверных попыток.
create function public.login_with_code(p_code text, p_player_id text default null, p_secret text default null, p_name text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_code   text := btrim(coalesce(p_code, ''));
  v_name   text := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]<>]', '', 'g')), 40);
  v_pid    text := upper(btrim(coalesce(p_player_id, '')));
  v_player public.players%rowtype;
  v_role   text;
  v_key    text;
  v_limit  integer;
  v_secret text;
begin
  if v_uid is null then return private.fail('AUTH_REQUIRED', 'Нет связи с сервером входа, попробуйте ещё раз'); end if;
  if v_code = '' then return private.fail('BAD_CODE', 'Введите код доступа'); end if;
  if not exists (select 1 from private.access_codes) then
    return private.fail('NOT_READY', 'Коды доступа ещё не заданы администратором');
  end if;

  -- проверка и учёт попытки — под одной блокировкой, чтобы параллельные запросы не обошли лимит
  perform pg_advisory_xact_lock(hashtext('kuapp:login'));
  delete from private.login_attempts where at < now() - interval '10 minutes';
  if v_pid ~ '^P-[A-Z2-9]{6}$' then select * into v_player from public.players where id = v_pid; end if;
  if v_player.id is not null then v_key := 'login:' || v_player.id; v_limit := 5; else v_key := 'login'; v_limit := 20; end if;
  if (select count(*) from private.login_attempts where key = v_key) >= v_limit then
    return private.fail('TOO_MANY', 'Слишком много неверных кодов. Попробуйте через 10 минут');
  end if;

  if char_length(v_code) <= 64 then
    select c.role into v_role from private.access_codes c
    where c.code_hash = extensions.crypt(v_code, c.code_hash) order by c.role limit 1;
  end if;
  if v_role is null then
    insert into private.login_attempts (key) values (v_key);
    perform private.write_event(coalesce(v_player.id, 'unknown'), 'platform', 'login_failed', 'неверный код (' || char_length(v_code) || ' симв.)');
    return private.fail('BAD_CODE', 'Неверный код доступа');
  end if;

  if v_player.id is not null then
    if v_player.status = 'blocked' then
      perform private.write_event(v_player.id, 'platform', 'login_blocked', 'роль по коду: ' || v_role);
      return private.fail('BLOCKED', 'Доступ заблокирован администратором');
    end if;
    -- ID администратора нельзя занять по коду игрока
    if v_role <> 'admin' and v_player.role = 'admin' then
      perform private.write_event(v_player.id, 'platform', 'login_blocked', 'код игрока для ID администратора');
      return private.fail('ADMIN_ID', 'Этот ID принадлежит администратору — введите код администратора');
    end if;
    -- Секрет устройства. У игроков, перенесённых из старой таблицы, его ещё нет — первый вход его создаёт.
    if exists (select 1 from private.player_devices where player_id = v_player.id)
       and not exists (select 1 from private.player_devices
                       where player_id = v_player.id and secret_hash = sha256(convert_to(coalesce(p_secret, ''), 'UTF8'))) then
      insert into private.login_attempts (key) values (v_key);
      perform private.write_event(v_player.id, 'platform', 'login_blocked', 'другое устройство');
      return private.fail('OTHER_DEVICE', 'Этот игрок привязан к другому устройству — войдите по коду переноса');
    end if;
    if not exists (select 1 from private.player_devices where player_id = v_player.id) then
      v_secret := private.add_device(v_player.id);
    end if;
    update public.players set role = v_role, name = case when v_name <> '' then v_name else name end where id = v_player.id;
  else
    loop
      v_player.id := 'P-' || private.random_code(6);
      insert into public.players (id, name, role) values (v_player.id, v_name, v_role) on conflict do nothing;
      exit when found;
    end loop;
    v_secret := private.add_device(v_player.id);
  end if;

  perform private.bind_session(v_player.id);
  perform private.write_event(v_player.id, 'platform', 'login', 'роль: ' || v_role);
  return jsonb_build_object('ok', true, 'data', private.profile_json(v_player.id) || jsonb_build_object('secret', v_secret));
end $$;

-- Код переноса: показать на старом устройстве, ввести на новом. Действует 10 минут, один раз.
create function public.create_link_code() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_code text := private.random_code(8);
begin
  delete from private.link_codes where player_id = v_player or expires_at < now();
  insert into private.link_codes (code_hash, player_id, expires_at)
  values (sha256(convert_to(v_code, 'UTF8')), v_player, now() + interval '10 minutes');
  return jsonb_build_object('code', v_code, 'expires_in', 600);
end $$;

create function public.login_with_link(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_player text; v_status text; v_secret text; v_key text;
begin
  if v_uid is null then return private.fail('AUTH_REQUIRED', 'Нет связи с сервером входа, попробуйте ещё раз'); end if;
  v_key := 'link:' || v_uid;
  perform pg_advisory_xact_lock(hashtext(v_key));
  if (select count(*) from private.login_attempts where key = v_key and at > now() - interval '10 minutes') >= 10 then
    return private.fail('TOO_MANY', 'Слишком много попыток. Попробуйте через 10 минут');
  end if;
  delete from private.link_codes
  where code_hash = sha256(convert_to(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')) and expires_at > now()
  returning player_id into v_player;
  if v_player is null then
    insert into private.login_attempts (key) values (v_key);
    return private.fail('BAD_CODE', 'Код переноса неверный или устарел');
  end if;
  select status into v_status from public.players where id = v_player;
  if v_status = 'blocked' then return private.fail('BLOCKED', 'Доступ заблокирован администратором'); end if;
  v_secret := private.add_device(v_player);
  perform private.bind_session(v_player);
  perform private.write_event(v_player, 'platform', 'login', 'перенос на другое устройство');
  return jsonb_build_object('ok', true, 'data', private.profile_json(v_player) || jsonb_build_object('secret', v_secret));
end $$;

create function public.current_profile() returns jsonb
language sql stable security definer set search_path = ''
as $$ select private.profile_json(private.current_player()) $$;

create function public.logout_player() returns void
language sql volatile security definer set search_path = ''
as $$ delete from private.player_sessions where auth_uid = (select auth.uid()) $$;

-- ───────────────────────── Очки и журнал ─────────────────────────

create function public.submit_score(p_app_id text, p_raw_score double precision, p_xp double precision) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_xp integer; v_total bigint; v_raw double precision := coalesce(p_raw_score, 0);
begin
  if p_xp is null or not (p_xp >= 0 and p_xp <= 1000000) then raise exception 'Некорректное значение XP'; end if;
  if v_raw in ('NaN', 'Infinity', '-Infinity') then v_raw := 0; end if;
  v_xp := round(p_xp);
  insert into public.scores (player_id, app_id, raw_score, xp) values (v_player, left(coalesce(p_app_id, ''), 64), v_raw, v_xp);
  update public.players set total_xp = total_xp + v_xp where id = v_player returning total_xp into v_total;
  return jsonb_build_object('total_xp', v_total);
end $$;

-- Время и автора ставит сервер; гость не может подделать ни игрока, ни вход.
create function public.log_event(p_app_id text, p_type text, p_details text default '', p_guest text default null) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_who text := private.current_player(); v_type text := left(coalesce(nullif(p_type, ''), 'event'), 40); v_details text := left(coalesce(p_details, ''), 300);
begin
  if v_who is null then
    v_who := case when p_guest ~ '^Гость [A-Z2-9]{6}$' then p_guest else 'Гость' end;
    if (select count(*) from (select 1 from public.app_events
          where created_at > now() - interval '10 minutes' and who like 'Гость%' limit 200) t) >= 200 then return; end if;
  end if;
  if v_type ~* '^login' then v_type := 'app_' || v_type; end if;
  if v_type = 'session' then
    v_details := case when v_details ~ '^\d{1,9}$' then least(86400, v_details::integer)::text else '0' end;
  end if;
  perform private.write_event(v_who, p_app_id, v_type, v_details);
end $$;

-- Статистика сессий: администратор видит ID и имена, остальные — обезличенные строки и себя.
create function public.session_stats() returns table (who text, name text, is_me boolean, app_id text, sessions bigint, seconds bigint, last_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with me as (select private.current_player() as id, private.is_admin() as adm)
  select case when me.adm or e.who = me.id then e.who else private.alias(e.who) end,
         case when me.adm or e.who = me.id then coalesce(p.name, '') else '' end,
         coalesce(e.who = me.id, false), e.app_id, e.n, e.sec, e.last_at
  from (
    select ev.who, ev.app_id, count(*) as n,
           sum(case when ev.details ~ '^\d{1,9}$' then ev.details::integer else 0 end)::bigint as sec, max(ev.created_at) as last_at
    from public.app_events ev where ev.type = 'session' group by ev.who, ev.app_id
  ) e
  cross join me
  left join public.players p on p.id = e.who
  order by e.sec desc limit 5000
$$;

-- ───────────────────────── Облачные сохранения ─────────────────────────

-- p_items: [{key, value, base}] — base: версия, от которой изменяли (0 — в облаке ключа не было).
-- Ответ по каждому ключу: {key, ok:true, rev} или {key, ok:false, rev, value} — в облаке уже другая версия.
create function public.push_saves(p_items jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); it jsonb; v_key text; v_val text; v_base bigint; v_rev bigint; r public.player_saves%rowtype; v_out jsonb := '[]';
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300 then raise exception 'Некорректный список сохранений'; end if;
  perform pg_advisory_xact_lock(hashtext('saves:' || v_player));
  for it in select * from jsonb_array_elements(p_items) loop
    v_key := it ->> 'key'; v_val := it ->> 'value'; v_base := coalesce((it ->> 'base')::bigint, 0); v_rev := null;
    select * into r from public.player_saves where player_id = v_player and key = v_key;
    if r.key is null then
      if (select count(*) from public.player_saves where player_id = v_player) >= 2000 then raise exception 'Слишком много сохранений'; end if;
      insert into public.player_saves (player_id, key, value) values (v_player, v_key, v_val) returning rev into v_rev;
    elsif r.value is not distinct from v_val then
      v_rev := r.rev;
    elsif r.rev = v_base then
      update public.player_saves set value = v_val, rev = rev + 1, updated_at = now()
      where player_id = v_player and key = v_key returning rev into v_rev;
    end if;
    v_out := v_out || case when v_rev is not null
      then jsonb_build_object('key', v_key, 'ok', true, 'rev', v_rev)
      else jsonb_build_object('key', v_key, 'ok', false, 'rev', r.rev, 'value', r.value) end;
  end loop;
  return v_out;
end $$;

-- ───────────────────────── Документы ─────────────────────────

create function public.save_doc(p_path text, p_content jsonb, p_base bigint default null) returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin(); v_ver bigint;
begin
  if p_content is null then raise exception 'Пустой документ'; end if;
  perform pg_advisory_xact_lock(hashtext('doc:' || p_path));
  select version into v_ver from public.content_docs where path = p_path;
  if v_ver is distinct from p_base and v_ver is not null then
    raise exception 'Файл уже изменён в другом месте — обновите список и повторите' using errcode = 'P0001', hint = 'CONFLICT';
  end if;
  insert into public.content_docs as d (path, content, updated_by) values (p_path, p_content, v_admin)
  on conflict (path) do update set content = excluded.content, version = d.version + 1, updated_at = now(), updated_by = v_admin
  returning version into v_ver;
  return v_ver;
end $$;

create function public.delete_doc(p_path text, p_base bigint default null) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  delete from public.content_docs where path = p_path and (p_base is null or version = p_base);
  if not found then raise exception 'Файл не найден или уже изменён' using errcode = 'P0001', hint = 'CONFLICT'; end if;
end $$;

-- ───────────────────────── Администратор ─────────────────────────

create function public.admin_update_player(p_id text, p_role text default null, p_status text default null) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  if p_id = v_admin then raise exception 'Свою роль и доступ менять нельзя — попросите другого администратора'; end if;
  update public.players set role = coalesce(p_role, role), status = coalesce(p_status, status) where id = p_id;
  if not found then raise exception 'Игрок не найден'; end if;
  if p_status = 'blocked' then delete from private.player_sessions where player_id = p_id; end if;
  perform private.write_event(v_admin, 'platform', 'admin_player', p_id || coalesce(' роль: ' || p_role, '') || coalesce(' статус: ' || p_status, ''));
end $$;

-- Игрок потерял устройство: следующий вход по ID и коду привяжет новое.
-- Вернуть игрока, который потерял телефон или пришёл с нового адреса сайта: код переноса на сутки, один раз.
create function public.admin_create_link_code(p_id text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin(); v_code text := private.random_code(8);
begin
  if not exists (select 1 from public.players where id = p_id) then raise exception 'Игрок не найден'; end if;
  delete from private.link_codes where player_id = p_id or expires_at < now();
  insert into private.link_codes (code_hash, player_id, expires_at)
  values (sha256(convert_to(v_code, 'UTF8')), p_id, now() + interval '24 hours');
  perform private.write_event(v_admin, 'platform', 'admin_player', p_id || ' код для входа');
  return jsonb_build_object('code', v_code, 'expires_in', 86400);
end $$;

create function public.admin_reset_devices(p_id text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  delete from private.player_devices where player_id = p_id;
  delete from private.player_sessions where player_id = p_id and player_id <> v_admin;
  perform private.write_event(v_admin, 'platform', 'admin_player', p_id || ' сброс устройств');
end $$;

create function public.admin_set_access_code(p_role text, p_code text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  perform private.set_access_code(p_role, p_code);
  perform private.write_event(v_admin, 'platform', 'admin_code', 'новый код: ' || p_role);
end $$;

-- ───────────────────────── Права ─────────────────────────

alter table public.players      enable row level security;
alter table public.scores       enable row level security;
alter table public.app_events   enable row level security;
alter table public.player_saves enable row level security;
alter table public.content_docs enable row level security;

create policy players_read on public.players for select to authenticated
  using (id = (select private.current_player()) or (select private.is_admin()));
create policy scores_read on public.scores for select to authenticated
  using (player_id = (select private.current_player()) or (select private.is_admin()));
create policy events_read on public.app_events for select to authenticated
  using ((select private.is_admin()));
create policy saves_read on public.player_saves for select to authenticated
  using (player_id = (select private.current_player()));
create policy docs_read on public.content_docs for select to anon, authenticated using (true);

revoke all on public.players, public.scores, public.app_events, public.player_saves, public.content_docs from anon, authenticated;
grant select on public.players, public.scores, public.app_events, public.player_saves to authenticated;
grant select on public.content_docs to anon, authenticated;

grant execute on function
  public.login_with_code(text, text, text, text), public.login_with_link(text), public.create_link_code(), public.logout_player(),
  public.submit_score(text, double precision, double precision), public.push_saves(jsonb),
  public.save_doc(text, jsonb, bigint), public.delete_doc(text, bigint),
  public.admin_update_player(text, text, text), public.admin_reset_devices(text), public.admin_create_link_code(text), public.admin_set_access_code(text, text)
to authenticated;
grant execute on function public.current_profile(), public.session_stats(), public.log_event(text, text, text, text) to anon, authenticated;
