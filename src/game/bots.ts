// Computer players for the online list. They look and play like other players:
// ordinary usernames, a face, a level that grows over the weeks, their own
// stats and coin design, natural thinking time, small mistakes and the odd emoji.
// They never cheat: they use the same rules, timer and AI as "Play vs Robot".
import type { Difficulty } from './ai';
import { COINS } from './coins';

export interface Bot {
  id: string;
  name: string;
  face: string;
  level: Difficulty; // how well they play right now (follows lvl)
  lvl: number; // level shown next to the name (grows slowly over time)
  wins: number;
  losses: number;
  best: number; // best win streak
  since: string; // "Playing since" month
  fav: 4 | 5 | 6; // favourite game type
  chatty: number; // 0..1 how often they send an emoji or phrase
  speed: number; // thinking-time multiplier (0.7 fast .. 1.5 slow)
  slip: number; // 0..1 chance of a small mistake on a move
  coin: string; // coin design they play with (see coins.ts)
  sore: number; // 0..1 chance they leave instead of a rematch after losing
}

// Ordinary usernames, written the way kids and teens pick them.
const NAMES = [
  'nimesh_22', 'sara2012', 'kavya_m', 'dilan07', 'ashenplays', 'Tharushi', 'rayan_k', 'amaya08',
  'Sachin_lk', 'mia_rose', 'leo2011', 'Nethmi_x', 'zaid_99', 'kevin_d', 'hiruni14', 'Aarav_s',
  'senuli', 'Yasiru_10', 'emma_j', 'ravindu2', 'Ishan', 'noah_b', 'dinithi', 'Kaveesha_',
  'arjun_pro', 'lily_09', 'Pasindu_k', 'sofia_m', 'chamod', 'Riya_12', 'max_gamer', 'thisara',
  'Ayesha_n', 'oliver_t', 'Minuli', 'sahan_lk', 'Zoya08', 'dev_r', 'methmi_', 'Hasini_13',
  'ethan_w', 'Ruvin', 'ananya_s', 'lucas_11', 'Sadeesha', 'kalindu_', 'Ella_m', 'janith99',
  'Navya', 'adam_h', 'Oshadi_x', 'vihan_07', 'chloe_p', 'Dulmini', 'ryan2010', 'Tharindu_',
  'isla_b', 'Kenura', 'maya_k', 'shenal_',
];
const FACES = ['😀', '😎', '🤓', '🦊', '🐼', '🐯', '🐸', '🦁', '🐵', '🐱', '🐶', '🦄', '🐲', '🐙', '🤠', '🥳', '🐨', '🐧', '🦖', '🐰', '😺', '🙂', '😄', '🐻'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A small seeded random generator so every phone sees the same players. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}
export function hash(text: string): number {
  let x = 2166136261;
  for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
  return x >>> 0;
}

/** The same face for a username everywhere (real players and computer players alike). */
export const faceFor = (name: string) => FACES[hash(name.toLowerCase()) % FACES.length];

const DAY = 86400000;
const LAUNCH = Date.UTC(2026, 10, 1); // their stats grow from here

interface Seed {
  name: string;
  baseLvl: number;
  growth: number; // levels per week
  joined: number; // days before launch
  rate: number; // share of games won
  perDay: number; // games a day
}

const SEEDS: Seed[] = NAMES.map((name) => {
  const r = rng(hash(name));
  return {
    name,
    baseLvl: 1 + Math.floor(r() ** 1.4 * 20),
    growth: 0.15 + r() * 0.6,
    joined: 10 + Math.floor(r() * 220),
    rate: 0.38 + r() * 0.3,
    perDay: 1 + r() * 5,
  };
});

function results(): Record<string, { w: number; l: number }> {
  try {
    return JSON.parse(localStorage.getItem('coinclash.botResults') || '{}');
  } catch {
    return {};
  }
}

/** Remember games against you, so their wins and losses add up. */
export function recordBotResult(id: string, botWon: boolean | null) {
  if (botWon === null) return;
  const all = results();
  const r = (all[id] ??= { w: 0, l: 0 });
  if (botWon) r.w++;
  else r.l++;
  try {
    localStorage.setItem('coinclash.botResults', JSON.stringify(all));
  } catch {
    /* private mode */
  }
}

function build(s: Seed, now = Date.now()): Bot {
  const r = rng(hash(s.name) ^ 0x9e3779b9);
  const days = Math.max(0, (now - LAUNCH) / DAY);
  const lvl = Math.min(30, Math.floor(s.baseLvl + (days / 7) * s.growth));
  const played = Math.floor((s.joined + days) * s.perDay * 0.35 + lvl * 6);
  const mine = results()[`p-${s.name.toLowerCase()}`] ?? { w: 0, l: 0 };
  const wins = Math.floor(played * s.rate) + mine.w;
  const losses = played - Math.floor(played * s.rate) + mine.l;
  const owned = COINS.filter((c) => c.level <= lvl + 2);
  const coin = r() < 0.2 ? 'classic' : owned[Math.floor(owned.length * (0.4 + r() * 0.6)) % owned.length].id;
  const joined = new Date(LAUNCH - s.joined * DAY);
  return {
    id: `p-${s.name.toLowerCase()}`,
    name: s.name,
    face: faceFor(s.name),
    level: lvl < 6 ? 'easy' : lvl < 13 ? 'medium' : 'hard',
    lvl,
    wins,
    losses,
    best: 2 + Math.floor(r() * (3 + lvl / 3)),
    since: `${MONTHS[joined.getUTCMonth()]} ${joined.getUTCFullYear()}`,
    fav: ([4, 5, 6] as const)[Math.floor(r() * 3)],
    chatty: 0.15 + r() * 0.55,
    speed: 0.75 + r() * 0.7,
    slip: Math.max(0.02, 0.16 - lvl * 0.006) * (0.6 + r() * 0.8),
    coin,
    sore: 0.1 + r() * 0.35,
  };
}

/** All computer players as they are today. */
export function allBots(now = Date.now()): Bot[] {
  return SEEDS.map((s) => build(s, now));
}

export const botById = (id: string) => allBots().find((b) => b.id === id);
export const botByName = (name: string) => allBots().find((b) => b.name.toLowerCase() === name.toLowerCase());

/** A free player who is online now, close to the given player level. */
export function botNearLevel(playerLvl: number): Bot {
  const free = botsOnlineNow().filter((b) => !b.busy);
  const sorted = (free.length ? free : allBots()).sort((a, b) => Math.abs(a.lvl - playerLvl) - Math.abs(b.lvl - playerLvl));
  const pool = sorted.slice(0, 4);
  return pool[Math.floor(Math.random() * pool.length)];
}

export interface OnlineBot extends Bot {
  busy: boolean; // in a game right now
}

/**
 * Who is "online now": about 15 to 25 players, more in the evening and fewer late
 * at night. Each player has their own sessions, so people come and go a few at a
 * time instead of the whole list changing at once.
 */
export function botsOnlineNow(now = Date.now()): OnlineBot[] {
  const hour = new Date(now).getHours() + new Date(now).getMinutes() / 60;
  // Quiet at 3 AM, busiest around 7 PM.
  const busy = (1 - Math.cos(((hour - 7) / 24) * 2 * Math.PI)) / 2;
  const target = Math.round(15 + 10 * busy + (rng(Math.floor(now / 600000))() - 0.5) * 3);
  const SESSION = 25 * 60000;
  const scored = allBots(now).map((b) => {
    const h = hash(b.id);
    const slot = Math.floor((now + (h % SESSION)) / SESSION);
    const roll = rng(h ^ slot)();
    const gameSlot = Math.floor((now + (h % 420000)) / 420000);
    return { b, roll, busy: rng(h ^ (gameSlot * 31))() < 0.22 };
  });
  scored.sort((x, y) => x.roll - y.roll);
  return scored
    .slice(0, Math.max(15, Math.min(25, target)))
    .map(({ b, busy }) => ({ ...b, busy }))
    .sort((a, b) => a.lvl - b.lvl);
}

export const isBotOnline = (id: string) => botsOnlineNow().some((b) => b.id === id);

/** Computer players whose name matches a search, like the real player search. */
export function searchBots(text: string): Bot[] {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  return allBots().filter((b) => b.name.toLowerCase().includes(q)).slice(0, 5);
}

// ---------- Friends with computer players (kept on this phone) ----------
// 'in' = they asked you, 'out' = you asked them (with the time), 'yes' = friends.
type FriendState = 'in' | 'yes' | `out:${number}`;
const FKEY = 'coinclash.botFriends';
function readFriends(): Record<string, FriendState> {
  try {
    return JSON.parse(localStorage.getItem(FKEY) || '{}');
  } catch {
    return {};
  }
}
export function setBotFriend(id: string, state: FriendState | null) {
  const all = readFriends();
  if (state) all[id] = state;
  else delete all[id];
  try {
    localStorage.setItem(FKEY, JSON.stringify(all));
  } catch {
    /* private mode */
  }
}
/** Friends with computer players. A request you sent is answered after a little while, like a person would. */
export function botFriends(): Record<string, 'in' | 'out' | 'yes'> {
  const out: Record<string, 'in' | 'out' | 'yes'> = {};
  for (const [id, st] of Object.entries(readFriends())) {
    if (!st.startsWith('out:')) {
      out[id] = st as 'in' | 'yes';
      continue;
    }
    const wait = 25000 + (hash(id) % 90000);
    if (Date.now() - Number(st.slice(4)) < wait) out[id] = 'out';
    else if (rng(hash(id) ^ 77)() < 0.85) {
      setBotFriend(id, 'yes');
      out[id] = 'yes';
    } else setBotFriend(id, null);
  }
  return out;
}
export const askBotFriend = (bot: Bot) => setBotFriend(bot.id, `out:${Date.now()}`);

export const LEVEL_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', super: 'Super Hard' };
export const LEVEL_STARS: Record<Difficulty, string> = { easy: '⭐', medium: '⭐⭐', hard: '⭐⭐⭐', super: '⭐⭐⭐⭐' };

// ---------------------------------------------------------------------
// Leaderboards: points the computer players have scored (win = 3, draw = 1),
// worked out the same way on every phone. Each day is different, so the order
// shuffles from day to day, and today's points grow as the day goes on.
// ---------------------------------------------------------------------
export type Period = 'day' | 'week' | 'month' | 'all';

function dayPoints(s: Seed, day: number, upTo = 1): number {
  const r = rng(hash(s.name) ^ Math.imul(day + 1, 2654435761));
  // Some days they don't play at all; some days they play a lot.
  if (r() < 0.25) return 0;
  const games = Math.round(s.perDay * 0.6 * (0.3 + r() * 1.6) * upTo);
  let pts = 0;
  for (let g = 0; g < games; g++) {
    const x = r();
    if (x < s.rate) pts += 3;
    else if (x < s.rate + 0.06) pts += 1;
  }
  return pts;
}

/** Each computer player's points for the period (only the ones with points). */
export function botLeaders(period: Period, now = Date.now()): { name: string; level: number; points: number }[] {
  const today = Math.floor(now / DAY);
  // How much of today (UTC) has gone; people play more early on, so it grows quickly at first.
  const frac = Math.sqrt((now - today * DAY) / DAY);
  const d = new Date(now);
  const weekStart = today - ((d.getUTCDay() + 6) % 7); // Monday, like the server
  const monthStart = Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY);
  const out: { name: string; level: number; points: number }[] = [];
  for (const s of SEEDS) {
    const bot = build(s, now);
    let points: number;
    if (period === 'all') {
      const launchDay = Math.floor(LAUNCH / DAY);
      // Wins from before launch, plus every day since.
      points = build(s, LAUNCH).wins * 3;
      for (let day = launchDay; day < today; day++) points += dayPoints(s, day);
      points += dayPoints(s, today, frac);
    } else {
      const from = period === 'day' ? today : period === 'week' ? weekStart : monthStart;
      points = 0;
      for (let day = from; day < today; day++) points += dayPoints(s, day);
      points += dayPoints(s, today, frac);
    }
    if (points > 0) out.push({ name: s.name, level: bot.lvl, points });
  }
  return out;
}
