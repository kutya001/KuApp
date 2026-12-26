/* KuApp · Telegram: один бот на сайт.
 *
 * Как устроено
 *   1. Токен лежит в supabase_vault («telegram_bot_token») и отдаётся только функции telegram (service_role). На сайте он не показывается.
 *   2. Бот подключён и отвечает → без привязки аккаунтом пользоваться нельзя: private.current_player() отвечает ошибкой TELEGRAM_REQUIRED.
 *      Не касается администратора, исключений и тех, кто уже привязал (players.tg_ok). Бот молчит 15 минут или токен отозван — требование
 *      снимается само, люди входят по паролю.
 *   3. Привязка: сайт выдаёт код на 10 минут, человек открывает с ним бота и нажимает «Да, это я». В базе — только отпечаток кода.
 *   4. Всё, что бот пишет, проходит через очередь private.tg_outbox; рассылает её функция telegram (/flush). Коды для пароля в очередь
 *      не кладутся: функция отправляет их сразу.
 *   5. Функции public.tg_* — только для service_role, telegram_* — для игрока, admin_telegram* — для администратора. */

create table private.telegram (
  id           boolean primary key default true check (id),
  status       text not null default 'off' check (status in ('off', 'on', 'down')),
  bot_id       bigint,
  bot          text not null default '',            -- имя бота без @
  title        text not null default '',
  hook         bytea,                               -- отпечаток секрета, с которым Telegram присылает сообщения
  url          text not null default '',            -- адрес функции telegram
  site         text not null default '',            -- адрес сайта для кнопок
  connected_at timestamptz,
  ok_at        timestamptz,                         -- последний удачный ответ Telegram
  sent_at      timestamptz,
  down_at      timestamptz,
  fails        integer not null default 0,
  pause_until  timestamptz,
  error        text not null default ''
);
insert into private.telegram default values;

create table private.tg_links (                     -- один аккаунт — один Telegram
  player_id text primary key references public.players (id) on delete cascade,
  user_id   bigint not null unique,                 -- он же номер личного чата
  name      text not null default '',
  active    boolean not null default true,          -- false — человек остановил бота: рассылок нет, вход остаётся
  linked_at timestamptz not null default now()
);
create table private.tg_people (                    -- настройки и пометки; нет строки — всё по умолчанию
  player_id  text primary key references public.players (id) on delete cascade,
  exempt     boolean not null default false,        -- нет Telegram: администратор разрешил входить без него
  asked_at   timestamptz,                           -- просит исключение
  seen_at    timestamptz,                           -- видел просьбу привязать
  stopped    boolean not null default false,        -- /stop
  off        text[] not null default '{}',          -- что выключено: diary, finance, net
  quiet      boolean not null default true,
  quiet_from smallint not null default 23 check (quiet_from between 0 and 23),
  quiet_to   smallint not null default 8 check (quiet_to between 0 and 23)
);
create table private.tg_codes (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('link', 'reset', 'change')),
  login      text not null default '',              -- reset: логин, как его ввели; строка есть и для несуществующего
  player_id  text references public.players (id) on delete cascade,
  hash       bytea not null,
  user_id    bigint,                                -- link: чат, который открыл код
  relink     boolean not null default false,        -- link: можно заменить прежний Telegram
  tries      smallint not null default 0,
  state      text not null default 'new' check (state in ('new', 'ask', 'done', 'no', 'busy')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes'
);
create index tg_codes_hash on private.tg_codes (hash) where kind = 'link';
create index tg_codes_player on private.tg_codes (player_id, kind, created_at desc);
create index tg_codes_login on private.tg_codes (login, created_at desc) where kind = 'reset';
create index tg_codes_created on private.tg_codes (created_at);

create table private.tg_requests (                  -- «прежнего чата нет»: ждёт решения администратора
  player_id text primary key references public.players (id) on delete cascade,
  id        uuid not null unique default gen_random_uuid(),
  why       text not null default '',
  at        timestamptz not null default now(),
  ok_at     timestamptz                             -- разрешили: неделю можно привязать новый
);
create table private.tg_tries (key text not null, at timestamptz not null default now());
create index tg_tries_key on private.tg_tries (key, at);
create table private.tg_updates (bot_id bigint not null, id bigint not null, at timestamptz not null default now(), primary key (bot_id, id));

create table private.tg_outbox (
  id            bigint generated always as identity primary key,
  chat_id       bigint not null,
  method        text not null default 'sendMessage',
  body          jsonb not null,                     -- после отправки стирается
  kind          text not null default 'msg',
  player_id     text references public.players (id) on delete cascade,
  from_id       text references public.players (id) on delete cascade,
  ref           text not null default '',
  due_at        timestamptz not null default now(),
  until_at      timestamptz,                        -- позже отправлять незачем
  tries         smallint not null default 0,
  claimed_until timestamptz,
  sent_at       timestamptz,
  dead          text,                               -- не доставлено и почему
  message_id    bigint,
  created_at    timestamptz not null default now()
);
create index tg_outbox_due on private.tg_outbox (due_at) where sent_at is null and dead is null;
create index tg_outbox_from on private.tg_outbox (from_id, created_at) where from_id is not null;
create index tg_outbox_player on private.tg_outbox (player_id);
create index tg_outbox_created on private.tg_outbox (created_at);

alter table private.telegram enable row level security;    -- без политик: читают и пишут только функции ниже
alter table private.tg_links enable row level security;
alter table private.tg_people enable row level security;
alter table private.tg_codes enable row level security;
alter table private.tg_requests enable row level security;
alter table private.tg_tries enable row level security;
alter table private.tg_updates enable row level security;
alter table private.tg_outbox enable row level security;

alter table private.rooms add column wait_until timestamptz;            -- комната по приглашению в Telegram ждёт до этого времени
create index rooms_wait on private.rooms (wait_until) where status = 'waiting' and wait_until is not null;
alter table public.players add column tg_ok boolean not null default false;      -- Telegram привязан или сделано исключение

/* ── Шлюз ── */
create function private.tg_required() returns boolean
language sql stable set search_path = ''
as $$ select t.status = 'on' and t.ok_at > now() - interval '15 minutes' from private.telegram t $$;

-- Кто вошёл, без требования Telegram: нужен профилю, привязке и выходу
create function private.tg_me() returns text
language sql stable security definer set search_path = ''
as $$
  select p.id from public.players p
  where p.auth_uid = (select auth.uid()) and p.status = 'active' and p.valid_iat <= coalesce((select (auth.jwt() ->> 'iat')::bigint), 0)
$$;
create function private.tg_need_me() returns text
language plpgsql stable set search_path = ''
as $$
declare v text := private.tg_me();
begin
  if v is null then raise exception 'Войдите в аккаунт, чтобы продолжить' using errcode = 'P0001', hint = 'AUTH_REQUIRED'; end if;
  return v;
end $$;
create function private.tg_gate(p_id text) returns boolean
language sql stable set search_path = ''
as $$ select coalesce((select not p.tg_ok and p.role <> 'admin' from public.players p where p.id = p_id) and private.tg_required(), false) $$;

/* Вызывается на каждый запрос. Привязанному игроку новая проверка ничего не стоит: tg_ok лежит в той же строке.
 * Непривязанному — ошибка, а не «никто»: пустой ответ прежняя копия сайта приняла бы за выход из аккаунта или пустое облако. */
create or replace function private.current_player() returns text
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id text; v_ok boolean;
begin
  if v_uid is null then return null; end if;
  select p.id, p.tg_ok or p.role = 'admin' into v_id, v_ok from public.players p
  where p.auth_uid = v_uid and p.status = 'active' and p.valid_iat <= coalesce((auth.jwt() ->> 'iat')::bigint, 0);
  if v_id is not null and not v_ok and private.tg_required() then
    raise exception 'Теперь KuApp работает вместе с Telegram. Обновите страницу и привяжите его, прогресс на месте' using errcode = 'P0001', hint = 'TELEGRAM_REQUIRED';
  end if;
  return v_id;
end $$;

create or replace function public.current_profile() returns jsonb
language sql stable security definer set search_path = ''
as $$ select private.profile_json(m.id) || jsonb_build_object('gate', private.tg_gate(m.id)) from (select private.tg_me() as id) m $$;

create or replace function public.session_start() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare p public.players;
begin
  select * into p from public.players where auth_uid = auth.uid();
  if p.id is null then return private.fail('AUTH_REQUIRED', 'Аккаунт удалён'); end if;
  if p.status = 'blocked' then return private.fail('BLOCKED', 'Доступ заблокирован администратором'); end if;
  update public.players set last_seen = now() where id = p.id;
  perform private.write_event(p.id, 'platform', 'login', '');
  return jsonb_build_object('ok', true, 'data', private.profile_json(p.id) || jsonb_build_object('gate', private.tg_gate(p.id)));
end $$;

create or replace function public.online_leave() returns void
language sql volatile security definer set search_path = ''
as $$ delete from private.online where player_id = private.tg_me() $$;

create or replace function private.can_listen(p_topic text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when me.id is null then false
    when p_topic like 'player:%' then substr(p_topic, 8) = me.id
    when p_topic like 'room:%' then exists (select 1 from private.rooms r where r.id = substr(p_topic, 6) and me.id = any (r.pids))
    else false end
  from (select case when private.tg_gate(i.id) then null else i.id end as id from (select private.tg_me() as id) i) me
$$;

-- Пропуск Claude: добавлена строка про Telegram
create or replace function private.require_guest(p_token text, p_scope text) returns text
language plpgsql volatile set search_path = ''
as $$
declare v_player text; v_grant bigint; v_used timestamptz; v_scope text;
begin
  select p.id, g.id, g.used_at, g.scope into v_player, v_grant, v_used, v_scope from private.connect_tokens t
    join private.connect_grants g on g.id = t.grant_id join public.players p on p.id = g.player_id
    where t.hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and t.kind = 'a' and t.expires_at > now()
      and p.status = 'active' and extract(epoch from g.created_at) >= p.valid_iat;
  if v_player is null then raise exception 'Доступ не разрешён или отключён' using errcode = 'P0001', hint = 'AUTH_REQUIRED'; end if;
  if private.tg_gate(v_player) then raise exception 'Сначала пользователь должен привязать Telegram: войти на сайт KuApp и нажать «Открыть Telegram»' using errcode = 'P0001', hint = 'TELEGRAM_REQUIRED'; end if;
  if p_scope <> '' and not p_scope = any (string_to_array(v_scope, ' ')) then
    raise exception 'К этому разделу доступа нет. Пусть пользователь отключит KuApp в настройках коннекторов Claude, подключит заново и отметит «%»', case p_scope when 'diary' then 'Мой дневник' else 'Мой учёт' end using errcode = 'P0001', hint = 'NO_SCOPE';
  end if;
  if p_scope <> '' then perform private.require_app(v_player, p_scope); end if;               -- права называются так же, как приложения
  if v_used < now() - interval '5 minutes' then update private.connect_grants set used_at = now() where id = v_grant; end if;
  return v_player;
end $$;

/* ── Мелочи ── */
create function private.tg_esc(p text) returns text
language sql immutable set search_path = '' as $$ select replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;') $$;
create function private.tg_hash(p text) returns bytea
language sql immutable set search_path = '' as $$ select sha256(convert_to(p, 'UTF8')) $$;
create function private.tg_digits() returns text
language sql volatile set search_path = ''
as $$ select lpad((('x' || encode(extensions.gen_random_bytes(6), 'hex'))::bit(48)::bigint % 1000000)::text, 6, '0') $$;

-- Не больше p_max попыток за p_for. true — можно, попытка записана
create function private.tg_limit(p_key text, p_max integer, p_for interval) returns boolean
language plpgsql volatile set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('tg:' || p_key));
  if (select count(*) from private.tg_tries where key = p_key and at > now() - p_for) >= p_max then return false; end if;
  insert into private.tg_tries (key) values (p_key);
  return true;
end $$;

create function private.tg_title(p_app text) returns text
language sql immutable set search_path = ''
as $$ select case p_app when 'diary' then 'Мой дневник' when 'finance' then 'Мой учёт' when 'tictac' then 'Крестики-нолики' when 'reversi' then 'Реверси' when 'billiard' then 'Русский бильярд'
  when 'sudoku' then 'Судоку' when 'wallrush' then 'Wall Rush' when 'battleship' then 'Морской бой' when 'net' then 'Игры по сети' else 'KuApp' end $$;

create function private.tg_is_quiet(p_on boolean, p_from integer, p_to integer) returns boolean
language sql stable set search_path = ''
as $$
  select case when not coalesce(p_on, true) or f = t then false when f < t then h >= f and h < t else h >= f or h < t end
  from (select coalesce(p_from, 23) f, coalesce(p_to, 8) t, extract(hour from now() at time zone 'Asia/Bishkek')::integer h) x
$$;
-- Когда писать, чтобы не разбудить: сейчас или в конце тихих часов
create function private.tg_awake(p_id text) returns timestamptz
language sql stable set search_path = ''
as $$
  select case when private.tg_is_quiet(s.quiet, s.quiet_from, s.quiet_to)
    then (select min(d) from (select ((now() at time zone 'Asia/Bishkek')::date + i + make_interval(hours => coalesce(s.quiet_to, 8)::integer)) at time zone 'Asia/Bishkek' d from generate_series(0, 1) i) q where d > now())
    else now() end
  from (select 1) o left join private.tg_people s on s.player_id = p_id
$$;

create function private.tg_btn(p_text text, p_data text) returns jsonb
language sql immutable set search_path = '' as $$ select jsonb_build_object('text', p_text, 'callback_data', p_data) $$;
create function private.tg_url(p_text text, p_path text default '/') returns jsonb
language sql stable set search_path = '' as $$ select jsonb_build_object('text', p_text, 'url', t.site || p_path) from private.telegram t $$;
create function private.tg_body(p_chat bigint, p_text text, p_keys jsonb default null) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('chat_id', p_chat, 'text', p_text, 'parse_mode', 'HTML', 'link_preview_options', '{"is_disabled":true}'::jsonb)
  || case when p_keys is null then '{}'::jsonb else jsonb_build_object('reply_markup', jsonb_build_object('inline_keyboard', p_keys)) end $$;

-- Поставить сообщение в очередь. p_keys — ряды кнопок
create function private.tg_say(p_chat bigint, p_text text, p_keys jsonb default null, p_kind text default 'msg', p_player text default null, p_due timestamptz default now(),
  p_until timestamptz default null, p_from text default null, p_ref text default '') returns void
language sql volatile set search_path = ''
as $$ insert into private.tg_outbox (chat_id, body, kind, player_id, due_at, until_at, from_id, ref) values (p_chat, private.tg_body(p_chat, p_text, p_keys), p_kind, p_player, p_due, p_until, p_from, p_ref) $$;

-- Разбудить функцию telegram: ответа не ждём. Нет pg_net (стенд) — очередь разберёт следующий /flush
create function private.tg_kick() returns void
language plpgsql volatile set search_path = ''
as $$
declare v_url text; v_key text;
begin
  select url into v_url from private.telegram where status <> 'off' and url <> '';
  if v_url is null or not exists (select 1 from pg_catalog.pg_namespace where nspname = 'net') then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'telegram_flush';
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2, timeout_milliseconds := 20000)'
    using v_url || '/flush', jsonb_build_object('content-type', 'application/json', 'x-flush-secret', v_key);
exception when others then null;
end $$;

create function private.tg_admins(p_text text) returns void
language plpgsql volatile set search_path = ''
as $$
begin
  perform private.tg_say(l.user_id, p_text, jsonb_build_array(jsonb_build_array(private.tg_url('Открыть в Управлении', '/?go=admin'))), 'admin', p.id, private.tg_awake(p.id))
  from public.players p join private.tg_links l on l.player_id = p.id and l.active where p.role = 'admin' and p.status = 'active';
end $$;
create function private.tg_who(p_id text) returns text
language sql stable set search_path = '' as $$ select private.tg_esc(p.name) || ', логин ' || coalesce(p.login, '—') from public.players p where p.id = p_id $$;
create function private.tg_person(p_id text) returns void
language sql volatile set search_path = '' as $$ insert into private.tg_people (player_id) values (p_id) on conflict do nothing $$;

/* ── Для игрока ── */
create function public.telegram_on() returns boolean
language sql stable security definer set search_path = '' as $$ select private.tg_required() $$;

-- Всё о моём Telegram: требование, привязка, код на экране, просьбы, настройки сообщений
create function public.telegram_state() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.tg_need_me(); v_gate boolean := private.tg_gate(v_me);
begin
  if v_gate then
    insert into private.tg_people as s (player_id, seen_at) values (v_me, now()) on conflict (player_id) do update set seen_at = now() where s.seen_at is null or s.seen_at < now() - interval '1 hour';
  end if;
  return (select jsonb_build_object('playerId', p.id, 'login', p.login, 'gate', v_gate, 'on', t.status <> 'off', 'works', private.tg_required(), 'bot', t.bot,
      'linked', l.player_id is not null, 'name', l.name, 'at', l.linked_at, 'active', coalesce(l.active, false), 'exempt', coalesce(s.exempt, false), 'asked', s.asked_at is not null,
      'code', (select case when c.state in ('new', 'ask') and c.expires_at < now() then 'old' else c.state end from private.tg_codes c where c.player_id = p.id and c.kind = 'link' order by c.created_at desc limit 1),
      'request', case when r.ok_at > now() - interval '7 days' then 'ok' when r.player_id is not null and r.ok_at is null then 'wait' end,
      'stopped', coalesce(s.stopped, false), 'off', coalesce(s.off, '{}'), 'quiet', coalesce(s.quiet, true), 'from', coalesce(s.quiet_from, 23), 'to', coalesce(s.quiet_to, 8))
    from public.players p cross join private.telegram t left join private.tg_links l on l.player_id = p.id left join private.tg_people s on s.player_id = p.id left join private.tg_requests r on r.player_id = p.id
    where p.id = v_me);
end $$;

-- Одноразовый код для бота. Уже привязан — только после кода из прежнего чата или разрешения администратора
create function public.telegram_link() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.tg_need_me(); v_code text := private.random_code(8); v_bot text; v_re boolean := false;
begin
  select bot into v_bot from private.telegram where status = 'on';
  if v_bot is null then raise exception 'Бот сейчас не работает. Попробуйте позже' using errcode = 'P0001', hint = 'TELEGRAM_OFF'; end if;
  if exists (select 1 from private.tg_links where player_id = v_me) then
    v_re := exists (select 1 from private.tg_codes where player_id = v_me and kind = 'change' and state = 'done' and created_at > now() - interval '20 minutes')
      or exists (select 1 from private.tg_requests where player_id = v_me and ok_at > now() - interval '7 days');
    if not v_re then raise exception 'Telegram уже привязан' using errcode = 'P0001', hint = 'LINKED'; end if;
  end if;
  if not private.tg_limit('link:' || v_me, 20, interval '1 hour') then raise exception 'Слишком много попыток. Подождите немного' using errcode = 'P0001', hint = 'TOO_MANY'; end if;
  delete from private.tg_codes where player_id = v_me and kind = 'link';
  insert into private.tg_codes (kind, player_id, hash, relink) values ('link', v_me, private.tg_hash('KU' || v_code), v_re);
  return jsonb_build_object('bot', v_bot, 'url', 'https://t.me/' || v_bot || '?start=KU' || v_code, 'code', 'KU ' || left(v_code, 4) || ' ' || right(v_code, 4), 'minutes', 10);
end $$;

create function public.telegram_ask() returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.tg_need_me();
begin
  if not private.tg_gate(v_me) then return; end if;
  perform private.tg_person(v_me); update private.tg_people set asked_at = now() where player_id = v_me;
  if private.tg_limit('ask:' || v_me, 1, interval '1 day') then
    perform private.tg_admins('<b>Просьба сделать исключение</b>' || chr(10) || private.tg_who(v_me) || ': нет Telegram'); perform private.tg_kick();
  end if;
end $$;

-- Код из прежнего чата: дальше можно привязать новый
create function public.telegram_change(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.tg_need_me(); c private.tg_codes;
begin
  select * into c from private.tg_codes where player_id = v_me and kind = 'change' order by created_at desc limit 1 for update;
  if c.id is null or c.expires_at < now() or c.state <> 'new' or c.tries >= 5 then return private.fail('CODE_OLD', 'Этот код больше не действует. Запросите новый'); end if;
  if private.tg_hash(c.id || ':' || regexp_replace(coalesce(p_code, ''), '\D', '', 'g')) = c.hash then
    update private.tg_codes set state = 'done' where id = c.id; return '{"ok":true}';
  end if;
  update private.tg_codes set tries = tries + 1 where id = c.id;
  return private.fail('BAD_CODE', 'Код не подошёл. ' || case when c.tries >= 4 then 'Запросите новый' else 'Осталось попыток: ' || 4 - c.tries end);
end $$;

-- Что присылать и когда молчать; null — оставить как есть
create function public.telegram_prefs(p_off text[] default null, p_quiet boolean default null, p_from integer default null, p_to integer default null, p_stopped boolean default null) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player();
begin
  if not coalesce(p_off, '{}') <@ array['diary', 'finance', 'net'] or coalesce(p_from, 0) not between 0 and 23 or coalesce(p_to, 0) not between 0 and 23 then raise exception 'Настройка указана неверно'; end if;
  perform private.tg_person(v_me);
  update private.tg_people set off = coalesce(p_off, off), quiet = coalesce(p_quiet, quiet), quiet_from = coalesce(p_from, quiet_from), quiet_to = coalesce(p_to, quiet_to), stopped = coalesce(p_stopped, stopped) where player_id = v_me;
end $$;

-- Администратор узнаёт о каждом новом игроке
create function private.tg_newbie() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.tg_admins('<b>Новый игрок</b>' || chr(10) || private.tg_who(new.id)); perform private.tg_kick(); return null;
exception when others then return null;                 -- регистрация важнее сообщения
end $$;
create trigger tg_newbie after insert on public.players for each row execute function private.tg_newbie();

/* ── Приглашения ── */
-- Игроки для приглашения: по имени или точному логину; сначала те, кто на сайте
create function public.players_find(p_find text default '') returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.require_player(); v text := lower(btrim(left(coalesce(p_find, ''), 40))); v_like text := '%' || replace(replace(replace(v, '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', private.public_name(t.id, t.name, true), 'xp', t.total_xp, 'online', t.here, 'app', case when t.here then t.app_id end, 'seen', t.last_seen)
      order by t.here desc, t.last_seen desc nulls last, t.id), '[]')
    from (select p.id, p.name, p.total_xp, p.last_seen, o.app_id, private.is_online(o.seen_at) as here from public.players p left join private.online o on o.player_id = p.id
      where p.status = 'active' and p.id <> v_me and p.auth_uid is not null and (v = '' or lower(p.name) like v_like or p.login = v)
      order by 6 desc, p.last_seen desc nulls last, p.id limit 30) t);
end $$;

-- Можно ли сейчас написать этому человеку о приглашении
create function private.tg_can_invite(p_from text, p_to text) returns bigint
language sql stable set search_path = ''
as $$
  select l.user_id from private.tg_links l join public.players p on p.id = l.player_id left join private.tg_people s on s.player_id = l.player_id
  where l.player_id = p_to and p.status = 'active' and l.active and private.tg_required() and not coalesce(s.stopped, false) and not 'net' = any (coalesce(s.off, '{}'))
    and not private.tg_is_quiet(s.quiet, s.quiet_from, s.quiet_to)
$$;

/* В сети — приглашение на экран, как прежде. Не в сети — в Telegram, и комната ждёт 10 минут.
 * Почему до человека не дозваться (нет Telegram, выключил, ночь), пригласившему не говорим. */
create or replace function public.invite_send(p_to text, p_room text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); i private.invites; v_here boolean; v_chat bigint; v_app text;
begin
  if p_to = v_me then raise exception 'Пригласить можно только другого игрока'; end if;
  select private.game_app(game) into v_app from private.rooms where id = p_room and pids[1] = v_me and status = 'waiting' and (wait_until is null or wait_until > now());
  if v_app is null then raise exception 'Комната уже закрыта'; end if;
  v_here := exists (select 1 from private.online o join public.players p on p.id = o.player_id where p.id = p_to and p.status = 'active' and private.is_online(o.seen_at));
  if not v_here then
    v_chat := private.tg_can_invite(v_me, p_to);
    if v_chat is null then raise exception 'Игрок уже вышел с сайта, сейчас до него не дозваться' using errcode = 'P0001', hint = 'UNREACHABLE'; end if;
  end if;
  if not private.can_open(p_to, v_app) then raise exception 'Этому игроку эта игра не открыта'; end if;
  perform pg_advisory_xact_lock(hashtext('invite:' || v_me));
  if (select count(*) from private.invites where from_id = v_me and created_at > now() - interval '1 minute') >= 10
     or exists (select 1 from private.invites where from_id = v_me and to_id = p_to and room_id = p_room and created_at > now() - interval '10 seconds') then
    raise exception 'Слишком часто. Подождите немного';
  end if;
  if not v_here then
    perform pg_advisory_xact_lock(hashtext('invited:' || p_to));
    if exists (select 1 from private.tg_outbox where kind = 'invite' and from_id = v_me and player_id = p_to and created_at > now() - interval '10 minutes') then
      raise exception 'Приглашение уже отправлено. Повторить можно через 10 минут' using errcode = 'P0001', hint = 'TOO_MANY';
    end if;
    if (select count(*) from private.tg_outbox where kind = 'invite' and from_id = v_me and player_id = p_to and created_at > now() - interval '1 day') >= 3
       or (select count(*) from private.tg_outbox where kind = 'invite' and from_id = v_me and created_at > now() - interval '1 day') >= 20
       or (select count(*) from private.tg_outbox where kind = 'invite' and player_id = p_to and created_at > now() - interval '1 day') >= 10 then
      raise exception 'На сегодня приглашений достаточно. Попробуйте завтра' using errcode = 'P0001', hint = 'TOO_MANY';
    end if;
  end if;
  insert into private.invites (from_id, to_id, room_id) values (v_me, p_to, p_room)
  on conflict (from_id, to_id) do update set id = gen_random_uuid(), room_id = excluded.room_id, created_at = now() returning * into i;
  if v_here then perform private.send('player:' || p_to, 'invite', private.invite_json(i)); return jsonb_build_object('id', i.id); end if;
  update private.rooms set wait_until = now() + interval '10 minutes', updated_at = now() where id = p_room;
  perform private.tg_say(v_chat, '<b>' || private.tg_esc(private.room_name(v_me)) || ' зовёт в игру</b>' || chr(10) || private.tg_title(v_app) || '. Комната ждёт 10 минут.',
    jsonb_build_array(jsonb_build_array(private.tg_url('Играть', '/?play=' || v_app || '&room=' || p_room), private.tg_btn('Не сейчас', 'd:' || i.id))),
    'invite', p_to, now(), now() + interval '9 minutes', v_me, p_room);
  perform private.tg_kick();
  return jsonb_build_object('id', i.id, 'via', 'telegram', 'reply', exists (select 1 from private.tg_links where player_id = v_me and active));
end $$;

-- Отказ: и с сайта, и кнопкой в Telegram
create function private.tg_decline(p_id uuid, p_me text) returns boolean
language plpgsql volatile set search_path = ''
as $$
declare i private.invites;
begin
  delete from private.invites where id = p_id and to_id = p_me returning * into i;
  if i.id is null then return false; end if;
  perform private.send('player:' || i.from_id, 'declined', jsonb_build_object('name', private.room_name(p_me), 'by', p_me, 'room', i.room_id));
  perform private.tg_say(l.user_id, private.tg_esc(private.room_name(p_me)) || ': сейчас не может. ' || private.tg_title(private.game_app(r.game)) || '.', null, 'msg', i.from_id)
    from private.rooms r join private.tg_links l on l.player_id = i.from_id and l.active
    where r.id = i.room_id and r.wait_until is not null;
  return true;
end $$;
create or replace function public.invite_decline(p_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$ begin perform private.tg_decline(p_id, private.require_player()); perform private.tg_kick(); end $$;

-- Вернуться в свою комнату: хозяин закрыл сайт, пока ждал ответа из Telegram. null — комната не моя
create function public.room_back(p_id text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.require_player(); r private.rooms; v_seat integer;
begin
  select * into r from private.rooms where id = upper(btrim(p_id)) and updated_at > now() - interval '6 hours' and status in ('waiting', 'playing') and (status = 'playing' or wait_until is null or wait_until > now());
  v_seat := coalesce(array_position(r.pids, v_me), 0) - 1;
  if r.id is null or v_seat < 0 then return null; end if;
  return private.room_json(r, v_seat) || jsonb_build_object('token', r.tokens[v_seat + 1]);
end $$;

-- Соперник пришёл по приглашению из Telegram: опоздавшему — отказ, хозяину — сообщение. Закрыл ли он сайт, точно не узнать, поэтому пишем всегда
create function private.tg_room() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.wait_until < now() then raise exception 'Комната % не найдена или уже закрыта', new.id; end if;
  perform private.send('player:' || new.pids[1], 'joined', jsonb_build_object('id', new.id || ':in', 'name', new.names[2], 'room', new.id, 'app', private.game_app(new.game)));
  perform private.tg_say(l.user_id, '<b>' || private.tg_esc(new.names[2]) || ': уже в комнате</b>' || chr(10) || private.tg_title(private.game_app(new.game)),
      jsonb_build_array(jsonb_build_array(private.tg_url('Играть', '/?play=' || private.game_app(new.game) || '&room=' || new.id))), 'msg', new.pids[1], now(), now() + interval '10 minutes')
  from private.tg_links l where l.player_id = new.pids[1] and l.active;
  perform private.tg_kick();
  return new;
end $$;
create trigger tg_room before update on private.rooms for each row when (old.status = 'waiting' and new.status = 'playing' and new.wait_until is not null) execute function private.tg_room();

/* ── «Мой учёт»: напоминания по пробегу живут в сохранении игрока. По разу: «скоро» и «пора» ── */
create function private.tg_finance() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_ev jsonb; v_log jsonb; e jsonb; v_left double precision; v_key text; v_keep text[] := '{}';
begin
  begin
    select value::jsonb -> 'ev' into v_ev from public.player_saves where player_id = new.player_id and key = 'finance_extra' and value is not null;
    select value::jsonb -> 'log' into v_log from public.player_saves where player_id = new.player_id and key = 'finance_auto' and value is not null;
    if jsonb_typeof(v_ev) = 'array' and jsonb_typeof(v_log) = 'array' then
      for e in select x from jsonb_array_elements(v_ev) x where coalesce(x ->> 'ok', '') in ('', 'false', '0') limit 200 loop
        select (e ->> 'km')::double precision - (x ->> 'km')::double precision into v_left from jsonb_array_elements(v_log) with ordinality q(x, n) where x ->> 'c' = e ->> 'c' order by n desc limit 1;
        if v_left is null or v_left > coalesce((e ->> 'b')::double precision, 0) and v_left > 0 then continue; end if;
        v_key := left('ev:' || (e ->> 'id'), 70) || case when v_left <= 0 then ':late' else ':soon' end; v_keep := v_keep || v_key;
        if not exists (select 1 from private.reminders where player_id = new.player_id and app = 'finance' and key = v_key) then
          perform private.remind(new.player_id, 'finance', v_key, now(), left(e ->> 'n', 200) || case when v_left <= 0 then ': пора' else ': осталось ' || round(v_left) || ' км' end);
        end if;
      end loop;
    end if;
    delete from private.reminders where player_id = new.player_id and app = 'finance' and key like 'ev:%' and not key = any (v_keep);
  exception when others then null;                      -- запись учёта важнее напоминания
  end;
  return null;
end $$;
create trigger tg_finance after insert or update on public.player_saves for each row when (new.key in ('finance_extra', 'finance_auto')) execute function private.tg_finance();

/* ── Разговор с ботом ── */
create function private.tg_link_done(c private.tg_codes, p_user bigint, p_name text) returns text
language plpgsql volatile set search_path = ''
as $$
declare p public.players; v_old bigint;
begin
  select * into p from public.players where id = c.player_id and status = 'active' for update;
  select user_id into v_old from private.tg_links where player_id = c.player_id;
  if p.id is null or (v_old is not null and v_old <> p_user and not c.relink) then return 'old'; end if;
  begin
    insert into private.tg_links as l (player_id, user_id, name) values (p.id, p_user, p_name)
    on conflict (player_id) do update set user_id = excluded.user_id, name = excluded.name, active = true, linked_at = now();
  exception when unique_violation then return 'busy';
  end;
  update public.players set tg_ok = true where id = p.id;
  perform private.tg_person(p.id);
  update private.tg_people set asked_at = null where player_id = p.id;
  delete from private.tg_requests where player_id = p.id; delete from private.tg_codes where player_id = p.id and kind = 'change';
  perform private.write_event(p.id, 'platform', 'telegram', case when v_old is null then 'привязан' else 'сменён' end);
  if v_old <> p_user then perform private.tg_say(v_old, 'К аккаунту <b>' || p.login || '</b> привязан другой Telegram. Сюда сообщения больше не придут.'); end if;
  return 'done';
end $$;

create function private.tg_busy(p_user bigint) returns text
language sql stable set search_path = ''
as $$ select 'Этот Telegram уже привязан к аккаунту <b>' || coalesce(p.login, '') || '</b>. Один Telegram подходит только к одному аккаунту.' || chr(10) || 'Забыли пароль от него? Нажмите на сайте «Забыли пароль?».'
  from private.tg_links l join public.players p on p.id = l.player_id where l.user_id = p_user $$;

create function private.tg_text(p_user bigint, p_name text, p_text text) returns void
language plpgsql volatile set search_path = ''
as $$
declare v_cmd text := lower(split_part(split_part(btrim(p_text), ' ', 1), '@', 1)); v_code text; l private.tg_links; c private.tg_codes; s private.tg_people; v_login text; v_site jsonb := jsonb_build_array(jsonb_build_array(private.tg_url('Открыть KuApp')));
begin
  select * into l from private.tg_links where user_id = p_user;
  v_code := upper(regexp_replace(case when v_cmd = '/start' then substr(btrim(p_text), 7) else p_text end, '[^A-Za-z0-9]', '', 'g'));
  if v_code ~ '^KU[A-Z2-9]{8}$' then
    if (select count(*) from private.tg_tries where key = 'start:' || p_user and at > now() - interval '1 hour') >= 10 then
      perform private.tg_say(p_user, 'Слишком много попыток. Подождите час и возьмите на сайте новый код.'); return;
    end if;
    select * into c from private.tg_codes where kind = 'link' and hash = private.tg_hash(v_code) for update;
    if c.id is null or c.expires_at < now() or c.state not in ('new', 'ask') or c.user_id <> p_user then
      insert into private.tg_tries (key) values ('start:' || p_user);
      perform private.tg_say(p_user, 'Этот код не подходит: он действует 10 минут и только один раз. Вернитесь на сайт и возьмите новый.', v_site); return;
    end if;
    if l.player_id = c.player_id then
      update private.tg_links set active = true, name = p_name where user_id = p_user; update private.tg_codes set state = 'done' where id = c.id;
      perform private.tg_say(p_user, 'Этот Telegram уже привязан к вашему аккаунту.', v_site); return;
    end if;
    if l.player_id is not null then
      update private.tg_codes set state = 'busy' where id = c.id; perform private.tg_say(p_user, private.tg_busy(p_user), v_site); return;
    end if;
    update private.tg_codes set state = 'ask', user_id = p_user where id = c.id;
    perform private.tg_say(p_user, 'Привязать этот Telegram к аккаунту <b>' || private.tg_who(c.player_id) || '</b> на KuApp?' || chr(10) || 'Если вы этого не просили, нажмите «Нет».',
      jsonb_build_array(jsonb_build_array(private.tg_btn('Да, это я', 'y:' || c.id), private.tg_btn('Нет', 'n:' || c.id))), 'msg', null, now(), c.expires_at);
    return;
  end if;
  if l.player_id is null then
    perform private.tg_say(p_user, 'Это бот сайта KuApp. Чтобы привязать Telegram, войдите на сайт и нажмите «Открыть Telegram».', v_site); return;
  end if;
  perform private.tg_person(l.player_id); if not l.active then update private.tg_links set active = true where user_id = p_user; end if;
  if v_cmd = '/stop' then
    update private.tg_people set stopped = true where player_id = l.player_id;
    perform private.tg_say(p_user, 'Напоминания и приглашения выключены. Коды для пароля приходить будут.' || chr(10) || 'Включить снова: /start');
  elsif v_cmd = '/start' then
    update private.tg_people set stopped = false where player_id = l.player_id;
    perform private.tg_say(p_user, 'Напоминания включены. /reminders покажет, что я присылаю, /stop выключит всё.', v_site);
  else
    select * into s from private.tg_people where player_id = l.player_id; select login into v_login from public.players where id = l.player_id;
    perform private.tg_say(p_user, '<b>Что я присылаю</b>' || chr(10) || (select string_agg(n || ': ' || case when s.stopped or a = any (s.off) then 'нет' else 'да' end, chr(10) order by o)
        from (values (1, 'diary', 'Мой дневник'), (2, 'finance', 'Мой учёт'), (3, 'net', 'Приглашения в игру')) x(o, a, n))
      || chr(10) || 'Тихие часы: ' || case when s.quiet then lpad(s.quiet_from::text, 2, '0') || ':00–' || lpad(s.quiet_to::text, 2, '0') || ':00' else 'выключены' end || chr(10) || 'Аккаунт: ' || v_login || chr(10) || chr(10)
      || case when s.stopped then '/start включит снова.' else '/stop выключит всё, кроме кодов для пароля.' end, v_site);
  end if;
end $$;

-- Нажата кнопка. Ответ — короткая надпись поверх чата
create function private.tg_press(p_user bigint, p_name text, p_data text) returns text
language plpgsql volatile set search_path = ''
as $$
declare v_act text := left(coalesce(p_data, ''), 2); v_ref text := substr(coalesce(p_data, ''), 3); c private.tg_codes; l private.tg_links; r private.tg_requests; m private.reminders; v text; v_site jsonb := jsonb_build_array(jsonb_build_array(private.tg_url('Вернуться в KuApp')));
begin
  select * into l from private.tg_links where user_id = p_user;
  if v_act in ('y:', 'n:', 'x:', 'c:', 'd:') and v_ref !~ '^[0-9a-f-]{36}$' or v_act = 's:' and v_ref !~ '^\d{1,18}$' then return 'Кнопка устарела'; end if;
  if v_act in ('y:', 'n:') then
    select * into c from private.tg_codes where id = v_ref::uuid and kind = 'link' and user_id = p_user and state = 'ask' for update;
    if c.id is null or c.expires_at < now() then return 'Код устарел. Возьмите на сайте новый'; end if;
    if v_act = 'n:' then
      update private.tg_codes set state = 'no' where id = c.id; perform private.tg_say(p_user, 'Хорошо, ничего не привязано.'); return 'Отменено';
    end if;
    v := private.tg_link_done(c, p_user, p_name);
    update private.tg_codes set state = case v when 'old' then 'no' else v end where id = c.id;
    if v = 'busy' then perform private.tg_say(p_user, private.tg_busy(p_user), v_site); return 'Этот Telegram уже занят'; end if;
    if v = 'old' then return 'Код устарел. Возьмите на сайте новый'; end if;
    perform private.tg_say(p_user, 'Готово: Telegram привязан к аккаунту <b>' || (select login from public.players where id = c.player_id) || '</b>.' || chr(10) || 'Сюда придут коды для пароля, приглашения и напоминания. Что присылать, выбирается в настройках сайта.', v_site);
    return 'Готово';
  end if;
  if l.player_id is null then return 'Кнопка устарела'; end if;
  if v_act = 'x:' then                                                    -- «Это не я»: код для пароля или смены Telegram
    update private.tg_codes set expires_at = now() where id = v_ref::uuid and player_id = l.player_id and kind in ('reset', 'change') and state = 'new' and expires_at > now();
    if not found then return 'Код уже не действует'; end if;
    perform private.tg_say(p_user, 'Отменено, код больше не действует. Никому не называйте коды из этого чата.'); return 'Отменено';
  elsif v_act = 'c:' then                                                 -- «Это не я»: смена без кода
    delete from private.tg_requests where id = v_ref::uuid and player_id = l.player_id returning * into r;
    if r.player_id is null then return 'Просьбы уже нет'; end if;
    delete from private.tg_codes where player_id = l.player_id and kind = 'link';
    perform private.tg_say(p_user, 'Отменено: Telegram остаётся прежним. Кто-то знает ваш пароль — смените его на сайте.', v_site);
    perform private.tg_admins('<b>Смена Telegram отменена</b>' || chr(10) || private.tg_who(l.player_id) || ': из прежнего чата ответили «Это не я».'); return 'Отменено';
  elsif v_act = 'd:' then
    if not private.tg_decline(v_ref::uuid, l.player_id) then return 'Приглашение уже не действует'; end if;
    perform private.tg_say(p_user, 'Хорошо, передали.'); return 'Передали';
  elsif v_act = 's:' then
    select * into m from private.reminders where id = v_ref::bigint and player_id = l.player_id;
    if m.id is null then return 'Напоминания уже нет'; end if;
    perform private.remind(l.player_id, m.app, left('~' || ltrim(m.key, '~'), 80), now() + interval '1 hour', m.text); return 'Напомню через час';
  end if;
  return 'Кнопка устарела';
end $$;

-- Сообщение от Telegram. Повтор того же update_id ничего не делает
create function public.tg_hook(p_secret text, p_update jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare t private.telegram; m jsonb := p_update -> 'message'; q jsonb := p_update -> 'callback_query'; b jsonb := p_update -> 'my_chat_member'; f jsonb; v_user bigint; v_name text; v_say text;
begin
  select * into t from private.telegram;
  if t.status = 'off' or t.hook is null or private.tg_hash(coalesce(p_secret, '')) <> t.hook then return '{"ok":false}'; end if;
  insert into private.tg_updates (bot_id, id) select t.bot_id, (p_update ->> 'update_id')::bigint where p_update ->> 'update_id' is not null on conflict do nothing;
  if not found then return '{"ok":true,"calls":[]}'; end if;
  f := coalesce(m, q, b) -> 'from';
  if coalesce(m #>> '{chat,type}', q #>> '{message,chat,type}', b #>> '{chat,type}', '') <> 'private' or f is null or coalesce((f ->> 'is_bot')::boolean, false) then return '{"ok":true,"calls":[]}'; end if;
  v_user := (f ->> 'id')::bigint; v_name := left(btrim(regexp_replace(coalesce(f ->> 'first_name', '') || ' ' || coalesce(f ->> 'last_name', ''), '[[:cntrl:]]', '', 'g')), 40);
  if m is not null then perform private.tg_text(v_user, v_name, left(coalesce(m ->> 'text', ''), 200)); return '{"ok":true,"calls":[]}'; end if;
  if b is not null then update private.tg_links set active = coalesce(b #>> '{new_chat_member,status}', '') not in ('kicked', 'left') where user_id = v_user; return '{"ok":true,"calls":[]}'; end if;
  v_say := private.tg_press(v_user, v_name, q ->> 'data');
  return jsonb_build_object('ok', true, 'calls', jsonb_build_array(jsonb_build_object('method', 'answerCallbackQuery', 'body', jsonb_build_object('callback_query_id', q ->> 'id', 'text', v_say)),
    jsonb_build_object('method', 'editMessageReplyMarkup', 'body', jsonb_build_object('chat_id', v_user, 'message_id', q #> '{message,message_id}', 'reply_markup', '{"inline_keyboard":[]}'::jsonb))));
end $$;

/* ── Подключение бота ── */
create function private.tg_secret(p_name text, p_value text) returns void
language plpgsql volatile set search_path = ''
as $$
declare v_id uuid;
begin
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then perform vault.create_secret(p_value, p_name); else perform vault.update_secret(v_id, p_value); end if;
end $$;
create function public.tg_token() returns jsonb
language sql stable security definer set search_path = ''
as $$ select jsonb_build_object('token', (select decrypted_secret from vault.decrypted_secrets where name = 'telegram_bot_token'), 'bot_id', t.bot_id, 'status', t.status) from private.telegram t $$;

create function public.tg_connect(p_admin text, p_token text, p_bot_id bigint, p_bot text, p_title text, p_hook text, p_url text, p_site text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.tg_secret('telegram_bot_token', p_token);
  update private.telegram set status = 'on', bot_id = p_bot_id, bot = p_bot, title = left(p_title, 80), hook = private.tg_hash(p_hook), url = p_url, site = rtrim(p_site, '/'),
    connected_at = clock_timestamp(), ok_at = now(), down_at = null, fails = 0, pause_until = null, error = '';
  perform private.write_event(p_admin, 'platform', 'admin_telegram', 'бот подключён: @' || p_bot);
end $$;
create function public.tg_disconnect(p_admin text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update private.telegram set status = 'off', hook = null, down_at = null, fails = 0, error = '';
  perform private.tg_secret('telegram_bot_token', 'отключён');             -- сначала затираем: удаление может быть запрещено
  begin delete from vault.secrets where name = 'telegram_bot_token'; exception when others then null; end;
  update private.tg_outbox set dead = 'бот отключён', body = '{}' where sent_at is null and dead is null;
  delete from private.tg_codes;
  perform private.write_event(p_admin, 'platform', 'admin_telegram', 'бот отключён');
end $$;

/* ── Рассылка ── */
create function public.tg_flush_ok(p_secret text) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select private.tg_hash(decrypted_secret) = private.tg_hash(coalesce(p_secret, '')) from vault.decrypted_secrets where name = 'telegram_flush'), false) $$;

create function private.tg_down(p_error text) returns void
language sql volatile set search_path = '' as $$ update private.telegram set status = 'down', down_at = now(), error = p_error where status = 'on' $$;

-- Напоминания, которым пора. Дневник ставит время сам человек — приходит и ночью; остальное ждёт утра
create function private.tg_due() returns setof bigint
language sql stable set search_path = ''
as $$
  select r.id from private.reminders r left join private.tg_people s on s.player_id = r.player_id
  where r.sent_at is null and r.due_at <= now() and (r.app = 'diary' or not private.tg_is_quiet(s.quiet, s.quiet_from, s.quiet_to)) order by r.due_at limit 300
$$;
create function private.tg_prepare() returns void
language plpgsql volatile set search_path = ''
as $$
declare r private.rooms;
begin
  with mine as (select id from private.reminders where id in (select private.tg_due()) and sent_at is null for update skip locked),
    due as (update private.reminders x set sent_at = now() from mine where x.id = mine.id returning x.*),
    can as (select d.*, l.user_id, row_number() over w as n, count(*) over (partition by d.player_id) as total from due d
      join private.tg_links l on l.player_id = d.player_id and l.active join public.players p on p.id = d.player_id and p.status = 'active' left join private.tg_people s on s.player_id = d.player_id
      where d.due_at > now() - interval '1 day' and not coalesce(s.stopped, false) and not d.app = any (coalesce(s.off, '{}')) window w as (partition by d.player_id order by d.due_at, d.id))
  insert into private.tg_outbox (chat_id, body, kind, player_id, until_at)
  select user_id, private.tg_body(user_id,
      case when total = 1 then '<b>' || private.tg_title(min(app)) || '</b>' || chr(10) || private.tg_esc(min(text))
        else '<b>Напоминания</b>' || chr(10) || string_agg(private.tg_title(app) || ': ' || private.tg_esc(text), chr(10) order by n) || case when total > 10 then chr(10) || 'и ещё ' || total - 10 else '' end end,
      case when total = 1 then jsonb_build_array(jsonb_build_array(private.tg_url('Открыть', '/?app=' || min(app)), private.tg_btn('Напомнить через час', 's:' || min(id)))) else jsonb_build_array(jsonb_build_array(private.tg_url('Открыть KuApp'))) end),
    'remind', player_id, now() + interval '1 day' from can where n <= 10 group by player_id, user_id, total;
  -- комната не дождалась ответа: закрыть, а в приглашении вместо «Играть» — «Позвать в ответ»
  for r in update private.rooms set status = 'closed', ver = ver + 1, updated_at = now() where status = 'waiting' and wait_until < now() returning * loop
    perform private.room_notify(r);
    insert into private.tg_outbox (chat_id, method, body, kind, player_id, until_at)
    select o.chat_id, 'editMessageText', private.tg_body(o.chat_id, '<b>' || private.tg_esc(r.names[1]) || ': приглашение в игру</b>' || chr(10) || private.tg_title(private.game_app(r.game)) || '. Эта комната уже закрылась.',
        jsonb_build_array(jsonb_build_array(private.tg_url('Позвать в ответ', '/?play=' || private.game_app(r.game) || '&call=' || o.from_id)))) || jsonb_build_object('message_id', o.message_id), 'edit', o.player_id, now() + interval '1 hour'
    from private.tg_outbox o where o.kind = 'invite' and o.ref = r.id and o.message_id is not null and o.from_id = r.pids[1];
  end loop;
end $$;

-- Взять порцию. Строки помечаются на две минуты: два одновременных /flush не отправят одно и то же
create function public.tg_claim(p_limit integer default 25) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare t private.telegram; v_rows jsonb := '[]'; v_check boolean;
begin
  select * into t from private.telegram;
  if t.status = 'off' then return '{"rows":[]}'; end if;
  v_check := t.status = 'down' or t.ok_at < now() - interval '4 minutes';
  if t.status = 'on' and coalesce(t.pause_until, now()) <= now() then
    perform private.tg_prepare();
    update private.tg_outbox set dead = 'поздно', body = '{}' where sent_at is null and dead is null and due_at <= now() and until_at < now();
    with take as (select id from private.tg_outbox where sent_at is null and dead is null and due_at <= now() and coalesce(claimed_until, '-infinity') < now() order by due_at, id limit least(greatest(p_limit, 1), 100) for update skip locked),
      got as (update private.tg_outbox o set claimed_until = now() + interval '2 minutes', tries = tries + 1 from take where o.id = take.id returning o.id, o.method, o.body)
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'method', method, 'body', body) order by id), '[]') into v_rows from got;
  end if;
  if v_check then                                                         -- раз в несколько минут, а не на каждое сообщение
    delete from private.tg_updates where at < now() - interval '3 days'; delete from private.tg_tries where at < now() - interval '2 days';
    delete from private.tg_codes where created_at < now() - interval '1 day'; delete from private.tg_outbox where created_at < now() - interval '30 days';
  end if;
  return jsonb_build_object('rows', v_rows, 'check', v_check, 'epoch', t.connected_at, 'hook', t.url || '/hook', 'token', (select decrypted_secret from vault.decrypted_secrets where name = 'telegram_bot_token'));
end $$;

-- Итог отправки: [{id, ok, message_id, code, retry}]. p_epoch — с каким подключением слали: ответ по прежнему токену новый бот не остановит
create function public.tg_done(p_epoch timestamptz, p_results jsonb) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare r record; v_ok boolean := false; v_net boolean := false; v_dead boolean := false; v_wait integer := 0;
begin
  for r in select x.*, o.chat_id, o.tries from jsonb_to_recordset(p_results) x(id bigint, ok boolean, message_id bigint, code integer, retry integer) join private.tg_outbox o on o.id = x.id order by x.id loop
    if r.ok then v_ok := true; update private.tg_outbox set sent_at = now(), body = '{}', message_id = r.message_id, claimed_until = null where id = r.id;
    elsif r.code in (401, 404) then v_dead := true; update private.tg_outbox set claimed_until = null, tries = tries - 1 where id = r.id;
    elsif r.code = 403 then                                               -- человек остановил бота: рассылок нет, вход остаётся
      v_ok := true; update private.tg_outbox set dead = 'бот остановлен', body = '{}' where id = r.id; update private.tg_links set active = false where user_id = r.chat_id;
    elsif r.code = 429 then v_wait := greatest(v_wait, least(coalesce(r.retry, 5), 3600)); update private.tg_outbox set claimed_until = null, tries = tries - 1, due_at = now() + make_interval(secs => greatest(coalesce(r.retry, 5), 1)) where id = r.id;
    elsif r.code between 400 and 499 then v_ok := true; update private.tg_outbox set dead = 'Telegram не принял', body = '{}' where id = r.id;
    else
      v_net := true;
      update private.tg_outbox set claimed_until = null, due_at = now() + make_interval(secs => least(3600, 30 * 2 ^ tries)), dead = case when tries >= 8 then 'нет связи' end where id = r.id;
    end if;
  end loop;
  if (select connected_at from private.telegram) is distinct from p_epoch then return; end if;
  if v_wait > 0 then update private.telegram set pause_until = now() + make_interval(secs => v_wait); end if;
  if v_dead then perform private.tg_down('Токен отозван');
  elsif v_ok then update private.telegram set ok_at = now(), sent_at = now(), fails = 0;
  elsif v_net then update private.telegram set fails = fails + 1; if (select fails from private.telegram) >= 3 then perform private.tg_down('Telegram не отвечает'); end if; end if;
end $$;

create function public.tg_health(p_epoch timestamptz, p_ok boolean, p_code integer default 0) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare t private.telegram;
begin
  select * into t from private.telegram for update;
  if t.connected_at is distinct from p_epoch or t.status = 'off' then return; end if;
  if p_ok then
    update private.telegram set status = 'on', ok_at = now(), fails = 0, down_at = null, error = '';
    if t.status = 'down' then perform private.tg_admins('Бот снова работает. Вход опять вместе с Telegram.'); end if;
  elsif p_code in (401, 404) then perform private.tg_down('Токен отозван');
  elsif p_code = 409 then perform private.tg_down('Бот подключён к другому адресу. Подключите его заново');
  elsif p_code <> 429 then update private.telegram set fails = fails + 1; if t.fails >= 2 then perform private.tg_down('Telegram не отвечает'); end if; end if;
end $$;

-- Раз в минуту (pg_cron): будить функцию, только если есть что делать
create function private.tg_tick() returns void
language plpgsql volatile set search_path = ''
as $$
begin
  if exists (select 1 from private.telegram t where t.status = 'down' or t.status = 'on' and (t.ok_at < now() - interval '4 minutes'
      or exists (select 1 from private.tg_outbox where sent_at is null and dead is null and due_at <= now()) or exists (select 1 from private.tg_due())
      or exists (select 1 from private.rooms where status = 'waiting' and wait_until < now()))) then perform private.tg_kick(); end if;
end $$;

/* ── Забытый пароль и смена Telegram: вызывают функции account и telegram ── */
create function public.tg_allow(p_key text, p_max integer, p_minutes integer) returns boolean
language sql volatile security definer set search_path = '' as $$ select private.tg_limit(p_key, p_max, make_interval(mins => p_minutes)) $$;

/* Код для нового пароля. Строка заводится и для несуществующего логина: ответы, счётчики и сроки у всех одинаковые.
 * send — что отправить; его видит только функция. */
create function public.tg_reset_ask(p_login text, p_ip text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_login text := left(lower(btrim(coalesce(p_login, ''))), 40); v_code text := private.tg_digits(); v_id uuid := gen_random_uuid(); v_player text; v_chat bigint;
begin
  if not private.tg_required() then return private.fail('TELEGRAM_OFF', 'Сейчас пароль через Telegram не восстановить. Попросите администратора выдать новый'); end if;
  if v_login = '' then return private.fail('BAD_LOGIN', 'Введите логин'); end if;
  if not private.tg_limit('reset-ip:' || p_ip, 20, interval '1 hour') then return private.fail('TOO_MANY', 'Слишком много попыток. Подождите час'); end if;
  if (select count(*) from private.tg_tries where key = 'reset:' || v_login and at > now() - interval '1 minute') > 0 then return private.fail('TOO_MANY', 'Новый код можно запросить через минуту'); end if;
  if (select count(*) from private.tg_tries where key = 'reset:' || v_login and at > now() - interval '1 hour') >= 5 or not private.tg_limit('reset:' || v_login, 10, interval '1 day') then
    return private.fail('TOO_MANY', 'Слишком много кодов подряд. Попробуйте позже или попросите администратора');
  end if;
  select p.id, l.user_id into v_player, v_chat from public.players p join private.tg_links l on l.player_id = p.id
    where p.login = v_login and p.status = 'active' and p.auth_uid is not null and not exists (select 1 from private.tg_requests r where r.player_id = p.id and r.ok_at > now() - interval '7 days');
  update private.tg_codes set expires_at = now() where kind = 'reset' and login = v_login and expires_at > now();
  insert into private.tg_codes (id, kind, login, player_id, hash) values (v_id, 'reset', v_login, v_player, private.tg_hash(v_id || ':' || v_code));
  return jsonb_build_object('ok', true, 'send', case when v_chat is not null then private.tg_body(v_chat, 'Код для нового пароля на KuApp:' || chr(10) || '<code>' || v_code || '</code>' || chr(10) || 'Действует 10 минут. Никому его не называйте.',
    jsonb_build_array(jsonb_build_array(private.tg_btn('Это не я', 'x:' || v_id)))) end);
end $$;

create function public.tg_reset_check(p_login text, p_code text, p_ip text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare c private.tg_codes; v_uid uuid;
begin
  if not private.tg_limit('code-ip:' || p_ip, 60, interval '1 hour') then return private.fail('TOO_MANY', 'Слишком много попыток. Подождите час'); end if;
  select * into c from private.tg_codes where kind = 'reset' and login = left(lower(btrim(coalesce(p_login, ''))), 40) order by created_at desc limit 1 for update;
  if c.id is null or c.expires_at < now() or c.state <> 'new' or c.tries >= 5 then return private.fail('CODE_OLD', 'Этот код больше не действует. Запросите новый'); end if;
  if private.tg_hash(c.id || ':' || regexp_replace(coalesce(p_code, ''), '\D', '', 'g')) = c.hash and c.player_id is not null then
    select auth_uid into v_uid from public.players where id = c.player_id and status = 'active';
    if v_uid is not null then update private.tg_codes set state = 'done' where id = c.id; return jsonb_build_object('ok', true, 'uid', v_uid, 'id', c.id); end if;
  end if;
  update private.tg_codes set tries = tries + 1 where id = c.id;
  return private.fail('BAD_CODE', 'Код не подошёл. ' || case when c.tries >= 4 then 'Запросите новый' else 'Осталось попыток: ' || 4 - c.tries end);
end $$;

-- Пароль сменён: выйти везде, предупредить. Не сменён — код снова годится
create function public.tg_reset_done(p_id uuid, p_ok boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text;
begin
  if not p_ok then update private.tg_codes set state = 'new' where id = p_id and kind = 'reset' and state = 'done'; return; end if;
  delete from private.tg_codes where id = p_id and kind = 'reset' and state = 'done' returning player_id into v_player;
  if v_player is null then return; end if;
  perform private.end_sessions(v_player); delete from private.connect_grants where player_id = v_player;
  perform private.write_event(v_player, 'platform', 'telegram', 'новый пароль по коду');
  perform private.tg_say(user_id, 'Пароль изменён. Если это были не вы, запросите на сайте новый код и напишите администратору.', null, 'msg', v_player) from private.tg_links where player_id = v_player;
  perform private.tg_kick();
end $$;

create function public.tg_change_ask(p_player text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_code text := private.tg_digits(); v_id uuid := gen_random_uuid(); v_chat bigint; v_login text;
begin
  select l.user_id, p.login into v_chat, v_login from private.tg_links l join public.players p on p.id = l.player_id where l.player_id = p_player;
  if v_chat is null or not private.tg_required() then return private.fail('TELEGRAM_OFF', 'Бот сейчас не работает. Попробуйте позже'); end if;
  if (select count(*) from private.tg_tries where key = 'change:' || p_player and at > now() - interval '1 minute') > 0 or not private.tg_limit('change:' || p_player, 5, interval '1 hour') then
    return private.fail('TOO_MANY', 'Новый код можно запросить через минуту, но не больше пяти в час');
  end if;
  delete from private.tg_codes where player_id = p_player and kind = 'change';
  insert into private.tg_codes (id, kind, player_id, hash) values (v_id, 'change', p_player, private.tg_hash(v_id || ':' || v_code));
  return jsonb_build_object('ok', true, 'send', private.tg_body(v_chat, 'Кто-то меняет Telegram у аккаунта <b>' || v_login || '</b>. Код для подтверждения:' || chr(10) || '<code>' || v_code || '</code>' || chr(10) || 'Никому его не называйте.',
    jsonb_build_array(jsonb_build_array(private.tg_btn('Это не я, отменить', 'x:' || v_id)))));
end $$;

-- Прежнего чата нет. Пароль уже проверила функция
create function public.tg_change_request(p_player text, p_why text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_id uuid; v_chat bigint; v_login text;
begin
  select l.user_id, p.login into v_chat, v_login from private.tg_links l join public.players p on p.id = l.player_id where l.player_id = p_player;
  if v_chat is null then return private.fail('NOT_FOUND', 'Telegram не привязан'); end if;
  if not private.tg_limit('request:' || p_player, 3, interval '1 day') then return private.fail('TOO_MANY', 'Просьба уже отправлена. Дождитесь ответа администратора'); end if;
  insert into private.tg_requests as r (player_id, why) values (p_player, left(btrim(regexp_replace(coalesce(p_why, ''), '[[:cntrl:]<>]', ' ', 'g')), 200))
    on conflict (player_id) do update set id = gen_random_uuid(), why = excluded.why, at = now(), ok_at = null returning id into v_id;
  perform private.tg_say(v_chat, 'Для аккаунта <b>' || v_login || '</b> просят привязать новый Telegram без кода. Решит администратор.', jsonb_build_array(jsonb_build_array(private.tg_btn('Это не я, отменить', 'c:' || v_id))), 'msg', p_player);
  perform private.tg_admins('<b>Просят сменить Telegram</b>' || chr(10) || private.tg_who(p_player) || ': прежнего чата нет, пароль введён верно.' || chr(10) || 'Сначала убедитесь, что это тот самый человек.');
  return '{"ok":true}';
end $$;

/* ── Управление ── */
create function public.admin_telegram() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  return (select jsonb_build_object('me', v_admin, 'status', t.status, 'works', private.tg_required(), 'bot', t.bot, 'title', t.title, 'connected', t.connected_at, 'ok', t.ok_at, 'sent', t.sent_at, 'down', coalesce(t.down_at, t.ok_at), 'error', t.error,
      'queue', (select count(*) from private.tg_outbox where sent_at is null and dead is null), 'bad', (select count(*) from private.tg_outbox where dead is not null and dead <> 'бот отключён' and created_at > now() - interval '1 day'),
      'linked', (select count(*) from private.tg_links), 'players', (select count(*) from public.players where status = 'active' and auth_uid is not null),
      'left', (select count(*) from public.players where status = 'active' and auth_uid is not null and not tg_ok and role <> 'admin'),
      'mine', (select jsonb_build_object('name', name, 'active', active) from private.tg_links where player_id = v_admin),
      'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'login', p.login, 'why', r.why, 'at', r.at) order by r.at), '[]') from private.tg_requests r join public.players p on p.id = r.player_id where r.ok_at is null),
      'issues', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(p.name, '—'), 'text', o.dead, 'kind', o.kind, 'at', o.created_at) order by o.id desc), '[]')
        from (select * from private.tg_outbox where dead is not null and dead <> 'бот отключён' and created_at > now() - interval '7 days' order by id desc limit 20) o left join public.players p on p.id = o.player_id))
    from private.telegram t);
end $$;
create function public.admin_telegram_people(p_find text default '') returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v text := '%' || replace(replace(replace(lower(btrim(coalesce(p_find, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'login', x.login, 'exempt', x.exempt, 'asked', x.asked_at, 'seen', x.seen_at) order by x.asked_at desc nulls last, x.name), '[]')
    from (select p.id, p.name, p.login, coalesce(s.exempt, false) as exempt, case when not coalesce(s.exempt, false) then s.asked_at end as asked_at, s.seen_at from public.players p left join private.tg_people s on s.player_id = p.id
      where p.status = 'active' and p.auth_uid is not null and p.role <> 'admin' and not exists (select 1 from private.tg_links l where l.player_id = p.id) and (lower(p.name) like v or p.login like v)
      order by 5 desc nulls last, p.name limit 100) x);
end $$;
create function public.admin_telegram_exempt(p_id text, p_on boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  if not exists (select 1 from public.players where id = p_id) then raise exception 'Игрок не найден'; end if;
  perform private.tg_person(p_id); update private.tg_people set exempt = p_on, asked_at = null where player_id = p_id;
  update public.players set tg_ok = p_on or exists (select 1 from private.tg_links where player_id = p_id) where id = p_id;
  perform private.write_event(v_admin, 'platform', 'admin_telegram', p_id || case when p_on then ': вход без Telegram' else ': Telegram снова обязателен' end);
end $$;
create function public.admin_telegram_decide(p_id text, p_yes boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  if p_yes then update private.tg_requests set ok_at = now() where player_id = p_id and ok_at is null; else delete from private.tg_requests where player_id = p_id and ok_at is null; end if;
  if not found then raise exception 'Этой просьбы уже нет'; end if;
  perform private.write_event(v_admin, 'platform', 'admin_telegram', p_id || case when p_yes then ': можно сменить Telegram' else ': смена Telegram отклонена' end);
end $$;
create function public.tg_test(p_admin text) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.tg_say(user_id, 'Проверка связи: всё работает.', null, 'msg', p_admin) from private.tg_links where player_id = p_admin; return found;
end $$;

/* ── Права ── */
revoke all on all tables in schema private from public, anon, authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('private', 'public') and (p.proname like 'tg\_%' or p.proname like 'telegram\_%' or p.proname like 'admin\_telegram%' or p.proname in ('players_find', 'room_back')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to %I', f.sig, case when f.proname like 'tg\_%' then 'service_role' else 'authenticated' end); end if;
  end loop;
end $$;
grant execute on function public.telegram_on() to anon;               -- окну входа: есть ли «Забыли пароль?» через Telegram

/* ── Секрет рассылки и расписание ── */
-- Секрет придумывает сама база: его никто не видит и никуда не вписывает
do $$ begin if not exists (select 1 from vault.secrets where name = 'telegram_flush') then perform private.tg_secret('telegram_flush', encode(extensions.gen_random_bytes(32), 'hex')); end if; end $$;
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then execute 'create extension if not exists pg_net with schema extensions'; end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    execute $q$select cron.schedule('kuapp-telegram', '* * * * *', 'select private.tg_tick()')$q$;
  end if;
end $$;
