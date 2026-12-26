-- KuApp · доступ к играм и приложениям: общие правила «без регистрации» и «с регистрацией» и личные отличия игроков.
--
-- Как устроено
--   1. access_rules — общее правило приложения. Нет строки — приложение новое: его видит только администратор.
--   2. access_own — личная отметка игрока, она важнее общего правила. Администратору открыто всё.
--   3. Меню спрашивает my_access(). Очки, игру по сети, СтройМаркет и доступ Claude проверяет require_app().
--   4. Закрытие ничего не удаляет: сохранения и прогресс остаются у игрока.

create table private.access_rules (
  app_id text primary key check (char_length(app_id) between 1 and 64),
  guest  boolean not null default false,
  member boolean not null default false
);
create table private.access_own (
  player_id text not null references public.players (id) on delete cascade,
  app_id    text not null check (char_length(app_id) between 1 and 64),
  open      boolean not null,
  primary key (player_id, app_id)
);
alter table private.access_rules enable row level security;      -- без политик: читают и пишут только функции ниже
alter table private.access_own enable row level security;
revoke all on private.access_rules, private.access_own from public, anon, authenticated;

-- В день выхода всё открыто, как было.
insert into private.access_rules (app_id, guest, member) select a, true, true from unnest(array['farm', 'tetris', 'snake', 'breakout', 'bounce', 'pacman', 'flappy', 'dino', 'kucraft', 'pong', 'basketball', 'billiard', 'blockblast', 'mathcross', '2048', 'fifteen', 'sudoku', 'minesweeper', 'watersort', 'memory', 'snakepuzzle', 'tictac', 'reversi', 'wallrush', 'wordle', 'finance', 'diary', 'trainer', 'dictionary', 'tpb', 'marketplace']) a;
insert into private.access_rules (app_id, guest, member)
  select distinct g ->> 'id', true, true from public.content_docs d, jsonb_array_elements(d.content -> 'categories') c, jsonb_array_elements(c -> 'games') g
  where d.path = 'apps/index.json' and char_length(g ->> 'id') between 1 and 64 on conflict do nothing;

-- p_player = null — гость.
create function private.can_open(p_player text, p_app text) returns boolean
language sql stable set search_path = ''
as $$
  select case when p_player is null then coalesce((select r.guest from private.access_rules r where r.app_id = p_app), false)
    else exists (select 1 from public.players p where p.id = p_player and p.role = 'admin')
      or coalesce((select o.open from private.access_own o where o.player_id = p_player and o.app_id = p_app),
                  (select r.member from private.access_rules r where r.app_id = p_app), false) end
$$;
create function private.require_app(p_player text, p_app text) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not private.can_open(p_player, p_app) then raise exception 'Нет доступа. Попросите администратора открыть его' using errcode = 'P0001', hint = 'NO_ACCESS'; end if;
end $$;

/* ── Меню ── */
-- open — что открыто мне; later — что гостю откроет регистрация. Остальное закрытое не называется.
create function public.my_access() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.current_player();
begin
  if private.is_admin() then return '{"all":true,"open":[],"later":[]}'; end if;
  return (select jsonb_build_object('all', false, 'open', coalesce(jsonb_agg(t.app_id order by t.app_id) filter (where t.mine), '[]'),
      'later', coalesce(jsonb_agg(t.app_id order by t.app_id) filter (where v_me is null and not t.mine and t.member), '[]'))
    from (select a.app_id, private.can_open(v_me, a.app_id) as mine, coalesce(r.member, false) as member
      from (select app_id from private.access_rules union select app_id from private.access_own where player_id = v_me) a left join private.access_rules r on r.app_id = a.app_id) t);
end $$;

/* ── Управление ── */
create function public.admin_access(p_find text default '', p_own boolean default false, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_find text := '%' || replace(replace(replace(lower(btrim(coalesce(p_find, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform private.require_admin();
  return (
    with f as (
      select p.* from public.players p
      where (v_find = '%%' or lower(p.name) like v_find or p.login like v_find or lower(p.id) like v_find)
        and (not coalesce(p_own, false) or exists (select 1 from private.access_own o where o.player_id = p.id))
    )
    select jsonb_build_object('rules', (select coalesce(jsonb_object_agg(r.app_id, jsonb_build_object('guest', r.guest, 'user', r.member)), '{}') from private.access_rules r),
      'players', (select count(*) from public.players), 'total', (select count(*) from f),
      'rows', coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'login', t.login, 'admin', t.role = 'admin', 'blocked', t.status = 'blocked',
        'own', (select coalesce(jsonb_object_agg(o.app_id, o.open), '{}') from private.access_own o where o.player_id = t.id))
        order by t.role = 'admin' desc, t.last_seen desc nulls last, t.id), '[]'))
    from (select * from f order by role = 'admin' desc, last_seen desc nulls last, id limit 50 offset greatest(0, coalesce(p_offset, 0))) t);
end $$;

-- Кому лично открыто или закрыто одно приложение.
create function public.admin_access_app(p_app text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object('can', count(*) filter (where private.can_open(p.id, p_app)), 'players', count(*),
      'rows', coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'open', o.open) order by p.name, p.id) filter (where o.open is not null and p.role <> 'admin'), '[]'))
    from public.players p left join private.access_own o on o.player_id = p.id and o.app_id = p_app);
end $$;

-- p_items: [{who, app, open}]; who — guest, user или ID игрока; open = null — игроку снова как у всех. Всё или ничего.
create function public.admin_access_set(p_items jsonb) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_admin text := private.require_admin(); it record; v_role text;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 500 then raise exception 'Некорректный список изменений'; end if;
  for it in select x.who, x.app, x.open from jsonb_to_recordset(p_items) x(who text, app text, open boolean) order by 1, 2 loop
    if it.who is null or coalesce(char_length(it.app), 0) not between 1 and 64 then raise exception 'Некорректный список изменений'; end if;
    if it.who in ('guest', 'user') then
      if it.open is null then raise exception 'Общее правило — открыто или закрыто'; end if;
      insert into private.access_rules as r (app_id, guest, member) values (it.app, it.who = 'guest' and it.open, it.who = 'user' and it.open)
      on conflict (app_id) do update set guest = case when it.who = 'guest' then it.open else r.guest end, member = case when it.who = 'user' then it.open else r.member end;
    else
      select role into v_role from public.players where id = it.who;
      if v_role is null then raise exception 'Игрок не найден'; end if;
      if v_role = 'admin' then raise exception 'Администратору всегда открыто всё'; end if;
      if it.open is null then delete from private.access_own where player_id = it.who and app_id = it.app;
      else insert into private.access_own (player_id, app_id, open) values (it.who, it.app, it.open) on conflict (player_id, app_id) do update set open = excluded.open; end if;
    end if;
  end loop;
  -- в журнале — по строке на человека и действие
  perform private.write_event(v_admin, case when count(*) = 1 then min(x.app) else 'platform' end, 'admin_access',
      case x.who when 'guest' then 'Без регистрации' when 'user' then 'С регистрацией' else x.who end || case when x.open then ': открыто' when not x.open then ': закрыто' else ': как у всех' end
      || case when count(*) > 1 then ' — ' || string_agg(x.app, ', ' order by x.app) else '' end)
    from jsonb_to_recordset(p_items) x(who text, app text, open boolean) group by x.who, x.open;
end $$;

/* ── Проверки в прежних функциях: добавлена только строка с require_app или can_open ── */
create or replace function public.submit_score(p_app_id text, p_raw_score double precision, p_xp double precision) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_xp integer; v_total bigint; v_raw double precision := coalesce(p_raw_score, 0);
begin
  perform private.require_app(v_player, left(coalesce(p_app_id, ''), 64));
  if p_xp is null or not (p_xp >= 0 and p_xp <= 1000000) then raise exception 'Некорректное значение XP'; end if;
  if v_raw in ('NaN', 'Infinity', '-Infinity') then v_raw := 0; end if;
  v_xp := round(p_xp);
  insert into public.scores (player_id, app_id, raw_score, xp) values (v_player, left(coalesce(p_app_id, ''), 64), v_raw, v_xp);
  update public.players set total_xp = total_xp + v_xp where id = v_player returning total_xp into v_total;
  return jsonb_build_object('total_xp', v_total);
end $$;

create or replace function public.dict_submit_quiz(p_words_learned integer, p_quiz_score integer) returns void
language sql volatile security definer set search_path = ''
as $$
  select private.require_app(private.require_player(), 'dictionary');
  insert into public.dict_ratings as d (player_id, words_learned, quizzes_done, quiz_score)
  values (private.require_player(), greatest(0, p_words_learned), 1, least(100, greatest(0, p_quiz_score)))
  on conflict (player_id) do update set words_learned = excluded.words_learned, quizzes_done = d.quizzes_done + 1,
    quiz_score = excluded.quiz_score, last_active = current_date
$$;

create or replace function public.room_create(p_game text, p_player text default '', p_state jsonb default null, p_meta jsonb default null, p_open boolean default true) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_me text := private.require_player(); v_token uuid := gen_random_uuid();
begin
  if p_game is null or p_game !~ '^[a-z0-9_]{1,24}$' then raise exception 'Некорректный идентификатор игры'; end if;
  perform private.require_app(v_me, private.game_app(p_game));
  perform private.room_check_state(p_state);
  if octet_length(coalesce(p_meta, 'null'::jsonb)::text) > 4000 then raise exception 'Состояние слишком большое'; end if;
  delete from private.rooms where updated_at < now() - interval '6 hours';
  -- прошлая комната без соперника больше не нужна
  update private.rooms set status = 'closed', left_by = 0, ver = ver + 1 where pids @> array[v_me] and status = 'waiting';
  for i in 1..20 loop
    insert into private.rooms (id, game, names, tokens, pids, state, meta, is_open)
    values (private.random_code(4), p_game, array[private.room_name(v_me)], array[v_token], array[v_me], p_state, p_meta, coalesce(p_open, true))
    on conflict do nothing returning * into r;
    if r.id is not null then return private.room_json(r, 0) || jsonb_build_object('token', v_token); end if;
  end loop;
  raise exception 'Не удалось создать код комнаты, попробуйте ещё раз';
end $$;

create or replace function public.room_join(p_id text, p_player text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_me text := private.require_player();
begin
  select * into r from private.rooms where id = upper(btrim(p_id)) and updated_at > now() - interval '6 hours' for update;
  if r.id is null or r.status = 'closed' then raise exception 'Комната % не найдена или уже закрыта', upper(left(btrim(coalesce(p_id, '')), 8)); end if;
  perform private.require_app(v_me, private.game_app(r.game));
  if r.pids @> array[v_me] then raise exception 'Это ваша комната — код нужен сопернику'; end if;
  if r.status <> 'waiting' or cardinality(r.tokens) >= 2 then raise exception 'В комнате уже идёт игра'; end if;
  return private.room_enter(r, v_me);
end $$;

create or replace function public.room_quick(p_game text, p_state jsonb default null, p_meta jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms; v_me text := private.require_player();
begin
  perform private.require_app(v_me, private.game_app(p_game));
  perform pg_advisory_xact_lock(hashtext('quick:' || p_game));      -- двое одновременно не разойдутся по разным комнатам
  select q.* into r from private.rooms q join private.online o on o.player_id = q.pids[1]
  where q.game = p_game and q.status = 'waiting' and q.is_open and q.created_at > now() - interval '30 minutes'
    and q.pids[1] <> v_me and private.is_online(o.seen_at)
  order by q.created_at limit 1 for update of q skip locked;
  if r.id is not null then return private.room_enter(r, v_me); end if;
  if p_state is null then return null; end if;
  return public.room_create(p_game, '', p_state, p_meta, true);
end $$;

create or replace function public.room_list(p_game text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('now', private.ms(now()), 'rooms', coalesce(jsonb_agg(
    jsonb_build_object('id', t.id, 'game', t.game, 'host', case when me.id is null then private.alias(t.pids[1]) else t.names[1] end,
      'created', private.ms(t.created_at), 'meta', t.meta) order by t.created_at desc), '[]'))
  from (select r.* from private.rooms r join private.online o on o.player_id = r.pids[1]
        where (p_game is null or r.game = p_game) and r.status = 'waiting' and r.is_open and private.can_open((select private.current_player()), private.game_app(r.game)) and r.created_at > now() - interval '30 minutes'
          and private.is_online(o.seen_at) order by r.created_at desc limit 50) t
  cross join (select private.current_player() as id) me
  where me.id is null or t.pids[1] <> me.id
$$;

create or replace function public.invite_send(p_to text, p_room text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); i private.invites;
begin
  if p_to = v_me then raise exception 'Пригласить можно только другого игрока'; end if;
  if not exists (select 1 from private.rooms where id = p_room and pids[1] = v_me and status = 'waiting') then raise exception 'Комната уже закрыта'; end if;
  if not exists (select 1 from private.online o join public.players p on p.id = o.player_id where p.id = p_to and p.status = 'active' and private.is_online(o.seen_at)) then
    raise exception 'Игрок уже вышел с сайта';
  end if;
  if not private.can_open(p_to, (select private.game_app(game) from private.rooms where id = p_room)) then raise exception 'Этому игроку эта игра не открыта'; end if;
  if (select count(*) from private.invites where from_id = v_me and created_at > now() - interval '1 minute') >= 10
     or exists (select 1 from private.invites where from_id = v_me and to_id = p_to and room_id = p_room and created_at > now() - interval '10 seconds') then
    raise exception 'Слишком часто. Подождите немного';
  end if;
  insert into private.invites (from_id, to_id, room_id) values (v_me, p_to, p_room)
  on conflict (from_id, to_id) do update set id = gen_random_uuid(), room_id = excluded.room_id, created_at = now() returning * into i;
  perform private.send('player:' || p_to, 'invite', private.invite_json(i));
  return jsonb_build_object('id', i.id);
end $$;

create or replace function private.market_me() returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_id uuid;
begin
  perform private.require_app(v_player, 'marketplace');
  select id into v_id from public.market_profiles where player_id = v_player;
  if v_id is null then
    insert into public.market_profiles (player_id, name)
    select v_player, coalesce(nullif(p.name, ''), 'Покупатель') from public.players p where p.id = v_player
    on conflict (player_id) do update set player_id = excluded.player_id returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function private.require_guest(p_token text, p_scope text) returns text
language plpgsql volatile set search_path = ''
as $$
declare v_player text; v_grant bigint; v_used timestamptz; v_scope text;
begin
  select p.id, g.id, g.used_at, g.scope into v_player, v_grant, v_used, v_scope from private.connect_tokens t
    join private.connect_grants g on g.id = t.grant_id join public.players p on p.id = g.player_id
    where t.hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and t.kind = 'a' and t.expires_at > now()
      and p.status = 'active' and extract(epoch from g.created_at) >= p.valid_iat;
  if v_player is null then raise exception 'Доступ не разрешён или отключён' using errcode = 'P0001', hint = 'AUTH_REQUIRED'; end if;
  if p_scope <> '' and not p_scope = any (string_to_array(v_scope, ' ')) then
    raise exception 'К этому разделу доступа нет. Пусть пользователь отключит KuApp в настройках коннекторов Claude, подключит заново и отметит «%»', case p_scope when 'diary' then 'Мой дневник' else 'Мой учёт' end using errcode = 'P0001', hint = 'NO_SCOPE';
  end if;
  if p_scope <> '' then perform private.require_app(v_player, p_scope); end if;               -- права называются так же, как приложения
  if v_used < now() - interval '5 minutes' then update private.connect_grants set used_at = now() where id = v_grant; end if;
  return v_player;
end $$;

create or replace function public.connect_approve(p_client text, p_name text, p_redirect text, p_challenge text, p_scope text default 'finance') returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_id bigint;
begin
  if not private.connect_target(p_redirect) then raise exception 'KuApp пускает только Claude'; end if;
  if p_scope is null or p_scope not in ('finance', 'diary', 'finance diary') then raise exception 'Отметьте, к чему дать доступ'; end if;
  perform private.require_app(v_player, a) from unnest(string_to_array(p_scope, ' ')) a;
  if coalesce(p_challenge, '') !~ '^[A-Za-z0-9_-]{43}$' or coalesce(length(p_client), 0) not between 1 and 2000 then raise exception 'Запрос неполный: начните подключение заново'; end if;
  perform pg_advisory_xact_lock(hashtext('connect:' || v_player));
  delete from private.connect_grants where player_id = v_player and opened_at is null and created_at < now() - interval '1 hour';
  delete from private.connect_grants where id in (select id from private.connect_grants where player_id = v_player order by coalesce(used_at, created_at) desc, id desc offset 9);   -- не больше десяти
  insert into private.connect_grants (player_id, name, client_id, redirect, challenge, scope)
    values (v_player, coalesce(nullif(left(btrim(p_name), 60), ''), 'Приложение'), p_client, p_redirect, p_challenge, p_scope) returning id into v_id;
  return private.connect_issue(v_id, 'c', interval '5 minutes');
end $$;

revoke all on function private.can_open(text, text), private.require_app(text, text) from public, anon, authenticated;
revoke all on function public.my_access(), public.admin_access(text, boolean, integer), public.admin_access_app(text), public.admin_access_set(jsonb) from public, anon, authenticated;
grant execute on function public.my_access() to anon, authenticated;
grant execute on function public.admin_access(text, boolean, integer), public.admin_access_app(text), public.admin_access_set(jsonb) to authenticated;
