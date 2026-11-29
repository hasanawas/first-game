-- Coin Clash 008: a "Today" leaderboard.
-- Run this once in the Supabase SQL Editor (after 001-007).
-- get_leaderboard now also takes period = 'day' (since midnight UTC).

create or replace function public.get_leaderboard(period text default 'all')
returns table (rank bigint, username text, level int, points bigint, wins int)
language sql stable security definer set search_path = '' as $$
  with pts as (
    select e.user_id, sum(e.points) as points
      from public.score_events e
     where period = 'all'
        or (period = 'day' and e.created_at >= date_trunc('day', now()))
        or (period = 'week' and e.created_at >= date_trunc('week', now()))
        or (period = 'month' and e.created_at >= date_trunc('month', now()))
     group by e.user_id
  )
  select rank() over (order by pts.points desc), p.username, public.level_for_xp(p.xp),
         pts.points, p.wins
    from pts join public.profiles p on p.id = pts.user_id
   order by pts.points desc, p.username
   limit 50
$$;
