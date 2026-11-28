-- Coin Clash update: three game modes that players choose from.
--   4 in a row: 7 x 6 board, no timer (a 2-minute idle limit still stops AFK players)
--   5 in a row: 9 x 7 board, 30 seconds per move
--   6 in a row: 10 x 8 board, 20 seconds per move
-- The rules work out the mode from the board size, so every check below works for all three.
-- How to use: Supabase -> SQL Editor -> New query, paste this file, Run (once).
-- Run it after 001, 002, 003 and 004.

-- Seconds per move for each mode (0 = no timer). Change them in app_config 'modes'.
insert into public.app_config (key, value) values
  ('modes', '{"4": {"seconds": 0}, "5": {"seconds": 30}, "6": {"seconds": 20}, "idle_seconds": 120}')
on conflict (key) do nothing;

alter table public.games add column if not exists mode smallint not null default 5 check (mode in (4, 5, 6));
alter table public.match_queue add column if not exists mode smallint not null default 5 check (mode in (4, 5, 6));
alter table public.ai_sessions add column if not exists mode smallint not null default 5 check (mode in (4, 5, 6));
alter table public.bot_matches add column if not exists mode smallint not null default 5 check (mode in (4, 5, 6));

-- ---------------------------------------------------------------------
-- Board helpers
-- ---------------------------------------------------------------------
create or replace function private.mode_cols(m int) returns int
language sql immutable set search_path = '' as $$
  select case m when 4 then 7 when 6 then 10 else 9 end
$$;
create or replace function private.mode_rows(m int) returns int
language sql immutable set search_path = '' as $$
  select case m when 4 then 6 when 6 then 8 else 7 end
$$;
-- The mode of a board, from its size (42, 63 or 80 cells).
create or replace function private.board_mode(b smallint[]) returns int
language sql immutable set search_path = '' as $$
  select case array_length(b, 1) when 42 then 4 when 80 then 6 else 5 end
$$;
create or replace function private.empty_board(m int) returns smallint[]
language sql immutable set search_path = '' as $$
  select array_fill(0::smallint, array[private.mode_cols(m) * private.mode_rows(m)])
$$;
-- How long a player has for one move in this mode.
create or replace function private.turn_secs(m int) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif((private.cfg('modes') -> m::text ->> 'seconds')::int, 0),
                  (private.cfg('modes') ->> 'idle_seconds')::int, 120)
$$;

-- Does the coin at (r, c) complete a line of 4, 5 or 6 (whatever the mode needs)?
create or replace function private.wins_at(b smallint[], r int, c int) returns smallint[]
language plpgsql immutable set search_path = '' as $$
declare
  m int := private.board_mode(b);
  nc int := private.mode_cols(m);
  nr int := private.mode_rows(m);
  p smallint := b[r * nc + c + 1];
  dirs int[] := array[0,1, 1,0, 1,1, 1,-1];
  dr int; dc int; rr int; cc int; s int; d int;
  cells smallint[];
begin
  if p = 0 then return null; end if;
  for d in 0..3 loop
    dr := dirs[d * 2 + 1]; dc := dirs[d * 2 + 2];
    cells := array[(r * nc + c)::smallint];
    foreach s in array array[1, -1] loop
      rr := r + dr * s; cc := c + dc * s;
      while rr between 0 and nr - 1 and cc between 0 and nc - 1 and b[rr * nc + cc + 1] = p loop
        cells := cells || (rr * nc + cc)::smallint;
        rr := rr + dr * s; cc := cc + dc * s;
      end loop;
    end loop;
    if array_length(cells, 1) >= m then return cells; end if;
  end loop;
  return null;
end $$;

create or replace function private.drop_row(b smallint[], c int) returns int
language plpgsql immutable set search_path = '' as $$
declare
  m int := private.board_mode(b);
  nc int := private.mode_cols(m);
  r int;
begin
  if c is null or c < 0 or c >= nc then return -1; end if;
  for r in 0..private.mode_rows(m) - 1 loop
    if b[r * nc + c + 1] = 0 then return r; end if;
  end loop;
  return -1;
end $$;

-- Replays a list of moves from an empty board. Returns the winner (0 = none yet / draw)
-- and whether the board is full. Raises an error for illegal moves.
create or replace function private.replay(m int, moves int[], out winner smallint, out is_full boolean)
language plpgsql immutable set search_path = '' as $$
declare
  b smallint[] := private.empty_board(m);
  nc int := private.mode_cols(m);
  p smallint := 1;
  r int; i int;
begin
  winner := 0;
  for i in 1..coalesce(array_length(moves, 1), 0) loop
    if winner <> 0 then raise exception 'Moves continue after the game ended'; end if;
    r := private.drop_row(b, moves[i]);
    if r = -1 then raise exception 'Illegal move'; end if;
    b[r * nc + moves[i] + 1] := p;
    if private.wins_at(b, r, moves[i]) is not null then winner := p; end if;
    p := case when p = 1 then 2 else 1 end;
  end loop;
  is_full := not (0 = any (b));
end $$;

-- ---------------------------------------------------------------------
-- Online games
-- ---------------------------------------------------------------------
create or replace function private.apply_move(g public.games, c int, p smallint) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  r int := private.drop_row(g.board, c);
  b smallint[] := g.board;
  cells smallint[];
  res public.games;
begin
  if r = -1 then raise exception 'Column is full'; end if;
  b[r * private.mode_cols(private.board_mode(b)) + c + 1] := p;
  update public.games
     set board = b, moves = moves || c::smallint,
         turn = case when p = 1 then 2 else 1 end,
         turn_deadline = now() + make_interval(secs => private.turn_secs(g.mode)),
         updated_at = now()
   where id = g.id
  returning * into res;

  cells := private.wins_at(b, r, c);
  if cells is not null then
    return private.finish_game(res, p, 'line', cells);
  elsif not (0 = any (b)) then
    return private.finish_game(res, 0::smallint, 'draw', null);
  end if;
  return res;
end $$;

create or replace function private.start_game(gid uuid) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  n int;
begin
  select * into g from public.games where id = gid for update;
  update public.profiles set diamonds = diamonds - g.stake
   where id in (g.player1, g.player2) and diamonds >= g.stake;
  get diagnostics n = row_count;
  if n <> 2 then
    raise exception 'Both players need at least % diamonds', g.stake;
  end if;
  update public.games
     set status = 'active',
         turn = 1,
         board = private.empty_board(g.mode),
         turn_deadline = now() + make_interval(secs => private.turn_secs(g.mode) + 3),
         updated_at = now()
   where id = gid
  returning * into g;
  return g;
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
  if col is null or col < 0 or col >= private.mode_cols(g.mode) then raise exception 'Invalid column'; end if;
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
  select array_agg(x) into cols from generate_series(0, private.mode_cols(g.mode) - 1) x
   where private.drop_row(g.board, x) >= 0;
  c := cols[1 + floor(random() * array_length(cols, 1))::int];
  return private.apply_move(g, c, slow);
end $$;

-- Quick match now only pairs players who picked the same mode.
drop function if exists public.find_match();
create function public.find_match(mode int default 5) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  eco jsonb := private.cfg('economy');
  stake int := (eco ->> 'pvp_entry')::int;
  m smallint := case when mode in (4, 5, 6) then mode else 5 end;
  g public.games;
  opp uuid;
begin
  perform private.cleanup_for(uid);
  g := private.current_game(uid);
  if g.id is not null then
    delete from public.match_queue where user_id = uid;
    return g;
  end if;

  if (select diamonds from public.profiles where id = uid) < stake then
    raise exception 'You need % diamonds to play online. Beat the computer to earn more!', stake;
  end if;

  select q.user_id into opp
    from public.match_queue q
    join public.profiles p on p.id = q.user_id
   where q.user_id <> uid
     and q.mode = m
     and q.created_at > now() - interval '20 seconds'
     and p.diamonds >= stake
     and (private.current_game(q.user_id)).id is null
   order by q.created_at
   limit 1
   for update of q skip locked;

  if opp is null then
    insert into public.match_queue (user_id, mode) values (uid, m)
      on conflict (user_id) do update set created_at = now(), mode = excluded.mode;
    return null;
  end if;

  delete from public.match_queue where user_id in (uid, opp);
  insert into public.games (player1, player2, stake, prize, mode, board)
  values (opp, uid, stake, (eco ->> 'pvp_prize')::int, m, private.empty_board(m))
  returning * into g;
  return private.start_game(g.id);
end $$;

drop function if exists public.create_room(text);
create function public.create_room(invite_username text default null, mode int default 5) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  eco jsonb := private.cfg('economy');
  stake int := (eco ->> 'pvp_entry')::int;
  m smallint := case when mode in (4, 5, 6) then mode else 5 end;
  inv uuid;
  new_code text;
  g public.games;
begin
  perform private.cleanup_for(uid);
  g := private.current_game(uid);
  if g.id is not null then return g; end if;
  if (select diamonds from public.profiles where id = uid) < stake then
    raise exception 'You need % diamonds to play online. Beat the computer to earn more!', stake;
  end if;
  if invite_username is not null then
    select id into inv from public.profiles where lower(username) = lower(invite_username);
    if inv is null then raise exception 'No player called %', invite_username; end if;
  end if;
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      into new_code from generate_series(1, 6);
    exit when not exists (select 1 from public.games where code = new_code and status in ('waiting', 'active'));
  end loop;
  update public.games set code = null where code = new_code;
  insert into public.games (code, player1, invitee, stake, prize, mode, board)
  values (new_code, uid, inv, stake, (eco ->> 'pvp_prize')::int, m, private.empty_board(m))
  returning * into g;
  return g;
end $$;

-- ---------------------------------------------------------------------
-- Practice vs the robot
-- ---------------------------------------------------------------------
drop function if exists public.start_ai_game(text, smallint);
create function public.start_ai_game(difficulty text, human smallint default 1, mode int default 5) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  sid uuid;
begin
  insert into public.ai_sessions (user_id, difficulty, human, mode)
  values (uid, difficulty, human, case when mode in (4, 5, 6) then mode else 5 end)
  returning id into sid;
  return sid;
end $$;

create or replace function public.claim_ai_win(session_id uuid, moves int[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  s public.ai_sessions;
  eco jsonb := private.cfg('economy');
  n int := coalesce(array_length(moves, 1), 0);
  res record;
  reward int; cap int; earned int;
  prof public.profiles;
begin
  select * into s from public.ai_sessions where id = session_id and user_id = uid for update;
  if s.id is null or s.claimed then raise exception 'Invalid practice game'; end if;
  if n < s.mode * 2 - 1 then raise exception 'Invalid practice game'; end if;
  if now() - s.created_at < make_interval(secs => (n / 2) * 0.4) then
    raise exception 'Game was too fast to be real';
  end if;
  res := private.replay(s.mode, moves);
  if res.winner <> s.human then raise exception 'That game was not a win'; end if;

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

-- ---------------------------------------------------------------------
-- Matches against players from the online list
-- ---------------------------------------------------------------------
drop function if exists public.start_bot_match(text, smallint);
create function public.start_bot_match(difficulty text, human smallint, mode int default 5) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  eco jsonb := private.cfg('economy');
  stake int := (eco ->> 'pvp_entry')::int;
  mid uuid;
begin
  update public.bot_matches set status = 'finished', result = 'left'
   where user_id = uid and status = 'active';
  update public.profiles set diamonds = diamonds - stake where id = uid and diamonds >= stake;
  if not found then
    raise exception 'You need % diamonds to play online. Beat the robot to earn more!', stake;
  end if;
  insert into public.bot_matches (user_id, difficulty, human, stake, prize, mode)
  values (uid, difficulty, human, stake, (eco ->> 'pvp_prize')::int, case when mode in (4, 5, 6) then mode else 5 end)
  returning id into mid;
  return mid;
end $$;

create or replace function public.finish_bot_match(match_id uuid, moves int[], forfeit boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  m public.bot_matches;
  n int := coalesce(array_length(moves, 1), 0);
  res record;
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
    res := private.replay(m.mode, moves);
    if res.winner = 0 and not res.is_full then raise exception 'The game is not finished'; end if;
    outcome := case when res.winner = 0 then 'draw' when res.winner = m.human then 'win' else 'loss' end;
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

-- Only signed-in players may call the new and changed functions.
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.find_match(int) from public, anon;
revoke execute on function public.create_room(text, int) from public, anon;
revoke execute on function public.start_ai_game(text, smallint, int) from public, anon;
revoke execute on function public.start_bot_match(text, smallint, int) from public, anon;
grant execute on function public.find_match(int) to authenticated;
grant execute on function public.create_room(text, int) to authenticated;
grant execute on function public.start_ai_game(text, smallint, int) to authenticated;
grant execute on function public.start_bot_match(text, smallint, int) to authenticated;
