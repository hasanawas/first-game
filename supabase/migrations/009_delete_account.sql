-- Coin Clash 009: players can delete their own account (Google Play requires this).
-- Run this once in the Supabase SQL Editor (after 001-008).
-- Deleting the login also deletes the profile, scores, friends and games
-- (every table is linked to it with "on delete cascade").

create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Please sign in first'; end if;
  delete from auth.users where id = uid;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
