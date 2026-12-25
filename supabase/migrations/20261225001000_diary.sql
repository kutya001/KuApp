-- KuApp · «Мой дневник»: страницы в Markdown, прежние версии, слова владельца и права подключения Claude.
--
-- Как устроено
--   1. Страница (diary_pages) — день или страница о себе, родных, людях, заметка. Текст — один Markdown до 200 000 знаков.
--   2. Любая запись, правка, удаление и отмена идут через diary_commit()/diary_undo(): это одно действие (diary_actions) и по строке
--      «как было до него» на каждую затронутую страницу (diary_versions). Отсюда же «Прежние версии» и «Моими словами».
--   3. Таблицы закрыты полностью, в том числе от администратора сайта: читают и пишут только функции ниже, каждая — от имени владельца.
--   4. У подключения Claude появились права: finance, diary или оба. Выданные раньше подключения дневник не открывают.

/* ── Права подключения ── */
alter table private.connect_grants add column scope text not null default 'finance' check (scope in ('finance', 'diary', 'finance diary'));

/* Игрок, от имени которого пришло внешнее приложение, если подключению разрешено p_scope. */
create function private.require_guest(p_token text, p_scope text) returns text
language plpgsql volatile set search_path = ''
as $$
declare v_player text; v_grant bigint; v_used timestamptz; v_scope text;
begin
  select p.id, g.id, g.used_at, g.scope into v_player, v_grant, v_used, v_scope from private.connect_tokens t
    join private.connect_grants g on g.id = t.grant_id join public.players p on p.id = g.player_id
    where t.hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and t.kind = 'a' and t.expires_at > now()
      and p.status = 'active' and extract(epoch from g.created_at) >= p.valid_iat;
  if v_player is null then raise exception 'Доступ не разрешён или отключён' using errcode = 'P0001', hint = 'AUTH_REQUIRED'; end if;
  if p_scope <> '' and not p_scope = any (string_to_array(v_scope, ' ')) then
    raise exception 'К этому разделу доступа нет. Пусть пользователь отключит KuApp в настройках коннекторов Claude, подключит заново и отметит «%»', case p_scope when 'diary' then 'Мой дневник' else 'Мой учёт' end using errcode = 'P0001', hint = 'NO_SCOPE';
  end if;
  if v_used < now() - interval '5 minutes' then update private.connect_grants set used_at = now() where id = v_grant; end if;
  return v_player;
end $$;
create or replace function private.require_finance_guest(p_token text) returns text
language sql volatile set search_path = ''
as $$ select private.require_guest(p_token, 'finance') $$;

/* Что разрешено подключению. */
create function public.connect_scope(p_token text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_guest(p_token, '');
  return (select g.scope from private.connect_tokens t join private.connect_grants g on g.id = t.grant_id where t.hash = sha256(convert_to(p_token, 'UTF8')));
end $$;

-- Прежний вызов без p_scope (страница согласия из старого кэша) выдаёт только учёт.
drop function public.connect_approve(text, text, text, text);
create function public.connect_approve(p_client text, p_name text, p_redirect text, p_challenge text, p_scope text default 'finance') returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_id bigint;
begin
  if not private.connect_target(p_redirect) then raise exception 'KuApp пускает только Claude'; end if;
  if p_scope is null or p_scope not in ('finance', 'diary', 'finance diary') then raise exception 'Отметьте, к чему дать доступ'; end if;
  if coalesce(p_challenge, '') !~ '^[A-Za-z0-9_-]{43}$' or coalesce(length(p_client), 0) not between 1 and 2000 then raise exception 'Запрос неполный: начните подключение заново'; end if;
  perform pg_advisory_xact_lock(hashtext('connect:' || v_player));
  delete from private.connect_grants where player_id = v_player and opened_at is null and created_at < now() - interval '1 hour';
  delete from private.connect_grants where id in (select id from private.connect_grants where player_id = v_player order by coalesce(used_at, created_at) desc, id desc offset 9);   -- не больше десяти
  insert into private.connect_grants (player_id, name, client_id, redirect, challenge, scope)
    values (v_player, coalesce(nullif(left(btrim(p_name), 60), ''), 'Приложение'), p_client, p_redirect, p_challenge, p_scope) returning id into v_id;
  return private.connect_issue(v_id, 'c', interval '5 minutes');
end $$;

create or replace function public.connect_token(p_kind text, p_token text, p_client text, p_redirect text default null, p_verifier text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare t private.connect_tokens; g private.connect_grants; v_no jsonb := '{"error":"invalid_grant"}';
begin
  if p_kind is null or p_kind not in ('c', 'r') then return v_no; end if;
  select * into t from private.connect_tokens where hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and kind = p_kind for update;
  if t.hash is null or t.expires_at < now() then return v_no; end if;
  select x.* into g from private.connect_grants x join public.players p on p.id = x.player_id
    where x.id = t.grant_id and p.status = 'active' and extract(epoch from x.created_at) >= p.valid_iat;
  if g.id is null or g.client_id is distinct from p_client then return v_no; end if;
  if p_kind = 'c' then
    if t.spent_at is not null then delete from private.connect_grants where id = g.id; return v_no; end if;       -- код украли или повторили
    if g.redirect is distinct from p_redirect or translate(encode(sha256(convert_to(coalesce(p_verifier, ''), 'UTF8')), 'base64'), '+/=', '-_') <> g.challenge then return v_no; end if;
    update private.connect_grants set opened_at = now(), used_at = now() where id = g.id;
  elsif t.spent_at < now() - interval '2 minutes' then
    delete from private.connect_grants where id = g.id; return v_no;                                              -- старый пропуск у кого-то ещё; две минуты — на обрыв связи
  end if;
  update private.connect_tokens set spent_at = coalesce(spent_at, now()) where hash = t.hash;
  delete from private.connect_tokens where grant_id = g.id and expires_at < now();
  return jsonb_build_object('access', private.connect_issue(g.id, 'a', interval '1 hour'), 'refresh', private.connect_issue(g.id, 'r', interval '60 days'), 'expires', 3600, 'scope', g.scope);
end $$;

create or replace function public.connect_list() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_player text := private.require_player();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'at', opened_at, 'used', used_at, 'scope', scope) order by id desc), '[]')
    from private.connect_grants where player_id = v_player and opened_at is not null);
end $$;

/* ── Таблицы дневника ── */
create sequence private.diary_seq;
create table private.diary_pages (
  id        bigint generated always as identity primary key,
  player_id text not null references public.players (id) on delete cascade,
  section   text not null check (section in ('day', 'me', 'family', 'people', 'notes')),
  day       date,
  title     text not null default '' check (char_length(title) <= 120),
  note      text not null default '' check (char_length(note) <= 300),      -- кто это или о чём, одной строкой
  names     text[] not null default '{}',                                   -- как ещё называют и прежние названия: по ним работают ссылки
  body      text not null default '' check (char_length(body) <= 200000),
  rev       integer not null default 1,
  seq       bigint not null default nextval('private.diary_seq'),           -- растёт с каждым изменением: по нему устройство забирает новое
  made_at   timestamptz not null default now(),
  at        timestamptz not null default now(),
  gone_at   timestamptz,                                                    -- удалена; через 30 дней стирается совсем
  check ((section = 'day') = (day is not null)),
  check (section = 'day' or title <> '')
);
create unique index diary_pages_day_idx on private.diary_pages (player_id, day) where day is not null and gone_at is null;
create unique index diary_pages_title_idx on private.diary_pages (player_id, replace(lower(title), 'ё', 'е')) where day is null and gone_at is null;
create index diary_pages_seq_idx on private.diary_pages (player_id, seq);

create table private.diary_actions (
  id        bigint generated always as identity primary key,
  player_id text not null references public.players (id) on delete cascade,
  at        timestamptz not null default now(),
  by_claude boolean not null,
  note      text not null,
  words     text not null default '' check (char_length(words) <= 100000),  -- сказанное владельцем, дословно
  req       text not null default '',
  undone_at timestamptz
);
create index diary_actions_player_idx on private.diary_actions (player_id, id desc);
create table private.diary_versions (
  action_id bigint not null references private.diary_actions (id) on delete cascade,
  page_id   bigint not null references private.diary_pages (id) on delete cascade,
  base      integer not null,                                               -- версия страницы до действия (0 — страницы не было)
  rev       integer not null,                                               -- и после него
  before    jsonb,                                                          -- какой была страница; пусто — её не было или версия давняя
  primary key (action_id, page_id)
);
create index diary_versions_page_idx on private.diary_versions (page_id, action_id desc);
alter table private.diary_pages enable row level security;                  -- без политик: читают и пишут только функции ниже
alter table private.diary_actions enable row level security;
alter table private.diary_versions enable row level security;

/* Владелец: сам игрок на сайте или Claude с правом на дневник. */
create function private.diary_who(p_token text) returns text
language sql volatile set search_path = ''
as $$ select case when p_token is null then private.require_player() else private.require_guest(p_token, 'diary') end $$;

create function private.diary_words(p_page bigint) returns jsonb
language sql stable set search_path = ''
as $$ select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'text', a.words) order by a.id), '[]')
  from private.diary_versions v join private.diary_actions a on a.id = v.action_id where v.page_id = p_page and a.words <> '' and a.undone_at is null $$;

/* ── Чтение ── */
-- Сайту: страницы, изменившиеся после p_since, вместе со словами владельца, по 200. Удалённые — одной отметкой.
create function public.diary_pull(p_since bigint default 0) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player();
begin
  return (select jsonb_build_object('pages', coalesce(jsonb_agg(case when p.gone_at is not null then jsonb_build_object('id', p.id, 'gone', true)
      else jsonb_build_object('id', p.id, 'section', p.section, 'day', p.day, 'title', p.title, 'note', p.note, 'names', p.names, 'body', p.body, 'rev', p.rev, 'at', p.at, 'words', private.diary_words(p.id)) end order by p.seq), '[]'),
      'seq', coalesce(max(p.seq), p_since), 'more', count(*) = 200)
    from (select * from private.diary_pages where player_id = v_player and seq > coalesce(p_since, 0) order by seq limit 200) p);
end $$;

-- Claude: оглавление без текстов.
create function public.diary_index(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_guest(p_token, 'diary');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'section', section, 'day', day, 'title', title, 'note', note, 'names', names, 'rev', rev, 'size', char_length(body)) order by day desc nulls last, title), '[]')
    from private.diary_pages where player_id = v_player and gone_at is null);
end $$;
create function public.diary_read(p_token text, p_ids bigint[], p_words boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_guest(p_token, 'diary');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'section', section, 'day', day, 'title', title, 'note', note, 'names', names, 'rev', rev, 'body', body)
      || case when p_words then jsonb_build_object('words', private.diary_words(id)) else '{}' end order by array_position(p_ids, id)), '[]')
    from private.diary_pages where player_id = v_player and gone_at is null and id = any (p_ids[1:100]));
end $$;
-- Поиск по основам слов («маму» найдёт «мама»): должны встретиться все слова. Ищет и в словах владельца.
create function public.diary_find(p_token text, p_query text, p_section text default null, p_from date default null, p_to date default null, p_limit integer default 20) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_guest(p_token, 'diary'); v_q text := regexp_replace(replace(lower(left(coalesce(p_query, ''), 200)), 'ё', 'е'), '[^[:alnum:]]+', ' ', 'g'); v_stems text[];
begin
  v_stems := tsvector_to_array(to_tsvector('pg_catalog.russian', v_q));
  if coalesce(cardinality(v_stems), 0) = 0 then v_stems := array_remove(string_to_array(btrim(v_q), ' '), ''); end if;
  if coalesce(cardinality(v_stems), 0) = 0 then return jsonb_build_object('found', 0, 'pages', '[]'::jsonb); end if;
  return (with hay as (
      select p.*, w.words, replace(lower(concat_ws(' ', p.title, p.note, array_to_string(p.names, ' '), p.body, w.words)), 'ё', 'е') as h
      from private.diary_pages p left join lateral (select string_agg(a.words, E'\n' order by a.id) as words from private.diary_versions v join private.diary_actions a on a.id = v.action_id where v.page_id = p.id and a.undone_at is null and a.words <> '') w on true
      where p.player_id = v_player and p.gone_at is null and (p_section is null or p.section = p_section) and (p_from is null or p.day >= p_from) and (p_to is null or p.day <= p_to)),
    hit as (select * from hay where not exists (select 1 from unnest(v_stems) s where position(s in hay.h) = 0))
    select jsonb_build_object('found', (select count(*) from hit), 'pages', coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'section', x.section, 'day', x.day, 'title', x.title, 'note', x.note,
        'lines', (select coalesce(jsonb_agg(left(l.line, 400)), '[]') from (select line from regexp_split_to_table(x.body || E'\n' || coalesce(x.words, ''), E'\n') line
          where exists (select 1 from unnest(v_stems) s where position(s in replace(lower(line), 'ё', 'е')) > 0) limit 4) l)) order by x.day desc nulls first, x.title), '[]'))
    from (select * from hit order by day desc nulls first, title limit least(greatest(coalesce(p_limit, 20), 1), 50)) x);
end $$;

/* ── Запись ── */
create function private.diary_snap(p private.diary_pages) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('section', p.section, 'day', p.day, 'title', p.title, 'note', p.note, 'names', to_jsonb(p.names), 'body', p.body, 'gone', p.gone_at is not null) $$;

-- Записать всё или ничего. p_items: [{id, base, section, day, title, note, names, body, gone}] — страницы целиком, какими они должны стать; без id — новая.
-- Ответ: {ok:true, id, pages:[{id, rev}]} | {ok:true, id, again:true} — такая же просьба уже выполнена | {ok:false} — страницу тем временем изменили или создали.
create function public.diary_commit(p_items jsonb, p_note text, p_words text default '', p_req text default '', p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); it jsonb; p private.diary_pages; v_id bigint; v_before jsonb; v_base integer; v_out jsonb := '[]'; v_names text[]; v_title text;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Некорректный список изменений'; end if;
  if length(coalesce(p_words, '')) > 100000 then raise exception 'Слишком длинный рассказ за один раз: разделите его на части'; end if;
  perform pg_advisory_xact_lock(hashtext('diary:' || v_player));
  if coalesce(p_req, '') <> '' then
    select id into v_id from private.diary_actions where player_id = v_player and req = p_req and undone_at is null and at > now() - interval '10 minutes' order by id desc limit 1;
    if v_id is not null then return jsonb_build_object('ok', true, 'id', v_id, 'again', true); end if;
  end if;
  -- сначала сверяем всё, потом пишем: ответ {ok:false} не должен оставить половину
  for it in select * from jsonb_array_elements(p_items) loop
    if it ->> 'id' is not null then
      if not exists (select 1 from private.diary_pages where id = (it ->> 'id')::bigint and player_id = v_player and gone_at is null and rev = (it ->> 'base')::integer) then return jsonb_build_object('ok', false); end if;
    end if;
    if char_length(it ->> 'body') > 200000 then raise exception 'Страница слишком длинная: начните новую'; end if;
  end loop;
  if (select count(*) from private.diary_pages where player_id = v_player) >= 20000 then raise exception 'Страниц слишком много'; end if;
  delete from private.diary_pages where player_id = v_player and gone_at < now() - interval '30 days';
  delete from private.diary_actions a where a.player_id = v_player and not exists (select 1 from private.diary_versions v where v.action_id = a.id);
  insert into private.diary_actions (player_id, by_claude, note, words, req) values (v_player, p_token is not null, left(coalesce(p_note, ''), 300), btrim(coalesce(p_words, '')), left(coalesce(p_req, ''), 80)) returning id into v_id;
  for it in select * from jsonb_array_elements(p_items) loop
    v_title := left(btrim(regexp_replace(coalesce(it ->> 'title', ''), '[\s\[\]|]+', ' ', 'g')), 120);
    select coalesce(array_agg(distinct left(btrim(x), 60)), '{}') into v_names from (select x from jsonb_array_elements_text(coalesce(it -> 'names', '[]')) x where btrim(x) <> '' limit 30) q;
    if it ->> 'id' is null then
      insert into private.diary_pages (player_id, section, day, title, note, names, body)
        values (v_player, it ->> 'section', (it ->> 'day')::date, v_title, left(btrim(coalesce(it ->> 'note', '')), 300), v_names, coalesce(it ->> 'body', '')) returning * into p;
      v_before := null; v_base := 0;
    else
      select * into p from private.diary_pages where id = (it ->> 'id')::bigint; v_before := private.diary_snap(p); v_base := p.rev;
      if p.day is null and v_title <> p.title and not p.title = any (v_names) then v_names := v_names || p.title; end if;      -- ссылки со старым названием продолжат работать
      update private.diary_pages set section = it ->> 'section', day = (it ->> 'day')::date, title = v_title, note = left(btrim(coalesce(it ->> 'note', '')), 300), names = array_remove(v_names, v_title),
        body = coalesce(it ->> 'body', ''), gone_at = case when (it ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p;
    end if;
    insert into private.diary_versions (action_id, page_id, base, rev, before) values (v_id, p.id, v_base, p.rev, v_before);
    update private.diary_versions set before = null where page_id = p.id and before is not null and action_id <= (select action_id from private.diary_versions where page_id = p.id order by action_id desc offset 50 limit 1);      -- тексты — у пятидесяти последних версий
    v_out := v_out || jsonb_build_object('id', p.id, 'rev', p.rev);
  end loop;
  return jsonb_build_object('ok', true, 'id', v_id, 'pages', v_out);
exception
  when unique_violation then return jsonb_build_object('ok', false, 'taken', true);                     -- такой день или такое название уже есть
  when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow then raise exception 'Некорректная страница: проверьте раздел, день и название';
end $$;

-- Отменить действие целиком. Если какую-то из страниц потом меняли — отказ: сначала отменяют более позднее.
create function public.diary_undo(p_id bigint, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); a private.diary_actions; v private.diary_versions; p private.diary_pages; b jsonb; v_id bigint; v_was jsonb; v_rev integer; n integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('diary:' || v_player));
  select * into a from private.diary_actions where id = p_id and player_id = v_player;
  if a.id is null then raise exception 'Такого действия в журнале нет'; end if;
  if a.undone_at is not null then raise exception 'Это действие уже отменено'; end if;
  insert into private.diary_actions (player_id, by_claude, note, undone_at) values (v_player, p_token is not null, left('Отменено: ' || a.note, 300), now()) returning id into v_id;
  for v in select * from private.diary_versions where action_id = p_id loop
    select * into p from private.diary_pages where id = v.page_id; v_was := private.diary_snap(p); b := v.before; v_rev := p.rev;
    if p.rev <> v.rev then raise exception 'Страницу «%» потом меняли. Сначала отмените более позднее или верните прежнюю версию страницы', coalesce(nullif(p.title, ''), to_char(p.day, 'DD.MM.YYYY')); end if;
    if b is null and v.base > 0 then raise exception 'Действие слишком давнее: прежний текст уже не хранится'; end if;
    if b is null then update private.diary_pages set gone_at = now(), rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p;
    else update private.diary_pages set section = b ->> 'section', day = (b ->> 'day')::date, title = b ->> 'title', note = b ->> 'note', names = array(select jsonb_array_elements_text(b -> 'names')), body = b ->> 'body',
      gone_at = case when (b ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p; end if;
    update private.diary_versions set rev = p.rev where page_id = p.id and rev = v.base and action_id < p_id;           -- страница снова такая, какой её оставило предыдущее действие
    insert into private.diary_versions (action_id, page_id, base, rev, before) values (v_id, p.id, v_rev, p.rev, v_was); n := n + 1;
  end loop;
  update private.diary_actions set undone_at = now() where id = p_id;
  return jsonb_build_object('undone', a.note, 'pages', n);
exception when unique_violation then raise exception 'Вернуть нельзя: такой день или страница с таким названием уже есть';
end $$;

-- Журнал. С p_page — история одной страницы: какой она была до каждого действия.
create function public.diary_log(p_limit integer default 30, p_page bigint default null, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'at', a.at, 'claude', a.by_claude, 'note', a.note, 'undone', a.undone_at is not null,
      'pages', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'day', p.day, 'gone', p.gone_at is not null)), '[]') from private.diary_versions v join private.diary_pages p on p.id = v.page_id where v.action_id = a.id))
      || case when p_page is null then '{}'::jsonb else (select jsonb_build_object('before', v.before) from private.diary_versions v where v.action_id = a.id and v.page_id = p_page) end order by a.id desc), '[]')
    from (select * from private.diary_actions x where x.player_id = v_player and (p_page is null or exists (select 1 from private.diary_versions v where v.action_id = x.id and v.page_id = p_page))
      order by x.id desc limit least(greatest(coalesce(p_limit, 30), 1), 100)) a);
end $$;

/* ── Доступ ── */
revoke all on private.diary_pages, private.diary_actions, private.diary_versions from public, anon, authenticated;
revoke all on sequence private.diary_seq from public, anon, authenticated;
revoke all on function private.require_guest(text, text), private.require_finance_guest(text), private.diary_who(text), private.diary_words(bigint), private.diary_snap(private.diary_pages) from public, anon, authenticated;
revoke all on function public.connect_scope(text), public.connect_approve(text, text, text, text, text), public.diary_pull(bigint), public.diary_index(text), public.diary_read(text, bigint[], boolean),
  public.diary_find(text, text, text, date, date, integer), public.diary_commit(jsonb, text, text, text, text), public.diary_undo(bigint, text), public.diary_log(integer, bigint, text) from public, anon;
grant execute on function public.connect_approve(text, text, text, text, text), public.diary_pull(bigint), public.diary_commit(jsonb, text, text, text, text), public.diary_undo(bigint, text), public.diary_log(integer, bigint, text) to authenticated;
-- Функция finance ходит в базу как гость: право даёт сам пропуск.
grant execute on function public.connect_scope(text), public.diary_index(text), public.diary_read(text, bigint[], boolean), public.diary_find(text, text, text, date, date, integer),
  public.diary_commit(jsonb, text, text, text, text), public.diary_undo(bigint, text), public.diary_log(integer, bigint, text) to anon;
