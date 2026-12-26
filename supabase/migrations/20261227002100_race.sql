-- Гонка по сети: оба играют в одно и то же задание одновременно, сервер сводит счёт и следит за временем.
-- Состояние комнаты: { kind: 'race', seed, secs — сколько длится, goal — счёт, на котором гонка кончается сразу (0 — нет),
--                      r: [{ s — счёт, d — закончил, ok — на месте }, {…}], dl — когда конец, мс; win — победитель: 0, 1 или −1 }
create function public.room_race(p_id text, p_token uuid, p_round integer, p_score integer default 0, p_done boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.rooms := private.room_lock(p_id); v_seat integer := private.room_seat(r, p_token); s jsonb := r.state; me jsonb; foe jsonb; v_now bigint := private.ms(clock_timestamp());
  v_goal integer; v_late boolean; v_win integer; a integer; b integer;
begin
  if v_seat < 0 then raise exception 'Вы не участник этой комнаты'; end if;
  if s ->> 'kind' is distinct from 'race' or jsonb_typeof(s -> 'r') is distinct from 'array' or jsonb_array_length(s -> 'r') <> 2 then raise exception 'В этой комнате не гонка'; end if;
  if r.status <> 'playing' or r.round <> p_round or s ? 'win' then return private.room_json(r, v_seat); end if;
  v_goal := greatest(0, coalesce((s ->> 'goal')::integer, 0)); v_late := s ? 'dl' and v_now > (s ->> 'dl')::bigint + 1500;
  me := s -> 'r' -> v_seat; foe := s -> 'r' -> (1 - v_seat);
  -- после конца времени и после «закончил» счёт уже не растёт
  if not v_late and not coalesce((me ->> 'd')::boolean, false) then
    a := greatest(coalesce((me ->> 's')::integer, 0), least(greatest(coalesce(p_score, 0), 0), 100000000));
    me := jsonb_build_object('ok', true, 's', a, 'd', coalesce(p_done, false));
  end if;
  a := (me ->> 's')::integer; b := coalesce((foe ->> 's')::integer, 0);
  if v_late then me := me || '{"d":true}'; foe := foe || '{"d":true}'; end if;
  if not s ? 'dl' and coalesce((foe ->> 'ok')::boolean, false) then      -- оба на месте: три секунды отсчёта и поехали
    s := s || jsonb_build_object('dl', v_now + 3000 + 1000 * least(600, greatest(20, coalesce((s ->> 'secs')::integer, 90))));
  end if;
  v_win := case when v_goal > 0 and a >= v_goal then v_seat
    when (me ->> 'd')::boolean and coalesce((foe ->> 'd')::boolean, false) then case when a > b then v_seat when a < b then 1 - v_seat else -1 end
    when (me ->> 'd')::boolean and b > a then 1 - v_seat
    when coalesce((foe ->> 'd')::boolean, false) and a > b then v_seat end;
  s := s || jsonb_build_object('r', case when v_seat = 0 then jsonb_build_array(me, foe) else jsonb_build_array(foe, me) end);
  if v_win is not null then s := s || jsonb_build_object('win', v_win); end if;
  update private.rooms set state = s, status = case when v_win is null then status else 'finished' end, done = case when v_win is null then done else round end,
    ver = ver + 1, updated_at = now() where id = r.id returning * into r;
  perform private.room_notify(r);
  return private.room_json(r, v_seat);
end $$;
revoke all on function public.room_race(text, uuid, integer, integer, boolean) from public, anon;
grant execute on function public.room_race(text, uuid, integer, integer, boolean) to authenticated;

-- Названия игр по сети для приглашений в Telegram
create or replace function private.tg_title(p_app text) returns text
language sql immutable set search_path = ''
as $$ select case p_app when 'diary' then 'Мой дневник' when 'finance' then 'Мой учёт' when 'tictac' then 'Крестики-нолики' when 'reversi' then 'Реверси' when 'billiard' then 'Русский бильярд'
  when 'sudoku' then 'Судоку' when 'wallrush' then 'Wall Rush' when 'battleship' then 'Морской бой' when 'net' then 'Игры по сети'
  when 'flapball' then 'Флаппи мячик' when 'onefill' then 'Заполнять блоки' when 'sand' then 'Сыпучий песок' when 'tower' then 'Башня' when 'escape' then 'Побег'
  when 'colorfill' then 'Многоцветное заполнение' when 'ballrun' then 'Бег шара' when 'arrows' then 'Указатели' when 'helix' then 'Прыгучий мячик' when 'paintmaze' then 'Закрась лабиринт'
  when 'woodblock' then 'Деревянные блоки' when 'checkers' then 'Шашки' when 'dots' then 'Точки и коробочки' else 'KuApp' end $$;
