/* Шахматы по сети. Комнаты, вход по коду, быстрая игра, приглашения и выход — общие (private.rooms, room_create, room_join, room_quick, room_leave), но партию ведёт только сервер:
 *   · ход проверяет chess_move по настоящим правилам, он же объявляет мат, пат и ничьи: приписать себе победу нельзя;
 *   · часы идут по времени базы; просрочку засчитывает chess_act('claim'), опоздавший ход не принимается;
 *   · начальное состояние, начало партии и выход разбирает сторож chess_guard; чужое состояние (room_move, room_reset) он не пропускает.
 * Правила — те же, что в apps/chess/js/rules.js (доска 0x88, белые 1…6, чёрные с минусом); сверяет tests/chess-net.test.mjs.
 * Состояние комнаты, пока ждём: ph 'wait', color — цвет хозяина (w, b, r — случайно), base — секунд на партию (0 — без часов), inc — прибавка.
 * В игре и после: ph 'play' | 'over', base, inc, white — место белых, moves — все ходы (uci), fen, rep — отпечатки позиций с последнего необратимого хода,
 *   clk — остаток [белые, чёрные] на начало хода, мс; at — когда начался ход, dl — когда выйдет время; draw, back — кто предложил ничью и просит взять ход назад, dply — когда предлагал в последний раз [место];
 *   elo — рейтинг обоих до партии, gain — как изменился; again — кто хочет реванш, left — кто вышел; win — место победителя, −1 ничья, null — партия отменена,
 *   why: mate | stale | dry | fifty | triple | agree | resign | leave | time | bare (время вышло, но у соперника один король) | gone (сутки без хода) | abort. */

create type private.chess_pos as (b integer[], s integer, c integer, ep integer, h integer, n integer);      -- доска, чей ход, рокировки, взятие на проходе, полуходы без взятий, номер хода

create function private.chess_start() returns text
language sql immutable set search_path = '' as $$ select 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' $$;
create function private.chess_sq(i integer) returns text
language sql immutable set search_path = '' as $$ select chr(97 + (i & 7)) || ((i >> 4) + 1) $$;
create function private.chess_ix(t text) returns integer
language sql immutable set search_path = '' as $$ select ascii(t) - 97 + (ascii(substr(t, 2)) - 49) * 16 $$;

create function private.chess_load(p_fen text) returns private.chess_pos
language plpgsql immutable set search_path = ''
as $$
declare p private.chess_pos; b integer[] := array_fill(0, array[128]); f text[] := string_to_array(p_fen, ' '); r integer := 7; x integer := 0; ch text; v integer;
begin
  foreach ch in array string_to_array(f[1], null) loop
    if ch = '/' then r := r - 1; x := 0;
    elsif ch between '1' and '8' then x := x + ch::integer;
    else v := position(lower(ch) in 'pnbrqk'); b[r * 16 + x + 1] := case when ch = lower(ch) then -v else v end; x := x + 1; end if;
  end loop;
  p.b := b; p.s := case f[2] when 'b' then -1 else 1 end; p.ep := case f[4] when '-' then -1 else private.chess_ix(f[4]) end; p.h := f[5]::integer; p.n := f[6]::integer;
  p.c := (strpos(f[3], 'K') > 0)::integer + 2 * (strpos(f[3], 'Q') > 0)::integer + 4 * (strpos(f[3], 'k') > 0)::integer + 8 * (strpos(f[3], 'q') > 0)::integer;
  return p;
end $$;
create function private.chess_fen(p private.chess_pos) returns text
language plpgsql immutable set search_path = ''
as $$
declare b integer[] := p.b; o text := ''; e integer; v integer; w text;
begin
  for r in reverse 7..0 loop
    e := 0;
    for x in 0..7 loop
      v := b[r * 16 + x + 1];
      if v = 0 then e := e + 1; continue; end if;
      if e > 0 then o := o || e; e := 0; end if;
      w := substr('pnbrqk', abs(v), 1); o := o || case when v > 0 then upper(w) else w end;
    end loop;
    if e > 0 then o := o || e; end if; if r > 0 then o := o || '/'; end if;
  end loop;
  return o || case when p.s > 0 then ' w ' else ' b ' end || coalesce(nullif(case when p.c & 1 > 0 then 'K' else '' end || case when p.c & 2 > 0 then 'Q' else '' end || case when p.c & 4 > 0 then 'k' else '' end || case when p.c & 8 > 0 then 'q' else '' end, ''), '-')
    || ' ' || case when p.ep < 0 then '-' else private.chess_sq(p.ep) end || ' ' || p.h || ' ' || p.n;
end $$;

-- Бьёт ли сторона s клетку i. Клеток за краем (i & 136) не бывает: их отсекаем до обращения к доске
create function private.chess_hit(b integer[], i integer, s integer) returns boolean
language plpgsql immutable set search_path = ''
as $$
declare j integer; g integer; v integer; k integer := 0;
begin
  j := i - 17 * s; if j & 136 = 0 and b[j + 1] = s then return true; end if;
  j := i - 15 * s; if j & 136 = 0 and b[j + 1] = s then return true; end if;
  foreach g in array '{33,31,18,14,-33,-31,-18,-14}'::integer[] loop j := i + g; if j & 136 = 0 and b[j + 1] = s * 2 then return true; end if; end loop;
  foreach g in array '{17,15,-17,-15,16,1,-16,-1}'::integer[] loop
    k := k + 1; j := i + g; continue when j & 136 <> 0;
    if b[j + 1] = s * 6 then return true; end if;
    while j & 136 = 0 and b[j + 1] = 0 loop j := j + g; end loop;
    if j & 136 = 0 then v := b[j + 1] * s; if v = 5 or v = (case when k < 5 then 3 else 4 end) then return true; end if; end if;
  end loop;
  return false;
end $$;
create function private.chess_check(p private.chess_pos) returns boolean
language sql immutable set search_path = '' as $$ select private.chess_hit(p.b, array_position(p.b, 6 * p.s) - 1, -p.s) $$;

-- Доска после хода, без остального
create function private.chess_after(b integer[], f integer, t integer, pr integer, ep integer) returns integer[]
language plpgsql immutable set search_path = ''
as $$
declare v integer := b[f + 1]; s integer := sign(b[f + 1]);
begin
  if abs(v) = 1 and t = ep then b[t - 16 * s + 1] := 0; end if;
  b[f + 1] := 0; b[t + 1] := case when pr > 0 then s * pr else v end;
  if abs(v) = 6 and t - f = 2 then b[t + 2] := 0; b[t] := s * 4; elsif abs(v) = 6 and t - f = -2 then b[t - 1] := 0; b[t + 2] := s * 4; end if;
  return b;
end $$;
create function private.chess_make(p private.chess_pos, m text) returns private.chess_pos
language plpgsql immutable set search_path = ''
as $$
declare f integer := private.chess_ix(m); t integer := private.chess_ix(substr(m, 3)); v integer := p.b[f + 1]; x boolean := p.b[t + 1] <> 0; s integer := p.s; q integer;
begin
  p.b := private.chess_after(p.b, f, t, position(substr(m, 5) in 'pnbrqk') * (length(m) = 5)::integer, p.ep); p.ep := -1;
  if abs(v) = 1 and abs(t - f) = 32 then
    q := t - s; if q & 136 = 0 and p.b[t + 2] = -s or (t - 1) & 136 = 0 and p.b[t] = -s then p.ep := t - 16 * s; end if;      -- взятие на проходе помним, только если рядом есть чужая пешка
  end if;
  foreach q in array array[f, t] loop p.c := p.c & case q when 0 then 13 when 4 then 12 when 7 then 14 when 112 then 7 when 116 then 3 when 119 then 11 else 15 end; end loop;
  p.h := case when x or abs(v) = 1 then 0 else p.h + 1 end; if s < 0 then p.n := p.n + 1; end if; p.s := -s;
  return p;
end $$;

/* Разрешённые ходы. p_from — только с этой клетки, p_one — хватит первого найденного. */
create function private.chess_moves(p private.chess_pos, p_from integer default null, p_one boolean default false) returns text[]
language plpgsql immutable set search_path = ''
as $$
declare b integer[] := p.b; s integer := p.s; v_king integer := array_position(p.b, 6 * p.s) - 1; o text[] := '{}'; v integer; i integer; j integer; g integer; d integer[]; t integer[]; w integer; c integer; k integer;
begin
  for i in select x from generate_series(coalesce(p_from, 0), coalesce(p_from, 119)) x where x & 136 = 0 and b[x + 1] * s > 0 loop
    v := b[i + 1] * s; t := '{}';
    if v = 1 then
      j := i + 16 * s;
      if j & 136 = 0 and b[j + 1] = 0 then t := t || j; if i >> 4 = (case when s > 0 then 1 else 6 end) and b[j + 16 * s + 1] = 0 then t := t || j + 16 * s; end if; end if;
      foreach g in array '{-1,1}'::integer[] loop k := j + g; if k & 136 = 0 and (b[k + 1] * s < 0 or k = p.ep) then t := t || k; end if; end loop;
    else
      d := case v when 2 then '{33,31,18,14,-33,-31,-18,-14}'::integer[] when 3 then '{17,15,-17,-15}'::integer[] when 4 then '{16,1,-16,-1}'::integer[] else '{17,15,-17,-15,16,1,-16,-1}'::integer[] end;
      foreach g in array d loop
        j := i + g;
        while j & 136 = 0 loop
          w := b[j + 1] * s; exit when w > 0; t := t || j; exit when w < 0 or v in (2, 6); j := j + g;
        end loop;
      end loop;
      if v = 6 then
        c := case when s > 0 then p.c else p.c >> 2 end;
        if c & 3 > 0 and not private.chess_hit(b, i, -s) then
          if c & 1 > 0 and b[i + 2] = 0 and b[i + 3] = 0 and not private.chess_hit(b, i + 1, -s) then t := t || i + 2; end if;
          if c & 2 > 0 and b[i] = 0 and b[i - 1] = 0 and b[i - 2] = 0 and not private.chess_hit(b, i - 1, -s) then t := t || i - 2; end if;
        end if;
      end if;
    end if;
    foreach j in array t loop
      continue when private.chess_hit(private.chess_after(b, i, j, 0, p.ep), case when v = 6 then j else v_king end, -s);
      if v = 1 and j >> 4 in (0, 7) then o := o || array(select private.chess_sq(i) || private.chess_sq(j) || x from unnest('{q,r,b,n}'::text[]) x); else o := o || (private.chess_sq(i) || private.chess_sq(j)); end if;
      if p_one then return o; end if;
    end loop;
  end loop;
  return o;
end $$;

-- Отпечаток позиции для повторений: взятие на проходе важно, только если оно и правда возможно
create function private.chess_key(p private.chess_pos) returns text
language plpgsql immutable set search_path = ''
as $$
declare v_ep boolean := false; i integer; k integer;
begin
  if p.ep >= 0 then foreach k in array array[p.ep - 17 * p.s, p.ep - 15 * p.s] loop i := k; if i & 136 = 0 and p.b[i + 1] = p.s and private.chess_sq(i) || private.chess_sq(p.ep) = any (private.chess_moves(p, i)) then v_ep := true; end if; end loop; end if;
  return substr(md5(array_to_string(p.b, ',') || '|' || p.s || '|' || p.c || '|' || case when v_ep then p.ep else -1 end), 1, 12);
end $$;
-- Для мата не хватит фигур ни у кого
create function private.chess_dry(b integer[]) returns boolean
language sql immutable set search_path = ''
as $$
  select count(*) filter (where v in (1, 4, 5)) = 0 and (count(*) filter (where v in (2, 3)) <= 1 or count(*) filter (where v = 2) = 0 and count(distinct ((i - 1) / 16 + (i - 1) % 16) % 2) filter (where v = 3) = 1)
  from (select abs(x) as v, i from unnest(b) with ordinality u (x, i) where x <> 0) t
$$;
/* Добавить ход к партии. Ход уже проверен. */
create function private.chess_step(s jsonb, m text) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare p private.chess_pos := private.chess_make(private.chess_load(s ->> 'fen'), m); k jsonb := to_jsonb(private.chess_key(p));
begin
  return s || jsonb_build_object('fen', private.chess_fen(p), 'moves', (s -> 'moves') || to_jsonb(m), 'rep', case when p.h = 0 then jsonb_build_array(k) else (s -> 'rep') || k end);
end $$;
-- Чем кончилась партия после последнего хода; '' — продолжается
create function private.chess_done(s jsonb) returns text
language plpgsql immutable set search_path = ''
as $$
declare p private.chess_pos := private.chess_load(s ->> 'fen');
begin
  if cardinality(private.chess_moves(p, null, true)) = 0 then return case when private.chess_check(p) then 'mate' else 'stale' end; end if;
  if private.chess_dry(p.b) then return 'dry'; end if; if p.h >= 100 then return 'fifty'; end if;
  return case when (select count(*) >= 3 from jsonb_array_elements(s -> 'rep') x where x = s -> 'rep' -> -1) then 'triple' else '' end;
end $$;

/* ── Рейтинг: у каждой игры в game_stats, пока только у шахмат. Начало — 1200 ── */
alter table public.game_stats add column elo integer check (elo between 100 and 4000);
create index game_stats_elo_idx on public.game_stats (game, elo desc) where elo is not null;
create function private.chess_elo(p_player text) returns integer
language sql stable set search_path = '' as $$ select coalesce((select elo from public.game_stats where player_id = p_player and game = 'chess'), 1200) $$;

/* Партия окончена: итог, опыт и рейтинг по разу. p_win — место победителя, −1 ничья, null — отменена и нигде не считается. */
create function private.chess_over(r private.rooms, s jsonb, p_win integer, p_why text) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare e integer[]; g integer[]; v_k integer; v_games integer; v_exp double precision;
begin
  s := s || jsonb_build_object('ph', 'over', 'win', p_win, 'why', p_why, 'dl', null, 'draw', null, 'back', null, 'again', '[false,false]'::jsonb);
  if p_win is null or r.counted >= r.round or (select count(*) from public.players where id = any (r.pids)) < 2 then return s; end if;      -- соперник удалил аккаунт — засчитывать некому
  perform private.count_match(r.game, r.pids, p_win);
  e := array[private.chess_elo(r.pids[1]), private.chess_elo(r.pids[2])]; g := '{0,0}';      -- игроки уже заблокированы в count_match: две партии сразу не разойдутся
  for x in 0..1 loop
    select wins + losses + draws into v_games from public.game_stats where player_id = r.pids[x + 1] and game = 'chess';
    v_k := case when v_games <= 20 then 40 else 20 end; v_exp := 1 / (1 + power(10, (e[2 - x] - e[x + 1]) / 400.0));
    g[x + 1] := greatest(100, least(4000, e[x + 1] + round(v_k * (case p_win when x then 1 when -1 then 0.5 else 0 end - v_exp))::integer)) - e[x + 1];
    update public.game_stats set elo = e[x + 1] + g[x + 1] where player_id = r.pids[x + 1] and game = 'chess';
  end loop;
  return s || jsonb_build_object('elo', to_jsonb(e), 'gain', to_jsonb(g));
end $$;

/* Начать партию: p_white — место белых. На первый ход каждому даётся минута, часы ещё стоят. */
create function private.chess_begin(r private.rooms, p_white integer) returns jsonb
language sql volatile set search_path = ''
as $$
  select jsonb_build_object('ph', 'play', 'base', r.meta -> 'base', 'inc', r.meta -> 'inc', 'white', p_white, 'moves', '[]'::jsonb, 'fen', private.chess_start(), 'rep', jsonb_build_array(private.chess_key(private.chess_load(private.chess_start()))),
    'clk', to_jsonb(array_fill((r.meta ->> 'base')::integer * 1000, array[2])), 'at', t, 'dl', t + case when r.meta -> 'base' = '0' then 86400000 else 60000 end, 'draw', null, 'back', null, 'dply', '[-9,-9]'::jsonb,
    'elo', jsonb_build_array(private.chess_elo(r.pids[1]), private.chess_elo(r.pids[2])), 'left', '[false,false]'::jsonb, 'again', '[false,false]'::jsonb)
  from (select private.ms(clock_timestamp()) as t) q
$$;
-- До какой отметки живёт комната: общие функции забывают её через 6 часов, а партия без часов ждёт двое суток (сутки на ход и сутки, чтобы засчитать молчание)
create function private.chess_keep(s jsonb) returns timestamptz
language sql stable set search_path = '' as $$ select now() + case when s ->> 'ph' = 'play' and s -> 'base' = '0' then interval '42 hours' else interval '0' end $$;

create function private.chess_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare m jsonb; s jsonb; v integer; v_color text; v_base integer; v_inc integer;
begin
  if tg_op = 'INSERT' then
    if new.game <> 'chess' then raise exception 'Нет такой игры'; end if;      -- «chess2» считался бы той же игрой, но без проверок
    m := case when jsonb_typeof(new.meta) = 'object' then new.meta else '{}' end;
    v_color := case when m ->> 'color' in ('w', 'b') then m ->> 'color' else 'r' end; v_base := case when m ->> 'base' in ('180', '300', '600', '900', '1800') then (m ->> 'base')::integer else 0 end;
    v_inc := case when v_base > 0 and m ->> 'inc' in ('2', '3', '5', '10') then (m ->> 'inc')::integer else 0 end;
    new.meta := jsonb_build_object('color', v_color, 'base', v_base, 'inc', v_inc, 'label',
      case when v_base = 0 then 'без часов' else v_base / 60 || ' мин' || case when v_inc > 0 then ' + ' || v_inc || ' с' else '' end end || case v_color when 'w' then ', вам чёрные' when 'b' then ', вам белые' else '' end);
    new.state := jsonb_build_object('ph', 'wait', 'color', v_color, 'base', v_base, 'inc', v_inc); new.turn := 0; return new;
  end if;
  if current_setting('kuapp.chess', true) = 'on' then return new; end if;
  s := old.state;
  if old.status = 'waiting' and new.status = 'playing' and cardinality(new.pids) = 2 then      -- вошёл соперник: общий room_enter
    v := case old.meta ->> 'color' when 'w' then 0 when 'b' then 1 else floor(random() * 2)::integer end;
    new.state := private.chess_begin(new, v); new.turn := v; new.updated_at := private.chess_keep(new.state); return new;
  end if;
  if new.status = 'closed' and old.status = 'playing' and new.left_by >= 0 then      -- вышел посреди партии — поражение
    v := new.left_by; s := jsonb_set(s, array['left', v::text], 'true');
    new.state := case when jsonb_array_length(s -> 'moves') < 2 then private.chess_over(old, s, null, 'abort') else private.chess_over(old, s, 1 - v, 'leave') end;
    new.status := 'finished'; new.left_by := -1; new.done := old.round; new.counted := old.round; return new;
  end if;
  if new.state is distinct from s or new.round <> old.round or new.turn <> old.turn or new.last_move is distinct from old.last_move or new.done <> old.done or new.counted <> old.counted or new.meta is distinct from old.meta
    or new.pids <> old.pids or new.tokens <> old.tokens or new.status <> old.status and new.status <> 'closed' then raise exception 'В шахматах партию ведёт сервер'; end if;
  return new;
end $$;
create trigger chess_guard_new before insert on private.rooms for each row when (new.game like 'chess%') execute function private.chess_guard();
create trigger chess_guard_set before update on private.rooms for each row when (old.game = 'chess') execute function private.chess_guard();

create function private.chess_me() returns text
language plpgsql stable set search_path = ''
as $$ declare v_me text := private.require_player(); begin perform private.require_app(v_me, 'chess'); return v_me; end $$;
create function private.chess_seat(r private.rooms, p_token uuid) returns integer
language plpgsql stable set search_path = ''
as $$
declare v integer := private.room_seat(r, p_token);
begin
  if r.game <> 'chess' or v < 0 or r.pids[v + 1] is distinct from private.current_player() then raise exception 'Вы не участник этой комнаты'; end if;
  return v;
end $$;
-- Записать новое состояние и разослать. Чей ход, видно по позиции
create function private.chess_put(r private.rooms, s jsonb, p_last jsonb) returns private.rooms
language plpgsql volatile set search_path = ''
as $$
declare v_over boolean := s ->> 'ph' = 'over'; w integer := (s ->> 'white')::integer;
begin
  perform set_config('kuapp.chess', 'on', true);
  update private.rooms set state = s, turn = case when jsonb_array_length(s -> 'moves') % 2 = 0 then w else 1 - w end, last_move = p_last, ver = ver + 1, updated_at = private.chess_keep(s),
    status = case when v_over then 'finished' else 'playing' end, done = case when v_over then round else done end, counted = case when v_over then round else counted end
  where id = r.id returning * into r;
  perform set_config('kuapp.chess', '', true);
  perform private.room_notify(r);
  return r;
end $$;
/* Время ходящего вышло. Меньше двух ходов — партия не состоялась; у соперника один король — выиграть он не мог, ничья. */
create function private.chess_late(r private.rooms) returns private.rooms
language plpgsql volatile set search_path = ''
as $$
declare s jsonb := r.state; p private.chess_pos := private.chess_load(s ->> 'fen'); v_ply integer := jsonb_array_length(s -> 'moves'); x integer := v_ply % 2;
begin
  if s -> 'base' <> '0' and v_ply > 1 then s := jsonb_set(s, array['clk', x::text], '0'); end if;
  s := case when v_ply < 2 then private.chess_over(r, s, null, 'abort')
    when s -> 'base' = '0' then private.chess_over(r, s, 1 - r.turn, 'gone')
    when not exists (select 1 from unnest(p.b) v where v * -p.s between 1 and 5) then private.chess_over(r, s, -1, 'bare')
    else private.chess_over(r, s, 1 - r.turn, 'time') end;
  return private.chess_put(r, s, r.last_move);
end $$;

/* Ход. p_ply — сколько ходов уже сделано на экране игрока. Тот же ход второй раз (ответ потерялся) вернёт комнату без ошибки; партия ушла вперёд — вернёт с пометкой stale. */
create function public.chess_move(p_id text, p_token uuid, p_round integer, p_ply integer, p_move text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.chess_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.chess_seat(r, p_token); s jsonb := r.state; v_ply integer; x integer; v_now bigint := private.ms(clock_timestamp()); v_left bigint; v_end text;
begin
  if p_move is null or p_move !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' then raise exception 'Непонятный ход'; end if;
  if r.status = 'waiting' then raise exception 'Соперник ещё не пришёл'; end if;
  v_ply := jsonb_array_length(s -> 'moves');
  if p_round is distinct from r.round or p_ply is distinct from v_ply then
    return private.room_json(r, v_seat) || case when p_round = r.round and p_ply >= 0 and p_ply < v_ply and s -> 'moves' ->> p_ply = p_move and (p_ply % 2 = 0) = (v_seat = (s ->> 'white')::integer) then '{}' else '{"stale":true}'::jsonb end;
  end if;
  if r.status <> 'playing' then return private.room_json(r, v_seat) || '{"stale":true}'; end if;
  if r.turn <> v_seat then raise exception 'Сейчас не ваш ход'; end if;
  if v_now >= (s ->> 'dl')::bigint then return private.room_json(private.chess_late(r), v_seat) || '{"late":true}'; end if;
  if not p_move = any (private.chess_moves(private.chess_load(s ->> 'fen'), private.chess_ix(p_move))) then raise exception 'Так пойти нельзя'; end if;
  x := v_ply % 2; v_left := (s -> 'clk' ->> x)::bigint;
  if s -> 'base' <> '0' and v_ply > 1 then v_left := v_left - greatest(0, v_now - (s ->> 'at')::bigint) + (s ->> 'inc')::bigint * 1000; end if;
  s := private.chess_step(s, p_move);
  s := s || jsonb_build_object('clk', jsonb_set(s -> 'clk', array[x::text], to_jsonb(v_left)), 'back', null, 'draw', case when (s ->> 'draw')::integer = v_seat then s -> 'draw' end, 'at', v_now,      -- ответный ход — отказ от ничьей
    'dl', v_now + case when s -> 'base' = '0' then 86400000 when v_ply < 1 then 60000 else (s -> 'clk' ->> 1 - x)::bigint end);
  v_end := private.chess_done(s);
  if v_end <> '' then s := private.chess_over(r, s, case v_end when 'mate' then v_seat else -1 end, v_end); end if;
  return private.room_json(private.chess_put(r, s, jsonb_build_object('by', v_seat, 'move', p_move, 'at', v_now)), v_seat);
end $$;

/* Остальное: resign — сдаться; draw — предложить ничью или согласиться, nodraw — отказать; back — попросить взять ход назад или разрешить, noback — отказать (свою просьбу — забрать);
 * again — реванш, claim — время соперника вышло. Опоздавшее действие ничего не меняет и возвращает комнату. */
create function public.chess_act(p_id text, p_token uuid, p_round integer, p_act text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.chess_me(); r private.rooms := private.room_lock(p_id); v_seat integer := private.chess_seat(r, p_token); s jsonb := r.state; v_ply integer; v_keep integer; v_offer text; m text; v_now bigint := private.ms(clock_timestamp());
begin
  if p_act is null or p_act not in ('resign', 'draw', 'nodraw', 'back', 'noback', 'again', 'claim') then raise exception 'Неизвестное действие'; end if;
  if r.status = 'waiting' then raise exception 'Соперник ещё не пришёл'; end if;
  if p_act = 'again' then
    if r.status = 'closed' or (s -> 'left' ->> 1 - v_seat)::boolean then raise exception 'Соперник вышел'; end if;
    if r.status <> 'finished' or p_round is distinct from r.round or (s -> 'again' ->> v_seat)::boolean then return private.room_json(r, v_seat); end if;
    if not (s -> 'again' ->> 1 - v_seat)::boolean then return private.room_json(private.chess_put(r, jsonb_set(s, array['again', v_seat::text], 'true'), r.last_move), v_seat); end if;
    s := private.chess_begin(r, 1 - (s ->> 'white')::integer);
    perform set_config('kuapp.chess', 'on', true); update private.rooms set round = round + 1, claims = '{null,null}' where id = r.id returning * into r; perform set_config('kuapp.chess', '', true);
    return private.room_json(private.chess_put(r, s, null), v_seat);
  end if;
  if r.status <> 'playing' or p_round is distinct from r.round then return private.room_json(r, v_seat); end if;
  if v_now >= (s ->> 'dl')::bigint then return private.room_json(private.chess_late(r), v_seat); end if;      -- время вышло раньше любого действия
  if p_act = 'claim' then return private.room_json(r, v_seat); end if;
  v_ply := jsonb_array_length(s -> 'moves');
  if p_act = 'resign' then s := case when v_ply < 2 then private.chess_over(r, s, null, 'abort') else private.chess_over(r, s, 1 - v_seat, 'resign') end;
  elsif p_act = 'draw' then
    if (s ->> 'draw')::integer = 1 - v_seat then s := private.chess_over(r, s, -1, 'agree');
    elsif (s ->> 'draw')::integer = v_seat then return private.room_json(r, v_seat);
    else
      if v_ply < 2 then raise exception 'Ничью можно предложить после первых ходов'; end if;
      if v_ply < (s -> 'dply' ->> v_seat)::integer + 5 then raise exception 'Вы недавно предлагали ничью. Предложите через несколько ходов'; end if;
      s := s || jsonb_build_object('draw', v_seat, 'dply', jsonb_set(s -> 'dply', array[v_seat::text], to_jsonb(v_ply)));
    end if;
  elsif p_act = 'back' then
    if s -> 'base' <> '0' then raise exception 'В партии с часами ходы назад не берут'; end if;
    v_offer := s ->> 'back';
    if v_offer::integer = 1 - v_seat then      -- снимаем ходы, пока очередь не вернётся к просившему
      v_keep := v_ply - case when r.turn = v_seat then 1 else 2 end;
      s := s || jsonb_build_object('fen', private.chess_start(), 'rep', jsonb_build_array(private.chess_key(private.chess_load(private.chess_start()))), 'was', s -> 'moves', 'moves', '[]'::jsonb, 'back', null, 'draw', null, 'at', v_now, 'dl', v_now + 86400000);
      for m in select e from jsonb_array_elements_text(s -> 'was') with ordinality q (e, i) where i <= v_keep order by i loop s := private.chess_step(s, m); end loop;
      s := s - 'was' || jsonb_build_object('dply', jsonb_build_array(least((s -> 'dply' ->> 0)::integer, v_keep), least((s -> 'dply' ->> 1)::integer, v_keep)));
      return private.room_json(private.chess_put(r, s, null), v_seat);
    elsif v_offer is not null then return private.room_json(r, v_seat); end if;
    if v_ply < (case when r.turn = v_seat then 2 else 1 end) then raise exception 'Вы ещё не ходили'; end if;
    s := s || jsonb_build_object('back', v_seat);
  else
    v_offer := case p_act when 'nodraw' then 'draw' else 'back' end; if s ->> v_offer is null then return private.room_json(r, v_seat); end if;
    s := s || jsonb_build_object(v_offer, null);
  end if;
  return private.room_json(private.chess_put(r, s, r.last_move), v_seat);
end $$;

/* Мои незаконченные партии: свежие сверху. Вернуться в партию — room_back(код). */
create function public.chess_mine() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.chess_me();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.names[2 - t.seat], 'white', (t.state ->> 'white')::integer = t.seat, 'mine', t.turn = t.seat, 'ply', jsonb_array_length(t.state -> 'moves'),
      'base', t.state -> 'base', 'inc', t.state -> 'inc', 'dl', t.state -> 'dl', 'now', private.ms(now())) order by t.turn = t.seat desc, t.updated_at desc), '[]')
    from (select q.*, array_position(q.pids, v_me) - 1 as seat from private.rooms q where q.pids @> array[v_me] and q.game = 'chess' and q.status = 'playing' and q.updated_at > now() - interval '6 hours'
      and (q.state -> 'base' = '0' or (q.state ->> 'dl')::bigint > private.ms(now()) - 600000) order by q.updated_at desc limit 20) t);
end $$;

/* Рейтинг шахмат: мой, место и первые 50. */
create function public.chess_rating() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.chess_me();
begin
  return jsonb_build_object('me', (select jsonb_build_object('elo', private.chess_elo(v_me), 'wins', coalesce(max(g.wins), 0), 'losses', coalesce(max(g.losses), 0), 'draws', coalesce(max(g.draws), 0),
      'place', (select case when max(g.elo) is not null then 1 + count(*) end from public.game_stats o join public.players p on p.id = o.player_id and p.status = 'active' where o.game = 'chess' and o.elo > max(g.elo)))
    from public.game_stats g where g.player_id = v_me and g.game = 'chess'),
    'top', (select coalesce(jsonb_agg(jsonb_build_object('name', private.public_name(t.id, t.name, true), 'elo', t.elo, 'games', t.n, 'is_me', t.id = v_me) order by t.elo desc, t.id), '[]')
      from (select p.id, p.name, g.elo, g.wins + g.losses + g.draws as n from public.game_stats g join public.players p on p.id = g.player_id and p.status = 'active' where g.game = 'chess' and g.elo is not null order by g.elo desc, p.id limit 50) t));
end $$;

-- Партию видят только её участники: код из четырёх знаков можно подобрать
create or replace function public.room_get(p_id text, p_ver integer default null, p_token uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare r private.rooms;
begin
  select * into r from private.rooms where id = upper(btrim(p_id)) and updated_at > now() - interval '6 hours';
  if r.id is null then raise exception 'Комната не найдена или истекла'; end if;
  if r.game = 'chess' and private.room_seat(r, p_token) < 0 then raise exception 'Вы не участник этой комнаты'; end if;
  if p_ver = r.ver then
    return jsonb_build_object('unchanged', true, 'ver', r.ver, 'status', r.status, 'now', private.ms(now()));
  end if;
  return private.room_json(r, private.room_seat(r, p_token));
end $$;

-- Название для приглашений в Telegram
create or replace function private.tg_title(p_app text) returns text
language sql immutable set search_path = ''
as $$ select case p_app when 'diary' then 'Мой дневник' when 'finance' then 'Мой учёт' when 'tictac' then 'Крестики-нолики' when 'reversi' then 'Реверси' when 'billiard' then 'Русский бильярд'
  when 'sudoku' then 'Судоку' when 'wallrush' then 'Wall Rush' when 'battleship' then 'Морской бой' when 'net' then 'Игры по сети'
  when 'flapball' then 'Флаппи мячик' when 'onefill' then 'Заполнять блоки' when 'sand' then 'Сыпучий песок' when 'tower' then 'Башня' when 'escape' then 'Побег'
  when 'colorfill' then 'Многоцветное заполнение' when 'ballrun' then 'Бег шара' when 'arrows' then 'Указатели' when 'helix' then 'Прыгучий мячик' when 'paintmaze' then 'Закрась лабиринт'
  when 'woodblock' then 'Деревянные блоки' when 'checkers' then 'Шашки' when 'dots' then 'Точки и коробочки' when 'durak' then 'Дурак' when 'dictionary' then 'Студия языка' when 'spider' then 'Паук' when 'company' then 'Учёт компаний' when 'chess' then 'Шахматы' else 'KuApp' end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.proname like 'chess\_%' loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
  end loop;
end $$;
revoke all on type private.chess_pos from public;
grant execute on function public.chess_move(text, uuid, integer, integer, text), public.chess_act(text, uuid, integer, text), public.chess_mine(), public.chess_rating() to authenticated;
