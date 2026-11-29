-- Coin Clash 010: Rematch after an online game.
-- Run this once in the Supabase SQL Editor (after 001-009).
--
-- After a game, either player can tap "Rematch". The first tap makes a new room
-- for the same game type (4, 5 or 6 in a row) and sends the other player a request.
-- When the other player says yes (or taps Rematch too), the new game starts and the
-- player who went second last time goes first. Entry fee and prize are the same as
-- any online game.

alter table public.games add column if not exists rematch_of uuid references public.games (id) on delete set null;

create or replace function public.request_rematch(game_id uuid) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  eco jsonb := private.cfg('economy');
  stake int := (eco ->> 'pvp_entry')::int;
  old public.games;
  opp uuid;
  g public.games;
  new_code text;
begin
  -- Locking the finished game means two taps at the same moment are handled one after the other.
  select * into old from public.games where id = game_id for update;
  if old.id is null or old.player2 is null or uid not in (old.player1, old.player2) then
    raise exception 'Game not found';
  end if;
  if old.status <> 'finished' then raise exception 'The game is not over yet'; end if;
  opp := case when uid = old.player1 then old.player2 else old.player1 end;
  perform private.cleanup_for(uid);

  -- The other player already asked: say yes and start.
  select * into g from public.games
   where rematch_of = old.id and status = 'waiting' and player1 = opp and invitee = uid
   for update;
  if g.id is not null then
    if (private.current_game(uid)).id is not null then
      raise exception 'Finish your current game first';
    end if;
    -- Take turns going first: whoever went second last time goes first now.
    update public.games set player1 = old.player2, player2 = old.player1, invitee = null where id = g.id;
    delete from public.match_queue where user_id in (uid, opp);
    return private.start_game(g.id);
  end if;

  -- We already asked: give back the same request.
  select * into g from public.games
   where rematch_of = old.id and status in ('waiting', 'active') and uid in (player1, player2)
   order by created_at desc limit 1;
  if g.id is not null then return g; end if;

  if (private.current_game(uid)).id is not null then
    raise exception 'Finish your current game first';
  end if;
  if (select diamonds from public.profiles where id = uid) < stake then
    raise exception 'You need % diamonds to play online. Beat the computer to earn more!', stake;
  end if;
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      into new_code from generate_series(1, 6);
    exit when not exists (select 1 from public.games where code = new_code and status in ('waiting', 'active'));
  end loop;
  update public.games set code = null where code = new_code;
  insert into public.games (code, player1, invitee, stake, prize, mode, board, rematch_of)
  values (new_code, uid, opp, stake, (eco ->> 'pvp_prize')::int, old.mode, private.empty_board(old.mode), old.id)
  returning * into g;
  return g;
end $$;

revoke execute on function public.request_rematch(uuid) from public, anon;
grant execute on function public.request_rematch(uuid) to authenticated;
