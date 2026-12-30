/* «Учёт компаний»: несколько компаний, у каждой свои кошельки, записи и люди.
 * Все записи компании лежат в одной таблице co_rows: вид (kind), номер и содержимое (data). Суммы — целые, в сотых долях валюты кошелька.
 * Прямого доступа к таблицам нет ни у кого: только функции company_*, и каждая первым делом спрашивает, какая у человека роль в этой компании.
 *   owner — всё, включая людей;  book — записи, выписки, справочники;  view — только смотреть.
 * Администратор KuApp, которого в компанию не добавили, её не видит. */

create table private.co_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null, rev bigint not null default 0,          -- rev растёт с каждой записью: по нему устройства забирают только новое
  made_by text references public.players (id) on delete set null on update cascade, made_at timestamptz not null default now()
);
create table private.co_members (
  company_id uuid not null references private.co_companies (id) on delete cascade,
  player_id text not null references public.players (id) on delete cascade on update cascade,
  role text not null check (role in ('owner', 'book', 'view')), title text not null default '', remind boolean not null default true, at timestamptz not null default now(),
  primary key (company_id, player_id)
);
create index co_members_player on private.co_members (player_id);
create table private.co_rows (
  company_id uuid not null references private.co_companies (id) on delete cascade,
  kind text not null check (kind in ('wallet', 'group', 'art', 'ptype', 'party', 'project', 'repeat', 'rate', 'op')),
  id text not null check (id ~ '^[A-Za-z0-9:_-]{1,40}$'),
  rev bigint not null, data jsonb not null, gone boolean not null default false,
  who text references public.players (id) on delete set null on update cascade, at timestamptz not null default now(),
  primary key (company_id, kind, id)
);
create index co_rows_rev on private.co_rows (company_id, rev);
create index co_rows_who on private.co_rows (who);
-- Строки выписок, которые уже стали записями: одна строка — одна запись, у перевода между своими счетами их две
create table private.co_src (
  company_id uuid not null, key text not null check (length(key) between 1 and 160), op text not null, primary key (company_id, key),
  kind text not null default 'op' check (kind = 'op'), foreign key (company_id, kind, op) references private.co_rows (company_id, kind, id) on delete cascade
);
create index co_src_op on private.co_src (company_id, kind, op);
create table private.co_log (
  id bigint generated always as identity primary key,
  company_id uuid not null references private.co_companies (id) on delete cascade,
  rev bigint not null, kind text not null, row_id text not null, was jsonb, now jsonb, note text not null default '',
  who text references public.players (id) on delete set null on update cascade, at timestamptz not null default now()
);
create index co_log_rev on private.co_log (company_id, rev desc);
create index co_log_row on private.co_log (company_id, kind, row_id, id desc);
create index co_log_who on private.co_log (who);
create index co_companies_by on private.co_companies (made_by);
alter table private.co_companies enable row level security;
alter table private.co_members enable row level security;
alter table private.co_rows enable row level security;
alter table private.co_src enable row level security;
alter table private.co_log enable row level security;

/* ── Кто я в этой компании ── */
-- Чужая и несуществующая компания отвечают одинаково
create function private.co_need(p_company uuid, p_role text default 'view') returns text
language plpgsql stable set search_path = ''
as $$
declare v_me text := private.require_player(); v text;
begin
  perform private.require_app(v_me, 'company');
  select m.role into v from private.co_members m where m.company_id = p_company and m.player_id = v_me;
  if v is null then raise exception 'Этой компании у вас нет' using errcode = 'P0001', hint = 'NO_COMPANY'; end if;
  if p_role = 'owner' and v <> 'owner' then raise exception 'Это может только владелец компании' using errcode = 'P0001', hint = 'NO_ROLE'; end if;
  if p_role = 'book' and v = 'view' then raise exception 'У вас доступ только на просмотр' using errcode = 'P0001', hint = 'NO_ROLE'; end if;
  return v_me;
end $$;

create function private.co_name(p text) returns text
language plpgsql immutable set search_path = ''
as $$
declare v text := btrim(regexp_replace(translate(coalesce(p, ''), '<>', ''), '\s+', ' ', 'g'));
begin
  if length(v) not between 2 and 80 then raise exception 'Название — от 2 до 80 знаков' using errcode = 'P0001'; end if;
  return v;
end $$;

/* ── Проверка записи ── */
create function private.co_date(p text) returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  if p is null or p !~ '^(19[7-9][0-9]|20[0-9][0-9])-[0-9]{2}-[0-9]{2}$' then return false; end if;
  return to_char(p::date, 'YYYY-MM-DD') = p;
exception when others then return false;
end $$;
create function private.co_int(p jsonb, p_min bigint, p_max bigint) returns boolean
language sql immutable set search_path = ''
as $$ select case when jsonb_typeof(p) = 'number' and p::text ~ '^-?[0-9]{1,16}$' then p::text::bigint between p_min and p_max else false end $$;

-- Пусто — запись годится, иначе что в ней не так
create function private.co_bad(p_kind text, d jsonb) returns text
language plpgsql immutable set search_path = ''
as $$
declare k text;
begin
  if jsonb_typeof(d) is distinct from 'object' then return 'Запись не читается'; end if;
  if length(d::text) > 6000 then return 'Запись слишком длинная'; end if;
  if p_kind = 'rate' then
    if coalesce(d ->> 'c', '') !~ '^[A-Z]{3}$' or not private.co_date(d ->> 'd') then return 'Курс: нужны валюта и дата'; end if;
    if jsonb_typeof(d -> 'v') is distinct from 'number' or (d ->> 'v')::numeric not between 0.000001 and 1000000 then return 'Курс должен быть больше нуля'; end if;
    return '';
  end if;
  foreach k in array array['n', 'w', 'w2', 'art', 'p', 'pr', 'rep', 'g', 'ty', 'link', 'acc', 'who', 'det', 'at'] loop
    if d ? k and (jsonb_typeof(d -> k) <> 'string' or length(d ->> k) > case k when 'n' then 500 when 'det' then 700 when 'who' then 300 when 'link' then 500 else 60 end) then return 'Слишком длинный или непонятный текст'; end if;
  end loop;
  if d ? 'link' and d ->> 'link' !~* '^https?://' then return 'Ссылка должна начинаться с https://'; end if;
  if p_kind = 'op' then
    if coalesce(d ->> 't', '') not in ('in', 'out', 'move') then return 'Непонятный вид операции'; end if;
    if not private.co_date(d ->> 'd') then return 'Проверьте дату'; end if;
    if coalesce(d ->> 'm', '') !~ '^(19[7-9][0-9]|20[0-9][0-9])-(0[1-9]|1[0-2])$' then return 'Проверьте месяц начисления'; end if;
    if not coalesce(private.co_int(d -> 'a', 1, 1000000000000000), false) then return 'Сумма должна быть больше нуля'; end if;
    if coalesce(d ->> 'w', '') = '' then return 'Выберите кошелёк'; end if;
    if d ->> 't' = 'move' then
      if coalesce(d ->> 'w2', '') in ('', d ->> 'w') then return 'Перевод: нужны два разных кошелька'; end if;
      if d ? 'a2' and not private.co_int(d -> 'a2', 1, 1000000000000000) then return 'Перевод: проверьте, сколько пришло'; end if;
      if d ? 'art' then return 'У перевода статьи нет'; end if;
    elsif d ? 'w2' or d ? 'a2' then return 'Второй кошелёк бывает только у перевода'; end if;
    if d ? 'per' and coalesce(d ->> 'per', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then return 'Непонятный месяц платежа'; end if;
    if d ? 'src' and (jsonb_typeof(d -> 'src') <> 'array' or jsonb_array_length(d -> 'src') not between 1 and 2) then return 'Непонятная строка выписки'; end if;
    return '';
  end if;
  if length(btrim(coalesce(d ->> 'n', ''))) not between 1 and 200 then return 'Впишите название'; end if;
  if p_kind = 'wallet' then
    if coalesce(d ->> 'cur', '') !~ '^[A-Z]{3}$' then return 'Кошелёк: выберите валюту'; end if;
    if d ? 'open' and not private.co_int(d -> 'open', -1000000000000000, 1000000000000000) then return 'Кошелёк: проверьте начальный остаток'; end if;
  elsif p_kind = 'art' and coalesce(d ->> 't', '') not in ('in', 'out') then return 'Статья: доход или расход?';
  elsif p_kind = 'repeat' then
    if not coalesce(private.co_int(d -> 'day', 1, 31), false) then return 'День месяца — от 1 до 31'; end if;
    if not coalesce(private.co_int(d -> 'a', 1, 1000000000000000), false) then return 'Сумма должна быть больше нуля'; end if;
    if not coalesce(d -> 'ev' in ('1', '3', '12'), false) then return 'Как часто платить?'; end if;
    if coalesce(d ->> 'm', '') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then return 'С какого месяца платить?'; end if;
    if coalesce(d ->> 'w', '') = '' then return 'Выберите кошелёк'; end if;
    if d ? 'skip' and (jsonb_typeof(d -> 'skip') <> 'array' or jsonb_array_length(d -> 'skip') > 240) then return 'Непонятный список пропусков'; end if;
  end if;
  return '';
end $$;

/* ── Постоянные платежи ── */
-- Оплачен ли платёж за месяц: операция привязана к нему сама или это расход тому же получателю (и по той же статье, если она указана) в этом месяце. То же правило — CoCore.paid
-- Все оплаченные и пропущенные пары «платёж, месяц» начиная с p_from — одним проходом по расходам
create function private.co_paid(p_company uuid, p_from text) returns table (id text, ym text)
language sql stable set search_path = ''
as $$
  with rep as materialized (select r.id, r.data from private.co_rows r where r.company_id = p_company and r.kind = 'repeat' and not r.gone),
    pay as materialized (select o.data ->> 'rep' as rep, o.data ->> 'p' as p, o.data ->> 'art' as art, left(o.data ->> 'd', 7) as ym, o.data ->> 'per' as per from private.co_rows o
      where o.company_id = p_company and o.kind = 'op' and not o.gone and o.data ->> 't' = 'out' and (left(o.data ->> 'd', 7) >= p_from or o.data ->> 'per' >= p_from))
  select rep.id, s.ym from rep, lateral jsonb_array_elements_text(coalesce(rep.data -> 'skip', '[]')) s(ym) where s.ym >= p_from
  union select rep.id, coalesce(pay.per, pay.ym) from rep join pay on pay.rep = rep.id
  union select rep.id, pay.ym from rep join pay on pay.rep is null and pay.p = rep.data ->> 'p' and (not rep.data ? 'art' or pay.art = rep.data ->> 'art')
$$;
-- Ближайшие двенадцать дней оплаты: в 9 утра по Бишкеку. Названий и сумм в сообщении нет
create function private.co_remind(p_company uuid) returns void
language plpgsql volatile set search_path = ''
as $$
declare x record; v_key text := 'co:' || p_company || ':';
begin
  delete from private.reminders r where r.app = 'company' and r.sent_at is null and r.key like v_key || '%';
  for x in
    with paid as materialized (select q.id, q.ym from private.co_paid(p_company, to_char(now() at time zone 'Asia/Bishkek', 'YYYY-MM')) q),
      rep as (select r.id, r.data from private.co_rows r where r.company_id = p_company and r.kind = 'repeat' and not r.gone and not r.data ? 'off' and not r.data ? 'quiet'),
      due as (select rep.id, rep.data, to_char(mon, 'YYYY-MM') as ym, ((least(mon + ((rep.data ->> 'day')::int - 1) * interval '1 day', mon + interval '1 month - 1 day') + interval '9 hours') at time zone 'Asia/Bishkek') as at
        from rep, lateral (select (rep.data ->> 'm' || '-01')::timestamp as start, date_trunc('month', now() at time zone 'Asia/Bishkek') as cur) s,
          lateral generate_series(0, 12) i, lateral (select s.cur + i * interval '1 month' as mon) t
        where mon >= s.start and (extract(year from age(mon, s.start)) * 12 + extract(month from age(mon, s.start)))::int % (rep.data ->> 'ev')::int = 0)
    select m.player_id, due.id, due.ym, due.at from due, private.co_members m
    where m.company_id = p_company and m.role <> 'view' and m.remind and due.at > now() and not exists (select 1 from paid where paid.id = due.id and paid.ym = due.ym)
  loop
    perform private.remind(x.player_id, 'company', v_key || left(x.id, 24) || ':' || x.ym, x.at, 'Сегодня день постоянного платежа');
  end loop;
end $$;

/* ── Компании ── */
create function public.company_list() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.require_player();
begin
  perform private.require_app(v_me, 'company');
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'role', m.role, 'remind', m.remind) order by m.at, c.id)
    from private.co_members m join private.co_companies c on c.id = m.company_id where m.player_id = v_me), '[]'::jsonb);
end $$;

-- Записать пачку: всё или ничего. p_items — [{k вид, i номер, r какую версию правили (0 — новая), d содержимое или null — удалить}]
create function public.company_save(p_company uuid, p_items jsonb, p_note text default '') returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.co_need(p_company, 'book'); x record; o private.co_rows; v_rev bigint; v_bad text; v_n integer := 0; v_ref record; v_note text := left(coalesce(p_note, ''), 120);
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 3000 then raise exception 'За один раз — от 1 до 3000 записей' using errcode = 'P0001'; end if;
  update private.co_companies c set rev = c.rev + 1 where c.id = p_company returning c.rev into v_rev;      -- и блокировка: правки одной компании идут по очереди
  perform private.co_need(p_company, 'book');      -- пока ждали очереди, роль могли забрать
  for x in select e ->> 'k' as k, e ->> 'i' as i, coalesce((e ->> 'r')::bigint, 0) as r, nullif(e -> 'd', 'null'::jsonb) as d from jsonb_array_elements(p_items) e loop
    if x.k is null or x.i is null then raise exception 'Запись не читается' using errcode = 'P0001'; end if;
    select * into o from private.co_rows t where t.company_id = p_company and t.kind = x.k and t.id = x.i;
    if found and not o.gone and o.data = x.d or found and o.gone and x.d is null then continue; end if;      -- повтор после обрыва связи
    if (case when o.gone then 0 else coalesce(o.rev, 0) end) <> x.r then raise exception 'Запись уже изменил кто-то другой. Обновите и повторите' using errcode = 'P0001', hint = 'CONFLICT'; end if;
    if x.d is not null then
      v_bad := private.co_bad(x.k, x.d);
      if v_bad <> '' then raise exception '%', v_bad using errcode = 'P0001', hint = 'BAD_ROW', detail = x.k || ':' || x.i; end if;
    elsif o.id is null then continue; end if;
    insert into private.co_rows as t (company_id, kind, id, rev, data, gone, who, at) values (p_company, x.k, x.i, v_rev, coalesce(x.d, '{}'), false, v_me, now())
    on conflict (company_id, kind, id) do update set rev = excluded.rev, data = case when x.d is null then t.data else excluded.data end, gone = x.d is null, who = excluded.who, at = excluded.at;
    insert into private.co_log (company_id, rev, kind, row_id, was, now, note, who) values (p_company, v_rev, x.k, x.i, case when o.gone then null else o.data end, x.d, v_note, v_me);
    if x.k = 'op' then delete from private.co_src s where s.company_id = p_company and s.op = x.i; end if;
    v_n := v_n + 1;
  end loop;
  begin
    insert into private.co_src (company_id, key, op)
      select p_company, k.v, r.id from private.co_rows r, lateral jsonb_array_elements_text(r.data -> 'src') k(v)
      where r.company_id = p_company and r.rev = v_rev and r.kind = 'op' and not r.gone and r.data ? 'src';
  exception when unique_violation then raise exception 'Эта строка выписки уже записана. Обновите и повторите' using errcode = 'P0001', hint = 'CONFLICT';
  end;
  -- всё, на что ссылаются новые записи, есть в этой же компании…
  select r.kind, f.n into v_ref from private.co_rows r, lateral (values ('w', 'wallet', 'Кошелька'), ('w2', 'wallet', 'Кошелька'), ('art', 'art', 'Статьи'), ('p', 'party', 'Контрагента'), ('pr', 'project', 'Проекта'), ('rep', 'repeat', 'Постоянного платежа'), ('g', 'group', 'Вида операций'), ('ty', 'ptype', 'Вида контрагентов')) f(k, kind, n)
    where r.company_id = p_company and r.rev = v_rev and not r.gone and r.data ? f.k
      and not exists (select 1 from private.co_rows t where t.company_id = p_company and t.kind = f.kind and t.id = r.data ->> f.k and not t.gone) limit 1;
  if found then raise exception '% из этой записи уже нет. Обновите и повторите', v_ref.n using errcode = 'P0001', hint = 'NO_REF'; end if;
  -- перевод между валютами: сколько пришло, должно быть сказано
  if exists (select 1 from private.co_rows r join private.co_rows a on a.company_id = p_company and a.kind = 'wallet' and a.id = r.data ->> 'w' join private.co_rows b on b.company_id = p_company and b.kind = 'wallet' and b.id = r.data ->> 'w2'
    where r.company_id = p_company and r.rev = v_rev and r.kind = 'op' and not r.gone and r.data ->> 't' = 'move' and not r.data ? 'a2' and a.data ->> 'cur' <> b.data ->> 'cur')
    then raise exception 'Перевод между валютами: впишите, сколько пришло' using errcode = 'P0001', hint = 'BAD_ROW'; end if;
  -- …а удалённое никому не нужно
  if exists (select 1 from private.co_rows g, lateral (values ('wallet', 'w'), ('wallet', 'w2'), ('art', 'art'), ('party', 'p'), ('project', 'pr'), ('repeat', 'rep'), ('group', 'g'), ('ptype', 'ty')) f(kind, k), private.co_rows r
    where g.company_id = p_company and g.rev = v_rev and g.gone and f.kind = g.kind and r.company_id = p_company and not r.gone and r.data ->> f.k = g.id)
    then raise exception 'На эту строку справочника есть записи: удалить нельзя, можно скрыть' using errcode = 'P0001', hint = 'IN_USE'; end if;
  if (select count(*) from private.co_rows r where r.company_id = p_company) > 200000 then raise exception 'В этой компании слишком много записей' using errcode = 'P0001'; end if;
  if exists (select 1 from private.co_rows r where r.company_id = p_company and r.rev = v_rev and r.kind in ('op', 'repeat')) then perform private.co_remind(p_company); end if;
  return jsonb_build_object('rev', v_rev, 'n', v_n);
end $$;

-- p_id — номер от приложения: повтор после обрыва связи вернёт ту же компанию, а не заведёт вторую
create function public.company_create(p_name text, p_items jsonb default null, p_id uuid default null) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); v_id uuid;
begin
  perform private.require_app(v_me, 'company');
  if exists (select 1 from private.co_companies c join private.co_members m on m.company_id = c.id and m.player_id = v_me where c.id = p_id and c.made_by = v_me) then return p_id; end if;
  if (select count(*) from private.co_companies c where c.made_by = v_me) >= 20 then raise exception 'Компаний уже двадцать — больше нельзя' using errcode = 'P0001'; end if;
  insert into private.co_companies (id, name, made_by) values (coalesce(p_id, gen_random_uuid()), private.co_name(p_name), v_me) returning id into v_id;
  insert into private.co_members (company_id, player_id, role) values (v_id, v_me, 'owner');
  if jsonb_typeof(p_items) = 'array' and jsonb_array_length(p_items) > 0 then perform public.company_save(v_id, p_items, 'Новая компания'); end if;
  return v_id;
end $$;
create function public.company_rename(p_company uuid, p_name text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.co_need(p_company, 'owner');
  update private.co_companies set name = private.co_name(p_name) where id = p_company;
end $$;
-- Удалить со всеми записями: название нужно повторить
create function public.company_delete(p_company uuid, p_name text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.co_need(p_company, 'owner');
  delete from private.co_companies c where c.id = p_company and c.name = btrim(p_name);
  if not found then raise exception 'Название не совпадает' using errcode = 'P0001'; end if;
  delete from private.reminders r where r.app = 'company' and r.key like 'co:' || p_company || ':%';
end $$;

-- Что изменилось после p_since. Записи одной пачки между страницами не разрываются
create function public.company_pull(p_company uuid, p_since bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.co_need(p_company); c private.co_companies; v_to bigint;
begin
  select * into c from private.co_companies t where t.id = p_company;
  select r.rev into v_to from private.co_rows r where r.company_id = p_company and r.rev > p_since order by r.rev offset 4999 limit 1;
  v_to := coalesce(v_to, c.rev);
  return jsonb_build_object('rev', v_to, 'more', v_to < c.rev, 'name', c.name, 'role', (select m.role from private.co_members m where m.company_id = p_company and m.player_id = v_me),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('k', r.kind, 'i', r.id, 'r', r.rev) || case when r.gone then '{"x":1}'::jsonb else jsonb_build_object('d', r.data) end)
      from private.co_rows r where r.company_id = p_company and r.rev > p_since and r.rev <= v_to and (p_since > 0 or not r.gone)), '[]'::jsonb));
end $$;

/* ── История: кто, когда и что изменил ── */
create function public.company_log(p_company uuid, p_kind text default null, p_id text default null, p_rev bigint default null, p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.co_need(p_company);
  if p_kind is not null then      -- одна запись
    return coalesce((select jsonb_agg(jsonb_build_object('rev', l.rev, 'was', l.was, 'now', l.now, 'note', l.note, 'who', p.name, 'at', l.at) order by l.id desc)
      from (select * from private.co_log g where g.company_id = p_company and g.kind = p_kind and g.row_id = p_id order by g.id desc limit 50) l left join public.players p on p.id = l.who), '[]'::jsonb);
  elsif p_rev is not null then    -- одна пачка
    return coalesce((select jsonb_agg(jsonb_build_object('k', l.kind, 'i', l.row_id, 'was', l.was, 'now', l.now) order by l.id) from private.co_log l where l.company_id = p_company and l.rev = p_rev), '[]'::jsonb);
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('rev', b.rev, 'at', b.at, 'who', p.name, 'note', b.note, 'n', b.n, 'k', f.kind, 'i', f.row_id, 'was', f.was, 'now', f.now) order by b.rev desc)
    from (select l.rev, min(l.at) as at, min(l.who) as who, min(l.note) as note, count(*) as n, min(l.id) as first from private.co_log l
      where l.company_id = p_company and (p_before is null or l.rev < p_before) group by l.rev order by l.rev desc limit 50) b
    join private.co_log f on f.id = b.first left join public.players p on p.id = b.who), '[]'::jsonb);
end $$;

/* ── Люди ── */
create function public.company_people(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.co_need(p_company);
begin
  return (select jsonb_agg(jsonb_build_object('id', m.player_id, 'login', p.login, 'name', p.name, 'role', m.role, 'title', m.title, 'me', m.player_id = v_me, 'open', private.can_open(m.player_id, 'company')) order by m.at, m.player_id)
    from private.co_members m join public.players p on p.id = m.player_id where m.company_id = p_company);
end $$;
-- Добавить по логину или изменить; p_role = null — убрать. Уйти самому может каждый, но последний владелец остаётся
create function public.company_person(p_company uuid, p_login text, p_role text, p_title text default '') returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_id text; v_me text := private.co_need(p_company);
begin
  select p.id into v_id from public.players p where p.login = lower(btrim(p_login)) and (p.status = 'active' or exists (select 1 from private.co_members m where m.company_id = p_company and m.player_id = p.id));      -- заблокированного можно убрать
  if not (p_role is null and v_id is not distinct from v_me) then perform private.co_need(p_company, 'owner'); end if;
  if v_id is null then raise exception 'Логина «%» в KuApp нет', left(btrim(coalesce(p_login, '')), 40) using errcode = 'P0001'; end if;
  if p_role is not null and p_role not in ('owner', 'book', 'view') then raise exception 'Непонятная роль' using errcode = 'P0001'; end if;
  perform 1 from private.co_companies c where c.id = p_company for update;
  if p_role is distinct from 'owner' and not exists (select 1 from private.co_members m where m.company_id = p_company and m.role = 'owner' and m.player_id <> v_id)
    then raise exception 'У компании должен остаться хотя бы один владелец' using errcode = 'P0001'; end if;
  if p_role is null then delete from private.co_members m where m.company_id = p_company and m.player_id = v_id;
  else
    if (select count(*) from private.co_members m where m.company_id = p_company and m.player_id <> v_id) >= 50 then raise exception 'В компании уже пятьдесят человек' using errcode = 'P0001'; end if;
    insert into private.co_members (company_id, player_id, role, title) values (p_company, v_id, p_role, left(translate(coalesce(p_title, ''), '<>', ''), 60))
    on conflict (company_id, player_id) do update set role = excluded.role, title = excluded.title;
  end if;
  perform private.co_remind(p_company);
  return case when v_id = v_me and p_role is null then '[]'::jsonb else public.company_people(p_company) end;
end $$;
-- Напоминать ли мне о постоянных платежах этой компании
create function public.company_remind(p_company uuid, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.co_need(p_company, 'book');
begin
  update private.co_members m set remind = coalesce(p_on, true) where m.company_id = p_company and m.player_id = v_me;
  perform private.co_remind(p_company);
  return jsonb_build_object('on', coalesce(p_on, true), 'telegram', exists (select 1 from private.tg_links l where l.player_id = v_me and l.active));
end $$;
-- Аккаунт владельца удалён: компания переходит следующему по старшинству, а пустая исчезает
create function private.co_orphan() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from private.reminders r where r.app = 'company' and r.player_id = old.player_id and r.key like 'co:' || old.company_id || ':%';
  perform 1 from private.co_companies c where c.id = old.company_id for update;      -- два владельца уходят одновременно: второй увидит, что первого уже нет
  if exists (select 1 from private.co_members m where m.company_id = old.company_id and m.role = 'owner') then return null; end if;
  update private.co_members m set role = 'owner' where m.company_id = old.company_id and m.player_id = (select t.player_id from private.co_members t where t.company_id = old.company_id order by t.role = 'book' desc, t.at, t.player_id limit 1);
  if not found then delete from private.co_companies c where c.id = old.company_id; end if;
  return null;
end $$;
create trigger co_orphan after delete on private.co_members for each row execute function private.co_orphan();

create or replace function private.tg_title(p_app text) returns text
language sql immutable set search_path = ''
as $$ select case p_app when 'diary' then 'Мой дневник' when 'finance' then 'Мой учёт' when 'tictac' then 'Крестики-нолики' when 'reversi' then 'Реверси' when 'billiard' then 'Русский бильярд'
  when 'sudoku' then 'Судоку' when 'wallrush' then 'Wall Rush' when 'battleship' then 'Морской бой' when 'net' then 'Игры по сети'
  when 'flapball' then 'Флаппи мячик' when 'onefill' then 'Заполнять блоки' when 'sand' then 'Сыпучий песок' when 'tower' then 'Башня' when 'escape' then 'Побег'
  when 'colorfill' then 'Многоцветное заполнение' when 'ballrun' then 'Бег шара' when 'arrows' then 'Указатели' when 'helix' then 'Прыгучий мячик' when 'paintmaze' then 'Закрась лабиринт'
  when 'woodblock' then 'Деревянные блоки' when 'checkers' then 'Шашки' when 'dots' then 'Точки и коробочки' when 'durak' then 'Дурак' when 'dictionary' then 'Студия языка' when 'spider' then 'Паук' when 'company' then 'Учёт компаний' else 'KuApp' end $$;

revoke all on private.co_companies, private.co_members, private.co_rows, private.co_src, private.co_log from public, anon, authenticated;
revoke all on function private.co_need(uuid, text), private.co_name(text), private.co_date(text), private.co_int(jsonb, bigint, bigint), private.co_bad(text, jsonb), private.co_paid(uuid, text),
  private.co_remind(uuid), private.co_orphan() from public, anon, authenticated;
revoke all on function public.company_list(), public.company_create(text, jsonb, uuid), public.company_rename(uuid, text), public.company_delete(uuid, text), public.company_save(uuid, jsonb, text), public.company_pull(uuid, bigint),
  public.company_log(uuid, text, text, bigint, bigint), public.company_people(uuid), public.company_person(uuid, text, text, text), public.company_remind(uuid, boolean) from public, anon, authenticated;
grant execute on function public.company_list(), public.company_create(text, jsonb, uuid), public.company_rename(uuid, text), public.company_delete(uuid, text), public.company_save(uuid, jsonb, text), public.company_pull(uuid, bigint),
  public.company_log(uuid, text, text, bigint, bigint), public.company_people(uuid), public.company_person(uuid, text, text, text), public.company_remind(uuid, boolean) to authenticated;
