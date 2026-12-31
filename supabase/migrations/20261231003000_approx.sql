-- KuApp · «Учёт компаний»: примерная сумма платежа и кошелёк, который выбирают при оплате. Таблицы те же.
--
-- Платёж (repeat): ap = 1 — сумма примерная, on — у разового примерного: с какого дня искать его оплату; w теперь можно не указывать.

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
    if d ? 'life' and not private.co_int(d -> 'life', 1, 600) then return 'Срок службы — от 1 до 600 месяцев'; end if;
    if d ? 'wo' and coalesce(d ->> 'wo', '') !~ '^(19[7-9][0-9]|20[0-9][0-9])-(0[1-9]|1[0-2])$' then return 'Непонятный месяц списания'; end if;
    if d ? 'src' and (jsonb_typeof(d -> 'src') <> 'array' or jsonb_array_length(d -> 'src') not between 1 and 2) then return 'Непонятная строка выписки'; end if;
    return '';
  end if;
  if length(btrim(coalesce(d ->> 'n', ''))) not between 1 and 200 then return 'Впишите название'; end if;
  if p_kind = 'wallet' then
    if coalesce(d ->> 'cur', '') !~ '^[A-Z]{3}$' then return 'Кошелёк: выберите валюту'; end if;
    if d ? 'open' and not private.co_int(d -> 'open', -1000000000000000, 1000000000000000) then return 'Кошелёк: проверьте начальный остаток'; end if;
  elsif p_kind = 'art' then
    if coalesce(d ->> 't', '') not in ('in', 'out') then return 'Статья: доход или расход?'; end if;
    if d ? 'pl' and not coalesce(d ->> 'pl' = any (case d ->> 't' when 'in' then array['rev', 'oinc'] else array['cogs', 'opex', 'oth'] end), false) then return 'Статья: непонятная строка ОПУ'; end if;
    if d ? 'cf' and coalesce(d ->> 'cf', '') not in ('op', 'inv', 'fin') then return 'Статья: непонятный раздел ОДДС'; end if;
    if d ? 'life' and not private.co_int(d -> 'life', 1, 600) then return 'Срок службы — от 1 до 600 месяцев'; end if;
  elsif p_kind = 'repeat' then
    if not coalesce(private.co_int(d -> 'day', 1, 31), false) then return 'День месяца — от 1 до 31'; end if;
    if not coalesce(private.co_int(d -> 'a', 1, 1000000000000000), false) then return 'Сумма должна быть больше нуля'; end if;
    if d ? 'ev' and not coalesce(d -> 'ev' in ('1', '3', '12'), false) then return 'Как часто платить?'; end if;
    if d ? 't' and coalesce(d ->> 't', '') not in ('in', 'out') then return 'Заплатить или получить?'; end if;
    if coalesce(d ->> 'm', '') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then return 'С какого месяца платить?'; end if;
    if d ? 'ap' and d -> 'ap' <> '1' then return 'Непонятная отметка суммы'; end if;
    if d ? 'on' and not private.co_date(d ->> 'on') then return 'Проверьте дату'; end if;
    if d ? 'skip' and (jsonb_typeof(d -> 'skip') <> 'array' or jsonb_array_length(d -> 'skip') > 240) then return 'Непонятный список пропусков'; end if;
  end if;
  return '';
end $$;

-- Оплачен ли платёж: операция того же вида привязана к нему сама или у неё тот же контрагент (и та же статья, если она указана) в этом месяце.
-- Разовый — привязанная операция либо тот же контрагент и та же сумма, не раньше месяца платежа; одна непривязанная операция закрывает только один
-- разовый, по порядку сроков. Примерный закрывает любая сумма, а без контрагента хватает статьи. То же правило — CoCore.paid и PlanCore.onceBy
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
  union select rep.id, pay.ym from rep join pay on pay.rep is null and pay.t = rep.t and pay.art = rep.data ->> 'art' where rep.data ? 'ev' and rep.data ? 'ap' and not rep.data ? 'p'
  union select rep.id, rep.data ->> 'm' from rep join pay on pay.rep = rep.id and pay.t = rep.t and coalesce(pay.per, pay.ym) >= rep.data ->> 'm' where not rep.data ? 'ev';

  if not exists (select 1 from private.co_rows r where r.company_id = p_company and r.kind = 'repeat' and not r.gone and not r.data ? 'ev' and (r.data ? 'p' or r.data ? 'ap')) then return; end if;
  select array_agg(o.data || jsonb_build_object('id', o.id) order by o.data ->> 'd' collate "C", o.id collate "C") into v_ops from private.co_rows o
    where o.company_id = p_company and o.kind = 'op' and not o.gone and not o.data ? 'rep' and o.data ->> 't' in ('in', 'out') and exists (select 1 from private.co_rows r
      where r.company_id = p_company and r.kind = 'repeat' and not r.gone and not r.data ? 'ev' and case when r.data ? 'p' then r.data ->> 'p' = o.data ->> 'p' else r.data ? 'ap' and r.data ->> 'art' = o.data ->> 'art' end and (r.data ? 'ap' or r.data -> 'a' = o.data -> 'a'));
  for x in
    select r.id, r.data, coalesce(r.data ->> 't', 'out') as t from private.co_rows r
      where r.company_id = p_company and r.kind = 'repeat' and not r.gone and not r.data ? 'ev' and (r.data ? 'p' or r.data ? 'ap' and r.data ? 'art') and not r.data ? 'off' and not coalesce(r.data -> 'skip', '[]') ? (r.data ->> 'm')
        and not exists (select 1 from private.co_rows o where o.company_id = p_company and o.kind = 'op' and not o.gone and o.data ->> 'rep' = r.id and o.data ->> 't' = coalesce(r.data ->> 't', 'out') and coalesce(o.data ->> 'per', left(o.data ->> 'd', 7)) >= r.data ->> 'm')
      order by r.data ->> 'm' collate "C", (r.data ->> 'day')::int, r.id collate "C"
  loop
    foreach v_op in array coalesce(v_ops, '{}') loop
      if v_op ->> 't' = x.t and (not x.data ? 'p' or v_op ->> 'p' = x.data ->> 'p') and (x.data ? 'ap' or v_op -> 'a' = x.data -> 'a') and v_op ->> 'd' >= coalesce(case when x.data ? 'ap' then x.data ->> 'on' end, x.data ->> 'm' || '-01') and (not x.data ? 'art' or v_op ->> 'art' = x.data ->> 'art') and not (v_op ->> 'id' = any (v_used)) then
        v_used := v_used || (v_op ->> 'id'); id := x.id; ym := x.data ->> 'm'; return next; exit;
      end if;
    end loop;
  end loop;
end $$;
