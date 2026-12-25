-- KuApp · «Мой дневник» 5.8: связи, семья, главы биографии, места и личные страницы.
--
-- Как устроено
--   1. Связь хранится на странице, от которой идёт: links = [{to, kind, word, since, note}]. Поэтому прежние версии, отмена и передача
--      на устройство работают для связей так же, как для текста. С другой стороны связь показывают приложение и Claude (apps/diary/js/kin.js).
--   2. Глава биографии — обычная страница, у которой own указывает на человека. Названия глав у разных людей могут совпадать.
--   3. self — страница самого владельца, она одна. hidden — «Личное»: приложение и Claude не показывают её без прямой просьбы.
--   4. Приложение и функция finance, выпущенные до 5.8, новых полей не присылают: diary_commit оставляет прежние значения.

alter table private.diary_pages drop constraint diary_pages_section_check,
  add constraint diary_pages_section_check check (section in ('day', 'me', 'family', 'people', 'places', 'notes')),
  add column years  text not null default '' check (char_length(years) <= 20),        -- годы жизни или годы главы
  add column sex    text not null default '' check (sex in ('', 'm', 'f')),
  add column own    bigint,                                                           -- чья это глава
  add column self   boolean not null default false,
  add column hidden boolean not null default false,
  add column links  jsonb not null default '[]' check (jsonb_typeof(links) = 'array');
drop index private.diary_pages_title_idx;
create unique index diary_pages_title_idx on private.diary_pages (player_id, coalesce(own, 0), replace(lower(title), 'ё', 'е')) where day is null and gone_at is null;
create unique index diary_pages_self_idx on private.diary_pages (player_id) where self and gone_at is null;

-- Уже созданное: «Обо мне» — сам владелец, «Детство», «Учёба» и «Работа» — его главы. Тексты не меняются.
update private.diary_pages set self = true, seq = nextval('private.diary_seq') where section = 'me' and lower(title) = 'обо мне' and gone_at is null;
update private.diary_pages p set own = s.id, seq = nextval('private.diary_seq') from private.diary_pages s
  where s.player_id = p.player_id and s.self and s.gone_at is null and p.section = 'me' and p.gone_at is null and replace(lower(p.title), 'ё', 'е') in ('детство', 'учеба', 'работа');

/* Личная ли страница: отмечена сама или отмечен человек, чья это глава. */
create function private.diary_secret(p private.diary_pages) returns boolean
language sql stable set search_path = ''
as $$ select p.hidden or exists (select 1 from private.diary_pages o where o.id = p.own and o.hidden) $$;

/* Связи страницы p_page: только на страницы того же владельца, без повторов. Отрицательный to — номер страницы, созданной в этой же записи раньше. */
create function private.diary_ties(p_player text, p_page bigint, p_links jsonb, p_ids bigint[]) returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  if jsonb_typeof(p_links) is distinct from 'array' or jsonb_array_length(p_links) > 300 then raise exception 'Некорректный список связей'; end if;
  if exists (select 1 from jsonb_array_elements(p_links) l where coalesce(l ->> 'kind', '') not in ('parent', 'spouse', 'sibling', 'friend', 'colleague', 'boss', 'mentor', 'partner', 'known', 'other', 'place', 'about')) then raise exception 'Неизвестный вид связи'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('to', q.id, 'kind', q.kind, 'word', q.word, 'since', q.since, 'note', q.note) order by q.n), '[]') from (
    select distinct on (t.id, l.v ->> 'kind') l.n, t.id, l.v ->> 'kind' as kind, left(btrim(coalesce(l.v ->> 'word', '')), 60) as word, left(btrim(coalesce(l.v ->> 'since', '')), 20) as since, left(btrim(coalesce(l.v ->> 'note', '')), 200) as note
      from jsonb_array_elements(p_links) with ordinality l(v, n)
      join private.diary_pages t on t.player_id = p_player and t.id <> p_page and t.day is null and t.id = case when (l.v ->> 'to')::bigint < 0 then p_ids[-(l.v ->> 'to')::bigint] else (l.v ->> 'to')::bigint end
      order by t.id, l.v ->> 'kind', l.n) q);
end $$;

/* ── Прежние функции: те же, но с новыми полями ── */
create or replace function private.diary_snap(p private.diary_pages) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('section', p.section, 'day', p.day, 'title', p.title, 'note', p.note, 'names', to_jsonb(p.names), 'body', p.body, 'years', p.years, 'sex', p.sex, 'own', p.own, 'self', p.self, 'hidden', p.hidden, 'links', p.links, 'gone', p.gone_at is not null) $$;

create or replace function public.diary_pull(p_since bigint default 0) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player();
begin
  return (select jsonb_build_object('pages', coalesce(jsonb_agg(case when p.gone_at is not null then jsonb_build_object('id', p.id, 'gone', true)
      else jsonb_build_object('id', p.id, 'section', p.section, 'day', p.day, 'title', p.title, 'note', p.note, 'names', p.names, 'body', p.body, 'years', p.years, 'sex', p.sex, 'own', p.own, 'self', p.self, 'hidden', p.hidden, 'links', p.links, 'rev', p.rev, 'at', p.at, 'words', private.diary_words(p.id)) end order by p.seq), '[]'),
      'seq', coalesce(max(p.seq), p_since), 'more', count(*) = 200)
    from (select * from private.diary_pages where player_id = v_player and seq > coalesce(p_since, 0) order by seq limit 200) p);
end $$;
create or replace function public.diary_index(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_guest(p_token, 'diary');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'section', section, 'day', day, 'title', title, 'note', note, 'names', names, 'years', years, 'sex', sex, 'own', own, 'self', self, 'hidden', hidden, 'links', links, 'rev', rev, 'size', char_length(body)) order by day desc nulls last, title), '[]')
    from private.diary_pages where player_id = v_player and gone_at is null);
end $$;
create or replace function public.diary_read(p_token text, p_ids bigint[], p_words boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_guest(p_token, 'diary');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'section', section, 'day', day, 'title', title, 'note', note, 'names', names, 'years', years, 'sex', sex, 'own', own, 'self', self, 'hidden', hidden, 'links', links, 'rev', rev, 'body', body)
      || case when p_words then jsonb_build_object('words', private.diary_words(id)) else '{}' end order by array_position(p_ids, id)), '[]')
    from private.diary_pages where player_id = v_player and gone_at is null and id = any (p_ids[1:100]));
end $$;
-- p_hidden — искать и в личных страницах.
drop function public.diary_find(text, text, text, date, date, integer);
create function public.diary_find(p_token text, p_query text, p_section text default null, p_from date default null, p_to date default null, p_limit integer default 20, p_hidden boolean default false) returns jsonb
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
      where p.player_id = v_player and p.gone_at is null and (p_hidden or not private.diary_secret(p)) and (p_section is null or p.section = p_section) and (p_from is null or p.day >= p_from) and (p_to is null or p.day <= p_to)),
    hit as (select * from hay where not exists (select 1 from unnest(v_stems) s where position(s in hay.h) = 0))
    select jsonb_build_object('found', (select count(*) from hit), 'pages', coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'section', x.section, 'day', x.day, 'title', x.title, 'note', x.note,
        'lines', (select coalesce(jsonb_agg(left(l.line, 400)), '[]') from (select line from regexp_split_to_table(x.body || E'\n' || coalesce(x.words, ''), E'\n') line
          where exists (select 1 from unnest(v_stems) s where position(s in replace(lower(line), 'ё', 'е')) > 0) limit 4) l)) order by x.day desc nulls first, x.title), '[]'))
    from (select * from hit order by day desc nulls first, title limit least(greatest(coalesce(p_limit, 20), 1), 50)) x);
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
      v_before := null; v_base := 0;
    else
      select * into p from private.diary_pages where id = (it ->> 'id')::bigint; v_before := private.diary_snap(p); v_base := p.rev;
      if p.day is null and v_title <> p.title and not p.title = any (v_names) then v_names := v_names || p.title; end if;      -- ссылки со старым названием продолжат работать
      update private.diary_pages set section = it ->> 'section', day = (it ->> 'day')::date, title = v_title, note = left(btrim(coalesce(it ->> 'note', '')), 300), names = array_remove(v_names, v_title),
        body = coalesce(it ->> 'body', ''),
        -- приложение из старого кэша этих полей не присылает: прежние остаются
        years = case when it ? 'years' then left(btrim(coalesce(it ->> 'years', '')), 20) else years end, sex = case when it ? 'sex' then coalesce(it ->> 'sex', '') else sex end,
        own = case when it ? 'own' then v_own else own end, self = case when it ? 'self' then coalesce((it ->> 'self')::boolean, false) else self end, hidden = case when it ? 'hidden' then coalesce((it ->> 'hidden')::boolean, false) else hidden end,
        links = case when it ? 'links' then private.diary_ties(v_player, p.id, it -> 'links', v_ids) else links end, gone_at = case when (it ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p;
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
      hidden = coalesce((b ->> 'hidden')::boolean, hidden), links = coalesce(b -> 'links', links),
      gone_at = case when (b ->> 'gone')::boolean then now() end, rev = rev + 1, seq = nextval('private.diary_seq'), at = now() where id = p.id returning * into p; end if;
    update private.diary_versions set rev = p.rev where page_id = p.id and rev = v.base and action_id < p_id;           -- страница снова такая, какой её оставило предыдущее действие
    insert into private.diary_versions (action_id, page_id, base, rev, before) values (v_id, p.id, v_rev, p.rev, v_was); n := n + 1;
  end loop;
  update private.diary_actions set undone_at = now() where id = p_id;
  return jsonb_build_object('undone', a.note, 'pages', n);
exception when unique_violation then raise exception 'Вернуть нельзя: такой день или страница с таким названием уже есть';
end $$;

create or replace function public.diary_log(p_limit integer default 30, p_page bigint default null, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.diary_who(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'at', a.at, 'claude', a.by_claude, 'note', case when s.secret then 'Личная страница' else a.note end, 'undone', a.undone_at is not null,
      'pages', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'title', case when s.secret and private.diary_secret(p) then '' else p.title end, 'day', p.day, 'gone', p.gone_at is not null)), '[]') from private.diary_versions v join private.diary_pages p on p.id = v.page_id where v.action_id = a.id))
      || case when p_page is null then '{}'::jsonb else (select jsonb_build_object('before', v.before) from private.diary_versions v where v.action_id = a.id and v.page_id = p_page) end order by a.id desc), '[]')
    from (select * from private.diary_actions x where x.player_id = v_player and (p_page is null or exists (select 1 from private.diary_versions v where v.action_id = x.id and v.page_id = p_page))
      order by x.id desc limit least(greatest(coalesce(p_limit, 30), 1), 100)) a,
      -- Claude узнаёт о личных страницах только по прямой просьбе: в общем журнале их названий нет
      lateral (select p_token is not null and p_page is null and exists (select 1 from private.diary_versions v join private.diary_pages p on p.id = v.page_id where v.action_id = a.id and private.diary_secret(p)) as secret) s);
end $$;

revoke all on function private.diary_secret(private.diary_pages), private.diary_ties(text, bigint, jsonb, bigint[]) from public, anon, authenticated;
revoke all on function public.diary_find(text, text, text, date, date, integer, boolean) from public, anon;
grant execute on function public.diary_find(text, text, text, date, date, integer, boolean) to anon;
