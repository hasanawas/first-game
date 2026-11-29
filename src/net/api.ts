// Everything that talks to the online backend (Supabase) lives here.
// If the two settings below are missing, the game still works offline
// (practice vs computer and two players on one phone).
import { createClient, SupabaseClient, Session } from '@supabase/supabase-js';
import type { Board } from '../game/board';

const URL = cleanUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim().replace(/^["']|["']$/g, '') || undefined;

/** Accept the Project URL even if it was pasted with extra bits like "/rest/v1/", spaces or quotes. */
export function cleanUrl(raw: string | undefined): string | undefined {
  const s = raw?.trim().replace(/^["']|["']$/g, '');
  if (!s) return undefined;
  try {
    return new globalThis.URL(/^https?:\/\//.test(s) ? s : `https://${s}`).origin;
  } catch {
    return undefined;
  }
}
// Players sign in with a username. Supabase needs an email, so we make a private
// pretend address from the username. No emails are ever sent to it.
const EMAIL_DOMAIN = 'players.coinclash.game';

export const online = Boolean(URL && KEY);
export const sb: SupabaseClient | null = online ? createClient(URL!, KEY!) : null;

export interface Profile {
  id: string;
  username: string;
  diamonds: number;
  xp: number;
  wins: number;
  losses: number;
  draws: number;
  ai_wins: number;
  streak: number;
  coin_design: string;
  owned_coins?: string[];
}

export interface Game {
  id: string;
  code: string | null;
  player1: string;
  player2: string | null;
  invitee: string | null;
  status: 'waiting' | 'active' | 'finished' | 'cancelled';
  board: Board;
  moves: number[];
  turn: 1 | 2;
  turn_deadline: string | null;
  timeouts: number[];
  winner: 0 | 1 | 2 | null;
  win_cells: number[] | null;
  end_reason: string | null;
  mode?: 4 | 5 | 6; // missing before migration 005: then work it out from the board size
  rematch_of?: string | null; // the finished game this one is a rematch of (migration 010)
  stake: number;
  prize: number;
  updated_at: string;
}

export interface ChatMessage {
  id: number;
  game_id: string;
  user_id: string;
  kind: 'text' | 'emoji' | 'phrase';
  body: string;
  created_at: string;
}

function client(): SupabaseClient {
  if (!sb) throw new Error('Online play is not set up yet');
  return sb;
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await client().rpc(fn, args);
  if (error) throw new Error(friendly(error.message));
  return data as T;
}

function friendly(msg: string): string {
  if (/Invalid login credentials/i.test(msg)) return 'Wrong username or password';
  if (/already registered/i.test(msg)) return 'That username is taken';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'No internet connection';
  // Supabase only checks the address when it tries to send an email, which means
  // "Confirm email" is still switched on in the Supabase dashboard.
  if (/Email address .* is invalid|confirmation email/i.test(msg))
    return 'Sign-up is not set up yet: the game owner must turn off "Confirm email" in Supabase (Authentication → Sign In / Providers → Email).';
  if (/Could not find the function public\.(find_match|create_room|start_ai_game|start_bot_match)/i.test(msg))
    return 'Game modes are not switched on yet: the game owner must run 005_game_modes.sql in Supabase.';
  if (/Could not find the function public\.request_rematch/i.test(msg))
    return 'Rematch is not switched on yet: the game owner must run 010_rematch.sql in Supabase.';
  if (/Could not find the function public\.delete_my_account/i.test(msg))
    return 'Deleting accounts is not set up yet: the game owner must run 009_delete_account.sql in Supabase.';
  if (/Could not find the function public\.(buy_coin|use_coin)/i.test(msg))
    return 'The coin shop is not switched on yet: the game owner must run 004_five_in_a_row_and_coins.sql in Supabase.';
  return msg;
}

const emailFor = (username: string) => `${username.trim().toLowerCase()}@${EMAIL_DOMAIN}`;

export const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

// ---------------- Accounts ----------------
let session: Session | null = null;
let profile: Profile | null = null;
const listeners = new Set<() => void>();

export const me = () => profile;
export const myId = () => session?.user.id ?? null;
export const onProfileChange = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit = () => listeners.forEach((f) => f());

export async function initAuth() {
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  session = data.session;
  if (session) await refreshProfile();
  sb.auth.onAuthStateChange((_e, s) => {
    session = s;
    if (!s) {
      profile = null;
      emit();
    }
  });
}

export async function refreshProfile() {
  if (!sb || !session) return null;
  const { data } = await sb.from('profiles').select('*').eq('id', session.user.id).single();
  profile = (data as Profile) ?? null;
  emit();
  return profile;
}

export async function signUp(username: string, password: string) {
  if (!USERNAME_RE.test(username)) throw new Error('Username: 3-16 letters, numbers or _');
  if (password.length < 6) throw new Error('Password must be at least 6 characters');
  if (!(await rpc<boolean>('username_available', { name: username }))) throw new Error('That username is taken');
  const { data, error } = await client().auth.signUp({
    email: emailFor(username),
    password,
    options: { data: { username } },
  });
  if (error) throw new Error(friendly(error.message));
  if (!data.session) throw new Error('Account created, but sign-in failed. Ask the admin to turn off "Confirm email" in Supabase.');
  session = data.session;
  await refreshProfile();
}

export async function signIn(username: string, password: string) {
  const { data, error } = await client().auth.signInWithPassword({ email: emailFor(username), password });
  if (error) throw new Error(friendly(error.message));
  session = data.session;
  await refreshProfile();
}

export async function signOut() {
  await sb?.auth.signOut();
  session = null;
  profile = null;
  emit();
}

/** Deletes the signed-in player's account and all their data, then signs out. */
export async function deleteAccount() {
  await rpc('delete_my_account');
  await signOut();
}

// ---------------- Rewards ----------------
export const claimDaily = () =>
  rpc<{ enabled: boolean; claimed: boolean; reward?: number; streak?: number }>('claim_daily_reward');

export const startAiGame = (difficulty: string, human: 1 | 2, mode: number) => rpc<string>('start_ai_game', { difficulty, human, mode });
export const claimAiWin = (sessionId: string, moves: number[]) =>
  rpc<{ reward: number; diamonds: number; xp: number; capped: boolean }>('claim_ai_win', { session_id: sessionId, moves });

// ---------------- Online games ----------------
export const currentGame = () => rpc<Game | null>('my_current_game').then(nullIfEmpty);
export const findMatch = (mode: number) => rpc<Game | null>('find_match', { mode }).then(nullIfEmpty);
export const cancelMatch = () => rpc<void>('cancel_match');
export const createRoom = (inviteUsername: string | null, mode: number) => rpc<Game>('create_room', { invite_username: inviteUsername, mode });
export const joinRoom = (code: string) => rpc<Game>('join_room', { room_code: code });
export const cancelRoom = (id: string) => rpc<void>('cancel_room', { game_id: id });
export const makeMove = (id: string, col: number) => rpc<Game>('make_move', { game_id: id, col });
export const claimTimeout = (id: string) => rpc<Game>('claim_timeout', { game_id: id });
/** Ask the other player for a rematch, or say yes if they already asked. */
export const requestRematch = (id: string) => rpc<Game>('request_rematch', { game_id: id });
export const forfeit = (id: string) => rpc<Game>('forfeit_game', { game_id: id });

// A function returning a row type gives back an all-null object when there is no row.
function nullIfEmpty(g: Game | null): Game | null {
  return g && g.id ? g : null;
}

export async function getGame(id: string): Promise<Game | null> {
  const { data } = await client().from('games').select('*').eq('id', id).maybeSingle();
  return data as Game | null;
}

export async function getProfiles(ids: string[]): Promise<Record<string, Profile>> {
  const { data } = await client().from('profiles').select('*').in('id', ids);
  return Object.fromEntries((data as Profile[] | null ?? []).map((p) => [p.id, p]));
}

export async function invitesForMe(): Promise<(Game & { from: string })[]> {
  const uid = myId();
  if (!uid) return [];
  const { data } = await client()
    .from('games')
    .select('*')
    .eq('invitee', uid)
    .eq('status', 'waiting')
    .order('created_at', { ascending: false });
  const games = (data as Game[] | null) ?? [];
  const names = await getProfiles(games.map((g) => g.player1));
  return games.map((g) => ({ ...g, from: names[g.player1]?.username ?? '?' }));
}

/** Live updates for one game. Returns a function that stops listening. */
export function watchGame(id: string, onGame: (g: Game) => void, onChat: (m: ChatMessage) => void) {
  const ch = client()
    .channel(`game-${id}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${id}` }, (p) =>
      onGame(p.new as Game),
    )
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_messages', filter: `game_id=eq.${id}` }, (p) =>
      onChat(p.new as ChatMessage),
    )
    .subscribe();
  return () => {
    client().removeChannel(ch);
  };
}

export async function sendChat(gameId: string, body: string, kind: 'text' | 'emoji') {
  const { error } = await client().from('game_messages').insert({ game_id: gameId, body: body.slice(0, 200), kind });
  if (error) throw new Error(friendly(error.message));
}

export async function chatHistory(gameId: string): Promise<ChatMessage[]> {
  const { data } = await client().from('game_messages').select('*').eq('game_id', gameId).order('id').limit(100);
  return (data as ChatMessage[] | null) ?? [];
}

// ---------------- Friends & leaderboards ----------------
export interface Friend {
  id: string;
  username: string;
  level: number;
  status: 'pending' | 'accepted';
  incoming: boolean;
}
export const listFriends = async () => (await rpc<Friend[] | null>('list_friends')) ?? [];
export const addFriend = (username: string) => rpc<'sent' | 'accepted'>('send_friend_request', { friend_username: username });
export const respondFriend = (id: string, accept: boolean) => rpc<void>('respond_friend_request', { other_id: id, accept });
export const removeFriend = (id: string) => rpc<void>('remove_friend', { other_id: id });

export interface LeaderRow {
  rank: number;
  username: string;
  level: number;
  points: number;
  wins: number;
}
export type Period = 'day' | 'week' | 'month' | 'all';
export const leaderboard = async (period: Period) => (await rpc<LeaderRow[] | null>('get_leaderboard', { period })) ?? [];

export async function economy(): Promise<{ pvp_entry: number; pvp_prize: number; ai_reward: Record<string, number>; turn_seconds: number }> {
  const fallback = { pvp_entry: 10, pvp_prize: 20, ai_reward: { easy: 2, medium: 4, hard: 6, super: 10 }, turn_seconds: 20 };
  if (!sb) return fallback;
  const { data } = await sb.from('app_config').select('value').eq('key', 'economy').maybeSingle();
  return (data?.value as any) ?? fallback;
}

// ---------------- Coin designs ----------------
/** Levels and prices of the coin designs, as set in app_config 'coins'. */
export async function coinConfig(): Promise<Record<string, { level: number; price: number }> | null> {
  if (!sb) return null;
  const { data } = await sb.from('app_config').select('value').eq('key', 'coins').maybeSingle();
  return (data?.value as any) ?? null;
}

export async function buyCoin(design: string) {
  const res = await rpc<{ diamonds: number; coin_design: string; owned_coins: string[] }>('buy_coin', { design });
  await refreshProfile();
  return res;
}

export async function useCoin(design: string) {
  await rpc<string>('use_coin', { design });
  await refreshProfile();
}

// ---------------- Player search & lobby ----------------
export interface PlayerHit {
  id: string;
  username: string;
  xp: number;
  wins: number;
}

export interface PlayerCard {
  id: string;
  username: string;
  xp: number;
  wins: number;
  losses: number;
  coin_design: string;
  created_at: string;
}
/** A player's public card: level, wins and losses, coin and when they joined. */
export async function playerCard(username: string): Promise<PlayerCard | null> {
  const { data, error } = await client()
    .from('profiles')
    .select('id, username, xp, wins, losses, coin_design, created_at')
    .ilike('username', username.replace(/[%_\\]/g, (m) => '\\' + m))
    .maybeSingle();
  if (error) throw new Error(friendly(error.message));
  return (data as PlayerCard | null) ?? null;
}

/** Players whose name starts with (or contains) the text typed so far. */
export async function searchPlayers(text: string): Promise<PlayerHit[]> {
  const q = text.trim().replace(/[%_\\]/g, '');
  if (!q) return [];
  const { data, error } = await client()
    .from('profiles')
    .select('id, username, xp, wins')
    .ilike('username', `%${q}%`)
    .neq('id', myId() ?? '')
    .order('xp', { ascending: false })
    .limit(12);
  if (error) throw new Error(friendly(error.message));
  const hits = (data as PlayerHit[] | null) ?? [];
  const lower = q.toLowerCase();
  // Names that start with the text come first.
  return hits.sort((a, b) => Number(!a.username.toLowerCase().startsWith(lower)) - Number(!b.username.toLowerCase().startsWith(lower)));
}

export interface LobbyPlayer {
  id: string;
  username: string;
  xp: number;
}
export interface LobbyInvite {
  from: LobbyPlayer;
  to: string;
  code: string;
  gameId: string;
  /** Game type: 4, 5 or 6 in a row. */
  mode?: number;
  /** Set when this is a rematch: the id of the game that just finished. */
  rematchOf?: string;
}

/**
 * Join the online lobby: see who is online right now (Supabase Realtime presence)
 * and send or receive game invites instantly. Returns functions to invite and to leave.
 */
export function joinLobby(onPlayers: (list: LobbyPlayer[]) => void, onInvite: (inv: LobbyInvite) => void) {
  const p = me();
  const ch = client().channel('lobby', { config: { presence: { key: p?.id ?? 'guest' } } });
  ch.on('presence', { event: 'sync' }, () => {
    const state = ch.presenceState<LobbyPlayer>();
    const seen = new Map<string, LobbyPlayer>();
    for (const metas of Object.values(state)) for (const m of metas) if (m.id && m.id !== p?.id) seen.set(m.id, { id: m.id, username: m.username, xp: m.xp });
    onPlayers([...seen.values()]);
  });
  ch.on('broadcast', { event: 'invite' }, ({ payload }) => {
    if (payload?.to === p?.id) onInvite(payload as LobbyInvite);
  });
  ch.subscribe((status) => {
    if (status === 'SUBSCRIBED' && p) ch.track({ id: p.id, username: p.username, xp: p.xp });
  });
  return {
    invite: (to: string, game: Game, rematchOf?: string) => {
      if (!p) return;
      const payload: LobbyInvite = {
        from: { id: p.id, username: p.username, xp: p.xp },
        to,
        code: game.code ?? '',
        gameId: game.id,
        mode: game.mode,
        rematchOf: rematchOf ?? game.rematch_of ?? undefined,
      };
      ch.send({ type: 'broadcast', event: 'invite', payload });
    },
    leave: () => {
      client().removeChannel(ch);
    },
  };
}

// ---------------- Matches vs computer players (same stakes as online) ----------------
export const startBotMatch = (difficulty: string, human: 1 | 2, mode: number) => rpc<string>('start_bot_match', { difficulty, human, mode });
export const finishBotMatch = (matchId: string, moves: number[] | null, forfeit = false) =>
  rpc<{ result: 'win' | 'loss' | 'draw'; paid: number; diamonds: number }>('finish_bot_match', { match_id: matchId, moves, forfeit });
