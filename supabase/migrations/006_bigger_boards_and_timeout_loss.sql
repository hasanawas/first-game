-- Coin Clash 006: bigger boards and "time up = you lose".
-- Run this once in the Supabase SQL Editor (after 001-005).
--
-- 1. Bigger boards so 5 and 6 in a row don't end in a draw so often:
--      4 in a row  7 x 6   (42 holes, unchanged)
--      5 in a row 10 x 8   (80 holes, was 9 x 7)
--      6 in a row 13 x 10  (130 holes, was 10 x 8)
-- 2. If a player's move time runs out, the other player wins straight away
--    (before, a coin was dropped for them and they only lost after 3 time-outs).

create or replace function private.mode_cols(m int) returns int
language sql immutable set search_path = '' as $$
  select case m when 4 then 7 when 6 then 13 else 10 end
$$;

create or replace function private.mode_rows(m int) returns int
language sql immutable set search_path = '' as $$
  select case m when 4 then 6 when 6 then 10 else 8 end
$$;

-- The mode of a board, from its size (42, 80 or 130 holes).
-- Best run when nobody is in the middle of a 5 or 6 in a row online game.
create or replace function private.board_mode(b smallint[]) returns int
language sql immutable set search_path = '' as $$
  select case array_length(b, 1) when 42 then 4 when 130 then 6 else 5 end
$$;

-- One time-out now loses the game.
update public.app_config
   set value = jsonb_set(value, '{max_timeouts}', '1')
 where key = 'economy';
