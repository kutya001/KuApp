-- KuApp · «Мой дневник» 5.9: хронология.
--
-- События и их даты приложение и Claude находят в самих страницах (apps/diary/js/dates.js), отдельно они не хранятся.
-- В базе лежат только поправки владельца: dates = { ключ события: {"d": "1996-05", "e": ""} }, null — «на ленте не показывать».
-- Дата — с известной точностью: год, месяц или день; e — конец периода, 'now' — по сей день. Тексты страниц не меняются.
-- Прежние функции повторены целиком: в них добавлено только поле dates. Кто его не присылает, у того поправки остаются.

alter table private.diary_pages add column dates jsonb not null default '{}' check (jsonb_typeof(dates) = 'object');

/* Поправки к датам: лишнего не храним, неверное не принимаем. */
create function private.diary_dates(p jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare k text; v jsonb; r jsonb := '{}';
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Некорректные даты'; end if;
  if (select count(*) from jsonb_object_keys(p)) > 500 then raise exception 'Слишком много поправок к датам на одной странице'; end if;
  for k, v in select * from jsonb_each(p) loop
    if char_length(k) not between 1 and 80 then raise exception 'Некорректные даты'; end if;
    if jsonb_typeof(v) = 'null' then r := r || jsonb_build_object(k, null); continue; end if;
    if coalesce(v ->> 'd', '') !~ '^[12][0-9]{3}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?$' or coalesce(v ->> 'e', '') !~ '^(|now|[12][0-9]{3}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?)$' then raise exception 'Некорректная дата'; end if;
    r := r || jsonb_build_object(k, jsonb_build_object('d', v ->> 'd', 'e', coalesce(v ->> 'e', '')));
  end loop;
  return r;
end $$;
revoke all on function private.diary_dates(jsonb) from public, anon, authenticated;

create or replace function private.diary_snap(p private.diary_pages) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('section', p.section, 'day', p.day, 'title', p.title, 'note', p.note, 'names', to_jsonb(p.names), 'body', p.body, 'years', p.years, 'sex', p.sex, 'own', p.own, 'self', p.self, 'hidden', p.hidden, 'links', p.links, 'dates', p.dates, 'gone', p.gone_at is not null) $$;

create or replace function public.diary_pull(p_since bigint default 0) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player();
begin
  return (select jsonb_build_object('pages', coalesce(jsonb_agg(case when p.gone_at is not null then jsonb_build_object('id', p.id, 'gone', true)
      else jsonb_build_object('id', p.id, 'section', p.section, 'day', p.day, 'title', p.title, 'note', p.note, 'names', p.names, 'body', p.body, 'years', p.years, 'sex', p.sex, 'own', p.own, 'self', p.self, 'hidden', p.hidden, 'links', p.links, 'dates', p.dates, 'rev', p.rev, 'at', p.at, 'words', private.diary_words(p.id)) end order by p.seq), '[]'),
      'seq', coalesce(max(p.seq), p_since), 'more', count(*) = 200)
    from (select * from private.diary_pages where player_id = v_player and seq > coalesce(p_since, 0) order by seq limit 200) p);
end $$;

create or replace function public.diary_index(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_guest(p_token, 'diary');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'section', section, 'day', day, 'title', title, 'note', note, 'names', names, 'years', years, 'sex', sex, 'own', own, 'self', self, 'hidden', hidden, 'links', links, 'dates', dates, 'rev', rev, 'size', char_length(body)) order by day desc nulls last, title), '[]')
    from private.diary_pages where player_id = v_player and gone_at is null);
end $$;

create or replace function public.diary_read(p_token text, p_ids bigint[], p_words boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_guest(p_token, 'diary');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'section', section, 'day', day, 'title', title, 'note', note, 'names', names, 'years', years, 'sex', sex, 'own', own, 'self', self, 'hidden', hidden, 'links', links, 'dates', dates, 'rev', rev, 'body', body)
      || case when p_words then jsonb_build_object('words', private.diary_words(id)) else '{}' end order by array_position(p_ids, id)), '[]')
    from private.diary_pages where player_id = v_player and gone_at is null and id = any (p_ids[1:100]));
end $$;

create or replace function public.diary_commit(p_items jsonb, p_note text, p_words text default '', p_req text default '', p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token); it jsonb; p private.diary_pages; v_id bigint; v_before jsonb; v_base integer; v_out jsonb := '[]'; v_names text[]; v_title text; v_ids bigint[] := '{}'; v_own bigint;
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
  delete from private.diary_actions a where a.player_id = v_player and not exists (select 1 from private.diary_versions v where v.action_id = a.id);
  insert into private.diary_actions (player_id, by_claude, note, words, req) values (v_player, p_token is not null, left(coalesce(p_note, ''), 300), btrim(coalesce(p_words, '')), left(coalesce(p_req, ''), 80)) returning id into v_id;
  for it in select * from jsonb_array_elements(p_items) loop
    v_title := left(btrim(regexp_replace(coalesce(it ->> 'title', ''), '[\s\[\]|]+', ' ', 'g')), 120);
    select coalesce(array_agg(distinct left(btrim(x), 60)), '{}') into v_names from (select x from jsonb_array_elements_text(coalesce(it -> 'names', '[]')) x where btrim(x) <> '' limit 30) q;
    -- глава принадлежит странице того же владельца; у дня, у главы и у самой страницы глав не бывает
    v_own := (select o.id from private.diary_pages o where o.id = (it ->> 'own')::bigint and o.player_id = v_player and o.own is null and o.day is null and o.id is distinct from (it ->> 'id')::bigint);
    if it ->> 'id' is null then
      insert into private.diary_pages (player_id, section, day, title, note, names, body, years, sex, own, self, hidden)
        values (v_player, it ->> 'section', (it ->> 'day')::date, v_title, left(btrim(coalesce(it ->> 'note', '')), 300), v_names, coalesce(it ->> 'body', ''),
          left(btrim(coalesce(it ->> 'years', '')), 20), coalesce(it ->> 'sex', ''), v_own, coalesce((it ->> 'self')::boolean, false), coalesce((it ->> 'hidden')::boolean, false)) returning * into p;
      if it ? 'links' then update private.diary_pages set links = private.diary_ties(v_player, p.id, it -> 'links', v_ids) where id = p.id returning * into p; end if;
      if it ? 'dates' then update private.diary_pages set dates = private.diary_dates(it -> 'dates') where id = p.id returning * into p; end if;
      v_before := null; v_base := 0;
    else
      select * into p from private.diary_pages where id = (it ->> 'id')::bigint; v_before := private.diary_snap(p); v_base := p.rev;
      if p.day is null and v_title <> p.title and not p.title = any (v_names) then v_names := v_names || p.title; end if;      -- ссылки со старым названием продолжат работать
      update private.diary_pages set section = it ->> 'section', day = (it ->> 'day')::date, title = v_title, note = left(btrim(coalesce(it ->> 'note', '')), 300), names = array_remove(v_names, v_title),
        body = coalesce(it ->> 'body', ''),
        -- приложение из старого кэша этих полей не присылает: прежние остаются
        years = case when it ? 'years' then left(btrim(coalesce(it ->> 'years', '')), 20) else years end, sex = case when it ? 'sex' then coalesce(it ->> 'sex', '') else sex end,
        own = case when it ? 'own' then v_own else own end, self = case when it ? 'self' then coalesce((it ->> 'self')::boolean, false) else self end, hidden = case when it ? 'hidden' then coalesce((it ->> 'hidden')::boolean, false) else hidden end,
        links = case when it ? 'links' then private.diary_ties(v_player, p.id, it -> 'links', v_ids) else links end, dates = case when it ? 'dates' then private.diary_dates(it -> 'dates') else dates end, gone_at = case when (it ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p;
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
      years = coalesce(b ->> 'years', years), sex = coalesce(b ->> 'sex', sex), own = case when b ? 'own' then (b ->> 'own')::bigint else own end, self = coalesce((b ->> 'self')::boolean, self),
      hidden = coalesce((b ->> 'hidden')::boolean, hidden), links = coalesce(b -> 'links', links), dates = coalesce(b -> 'dates', dates),
      gone_at = case when (b ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p; end if;
    update private.diary_versions set rev = p.rev where page_id = p.id and rev = v.base and action_id < p_id;           -- страница снова такая, какой её оставило предыдущее действие
    insert into private.diary_versions (action_id, page_id, base, rev, before) values (v_id, p.id, v_rev, p.rev, v_was); n := n + 1;
  end loop;
  update private.diary_actions set undone_at = now() where id = p_id;
  return jsonb_build_object('undone', a.note, 'pages', n);
exception when unique_violation then raise exception 'Вернуть нельзя: такой день или страница с таким названием уже есть';
end $$;
