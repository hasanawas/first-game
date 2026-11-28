-- Matches against the computer players in the online list.
-- Same entry fee and prize as a normal online game, settled on the server.
-- How to use: Supabase -> SQL Editor -> New query, paste this file, Run (once).

create table public.bot_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  human smallint not null check (human in (1, 2)),
  stake int not null,
  prize int not null,
  status text not null default 'active' check (status in ('active', 'finished')),
  result text,
  created_at timestamptz not null default now()
);
create index bot_matches_user_idx on public.bot_matches (user_id, created_at);
alter table public.bot_matches enable row level security;
revoke all on public.bot_matches from anon, authenticated;

-- Max wins against computer players that pay out per day (stops farming).
insert into public.app_config (key, value) values ('bot_matches', '{"daily_paid_wins": 10}')
on conflict (key) do nothing;

create function public.start_bot_match(difficulty text, human smallint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  eco jsonb := private.cfg('economy');
  stake int := (eco ->> 'pvp_entry')::int;
  mid uuid;
begin
  -- An unfinished earlier match counts as left (lost).
  update public.bot_matches set status = 'finished', result = 'left'
   where user_id = uid and status = 'active';
  update public.profiles set diamonds = diamonds - stake where id = uid and diamonds >= stake;
  if not found then
    raise exception 'You need % diamonds to play online. Beat the robot to earn more!', stake;
  end if;
  insert into public.bot_matches (user_id, difficulty, human, stake, prize)
  values (uid, difficulty, human, stake, (eco ->> 'pvp_prize')::int)
  returning id into mid;
  return mid;
end $$;

-- moves = every column played, in order. forfeit = the player left early.
create function public.finish_bot_match(match_id uuid, moves int[], forfeit boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  m public.bot_matches;
  b smallint[] := array_fill(0::smallint, array[42]);
  p smallint := 1;
  r int; i int; n int := coalesce(array_length(moves, 1), 0);
  winner smallint := 0;
  outcome text;
  paid int := 0;
  wins_today int;
  xpc jsonb := private.cfg('xp');
  pts jsonb := private.cfg('points');
begin
  select * into m from public.bot_matches where id = match_id and user_id = uid for update;
  if m.id is null or m.status <> 'active' then raise exception 'This match is already over'; end if;

  if forfeit then
    outcome := 'loss';
  else
    for i in 1..n loop
      if winner <> 0 then raise exception 'Moves continue after the game ended'; end if;
      r := private.drop_row(b, moves[i]);
      if r = -1 then raise exception 'Illegal move'; end if;
      b[r * 7 + moves[i] + 1] := p;
      if private.wins_at(b, r, moves[i]) is not null then winner := p; end if;
      p := case when p = 1 then 2 else 1 end;
    end loop;
    if winner = 0 and 0 = any (b) then raise exception 'The game is not finished'; end if;
    outcome := case when winner = 0 then 'draw' when winner = m.human then 'win' else 'loss' end;
    if outcome = 'win' and now() - m.created_at < make_interval(secs => (n / 2) * 0.4) then
      raise exception 'Game was too fast to be real';
    end if;
  end if;

  update public.bot_matches set status = 'finished', result = outcome where id = m.id;

  if outcome = 'win' then
    select count(*) into wins_today from public.bot_matches
     where user_id = uid and result = 'win' and created_at >= current_date;
    if wins_today <= coalesce((private.cfg('bot_matches') ->> 'daily_paid_wins')::int, 10) then
      paid := m.prize;
    else
      paid := m.stake; -- over the daily limit: you just get your entry back
    end if;
    update public.profiles set diamonds = diamonds + paid, wins = wins + 1, xp = xp + (xpc ->> 'win')::int where id = uid;
    insert into public.score_events (user_id, points) values (uid, (pts ->> 'win')::int);
  elsif outcome = 'draw' then
    paid := m.stake;
    update public.profiles set diamonds = diamonds + paid, draws = draws + 1, xp = xp + (xpc ->> 'draw')::int where id = uid;
    insert into public.score_events (user_id, points) values (uid, (pts ->> 'draw')::int);
  else
    update public.profiles set losses = losses + 1, xp = xp + (xpc ->> 'loss')::int where id = uid;
  end if;

  return jsonb_build_object('result', outcome, 'paid', paid,
    'diamonds', (select diamonds from public.profiles where id = uid));
end $$;

revoke execute on function public.start_bot_match(text, smallint) from public, anon;
revoke execute on function public.finish_bot_match(uuid, int[], boolean) from public, anon;
grant execute on function public.start_bot_match(text, smallint) to authenticated;
grant execute on function public.finish_bot_match(uuid, int[], boolean) to authenticated;
