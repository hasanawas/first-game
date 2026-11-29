-- Database tests. Each block raises an error (and stops the run) if a rule is broken.
\set QUIET on
\o /dev/null
insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"username":"Alice"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"username":"bob_99"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"username":"carol"}');

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, false);
$$;
create function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'TEST FAILED: %', msg; end if; end $$;

\echo '- sign-up creates a profile with 50 diamonds'
select pg_temp.check((select diamonds from profiles where username = 'Alice') = 50, 'start diamonds');
select pg_temp.check(not username_available('alice'), 'usernames are case-insensitive');
select pg_temp.check(username_available('newbie'), 'free username');
select pg_temp.check(not username_available('no spaces'), 'bad username rejected');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

\echo '- players cannot edit their own diamonds directly'
do $$ begin
  update profiles set diamonds = 99999;
  raise exception 'TEST FAILED: direct update allowed';
exception when insufficient_privilege then null;
end $$;

\echo '- quick match pairs two players and takes the entry fee'
select pg_temp.check(find_match() is null, 'first player waits');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((find_match()).status = 'active', 'second player is matched');
select pg_temp.check((select diamonds from profiles where username = 'Alice') = 40, 'entry fee taken from Alice');
select pg_temp.check((select diamonds from profiles where username = 'bob_99') = 40, 'entry fee taken from Bob');

\echo '- only the player whose turn it is may move'
do $$
declare g games;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  g := my_current_game();
  perform pg_temp.check(g.player1 = '00000000-0000-0000-0000-00000000000a', 'waiting player goes first');
  begin
    perform make_move(g.id, 3);
    raise exception 'TEST FAILED: moved out of turn';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
end $$;

\echo '- outsiders cannot see the game'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from games) = 0, 'carol sees no games');

\echo '- five in a row wins and pays the prize'
do $$
declare g games; i int;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  g := my_current_game();
  -- Alice: 0,1,2,3,4 on the bottom row. Bob: stacks on top.
  for i in 0..4 loop
    perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
    g := make_move(g.id, i);
    exit when g.status = 'finished';
    perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
    g := make_move(g.id, i);
  end loop;
  perform pg_temp.check(g.status = 'finished' and g.winner = 1 and g.end_reason = 'line', 'alice wins');
  perform pg_temp.check(array_length(g.win_cells, 1) = 5, 'win cells returned');
  perform pg_temp.check(array_length(g.board, 1) = 80, 'board is 10 x 8');
end $$;
select pg_temp.check((select diamonds from profiles where username = 'Alice') = 60, 'winner got 20');
select pg_temp.check((select diamonds from profiles where username = 'bob_99') = 40, 'loser keeps 40');
select pg_temp.check((select wins from profiles where username = 'Alice') = 1, 'win counted');
select pg_temp.check((select points from get_leaderboard('week') where username = 'Alice') = 3, 'weekly leaderboard');
select pg_temp.check((select points from get_leaderboard('day') where username = 'Alice') = 3, 'daily leaderboard');
select pg_temp.check((select points from get_leaderboard('all') limit 1) = 3, 'all-time leaderboard');

\echo '- room codes, child-safe chat and leaving early (forfeit)'
do $$
declare g games; code text;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  g := create_room();
  code := g.code;
  perform pg_temp.check(length(code) = 6 and g.status = 'waiting', 'room created');
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  g := join_room(lower(code));
  perform pg_temp.check(g.status = 'active', 'joined by code');
  insert into game_messages (game_id, kind, body) values (g.id, 'emoji', '👍');
  insert into game_messages (game_id, kind, body) values (g.id, 'text', 'Good game!');
  begin
    insert into game_messages (game_id, kind, body) values (g.id, 'text', 'what is your address?');
    raise exception 'TEST FAILED: free text allowed in chat';
  exception when check_violation then null;
  end;
  g := forfeit_game(g.id);
  perform pg_temp.check(g.winner = 1 and g.end_reason = 'left', 'leaver loses');
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  perform pg_temp.check((select count(*) from game_messages) = 0, 'bob cannot read their chat');
  begin
    insert into game_messages (game_id, kind, body) values (g.id, 'phrase', 'Hello!');
    raise exception 'TEST FAILED: outsider chatted';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.check((select diamonds from profiles where username = 'Alice') = 70, 'forfeit pays the winner');
select pg_temp.check((select diamonds from profiles where username = 'carol') = 40, 'leaver lost entry');

\echo '- turn timer: running out of time loses the game'
do $$
declare g games;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  g := create_room();
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  g := join_room(g.code);
  g := claim_timeout(g.id);
  perform pg_temp.check(g.status = 'active', 'nothing happens before the deadline');
  reset role;
  update games set turn_deadline = now() - interval '1 second' where id = g.id;
  set role authenticated;
  g := claim_timeout(g.id);
  perform pg_temp.check(g.status = 'finished' and g.winner = 2 and g.end_reason = 'timeout', 'time up: the other player wins');
end $$;

\echo '- super hard robot wins pay 10'
do $$
declare sid uuid; res jsonb;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  sid := start_ai_game('super', 1::smallint);
  reset role;
  update ai_sessions set created_at = now() - interval '1 minute' where id = sid;
  set role authenticated;
  res := claim_ai_win(sid, array[0, 8, 1, 8, 2, 8, 3, 7, 4]);
  perform pg_temp.check((res ->> 'reward')::int = 10, 'super hard win pays 10');
  reset role;
end $$;

\echo '- practice wins vs computer pay diamonds once, only for real wins'
do $$
declare sid uuid; res jsonb; before int;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  before := (select diamonds from profiles where username = 'carol');
  sid := start_ai_game('hard', 1::smallint);
  reset role;
  update ai_sessions set created_at = now() - interval '1 minute' where id = sid;
  set role authenticated;
  begin
    perform claim_ai_win(sid, array[0, 8, 1, 8, 2, 8, 3, 7, 5]);  -- not a win
    raise exception 'TEST FAILED: fake win paid';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
  res := claim_ai_win(sid, array[0, 8, 1, 8, 2, 8, 3, 7, 4]);
  perform pg_temp.check((res ->> 'reward')::int = 6, 'hard win pays 6');
  perform pg_temp.check((select diamonds from profiles where username = 'carol') = before + 6, 'diamonds added');
  begin
    perform claim_ai_win(sid, array[0, 8, 1, 8, 2, 8, 3, 7, 4]);
    raise exception 'TEST FAILED: claimed twice';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
  sid := start_ai_game('easy', 1::smallint);
  begin
    perform claim_ai_win(sid, array[0, 8, 1, 8, 2, 8, 3, 7, 4]);
    raise exception 'TEST FAILED: instant win paid';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
end $$;

\echo '- daily reward, streak, and the on/off switch'
do $$
declare res jsonb;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  res := claim_daily_reward();
  perform pg_temp.check((res ->> 'claimed')::boolean and (res ->> 'reward')::int = 5, 'first daily reward');
  res := claim_daily_reward();
  perform pg_temp.check(not (res ->> 'claimed')::boolean, 'only once per day');
  reset role;
  update profiles set last_daily = current_date - 1, streak = 3 where username = 'bob_99';
  set role authenticated;
  res := claim_daily_reward();
  perform pg_temp.check((res ->> 'streak')::int = 4 and (res ->> 'reward')::int = 11, 'streak bonus');
  reset role;
  update app_config set value = jsonb_set(value, '{enabled}', 'false') where key = 'daily_reward';
  update profiles set last_daily = current_date - 1 where username = 'bob_99';
  set role authenticated;
  res := claim_daily_reward();
  perform pg_temp.check(not (res ->> 'enabled')::boolean, 'switch turns it off');
end $$;

\echo '- friends'
do $$
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  perform pg_temp.check(send_friend_request('BOB_99') = 'sent', 'request sent');
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  perform pg_temp.check((select incoming from list_friends() where username = 'Alice'), 'bob sees incoming');
  perform respond_friend_request('00000000-0000-0000-0000-00000000000a', true);
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  perform pg_temp.check((select status from list_friends() where username = 'bob_99') = 'accepted', 'friends now');
end $$;

\echo '- not enough diamonds = cannot play online'
do $$
begin
  reset role;
  update profiles set diamonds = 3 where username = 'carol';
  set role authenticated;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  begin
    perform find_match();
    raise exception 'TEST FAILED: broke player matched';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
end $$;

\echo '- internal helpers cannot be called by players'
do $$ begin
  perform private.cfg('economy');
  raise exception 'TEST FAILED: private schema reachable';
exception when insufficient_privilege then null;
end $$;

\echo '- matches vs computer players: same entry and prize, fair checks'
do $$
declare mid uuid; res jsonb; before int;
begin
  reset role;
  update profiles set diamonds = 100 where username = 'carol';
  set role authenticated;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  mid := start_bot_match('medium', 1::smallint);
  perform pg_temp.check((select diamonds from profiles where username = 'carol') = 90, 'entry taken');
  begin
    perform finish_bot_match(mid, array[0, 8, 1, 8, 2, 8, 3, 7, 4]);
    raise exception 'TEST FAILED: instant bot win paid';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
  reset role;
  update bot_matches set created_at = now() - interval '1 minute' where id = mid;
  set role authenticated;
  begin
    perform finish_bot_match(mid, array[0, 8, 1]);
    raise exception 'TEST FAILED: unfinished game accepted';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
  res := finish_bot_match(mid, array[0, 8, 1, 8, 2, 8, 3, 7, 4]);
  perform pg_temp.check(res ->> 'result' = 'win' and (res ->> 'paid')::int = 20, 'win pays the prize');
  perform pg_temp.check((select diamonds from profiles where username = 'carol') = 110, 'diamonds after win');
  mid := start_bot_match('hard', 1::smallint);
  res := finish_bot_match(mid, null, true);
  perform pg_temp.check(res ->> 'result' = 'loss' and (select diamonds from profiles where username = 'carol') = 100, 'leaving loses the entry');
  begin
    perform finish_bot_match(mid, null, true);
    raise exception 'TEST FAILED: finished twice';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
end $$;

\echo '- 20 second timer'
select pg_temp.check((select (value ->> 'turn_seconds')::int from app_config where key = 'economy') = 20, 'turn is 20 s');

\echo '- coin designs: unlock by level, or buy with diamonds'
do $$
declare res jsonb;
begin
  reset role;
  update profiles set diamonds = 250, xp = 0 where username = 'carol';
  set role authenticated;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  perform pg_temp.check(use_coin('classic') = 'classic', 'classic is free');
  begin
    perform use_coin('gold');
    raise exception 'TEST FAILED: used a locked coin';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
  res := buy_coin('gold');
  perform pg_temp.check((res ->> 'diamonds')::int = 50 and res ->> 'coin_design' = 'gold', 'gold bought for 200');
  begin
    perform buy_coin('gold');
    raise exception 'TEST FAILED: bought twice';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
  begin
    perform buy_coin('rainbow');
    raise exception 'TEST FAILED: bought without enough diamonds';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
  reset role;
  update profiles set xp = 200 where username = 'carol';  -- level 3
  set role authenticated;
  perform pg_temp.check(use_coin('star') = 'star', 'level 3 unlocks the star coin');
  begin
    update profiles set coin_design = 'rainbow' where username = 'carol';
    raise exception 'TEST FAILED: player changed their profile directly';
  exception when insufficient_privilege then null;
  end;
end $$;

\echo '- game modes: 4 in a row (7x6), 6 in a row (10x8), matched by mode'
do $$
declare sid uuid; res jsonb; g games; i int;
begin
  reset role;
  update profiles set diamonds = 100;
  set role authenticated;
  -- practice in 4-in-a-row mode
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  sid := start_ai_game('easy', 1::smallint, 4);
  reset role;
  update ai_sessions set created_at = now() - interval '1 minute' where id = sid;
  set role authenticated;
  res := claim_ai_win(sid, array[0, 6, 1, 6, 2, 6, 3]);
  perform pg_temp.check((res ->> 'reward')::int = 2, '4 in a row wins in mode 4');
  -- online: different modes do not get matched together
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  perform pg_temp.check(find_match(6) is null, 'alice waits for a 6 game');
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  perform pg_temp.check(find_match(4) is null, 'bob (mode 4) is not matched with alice (mode 6)');
  perform cancel_match();
  g := find_match(6);
  perform pg_temp.check(g.status = 'active' and g.mode = 6 and array_length(g.board, 1) = 130, '6 game on a 13x10 board');
  perform pg_temp.check(g.turn_deadline > now() + interval '20 seconds', 'first move gets 20 s + 3');
  -- Alice (player 1) lines up 0..5 on the bottom row; Bob stacks on column 9.
  for i in 0..5 loop
    perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
    g := make_move(g.id, i);
    exit when g.status = 'finished';
    perform pg_temp.check(i < 5, 'five is not enough in mode 6');
    perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
    g := make_move(g.id, case when i < 4 then 9 else 8 end);
  end loop;
  perform pg_temp.check(g.status = 'finished' and g.winner = 1 and array_length(g.win_cells, 1) = 6, 'six in a row wins');
  begin
    perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
    g := create_room(null, 4);
    perform pg_temp.check(g.mode = 4 and array_length(g.board, 1) = 42, 'room in mode 4');
    perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
    g := join_room(g.code);
    perform pg_temp.check(g.turn_deadline > now() + interval '100 seconds', 'no-timer mode only has the long idle limit');
    perform make_move(g.id, 9);
    raise exception 'TEST FAILED: column 9 allowed on a 7-wide board';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
end $$;

\echo '- rematch: same game type, the other player says yes, turns swap'
do $$
declare old games; g games; g2 games;
begin
  reset role;
  update profiles set diamonds = 200 where username in ('Alice', 'bob_99');
  set role authenticated;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  old := create_room(null, 6);
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  old := join_room(old.code);
  begin
    perform request_rematch(old.id);
    raise exception 'TEST FAILED: rematch before the game ended';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
  old := forfeit_game(old.id);
  -- Bob asks for a rematch.
  g := request_rematch(old.id);
  perform pg_temp.check(g.status = 'waiting' and g.mode = 6 and g.rematch_of = old.id, 'rematch room has the same game type');
  perform pg_temp.check(g.invitee = '00000000-0000-0000-0000-00000000000a', 'the other player is invited');
  perform pg_temp.check((request_rematch(old.id)).id = g.id, 'asking twice gives the same request');
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  begin
    perform request_rematch(old.id);
    raise exception 'TEST FAILED: outsider asked for a rematch';
  exception when others then
    if sqlerrm like 'TEST FAILED%' then raise; end if;
  end;
  -- Alice taps Rematch too: the game starts.
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  g2 := request_rematch(old.id);
  perform pg_temp.check(g2.id = g.id and g2.status = 'active', 'second tap starts the rematch');
  perform pg_temp.check(g2.player1 = old.player2 and g2.player2 = old.player1, 'the player who went second now goes first');
  perform pg_temp.check(array_length(g2.board, 1) = 130, 'rematch board is 13 x 10');
end $$;
select pg_temp.check((select diamonds from profiles where username = 'bob_99') = 180, 'rematch takes the normal entry fee');

\echo '- a player can delete their own account and everything linked to it'
reset role;
insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000dd', '{"username":"leaving"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000dd');
select delete_my_account();
reset role;
select pg_temp.check(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000dd'), 'login deleted');
select pg_temp.check(not exists (select 1 from profiles where username = 'leaving'), 'profile deleted');
select pg_temp.check(exists (select 1 from profiles where username = 'Alice'), 'other players untouched');
