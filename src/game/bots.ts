// Computer players for the online list. They look and play like other players:
// ordinary usernames, a level, natural thinking time and the odd emoji.
import type { Difficulty } from './ai';

export interface Bot {
  id: string;
  name: string;
  level: Difficulty;
  lvl: number; // level shown next to the name
  wins: number;
  chatty: number; // 0..1 how often they send an emoji or phrase
  speed: number; // thinking-time multiplier (0.7 fast .. 1.5 slow)
  coin: string; // coin design they play with (see coins.ts)
}

export const BOTS: Bot[] = [
  { id: 'p-mia', coin: 'heart', name: 'MiaStar', level: 'easy', lvl: 2, wins: 6, chatty: 0.5, speed: 1.2 },
  { id: 'p-leo', coin: 'classic', name: 'Leo_07', level: 'easy', lvl: 3, wins: 11, chatty: 0.3, speed: 0.9 },
  { id: 'p-zara', coin: 'bubble', name: 'zara21', level: 'easy', lvl: 4, wins: 17, chatty: 0.6, speed: 1.1 },
  { id: 'p-ravi', coin: 'star', name: 'RaviKing', level: 'easy', lvl: 5, wins: 23, chatty: 0.2, speed: 0.8 },
  { id: 'p-nila', coin: 'flower', name: 'Nila_x', level: 'medium', lvl: 6, wins: 34, chatty: 0.4, speed: 1.3 },
  { id: 'p-sam', coin: 'candy', name: 'SuperSam', level: 'medium', lvl: 7, wins: 41, chatty: 0.5, speed: 1.0 },
  { id: 'p-ayaan', coin: 'silver', name: 'Ayaan99', level: 'medium', lvl: 9, wins: 58, chatty: 0.25, speed: 1.2 },
  { id: 'p-lily', coin: 'heart', name: 'lilyplays', level: 'medium', lvl: 10, wins: 66, chatty: 0.6, speed: 0.9 },
  { id: 'p-kavi', coin: 'gold', name: 'Kavi_Pro', level: 'hard', lvl: 13, wins: 97, chatty: 0.2, speed: 1.1 },
  { id: 'p-ethan', coin: 'ocean', name: 'EthanG', level: 'hard', lvl: 15, wins: 124, chatty: 0.35, speed: 1.4 },
  { id: 'p-amara', coin: 'platinum', name: 'AmaraQueen', level: 'hard', lvl: 18, wins: 160, chatty: 0.45, speed: 1.0 },
  { id: 'p-dino', coin: 'galaxy', name: 'DinoMaster', level: 'hard', lvl: 22, wins: 213, chatty: 0.15, speed: 1.3 },
];

export const botById = (id: string) => BOTS.find((b) => b.id === id);

/** A computer player close to the given player level. */
export function botNearLevel(playerLvl: number): Bot {
  const sorted = [...BOTS].sort((a, b) => Math.abs(a.lvl - playerLvl) - Math.abs(b.lvl - playerLvl));
  const pool = sorted.slice(0, 4);
  return pool[Math.floor(Math.random() * pool.length)];
}

/** A changing handful shown as "online now", so the list looks alive. */
export function botsOnlineNow(count = 6): Bot[] {
  const slot = Math.floor(Date.now() / (5 * 60 * 1000)); // changes every 5 minutes
  let seed = slot;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  return [...BOTS].sort(() => rnd() - 0.5).slice(0, count).sort((a, b) => a.lvl - b.lvl);
}

export const LEVEL_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
export const LEVEL_STARS: Record<Difficulty, string> = { easy: '⭐', medium: '⭐⭐', hard: '⭐⭐⭐' };
