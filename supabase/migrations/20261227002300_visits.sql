/* Визиты и заявки с сайтов владельца (резюме и визитка).
 *   1. Пишет только функция visits (роль service_role): visit_open — визит, visit_ready — место по IP и сообщение, visit_leave — уход, visit_lead — заявка.
 *      Прочитать через неё нельзя ничего. Лимиты считает база: у функции общей памяти между запросами нет.
 *   2. Читает только администратор: visits_pull, leads_pull; заявки меняет lead_set и lead_drop.
 *   3. Один визит — одна строка. Уход дополняет только время и действия и только первые 6 часов.
 *   4. IP хранится всегда — решение владельца 27.12.2026. С деньгами и сохранениями игроков таблицы не связаны. */

create table private.visits (
  id           uuid primary key,                                  -- придумывает страница
  at           timestamptz not null default now(),                -- время ставит сервер
  changed_at   timestamptz not null default clock_timestamp(),
  site         text not null check (site in ('resume', 'services')),
  who          uuid,                                              -- номер посетителя, общий для двух сайтов
  ip           text not null default '' check (length(ip) <= 45),
  country      text not null default '' check (length(country) <= 60),
  city         text not null default '' check (length(city) <= 80),
  isp          text not null default '' check (length(isp) <= 120),
  device       text not null default '' check (length(device) <= 20),
  model        text not null default '' check (length(model) <= 60),
  os           text not null default '' check (length(os) <= 40),
  browser      text not null default '' check (length(browser) <= 40),
  screen       text not null default '' check (length(screen) <= 20),
  locale       text not null default '' check (length(locale) <= 20),
  tz           text not null default '' check (length(tz) <= 50),
  ref          text not null default '' check (length(ref) <= 300),
  src          text not null default '' check (length(src) <= 40),
  utm_source   text not null default '' check (length(utm_source) <= 60),
  utm_medium   text not null default '' check (length(utm_medium) <= 60),
  utm_campaign text not null default '' check (length(utm_campaign) <= 60),
  ua           text not null default '' check (length(ua) <= 400),
  bot          boolean not null default false,
  lang         text not null default '' check (length(lang) <= 5),  -- язык, выбранный на сайте
  sec          integer not null default 0 check (sec between 0 and 86400),
  scroll       smallint not null default 0 check (scroll between 0 and 100),
  sections     text[] not null default '{}' check (cardinality(sections) <= 30),
  acts         text[] not null default '{}' check (cardinality(acts) <= 10),
  told         boolean not null default false,                    -- о визите уже решено: сообщить, отложить или промолчать
  night        timestamptz                                        -- попал в утреннюю сводку с этим временем
);
create index visits_at on private.visits (at desc, id desc);
create index visits_changed on private.visits (changed_at);
create index visits_who on private.visits (who, at desc) where who is not null;
create index visits_night on private.visits (night) where night is not null;

create table private.leads (
  id         uuid primary key,                                    -- придумывает страница: повтор отправки второй заявки не создаст
  at         timestamptz not null default now(),
  site       text not null check (site in ('resume', 'services')),
  name       text not null check (length(name) between 1 and 100),
  contact    text not null check (length(contact) between 1 and 150),
  message    text not null default '' check (length(message) <= 2000),
  src        text not null default '' check (length(src) <= 40),
  status     text not null default 'new' check (status in ('new', 'work', 'done')),
  visit      uuid references private.visits (id) on delete set null,
  ip         text not null default '' check (length(ip) <= 45)
);
create index leads_at on private.leads (at desc, id desc);
create index leads_visit on private.leads (visit) where visit is not null;

create table private.visit_ips (                                  -- что ответил сервис по IP, чтобы не спрашивать снова
  ip      text primary key,
  country text not null default '',
  city    text not null default '',
  isp     text not null default '',
  at      timestamptz not null default now()
);
create table private.visit_limits (key text not null, slot timestamptz not null, n integer not null default 1, primary key (key, slot));
create index visit_limits_slot on private.visit_limits (slot);

alter table private.visits enable row level security;             -- без политик: только функции ниже
alter table private.leads enable row level security;
alter table private.visit_ips enable row level security;
alter table private.visit_limits enable row level security;
revoke all on private.visits, private.leads, private.visit_ips, private.visit_limits from public, anon, authenticated, service_role;

/* ── Лимиты ── */
create function private.visit_limit(p_key text, p_max integer, p_every interval) returns boolean
language plpgsql volatile set search_path = ''
as $$
declare v_n integer;
begin
  insert into private.visit_limits as l (key, slot) values (p_key, date_bin(p_every, now(), '2000-01-01')) on conflict (key, slot) do update set n = l.n + 1 returning n into v_n;
  return v_n <= p_max;
end $$;
-- Адрес для лимита: у IPv6 один человек владеет целой сетью /64
create function private.visit_net(p_ip text) returns text
language plpgsql immutable set search_path = ''
as $$
begin
  return case when position(':' in p_ip) > 0 then host(network(set_masklen(p_ip::inet, 64))) else host(p_ip::inet) end;
exception when others then return '?';
end $$;
create function private.visit_allow(p_kind text, p_ip text, p_own integer, p_all integer, p_every interval) returns boolean
language plpgsql volatile set search_path = ''
as $$
begin
  if random() < 0.02 then delete from private.visit_limits where slot < now() - interval '2 days'; end if;
  if not private.visit_limit(p_kind || ':' || private.visit_net(p_ip), p_own, p_every) then return false; end if;      -- чужой перебор не тратит общий запас
  return private.visit_limit(p_kind, p_all, p_every);
end $$;
create function private.visit_many() returns jsonb
language sql immutable set search_path = '' as $$ select private.fail('TOO_MANY', 'Слишком много запросов. Попробуйте позже') $$;

/* ── Сообщения в Telegram ── */
create function private.visit_host(p text) returns text
language sql immutable set search_path = ''
as $$ select left(regexp_replace(regexp_replace(coalesce(p, ''), '^[a-z-]+://(www\.|m\.|l\.|lm\.)?', '', 'i'), '[/?#].*$', ''), 60) $$;
create function private.visit_what(v private.visits) returns text      -- «Bishkek, Kyrgyzstan · телефон, Android · Источник: instagram.com»
language sql stable set search_path = ''
as $$ select private.tg_esc(concat_ws(' · ', coalesce(nullif(concat_ws(', ', nullif(v.city, ''), nullif(v.country, '')), ''), 'место не определено'),
  nullif(concat_ws(', ', case v.device when 'Mobile' then 'телефон' when 'Tablet' then 'планшет' when 'Desktop' then 'компьютер' end, nullif(split_part(v.os, ' ', 1), '')), ''),
  coalesce(nullif(private.visit_host(v.ref), ''), 'прямой заход'))) $$;

create function private.visit_tell(p_id uuid) returns void
language plpgsql volatile set search_path = ''
as $$
declare v private.visits; a record; v_due timestamptz; v_ref text; v_text text; v_n integer; v_keys jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('visits'));                       -- по одному: иначе два одновременных визита сообщат о себе оба
  update private.visits set told = true where id = p_id and not told returning * into v;
  if v.id is null or v.bot or not exists (select 1 from private.telegram where status <> 'off') then return; end if;
  -- вернулся на тот же сайт раньше чем через полчаса — молчим
  if v.who is not null and exists (select 1 from private.visits x where x.who = v.who and x.site = v.site and x.id <> v.id and x.told and x.at between v.at - interval '30 minutes' and v.at + interval '30 minutes') then return; end if;
  v_keys := jsonb_build_array(jsonb_build_array(private.tg_url('Открыть «Мой учёт»', '/?app=finance')));
  for a in select p.id, l.user_id from public.players p join private.tg_links l on l.player_id = p.id and l.active left join private.tg_people s on s.player_id = p.id
    where p.role = 'admin' and p.status = 'active' and not coalesce(s.stopped, false) and not 'visits' = any (coalesce(s.off, '{}')) order by p.id loop
    v_due := private.tg_awake(a.id);
    if v_due > now() then                                                 -- тихие часы: утром одна сводка на всех ночных (night — срок одного администратора: на сайте он один)
      v_ref := extract(epoch from v_due)::bigint::text;
      update private.visits set night = v_due where id = v.id;
      select '<b>Пока вы спали, открывали: ' || count(*) || '</b>' || chr(10) || concat_ws(', ', 'резюме — ' || nullif(count(*) filter (where site = 'resume'), 0), 'визитка — ' || nullif(count(*) filter (where site = 'services'), 0))
        into v_text from private.visits where night = v_due;
      select v_text || chr(10) || chr(10) || string_agg(to_char(x.at at time zone 'Asia/Bishkek', 'HH24:MI') || ' ' || case x.site when 'resume' then 'Резюме' else 'Визитка' end || case when x.src <> '' then ' по ссылке ' || private.tg_esc(x.src) else '' end || ': ' || private.visit_what(x), chr(10) order by x.at)
        into v_text from (select * from private.visits where night = v_due order by at limit 12) x;
      select count(*) into v_n from private.visits where night = v_due;
      if v_n > 12 then v_text := v_text || chr(10) || 'и ещё ' || v_n - 12; end if;
      update private.tg_outbox set body = private.tg_body(a.user_id, v_text, v_keys) where kind = 'visits' and player_id = a.id and ref = v_ref and sent_at is null and dead is null;
      if not found then perform private.tg_say(a.user_id, v_text, v_keys, 'visits', a.id, v_due, v_due + interval '1 day', null, v_ref); end if;
      continue;
    end if;
    if exists (select 1 from private.tg_outbox where kind = 'visit' and ref = 'many' and player_id = a.id and created_at > now() - interval '1 hour') then continue; end if;
    select count(*) into v_n from private.tg_outbox where kind = 'visit' and player_id = a.id and created_at > now() - interval '1 hour';
    if v_n >= 20 then                                                     -- наплыв: одно общее, дальше час молчим
      perform private.tg_say(a.user_id, '<b>Визитов очень много</b>' || chr(10) || 'За час больше 20. Ближайший час молчу, все визиты — в «Просмотрах».', v_keys, 'visit', a.id, now(), now() + interval '1 day', null, 'many'); continue;
    end if;
    perform private.tg_say(a.user_id, '<b>' || case v.site when 'resume' then 'Резюме' else 'Визитку' end || ' открыли' || case when v.src <> '' then ' по ссылке ' || private.tg_esc(v.src) else '' end || '</b>' || chr(10) || private.visit_what(v)
      || case when v.who is not null and exists (select 1 from private.visits x where x.who = v.who and x.id <> v.id) then chr(10) || 'Этот посетитель уже был' else '' end, v_keys, 'visit', a.id, now(), now() + interval '1 day');
  end loop;
  perform private.tg_kick();
end $$;

/* ── Приём: только функция visits. Значения она уже проверила и обрезала, пределы повторяют таблицы ── */
create function public.visit_open(p_visit jsonb, p_ip text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_id uuid; p private.visit_ips;
begin
  if not private.visit_allow('open', p_ip, 30, 400, '10 minutes') then return private.visit_many(); end if;
  insert into private.visits (id, site, who, ip, device, model, os, browser, screen, locale, tz, ref, src, utm_source, utm_medium, utm_campaign, ua, bot, lang)
  select x.id, x.site, x.who, coalesce(p_ip, ''), x.device, x.model, x.os, x.browser, x.screen, x.locale, x.tz, x.ref, x.src, x.utm_source, x.utm_medium, x.utm_campaign, x.ua, x.bot, x.lang
  from jsonb_populate_record(null::private.visits, p_visit) x on conflict (id) do nothing returning id into v_id;
  if v_id is null then return '{"ok":true,"again":true}'; end if;         -- страницу обновили: визит тот же
  select * into p from private.visit_ips where ip = p_ip and at > now() - interval '30 days';
  return jsonb_build_object('ok', true, 'place', case when p.ip is not null then jsonb_build_object('country', p.country, 'city', p.city, 'isp', p.isp) end);
end $$;

-- Место найдено (или нет): дописать и сообщить. p_save — ответ сервиса, его стоит запомнить
create function public.visit_ready(p_id uuid, p_country text, p_city text, p_isp text, p_save boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_ip text;
begin
  update private.visits set country = left(coalesce(p_country, ''), 60), city = left(coalesce(p_city, ''), 80), isp = left(coalesce(p_isp, ''), 120), changed_at = clock_timestamp() where id = p_id and not told returning ip into v_ip;
  if v_ip is null then return; end if;
  if p_save and v_ip <> '' then
    insert into private.visit_ips as i (ip, country, city, isp) values (v_ip, left(coalesce(p_country, ''), 60), left(coalesce(p_city, ''), 80), left(coalesce(p_isp, ''), 120))
    on conflict (ip) do update set country = excluded.country, city = excluded.city, isp = excluded.isp, at = now();
  end if;
  perform private.visit_tell(p_id);
end $$;

create function public.visit_leave(p_id uuid, p_ip text, p_sec integer, p_scroll integer, p_sections text[], p_acts text[], p_lang text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.visit_allow('leave', p_ip, 200, 3000, '10 minutes') then return private.visit_many(); end if;
  update private.visits v set changed_at = clock_timestamp(), sec = greatest(v.sec, least(greatest(coalesce(p_sec, 0), 0), 86400)), scroll = greatest(v.scroll, least(greatest(coalesce(p_scroll, 0), 0), 100)),
    sections = (select coalesce(array_agg(s order by n), '{}') from (select s, min(n) n from unnest(v.sections || p_sections) with ordinality q(s, n) group by s order by min(n) limit 30) z),
    acts = (select coalesce(array_agg(s order by n), '{}') from (select s, min(n) n from unnest(v.acts || p_acts) with ordinality q(s, n) group by s order by min(n) limit 10) z),
    lang = coalesce(nullif(p_lang, ''), v.lang)
  where v.id = p_id and v.at > now() - interval '6 hours';
  if exists (select 1 from private.visits where id = p_id and not told and at between now() - interval '6 hours' and now() - interval '15 seconds') then perform private.visit_tell(p_id); end if;      -- visit_ready не дошла: сообщить сейчас
  return '{"ok":true}';                                                   -- есть ли такой визит, наружу не говорим
end $$;

create function public.visit_lead(p_lead jsonb, p_ip text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare d private.leads; a record;
begin
  d := jsonb_populate_record(null::private.leads, p_lead);
  if exists (select 1 from private.leads where id = d.id) then return '{"ok":true}'; end if;      -- ответ потерялся, отправили снова
  if not private.visit_allow('lead', p_ip, 5, 60, '1 hour') then return private.visit_many(); end if;
  insert into private.leads (id, site, name, contact, message, src, visit, ip)
  values (d.id, d.site, d.name, d.contact, d.message, d.src, (select v.id from private.visits v where v.id = d.visit), coalesce(p_ip, '')) on conflict (id) do nothing returning * into d;
  if d.id is null then return '{"ok":true}'; end if;
  if exists (select 1 from private.telegram where status <> 'off') then    -- заявки приходят всегда: ни /stop, ни выключатель визитов их не касаются
    for a in select p.id, l.user_id from public.players p join private.tg_links l on l.player_id = p.id and l.active where p.role = 'admin' and p.status = 'active' loop
      perform private.tg_say(a.user_id, '<b>Заявка: ' || case d.site when 'resume' then 'резюме' else 'визитка' end || '</b>' || chr(10) || 'Имя: ' || private.tg_esc(d.name) || chr(10) || 'Контакт: ' || private.tg_esc(d.contact)
        || case when d.src <> '' then chr(10) || 'По ссылке: ' || private.tg_esc(d.src) else '' end || case when d.message <> '' then chr(10) || chr(10) || private.tg_esc(case when length(d.message) > 1500 then left(d.message, 1500) || '… (полностью — в «Заявках»)' else d.message end) else '' end,
        jsonb_build_array(jsonb_build_array(private.tg_url('Открыть «Мой учёт»', '/?app=finance'))), 'lead', a.id, private.tg_awake(a.id));
    end loop;
    perform private.tg_kick();
  end if;
  return '{"ok":true}';
end $$;

/* ── Чтение: только администратор ── */
create function private.visit_json(v private.visits) returns jsonb
language sql stable set search_path = ''
as $$ select to_jsonb(v) - 'told' - 'night' - 'changed_at' || jsonb_build_object('at', to_char(v.at at time zone 'Asia/Bishkek', 'YYYY-MM-DD HH24:MI:SS')) $$;

-- Без p_since — порциями от новых к старым, продолжение — по next. С p_since — всё, что появилось или дополнилось с того времени
create function public.visits_pull(p_since timestamptz default null, p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 500) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_rows jsonb; v_next jsonb; v_lim integer := least(greatest(coalesce(p_limit, 500), 1), 1000); v_n integer;
begin
  perform private.require_admin();
  if p_since is not null then
    select coalesce(jsonb_agg(private.visit_json(x) order by x.changed_at), '[]'), count(*), jsonb_build_object('since', max(x.changed_at)) into v_rows, v_n, v_next
    from (select * from private.visits where changed_at >= p_since order by changed_at limit v_lim) x;
  else
    select coalesce(jsonb_agg(private.visit_json(x) order by x.at desc, x.id desc), '[]'), count(*), (array_agg(jsonb_build_object('before', x.at, 'id', x.id) order by x.at, x.id))[1] into v_rows, v_n, v_next
    from (select * from private.visits where p_before is null or (at, id) < (p_before, p_before_id) order by at desc, id desc limit v_lim) x;
  end if;
  return jsonb_build_object('rows', v_rows, 'next', case when v_n = v_lim then v_next end, 'now', clock_timestamp() - interval '1 minute', 'fresh', (select count(*) from private.leads where status = 'new'));
end $$;

create function public.leads_pull(p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 100) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_rows jsonb; v_next jsonb; v_lim integer := least(greatest(coalesce(p_limit, 100), 1), 500); v_n integer;
begin
  perform private.require_admin();
  select coalesce(jsonb_agg(to_jsonb(x) - 'ip' || jsonb_build_object('at', to_char(x.at at time zone 'Asia/Bishkek', 'YYYY-MM-DD HH24:MI:SS')) order by x.at desc, x.id desc), '[]'), count(*), (array_agg(jsonb_build_object('before', x.at, 'id', x.id) order by x.at, x.id))[1]
    into v_rows, v_n, v_next from (select * from private.leads where p_before is null or (at, id) < (p_before, p_before_id) order by at desc, id desc limit v_lim) x;
  return jsonb_build_object('rows', v_rows, 'next', case when v_n = v_lim then v_next end, 'fresh', (select count(*) from private.leads where status = 'new'));
end $$;

create function public.lead_set(p_id uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  if coalesce(p_status, '') not in ('new', 'work', 'done') then raise exception 'Такого состояния нет'; end if;
  update private.leads set status = p_status where id = p_id;
  if not found then raise exception 'Заявка уже удалена'; end if;
end $$;
create function public.lead_drop(p_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  delete from private.leads where id = p_id;
end $$;

/* ── Настройка: к diary, finance, net добавилось visits. Остальное в функции прежнее ── */
create or replace function public.telegram_prefs(p_off text[] default null, p_quiet boolean default null, p_from integer default null, p_to integer default null, p_stopped boolean default null) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player();
begin
  if not coalesce(p_off, '{}') <@ array['diary', 'finance', 'net', 'visits'] or coalesce(p_from, 0) not between 0 and 23 or coalesce(p_to, 0) not between 0 and 23 then raise exception 'Настройка указана неверно'; end if;
  perform private.tg_person(v_me);
  update private.tg_people set off = coalesce(p_off, off), quiet = coalesce(p_quiet, quiet), quiet_from = coalesce(p_from, quiet_from), quiet_to = coalesce(p_to, quiet_to), stopped = coalesce(p_stopped, stopped) where player_id = v_me;
end $$;

/* ── Права ── */
revoke all on function private.visit_limit(text, integer, interval), private.visit_net(text), private.visit_allow(text, text, integer, integer, interval), private.visit_many(), private.visit_host(text),
  private.visit_what(private.visits), private.visit_tell(uuid), private.visit_json(private.visits) from public, anon, authenticated, service_role;
revoke all on function public.visit_open(jsonb, text), public.visit_ready(uuid, text, text, text, boolean), public.visit_leave(uuid, text, integer, integer, text[], text[], text), public.visit_lead(jsonb, text) from public, anon, authenticated;
grant execute on function public.visit_open(jsonb, text), public.visit_ready(uuid, text, text, text, boolean), public.visit_leave(uuid, text, integer, integer, text[], text[], text), public.visit_lead(jsonb, text) to service_role;
revoke all on function public.visits_pull(timestamptz, timestamptz, uuid, integer), public.leads_pull(timestamptz, uuid, integer), public.lead_set(uuid, text), public.lead_drop(uuid) from public, anon, authenticated, service_role;
grant execute on function public.visits_pull(timestamptz, timestamptz, uuid, integer), public.leads_pull(timestamptz, uuid, integer), public.lead_set(uuid, text), public.lead_drop(uuid) to authenticated;
