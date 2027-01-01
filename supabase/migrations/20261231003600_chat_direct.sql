/* KuApp · чат от игрока к игроку. Общего чата и чата комнаты больше нет.
 *
 *   · Сообщение — всегда от одного одному (chat_letters). Читают его только эти двое; администратору чужая переписка не отдаётся ни одной функцией.
 *   · Написанное в сетевой игре помечено игрой и кодом комнаты. Метку ставит база по месту за столом. Ссылки на комнату нет, поэтому переписка переживает её удаление.
 *   · chat_talks — строка «мой разговор с ним» на каждого из двоих: порядок в списке и блокировка. Написавшему заблокированный не дойдёт: база откажет.
 *   · Ребёнок: чат открыл взрослый (chat_allowed), а собеседники — те, с кем ему можно играть (kid_may), в обе стороны. Закрыли — разговор скрыт у обоих, открыли — вернулся.
 *   · По личному каналу Realtime «chat:ИГРОК» идут только номера, без текста.
 *   · Хранится 1000 последних сообщений на пару игроков, без срока давности.
 *   · Прежние таблица chat_messages и её строки остались, но ими никто не пользуется: chat_feed, chat_send и chat_delete отвечают отказом, понятным и старой копии сайта. */

create table private.chat_letters (
  id         bigint generated always as identity primary key,
  uid        uuid not null,                              -- придумывает отправитель: повтор той же отправки не удвоит сообщение
  from_id    text not null references public.players (id) on delete cascade,
  to_id      text not null references public.players (id) on delete cascade,
  a          text collate "C" generated always as (least(from_id collate "C", to_id collate "C")) stored,      -- пара без направления
  b          text collate "C" generated always as (greatest(from_id collate "C", to_id collate "C")) stored,
  text       text not null check (char_length(text) <= 500),
  game       text,                                       -- в какой игре написано; null — из меню
  room       text,                                       -- код комнаты: просто надпись, самой комнаты уже может не быть
  notified   integer,                                    -- 1 — ушло и в Telegram, 0 — не дозваться; null — не просили или слишком часто
  created_at timestamptz not null default now(),
  read_at    timestamptz,
  gone_at    timestamptz,                                -- удалено: текст стёрт
  unique (from_id, uid),
  check (from_id <> to_id), check ((game is null) = (room is null))
);
create index chat_letters_pair on private.chat_letters (a, b, id);
create index chat_letters_to on private.chat_letters (to_id, from_id, id) where read_at is null and gone_at is null;      -- непрочитанное
create index chat_letters_to_all on private.chat_letters (to_id);      -- удаление игрока
create index chat_letters_sent on private.chat_letters (from_id, created_at);
create index chat_letters_told on private.chat_letters (created_at) where notified is not null;

create table private.chat_talks (
  player_id  text not null references public.players (id) on delete cascade,
  other_id   text not null references public.players (id) on delete cascade,
  last_id    bigint,                                     -- последнее сообщение; null — переписки не было, есть только блокировка
  blocked_at timestamptz,                                -- player_id не принимает сообщений от other_id
  primary key (player_id, other_id)
);
create index chat_talks_last on private.chat_talks (player_id, last_id desc nulls last);
create index chat_talks_other on private.chat_talks (other_id);
alter table private.chat_letters enable row level security;      -- без политик: читают и пишут только функции ниже
alter table private.chat_talks enable row level security;

/* ── Кому можно ── */
-- Видят ли эти двое свой разговор: игрок есть, и взрослые не закрыли его ребёнку. Сам p_me уже прошёл chat_me
create function private.chat_sees(p_me text, p_other text) returns boolean
language sql stable set search_path = ''
as $$
  select p_me <> p_other and private.kid_may(p_me, p_other) and exists (select 1 from public.players p where p.id = p_other and p.auth_uid is not null)
    and not exists (select 1 from private.kids k where k.player_id = p_other and k.active and not k.chat)
$$;
-- Можно ли написать: ещё и аккаунт действующий
create function private.chat_can(p_me text, p_other text) returns boolean
language sql stable set search_path = ''
as $$ select coalesce(private.chat_sees(p_me, p_other) and private.chat_allowed(p_other), false) $$;
create function private.chat_had(p_me text, p_other text) returns boolean
language sql stable set search_path = ''
as $$ select exists (select 1 from private.chat_talks t where t.player_id = p_me and t.other_id = p_other) $$;
-- Собеседник. Неизвестный, закрытый и сам игрок отвечают одинаково
create function private.chat_other(p_me text, p_other text) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not coalesce(private.chat_can(p_me, p_other) or private.chat_sees(p_me, p_other) and private.chat_had(p_me, p_other), false) then
    raise exception 'С этим игроком переписка недоступна' using errcode = 'P0001', hint = 'NO_PLAYER';
  end if;
end $$;
create function private.chat_blocked(p_who text, p_whom text) returns boolean
language sql stable set search_path = ''
as $$ select exists (select 1 from private.chat_talks t where t.player_id = p_who and t.other_id = p_whom and t.blocked_at is not null) $$;
create function private.chat_lock(p_me text, p_other text) returns void      -- всё, что меняет разговор двоих, идёт по очереди
language sql volatile set search_path = ''
as $$ select pg_advisory_xact_lock(hashtext('chat-pair:' || least(p_me collate "C", p_other collate "C") || ':' || greatest(p_me collate "C", p_other collate "C"))) $$;
create function private.chat_game(p_game text) returns text
language sql immutable set search_path = ''
as $$ select case when p_game is not null then coalesce(nullif(private.tg_title(p_game), 'KuApp'), 'Игра') end $$;

create or replace function private.can_listen(p_topic text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when me.id is null then false
    when p_topic like 'player:%' then substr(p_topic, 8) = me.id
    when p_topic like 'room:%' then exists (select 1 from private.rooms r where r.id = substr(p_topic, 6) and me.id = any (r.pids))
    when p_topic like 'chat:%' then substr(p_topic, 6) = me.id and private.chat_allowed(me.id)
    else false end
  from (select case when private.tg_gate(i.id) then null else i.id end as id from (select private.tg_me() as id) i) me
$$;

/* ── Чтение ── */
-- Сколько у меня непрочитанных, не больше 100. null — чат закрыт. Приходит с отметкой «я на сайте» (online_ping)
create or replace function private.chat_unread(p_me text) returns integer
language sql stable set search_path = ''
as $$
  select case when private.chat_allowed(p_me) then (select least(coalesce(sum(x.n), 0), 100)::integer
    from (select m.from_id, count(*) as n from private.chat_letters m where m.to_id = p_me and m.read_at is null and m.gone_at is null group by m.from_id) x where private.chat_sees(p_me, x.from_id)) end
$$;
create function private.chat_letter(m private.chat_letters) returns jsonb
language sql stable set search_path = ''
as $$ select jsonb_build_object('id', m.id, 'uid', m.uid, 'who', m.from_id, 'text', m.text, 'at', private.ms(m.created_at), 'game', m.game, 'gameName', private.chat_game(m.game), 'room', m.room) $$;
create function private.chat_self(p_me text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'admin', p.role = 'admin', 'muted', case when c.muted_until > now() then private.ms(c.muted_until) end, 'linked', coalesce(l.active, false), 'tg', private.tg_required(), 'notify', not 'chat' = any (coalesce(s.off, '{}')))
  from public.players p left join private.chat_people c on c.player_id = p.id left join private.tg_links l on l.player_id = p.id left join private.tg_people s on s.player_id = p.id where p.id = p_me
$$;

-- Мои разговоры: свежие сверху. Заблокированные видны и без переписки, чтобы было откуда снять блокировку
create function public.chat_list() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.chat_me();
begin
  return jsonb_build_object('unread', private.chat_unread(v_me), 'me', private.chat_self(v_me), 'talks', (
    select coalesce(jsonb_agg(jsonb_build_object('id', t.other_id, 'name', private.room_name(t.other_id), 'blocked', t.blocked_at is not null, 'unread', t.n,
        'last', case when t.mid is not null then jsonb_build_object('id', t.mid, 'text', left(t.text, 120), 'at', private.ms(t.created_at), 'mine', t.from_id = v_me) end) order by t.mid desc nulls last, t.other_id), '[]')
    from (select k.other_id, k.blocked_at, m.id as mid, m.text, m.created_at, m.from_id,
          (select count(*) from private.chat_letters u where u.to_id = v_me and u.from_id = k.other_id and u.read_at is null and u.gone_at is null) as n
        from (select * from private.chat_talks q where q.player_id = v_me and private.chat_sees(v_me, q.other_id) order by q.last_id desc nulls last limit 200) k
        left join lateral (select * from private.chat_letters l where l.a = least(v_me collate "C", k.other_id collate "C") and l.b = greatest(v_me collate "C", k.other_id collate "C") and l.gone_at is null order by l.id desc limit 1) m on true
        where m.id is not null or k.blocked_at is not null) t));
end $$;

-- Кому написать. Тот же поиск, что у приглашений (players_find): имя — частью, логин — только целиком, и логин не показываем
create function public.chat_find(p_find text default '') returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.chat_me(); v text := lower(btrim(left(coalesce(p_find, ''), 40))); v_like text := '%' || replace(replace(replace(v, '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', private.public_name(t.id, t.name, true), 'online', t.here) order by t.here desc, t.last_seen desc nulls last, t.id), '[]')
    from (select p.id, p.name, p.last_seen, coalesce(private.is_online(o.seen_at), false) as here from public.players p left join private.online o on o.player_id = p.id
      where p.status = 'active' and p.id <> v_me and p.auth_uid is not null and (v = '' or lower(p.name) like v_like or p.login = v) and private.chat_can(v_me, p.id)
      order by 4 desc, p.last_seen desc nulls last, p.id limit 30) t);
end $$;

/* Порция переписки с p_with. Без границ — последние; p_after — новее, p_before — старше; всегда по возрастанию. p_game — только из этой игры.
 * gone — что удалили за последние 10 минут: у кого переписка открыта, уберёт это с экрана. p_read — порция на экране: прочитано то, что показано. */
create function public.chat_talk(p_with text, p_game text default null, p_after bigint default null, p_before bigint default null, p_limit integer default 40, p_read boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.chat_me(); v_a text := least(v_me collate "C", p_with collate "C"); v_b text := greatest(v_me collate "C", p_with collate "C"); v_n integer := least(greatest(coalesce(p_limit, 40), 1), 100); v_ids bigint[]; v_more boolean; v_last bigint;
begin
  perform private.chat_other(v_me, p_with);
  if p_after is not null then
    v_ids := array(select m.id from private.chat_letters m where m.a = v_a and m.b = v_b and m.gone_at is null and (p_game is null or m.game = p_game) and m.id > p_after order by m.id limit v_n + 1);
  else
    v_ids := array(select m.id from private.chat_letters m where m.a = v_a and m.b = v_b and m.gone_at is null and (p_game is null or m.game = p_game) and (p_before is null or m.id < p_before) order by m.id desc limit v_n + 1);
  end if;
  v_more := cardinality(v_ids) > v_n; v_ids := v_ids[1:v_n]; v_last := (select max(i) from unnest(v_ids) i);
  if p_read and exists (select 1 from private.chat_letters m where m.to_id = v_me and m.from_id = p_with and m.read_at is null and m.gone_at is null and m.id <= v_last and (p_game is null or m.game = p_game)) then
    perform private.chat_lock(v_me, p_with);
    update private.chat_letters m set read_at = now() where m.to_id = v_me and m.from_id = p_with and m.read_at is null and m.gone_at is null and m.id <= v_last and (p_game is null or m.game = p_game);
    perform private.send('chat:' || v_me, 'read', jsonb_build_object('with', p_with, 'unread', private.chat_unread(v_me)));      -- счётчик на других экранах этого игрока
  end if;
  return jsonb_build_object('items', (select coalesce(jsonb_agg(private.chat_letter(m) order by m.id), '[]') from private.chat_letters m where m.id = any (v_ids)), 'more', v_more,
    'gone', (select coalesce(jsonb_agg(g.id), '[]') from (select m.id from private.chat_letters m where m.a = v_a and m.b = v_b and m.gone_at > now() - interval '10 minutes' order by m.gone_at desc limit 100) g),
    'games', (select coalesce(jsonb_agg(jsonb_build_object('id', g.game, 'name', private.chat_game(g.game)) order by g.last desc), '[]')
      from (select m.game, max(m.id) as last from private.chat_letters m where m.a = v_a and m.b = v_b and m.gone_at is null and m.game is not null group by m.game) g),
    'with', jsonb_build_object('id', p_with, 'name', private.room_name(p_with), 'can', private.chat_can(v_me, p_with), 'blocked', private.chat_blocked(v_me, p_with)),
    'unread', private.chat_unread(v_me), 'me', private.chat_self(v_me), 'now', private.ms(now()));
end $$;

-- Кому можно писать за этим столом, сколько от них непрочитанного по этой игре и последнее из него — для подсказки поверх игры
create function public.chat_table(p_room text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.chat_me(); r private.rooms := private.chat_room(v_me, p_room, p_token); v_game text := private.game_app(r.game); v_ids text[];
begin
  v_ids := array(select x.id from unnest(r.pids) with ordinality x(id, n) where private.chat_can(v_me, x.id) order by x.n);
  return jsonb_build_object('room', r.id, 'game', v_game, 'gameName', private.chat_game(v_game), 'me', private.chat_self(v_me),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', private.room_name(x.id), 'blocked', private.chat_blocked(v_me, x.id),
        'unread', (select count(*) from private.chat_letters m where m.to_id = v_me and m.from_id = x.id and m.read_at is null and m.gone_at is null and m.game = v_game)) order by x.n), '[]') from unnest(v_ids) with ordinality x(id, n)),
    'last', (select private.chat_letter(m) || jsonb_build_object('name', private.room_name(m.from_id)) from private.chat_letters m
      where m.to_id = v_me and m.from_id = any (v_ids) and m.read_at is null and m.gone_at is null and m.game = v_game order by m.id desc limit 1));
end $$;

/* ── Отправка ── */
-- Уведомить адресата в Telegram: 1 — встало в очередь, 0 — не дозваться, −1 — слишком часто. Ссылки, имена с @ и команды Telegram сделал бы нажимаемыми: разрываем их невидимым знаком
create function private.chat_ring(m private.chat_letters) returns integer
language plpgsql volatile set search_path = ''
as $$
declare v_n integer; v_text text := left(m.text, 300) || case when char_length(m.text) > 300 then '…' else '' end;
begin
  if not private.tg_required() then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('chat-tell'));
  if exists (select 1 from private.chat_letters where notified is not null and (from_id = m.from_id and created_at > now() - interval '10 minutes' or created_at > now() - interval '1 minute'))
     or (select count(*) filter (where from_id = m.from_id) >= 5 or count(*) >= 30 from private.chat_letters where notified is not null and created_at > now() - interval '1 day') then return -1; end if;
  v_text := private.tg_esc(regexp_replace(v_text, '([.@/#:])(?=\S)', '\1' || chr(8288), 'g'));
  perform private.tg_say(l.user_id, '<b>' || private.tg_esc(private.room_name(m.from_id)) || ' пишет вам</b>' || chr(10) || v_text, jsonb_build_array(jsonb_build_array(private.tg_url('Открыть чат', '/?go=chat'))),
      'chat', p.id, private.tg_awake(p.id), private.tg_awake(p.id) + interval '12 hours', m.from_id, 'letter:' || m.id)
    from public.players p join private.tg_links l on l.player_id = p.id and l.active left join private.tg_people s on s.player_id = p.id
    where p.id = m.to_id and not coalesce(s.stopped, false) and not 'chat' = any (coalesce(s.off, '{}'))
      and not exists (select 1 from private.tg_outbox o where o.player_id = p.id and o.kind = 'chat' and o.sent_at is null and o.dead is null);      -- прежнее ещё ждёт утра: второго не надо
  get diagnostics v_n = row_count;
  update private.chat_letters set notified = v_n where id = m.id;
  if v_n > 0 then perform private.tg_kick(); end if;
  return v_n;
end $$;

-- p_room и p_token — пишу из партии: сообщение получит метку этой игры. Без них — из меню
create function public.chat_write(p_id uuid, p_to text, p_text text, p_room text default null, p_token uuid default null, p_notify boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.chat_me(); r private.rooms; m private.chat_letters; v_text text; v_told integer;
begin
  if p_id is null then raise exception 'Не указан номер сообщения'; end if;
  perform pg_advisory_xact_lock(hashtext('chat:' || v_me));
  select * into m from private.chat_letters where from_id = v_me and uid = p_id;
  if m.id is not null then
    if m.to_id is distinct from p_to then raise exception 'Этот номер сообщения уже занят'; end if;
    return private.chat_letter(m) || jsonb_build_object('told', m.notified, 'gone', m.gone_at is not null);
  end if;
  if exists (select 1 from private.chat_people where player_id = v_me and muted_until > now()) then raise exception 'Администратор запретил вам писать в чат' using errcode = 'P0001', hint = 'MUTED'; end if;
  if not private.chat_can(v_me, p_to) then raise exception 'Этому игроку написать нельзя' using errcode = 'P0001', hint = 'NO_PLAYER'; end if;
  if p_room is not null then
    r := private.chat_room(v_me, p_room, p_token);
    if not p_to = any (r.pids) or r.status = 'closed' and r.pids[r.left_by + 1] = v_me then raise exception 'Вы не за одним столом с этим игроком' using errcode = 'P0001', hint = 'NOT_MEMBER'; end if;
  end if;
  -- управляющие знаки и знаки, которые переворачивают строку, не нужны; пустых строк подряд — не больше одной
  v_text := regexp_replace(replace(coalesce(p_text, ''), chr(13), ''), '[' || chr(1) || '-' || chr(9) || chr(11) || '-' || chr(31) || chr(127) || '-' || chr(159) || chr(8206) || chr(8207) || chr(8232) || '-' || chr(8238) || chr(8294) || '-' || chr(8297) || ']', ' ', 'g');
  v_text := btrim(regexp_replace(v_text, '\n\s*\n\s*', chr(10) || chr(10), 'g'), ' ' || chr(10) || chr(160) || chr(8203) || chr(8288) || chr(65279));
  if v_text = '' then raise exception 'Напишите что-нибудь' using errcode = 'P0001', hint = 'EMPTY'; end if;
  if char_length(v_text) > 500 then raise exception 'Не больше 500 знаков' using errcode = 'P0001', hint = 'TOO_LONG'; end if;
  if (select count(*) filter (where created_at > now() - interval '10 seconds') >= 5 or count(*) >= 20 from private.chat_letters where from_id = v_me and created_at > now() - interval '1 minute') then
    raise exception 'Слишком часто. Подождите немного' using errcode = 'P0001', hint = 'TOO_MANY';
  end if;
  perform 1 from public.players where id in (v_me, p_to) order by id for key share;      -- в том же порядке, что у итогов партий: два запроса не запрут друг друга
  perform private.chat_lock(v_me, p_to);                                                 -- номера становятся видны строго по порядку: читающий «новее N» ничего не пропустит
  if private.chat_blocked(v_me, p_to) then raise exception 'Вы заблокировали этого игрока. Снимите блокировку, чтобы написать' using errcode = 'P0001', hint = 'BLOCKED'; end if;
  if private.chat_blocked(p_to, v_me) then raise exception 'Игрок не принимает ваши сообщения' using errcode = 'P0001', hint = 'BLOCKED'; end if;
  insert into private.chat_letters (uid, from_id, to_id, text, game, room) values (p_id, v_me, p_to, v_text, private.game_app(r.game), r.id) returning * into m;
  insert into private.chat_talks as t (player_id, other_id, last_id) values (v_me, p_to, m.id), (p_to, v_me, m.id) on conflict (player_id, other_id) do update set last_id = excluded.last_id;
  delete from private.chat_letters where a = m.a and b = m.b and id <= (select id from private.chat_letters where a = m.a and b = m.b order by id desc offset 1000 limit 1);
  if p_notify and r.id is null then v_told := private.chat_ring(m); end if;
  perform private.send('chat:' || q, 'new', jsonb_build_object('id', m.id, 'from', v_me, 'to', p_to, 'game', m.game)) from unnest(array[p_to, v_me]) q;
  return private.chat_letter(m) || jsonb_build_object('told', v_told, 'gone', false);
end $$;

/* ── Порядок ── */
-- Удалить своё сообщение: пропадёт у обоих. Чужое не удалит никто
create function public.chat_erase(p_id bigint) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); m private.chat_letters;
begin
  select * into m from private.chat_letters where id = p_id and from_id = v_me for update;
  if m.id is null then raise exception 'Удалить можно только своё сообщение' using errcode = 'P0001', hint = 'FORBIDDEN'; end if;
  if m.gone_at is not null then return; end if;
  update private.chat_letters set gone_at = now(), text = '' where id = m.id;
  delete from private.tg_outbox where kind = 'chat' and ref = 'letter:' || m.id and sent_at is null and coalesce(claimed_until, '-infinity') < now();      -- ещё не ушло — и не уйдёт
  perform private.send('chat:' || q, 'gone', jsonb_build_object('id', m.id, 'from', m.from_id, 'to', m.to_id)) from unnest(array[m.to_id, m.from_id]) q;
end $$;

-- Не принимать сообщений от игрока. Прежняя переписка остаётся; ему самому об этом скажет только отказ при отправке
create function public.chat_block(p_player text, p_on boolean default true) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.chat_me();
begin
  if not coalesce(p_on, true) then
    update private.chat_talks set blocked_at = null where player_id = v_me and other_id = p_player;
    return;
  end if;
  perform private.chat_other(v_me, p_player);
  perform 1 from public.players where id in (v_me, p_player) order by id for key share;
  perform private.chat_lock(v_me, p_player);
  insert into private.chat_talks as t (player_id, other_id, blocked_at) values (v_me, p_player, now()) on conflict (player_id, other_id) do update set blocked_at = coalesce(t.blocked_at, now());
  update private.chat_letters set read_at = now() where to_id = v_me and from_id = p_player and read_at is null and gone_at is null;
  delete from private.tg_outbox where kind = 'chat' and player_id = v_me and from_id = p_player and sent_at is null and coalesce(claimed_until, '-infinity') < now();
  perform private.send('chat:' || v_me, 'read', jsonb_build_object('with', p_player, 'unread', private.chat_unread(v_me)));
end $$;

/* ── Старая копия сайта: общего чата и чата комнаты нет ── */
create function private.chat_over() returns void      -- CHAT_OFF прежний экран понимает: показывает надпись, закрывает поле и больше не спрашивает
language plpgsql stable set search_path = ''
as $$ begin raise exception 'Общего чата больше нет: теперь пишут лично. Обновите страницу' using errcode = 'P0001', hint = 'CHAT_OFF'; end $$;
create or replace function public.chat_feed(p_room text default null, p_token uuid default null, p_after bigint default null, p_before bigint default null, p_limit integer default 40, p_read boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$ begin perform private.chat_over(); return null; end $$;
create or replace function public.chat_send(p_id uuid, p_text text, p_room text default null, p_token uuid default null, p_notify boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$ begin perform private.chat_over(); return null; end $$;
create or replace function public.chat_delete(p_id bigint) returns void
language plpgsql volatile security definer set search_path = ''
as $$ begin perform private.chat_over(); end $$;

-- Бот на /reminders: меняется одно название
do $$
declare v_old text := pg_get_functiondef('private.tg_text(bigint,text,text)'::regprocedure); v_new text := replace(v_old, $q$(4, 'chat', 'Общий чат')$q$, $q$(4, 'chat', 'Сообщения в чате')$q$);
begin
  if v_new = v_old then raise exception 'tg_text изменилась: строка про чат не найдена'; end if;
  execute v_new;
end $$;

/* ── Права ── */
revoke all on private.chat_letters, private.chat_talks from public, anon, authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('private', 'public') and p.proname like 'chat\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
