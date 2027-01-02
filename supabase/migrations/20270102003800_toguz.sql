-- Тогуз коргоол (apps/toguz): название для приглашений и напоминаний в Telegram и место в начальном списке ребёнка.
-- Больше базе ничего не нужно: комнаты принимают любое имя игры (право открыть её проверяет private.require_app), партию по ходам сверяют сами игроки, опыт и счёт побед ведёт room_result.
create or replace function private.tg_title(p_app text) returns text
language sql immutable set search_path = ''
as $$ select case p_app when 'diary' then 'Мой дневник' when 'finance' then 'Мой учёт' when 'tictac' then 'Крестики-нолики' when 'reversi' then 'Реверси' when 'billiard' then 'Русский бильярд'
  when 'sudoku' then 'Судоку' when 'wallrush' then 'Wall Rush' when 'battleship' then 'Морской бой' when 'net' then 'Игры по сети'
  when 'flapball' then 'Флаппи мячик' when 'onefill' then 'Заполнять блоки' when 'sand' then 'Сыпучий песок' when 'tower' then 'Башня' when 'escape' then 'Побег'
  when 'colorfill' then 'Многоцветное заполнение' when 'ballrun' then 'Бег шара' when 'arrows' then 'Указатели' when 'helix' then 'Прыгучий мячик' when 'paintmaze' then 'Закрась лабиринт'
  when 'woodblock' then 'Деревянные блоки' when 'checkers' then 'Шашки' when 'dots' then 'Точки и коробочки' when 'durak' then 'Дурак' when 'dictionary' then 'Студия языка' when 'spider' then 'Паук' when 'company' then 'Учёт компаний' when 'chess' then 'Шахматы' when 'skyhop' then 'Выше облаков' when 'kidschool' then 'Школа логики' when 'toguz' then 'Тогуз коргоол' else 'KuApp' end $$;
-- С чего начинается список ребёнка: новым детским аккаунтам игра открыта сразу, у прежних её включают взрослые
create or replace function private.kid_first() returns text[]
language sql immutable set search_path = '' as $$ select array['kidschool', 'tictac', 'memory', 'checkers', 'chess', 'dots', 'reversi', 'fifteen', 'watersort', 'onefill', 'paintmaze', 'mathcross', 'toguz'] $$;
