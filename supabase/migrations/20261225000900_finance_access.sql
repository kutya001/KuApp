-- KuApp · «Мой учёт» через Claude: доступ внешнего приложения только к учёту и журнал его действий.
--
-- Как устроено
--   1. Внешнее приложение (Claude) получает пропуск через вход OAuth: игрок сам нажимает «Разрешить» на connect.html.
--      В таком пропуске есть client_id. В пропусках самого сайта его нет.
--   2. Пропуск с client_id не даёт прав игрока: private.current_player() для него пуст — закрыты и прогресс игр, и переписка с базой,
--      и управление сайтом, даже если пропуск выдал администратор. Работают только функции finance_pull, finance_commit и finance_log.
--   3. «Отключить доступ» удаляет сессии приложения, поэтому сессия проверяется при каждом обращении: выданный пропуск гаснет сразу.

create or replace function private.current_player() returns text
language sql stable security definer set search_path = ''
as $$
  select p.id from public.players p
  where p.auth_uid = (select auth.uid()) and p.status = 'active'
    and p.valid_iat <= coalesce((select (auth.jwt() ->> 'iat')::bigint), 0)
    and (select auth.jwt() ->> 'client_id') is null
$$;

-- Игрок, от имени которого пришло внешнее приложение.
create function private.finance_guest() returns text
language sql stable security definer set search_path = ''
as $$
  select p.id from public.players p
  where p.auth_uid = (select auth.uid()) and p.status = 'active'
    and p.valid_iat <= coalesce((select (auth.jwt() ->> 'iat')::bigint), 0)
    and (select auth.jwt() ->> 'client_id') is not null
    and exists (select 1 from auth.sessions s where s.user_id = p.auth_uid and s.id::text = (select auth.jwt() ->> 'session_id'))
$$;

create function private.require_finance_guest() returns text
language plpgsql stable set search_path = ''
as $$
declare v text := private.finance_guest();
begin
  if v is null then raise exception 'Доступ к учёту не разрешён или отключён' using errcode = 'P0001', hint = 'AUTH_REQUIRED'; end if;
  return v;
end $$;

-- Вход на сайт — не для внешних приложений.
create or replace function public.session_start() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare p public.players;
begin
  if auth.jwt() ->> 'client_id' is not null then return private.fail('AUTH_REQUIRED', 'Этот доступ — только к «Моему учёту»'); end if;
  select * into p from public.players where auth_uid = auth.uid();
  if p.id is null then return private.fail('AUTH_REQUIRED', 'Аккаунт удалён'); end if;
  if p.status = 'blocked' then return private.fail('BLOCKED', 'Доступ заблокирован администратором'); end if;
  update public.players set last_seen = now() where id = p.id;
  perform private.write_event(p.id, 'platform', 'login', '');
  return jsonb_build_object('ok', true, 'data', private.profile_json(p.id));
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
create function public.finance_pull() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_player text := private.require_finance_guest();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('key', s.key, 'value', s.value, 'rev', s.rev) order by s.key), '[]')
    from public.player_saves s where s.player_id = v_player and s.key like 'finance\_%');
end $$;

-- Записать всё или ничего. p_items: [{key, value, base}]; base — версия, от которой изменяли (0 — ключа не было).
-- Ответ: {ok:true, id} | {ok:true, id, again:true} — такая же просьба уже выполнена | {ok:false} — учёт тем временем изменился, начать заново.
-- p_undo — номер действия, которое эта запись отменяет.
create function public.finance_commit(p_items jsonb, p_note text, p_ops jsonb, p_req text default '', p_undo bigint default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_finance_guest(); it jsonb; v_key text; v_base bigint; v_rev bigint; v_id bigint;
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

-- Журнал для обоих: и для самого игрока на сайте, и для внешнего приложения. С p_id — одно действие вместе с изменениями.
create function public.finance_log(p_limit integer default 30, p_id bigint default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_player text := coalesce(private.current_player(), private.require_finance_guest());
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

revoke all on private.finance_journal from public, anon, authenticated;
revoke all on function private.finance_guest(), private.require_finance_guest() from public, anon, authenticated;
revoke all on function public.finance_pull(), public.finance_commit(jsonb, text, jsonb, text, bigint), public.finance_log(integer, bigint), public.finance_undone(bigint) from public, anon;
grant execute on function public.finance_pull(), public.finance_commit(jsonb, text, jsonb, text, bigint), public.finance_log(integer, bigint), public.finance_undone(bigint) to authenticated;
