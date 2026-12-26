/* На сервере запросы сайта и функций идут с модулем safeupdate: update и delete без where он отклоняет, и бот не подключался.
 * Четыре функции прежние (миграция 20261226001600), добавлено только условие; пятая, tg_prepare, — ниже. В private.telegram одна строка, id всегда true. */

create or replace function public.tg_connect(p_admin text, p_token text, p_bot_id bigint, p_bot text, p_title text, p_hook text, p_url text, p_site text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.tg_secret('telegram_bot_token', p_token);
  update private.telegram set status = 'on', bot_id = p_bot_id, bot = p_bot, title = left(p_title, 80), hook = private.tg_hash(p_hook), url = p_url, site = rtrim(p_site, '/'),
    connected_at = clock_timestamp(), ok_at = now(), down_at = null, fails = 0, pause_until = null, error = '' where id;
  perform private.write_event(p_admin, 'platform', 'admin_telegram', 'бот подключён: @' || p_bot);
end $$;

create or replace function public.tg_disconnect(p_admin text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update private.telegram set status = 'off', hook = null, down_at = null, fails = 0, error = '' where id;
  perform private.tg_secret('telegram_bot_token', 'отключён');             -- сначала затираем: удаление может быть запрещено
  begin delete from vault.secrets where name = 'telegram_bot_token'; exception when others then null; end;
  update private.tg_outbox set dead = 'бот отключён', body = '{}' where sent_at is null and dead is null;
  delete from private.tg_codes where true;
  perform private.write_event(p_admin, 'platform', 'admin_telegram', 'бот отключён');
end $$;

create or replace function public.tg_done(p_epoch timestamptz, p_results jsonb) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare r record; v_ok boolean := false; v_net boolean := false; v_dead boolean := false; v_wait integer := 0;
begin
  for r in select x.*, o.chat_id, o.tries from jsonb_to_recordset(p_results) x(id bigint, ok boolean, message_id bigint, code integer, retry integer) join private.tg_outbox o on o.id = x.id order by x.id loop
    if r.ok then v_ok := true; update private.tg_outbox set sent_at = now(), body = '{}', message_id = r.message_id, claimed_until = null where id = r.id;
    elsif r.code in (401, 404) then v_dead := true; update private.tg_outbox set claimed_until = null, tries = tries - 1 where id = r.id;
    elsif r.code = 403 then                                               -- человек остановил бота: рассылок нет, вход остаётся
      v_ok := true; update private.tg_outbox set dead = 'бот остановлен', body = '{}' where id = r.id; update private.tg_links set active = false where user_id = r.chat_id;
    elsif r.code = 429 then v_wait := greatest(v_wait, least(coalesce(r.retry, 5), 3600)); update private.tg_outbox set claimed_until = null, tries = tries - 1, due_at = now() + make_interval(secs => greatest(coalesce(r.retry, 5), 1)) where id = r.id;
    elsif r.code between 400 and 499 then v_ok := true; update private.tg_outbox set dead = 'Telegram не принял', body = '{}' where id = r.id;
    else
      v_net := true;
      update private.tg_outbox set claimed_until = null, due_at = now() + make_interval(secs => least(3600, 30 * 2 ^ tries)), dead = case when tries >= 8 then 'нет связи' end where id = r.id;
    end if;
  end loop;
  if (select connected_at from private.telegram) is distinct from p_epoch then return; end if;
  if v_wait > 0 then update private.telegram set pause_until = now() + make_interval(secs => v_wait) where id; end if;
  if v_dead then perform private.tg_down('Токен отозван');
  elsif v_ok then update private.telegram set ok_at = now(), sent_at = now(), fails = 0 where id;
  elsif v_net then update private.telegram set fails = fails + 1 where id; if (select fails from private.telegram) >= 3 then perform private.tg_down('Telegram не отвечает'); end if; end if;
end $$;

create or replace function public.tg_health(p_epoch timestamptz, p_ok boolean, p_code integer default 0) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare t private.telegram;
begin
  select * into t from private.telegram for update;
  if t.connected_at is distinct from p_epoch or t.status = 'off' then return; end if;
  if p_ok then
    update private.telegram set status = 'on', ok_at = now(), fails = 0, down_at = null, error = '' where id;
    if t.status = 'down' then perform private.tg_admins('Бот снова работает. Вход опять вместе с Telegram.'); end if;
  elsif p_code in (401, 404) then perform private.tg_down('Токен отозван');
  elsif p_code = 409 then perform private.tg_down('Бот подключён к другому адресу. Подключите его заново');
  elsif p_code <> 429 then update private.telegram set fails = fails + 1 where id; if t.fails >= 2 then perform private.tg_down('Telegram не отвечает'); end if; end if;
end $$;

-- Два одновременных вызова делили напоминания, и вместо одного сообщения приходило два. Собирает один
create or replace function private.tg_prepare() returns void
language plpgsql volatile set search_path = ''
as $$
declare r private.rooms;
begin
  if not pg_try_advisory_xact_lock(hashtext('tg:prepare')) then return; end if;             -- уже собирает другой вызов
  with mine as (select id from private.reminders where id in (select private.tg_due()) and sent_at is null for update skip locked),
    due as (update private.reminders x set sent_at = now() from mine where x.id = mine.id returning x.*),
    can as (select d.*, l.user_id, row_number() over w as n, count(*) over (partition by d.player_id) as total from due d
      join private.tg_links l on l.player_id = d.player_id and l.active join public.players p on p.id = d.player_id and p.status = 'active' left join private.tg_people s on s.player_id = d.player_id
      where d.due_at > now() - interval '1 day' and not coalesce(s.stopped, false) and not d.app = any (coalesce(s.off, '{}')) window w as (partition by d.player_id order by d.due_at, d.id))
  insert into private.tg_outbox (chat_id, body, kind, player_id, until_at)
  select user_id, private.tg_body(user_id,
      case when total = 1 then '<b>' || private.tg_title(min(app)) || '</b>' || chr(10) || private.tg_esc(min(text))
        else '<b>Напоминания</b>' || chr(10) || string_agg(private.tg_title(app) || ': ' || private.tg_esc(text), chr(10) order by n) || case when total > 10 then chr(10) || 'и ещё ' || total - 10 else '' end end,
      case when total = 1 then jsonb_build_array(jsonb_build_array(private.tg_url('Открыть', '/?app=' || min(app)), private.tg_btn('Напомнить через час', 's:' || min(id)))) else jsonb_build_array(jsonb_build_array(private.tg_url('Открыть KuApp'))) end),
    'remind', player_id, now() + interval '1 day' from can where n <= 10 group by player_id, user_id, total;
  -- комната не дождалась ответа: закрыть, а в приглашении вместо «Играть» — «Позвать в ответ»
  for r in update private.rooms set status = 'closed', ver = ver + 1, updated_at = now() where status = 'waiting' and wait_until < now() returning * loop
    perform private.room_notify(r);
    insert into private.tg_outbox (chat_id, method, body, kind, player_id, until_at)
    select o.chat_id, 'editMessageText', private.tg_body(o.chat_id, '<b>' || private.tg_esc(r.names[1]) || ': приглашение в игру</b>' || chr(10) || private.tg_title(private.game_app(r.game)) || '. Эта комната уже закрылась.',
        jsonb_build_array(jsonb_build_array(private.tg_url('Позвать в ответ', '/?play=' || private.game_app(r.game) || '&call=' || o.from_id)))) || jsonb_build_object('message_id', o.message_id), 'edit', o.player_id, now() + interval '1 hour'
    from private.tg_outbox o where o.kind = 'invite' and o.ref = r.id and o.message_id is not null and o.from_id = r.pids[1];
  end loop;
end $$;
