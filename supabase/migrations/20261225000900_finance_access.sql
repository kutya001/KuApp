-- KuApp · «Мой учёт» через Claude: свой вход для внешнего приложения (OAuth 2.1) и журнал его действий.
--
-- Как устроено
--   1. Claude открывает connect.html, игрок входит и нажимает «Разрешить»: connect_approve() заводит подключение и одноразовый код.
--   2. Функция finance меняет код на пропуск (connect_token). Пропуск — случайная строка, в базе только её отпечаток.
--      К аккаунту Supabase он не относится: ни игры, ни пароль, ни управление сайтом им не открыть. Его принимают только
--      finance_pull, finance_commit и finance_log.
--   3. «Отключить доступ» удаляет подключение вместе с пропусками. Блокировка игрока и выход со всех устройств действуют так же сразу.

-- Подключение: какое приложение, чьё, с каким адресом возврата. opened_at пуст, пока код не обменяли.
create table private.connect_grants (
  id         bigint generated always as identity primary key,
  player_id  text not null references public.players (id) on delete cascade,
  name       text not null,
  client_id  text not null,
  redirect   text not null,
  challenge  text not null,
  created_at timestamptz not null default now(),
  opened_at  timestamptz,
  used_at    timestamptz
);
create index connect_grants_player_idx on private.connect_grants (player_id);
-- kind: c — одноразовый код, a — пропуск на час, r — на продление.
create table private.connect_tokens (
  hash       bytea primary key,
  grant_id   bigint not null references private.connect_grants (id) on delete cascade,
  kind       text not null check (kind in ('c', 'a', 'r')),
  expires_at timestamptz not null,
  spent_at   timestamptz
);
create index connect_tokens_grant_idx on private.connect_tokens (grant_id);
alter table private.connect_grants enable row level security;       -- без политик: читают и пишут только функции ниже
alter table private.connect_tokens enable row level security;

create function private.connect_issue(p_grant bigint, p_kind text, p_for interval) returns text
language plpgsql volatile set search_path = ''
as $$
declare v text := 'ku' || p_kind || '_' || encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into private.connect_tokens (hash, grant_id, kind, expires_at) values (sha256(convert_to(v, 'UTF8')), p_grant, p_kind, now() + p_for);
  return v;
end $$;

-- Адрес возврата: сервера Claude или программа на этом же компьютере (Claude Code). Чужим доступ не выдаём, как бы они ни назвались.
create function private.connect_target(p_uri text) returns boolean
language sql immutable set search_path = ''
as $$ select coalesce(length(p_uri) <= 500 and p_uri ~ '^(https://claude\.(ai|com)/api/|http://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]{1,5})?/)[^\s#\\]*$', false) $$;

-- Игрок нажал «Разрешить». Ответ — одноразовый код на 5 минут.
create function public.connect_approve(p_client text, p_name text, p_redirect text, p_challenge text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_id bigint;
begin
  if not private.connect_target(p_redirect) then raise exception 'KuApp пускает в учёт только Claude'; end if;
  if coalesce(p_challenge, '') !~ '^[A-Za-z0-9_-]{43}$' or coalesce(length(p_client), 0) not between 1 and 2000 then raise exception 'Запрос неполный: начните подключение заново'; end if;
  perform pg_advisory_xact_lock(hashtext('connect:' || v_player));
  delete from private.connect_grants where player_id = v_player and opened_at is null and created_at < now() - interval '1 hour';
  delete from private.connect_grants where id in (select id from private.connect_grants where player_id = v_player order by coalesce(used_at, created_at) desc, id desc offset 9);   -- не больше десяти
  insert into private.connect_grants (player_id, name, client_id, redirect, challenge)
    values (v_player, coalesce(nullif(left(btrim(p_name), 60), ''), 'Приложение'), p_client, p_redirect, p_challenge) returning id into v_id;
  return private.connect_issue(v_id, 'c', interval '5 minutes');
end $$;

-- Обмен кода или продление. Ошибки — ответом, а не исключением: иначе отзыв доступа при повторном использовании откатился бы.
create function public.connect_token(p_kind text, p_token text, p_client text, p_redirect text default null, p_verifier text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare t private.connect_tokens; g private.connect_grants; v_no jsonb := '{"error":"invalid_grant"}';
begin
  if p_kind is null or p_kind not in ('c', 'r') then return v_no; end if;
  select * into t from private.connect_tokens where hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and kind = p_kind for update;
  if t.hash is null or t.expires_at < now() then return v_no; end if;
  select x.* into g from private.connect_grants x join public.players p on p.id = x.player_id
    where x.id = t.grant_id and p.status = 'active' and extract(epoch from x.created_at) >= p.valid_iat;
  if g.id is null or g.client_id is distinct from p_client then return v_no; end if;
  if p_kind = 'c' then
    if t.spent_at is not null then delete from private.connect_grants where id = g.id; return v_no; end if;       -- код украли или повторили
    if g.redirect is distinct from p_redirect or translate(encode(sha256(convert_to(coalesce(p_verifier, ''), 'UTF8')), 'base64'), '+/=', '-_') <> g.challenge then return v_no; end if;
    update private.connect_grants set opened_at = now(), used_at = now() where id = g.id;
  elsif t.spent_at < now() - interval '2 minutes' then
    delete from private.connect_grants where id = g.id; return v_no;                                              -- старый пропуск у кого-то ещё; две минуты — на обрыв связи
  end if;
  update private.connect_tokens set spent_at = coalesce(spent_at, now()) where hash = t.hash;
  delete from private.connect_tokens where grant_id = g.id and expires_at < now();
  return jsonb_build_object('access', private.connect_issue(g.id, 'a', interval '1 hour'), 'refresh', private.connect_issue(g.id, 'r', interval '60 days'), 'expires', 3600);
end $$;

-- Кто подключён к моему учёту.
create function public.connect_list() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_player text := private.require_player();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'at', opened_at, 'used', used_at) order by id desc), '[]')
    from private.connect_grants where player_id = v_player and opened_at is not null);
end $$;

-- Отключить одно подключение или все сразу (без номера — при смене пароля).
create function public.connect_revoke(p_id bigint default null) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare n integer;
begin
  delete from private.connect_grants where player_id = private.require_player() and (p_id is null or id = p_id); get diagnostics n = row_count;
  return n;
end $$;

-- Игрок, от имени которого пришло внешнее приложение.
create function private.require_finance_guest(p_token text) returns text
language plpgsql volatile set search_path = ''
as $$
declare v_player text; v_grant bigint; v_used timestamptz;
begin
  select p.id, g.id, g.used_at into v_player, v_grant, v_used from private.connect_tokens t
    join private.connect_grants g on g.id = t.grant_id join public.players p on p.id = g.player_id
    where t.hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and t.kind = 'a' and t.expires_at > now()
      and p.status = 'active' and extract(epoch from g.created_at) >= p.valid_iat;
  if v_player is null then raise exception 'Доступ к учёту не разрешён или отключён' using errcode = 'P0001', hint = 'AUTH_REQUIRED'; end if;
  if v_used < now() - interval '5 minutes' then update private.connect_grants set used_at = now() where id = v_grant; end if;
  return v_player;
end $$;

-- Журнал: что сделало внешнее приложение. ops — изменённые записи «было → стало» (apps/finance/js/changes.js), по ним работает отмена.
create table private.finance_journal (
  id        bigint generated always as identity primary key,
  player_id text not null references public.players (id) on delete cascade,
  at        timestamptz not null default now(),
  note      text not null,
  req       text not null default '',
  ops       jsonb not null,
  undone_at timestamptz
);
alter table private.finance_journal enable row level security;      -- без политик: читают и пишут только функции ниже
create index finance_journal_player_idx on private.finance_journal (player_id, id desc);

-- Весь учёт игрока вместе с версиями.
create function public.finance_pull(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_finance_guest(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('key', s.key, 'value', s.value, 'rev', s.rev) order by s.key), '[]')
    from public.player_saves s where s.player_id = v_player and s.key like 'finance\_%');
end $$;

-- Записать всё или ничего. p_items: [{key, value, base}]; base — версия, от которой изменяли (0 — ключа не было).
-- Ответ: {ok:true, id} | {ok:true, id, again:true} — такая же просьба уже выполнена | {ok:false} — учёт тем временем изменился, начать заново.
-- p_undo — номер действия, которое эта запись отменяет.
create function public.finance_commit(p_token text, p_items jsonb, p_note text, p_ops jsonb, p_req text default '', p_undo bigint default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_finance_guest(p_token); it jsonb; v_key text; v_base bigint; v_rev bigint; v_id bigint;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 or jsonb_typeof(p_ops) is distinct from 'array' then raise exception 'Некорректный список изменений'; end if;
  if length(p_ops::text) > 1000000 then raise exception 'Слишком много изменений за один раз'; end if;
  perform pg_advisory_xact_lock(hashtext('saves:' || v_player));
  if p_req <> '' then
    select id into v_id from private.finance_journal where player_id = v_player and req = p_req and undone_at is null and at > now() - interval '10 minutes' order by id desc limit 1;
    if v_id is not null then return jsonb_build_object('ok', true, 'id', v_id, 'again', true); end if;
  end if;
  if p_undo is not null and not exists (select 1 from private.finance_journal where id = p_undo and player_id = v_player and undone_at is null) then
    raise exception 'Это действие уже отменено или его нет в журнале';
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    v_key := it ->> 'key'; v_base := coalesce((it ->> 'base')::bigint, 0); v_rev := null;
    if v_key is null or v_key !~ '^finance_[a-z0-9_]{1,40}$' or char_length(it ->> 'value') > 900000 then raise exception 'Некорректная запись учёта'; end if;
    select rev into v_rev from public.player_saves where player_id = v_player and key = v_key;
    if coalesce(v_rev, 0) <> v_base then return jsonb_build_object('ok', false); end if;
  end loop;
  insert into public.player_saves as s (player_id, key, value)
    select v_player, x ->> 'key', x ->> 'value' from jsonb_array_elements(p_items) x
    on conflict (player_id, key) do update set value = excluded.value, rev = s.rev + 1, updated_at = now();
  if p_undo is not null then update private.finance_journal set undone_at = now() where id = p_undo and player_id = v_player; end if;
  insert into private.finance_journal (player_id, note, req, ops, undone_at)
    values (v_player, left(coalesce(p_note, ''), 300), left(coalesce(p_req, ''), 80), p_ops, case when p_undo is not null then now() end) returning id into v_id;
  delete from private.finance_journal where player_id = v_player and id <= (select id from private.finance_journal where player_id = v_player order by id desc offset 300 limit 1);
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Журнал для обоих: и для самого игрока на сайте (без p_token), и для внешнего приложения. С p_id — одно действие вместе с изменениями.
create function public.finance_log(p_limit integer default 30, p_id bigint default null, p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := case when p_token is null then private.require_player() else private.require_finance_guest(p_token) end;
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'at', j.at, 'note', j.note, 'undone', j.undone_at is not null)
      || case when p_id is null then '{}'::jsonb else jsonb_build_object('ops', j.ops) end order by j.id desc), '[]')
    from (select * from private.finance_journal where player_id = v_player and (p_id is null or id = p_id) order by id desc limit least(greatest(p_limit, 1), 100)) j);
end $$;

-- Игрок отменил действие на сайте: сами записи он уже поправил у себя. Повторная отметка — отказ.
create function public.finance_undone(p_id bigint) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update private.finance_journal set undone_at = now() where id = p_id and player_id = private.require_player() and undone_at is null;
  return found;
end $$;

revoke all on private.finance_journal, private.connect_grants, private.connect_tokens from public, anon, authenticated;
revoke all on function private.connect_issue(bigint, text, interval), private.connect_target(text), private.require_finance_guest(text) from public, anon, authenticated;
revoke all on function public.connect_approve(text, text, text, text), public.connect_token(text, text, text, text, text), public.connect_list(), public.connect_revoke(bigint),
  public.finance_pull(text), public.finance_commit(text, jsonb, text, jsonb, text, bigint), public.finance_log(integer, bigint, text), public.finance_undone(bigint) from public, anon;
grant execute on function public.connect_approve(text, text, text, text), public.connect_list(), public.connect_revoke(bigint), public.finance_log(integer, bigint, text), public.finance_undone(bigint) to authenticated;
-- Функция finance ходит в базу без секретного ключа, как гость: право даёт сам пропуск.
grant execute on function public.connect_token(text, text, text, text, text), public.finance_pull(text), public.finance_commit(text, jsonb, text, jsonb, text, bigint), public.finance_log(integer, bigint, text) to anon;
