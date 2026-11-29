-- Coin Clash 007: a "Super Hard" robot level.
-- Run this once in the Supabase SQL Editor (after 001-006).
--
-- Beating the Super Hard robot pays 10 diamonds and 30 XP
-- (Easy 2 / Medium 4 / Hard 6 diamonds stay the same; the daily limit still applies).

alter table public.ai_sessions drop constraint if exists ai_sessions_difficulty_check;
alter table public.ai_sessions add constraint ai_sessions_difficulty_check
  check (difficulty in ('easy', 'medium', 'hard', 'super'));

alter table public.bot_matches drop constraint if exists bot_matches_difficulty_check;
alter table public.bot_matches add constraint bot_matches_difficulty_check
  check (difficulty in ('easy', 'medium', 'hard', 'super'));

update public.app_config
   set value = jsonb_set(value, '{ai_reward,super}', '10')
 where key = 'economy';

update public.app_config
   set value = jsonb_set(value, '{ai,super}', '30')
 where key = 'xp';
