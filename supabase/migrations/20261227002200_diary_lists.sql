-- KuApp · «Мой дневник» 7.3: свои списки задач — «Покупки», «Дом» и любые другие.
--
-- Как устроено
--   1. diary_lists — названия списков игрока. У задачи не больше одного списка (list_id); списка может не быть.
--   2. Сайт получает списки вместе с diary_pull(), Claude — вместе с diary_task_list(). Создать и переименовать — diary_list_save(), убрать — diary_list_drop():
--      задачи убранного списка остаются, просто без списка.
--   3. Отмена правки задачи возвращает и список, если он ещё есть. Сами списки в журнал не пишутся.
--   4. Прежнее приложение поля list не присылает: список задачи тогда не меняется.

create table private.diary_lists (
  id        bigint generated always as identity primary key,
  player_id text not null references public.players (id) on delete cascade,
  title     text not null check (char_length(title) between 1 and 40)
);
create unique index diary_lists_title_idx on private.diary_lists (player_id, lower(title));
alter table private.diary_lists enable row level security;                   -- без политик: только функции ниже
revoke all on private.diary_lists from public, anon, authenticated;
alter table private.diary_tasks add column list_id bigint references private.diary_lists (id) on delete set null;
create index diary_tasks_list_idx on private.diary_tasks (list_id) where list_id is not null;

create function private.diary_list_all(p_player text) returns jsonb
language sql stable set search_path = ''
as $$ select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title) order by l.id), '[]') from private.diary_lists l where l.player_id = p_player $$;

/* Новый список (p_id пуст) или новое название. */
create function public.diary_list_save(p_id bigint, p_title text, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')); v_id bigint;
begin
  if v_title = '' then raise exception 'Напишите название списка'; end if;
  if char_length(v_title) > 40 then raise exception 'Слишком длинное название списка: не больше 40 знаков'; end if;
  perform pg_advisory_xact_lock(hashtext('diary:' || v_player));
  if p_id is null then
    if (select count(*) from private.diary_lists where player_id = v_player) >= 50 then raise exception 'Списков уже 50: уберите лишние'; end if;
    insert into private.diary_lists (player_id, title) values (v_player, v_title) returning id into v_id;
  else
    update private.diary_lists set title = v_title where id = p_id and player_id = v_player returning id into v_id;
    if v_id is null then raise exception 'Такого списка нет: его удалили'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'title', v_title);
exception when unique_violation then raise exception 'Список «%» уже есть', v_title;
end $$;

/* Убрать список. Его задачи остаются без списка; seq сдвигаем, чтобы приложение их перечитало. */
create function public.diary_list_drop(p_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); n integer;
begin
  perform pg_advisory_xact_lock(hashtext('diary:' || v_player));
  if not exists (select 1 from private.diary_lists where id = p_id and player_id = v_player) then raise exception 'Такого списка нет: его удалили'; end if;
  update private.diary_tasks set list_id = null, seq = nextval('private.diary_seq') where list_id = p_id and player_id = v_player; get diagnostics n = row_count;
  delete from private.diary_lists where id = p_id and player_id = v_player;
  return jsonb_build_object('ok', true, 'tasks', n);
end $$;

/* ── Прежние функции: те же, но со списком ── */
create or replace function private.diary_task_snap(t private.diary_tasks) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('page', t.page_id, 'title', t.title, 'note', t.note, 'status', t.status, 'due_at', t.due_at, 'timed', t.timed, 'remind', t.remind, 'remind_at', t.remind_at, 'done_at', t.done_at, 'gone', t.gone_at is not null, 'refs', t.refs, 'src', t.src, 'line', t.line, 'list', t.list_id) $$;

create or replace function private.diary_task_view(t private.diary_tasks) returns jsonb
language sql stable set search_path = ''
as $$ select jsonb_build_object('id', t.id, 'page', t.page_id, 'title', t.title, 'note', t.note, 'status', t.status,
    'day', to_char(t.due_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD'), 'time', case when t.timed then to_char(t.due_at at time zone 'Asia/Bishkek', 'HH24:MI') end,
    'remind', t.remind, 'bell', to_char(t.remind_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD"T"HH24:MI'), 'done', to_char(t.done_at at time zone 'Asia/Bishkek', 'YYYY-MM-DD'), 'rev', t.rev, 'at', t.at,
    'refs', t.refs, 'src', t.src, 'line', t.line, 'list', t.list_id, 'hidden', private.diary_task_secret(t)) $$;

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
    insert into private.diary_tasks (player_id, page_id, title, note, status, due_at, timed, remind, remind_at, done_at, refs, src, line, list_id)
      values (t.player_id, t.page_id, t.title, t.note, t.status, t.due_at, t.timed, t.remind, t.remind_at, t.done_at, t.refs, t.src, t.line, t.list_id) returning * into t;
  else
    select * into o from private.diary_tasks where id = t.id; v_before := private.diary_task_snap(o);
    update private.diary_tasks set page_id = t.page_id, title = t.title, note = t.note, status = t.status, due_at = t.due_at, timed = t.timed, remind = t.remind, remind_at = t.remind_at, done_at = t.done_at, gone_at = t.gone_at,
      refs = t.refs, line = t.line, list_id = t.list_id, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = t.id returning * into t;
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
      list_id = case when b ? 'list' then (select l.id from private.diary_lists l where l.id = (b ->> 'list')::bigint) else list_id end, gone_at = case when (b ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = t.id returning * into t; end if;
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
      'lists', private.diary_list_all(v_player), 'plans', exists (select 1 from private.diary_state s where s.player_id = v_player and s.plans_at is not null))
    from (select * from private.diary_pages where player_id = v_player and seq > coalesce(p_since, 0) order by seq limit 200) p);
end $$;

create or replace function public.diary_task_list(p_since bigint default 0, p_hidden boolean default false, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token);
begin
  if p_token is not null then
    return (select jsonb_build_object('tasks', coalesce(jsonb_agg(private.diary_task_view(t) order by t.due_at nulls last, t.id), '[]'), 'lists', private.diary_list_all(v_player)) from private.diary_tasks t
      where t.player_id = v_player and t.gone_at is null and (coalesce(p_hidden, false) or not private.diary_task_secret(t))
        and (t.page_id is null or exists (select 1 from private.diary_pages p where p.id = t.page_id and p.gone_at is null)));
  end if;
  return (select jsonb_build_object('tasks', coalesce(jsonb_agg(case when q.gone_at is not null then jsonb_build_object('id', q.id, 'gone', true) else private.diary_task_view(t) end order by q.seq), '[]'),
      'seq', coalesce(max(q.seq), p_since), 'more', count(*) = 500)
    from (select id, seq, gone_at from private.diary_tasks where player_id = v_player and seq > coalesce(p_since, 0) order by seq limit 500) q join private.diary_tasks t on t.id = q.id);
end $$;

revoke all on function private.diary_list_all(text) from public, anon, authenticated;
revoke all on function public.diary_list_save(bigint, text, text), public.diary_list_drop(bigint) from public, anon, authenticated;
grant execute on function public.diary_list_drop(bigint) to authenticated;
-- anon: через неё работает Claude, владельца называет пропуск p_token; без него и без входа функция отказывает
grant execute on function public.diary_list_save(bigint, text, text) to anon, authenticated;
