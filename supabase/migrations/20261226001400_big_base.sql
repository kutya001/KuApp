/* Общая основа большого обновления: опыт за партии и напоминания.
 * Опыт считает только сервер: игра сообщает итог партии, размер награды и дневной предел — здесь.
 * Общий — за любую партию. Рейтинговый — только за победу над живым игроком по сети. */

alter table public.players add column rated_xp bigint not null default 0 check (rated_xp >= 0);
-- old — начислено прежними правилами; play | win | record — партия; net | net_win — по сети
alter table public.scores add column reason text not null default 'old' check (char_length(reason) <= 16);
alter table public.scores add column rated integer not null default 0 check (rated between 0 and 1000);
create index scores_player_app_time on public.scores (player_id, app_id, created_at desc);

-- Лучший результат игрока: по нему сервер узнаёт рекорд. mode — уровень или режим игры
create table private.best_scores (
  player_id text not null references public.players (id) on delete cascade,
  app_id    text not null check (char_length(app_id) <= 64),
  mode      text not null default '' check (char_length(mode) <= 40),
  score     double precision not null,
  at        timestamptz not null default now(),
  primary key (player_id, app_id, mode)
);
alter table private.best_scores enable row level security;

-- Партии, за которые опыт уже выдан: повтор запроса после обрыва сети не начислит дважды
create table private.finished_games (
  player_id text not null references public.players (id) on delete cascade,
  key       uuid not null,
  xp        integer not null,
  at        timestamptz not null default now(),
  primary key (player_id, key)
);
alter table private.finished_games enable row level security;

-- Сутки для пределов — по времени Бишкека
create function private.day_start() returns timestamptz
language sql stable set search_path = ''
as $$ select date_trunc('day', now() at time zone 'Asia/Bishkek') at time zone 'Asia/Bishkek' $$;

-- Начислить опыт. Возвращает, сколько выдано на деле: не больше 100 в день на одну игру
create function private.give_xp(p_player text, p_app text, p_reason text, p_xp integer, p_raw double precision default 0, p_rated integer default 0) returns integer
language plpgsql volatile set search_path = ''
as $$
declare v_today integer; v_xp integer;
begin
  perform 1 from public.players where id = p_player for update;                 -- две вкладки не обойдут предел
  if not found then return 0; end if;
  select coalesce(sum(xp), 0) into v_today from public.scores
  where player_id = p_player and app_id = p_app and reason <> 'old' and created_at >= private.day_start();
  v_xp := greatest(0, least(p_xp, 100 - v_today));
  insert into public.scores (player_id, app_id, raw_score, xp, reason, rated) values (p_player, p_app, p_raw, v_xp, p_reason, p_rated);
  update public.players set total_xp = total_xp + v_xp, rated_xp = rated_xp + p_rated where id = p_player;
  return v_xp;
end $$;

/* Итог партии. p_result: win | loss | draw | done (done — у игры нет победы, есть только счёт).
 * p_score — счёт партии или null; p_lower — меньше лучше (время, ходы); p_mode — уровень, у каждого свой рекорд;
 * p_key — случайный номер партии. Награда одна, самая крупная: рекорд 30, победа 20, партия 5.
 * Первый результат рекордом не считается: сравнивать не с чем. */
create function public.game_finish(p_app text, p_key uuid, p_result text default 'done', p_score double precision default null, p_lower boolean default false, p_mode text default '') returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); v_app text := left(coalesce(p_app, ''), 64); v_mode text := left(coalesce(p_mode, ''), 40);
  v_score double precision := p_score; v_old double precision; v_reason text; v_xp integer;
begin
  perform private.require_app(v_me, v_app);
  if p_key is null or p_result is null or p_result not in ('win', 'loss', 'draw', 'done') then raise exception 'Итог партии указан неверно'; end if;
  if v_score in ('NaN', 'Infinity', '-Infinity') then v_score := null; end if;
  insert into private.finished_games (player_id, key, xp) values (v_me, p_key, 0) on conflict do nothing;
  if not found then
    return (select jsonb_build_object('xp', f.xp, 'reason', 'repeat', 'total_xp', p.total_xp, 'rated_xp', p.rated_xp)
            from private.finished_games f join public.players p on p.id = f.player_id where f.player_id = v_me and f.key = p_key);
  end if;
  v_reason := case when p_result = 'win' then 'win' else 'play' end;
  if v_score is not null then
    select score into v_old from private.best_scores where player_id = v_me and app_id = v_app and mode = v_mode for update;
    if v_old is not null and ((p_lower and v_score < v_old) or (not p_lower and v_score > v_old)) then v_reason := 'record'; end if;
    if v_old is null or v_reason = 'record' then
      insert into private.best_scores as b (player_id, app_id, mode, score) values (v_me, v_app, v_mode, v_score)
      on conflict (player_id, app_id, mode) do update set score = excluded.score, at = now();
    end if;
  end if;
  v_xp := private.give_xp(v_me, v_app, v_reason, case v_reason when 'record' then 30 when 'win' then 20 else 5 end, coalesce(v_score, 0));
  update private.finished_games set xp = v_xp where player_id = v_me and key = p_key;
  delete from private.finished_games where player_id = v_me and at < now() - interval '7 days';
  return (select jsonb_build_object('xp', v_xp, 'reason', v_reason, 'total_xp', p.total_xp, 'rated_xp', p.rated_xp) from public.players p where p.id = v_me);
end $$;

-- Прежняя копия сайта присылает свой опыт. Его больше не слушаем: считаем это обычной партией
create or replace function public.submit_score(p_app_id text, p_raw_score double precision, p_xp double precision) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_player text := private.require_player(); v_raw double precision := coalesce(p_raw_score, 0); v_app text := left(coalesce(p_app_id, ''), 64);
begin
  perform private.require_app(v_player, v_app);
  if p_xp is null or not (p_xp >= 0 and p_xp <= 1000000) then raise exception 'Некорректное значение XP'; end if;
  if v_raw in ('NaN', 'Infinity', '-Infinity') then v_raw := 0; end if;
  perform private.give_xp(v_player, v_app, 'play', least(5, round(p_xp)::integer), v_raw);
  return (select jsonb_build_object('total_xp', p.total_xp) from public.players p where p.id = v_player);
end $$;

/* Засчитать партию по сети: история, победы и поражения, опыт. p_pids — места 0 и 1, p_winner: 0 | 1 | −1 (ничья).
 * Рейтинговый — победителю, и не больше трёх раз в день с одним и тем же соперником. */
create function private.count_match(p_game text, p_pids text[], p_winner integer) returns void
language plpgsql volatile set search_path = ''
as $$
declare v_app text := private.game_app(p_game); v_rated boolean := false; s integer;
begin
  perform 1 from public.players where id = any (p_pids) order by id for update;
  if p_winner in (0, 1) then
    v_rated := (select count(*) < 3 from public.matches m where m.created_at >= private.day_start() and m.winner in (0, 1)
      and case m.winner when 0 then m.p1 else m.p2 end = p_pids[p_winner + 1] and case m.winner when 0 then m.p2 else m.p1 end = p_pids[2 - p_winner]);
  end if;
  insert into public.matches (game, p1, p2, winner) values (p_game, p_pids[1], p_pids[2], p_winner);
  insert into public.game_stats as g (player_id, game, wins, losses, draws)
  select p_pids[x + 1], v_app, (p_winner = x)::integer, (p_winner = 1 - x)::integer, (p_winner = -1)::integer from generate_series(0, 1) x order by 1
  on conflict (player_id, game) do update set wins = g.wins + excluded.wins, losses = g.losses + excluded.losses, draws = g.draws + excluded.draws;
  for s in 0..1 loop
    if s = p_winner then perform private.give_xp(p_pids[s + 1], v_app, 'net_win', 25, 0, case when v_rated then 20 else 0 end);
    else perform private.give_xp(p_pids[s + 1], v_app, 'net', 5); end if;
  end loop;
end $$;

create or replace function public.room_result(p_id text, p_token uuid, p_round integer, p_winner integer) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms := private.room_lock(p_id); v_seat integer := private.room_seat(r, p_token);
begin
  if v_seat < 0 or p_winner is null or p_winner not between -1 and 1 or r.done <> p_round or r.round <> p_round or cardinality(r.pids) < 2 then return false; end if;
  if r.counted >= p_round then return true; end if;
  r.claims[v_seat + 1] := p_winner;
  if p_winner <> 1 - v_seat and r.claims[2 - v_seat] is distinct from p_winner then
    update private.rooms set claims = r.claims where id = r.id;
    return false;
  end if;
  update private.rooms set claims = r.claims, counted = p_round where id = r.id;
  perform private.count_match(r.game, r.pids, p_winner);
  return true;
end $$;

create or replace function private.profile_json(p_id text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('login', p.login, 'playerId', p.id, 'name', p.name, 'role', p.role, 'total_xp', p.total_xp, 'rated_xp', p.rated_xp, 'created_at', p.created_at)
  from public.players p where p.id = p_id
$$;

/* ── Напоминания ── */
-- Очередь общая для всех приложений; рассылает её Telegram. text — только название и срок, без содержимого записей
create table private.reminders (
  id        bigint generated always as identity primary key,
  player_id text not null references public.players (id) on delete cascade,
  app       text not null check (char_length(app) between 1 and 64),
  key       text not null check (char_length(key) between 1 and 80),
  due_at    timestamptz not null,
  text      text not null check (char_length(text) between 1 and 300),
  sent_at   timestamptz,
  unique (player_id, app, key)
);
alter table private.reminders enable row level security;
create index reminders_due on private.reminders (due_at) where sent_at is null;

-- Поставить, передвинуть или убрать (p_due = null). Отправленное снова уйдёт, только если сменилось время
create function private.remind(p_player text, p_app text, p_key text, p_due timestamptz, p_text text default '') returns void
language plpgsql volatile set search_path = ''
as $$
begin
  if p_due is null then delete from private.reminders where player_id = p_player and app = p_app and key = p_key; return; end if;
  insert into private.reminders as r (player_id, app, key, due_at, text) values (p_player, p_app, p_key, p_due, left(p_text, 300))
  on conflict (player_id, app, key) do update set text = excluded.text, due_at = excluded.due_at,
    sent_at = case when r.due_at is distinct from excluded.due_at then null else r.sent_at end;
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on function private.day_start(), private.give_xp(text, text, text, integer, double precision, integer), private.count_match(text, text[], integer),
  private.remind(text, text, text, timestamptz, text), public.game_finish(text, uuid, text, double precision, boolean, text) from public, anon, authenticated;
grant execute on function public.game_finish(text, uuid, text, double precision, boolean, text) to authenticated;
