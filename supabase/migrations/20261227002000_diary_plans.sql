-- KuApp · «Мой дневник» 7.1: задачи обо всём, а не только о работе, и задачи из планов.
--
-- Как устроено
--   1. diary_tasks.refs — страницы, о которых задача: люди, семья, места, «Я», заметки (до десяти). Работа по-прежнему одна, в page_id;
--      сюда попадает только личная, чтобы и задача стала личной.
--   2. План — строка «- [ ] дело» на странице дня. Задача помнит день (src) и строку (line). Какие задачи завести, поправить и убрать, решает
--      общий код сайта и Claude (apps/diary/js/plans.js); он присылает их вместе со страницей в поле plans, и запись вместе с журналом общая:
--      одна отмена возвращает и текст, и задачи. Отметка «готово» в задаче ставит галочку и в тексте дня.
--   3. Задача, у которой личная хотя бы одна из страниц, — личная: не видна и напоминаний не имеет. Отметка меняется — задачи меняются вместе с ней.
--   4. Прежние планы предлагаются один раз: diary_plans() заводит отмеченные и запоминает, что список показан.
--   5. Все update и delete — с where: на сервере включён safeupdate.

alter table private.diary_tasks
  add column refs bigint[] not null default '{}' check (cardinality(refs) <= 10),
  add column src  bigint references private.diary_pages (id) on delete set null,
  add column line text not null default '' check (char_length(line) <= 1000);
create index diary_tasks_src_idx on private.diary_tasks (src) where src is not null;
create index diary_tasks_refs_idx on private.diary_tasks using gin (refs);
create table private.diary_state (
  player_id text primary key references public.players (id) on delete cascade,
  plans_at  timestamptz                                                      -- когда разобран список прежних планов
);
alter table private.diary_state enable row level security;                   -- без политик: только функции ниже
revoke all on private.diary_state from public, anon, authenticated;

/* ── Задача: внутреннее ── */
create or replace function private.diary_task_snap(t private.diary_tasks) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('page', t.page_id, 'title', t.title, 'note', t.note, 'status', t.status, 'due_at', t.due_at, 'timed', t.timed, 'remind', t.remind, 'remind_at', t.remind_at, 'done_at', t.done_at, 'gone', t.gone_at is not null, 'refs', t.refs, 'src', t.src, 'line', t.line) $$;

/* Личная: такова работа, день или хотя бы одна из страниц, о которых она. */
create or replace function private.diary_task_secret(t private.diary_tasks) returns boolean
language sql stable set search_path = ''
as $$ select exists (select 1 from private.diary_pages p where p.id = any (t.refs || t.page_id || t.src) and private.diary_secret(p)) $$;

create or replace function private.diary_task_view(t private.diary_tasks) returns jsonb
language sql stable set search_path = ''
as $$ select jsonb_build_object('id', t.id, 'page', t.page_id, 'title', t.title, 'note', t.note, 'status', t.status,
    'day', to_char(t.due_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD'), 'time', case when t.timed then to_char(t.due_at at time zone 'Asia/Bishkek', 'HH24:MI') end,
    'remind', t.remind, 'bell', to_char(t.remind_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD"T"HH24:MI'), 'done', to_char(t.done_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD'), 'rev', t.rev, 'at', t.at,
    'refs', t.refs, 'src', t.src, 'line', t.line, 'hidden', private.diary_task_secret(t)) $$;

create or replace function private.diary_task_bell(t private.diary_tasks) returns void
language plpgsql volatile set search_path = ''
as $$
declare v_due timestamptz := t.remind_at; v_at timestamp := t.due_at at time zone 'Asia/Bishkek'; v_key text := 'task:' || t.id;
begin
  if t.gone_at is not null or t.status = 'done' or t.page_id is not null and not exists (select 1 from private.diary_pages p where p.id = t.page_id and p.gone_at is null) or private.diary_task_secret(t) then v_due := null; end if;
  if v_due <= now() and not exists (select 1 from private.reminders r where r.player_id = t.player_id and r.app = 'diary' and r.key = v_key and r.due_at = v_due) then v_due := null; end if;
  perform private.remind(t.player_id, 'diary', v_key, v_due, t.title || case when v_at is null then '' else E'\nСрок: ' || extract(day from v_at) || ' '
    || (array['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'])[extract(month from v_at)::integer] || case when t.timed then to_char(v_at, ', HH24:MI') else '' end end);
end $$;

/* Страницу отметили «Личное», удалили или вернули — меняются и её задачи; записи по работе уходят и возвращаются вместе с работой. */
create or replace function private.diary_page_bells() returns trigger
language plpgsql set search_path = ''
as $$
declare t private.diary_tasks; v_ids bigint[] := array(select id from private.diary_pages where id = new.id or own = new.id);       -- страница могла стать главой: её личное — у хозяина
begin
  if new.section = 'work' and old.gone_at is distinct from new.gone_at then
    if new.gone_at is not null then update private.diary_pages set gone_at = new.gone_at, seq = nextval('private.diary_seq') where own = new.id and gone_at is null;
    else update private.diary_pages set gone_at = null, seq = nextval('private.diary_seq') where own = new.id and gone_at = old.gone_at; end if;
  end if;
  -- seq сдвигаем и у задач: приложение перечитает, личные ли они теперь
  update private.diary_tasks set seq = nextval('private.diary_seq') where player_id = new.player_id and (page_id = new.id or refs && v_ids);
  for t in select * from private.diary_tasks where player_id = new.player_id and (page_id = new.id or refs && v_ids) and gone_at is null and remind_at is not null loop perform private.diary_task_bell(t); end loop;
  return null;
end $$;
drop trigger diary_page_bells on private.diary_pages;
create trigger diary_page_bells after update of hidden, gone_at, own on private.diary_pages
  for each row when (new.section <> 'day' and (new.section <> 'work' or new.own is null) and (old.hidden is distinct from new.hidden or old.gone_at is distinct from new.gone_at or old.own is distinct from new.own)) execute function private.diary_page_bells();

/* Поля задачи из присланного p: чего нет, то остаётся. */
create function private.diary_task_fill(t private.diary_tasks, p jsonb) returns private.diary_tasks
language plpgsql stable set search_path = ''
as $$
declare v_day text; v_time text; v_bell text; v_local timestamp;
begin
  if t.id is null or p ? 'title' then t.title := left(btrim(regexp_replace(coalesce(p ->> 'title', ''), '\s+', ' ', 'g')), 200); end if;
  if t.title = '' then raise exception 'Напишите, что нужно сделать'; end if;
  if p ? 'note' then t.note := left(btrim(coalesce(p ->> 'note', '')), 4000); end if;
  if p ? 'status' then t.status := p ->> 'status'; if t.status is distinct from 'done' then t.done_at := null; end if; end if;
  if p ? 'page' then
    t.page_id := (p ->> 'page')::bigint;
    if t.page_id is not null and not exists (select 1 from private.diary_pages g where g.id = t.page_id and g.player_id = t.player_id and g.section = 'work' and g.own is null and g.gone_at is null) then raise exception 'Такой работы в дневнике нет'; end if;
  end if;
  if p ? 'refs' then
    t.refs := array(select q.id from (select g.id, min(r.n) as n from jsonb_array_elements_text(case when jsonb_typeof(p -> 'refs') = 'array' then p -> 'refs' else '[]' end) with ordinality r(x, n)
      join private.diary_pages g on g.id = r.x::bigint where g.player_id = t.player_id and g.gone_at is null and g.own is null and (g.section in ('me', 'family', 'people', 'places', 'notes') or g.section = 'work' and g.hidden) group by g.id) q order by q.n limit 10);
  end if;
  -- срок и напоминание считаем заново, если прислали хоть что-то из них
  v_local := t.due_at at time zone 'Asia/Bishkek'; v_day := to_char(v_local, 'YYYY-MM-DD'); v_time := case when t.timed then to_char(v_local, 'HH24:MI') end; v_bell := to_char(t.remind_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD"T"HH24:MI');
  if p ?| array['day', 'time', 'remind', 'bell'] then
    if p ? 'day' then v_day := nullif(p ->> 'day', ''); end if; if p ? 'time' then v_time := nullif(p ->> 'time', ''); end if;
    if p ? 'remind' then t.remind := coalesce(nullif(p ->> 'remind', ''), 'none'); end if; if p ? 'bell' then v_bell := nullif(p ->> 'bell', ''); end if;
    if v_day !~ '^2[01][0-9]{2}-[0-9]{2}-[0-9]{2}$' or v_time !~ '^[0-9]{2}:[0-9]{2}$' or v_bell !~ '^2[01][0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$' then raise exception 'Некорректный срок задачи'; end if;
    t.due_at := (v_day::date + coalesce(v_time, '00:00')::time) at time zone 'Asia/Bishkek'; t.timed := v_day is not null and v_time is not null;
    if t.remind = 'hour' and not t.timed then t.remind := 'morn'; end if;                       -- час не назван: напомним утром
    if t.remind = 'morn' and t.due_at is null or t.remind = 'own' and v_bell is null then t.remind := 'none'; end if;
    t.remind_at := case t.remind when 'hour' then t.due_at - interval '1 hour' when 'morn' then (v_day::date + time '09:00') at time zone 'Asia/Bishkek' when 'own' then v_bell::timestamp at time zone 'Asia/Bishkek' end;
  end if;
  return t;
end $$;

/* Записать новый вид задачи под действием p_action: версия, напоминание. t — уже изменённая строка. */
create function private.diary_task_write(p_action bigint, t private.diary_tasks) returns private.diary_tasks
language plpgsql volatile set search_path = ''
as $$
declare o private.diary_tasks; v_before jsonb;
begin
  t.done_at := case when t.status = 'done' then coalesce(t.done_at, now()) end;
  if t.id is null then
    if (select count(*) from private.diary_tasks where player_id = t.player_id and gone_at is null) >= 5000 then raise exception 'Задач слишком много: удалите старые'; end if;
    insert into private.diary_tasks (player_id, page_id, title, note, status, due_at, timed, remind, remind_at, done_at, refs, src, line)
      values (t.player_id, t.page_id, t.title, t.note, t.status, t.due_at, t.timed, t.remind, t.remind_at, t.done_at, t.refs, t.src, t.line) returning * into t;
  else
    select * into o from private.diary_tasks where id = t.id; v_before := private.diary_task_snap(o);
    update private.diary_tasks set page_id = t.page_id, title = t.title, note = t.note, status = t.status, due_at = t.due_at, timed = t.timed, remind = t.remind, remind_at = t.remind_at, done_at = t.done_at, gone_at = t.gone_at,
      refs = t.refs, line = t.line, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = t.id returning * into t;
  end if;
  insert into private.diary_task_versions (action_id, task_id, base, rev, before) values (p_action, t.id, coalesce(o.rev, 0), t.rev, v_before);
  perform private.diary_task_bell(t); return t;
end $$;

/* Пустая новая задача игрока. */
create function private.diary_task_blank(p_player text) returns private.diary_tasks
language plpgsql stable set search_path = ''
as $$
declare t private.diary_tasks;
begin
  t.player_id := p_player; t.note := ''; t.status := 'new'; t.timed := false; t.remind := 'none'; t.refs := '{}'; t.line := ''; return t;
end $$;

/* Задача из плана на странице дня: завести, поправить, отметить или убрать. Уже удалённую не трогаем, такую же второй раз не заводим. */
create function private.diary_plan(p_action bigint, p private.diary_pages, p_op jsonb) returns integer
language plpgsql volatile set search_path = ''
as $$
declare t private.diary_tasks; v_line text := btrim(coalesce(p_op ->> 'line', ''));
begin
  if p.section <> 'day' or char_length(v_line) > 1000 then return 0; end if;
  if p_op ->> 'id' is null then
    if v_line = '' or exists (select 1 from private.diary_tasks x where x.src = p.id and x.line = v_line and x.gone_at is null) then return 0; end if;
    t := private.diary_task_blank(p.player_id); t.src := p.id;
  else
    select * into t from private.diary_tasks x where x.id = (p_op ->> 'id')::bigint and x.src = p.id and x.gone_at is null;
    if t.id is null or exists (select 1 from private.diary_task_versions v where v.action_id = p_action and v.task_id = t.id) then return 0; end if;
    if (p_op ->> 'gone')::boolean then t.gone_at := now(); end if;
  end if;
  if v_line <> '' then t.line := v_line; end if;
  perform private.diary_task_write(p_action, private.diary_task_fill(t, p_op - 'page')); return 1;
end $$;

/* Отметка в задаче — и на странице дня, тем же действием. */
create function private.diary_plan_mark(p_action bigint, t private.diary_tasks) returns void
language plpgsql volatile set search_path = ''
as $$
declare p private.diary_pages; v_was jsonb; v_body text;
begin
  select * into p from private.diary_pages where id = t.src and gone_at is null; if p.id is null or t.line = '' then return; end if;
  select string_agg(case when l ~ '^\s*[-*]\s+\[[ xXхХ]\]\s+' and btrim(regexp_replace(l, '^\s*[-*]\s+\[[ xXхХ]\]\s+', '')) = t.line
      then regexp_replace(l, '\[[ xXхХ]\]', case when t.status = 'done' then '[x]' else '[ ]' end) else l end, E'\n' order by n) into v_body from regexp_split_to_table(p.body, E'\n') with ordinality s(l, n);
  if v_body is null or v_body = p.body then return; end if; v_was := private.diary_snap(p);
  update private.diary_pages set body = v_body, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p;
  insert into private.diary_versions (action_id, page_id, base, rev, before) values (p_action, p.id, p.rev - 1, p.rev, v_was);
end $$;

create or replace function private.diary_task_put(t private.diary_tasks, p_note text, p_words text, p_req text, p_claude boolean) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare v_id bigint; v_done boolean := false;
begin
  if length(coalesce(p_words, '')) > 100000 then raise exception 'Слишком длинный рассказ за один раз: разделите его на части'; end if;
  insert into private.diary_actions (player_id, by_claude, note, words, req) values (t.player_id, p_claude, left(p_note || t.title, 300), btrim(coalesce(p_words, '')), left(coalesce(p_req, ''), 80)) returning id into v_id;
  if t.id is not null then v_done := (select x.status = 'done' from private.diary_tasks x where x.id = t.id); end if;
  t := private.diary_task_write(v_id, t);
  if t.src is not null and t.gone_at is null and v_done <> (t.status = 'done') then perform private.diary_plan_mark(v_id, t); end if;
  delete from private.diary_tasks where player_id = t.player_id and gone_at < now() - interval '30 days';
  return jsonb_build_object('ok', true, 'id', v_id, 'task', private.diary_task_view(t));
end $$;

/* ── Прежние функции: те же, но со страницами задачи и планами ── */
create or replace function public.diary_task_save(p_task jsonb, p_words text default '', p_req text default '', p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); v_again bigint; t private.diary_tasks; v_new boolean;
begin
  if jsonb_typeof(p_task) is distinct from 'object' then raise exception 'Некорректная задача'; end if;
  v_new := p_task ->> 'id' is null; v_again := private.diary_task_again(v_player, p_req);
  if v_again is not null then return jsonb_build_object('ok', true, 'id', v_again, 'again', true); end if;
  if v_new then
    t := private.diary_task_blank(v_player);
  else
    select * into t from private.diary_tasks where id = (p_task ->> 'id')::bigint and player_id = v_player and gone_at is null and rev = (p_task ->> 'base')::integer;
    if t.id is null then return jsonb_build_object('ok', false); end if;
  end if;
  return private.diary_task_put(private.diary_task_fill(t, p_task), case when v_new then 'Новая задача: ' else 'Задача исправлена: ' end, p_words, p_req, p_token is not null);
exception when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow or invalid_text_representation then raise exception 'Некорректная задача: проверьте срок и состояние';
end $$;

create or replace function public.diary_commit(p_items jsonb, p_note text, p_words text default '', p_req text default '', p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); it jsonb; p private.diary_pages; v_id bigint; v_before jsonb; v_base integer; v_out jsonb := '[]'; v_names text[]; v_title text; v_ids bigint[] := '{}'; v_own bigint; v_job boolean; v_op jsonb; v_plans integer := 0;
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
  -- удалённую личную страницу держим, пока о ней есть задача: иначе задача перестала бы быть личной
  delete from private.diary_pages g where g.player_id = v_player and g.gone_at < now() - interval '30 days' and not (g.hidden and exists (select 1 from private.diary_tasks t where t.player_id = v_player and t.gone_at is null and t.refs @> array[g.id]));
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
    if jsonb_typeof(it -> 'plans') = 'array' then
      for v_op in select * from jsonb_array_elements(it -> 'plans') limit 200 loop v_plans := v_plans + private.diary_plan(v_id, p, v_op); end loop;
    end if;
    v_ids := v_ids || p.id; v_out := v_out || jsonb_build_object('id', p.id, 'rev', p.rev);
  end loop;
  return jsonb_build_object('ok', true, 'id', v_id, 'pages', v_out, 'plans', v_plans);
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
      remind_at = (b ->> 'remind_at')::timestamptz, done_at = (b ->> 'done_at')::timestamptz,
      refs = case when b ? 'refs' then array(select jsonb_array_elements_text(b -> 'refs')::bigint) else refs end, line = coalesce(b ->> 'line', line), gone_at = case when (b ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = t.id returning * into t; end if;
    update private.diary_task_versions set rev = t.rev where task_id = t.id and rev = w.base and action_id < p_id;
    insert into private.diary_task_versions (action_id, task_id, base, rev, before) values (v_id, t.id, v_rev, t.rev, v_was); m := m + 1;
    perform private.diary_task_bell(t);
  end loop;
  update private.diary_actions set undone_at = now() where id = p_id;
  return jsonb_build_object('undone', a.note, 'pages', n, 'tasks', m);
exception when unique_violation then raise exception 'Вернуть нельзя: такой день или страница с таким названием уже есть';
end $$;

create or replace function public.diary_pull(p_since bigint default 0, p_v integer default 0) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player();
begin
  return (select jsonb_build_object('pages', coalesce(jsonb_agg(case when p.gone_at is not null or p.section = 'work' and coalesce(p_v, 0) < 2 then jsonb_build_object('id', p.id, 'gone', true)
      else jsonb_build_object('id', p.id, 'section', p.section, 'day', p.day, 'title', p.title, 'note', p.note, 'names', p.names, 'body', p.body, 'years', p.years, 'sex', p.sex, 'own', p.own, 'self', p.self, 'hidden', p.hidden, 'links', p.links, 'dates', p.dates, 'work', p.work, 'rev', p.rev, 'at', p.at, 'words', private.diary_words(p.id)) end order by p.seq), '[]'),
      'seq', coalesce(max(p.seq), p_since), 'more', count(*) = 200, 'tasks', (select coalesce(max(t.seq), 0) from private.diary_tasks t where t.player_id = v_player),
      'plans', exists (select 1 from private.diary_state s where s.player_id = v_player and s.plans_at is not null))
    from (select * from private.diary_pages where player_id = v_player and seq > coalesce(p_since, 0) order by seq limit 200) p);
end $$;

/* Прежние планы: завести отмеченные и больше не предлагать. p_items: src, line, title, day, time, remind, refs. Пустой список — «не надо». */
create function public.diary_plans(p_items jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_id bigint; n integer := 0; it jsonb; p private.diary_pages;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 500 then raise exception 'Некорректный список планов'; end if;
  perform pg_advisory_xact_lock(hashtext('diary:' || v_player));
  if jsonb_array_length(p_items) > 0 then
    insert into private.diary_actions (player_id, by_claude, note) values (v_player, false, 'Задачи из прежних планов') returning id into v_id;
    for it in select * from jsonb_array_elements(p_items) loop
      select * into p from private.diary_pages where id = (it ->> 'src')::bigint and player_id = v_player and gone_at is null;
      if p.id is not null then n := n + private.diary_plan(v_id, p, it - 'id'); end if;
    end loop;
    if n = 0 then delete from private.diary_actions where id = v_id; v_id := null; end if;
  end if;
  insert into private.diary_state (player_id, plans_at) values (v_player, now()) on conflict (player_id) do update set plans_at = excluded.plans_at;
  return jsonb_build_object('ok', true, 'id', v_id, 'made', n);
exception when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow or invalid_text_representation then raise exception 'Некорректная задача: проверьте срок и состояние';
end $$;

revoke all on function private.diary_task_fill(private.diary_tasks, jsonb), private.diary_task_write(bigint, private.diary_tasks), private.diary_task_blank(text), private.diary_plan(bigint, private.diary_pages, jsonb), private.diary_plan_mark(bigint, private.diary_tasks) from public, anon, authenticated;
revoke all on function public.diary_plans(jsonb) from public, anon, authenticated;
grant execute on function public.diary_plans(jsonb) to authenticated;
