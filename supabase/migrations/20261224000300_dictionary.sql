-- KuApp · словарь. Читают все, меняют вошедшие по коду (как и раньше), рейтинг каждый пишет только свой.

create table public.dict_languages (
  code       text primary key check (char_length(code) between 1 and 16),
  name       text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
create table public.dict_categories (
  id         text primary key check (char_length(id) between 1 and 64),
  name       text not null check (char_length(name) between 1 and 80),
  icon       text not null default '' check (char_length(icon) <= 16),
  created_at timestamptz not null default now()
);
-- Без внешних ключей: слово переживает удаление категории или языка, как было в таблице.
create table public.dict_words (
  id            bigint generated always as identity primary key,
  category      text not null check (char_length(category) <= 64),
  lang_from     text not null check (char_length(lang_from) <= 16),
  word_from     text not null check (char_length(word_from) between 1 and 300),
  lang_to       text not null check (char_length(lang_to) <= 16),
  word_to       text not null check (char_length(word_to) between 1 and 300),
  transcription text not null default '' check (char_length(transcription) <= 300)
);
create index dict_words_langs_idx on public.dict_words (lang_from, lang_to, category);

create table public.dict_ratings (
  player_id     text primary key references public.players (id) on delete cascade,
  words_learned integer not null default 0 check (words_learned >= 0),
  quizzes_done  integer not null default 0,
  quiz_score    integer not null default 0 check (quiz_score between 0 and 100),
  last_active   date not null default current_date
);

alter table public.dict_languages  enable row level security;
alter table public.dict_categories enable row level security;
alter table public.dict_words      enable row level security;
alter table public.dict_ratings    enable row level security;

do $$
declare t text;
begin
  foreach t in array array['dict_languages', 'dict_categories', 'dict_words'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.current_player()) is not null)', t || '_add', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.current_player()) is not null) with check ((select private.current_player()) is not null)', t || '_edit', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.current_player()) is not null)', t || '_delete', t);
  end loop;
end $$;

revoke all on public.dict_ratings from anon, authenticated;
grant select on public.dict_ratings to authenticated;
create policy dict_ratings_read on public.dict_ratings for select to authenticated
  using (player_id = (select private.current_player()) or (select private.is_admin()));

create function public.dict_submit_quiz(p_words_learned integer, p_quiz_score integer) returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.dict_ratings as d (player_id, words_learned, quizzes_done, quiz_score)
  values (private.require_player(), greatest(0, p_words_learned), 1, least(100, greatest(0, p_quiz_score)))
  on conflict (player_id) do update set words_learned = excluded.words_learned, quizzes_done = d.quizzes_done + 1,
    quiz_score = excluded.quiz_score, last_active = current_date
$$;

-- Рейтинг обезличен так же, как общая статистика.
create function public.dict_rating() returns table (login text, is_me boolean, words_learned integer, quizzes_done integer, quiz_score integer, last_active date)
language sql stable security definer set search_path = ''
as $$
  select case when r.player_id = me.id or me.adm then r.player_id else private.alias(r.player_id) end,
         coalesce(r.player_id = me.id, false), r.words_learned, r.quizzes_done, r.quiz_score, r.last_active
  from public.dict_ratings r cross join (select private.current_player() as id, private.is_admin() as adm) me
  order by r.words_learned desc, r.quiz_score desc limit 200
$$;

grant execute on function public.dict_submit_quiz(integer, integer) to authenticated;
grant execute on function public.dict_rating() to anon, authenticated;
