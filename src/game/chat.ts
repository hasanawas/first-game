// Child-safe chat: players can only send these. The server checks the same
// list (supabase/migrations/002_safe_chat.sql), so nothing else can be sent.
export const CHAT_EMOJIS = ['👍', '😂', '😮', '😢', '🔥', '👏', '🎉', '😎', '🙈', '🤝'];
export const CHAT_PHRASES = ['Hello!', 'Good luck!', 'Nice move!', 'Wow!', 'Oops!', 'Good game!', 'Thanks!', 'Play again?'];
