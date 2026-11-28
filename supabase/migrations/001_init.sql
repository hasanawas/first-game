-- =====================================================================
-- Coin Clash database: tables, security rules and server-side game logic.
--
-- How to use: open your Supabase project -> SQL Editor -> New query,
-- paste this WHOLE file, press "Run". Running it twice is not supported;
-- later changes go in new files (002_..., 003_...).
--
-- Security idea in one sentence: the app (browser) is never trusted.
-- Clients can READ their own data, but every change to diamonds, XP, games
-- and scores happens inside the functions below, which run on the server
-- and check every rule (whose turn, is the column full, enough diamonds...).
-- =====================================================================


-- Internal helpers live in "private", which the public API cannot call.
create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- Settings you can change any time from Table Editor -> app_config.
-- ---------------------------------------------------------------------
create table public.app_config (
  key text primary key,
  value jsonb not null
);

insert into public.app_config (key, value) values
  ('economy', '{
     "start_diamonds": 50,
     "pvp_entry": 10,
     "pvp_prize": 20,
     "ai_reward": {"easy": 2, "medium": 4, "hard": 6},
     "ai_daily_cap": 60,
     "turn_seconds": 15,
     "max_timeouts": 3
   }'),
  ('daily_reward', '{"enabled": true, "base": 5, "streak_bonus": 2, "streak_cap": 7}'),
  ('xp', '{"win": 30, "draw": 10, "loss": 5, "ai": {"easy": 5, "medium": 10, "hard": 20}}'),
  ('points', '{"win": 3, "draw": 1}');

create function private.cfg(k text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.app_config where key = k
$$;

create function public.level_for_xp(xp int) returns int
language sql immutable as $$
  select floor(sqrt(greatest(xp, 0) / 50.0))::int + 1
$$;

-- ---------------------------------------------------------------------
-- Players
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,16}$'),
  diamonds int not null default 0 check (diamonds >= 0),
  xp int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  draws int not null default 0,
  ai_wins int not null default 0,
  last_daily date,
  streak int not null default 0,
  ai_earned_today int not null default 0,
  ai_earned_date date,
  coin_design text not null default 'classic',
  created_at timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));

-- Every new sign-up automatically gets a profile with starting diamonds.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username, diamonds)
  values (
    new.id,
    new.raw_user_meta_data ->> 'username',
    coalesce((private.cfg('economy') ->> 'start_diamonds')::int, 50)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function public.username_available(name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select name ~ '^[A-Za-z0-9_]{3,16}$'
     and not exists (select 1 from public.profiles where lower(username) = lower(name))
$$;

-- ---------------------------------------------------------------------
-- Games (online matchmaking and room codes)
-- Board: 42 cells, index = row*7 + col (row 0 = bottom). Postgres arrays
-- start at 1, so cell i is stored at board[i+1]. 0 empty, 1/2 players.
-- ---------------------------------------------------------------------
create table public.games (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  player1 uuid not null references public.profiles (id) on delete cascade,
  player2 uuid references public.profiles (id) on delete cascade,
  invitee uuid references public.profiles (id) on delete set null,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished', 'cancelled')),
  board smallint[] not null default array_fill(0::smallint, array[42]),
  moves smallint[] not null default '{}',
  turn smallint not null default 1 check (turn in (1, 2)),
  turn_deadline timestamptz,
  timeouts smallint[] not null default '{0,0}',
  winner smallint check (winner in (0, 1, 2)),
  win_cells smallint[],
  end_reason text,
  stake int not null default 0,
  prize int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index games_player1_idx on public.games (player1, status);
create index games_player2_idx on public.games (player2, status);
create index games_invitee_idx on public.games (invitee, status);

create table public.match_queue (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.game_messages (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'emoji')),
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index game_messages_game_idx on public.game_messages (game_id, id);

-- ---------------------------------------------------------------------
-- Friends: one row per request (user_id asked friend_id).
-- ---------------------------------------------------------------------
create table public.friendships (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- ---------------------------------------------------------------------
-- Score history for weekly / monthly leaderboards.
-- ---------------------------------------------------------------------
create table public.score_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  points int not null,
  created_at timestamptz not null default now()
);
create index score_events_time_idx on public.score_events (created_at, user_id);

-- Practice games vs the computer (used to pay out diamonds safely).
create table public.ai_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  human smallint not null check (human in (1, 2)),
  claimed boolean not null default false,
  created_at timestamptz not null default now()
);
create index ai_sessions_user_idx on public.ai_sessions (user_id, created_at);

-- ---------------------------------------------------------------------
-- Row Level Security: who may read what. Nobody may write directly.
-- ---------------------------------------------------------------------
alter table public.app_config enable row level security;
alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.match_queue enable row level security;
alter table public.game_messages enable row level security;
alter table public.friendships enable row level security;
alter table public.score_events enable row level security;
alter table public.ai_sessions enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.app_config, public.profiles, public.games, public.friendships to authenticated;
grant select, insert on public.game_messages to authenticated;
grant select on public.app_config to anon;

create policy "config is public" on public.app_config for select using (true);
create policy "profiles readable by players" on public.profiles for select to authenticated using (true);
create policy "see own games" on public.games for select to authenticated
  using (auth.uid() in (player1, player2, invitee));
create policy "see own friendships" on public.friendships for select to authenticated
  using (auth.uid() in (user_id, friend_id));
create policy "read chat of own games" on public.game_messages for select to authenticated
  using (exists (select 1 from public.games g where g.id = game_id and auth.uid() in (g.player1, g.player2)));
create policy "chat in own active games" on public.game_messages for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.games g
                where g.id = game_id and g.status in ('active', 'finished')
                  and auth.uid() in (g.player1, g.player2))
  );

-- Live updates (the app subscribes to these).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.games, public.game_messages, public.friendships;
  end if;
end $$;

-- =====================================================================
-- Internal game logic
-- =====================================================================

-- Does the coin at (r, c) make four (or more) in a row?
create function private.wins_at(b smallint[], r int, c int) returns smallint[]
language plpgsql immutable set search_path = '' as $$
declare
  p smallint := b[r * 7 + c + 1];
  dirs int[] := array[0,1, 1,0, 1,1, 1,-1];
  dr int; dc int; rr int; cc int; s int; d int;
  cells smallint[];
begin
  if p = 0 then return null; end if;
  for d in 0..3 loop
    dr := dirs[d * 2 + 1]; dc := dirs[d * 2 + 2];
    cells := array[(r * 7 + c)::smallint];
    foreach s in array array[1, -1] loop
      rr := r + dr * s; cc := c + dc * s;
      while rr between 0 and 5 and cc between 0 and 6 and b[rr * 7 + cc + 1] = p loop
        cells := cells || (rr * 7 + cc)::smallint;
        rr := rr + dr * s; cc := cc + dc * s;
      end loop;
    end loop;
    if array_length(cells, 1) >= 4 then return cells; end if;
  end loop;
  return null;
end $$;

create function private.drop_row(b smallint[], c int) returns int
language plpgsql immutable set search_path = '' as $$
declare r int;
begin
  if c < 0 or c > 6 then return -1; end if;
  for r in 0..5 loop
    if b[r * 7 + c + 1] = 0 then return r; end if;
  end loop;
  return -1;
end $$;

-- Pay out and record the result of a finished online game.
create function private.finish_game(g public.games, w smallint, reason text, cells smallint[])
returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  xpc jsonb := private.cfg('xp');
  pts jsonb := private.cfg('points');
  win_id uuid; lose_id uuid;
  res public.games;
begin
  update public.games
     set status = 'finished', winner = w, end_reason = reason, win_cells = cells,
         turn_deadline = null, updated_at = now()
   where id = g.id
  returning * into res;

  if w = 0 then
    update public.profiles
       set diamonds = diamonds + g.stake, draws = draws + 1, xp = xp + (xpc ->> 'draw')::int
     where id in (g.player1, g.player2);
    insert into public.score_events (user_id, points)
      select unnest(array[g.player1, g.player2]), (pts ->> 'draw')::int;
  else
    win_id := case when w = 1 then g.player1 else g.player2 end;
    lose_id := case when w = 1 then g.player2 else g.player1 end;
    update public.profiles
       set diamonds = diamonds + g.prize, wins = wins + 1, xp = xp + (xpc ->> 'win')::int
     where id = win_id;
    update public.profiles
       set losses = losses + 1, xp = xp + (xpc ->> 'loss')::int
     where id = lose_id;
    insert into public.score_events (user_id, points) values (win_id, (pts ->> 'win')::int);
  end if;
  return res;
end $$;

-- Drop a coin for `p` in column `c` (already validated as their turn).
create function private.apply_move(g public.games, c int, p smallint) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  r int := private.drop_row(g.board, c);
  b smallint[] := g.board;
  cells smallint[];
  res public.games;
begin
  if r = -1 then raise exception 'Column is full'; end if;
  b[r * 7 + c + 1] := p;
  update public.games
     set board = b, moves = moves || c::smallint,
         turn = case when p = 1 then 2 else 1 end,
         turn_deadline = now() + make_interval(secs => (private.cfg('economy') ->> 'turn_seconds')::int),
         updated_at = now()
   where id = g.id
  returning * into res;

  cells := private.wins_at(b, r, c);
  if cells is not null then
    return private.finish_game(res, p, 'four', cells);
  elsif not (0 = any (b)) then
    return private.finish_game(res, 0::smallint, 'draw', null);
  end if;
  return res;
end $$;

-- Start a game between two players: take the entry fee from both.
create function private.start_game(gid uuid) returns public.games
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
         turn_deadline = now() + make_interval(secs => (private.cfg('economy') ->> 'turn_seconds')::int + 3),
         updated_at = now()
   where id = gid
  returning * into g;
  return g;
end $$;

-- Close games where a player vanished long ago, and stale rooms, for this user.
create function private.cleanup_for(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.games;
begin
  for g in
    select * from public.games
     where status = 'active' and uid in (player1, player2)
       and turn_deadline < now() - interval '60 seconds'
     for update
  loop
    perform private.finish_game(g, case when g.turn = 1 then 2 else 1 end::smallint, 'abandoned', null);
  end loop;
  update public.games set status = 'cancelled', updated_at = now()
   where status = 'waiting' and player1 = uid and created_at < now() - interval '30 minutes';
end $$;

create function private.current_game(uid uuid) returns public.games
language sql stable security definer set search_path = '' as $$
  select * from public.games
   where uid in (player1, player2) and status in ('waiting', 'active')
   order by created_at desc limit 1
$$;

create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first'; end if;
  return auth.uid();
end $$;

-- =====================================================================
-- Public API (called by the app with supabase.rpc('name', {...}))
-- =====================================================================

-- The game this player is currently in (or waiting to start), if any.
create function public.my_current_game() returns public.games
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user();
begin
  perform private.cleanup_for(uid);
  return private.current_game(uid);
end $$;

-- Quick match: pair with someone waiting, or join the queue.
-- Call repeatedly (every ~2 s) while searching; returns the game once matched.
create function public.find_match() returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  eco jsonb := private.cfg('economy');
  stake int := (eco ->> 'pvp_entry')::int;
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
     and q.created_at > now() - interval '20 seconds'
     and p.diamonds >= stake
     and (private.current_game(q.user_id)).id is null
   order by q.created_at
   limit 1
   for update of q skip locked;

  if opp is null then
    insert into public.match_queue (user_id) values (uid)
      on conflict (user_id) do update set created_at = now();
    return null;
  end if;

  delete from public.match_queue where user_id in (uid, opp);
  -- Whoever waited longer moves first.
  insert into public.games (player1, player2, stake, prize)
  values (opp, uid, stake, (eco ->> 'pvp_prize')::int)
  returning * into g;
  return private.start_game(g.id);
end $$;

create function public.cancel_match() returns void
language sql security definer set search_path = '' as $$
  delete from public.match_queue where user_id = auth.uid();
$$;

-- Create a private room. Share the 6-letter code (or QR) with someone nearby,
-- or pass a friend's username to invite them directly.
create function public.create_room(invite_username text default null) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  eco jsonb := private.cfg('economy');
  stake int := (eco ->> 'pvp_entry')::int;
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
    -- No 0/O/1/I to avoid confusion when reading the code aloud.
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      into new_code from generate_series(1, 6);
    exit when not exists (select 1 from public.games where code = new_code and status in ('waiting', 'active'));
  end loop;
  -- Old finished games can keep their code; free it so the unique index allows reuse.
  update public.games set code = null where code = new_code;
  insert into public.games (code, player1, invitee, stake, prize)
  values (new_code, uid, inv, stake, (eco ->> 'pvp_prize')::int)
  returning * into g;
  return g;
end $$;

create function public.join_room(room_code text) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  g public.games;
begin
  perform private.cleanup_for(uid);
  select * into g from public.games
   where code = upper(trim(room_code)) and status = 'waiting'
   for update;
  if g.id is null then raise exception 'Room not found or already started'; end if;
  if g.player1 = uid then return g; end if;
  if (private.current_game(uid)).id is not null then
    raise exception 'Finish your current game first';
  end if;
  update public.games set player2 = uid, invitee = null where id = g.id;
  delete from public.match_queue where user_id in (uid, g.player1);
  return private.start_game(g.id);
end $$;

create function public.cancel_room(game_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.games set status = 'cancelled', updated_at = now()
   where id = game_id and status = 'waiting' and (player1 = auth.uid() or invitee = auth.uid());
$$;

create function public.make_move(game_id uuid, col int) returns public.games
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
  if col is null or col < 0 or col > 6 then raise exception 'Invalid column'; end if;
  t := g.timeouts;
  t[me] := 0;
  update public.games set timeouts = t where id = g.id returning * into g;
  return private.apply_move(g, col, me);
end $$;

-- Called by either player's app when the 15 s turn timer runs out.
-- The server checks the clock itself, then plays an automatic move.
-- A player who times out `max_timeouts` times in a row loses.
create function public.claim_timeout(game_id uuid) returns public.games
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
  select array_agg(x) into cols from generate_series(0, 6) x where private.drop_row(g.board, x) >= 0;
  c := cols[1 + floor(random() * array_length(cols, 1))::int];
  return private.apply_move(g, c, slow);
end $$;

-- Leaving a game early = you lose and the opponent gets the diamonds.
create function public.forfeit_game(game_id uuid) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  g public.games;
begin
  select * into g from public.games where id = game_id for update;
  if g.id is null or uid not in (g.player1, g.player2) then raise exception 'Game not found'; end if;
  if g.status <> 'active' then return g; end if;
  return private.finish_game(g, case when uid = g.player1 then 2 else 1 end::smallint, 'left', null);
end $$;

-- ---------------------------------------------------------------------
-- Practice vs computer: diamonds for wins.
-- The app sends the full move list; the server replays it to make sure
-- it is a legal game that the player really won. A daily cap and a
-- minimum game time stop people from farming fake wins.
-- ---------------------------------------------------------------------
create function public.start_ai_game(difficulty text, human smallint default 1) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  sid uuid;
begin
  insert into public.ai_sessions (user_id, difficulty, human) values (uid, difficulty, human)
  returning id into sid;
  return sid;
end $$;

create function public.claim_ai_win(session_id uuid, moves int[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  s public.ai_sessions;
  eco jsonb := private.cfg('economy');
  b smallint[] := array_fill(0::smallint, array[42]);
  p smallint := 1;
  r int; i int; n int;
  winner smallint := 0;
  reward int; cap int; earned int;
  prof public.profiles;
begin
  select * into s from public.ai_sessions where id = session_id and user_id = uid for update;
  if s.id is null or s.claimed then raise exception 'Invalid practice game'; end if;
  n := coalesce(array_length(moves, 1), 0);
  if n < 7 then raise exception 'Invalid practice game'; end if;
  -- The human needs at least ~0.4 s per own move; instant "wins" are rejected.
  if now() - s.created_at < make_interval(secs => (n / 2) * 0.4) then
    raise exception 'Game was too fast to be real';
  end if;
  for i in 1..n loop
    if winner <> 0 then raise exception 'Moves continue after the game ended'; end if;
    r := private.drop_row(b, moves[i]);
    if r = -1 then raise exception 'Illegal move'; end if;
    b[r * 7 + moves[i] + 1] := p;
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

-- ---------------------------------------------------------------------
-- Daily login reward + streak (turn off: app_config daily_reward.enabled = false)
-- ---------------------------------------------------------------------
create function public.claim_daily_reward() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  dr jsonb := private.cfg('daily_reward');
  prof public.profiles;
  new_streak int;
  reward int;
begin
  if not coalesce((dr ->> 'enabled')::boolean, false) then
    return jsonb_build_object('enabled', false, 'claimed', false);
  end if;
  select * into prof from public.profiles where id = uid for update;
  if prof.last_daily = current_date then
    return jsonb_build_object('enabled', true, 'claimed', false, 'streak', prof.streak);
  end if;
  new_streak := case when prof.last_daily = current_date - 1 then prof.streak + 1 else 1 end;
  reward := (dr ->> 'base')::int
            + least(new_streak - 1, (dr ->> 'streak_cap')::int) * (dr ->> 'streak_bonus')::int;
  update public.profiles
     set diamonds = diamonds + reward, last_daily = current_date, streak = new_streak
   where id = uid;
  return jsonb_build_object('enabled', true, 'claimed', true, 'reward', reward, 'streak', new_streak);
end $$;

-- ---------------------------------------------------------------------
-- Friends
-- ---------------------------------------------------------------------
create function public.send_friend_request(friend_username text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  fid uuid;
begin
  select id into fid from public.profiles where lower(username) = lower(friend_username);
  if fid is null then raise exception 'No player called %', friend_username; end if;
  if fid = uid then raise exception 'You cannot add yourself'; end if;
  -- If they already asked me, this accepts their request.
  update public.friendships set status = 'accepted' where user_id = fid and friend_id = uid;
  if found then return 'accepted'; end if;
  insert into public.friendships (user_id, friend_id) values (uid, fid) on conflict do nothing;
  return 'sent';
end $$;

create function public.respond_friend_request(other_id uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user();
begin
  if accept then
    update public.friendships set status = 'accepted'
     where user_id = other_id and friend_id = uid and status = 'pending';
  else
    delete from public.friendships where user_id = other_id and friend_id = uid and status = 'pending';
  end if;
end $$;

create function public.remove_friend(other_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.friendships
   where (user_id = auth.uid() and friend_id = other_id)
      or (user_id = other_id and friend_id = auth.uid());
$$;

create function public.list_friends()
returns table (id uuid, username text, level int, status text, incoming boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, public.level_for_xp(p.xp), f.status, f.friend_id = auth.uid()
    from public.friendships f
    join public.profiles p on p.id = case when f.user_id = auth.uid() then f.friend_id else f.user_id end
   where auth.uid() in (f.user_id, f.friend_id)
   order by f.status desc, p.username
$$;

-- ---------------------------------------------------------------------
-- Leaderboards: period = 'all' | 'month' | 'week' (calendar, UTC)
-- ---------------------------------------------------------------------
create function public.get_leaderboard(period text default 'all')
returns table (rank bigint, username text, level int, points bigint, wins int)
language sql stable security definer set search_path = '' as $$
  with pts as (
    select e.user_id, sum(e.points) as points
      from public.score_events e
     where period = 'all'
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

-- ---------------------------------------------------------------------
-- Permissions: internal helpers are off limits; public API needs sign-in.
-- ---------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.username_available(text) to anon;
grant execute on function public.get_leaderboard(text) to anon;
grant select on public.profiles to anon;
create policy "profiles readable by visitors" on public.profiles for select to anon using (true);
