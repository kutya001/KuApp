/* Статистика опыта: свой опыт по дням и играм, лента начислений, рейтинг из двух таблиц.
 * Дни — по Бишкеку. Начисленное прежними правилами (reason = 'old') остаётся в сумме и отдаётся одним числом old. */

-- Начало срока: p_days дней вместе с сегодняшним; 0 или null — всё время
create function private.xp_since(p_days integer) returns timestamptz
language sql stable set search_path = ''
as $$ select case when coalesce(p_days, 0) <= 0 then '-infinity'::timestamptz else private.day_start() - make_interval(days => least(p_days, 400) - 1) end $$;

-- Последние начисления, по 20. Соперник берётся из партии, записанной той же операцией
create function private.xp_feed(p_player text, p_days integer, p_app text, p_rated boolean, p_before bigint) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'app', s.app_id, 'xp', s.xp, 'rated', s.rated, 'reason', s.reason, 'at', s.created_at,
    'who', case when s.reason in ('net', 'net_win') then (select p.name from public.matches m join public.players p on p.id = case when m.p1 = p_player then m.p2 else m.p1 end
      where m.created_at = s.created_at and p_player in (m.p1, m.p2) limit 1) end) order by s.id desc), '[]')
  from (select * from public.scores x where x.player_id = p_player and x.reason <> 'old' and x.created_at >= private.xp_since(p_days)
          and (p_app is null or x.app_id = p_app) and (not coalesce(p_rated, false) or x.rated > 0) and (p_before is null or x.id < p_before)
        order by x.id desc limit 20) s
$$;

/* Свой опыт за срок. rows: день (за всё время — понедельник недели), игра, за что, сколько раз и сколько опыта. */
create function public.xp_stats(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me text := private.require_player(); v_all boolean := coalesce(p_days, 0) <= 0;
begin
  return (select jsonb_build_object('total', p.total_xp, 'rated', p.rated_xp, 'today', to_char(now() at time zone 'Asia/Bishkek', 'YYYY-MM-DD'),
    'old', greatest(0, p.total_xp - (select coalesce(sum(s.xp), 0) from public.scores s where s.player_id = v_me and s.reason <> 'old')),
    'wins', (select coalesce(sum(g.wins), 0) from public.game_stats g where g.player_id = v_me),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('d', to_char(t.d, 'YYYY-MM-DD'), 'app', t.app_id, 'reason', t.reason, 'n', t.n, 'xp', t.xp, 'rated', t.rated) order by t.d, t.app_id, t.reason), '[]')
      from (select date_trunc(case when v_all then 'week' else 'day' end, s.created_at at time zone 'Asia/Bishkek') as d, s.app_id, s.reason, count(*) as n, sum(s.xp) as xp, sum(s.rated) as rated
            from public.scores s where s.player_id = v_me and s.reason <> 'old' and s.created_at >= private.xp_since(p_days) group by 1, 2, 3) t),
    'feed', private.xp_feed(v_me, p_days, null, false, null))
    from public.players p where p.id = v_me);
end $$;

-- Продолжение ленты: одна игра, только рейтинговый опыт, начисления раньше p_before
create function public.xp_feed(p_days integer default 7, p_app text default null, p_rated boolean default false, p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$ begin return private.xp_feed(private.require_player(), p_days, p_app, p_rated, p_before); end $$;

/* Рейтинг. Поля xp, my_place и wins прежние — их читает старая копия сайта; новые: rated, my_rated_place. */
create or replace function public.ratings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with me as (select private.current_player() as id)
  select jsonb_build_object(
    'xp', (select coalesce(jsonb_agg(jsonb_build_object('name', private.public_name(t.id, t.name, me.id is not null), 'xp', t.total_xp, 'is_me', t.id is not distinct from me.id) order by t.total_xp desc), '[]')
           from (select * from public.players where status = 'active' and total_xp > 0 order by total_xp desc limit 50) t),
    'my_place', (select 1 + (select count(*) from public.players q where q.status = 'active' and q.total_xp > p.total_xp) from public.players p where p.id = me.id),
    'rated', (select coalesce(jsonb_agg(jsonb_build_object('name', private.public_name(t.id, t.name, me.id is not null), 'rated', t.rated_xp, 'wins', (select coalesce(sum(g.wins), 0) from public.game_stats g where g.player_id = t.id),
                'is_me', t.id is not distinct from me.id) order by t.rated_xp desc), '[]')
              from (select * from public.players where status = 'active' and rated_xp > 0 order by rated_xp desc limit 50) t),
    'my_rated_place', (select 1 + (select count(*) from public.players q where q.status = 'active' and q.rated_xp > p.rated_xp) from public.players p where p.id = me.id and p.rated_xp > 0),
    'wins', (select coalesce(jsonb_agg(jsonb_build_object('name', private.public_name(p.id, p.name, me.id is not null), 'wins', t.w, 'losses', t.l, 'draws', t.d, 'is_me', p.id is not distinct from me.id) order by t.w desc, t.l), '[]')
             from (select player_id, sum(wins) w, sum(losses) l, sum(draws) d from public.game_stats group by player_id order by 2 desc, 3 limit 50) t
             join public.players p on p.id = t.player_id and p.status = 'active'))
  from me
$$;

revoke all on function private.xp_since(integer), private.xp_feed(text, integer, text, boolean, bigint), public.xp_stats(integer), public.xp_feed(integer, text, boolean, bigint) from public, anon, authenticated;
grant execute on function public.xp_stats(integer), public.xp_feed(integer, text, boolean, bigint) to authenticated;
