-- Child-safe chat: only emojis and ready-made phrases can be sent.
-- How to use: Supabase -> SQL Editor -> New query, paste this file, Run.
-- Keep the two lists in sync with src/game/chat.ts.

delete from public.game_messages
 where body not in ('👍', '😂', '😮', '😢', '🔥', '👏', '🎉', '😎', '🙈', '🤝',
                    'Hello!', 'Good luck!', 'Nice move!', 'Wow!', 'Oops!', 'Good game!', 'Thanks!', 'Play again?');

alter table public.game_messages drop constraint if exists game_messages_kind_check;
alter table public.game_messages
  add constraint game_messages_kind_check check (kind in ('emoji', 'phrase', 'text'));
alter table public.game_messages
  add constraint game_messages_safe_body check (
    (kind = 'emoji' and body in ('👍', '😂', '😮', '😢', '🔥', '👏', '🎉', '😎', '🙈', '🤝'))
    or (kind in ('phrase', 'text') and body in ('Hello!', 'Good luck!', 'Nice move!', 'Wow!', 'Oops!', 'Good game!', 'Thanks!', 'Play again?'))
  );
