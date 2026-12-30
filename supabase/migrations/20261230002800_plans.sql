-- KuApp · платёжный календарь: разовые платежи и поступления в «Учёте компаний», напоминания «Моего учёта».
--
-- «Учёт компаний»: у платежа (kind = repeat) появились t — in (получить) или out (заплатить, по умолчанию) и разовые: без ev, день — m и day.
-- «Мой учёт»: сами платежи лежат в записях игрока (ключ finance_plan), сюда приходят только дни, когда напомнить.

create or replace function private.co_bad(p_kind text, d jsonb) returns text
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
    if d ? 'ev' and not coalesce(d -> 'ev' in ('1', '3', '12'), false) then return 'Как часто платить?'; end if;
    if d ? 't' and coalesce(d ->> 't', '') not in ('in', 'out') then return 'Заплатить или получить?'; end if;
    if coalesce(d ->> 'm', '') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then return 'С какого месяца платить?'; end if;
    if coalesce(d ->> 'w', '') = '' then return 'Выберите кошелёк'; end if;
    if d ? 'skip' and (jsonb_typeof(d -> 'skip') <> 'array' or jsonb_array_length(d -> 'skip') > 240) then return 'Непонятный список пропусков'; end if;
  end if;
  return '';
end $$;

-- Оплачен ли платёж: операция того же вида привязана к нему сама или у неё тот же контрагент (и та же статья, если она указана) в этом месяце.
-- Разовый — привязанная операция либо тот же контрагент и та же сумма, не раньше месяца платежа; одна непривязанная операция закрывает только один
-- разовый, по порядку сроков. То же правило — CoCore.paid и PlanCore.onceBy
create or replace function private.co_paid(p_company uuid, p_from text) returns table (id text, ym text)
language plpgsql stable set search_path = ''
as $$
#variable_conflict use_column
declare x record; v_ops jsonb[]; v_op jsonb; v_used text[] := '{}';
begin
  return query
  with rep as materialized (select r.id, r.data, coalesce(r.data ->> 't', 'out') as t from private.co_rows r where r.company_id = p_company and r.kind = 'repeat' and not r.gone),
    pay as materialized (select o.data ->> 't' as t, o.data ->> 'rep' as rep, o.data ->> 'p' as p, o.data ->> 'art' as art, left(o.data ->> 'd', 7) as ym, o.data ->> 'per' as per from private.co_rows o
      where o.company_id = p_company and o.kind = 'op' and not o.gone and o.data ->> 't' in ('in', 'out') and (left(o.data ->> 'd', 7) >= p_from or o.data ->> 'per' >= p_from))
  select rep.id, s.ym from rep, lateral jsonb_array_elements_text(coalesce(rep.data -> 'skip', '[]')) s(ym) where s.ym >= p_from
  union select rep.id, coalesce(pay.per, pay.ym) from rep join pay on pay.rep = rep.id and pay.t = rep.t where rep.data ? 'ev'
  union select rep.id, pay.ym from rep join pay on pay.rep is null and pay.t = rep.t and pay.p = rep.data ->> 'p' and (not rep.data ? 'art' or pay.art = rep.data ->> 'art') where rep.data ? 'ev'
  union select rep.id, rep.data ->> 'm' from rep join pay on pay.rep = rep.id and pay.t = rep.t and coalesce(pay.per, pay.ym) >= rep.data ->> 'm' where not rep.data ? 'ev';

  if not exists (select 1 from private.co_rows r where r.company_id = p_company and r.kind = 'repeat' and not r.gone and not r.data ? 'ev' and r.data ? 'p') then return; end if;
  select array_agg(o.data || jsonb_build_object('id', o.id) order by o.data ->> 'd' collate "C", o.id collate "C") into v_ops from private.co_rows o
    where o.company_id = p_company and o.kind = 'op' and not o.gone and not o.data ? 'rep' and o.data ->> 't' in ('in', 'out') and exists (select 1 from private.co_rows r
      where r.company_id = p_company and r.kind = 'repeat' and not r.gone and not r.data ? 'ev' and r.data ->> 'p' = o.data ->> 'p' and r.data -> 'a' = o.data -> 'a');
  for x in
    select r.id, r.data, coalesce(r.data ->> 't', 'out') as t from private.co_rows r
      where r.company_id = p_company and r.kind = 'repeat' and not r.gone and not r.data ? 'ev' and r.data ? 'p' and not r.data ? 'off' and not coalesce(r.data -> 'skip', '[]') ? (r.data ->> 'm')
        and not exists (select 1 from private.co_rows o where o.company_id = p_company and o.kind = 'op' and not o.gone and o.data ->> 'rep' = r.id and o.data ->> 't' = coalesce(r.data ->> 't', 'out') and coalesce(o.data ->> 'per', left(o.data ->> 'd', 7)) >= r.data ->> 'm')
      order by r.data ->> 'm' collate "C", (r.data ->> 'day')::int, r.id collate "C"
  loop
    foreach v_op in array coalesce(v_ops, '{}') loop
      if v_op ->> 't' = x.t and v_op ->> 'p' = x.data ->> 'p' and v_op -> 'a' = x.data -> 'a' and left(v_op ->> 'd', 7) >= x.data ->> 'm' and (not x.data ? 'art' or v_op ->> 'art' = x.data ->> 'art') and not (v_op ->> 'id' = any (v_used)) then
        v_used := v_used || (v_op ->> 'id'); id := x.id; ym := x.data ->> 'm'; return next; exit;
      end if;
    end loop;
  end loop;
end $$;

create or replace function private.co_remind(p_company uuid) returns void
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
        where case when rep.data ? 'ev' then mon >= s.start and (extract(year from age(mon, s.start)) * 12 + extract(month from age(mon, s.start)))::int % (rep.data ->> 'ev')::int = 0 else mon = s.start end)
    select m.player_id, due.id, due.ym, due.at, due.data from due, private.co_members m
    where m.company_id = p_company and m.role <> 'view' and m.remind and due.at > now() and not exists (select 1 from paid where paid.id = due.id and paid.ym = due.ym)
  loop
    perform private.remind(x.player_id, 'company', v_key || left(x.id, 24) || ':' || x.ym, x.at, case when x.data ->> 't' = 'in' then 'Сегодня ждём поступление' when x.data ? 'ev' then 'Сегодня день постоянного платежа' else 'Сегодня день платежа' end);
  end loop;
end $$;

/* ── «Мой учёт» ── */
-- Дни, когда напомнить о платеже: приложение присылает их целиком, прежние неотправленные заменяются. Сообщение — в 9 утра по Бишкеку, без названий и сумм
create function public.finance_remind(p_days date[]) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); v_day date; v_at timestamptz;
begin
  if p_days is null or cardinality(p_days) > 200 then raise exception 'Непонятный список дней'; end if;
  delete from private.reminders r where r.player_id = v_me and r.app = 'finance' and r.key like 'plan:%' and r.sent_at is null and not exists (select 1 from unnest(p_days) d where 'plan:' || to_char(d, 'YYYY-MM-DD') = r.key);
  for v_day in select distinct d from unnest(p_days) d where d is not null loop
    v_at := (v_day + interval '9 hours') at time zone 'Asia/Bishkek';
    if v_at > now() and v_at < now() + interval '400 days' then perform private.remind(v_me, 'finance', 'plan:' || to_char(v_day, 'YYYY-MM-DD'), v_at, 'Сегодня день платежа'); end if;
  end loop;
  return jsonb_build_object('telegram', exists (select 1 from private.tg_links l where l.player_id = v_me and l.active));
end $$;
revoke all on function public.finance_remind(date[]) from public, anon, authenticated;
grant execute on function public.finance_remind(date[]) to authenticated;
