-- Coin Clash update: 5 in a row on a bigger 9 x 7 board, a 20-second turn timer,
-- and coin designs (unlock them by levelling up, or buy them with diamonds).
-- How to use: Supabase -> SQL Editor -> New query, paste this file, Run (once).
-- Run it after 001, 002 and 003.

-- ---------------------------------------------------------------------
-- 1. Timer: 20 seconds per move online.
-- ---------------------------------------------------------------------
update public.app_config set value = jsonb_set(value, '{turn_seconds}', '20') where key = 'economy';

-- ---------------------------------------------------------------------
-- 2. Bigger board. 63 cells, index = row*9 + col (row 0 = bottom).
-- Games that were still running on the old board end as a draw (entry returned).
-- ---------------------------------------------------------------------
alter table public.games alter column board set default array_fill(0::smallint, array[63]);

do $$
declare g public.games;
begin
  for g in select * from public.games where status = 'active' for update loop
    perform private.finish_game(g, 0::smallint, 'draw', null);
  end loop;
  update public.games set status = 'cancelled', updated_at = now() where status = 'waiting';
end $$;

-- Does the coin at (r, c) make five (or more) in a row?
create or replace function private.wins_at(b smallint[], r int, c int) returns smallint[]
language plpgsql immutable set search_path = '' as $$
declare
  p smallint := b[r * 9 + c + 1];
  dirs int[] := array[0,1, 1,0, 1,1, 1,-1];
  dr int; dc int; rr int; cc int; s int; d int;
  cells smallint[];
begin
  if p = 0 then return null; end if;
  for d in 0..3 loop
    dr := dirs[d * 2 + 1]; dc := dirs[d * 2 + 2];
    cells := array[(r * 9 + c)::smallint];
    foreach s in array array[1, -1] loop
      rr := r + dr * s; cc := c + dc * s;
      while rr between 0 and 6 and cc between 0 and 8 and b[rr * 9 + cc + 1] = p loop
        cells := cells || (rr * 9 + cc)::smallint;
        rr := rr + dr * s; cc := cc + dc * s;
      end loop;
    end loop;
    if array_length(cells, 1) >= 5 then return cells; end if;
  end loop;
  return null;
end $$;

create or replace function private.drop_row(b smallint[], c int) returns int
language plpgsql immutable set search_path = '' as $$
declare r int;
begin
  if c < 0 or c > 8 then return -1; end if;
  for r in 0..6 loop
    if b[r * 9 + c + 1] = 0 then return r; end if;
  end loop;
  return -1;
end $$;

create or replace function private.apply_move(g public.games, c int, p smallint) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  r int := private.drop_row(g.board, c);
  b smallint[] := g.board;
  cells smallint[];
  res public.games;
begin
  if r = -1 then raise exception 'Column is full'; end if;
  b[r * 9 + c + 1] := p;
  update public.games
     set board = b, moves = moves || c::smallint,
         turn = case when p = 1 then 2 else 1 end,
         turn_deadline = now() + make_interval(secs => (private.cfg('economy') ->> 'turn_seconds')::int),
         updated_at = now()
   where id = g.id
  returning * into res;

  cells := private.wins_at(b, r, c);
  if cells is not null then
    return private.finish_game(res, p, 'five', cells);
  elsif not (0 = any (b)) then
    return private.finish_game(res, 0::smallint, 'draw', null);
  end if;
  return res;
end $$;

create or replace function public.make_move(game_id uuid, col int) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  g public.games;
  me smallint;
  t smallint[];
begin
  select * into g from public.games where id = game_id for update;
  if g.id is null or uid not in (g.player1, g.player2) then raise exception 'Game not found'; end if;
  if g.status <> 'active' then raise exception 'Game is not active'; end if;
  me := case when uid = g.player1 then 1 else 2 end;
  if g.turn <> me then raise exception 'Not your turn'; end if;
  if col is null or col < 0 or col > 8 then raise exception 'Invalid column'; end if;
  t := g.timeouts;
  t[me] := 0;
  update public.games set timeouts = t where id = g.id returning * into g;
  return private.apply_move(g, col, me);
end $$;

create or replace function public.claim_timeout(game_id uuid) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  g public.games;
  slow smallint;
  cols int[];
  c int;
  t smallint[];
begin
  select * into g from public.games where id = game_id for update;
  if g.id is null or uid not in (g.player1, g.player2) then raise exception 'Game not found'; end if;
  if g.status <> 'active' or g.turn_deadline > now() then return g; end if;
  slow := g.turn;
  t := g.timeouts;
  t[slow] := t[slow] + 1;
  update public.games set timeouts = t where id = g.id returning * into g;
  if t[slow] >= (private.cfg('economy') ->> 'max_timeouts')::int then
    return private.finish_game(g, case when slow = 1 then 2 else 1 end::smallint, 'timeout', null);
  end if;
  select array_agg(x) into cols from generate_series(0, 8) x where private.drop_row(g.board, x) >= 0;
  c := cols[1 + floor(random() * array_length(cols, 1))::int];
  return private.apply_move(g, c, slow);
end $$;

create or replace function public.claim_ai_win(session_id uuid, moves int[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  s public.ai_sessions;
  eco jsonb := private.cfg('economy');
  b smallint[] := array_fill(0::smallint, array[63]);
  p smallint := 1;
  r int; i int; n int;
  winner smallint := 0;
  reward int; cap int; earned int;
  prof public.profiles;
begin
  select * into s from public.ai_sessions where id = session_id and user_id = uid for update;
  if s.id is null or s.claimed then raise exception 'Invalid practice game'; end if;
  n := coalesce(array_length(moves, 1), 0);
  if n < 9 then raise exception 'Invalid practice game'; end if;
  if now() - s.created_at < make_interval(secs => (n / 2) * 0.4) then
    raise exception 'Game was too fast to be real';
  end if;
  for i in 1..n loop
    if winner <> 0 then raise exception 'Moves continue after the game ended'; end if;
    r := private.drop_row(b, moves[i]);
    if r = -1 then raise exception 'Illegal move'; end if;
    b[r * 9 + moves[i] + 1] := p;
    if private.wins_at(b, r, moves[i]) is not null then winner := p; end if;
    p := case when p = 1 then 2 else 1 end;
  end loop;
  if winner <> s.human then raise exception 'That game was not a win'; end if;

  update public.ai_sessions set claimed = true where id = s.id;

  select * into prof from public.profiles where id = uid for update;
  earned := case when prof.ai_earned_date = current_date then prof.ai_earned_today else 0 end;
  cap := (eco ->> 'ai_daily_cap')::int;
  reward := least((eco -> 'ai_reward' ->> s.difficulty)::int, greatest(cap - earned, 0));

  update public.profiles
     set diamonds = diamonds + reward,
         ai_earned_today = earned + reward,
         ai_earned_date = current_date,
         ai_wins = ai_wins + 1,
         xp = xp + (private.cfg('xp') -> 'ai' ->> s.difficulty)::int
   where id = uid
  returning * into prof;

  return jsonb_build_object('reward', reward, 'diamonds', prof.diamonds, 'xp', prof.xp,
                            'capped', reward < (eco -> 'ai_reward' ->> s.difficulty)::int);
end $$;

create or replace function public.finish_bot_match(match_id uuid, moves int[], forfeit boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  m public.bot_matches;
  b smallint[] := array_fill(0::smallint, array[63]);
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
      b[r * 9 + moves[i] + 1] := p;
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
      paid := m.stake;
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

-- ---------------------------------------------------------------------
-- 3. Coin designs. Each design unlocks for free at a level, or can be
-- bought earlier with diamonds. Change levels and prices in app_config 'coins'.
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists owned_coins text[] not null default '{classic}';

insert into public.app_config (key, value) values ('coins', '{
  "classic":  {"level": 1,  "price": 0},
  "bubble":   {"level": 2,  "price": 30},
  "star":     {"level": 3,  "price": 50},
  "heart":    {"level": 4,  "price": 60},
  "candy":    {"level": 5,  "price": 80},
  "silver":   {"level": 6,  "price": 120},
  "flower":   {"level": 8,  "price": 150},
  "gold":     {"level": 10, "price": 200},
  "ocean":    {"level": 12, "price": 250},
  "platinum": {"level": 15, "price": 350},
  "galaxy":   {"level": 18, "price": 450},
  "rainbow":  {"level": 22, "price": 600}
}') on conflict (key) do nothing;

-- Buy a coin design with diamonds (also puts it on).
create function public.buy_coin(design text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  info jsonb := private.cfg('coins') -> design;
  price int;
  prof public.profiles;
begin
  if info is null then raise exception 'That coin does not exist'; end if;
  price := (info ->> 'price')::int;
  select * into prof from public.profiles where id = uid for update;
  if design = any (prof.owned_coins) then raise exception 'You already have this coin'; end if;
  if prof.diamonds < price then raise exception 'You need % diamonds for this coin', price; end if;
  update public.profiles
     set diamonds = diamonds - price, owned_coins = owned_coins || design, coin_design = design
   where id = uid
  returning * into prof;
  return jsonb_build_object('diamonds', prof.diamonds, 'coin_design', prof.coin_design, 'owned_coins', prof.owned_coins);
end $$;

-- Put on a coin you own or have unlocked by level.
create function public.use_coin(design text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  info jsonb := private.cfg('coins') -> design;
  prof public.profiles;
begin
  if info is null then raise exception 'That coin does not exist'; end if;
  select * into prof from public.profiles where id = uid;
  if not (design = any (prof.owned_coins)) and public.level_for_xp(prof.xp) < (info ->> 'level')::int then
    raise exception 'Reach level % or buy this coin first', info ->> 'level';
  end if;
  update public.profiles set coin_design = design where id = uid;
  return design;
end $$;

revoke execute on function public.buy_coin(text) from public, anon;
revoke execute on function public.use_coin(text) from public, anon;
grant execute on function public.buy_coin(text) to authenticated;
grant execute on function public.use_coin(text) to authenticated;
