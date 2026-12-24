-- KuApp · управление: сводка, игроки, комнаты. Каждая функция начинается с private.require_admin(), действия пишутся в журнал.
-- Создание аккаунта и новый пароль требуют Supabase Auth — это делает supabase/functions/account.

create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'players', (select count(*) from public.players),
    'new_week', (select count(*) from public.players where created_at > now() - interval '7 days'),
    'active_day', (select count(*) from public.players where last_seen > now() - interval '1 day'),
    'blocked', (select count(*) from public.players where status = 'blocked'),
    'online', (select count(*) from private.online where private.is_online(seen_at)),
    'rooms', (select count(*) from private.rooms where status = 'playing' and updated_at > now() - interval '10 minutes'),
    'matches_day', (select count(*) from public.matches where created_at > now() - interval '1 day'),
    'matches', (select count(*) from public.matches));
end $$;

create function public.admin_players(p_find text default '', p_filter text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_find text := '%' || replace(replace(replace(lower(btrim(coalesce(p_find, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform private.require_admin();
  return (
    with f as (
      select p.*, private.is_online(o.seen_at) as is_online, o.app_id as now_in
      from public.players p left join private.online o on o.player_id = p.id
      where (v_find = '%%' or lower(p.name) like v_find or p.login like v_find or lower(p.id) like v_find)
        and case p_filter when 'online' then private.is_online(o.seen_at) when 'admin' then p.role = 'admin' when 'blocked' then p.status = 'blocked'
              when 'nologin' then p.auth_uid is null else true end
    )
    select jsonb_build_object('total', (select count(*) from f), 'rows', coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'login', t.login, 'name', t.name, 'role', t.role, 'status', t.status, 'xp', t.total_xp, 'created', t.created_at, 'seen', t.last_seen,
      'online', t.is_online, 'app', t.now_in, 'account', t.auth_uid is not null,
      'wins', (select coalesce(sum(g.wins), 0) from public.game_stats g where g.player_id = t.id),
      'games', (select coalesce(sum(g.wins + g.losses + g.draws), 0) from public.game_stats g where g.player_id = t.id)
    ) order by t.is_online desc, t.last_seen desc nulls last, t.id), '[]'))
    from (select * from f order by is_online desc, last_seen desc nulls last, id limit 50 offset greatest(0, coalesce(p_offset, 0))) t);
end $$;

create function public.admin_update_player(p_id text, p_role text default null, p_status text default null, p_name text default null) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin(); v_name text := private.clean_name(p_name);
begin
  if p_id = v_admin and (p_role is not null or p_status is not null) then raise exception 'Свою роль и доступ менять нельзя — попросите другого администратора'; end if;
  if p_name is not null and char_length(v_name) < 2 then raise exception 'Имя — от 2 до 24 знаков'; end if;
  update public.players set role = coalesce(p_role, role), status = coalesce(p_status, status), name = case when p_name is null then name else v_name end where id = p_id;
  if not found then raise exception 'Игрок не найден'; end if;
  if p_status = 'blocked' then
    perform private.end_sessions(p_id);
    delete from private.online where player_id = p_id;
    update private.rooms set status = 'closed', left_by = array_position(pids, p_id) - 1, ver = ver + 1 where pids @> array[p_id] and status in ('waiting', 'playing');
  end if;
  perform private.write_event(v_admin, 'platform', 'admin_player', p_id || coalesce(' роль: ' || p_role, '') || coalesce(' статус: ' || p_status, '') || coalesce(' имя: ' || nullif(v_name, ''), ''));
end $$;

create function public.admin_end_sessions(p_id text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  if p_id = v_admin then raise exception 'Чтобы выйти самому, нажмите «Выйти» в профиле'; end if;
  perform private.end_sessions(p_id);
  perform private.write_event(v_admin, 'platform', 'admin_player', p_id || ' выход на всех устройствах');
end $$;

create function public.admin_delete_player(p_id text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin();
begin
  if p_id = v_admin then raise exception 'Себя удалить нельзя'; end if;
  perform private.delete_account(p_id);
  perform private.write_event(v_admin, 'platform', 'admin_player', p_id || ' удалён');
end $$;

-- Для функции account: проверяет права вызывающего и находит его цель.
create function public.admin_account(p_id text, p_action text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin(); v_out jsonb := '{}';
begin
  if p_id is not null then
    select jsonb_build_object('uid', auth_uid, 'login', login) into v_out from public.players where id = p_id;
    if v_out is null then raise exception 'Игрок не найден'; end if;
  end if;
  perform private.write_event(v_admin, 'platform', 'admin_player', concat_ws(' ', p_id, case p_action when 'password' then 'новый пароль' else 'создание аккаунта' end));
  return v_out;
end $$;

create function public.admin_rooms() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'game', r.game, 'app', private.game_app(r.game), 'status', r.status, 'names', to_jsonb(r.names),
      'label', r.meta ->> 'label', 'round', r.round, 'updated', r.updated_at) order by r.updated_at desc), '[]')
    from (select * from private.rooms where status <> 'closed' order by updated_at desc limit 100) r);
end $$;

create function public.admin_close_room(p_id text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin(); r private.rooms;
begin
  update private.rooms set status = 'closed', ver = ver + 1, updated_at = now() where id = p_id and status <> 'closed' returning * into r;
  if r.id is null then raise exception 'Комната уже закрыта'; end if;
  perform private.room_notify(r);
  perform private.write_event(v_admin, 'platform', 'admin_room', p_id || ' закрыта');
end $$;

grant execute on function public.admin_overview(), public.admin_players(text, text, integer), public.admin_update_player(text, text, text, text),
  public.admin_end_sessions(text), public.admin_delete_player(text), public.admin_account(text, text), public.admin_rooms(), public.admin_close_room(text) to authenticated;
