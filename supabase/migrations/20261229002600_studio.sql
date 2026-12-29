/* «Студия языка»: напоминание позаниматься (по желанию, раз в день, через Telegram) и замечания к заданиям.
 * Сами занятия хранятся в сохранениях игрока (player_saves), сюда не попадают. Время — бишкекское, как и у остальных напоминаний. */

create table private.lang_remind (
  player_id text primary key references public.players (id) on delete cascade on update cascade,
  at time not null,
  miss integer not null default 0            -- сколько напоминаний подряд осталось без занятия
);
alter table private.lang_remind enable row level security;

create table private.lang_reports (
  id bigint generated always as identity primary key,
  player_id text not null references public.players (id) on delete cascade on update cascade,
  item text not null, note text not null default '', at timestamptz not null default now(),
  unique (player_id, item)
);
alter table private.lang_reports enable row level security;

-- Ближайшее такое время: сегодня, если оно впереди и p_today, иначе завтра
create function private.lang_when(p_at time, p_today boolean) returns timestamptz
language sql stable set search_path = ''
as $$
  select case when p_today and d > now() then d else d + interval '1 day' end
  from (select (((now() at time zone 'Asia/Bishkek')::date + p_at) at time zone 'Asia/Bishkek') d) x
$$;
create function private.lang_text(p_miss integer) returns text
language sql immutable set search_path = ''
as $$ select case when p_miss <= 0 then 'Пора позаниматься. Хватит и трёх минут' when p_miss < 4 then 'Сегодня можно коротко: повторить слова, три минуты'
  else 'Больше не напоминаю, чтобы не надоедать. Урок ждёт, а прогресс на месте' end $$;

-- Время напоминания: 'ЧЧ:ММ', пустая строка — выключить, null — только узнать. Без привязанного Telegram включить нельзя
create function public.lang_remind(p_at text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); v_at time; v_ok boolean := exists (select 1 from private.tg_links l where l.player_id = v_me and l.active);
begin
  if p_at is not null then
    perform private.require_app(v_me, 'dictionary');
    if p_at = '' then
      delete from private.lang_remind where player_id = v_me; perform private.remind(v_me, 'dictionary', 'daily', null);
    else
      if p_at !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Время нужно вида 19:30' using errcode = 'P0001'; end if;
      if not v_ok then raise exception 'Сначала привяжите Telegram в профиле' using errcode = 'P0001'; end if;
      insert into private.lang_remind (player_id, at) values (v_me, p_at::time) on conflict (player_id) do update set at = excluded.at, miss = 0;
      perform private.remind(v_me, 'dictionary', 'daily', private.lang_when(p_at::time, true), private.lang_text(0));
    end if;
  end if;
  select r.at into v_at from private.lang_remind r where r.player_id = v_me;
  return jsonb_build_object('at', to_char(v_at, 'HH24:MI'), 'telegram', v_ok);
end $$;

-- Позанимался: сегодня уже не напоминать
create function public.lang_studied() returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player(); v_at time;
begin
  update private.lang_remind set miss = 0 where player_id = v_me returning at into v_at;
  if v_at is not null then perform private.remind(v_me, 'dictionary', 'daily', private.lang_when(v_at, false), private.lang_text(0)); end if;
end $$;

-- Напоминание ушло — ставим завтрашнее. После пятого подряд без занятий замолкаем
create function private.lang_again() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare r private.lang_remind;
begin
  update private.lang_remind set miss = miss + 1 where player_id = new.player_id returning * into r;
  if r.player_id is not null and r.miss < 5 then perform private.remind(new.player_id, 'dictionary', 'daily', private.lang_when(r.at, false), private.lang_text(r.miss)); end if;
  return null;
end $$;
create trigger lang_again after update of sent_at on private.reminders for each row
  when (old.sent_at is null and new.sent_at is not null and new.app = 'dictionary' and new.key = 'daily') execute function private.lang_again();

-- «Здесь ошибка» в задании
create function public.lang_report(p_item text, p_note text default '') returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_me text := private.require_player();
begin
  perform private.require_app(v_me, 'dictionary');
  if coalesce(p_item, '') !~ '^[a-z0-9 .:''-]{3,80}$' then raise exception 'Непонятное задание' using errcode = 'P0001'; end if;
  if (select count(*) from private.lang_reports where player_id = v_me) >= 300 then raise exception 'Замечаний уже много, спасибо' using errcode = 'P0001'; end if;
  insert into private.lang_reports (player_id, item, note) values (v_me, p_item, left(coalesce(p_note, ''), 500))
  on conflict (player_id, item) do update set note = excluded.note, at = now();
end $$;
-- Замечания читает и закрывает администратор
create function public.lang_reports(p_done bigint default null) returns table (id bigint, item text, note text, at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Только для администратора' using errcode = 'P0001'; end if;
  if p_done is not null then delete from private.lang_reports r where r.id = p_done; end if;
  return query select r.id, r.item, r.note, r.at from private.lang_reports r order by r.at desc limit 200;
end $$;

create or replace function private.tg_title(p_app text) returns text
language sql immutable set search_path = ''
as $$ select case p_app when 'diary' then 'Мой дневник' when 'finance' then 'Мой учёт' when 'tictac' then 'Крестики-нолики' when 'reversi' then 'Реверси' when 'billiard' then 'Русский бильярд'
  when 'sudoku' then 'Судоку' when 'wallrush' then 'Wall Rush' when 'battleship' then 'Морской бой' when 'net' then 'Игры по сети'
  when 'flapball' then 'Флаппи мячик' when 'onefill' then 'Заполнять блоки' when 'sand' then 'Сыпучий песок' when 'tower' then 'Башня' when 'escape' then 'Побег'
  when 'colorfill' then 'Многоцветное заполнение' when 'ballrun' then 'Бег шара' when 'arrows' then 'Указатели' when 'helix' then 'Прыгучий мячик' when 'paintmaze' then 'Закрась лабиринт'
  when 'woodblock' then 'Деревянные блоки' when 'checkers' then 'Шашки' when 'dots' then 'Точки и коробочки' when 'durak' then 'Дурак' when 'dictionary' then 'Студия языка' when 'spider' then 'Паук' else 'KuApp' end $$;

revoke all on private.lang_remind, private.lang_reports from public, anon, authenticated;
revoke all on function private.lang_when(time, boolean), private.lang_text(integer), private.lang_again(), public.lang_remind(text), public.lang_studied(), public.lang_report(text, text), public.lang_reports(bigint) from public, anon, authenticated;
grant execute on function public.lang_remind(text), public.lang_studied(), public.lang_report(text, text), public.lang_reports(bigint) to authenticated;
