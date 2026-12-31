/* KuApp · чат: общий для всех вошедших и свой в каждой комнате сетевой игры.
 *
 *   · Таблицы закрыты. Читают и пишут только функции chat_*: они узнают игрока сами (private.current_player) и проверяют, можно ли ему в чат.
 *   · Комнату читает и пишет только её участник: мало знать код — нужны и место за игроком (rooms.pids), и токен этого места, и чтобы человек не вышел из партии.
 *   · По каналу Realtime «chat:all» и «chat:КОД» идёт только сигнал «есть новое», без текста: сам текст отдаёт chat_feed и каждый раз проверяет права.
 *   · Уведомление в Telegram — по просьбе отправителя и только из общего чата, через обычную очередь private.tg_outbox. Его получают те, кто привязал
 *     Telegram и не выключил «Чат» в настройках; ночью оно ждёт утра. Чаще, чем разрешено ниже, уведомления не уходят, а само сообщение уходит всегда.
 *   · Хранится: в общем чате 1000 последних сообщений и не дольше 90 дней, в комнате — 200 и столько же, сколько сама комната. */

create table private.chat_messages (
  id         bigint generated always as identity primary key,
  uid        uuid not null,                              -- придумывает отправитель: повтор той же отправки не удвоит сообщение
  room_id    text references private.rooms (id) on delete cascade,      -- null — общий чат
  ch         text generated always as (coalesce(room_id, 'all')) stored,
  player_id  text not null references public.players (id) on delete cascade,
  text       text not null check (char_length(text) <= 500),
  notified   integer,                                    -- скольким отправлено уведомление; null — не просили или нельзя
  created_at timestamptz not null default now(),
  gone_at    timestamptz,                                -- удалено: текст стёрт
  unique (player_id, uid)
);
create index chat_messages_ch on private.chat_messages (ch, id);
create index chat_messages_room on private.chat_messages (room_id) where room_id is not null;
create index chat_messages_player on private.chat_messages (player_id, created_at);
create index chat_messages_gone on private.chat_messages (ch, gone_at) where gone_at is not null;
create index chat_messages_told on private.chat_messages (created_at) where notified is not null;

create table private.chat_people (                       -- нет строки — ничего не прочитано, писать можно
  player_id   text primary key references public.players (id) on delete cascade,
  read_id     bigint not null default 0,                 -- последнее прочитанное в общем чате
  muted_until timestamptz                                -- писать запрещено до
);
alter table private.chat_messages enable row level security;      -- без политик: читают и пишут только функции ниже
alter table private.chat_people enable row level security;

/* ── Кому можно ── */
-- Пускать ли игрока в чат. Здесь — всем действующим; детские аккаунты добавит своя миграция
create function private.chat_allowed(p_player text) returns boolean
language sql stable set search_path = ''
as $$ select exists (select 1 from public.players p where p.id = p_player and p.status = 'active') $$;

create function private.chat_me() returns text
language plpgsql stable set search_path = ''
as $$
declare v_me text := private.require_player();
begin
  if not private.chat_allowed(v_me) then raise exception 'Чат для этого аккаунта закрыт' using errcode = 'P0001', hint = 'CHAT_OFF'; end if;
  return v_me;
end $$;

-- Комната, если игрок сидит в ней сейчас. Чужая и несуществующая отвечают одинаково
create function private.chat_room(p_me text, p_room text, p_token uuid) returns private.rooms
language plpgsql stable set search_path = ''
as $$
declare r private.rooms; v_seat integer;
begin
  select * into r from private.rooms where id = upper(btrim(p_room)) and updated_at > now() - interval '6 hours';
  v_seat := coalesce(array_position(r.pids, p_me), 0) - 1;
  if r.id is null or v_seat < 0 or p_token is null or r.tokens[v_seat + 1] is distinct from p_token or coalesce((r.state -> 'left' ->> v_seat) = 'true', false) then
    raise exception 'Вы не участник этой комнаты' using errcode = 'P0001', hint = 'NOT_MEMBER';
  end if;
  return r;
end $$;

create or replace function private.can_listen(p_topic text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when me.id is null then false
    when p_topic like 'player:%' then substr(p_topic, 8) = me.id
    when p_topic like 'room:%' then exists (select 1 from private.rooms r where r.id = substr(p_topic, 6) and me.id = any (r.pids))
    when p_topic = 'chat:all' then private.chat_allowed(me.id)
    when p_topic like 'chat:%' then private.chat_allowed(me.id) and exists (select 1 from private.rooms r where r.id = substr(p_topic, 6) and me.id = any (r.pids))
    else false end
  from (select case when private.tg_gate(i.id) then null else i.id end as id from (select private.tg_me() as id) i) me
$$;

/* ── Чтение ── */
-- Сколько непрочитанных в общем чате, не больше 100. null — чат закрыт
create function private.chat_unread(p_me text) returns integer
language sql stable set search_path = ''
as $$
  select case when private.chat_allowed(p_me) then (select count(*)::integer from (select 1 from private.chat_messages m
    where m.ch = 'all' and m.gone_at is null and m.player_id <> p_me and m.id > coalesce((select read_id from private.chat_people where player_id = p_me), 0)
      and m.created_at > (select created_at from public.players where id = p_me) limit 100) x) end
$$;

create function private.chat_json(m private.chat_messages) returns jsonb
language sql stable set search_path = ''
as $$ select jsonb_build_object('id', m.id, 'uid', m.uid, 'who', m.player_id, 'name', private.room_name(m.player_id), 'text', m.text, 'at', private.ms(m.created_at)) $$;

/* Порция ленты. Без границ — последние; p_after — новее, p_before — старше. Всегда по возрастанию.
 * gone — что удалили за последние 10 минут: у кого лента открыта, уберёт это с экрана. p_read — общий чат на экране, прочитано до конца порции. */
create function public.chat_feed(p_room text default null, p_token uuid default null, p_after bigint default null, p_before bigint default null, p_limit integer default 40, p_read boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.chat_me(); r private.rooms; v_ch text := 'all'; v_n integer := least(greatest(coalesce(p_limit, 40), 1), 100); v_ids bigint[]; v_more boolean; v_last bigint;
begin
  if p_room is not null then r := private.chat_room(v_me, p_room, p_token); v_ch := r.id; end if;
  if p_after is not null then
    v_ids := array(select m.id from private.chat_messages m where m.ch = v_ch and m.gone_at is null and m.id > p_after order by m.id limit v_n + 1);
  else
    v_ids := array(select m.id from private.chat_messages m where m.ch = v_ch and m.gone_at is null and (p_before is null or m.id < p_before) order by m.id desc limit v_n + 1);
  end if;
  v_more := cardinality(v_ids) > v_n; v_ids := v_ids[1:v_n]; v_last := (select max(i) from unnest(v_ids) i);
  if p_read and p_room is null and v_last is not null then
    insert into private.chat_people as c (player_id, read_id) values (v_me, v_last) on conflict (player_id) do update set read_id = excluded.read_id where c.read_id < excluded.read_id;
  end if;
  return jsonb_build_object('items', (select coalesce(jsonb_agg(private.chat_json(m) order by m.id), '[]') from private.chat_messages m where m.id = any (v_ids)), 'more', v_more,
    'gone', (select coalesce(jsonb_agg(g.id), '[]') from (select id from private.chat_messages where ch = v_ch and gone_at > now() - interval '10 minutes' order by gone_at desc limit 100) g),
    'unread', private.chat_unread(v_me), 'open', r.id is null or r.status <> 'closed', 'now', private.ms(now()),
    'me', (select jsonb_build_object('id', p.id, 'admin', p.role = 'admin', 'muted', case when c.muted_until > now() then private.ms(c.muted_until) end, 'linked', coalesce(l.active, false), 'tg', private.tg_required(), 'notify', not 'chat' = any (coalesce(s.off, '{}')))
      from public.players p left join private.chat_people c on c.player_id = p.id left join private.tg_links l on l.player_id = p.id left join private.tg_people s on s.player_id = p.id where p.id = v_me));
end $$;

/* ── Отправка ── */
-- Уведомить в Telegram. Возвращает, скольким; −1 — слишком часто. Ссылки, имена с @ и команды Telegram сделал бы нажимаемыми: разрываем их невидимым знаком
create function private.chat_tell(m private.chat_messages) returns integer
language plpgsql volatile set search_path = ''
as $$
declare v_n integer; v_text text := left(m.text, 300) || case when char_length(m.text) > 300 then '…' else '' end;
begin
  if not private.tg_required() then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('chat-tell'));
  if exists (select 1 from private.chat_messages where notified is not null and (player_id = m.player_id and created_at > now() - interval '10 minutes' or created_at > now() - interval '1 minute'))
     or (select count(*) filter (where player_id = m.player_id) >= 5 or count(*) >= 30 from private.chat_messages where notified is not null and created_at > now() - interval '1 day') then return -1; end if;
  v_text := private.tg_esc(regexp_replace(v_text, '([.@/#:])(?=\S)', '\1' || chr(8288), 'g'));
  perform private.tg_say(l.user_id, '<b>' || private.tg_esc(private.room_name(m.player_id)) || ' пишет в чате</b>' || chr(10) || v_text, jsonb_build_array(jsonb_build_array(private.tg_url('Открыть чат', '/?go=chat'))),
      'chat', p.id, private.tg_awake(p.id), private.tg_awake(p.id) + interval '12 hours', m.player_id, m.id::text)
    from public.players p join private.tg_links l on l.player_id = p.id and l.active left join private.tg_people s on s.player_id = p.id
    where p.id <> m.player_id and private.chat_allowed(p.id) and not coalesce(s.stopped, false) and not 'chat' = any (coalesce(s.off, '{}'))
      and not exists (select 1 from private.tg_outbox o where o.player_id = p.id and o.kind = 'chat' and o.sent_at is null and o.dead is null);      -- прежнее ещё ждёт утра: второго не надо
  get diagnostics v_n = row_count;
  update private.chat_messages set notified = v_n where id = m.id;
  if v_n > 0 then perform private.tg_kick(); end if;
  return v_n;
end $$;

create function public.chat_send(p_id uuid, p_text text, p_room text default null, p_token uuid default null, p_notify boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.chat_me(); r private.rooms; m private.chat_messages; v_text text; v_until timestamptz; v_told integer;
begin
  if p_id is null then raise exception 'Не указан номер сообщения'; end if;
  if p_room is not null then r := private.chat_room(v_me, p_room, p_token); end if;
  perform pg_advisory_xact_lock(hashtext('chat:' || v_me));
  select * into m from private.chat_messages where player_id = v_me and uid = p_id;
  if m.id is not null then
    if m.room_id is distinct from r.id then raise exception 'Этот номер сообщения уже занят'; end if;
    return private.chat_json(m) || jsonb_build_object('told', m.notified, 'gone', m.gone_at is not null);
  end if;
  select muted_until into v_until from private.chat_people where player_id = v_me and muted_until > now();
  if v_until is not null then raise exception 'Администратор запретил вам писать в чат' using errcode = 'P0001', hint = 'MUTED'; end if;
  if r.status = 'closed' then raise exception 'Комната уже закрыта' using errcode = 'P0001', hint = 'ROOM_CLOSED'; end if;
  -- управляющие знаки и знаки, которые переворачивают строку, не нужны; пустых строк подряд — не больше одной
  v_text := regexp_replace(replace(coalesce(p_text, ''), chr(13), ''), '[' || chr(1) || '-' || chr(9) || chr(11) || '-' || chr(31) || chr(127) || '-' || chr(159) || chr(8206) || chr(8207) || chr(8232) || '-' || chr(8238) || chr(8294) || '-' || chr(8297) || ']', ' ', 'g');
  v_text := btrim(regexp_replace(v_text, '\n\s*\n\s*', chr(10) || chr(10), 'g'), ' ' || chr(10) || chr(160) || chr(8203) || chr(8288) || chr(65279));
  if v_text = '' then raise exception 'Напишите что-нибудь' using errcode = 'P0001', hint = 'EMPTY'; end if;
  if char_length(v_text) > 500 then raise exception 'Не больше 500 знаков' using errcode = 'P0001', hint = 'TOO_LONG'; end if;
  if (select count(*) filter (where created_at > now() - interval '10 seconds') >= 5 or count(*) >= 20 from private.chat_messages where player_id = v_me and created_at > now() - interval '1 minute') then
    raise exception 'Слишком часто. Подождите немного' using errcode = 'P0001', hint = 'TOO_MANY';
  end if;
  perform pg_advisory_xact_lock(hashtext('chat-ch:' || coalesce(r.id, 'all')));      -- номера становятся видны строго по порядку: читающий «новее N» ничего не пропустит
  insert into private.chat_messages (uid, room_id, player_id, text) values (p_id, r.id, v_me, v_text) returning * into m;
  delete from private.chat_messages where ch = m.ch and (id <= (select id from private.chat_messages where ch = m.ch order by id desc offset case when r.id is null then 1000 else 200 end limit 1) or created_at < now() - interval '90 days');
  if p_notify and r.id is null then v_told := private.chat_tell(m); end if;
  perform private.send('chat:' || m.ch, 'new', jsonb_build_object('id', m.id, 'who', v_me));
  return private.chat_json(m) || jsonb_build_object('told', v_told, 'gone', false);
end $$;

/* ── Порядок ── */
create function public.chat_delete(p_id bigint) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); m private.chat_messages;
begin
  select * into m from private.chat_messages where id = p_id for update;
  if m.id is null or m.player_id <> v_me and not private.is_admin() then raise exception 'Удалить можно только своё сообщение' using errcode = 'P0001', hint = 'FORBIDDEN'; end if;
  if m.gone_at is not null then return; end if;
  update private.chat_messages set gone_at = now(), text = '' where id = m.id;
  delete from private.tg_outbox where kind = 'chat' and ref = m.id::text and sent_at is null and coalesce(claimed_until, '-infinity') < now();      -- ещё не ушло — и не уйдёт
  if m.player_id <> v_me then perform private.write_event(v_me, 'platform', 'admin_chat', 'удалено сообщение игрока ' || m.player_id); end if;
  perform private.send('chat:' || m.ch, 'gone', jsonb_build_object('id', m.id));
end $$;

-- Запретить писать: на сколько часов; 0 — снова можно, null — навсегда
create function public.chat_mute(p_player text, p_hours integer default null) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  if not exists (select 1 from public.players where id = p_player) then raise exception 'Игрок не найден'; end if;
  if p_player = v_admin then raise exception 'Себе запретить нельзя'; end if;
  insert into private.chat_people as c (player_id, muted_until) values (p_player, case when p_hours = 0 then null else now() + make_interval(hours => least(greatest(coalesce(p_hours, 876000), 1), 876000)) end)
    on conflict (player_id) do update set muted_until = excluded.muted_until;
  perform private.write_event(v_admin, 'platform', 'admin_chat', p_player || case when p_hours = 0 then ': снова может писать' when p_hours is null then ': писать запрещено' else ': писать запрещено, часов: ' || p_hours end);
end $$;
create function public.chat_muted() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'login', p.login, 'until', private.ms(c.muted_until)) order by p.name), '[]') from private.chat_people c join public.players p on p.id = c.player_id where c.muted_until > now());
end $$;

-- Получать ли уведомления о чате: та же настройка, что в «Что присылать в Telegram»
create function public.chat_prefs(p_notify boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.chat_me();
begin
  perform private.tg_person(v_me);
  update private.tg_people set off = array_remove(off, 'chat') || case when p_notify then '{}'::text[] else array['chat'] end where player_id = v_me;
end $$;

/* ── Общие функции, которым теперь известен чат ── */
create or replace function public.telegram_prefs(p_off text[] default null, p_quiet boolean default null, p_from integer default null, p_to integer default null, p_stopped boolean default null) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player();
begin
  if not coalesce(p_off, '{}') <@ array['diary', 'finance', 'net', 'visits', 'chat'] or coalesce(p_from, 0) not between 0 and 23 or coalesce(p_to, 0) not between 0 and 23 then raise exception 'Настройка указана неверно'; end if;
  perform private.tg_person(v_me);
  update private.tg_people set off = coalesce(p_off, off), quiet = coalesce(p_quiet, quiet), quiet_from = coalesce(p_from, quiet_from), quiet_to = coalesce(p_to, quiet_to), stopped = coalesce(p_stopped, stopped) where player_id = v_me;
end $$;

-- Отметка «я на сайте» заодно приносит счётчик чата: отдельного запроса меню не нужно
create or replace function public.online_ping(p_app text default '') returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.current_player();
begin
  if v_me is null then return null; end if;
  insert into private.online (player_id, app_id) values (v_me, left(coalesce(p_app, ''), 64))
  on conflict (player_id) do update set app_id = excluded.app_id, seen_at = now();
  update public.players set last_seen = now() where id = v_me and (last_seen is null or last_seen < now() - interval '5 minutes');
  return jsonb_build_object(
    'online', (select count(*) from private.online where private.is_online(seen_at)), 'chat', private.chat_unread(v_me),
    'invites', (select coalesce(jsonb_agg(j order by j ->> 'at' desc) filter (where j is not null), '[]')
                from (select private.invite_json(i) as j from private.invites i where i.to_id = v_me and i.created_at > now() - interval '3 minutes') t));
end $$;

-- Бот на /reminders перечисляет и чат: меняется одна строка прежней функции
do $$
declare v_old text := pg_get_functiondef('private.tg_text(bigint,text,text)'::regprocedure); v_new text := replace(v_old, $q$(3, 'net', 'Приглашения в игру')$q$, $q$(3, 'net', 'Приглашения в игру'), (4, 'chat', 'Общий чат')$q$);
begin
  if v_new = v_old then raise exception 'tg_text изменилась: строка про чат не вставлена'; end if;
  execute v_new;
end $$;

/* ── Права ── */
revoke all on private.chat_messages, private.chat_people from public, anon, authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('private', 'public') and p.proname like 'chat\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
