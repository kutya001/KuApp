-- KuApp · «Мой дневник» 7.0: раздел «Работа» и задачи с напоминаниями.
--
-- Как устроено
--   1. Работа — страница с section = 'work' без own; note — кем работаете, work.color — цвет. Запись по работе — такая же страница,
--      у которой own указывает на работу: work.on — её день, note — тема. Названия записей могут повторяться,
--      а работа может называться так же, как место из раздела «Люди».
--   2. Задачи лежат отдельно (diary_tasks), потому что у них срок, состояние и напоминание. Журнал у них общий со страницами:
--      действие в diary_actions, прежний вид — в diary_task_versions, отменяет их тот же diary_undo().
--   3. Время задач — бишкекское. due_at без времени (timed = false) — начало дня. Напоминание: за час, утром в 9:00 или своё время.
--      Его ставит diary_task_bell(): в очередь бота уходят только название и срок. Задача работы с отметкой «Личное», готовая
--      или удалённая задача напоминаний не имеет.
--   4. Приложение из старого кэша раздела «Работа» не знает и на нём сломалось бы: diary_pull без p_v = 2 таких страниц не показывает.
--      Перенести страницу в «Работу» или оттуда нельзя никому.
--   5. Прежние функции повторены целиком: к ним добавлены поле work и задачи.

alter table private.diary_pages drop constraint diary_pages_section_check,
  add constraint diary_pages_section_check check (section in ('day', 'work', 'me', 'family', 'people', 'places', 'notes')),
  add column work jsonb not null default '{}' check (jsonb_typeof(work) = 'object');
drop index private.diary_pages_title_idx;
create unique index diary_pages_title_idx on private.diary_pages (player_id, coalesce(own, case section when 'work' then -1 else 0 end), replace(lower(title), 'ё', 'е')) where day is null and gone_at is null and not (section = 'work' and own is not null);

create table private.diary_tasks (
  id        bigint generated always as identity primary key,
  player_id text not null references public.players (id) on delete cascade,
  page_id   bigint references private.diary_pages (id) on delete cascade,   -- работа; пусто — задача сама по себе
  title     text not null check (char_length(title) between 1 and 200),
  note      text not null default '' check (char_length(note) <= 4000),
  status    text not null default 'new' check (status in ('new', 'doing', 'done')),
  due_at    timestamptz,
  timed     boolean not null default false,                                 -- назван ли час
  remind    text not null default 'none' check (remind in ('none', 'hour', 'morn', 'own')),
  remind_at timestamptz,
  done_at   timestamptz,
  rev       integer not null default 1,
  seq       bigint not null default nextval('private.diary_seq'),
  made_at   timestamptz not null default now(),
  at        timestamptz not null default now(),
  gone_at   timestamptz,
  check (due_at is not null or not timed),
  check ((remind = 'none') = (remind_at is null)),
  check ((status = 'done') = (done_at is not null))
);
create index diary_tasks_seq_idx on private.diary_tasks (player_id, seq);
create index diary_tasks_page_idx on private.diary_tasks (page_id) where page_id is not null;
create table private.diary_task_versions (
  action_id bigint not null references private.diary_actions (id) on delete cascade,
  task_id   bigint not null references private.diary_tasks (id) on delete cascade,
  base      integer not null,                                               -- как в diary_versions
  rev       integer not null,
  before    jsonb,
  primary key (action_id, task_id)
);
create index diary_task_versions_task_idx on private.diary_task_versions (task_id, action_id desc);
create index diary_pages_own_idx on private.diary_pages (own) where own is not null;
alter table private.diary_tasks enable row level security;                  -- без политик: читают и пишут только функции ниже
alter table private.diary_task_versions enable row level security;
revoke all on private.diary_tasks, private.diary_task_versions from public, anon, authenticated;

/* Поле work: у работы — цвет, у записи — день. Лишнего не храним. */
create function private.diary_job(p jsonb, p_note boolean) returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  if p_note then return jsonb_build_object('on', coalesce(nullif(p ->> 'on', '')::date, (now() at time zone 'Asia/Bishkek')::date)); end if;
  return case when p ->> 'color' in ('places', 'people', 'family', 'notes', 'me') then jsonb_build_object('color', p ->> 'color') else '{}'::jsonb end;
end $$;

/* ── Задачи: внутреннее ── */
create function private.diary_task_snap(t private.diary_tasks) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('page', t.page_id, 'title', t.title, 'note', t.note, 'status', t.status, 'due_at', t.due_at, 'timed', t.timed, 'remind', t.remind, 'remind_at', t.remind_at, 'done_at', t.done_at, 'gone', t.gone_at is not null) $$;

/* Задача на странице «Личное». */
create function private.diary_task_secret(t private.diary_tasks) returns boolean
language sql stable set search_path = ''
as $$ select exists (select 1 from private.diary_pages p where p.id = t.page_id and private.diary_secret(p)) $$;

/* Так задачу видят приложение и Claude: день и час — бишкекские, строками. */
create function private.diary_task_view(t private.diary_tasks) returns jsonb
language sql stable set search_path = ''
as $$ select jsonb_build_object('id', t.id, 'page', t.page_id, 'title', t.title, 'note', t.note, 'status', t.status,
    'day', to_char(t.due_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD'), 'time', case when t.timed then to_char(t.due_at at time zone 'Asia/Bishkek', 'HH24:MI') end,
    'remind', t.remind, 'bell', to_char(t.remind_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD"T"HH24:MI'), 'done', to_char(t.done_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD'), 'rev', t.rev, 'at', t.at) $$;

/* Напоминание бота по задаче: поставить, передвинуть или убрать. Прошедшее заново не ставится, а ждущее отправки остаётся. */
create function private.diary_task_bell(t private.diary_tasks) returns void
language plpgsql volatile set search_path = ''
as $$
declare v_due timestamptz := t.remind_at; v_at timestamp := t.due_at at time zone 'Asia/Bishkek'; v_key text := 'task:' || t.id;
begin
  if t.gone_at is not null or t.status = 'done' or t.page_id is not null and not exists (select 1 from private.diary_pages p where p.id = t.page_id and p.gone_at is null and not private.diary_secret(p)) then v_due := null; end if;
  if v_due <= now() and not exists (select 1 from private.reminders r where r.player_id = t.player_id and r.app = 'diary' and r.key = v_key and r.due_at = v_due) then v_due := null; end if;
  perform private.remind(t.player_id, 'diary', v_key, v_due, t.title || case when v_at is null then '' else E'\nСрок: ' || extract(day from v_at) || ' '
    || (array['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'])[extract(month from v_at)::integer] || case when t.timed then to_char(v_at, ', HH24:MI') else '' end end);
end $$;

/* Работу отметили «Личное», удалили или вернули — напоминания её задач меняются вместе с ней. Записи по работе удаляются и возвращаются
 * тоже вместе с ней: их версия (rev) при этом не растёт, поэтому прежние действия с ними по-прежнему можно отменить. */
create function private.diary_page_bells() returns trigger
language plpgsql set search_path = ''
as $$
declare t private.diary_tasks;
begin
  if old.gone_at is distinct from new.gone_at then
    if new.gone_at is not null then update private.diary_pages set gone_at = new.gone_at, seq = nextval('private.diary_seq') where own = new.id and gone_at is null;
    else update private.diary_pages set gone_at = null, seq = nextval('private.diary_seq') where own = new.id and gone_at = old.gone_at; end if;
  end if;
  for t in select * from private.diary_tasks where page_id = new.id and gone_at is null and remind_at is not null loop perform private.diary_task_bell(t); end loop;
  return null;
end $$;
create trigger diary_page_bells after update of hidden, gone_at on private.diary_pages
  for each row when (new.section = 'work' and new.own is null and (old.hidden is distinct from new.hidden or old.gone_at is distinct from new.gone_at)) execute function private.diary_page_bells();

/* ── Прежние функции: те же, но с полем work и задачами ── */
drop function public.diary_pull(bigint);
create or replace function private.diary_snap(p private.diary_pages) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('section', p.section, 'day', p.day, 'title', p.title, 'note', p.note, 'names', to_jsonb(p.names), 'body', p.body, 'years', p.years, 'sex', p.sex, 'own', p.own, 'self', p.self, 'hidden', p.hidden, 'links', p.links, 'dates', p.dates, 'work', p.work, 'gone', p.gone_at is not null) $$;

create function public.diary_pull(p_since bigint default 0, p_v integer default 0) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player();
begin
  return (select jsonb_build_object('pages', coalesce(jsonb_agg(case when p.gone_at is not null or p.section = 'work' and coalesce(p_v, 0) < 2 then jsonb_build_object('id', p.id, 'gone', true)
      else jsonb_build_object('id', p.id, 'section', p.section, 'day', p.day, 'title', p.title, 'note', p.note, 'names', p.names, 'body', p.body, 'years', p.years, 'sex', p.sex, 'own', p.own, 'self', p.self, 'hidden', p.hidden, 'links', p.links, 'dates', p.dates, 'work', p.work, 'rev', p.rev, 'at', p.at, 'words', private.diary_words(p.id)) end order by p.seq), '[]'),
      'seq', coalesce(max(p.seq), p_since), 'more', count(*) = 200, 'tasks', (select coalesce(max(t.seq), 0) from private.diary_tasks t where t.player_id = v_player))
    from (select * from private.diary_pages where player_id = v_player and seq > coalesce(p_since, 0) order by seq limit 200) p);
end $$;

create or replace function public.diary_index(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_guest(p_token, 'diary');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'section', section, 'day', day, 'title', title, 'note', note, 'names', names, 'years', years, 'sex', sex, 'own', own, 'self', self, 'hidden', hidden, 'links', links, 'dates', dates, 'work', work, 'rev', rev, 'size', char_length(body)) order by day desc nulls last, title), '[]')
    from private.diary_pages where player_id = v_player and gone_at is null);
end $$;

create or replace function public.diary_read(p_token text, p_ids bigint[], p_words boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_guest(p_token, 'diary');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'section', section, 'day', day, 'title', title, 'note', note, 'names', names, 'years', years, 'sex', sex, 'own', own, 'self', self, 'hidden', hidden, 'links', links, 'dates', dates, 'work', work, 'rev', rev, 'body', body)
      || case when p_words then jsonb_build_object('words', private.diary_words(id)) else '{}' end order by array_position(p_ids, id)), '[]')
    from private.diary_pages where player_id = v_player and gone_at is null and id = any (p_ids[1:100]));
end $$;

create or replace function public.diary_find(p_token text, p_query text, p_section text default null, p_from date default null, p_to date default null, p_limit integer default 20, p_hidden boolean default false) returns jsonb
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
      where p.player_id = v_player and p.gone_at is null and (p_hidden or not private.diary_secret(p)) and (p_section is null or p.section = p_section) and (p_from is null or coalesce(p.day, (p.work ->> 'on')::date) >= p_from) and (p_to is null or coalesce(p.day, (p.work ->> 'on')::date) <= p_to)),
    hit as (select * from hay where not exists (select 1 from unnest(v_stems) s where position(s in hay.h) = 0))
    select jsonb_build_object('found', (select count(*) from hit), 'pages', coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'section', x.section, 'own', x.own, 'work', x.work, 'day', x.day, 'title', x.title, 'note', x.note,
        'lines', (select coalesce(jsonb_agg(left(l.line, 400)), '[]') from (select line from regexp_split_to_table(x.body || E'\n' || coalesce(x.words, ''), E'\n') line
          where exists (select 1 from unnest(v_stems) s where position(s in replace(lower(line), 'ё', 'е')) > 0) limit 4) l)) order by x.day desc nulls first, x.title), '[]'))
    from (select * from hit order by day desc nulls first, title limit least(greatest(coalesce(p_limit, 20), 1), 50)) x);
end $$;

create or replace function public.diary_commit(p_items jsonb, p_note text, p_words text default '', p_req text default '', p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); it jsonb; p private.diary_pages; v_id bigint; v_before jsonb; v_base integer; v_out jsonb := '[]'; v_names text[]; v_title text; v_ids bigint[] := '{}'; v_own bigint; v_job boolean;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 60 then raise exception 'Некорректный список изменений'; end if;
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
  delete from private.diary_actions a where a.player_id = v_player and not exists (select 1 from private.diary_versions v where v.action_id = a.id) and not exists (select 1 from private.diary_task_versions v where v.action_id = a.id);
  insert into private.diary_actions (player_id, by_claude, note, words, req) values (v_player, p_token is not null, left(coalesce(p_note, ''), 300), btrim(coalesce(p_words, '')), left(coalesce(p_req, ''), 80)) returning id into v_id;
  for it in select * from jsonb_array_elements(p_items) loop
    v_title := left(btrim(regexp_replace(coalesce(it ->> 'title', ''), '[\s\[\]|]+', ' ', 'g')), 120);
    select coalesce(array_agg(distinct left(btrim(x), 60)), '{}') into v_names from (select x from jsonb_array_elements_text(coalesce(it -> 'names', '[]')) x where btrim(x) <> '' limit 30) q;
    v_job := coalesce(it ->> 'section', '') = 'work';
    -- глава принадлежит странице того же владельца; у дня, у главы и у самой страницы глав не бывает; запись по работе принадлежит только работе
    v_own := (select o.id from private.diary_pages o where o.id = (it ->> 'own')::bigint and o.player_id = v_player and o.own is null and o.day is null and (o.section = 'work') = v_job and o.id is distinct from (it ->> 'id')::bigint);
    if it ->> 'id' is null then
      insert into private.diary_pages (player_id, section, day, title, note, names, body, years, sex, own, self, hidden)
        values (v_player, it ->> 'section', (it ->> 'day')::date, v_title, left(btrim(coalesce(it ->> 'note', '')), 300), v_names, coalesce(it ->> 'body', ''),
          left(btrim(coalesce(it ->> 'years', '')), 20), coalesce(it ->> 'sex', ''), v_own, coalesce((it ->> 'self')::boolean, false), coalesce((it ->> 'hidden')::boolean, false)) returning * into p;
      if it ? 'links' then update private.diary_pages set links = private.diary_ties(v_player, p.id, it -> 'links', v_ids) where id = p.id returning * into p; end if;
      if it ? 'dates' then update private.diary_pages set dates = private.diary_dates(it -> 'dates') where id = p.id returning * into p; end if;
      if v_job then
        if it ->> 'own' is not null and v_own is null then raise exception 'Такой работы в дневнике нет'; end if;
        update private.diary_pages set work = private.diary_job(it -> 'work', v_own is not null) where id = p.id returning * into p;
      end if;
      v_before := null; v_base := 0;
    else
      select * into p from private.diary_pages where id = (it ->> 'id')::bigint; v_before := private.diary_snap(p); v_base := p.rev;
      -- «Работа» — раздел со своими записями и задачами: перенести страницу туда или оттуда нельзя, её записи остались бы без хозяина
      if (p.section = 'work') <> v_job then raise exception 'Страницу нельзя перенести в «Работу» или оттуда: создайте новую'; end if;
      if v_job and it ? 'own' and ((p.own is null) <> (v_own is null) or it ->> 'own' is not null and v_own is null) then raise exception 'Такой работы в дневнике нет'; end if;
      if p.day is null and v_title <> p.title and not p.title = any (v_names) then v_names := v_names || p.title; end if;      -- ссылки со старым названием продолжат работать
      update private.diary_pages set section = it ->> 'section', day = (it ->> 'day')::date, title = v_title, note = left(btrim(coalesce(it ->> 'note', '')), 300), names = array_remove(v_names, v_title),
        body = coalesce(it ->> 'body', ''),
        -- приложение из старого кэша этих полей не присылает: прежние остаются
        years = case when it ? 'years' then left(btrim(coalesce(it ->> 'years', '')), 20) else years end, sex = case when it ? 'sex' then coalesce(it ->> 'sex', '') else sex end,
        own = case when it ? 'own' then v_own else own end, self = case when it ? 'self' then coalesce((it ->> 'self')::boolean, false) else self end, hidden = case when it ? 'hidden' then coalesce((it ->> 'hidden')::boolean, false) else hidden end,
        links = case when it ? 'links' then private.diary_ties(v_player, p.id, it -> 'links', v_ids) else links end, dates = case when it ? 'dates' then private.diary_dates(it -> 'dates') else dates end,
        work = case when v_job and it ? 'work' then private.diary_job(it -> 'work', own is not null) else work end, gone_at = case when (it ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p;
    end if;
    insert into private.diary_versions (action_id, page_id, base, rev, before) values (v_id, p.id, v_base, p.rev, v_before);
    update private.diary_versions set before = null where page_id = p.id and before is not null and action_id <= (select action_id from private.diary_versions where page_id = p.id order by action_id desc offset 50 limit 1);      -- тексты — у пятидесяти последних версий
    v_ids := v_ids || p.id; v_out := v_out || jsonb_build_object('id', p.id, 'rev', p.rev);
  end loop;
  return jsonb_build_object('ok', true, 'id', v_id, 'pages', v_out);
exception
  when unique_violation then return jsonb_build_object('ok', false, 'taken', true);                     -- такой день или такое название уже есть
  when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow or invalid_text_representation then raise exception 'Некорректная страница: проверьте раздел, день и название';
end $$;

create or replace function public.diary_undo(p_id bigint, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); a private.diary_actions; v private.diary_versions; p private.diary_pages; b jsonb; v_id bigint; v_was jsonb; v_rev integer; n integer := 0; w private.diary_task_versions; t private.diary_tasks; m integer := 0;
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
      years = coalesce(b ->> 'years', years), sex = coalesce(b ->> 'sex', sex), own = case when b ? 'own' then (b ->> 'own')::bigint else own end, self = coalesce((b ->> 'self')::boolean, self),
      hidden = coalesce((b ->> 'hidden')::boolean, hidden), links = coalesce(b -> 'links', links), dates = coalesce(b -> 'dates', dates), work = coalesce(b -> 'work', work),
      gone_at = case when (b ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p; end if;
    update private.diary_versions set rev = p.rev where page_id = p.id and rev = v.base and action_id < p_id;           -- страница снова такая, какой её оставило предыдущее действие
    insert into private.diary_versions (action_id, page_id, base, rev, before) values (v_id, p.id, v_rev, p.rev, v_was); n := n + 1;
  end loop;
  for w in select * from private.diary_task_versions where action_id = p_id loop
    select * into t from private.diary_tasks where id = w.task_id; v_was := private.diary_task_snap(t); b := w.before; v_rev := t.rev;
    if t.rev <> w.rev then raise exception 'Задачу «%» потом меняли. Сначала отмените более позднее', t.title; end if;
    if b is null and w.base > 0 then raise exception 'Действие слишком давнее: прежняя задача уже не хранится'; end if;
    if b is null then update private.diary_tasks set gone_at = now(), rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = t.id returning * into t;
    else update private.diary_tasks set page_id = (b ->> 'page')::bigint, title = b ->> 'title', note = b ->> 'note', status = b ->> 'status', due_at = (b ->> 'due_at')::timestamptz, timed = (b ->> 'timed')::boolean, remind = b ->> 'remind',
      remind_at = (b ->> 'remind_at')::timestamptz, done_at = (b ->> 'done_at')::timestamptz, gone_at = case when (b ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = t.id returning * into t; end if;
    update private.diary_task_versions set rev = t.rev where task_id = t.id and rev = w.base and action_id < p_id;
    insert into private.diary_task_versions (action_id, task_id, base, rev, before) values (v_id, t.id, v_rev, t.rev, v_was); m := m + 1;
    perform private.diary_task_bell(t);
  end loop;
  update private.diary_actions set undone_at = now() where id = p_id;
  return jsonb_build_object('undone', a.note, 'pages', n, 'tasks', m);
exception when unique_violation then raise exception 'Вернуть нельзя: такой день или страница с таким названием уже есть';
end $$;

create or replace function public.diary_log(p_limit integer default 30, p_page bigint default null, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'at', a.at, 'claude', a.by_claude, 'note', case when s.secret then 'Личная страница' else a.note end, 'undone', a.undone_at is not null,
      'pages', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'title', case when s.secret and private.diary_secret(p) then '' else p.title end, 'day', p.day, 'gone', p.gone_at is not null)), '[]') from private.diary_versions v join private.diary_pages p on p.id = v.page_id where v.action_id = a.id),
      'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', case when s.secret and private.diary_task_secret(t) then '' else t.title end, 'hidden', private.diary_task_secret(t), 'gone', t.gone_at is not null)), '[]') from private.diary_task_versions v join private.diary_tasks t on t.id = v.task_id where v.action_id = a.id))
      || case when p_page is null then '{}'::jsonb else (select jsonb_build_object('before', v.before) from private.diary_versions v where v.action_id = a.id and v.page_id = p_page) end order by a.id desc), '[]')
    from (select * from private.diary_actions x where x.player_id = v_player and (p_page is null or exists (select 1 from private.diary_versions v where v.action_id = x.id and v.page_id = p_page))
      order by x.id desc limit least(greatest(coalesce(p_limit, 30), 1), 100)) a,
      -- Claude узнаёт о личных страницах только по прямой просьбе: в общем журнале их названий нет
      lateral (select p_token is not null and p_page is null and (exists (select 1 from private.diary_versions v join private.diary_pages p on p.id = v.page_id where v.action_id = a.id and private.diary_secret(p))
        or exists (select 1 from private.diary_task_versions v join private.diary_tasks t on t.id = v.task_id where v.action_id = a.id and private.diary_task_secret(t))) as secret) s);
end $$;

/* ── Задачи ── */
/* Общее начало записи: очередь по игроку и повтор той же просьбы. Возвращает номер прежнего действия или null. */
create function private.diary_task_again(p_player text, p_req text) returns bigint
language plpgsql volatile set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('diary:' || p_player));
  if coalesce(p_req, '') = '' then return null; end if;
  return (select id from private.diary_actions where player_id = p_player and req = p_req and undone_at is null and at > now() - interval '10 minutes' order by id desc limit 1);
end $$;

/* Записать новый вид задачи вместе с журналом и напоминанием. t — уже изменённая строка. */
create function private.diary_task_put(t private.diary_tasks, p_note text, p_words text, p_req text, p_claude boolean) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare v_id bigint; o private.diary_tasks; v_before jsonb;
begin
  if length(coalesce(p_words, '')) > 100000 then raise exception 'Слишком длинный рассказ за один раз: разделите его на части'; end if;
  t.done_at := case when t.status = 'done' then coalesce(t.done_at, now()) end;
  insert into private.diary_actions (player_id, by_claude, note, words, req) values (t.player_id, p_claude, left(p_note || t.title, 300), btrim(coalesce(p_words, '')), left(coalesce(p_req, ''), 80)) returning id into v_id;
  if t.id is null then
    insert into private.diary_tasks (player_id, page_id, title, note, status, due_at, timed, remind, remind_at, done_at)
      values (t.player_id, t.page_id, t.title, t.note, t.status, t.due_at, t.timed, t.remind, t.remind_at, t.done_at) returning * into t;
  else
    select * into o from private.diary_tasks where id = t.id; v_before := private.diary_task_snap(o);
    update private.diary_tasks set page_id = t.page_id, title = t.title, note = t.note, status = t.status, due_at = t.due_at, timed = t.timed, remind = t.remind, remind_at = t.remind_at, done_at = t.done_at, gone_at = t.gone_at,
      rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = t.id returning * into t;
  end if;
  insert into private.diary_task_versions (action_id, task_id, base, rev, before) values (v_id, t.id, coalesce(o.rev, 0), t.rev, v_before);
  delete from private.diary_tasks where player_id = t.player_id and gone_at < now() - interval '30 days';
  perform private.diary_task_bell(t);
  return jsonb_build_object('ok', true, 'id', v_id, 'task', private.diary_task_view(t));
end $$;

/* Задачи. Сайту — изменившиеся после p_since (удалённые одной отметкой), по 500; Claude — все живые, «Личное» — только с p_hidden. */
create function public.diary_task_list(p_since bigint default 0, p_hidden boolean default false, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token);
begin
  if p_token is not null then
    return (select jsonb_build_object('tasks', coalesce(jsonb_agg(private.diary_task_view(t) order by t.due_at nulls last, t.id), '[]')) from private.diary_tasks t
      where t.player_id = v_player and t.gone_at is null and (coalesce(p_hidden, false) or not private.diary_task_secret(t))
        and (t.page_id is null or exists (select 1 from private.diary_pages p where p.id = t.page_id and p.gone_at is null)));
  end if;
  return (select jsonb_build_object('tasks', coalesce(jsonb_agg(case when q.gone_at is not null then jsonb_build_object('id', q.id, 'gone', true) else private.diary_task_view(t) end order by q.seq), '[]'),
      'seq', coalesce(max(q.seq), p_since), 'more', count(*) = 500)
    from (select id, seq, gone_at from private.diary_tasks where player_id = v_player and seq > coalesce(p_since, 0) order by seq limit 500) q join private.diary_tasks t on t.id = q.id);
end $$;

/* Новая задача или правка. p_task: id и base у существующей; title, note, page, status, day, time, remind, bell. Чего не прислали, то остаётся. */
create function public.diary_task_save(p_task jsonb, p_words text default '', p_req text default '', p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); v_again bigint; t private.diary_tasks; v_new boolean; v_day text; v_time text; v_bell text; v_local timestamp;
begin
  if jsonb_typeof(p_task) is distinct from 'object' then raise exception 'Некорректная задача'; end if;
  v_new := p_task ->> 'id' is null; v_again := private.diary_task_again(v_player, p_req);
  if v_again is not null then return jsonb_build_object('ok', true, 'id', v_again, 'again', true); end if;
  if v_new then
    if (select count(*) from private.diary_tasks where player_id = v_player and gone_at is null) >= 5000 then raise exception 'Задач слишком много: удалите старые'; end if;
    t.player_id := v_player; t.note := ''; t.status := 'new'; t.timed := false; t.remind := 'none';
  else
    select * into t from private.diary_tasks where id = (p_task ->> 'id')::bigint and player_id = v_player and gone_at is null and rev = (p_task ->> 'base')::integer;
    if t.id is null then return jsonb_build_object('ok', false); end if;
  end if;
  if v_new or p_task ? 'title' then t.title := left(btrim(regexp_replace(coalesce(p_task ->> 'title', ''), '\s+', ' ', 'g')), 200); end if;
  if t.title = '' then raise exception 'Напишите, что нужно сделать'; end if;
  if p_task ? 'note' then t.note := left(btrim(coalesce(p_task ->> 'note', '')), 4000); end if;
  if p_task ? 'status' then t.status := p_task ->> 'status'; if t.status is distinct from 'done' then t.done_at := null; end if; end if;
  if p_task ? 'page' then
    t.page_id := (p_task ->> 'page')::bigint;
    if t.page_id is not null and not exists (select 1 from private.diary_pages p where p.id = t.page_id and p.player_id = v_player and p.section = 'work' and p.own is null and p.gone_at is null) then raise exception 'Такой работы в дневнике нет'; end if;
  end if;
  -- срок и напоминание считаем заново, если прислали хоть что-то из них
  v_local := t.due_at at time zone 'Asia/Bishkek'; v_day := to_char(v_local, 'YYYY-MM-DD'); v_time := case when t.timed then to_char(v_local, 'HH24:MI') end; v_bell := to_char(t.remind_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD"T"HH24:MI');
  if p_task ?| array['day', 'time', 'remind', 'bell'] then
    if p_task ? 'day' then v_day := nullif(p_task ->> 'day', ''); end if; if p_task ? 'time' then v_time := nullif(p_task ->> 'time', ''); end if;
    if p_task ? 'remind' then t.remind := coalesce(nullif(p_task ->> 'remind', ''), 'none'); end if; if p_task ? 'bell' then v_bell := nullif(p_task ->> 'bell', ''); end if;
    if v_day !~ '^2[01][0-9]{2}-[0-9]{2}-[0-9]{2}$' or v_time !~ '^[0-9]{2}:[0-9]{2}$' or v_bell !~ '^2[01][0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$' then raise exception 'Некорректный срок задачи'; end if;
    t.due_at := (v_day::date + coalesce(v_time, '00:00')::time) at time zone 'Asia/Bishkek'; t.timed := v_day is not null and v_time is not null;
    if t.remind = 'hour' and not t.timed then t.remind := 'morn'; end if;                       -- час не назван: напомним утром
    if t.remind = 'morn' and t.due_at is null or t.remind = 'own' and v_bell is null then t.remind := 'none'; end if;
    t.remind_at := case t.remind when 'hour' then t.due_at - interval '1 hour' when 'morn' then (v_day::date + time '09:00') at time zone 'Asia/Bishkek' when 'own' then v_bell::timestamp at time zone 'Asia/Bishkek' end;
  end if;
  return private.diary_task_put(t, case when v_new then 'Новая задача: ' else 'Задача исправлена: ' end, p_words, p_req, p_token is not null);
exception when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow or invalid_text_representation then raise exception 'Некорректная задача: проверьте срок и состояние';
end $$;

create function public.diary_task_status(p_id bigint, p_base integer, p_status text, p_words text default '', p_req text default '', p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); v_again bigint := private.diary_task_again(v_player, p_req); t private.diary_tasks;
begin
  if v_again is not null then return jsonb_build_object('ok', true, 'id', v_again, 'again', true); end if;
  if p_status is null or p_status not in ('new', 'doing', 'done') then raise exception 'Состояние задачи: новая, в работе или готово'; end if;
  select * into t from private.diary_tasks where id = p_id and player_id = v_player and gone_at is null and rev = p_base;
  if t.id is null then return jsonb_build_object('ok', false); end if;
  t.status := p_status;
  return private.diary_task_put(t, case p_status when 'done' then 'Задача готова: ' when 'doing' then 'Задача в работе: ' else 'Задача снова новая: ' end, p_words, p_req, p_token is not null);
end $$;

create function public.diary_task_delete(p_id bigint, p_base integer, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); t private.diary_tasks;
begin
  perform private.diary_task_again(v_player, '');
  select * into t from private.diary_tasks where id = p_id and player_id = v_player and gone_at is null and rev = p_base;
  if t.id is null then return jsonb_build_object('ok', false); end if;
  t.gone_at := now(); return private.diary_task_put(t, 'Задача удалена: ', '', '', p_token is not null);
end $$;

revoke all on function private.diary_job(jsonb, boolean), private.diary_task_snap(private.diary_tasks), private.diary_task_secret(private.diary_tasks), private.diary_task_view(private.diary_tasks), private.diary_task_bell(private.diary_tasks),
  private.diary_page_bells(), private.diary_task_again(text, text), private.diary_task_put(private.diary_tasks, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.diary_pull(bigint, integer), public.diary_task_list(bigint, boolean, text), public.diary_task_save(jsonb, text, text, text), public.diary_task_status(bigint, integer, text, text, text, text), public.diary_task_delete(bigint, integer, text) from public, anon, authenticated;
grant execute on function public.diary_pull(bigint, integer) to authenticated;
-- anon: через них работает Claude, владельца называет пропуск p_token; без него и без входа функции отказывают
grant execute on function public.diary_task_list(bigint, boolean, text), public.diary_task_save(jsonb, text, text, text), public.diary_task_status(bigint, integer, text, text, text, text), public.diary_task_delete(bigint, integer, text) to anon, authenticated;
