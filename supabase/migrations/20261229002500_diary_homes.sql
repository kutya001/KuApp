-- KuApp · «Мой дневник» 7.6: основные списки задач и подсписки.
--
-- Как устроено
--   1. Основных списков три, они постоянные: me — «Личные», work — «Работа», all — «Общее». Таблицы для них нет.
--   2. diary_lists — подсписки игрока, home — в каком основном списке лежит. Прежние списки попали в «Общее».
--   3. Основной список задачи приложение определяет само: есть работа — work, названы вы, семья или люди — me, иначе all (DiaryPlans.home).
--      В diary_tasks.home пишется только ручной выбор; пусто — «само». Поэтому готовые задачи раскладываются без правки данных.
--      Задача с работой и без подсписка лежит в «подсписке» этой работы: строки в базе для него нет.
--   4. Прежнее приложение поля home не присылает: выбор тогда не меняется.

alter table private.diary_lists add column home text not null default 'all' check (home in ('me', 'work', 'all'));
drop index private.diary_lists_title_idx;                                   -- «Встречи» могут быть и в «Личных», и в «Работе»
create unique index diary_lists_title_idx on private.diary_lists (player_id, home, lower(title));
alter table private.diary_tasks add column home text check (home in ('me', 'work', 'all'));

create or replace function private.diary_list_all(p_player text) returns jsonb
language sql stable set search_path = ''
as $$ select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'home', l.home) order by l.id), '[]') from private.diary_lists l where l.player_id = p_player $$;

/* Новый подсписок (p_id пуст), новое название или другой основной список. p_home пуст — «Общее» у нового, у готового остаётся прежний. */
drop function public.diary_list_save(bigint, text, text);
create function public.diary_list_save(p_id bigint, p_title text, p_home text default null, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')); l private.diary_lists;
begin
  if v_title = '' then raise exception 'Напишите название списка'; end if;
  if char_length(v_title) > 40 then raise exception 'Слишком длинное название списка: не больше 40 знаков'; end if;
  if p_home not in ('me', 'work', 'all') then raise exception 'Такого основного списка нет'; end if;
  perform pg_advisory_xact_lock(hashtext('diary:' || v_player));
  if p_id is null then
    if (select count(*) from private.diary_lists where player_id = v_player) >= 50 then raise exception 'Списков уже 50: уберите лишние'; end if;
    insert into private.diary_lists (player_id, title, home) values (v_player, v_title, coalesce(p_home, 'all')) returning * into l;
  else
    update private.diary_lists set title = v_title, home = coalesce(p_home, home) where id = p_id and player_id = v_player returning * into l;
    if l.id is null then raise exception 'Такого списка нет: его удалили'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', l.id, 'title', l.title, 'home', l.home);
exception when unique_violation then raise exception 'Список «%» уже есть', v_title;
end $$;

/* Убрать подсписок. Его задачи остаются в том же основном списке; seq сдвигаем, чтобы приложение их перечитало. */
create or replace function public.diary_list_drop(p_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_home text; n integer;
begin
  perform pg_advisory_xact_lock(hashtext('diary:' || v_player));
  select home into v_home from private.diary_lists where id = p_id and player_id = v_player;
  if v_home is null then raise exception 'Такого списка нет: его удалили'; end if;
  update private.diary_tasks set list_id = null, home = v_home, seq = nextval('private.diary_seq') where list_id = p_id and player_id = v_player; get diagnostics n = row_count;
  delete from private.diary_lists where id = p_id and player_id = v_player;
  return jsonb_build_object('ok', true, 'tasks', n);
end $$;

/* ── Прежние функции: те же, но с основным списком ── */
create or replace function private.diary_task_snap(t private.diary_tasks) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('page', t.page_id, 'title', t.title, 'note', t.note, 'status', t.status, 'due_at', t.due_at, 'timed', t.timed, 'remind', t.remind, 'remind_at', t.remind_at, 'done_at', t.done_at, 'gone', t.gone_at is not null, 'refs', t.refs, 'src', t.src, 'line', t.line, 'list', t.list_id, 'home', t.home) $$;

create or replace function private.diary_task_view(t private.diary_tasks) returns jsonb
language sql stable set search_path = ''
as $$ select jsonb_build_object('id', t.id, 'page', t.page_id, 'title', t.title, 'note', t.note, 'status', t.status,
    'day', to_char(t.due_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD'), 'time', case when t.timed then to_char(t.due_at at time zone 'Asia/Bishkek', 'HH24:MI') end,
    'remind', t.remind, 'bell', to_char(t.remind_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD"T"HH24:MI'), 'done', to_char(t.done_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD'), 'rev', t.rev, 'at', t.at,
    'refs', t.refs, 'src', t.src, 'line', t.line, 'list', t.list_id, 'home', t.home, 'hidden', private.diary_task_secret(t)) $$;

create or replace function private.diary_task_fill(t private.diary_tasks, p jsonb) returns private.diary_tasks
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
  if p ? 'list' then
    t.list_id := (p ->> 'list')::bigint;
    if t.list_id is not null and not exists (select 1 from private.diary_lists l where l.id = t.list_id and l.player_id = t.player_id) then raise exception 'Такого списка нет: его удалили'; end if;
  end if;
  if p ? 'home' then
    t.home := nullif(p ->> 'home', '');
    if t.home not in ('me', 'work', 'all') then raise exception 'Такого основного списка нет'; end if;
  end if;
  if t.list_id is not null then t.home := null; end if;                                         -- место задачи называет подсписок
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

create or replace function private.diary_task_write(p_action bigint, t private.diary_tasks) returns private.diary_tasks
language plpgsql volatile set search_path = ''
as $$
declare o private.diary_tasks; v_before jsonb;
begin
  t.done_at := case when t.status = 'done' then coalesce(t.done_at, now()) end;
  if t.id is null then
    if (select count(*) from private.diary_tasks where player_id = t.player_id and gone_at is null) >= 5000 then raise exception 'Задач слишком много: удалите старые'; end if;
    insert into private.diary_tasks (player_id, page_id, title, note, status, due_at, timed, remind, remind_at, done_at, refs, src, line, list_id, home)
      values (t.player_id, t.page_id, t.title, t.note, t.status, t.due_at, t.timed, t.remind, t.remind_at, t.done_at, t.refs, t.src, t.line, t.list_id, t.home) returning * into t;
  else
    select * into o from private.diary_tasks where id = t.id; v_before := private.diary_task_snap(o);
    update private.diary_tasks set page_id = t.page_id, title = t.title, note = t.note, status = t.status, due_at = t.due_at, timed = t.timed, remind = t.remind, remind_at = t.remind_at, done_at = t.done_at, gone_at = t.gone_at,
      refs = t.refs, line = t.line, list_id = t.list_id, home = t.home, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = t.id returning * into t;
  end if;
  insert into private.diary_task_versions (action_id, task_id, base, rev, before) values (p_action, t.id, coalesce(o.rev, 0), t.rev, v_before);
  perform private.diary_task_bell(t); return t;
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
      refs = case when b ? 'refs' then array(select jsonb_array_elements_text(b -> 'refs')::bigint) else refs end, line = coalesce(b ->> 'line', line),
      list_id = case when b ? 'list' then (select l.id from private.diary_lists l where l.id = (b ->> 'list')::bigint) else list_id end,
      home = case when b ? 'home' then b ->> 'home' else home end, gone_at = case when (b ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = t.id returning * into t; end if;
    update private.diary_task_versions set rev = t.rev where task_id = t.id and rev = w.base and action_id < p_id;
    insert into private.diary_task_versions (action_id, task_id, base, rev, before) values (v_id, t.id, v_rev, t.rev, v_was); m := m + 1;
    perform private.diary_task_bell(t);
  end loop;
  update private.diary_actions set undone_at = now() where id = p_id;
  return jsonb_build_object('undone', a.note, 'pages', n, 'tasks', m);
exception when unique_violation then raise exception 'Вернуть нельзя: такой день или страница с таким названием уже есть';
end $$;

revoke all on function public.diary_list_save(bigint, text, text, text) from public, anon, authenticated;
-- anon: через неё работает Claude, владельца называет пропуск p_token; без него и без входа функция отказывает
grant execute on function public.diary_list_save(bigint, text, text, text) to anon, authenticated;
