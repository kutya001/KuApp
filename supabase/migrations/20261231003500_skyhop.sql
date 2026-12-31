-- Названия «Выше облаков» и «Школа логики» для приглашений и напоминаний в Telegram
create or replace function private.tg_title(p_app text) returns text
language sql immutable set search_path = ''
as $$ select case p_app when 'diary' then 'Мой дневник' when 'finance' then 'Мой учёт' when 'tictac' then 'Крестики-нолики' when 'reversi' then 'Реверси' when 'billiard' then 'Русский бильярд'
  when 'sudoku' then 'Судоку' when 'wallrush' then 'Wall Rush' when 'battleship' then 'Морской бой' when 'net' then 'Игры по сети'
  when 'flapball' then 'Флаппи мячик' when 'onefill' then 'Заполнять блоки' when 'sand' then 'Сыпучий песок' when 'tower' then 'Башня' when 'escape' then 'Побег'
  when 'colorfill' then 'Многоцветное заполнение' when 'ballrun' then 'Бег шара' when 'arrows' then 'Указатели' when 'helix' then 'Прыгучий мячик' when 'paintmaze' then 'Закрась лабиринт'
  when 'woodblock' then 'Деревянные блоки' when 'checkers' then 'Шашки' when 'dots' then 'Точки и коробочки' when 'durak' then 'Дурак' when 'dictionary' then 'Студия языка' when 'spider' then 'Паук' when 'company' then 'Учёт компаний' when 'chess' then 'Шахматы' when 'skyhop' then 'Выше облаков' when 'kidschool' then 'Школа логики' else 'KuApp' end $$;
