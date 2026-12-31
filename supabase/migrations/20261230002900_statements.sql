-- KuApp · «Учёт компаний»: ОПУ, ОДДС и амортизация. Таблицы те же, проверяются новые поля записей.
--
-- Статья: pl — строка ОПУ, cf — раздел ОДДС (пусто — приложение определяет по названию), life — срок службы покупок в месяцах.
-- Операция: life — срок службы этой покупки, wo — месяц, когда её продали или списали. Расчёт — CoCore.assets и CoCore.profit.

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
    if coalesce(d ->> 'w', '') = '' then return 'Выберите кошелёк'; end if;
    if d ? 'skip' and (jsonb_typeof(d -> 'skip') <> 'array' or jsonb_array_length(d -> 'skip') > 240) then return 'Непонятный список пропусков'; end if;
  end if;
  return '';
end $$;
