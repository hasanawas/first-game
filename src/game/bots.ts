// Computer players shown in the online list. They are always labelled as bots.
import type { Difficulty } from './ai';

export interface Bot {
  id: string;
  name: string;
  face: string;
  level: Difficulty;
  lvl: number; // level badge shown in the list
}

export const BOTS: Bot[] = [
  { id: 'bot-pip', name: 'Pip', face: '🐣', level: 'easy', lvl: 2 },
  { id: 'bot-bubbles', name: 'Bubbles', face: '🐙', level: 'easy', lvl: 3 },
  { id: 'bot-sunny', name: 'Sunny', face: '🌻', level: 'easy', lvl: 4 },
  { id: 'bot-zippy', name: 'Zippy', face: '🦊', level: 'medium', lvl: 7 },
  { id: 'bot-coco', name: 'Coco', face: '🐵', level: 'medium', lvl: 9 },
  { id: 'bot-bolt', name: 'Bolt', face: '⚡', level: 'medium', lvl: 11 },
  { id: 'bot-max', name: 'Max', face: '🦁', level: 'hard', lvl: 15 },
  { id: 'bot-nova', name: 'Nova', face: '🦉', level: 'hard', lvl: 18 },
  { id: 'bot-titan', name: 'Captain Coin', face: '🤖', level: 'hard', lvl: 22 },
];

export const botById = (id: string) => BOTS.find((b) => b.id === id);
export const randomBot = (level?: Difficulty) => {
  const pool = level ? BOTS.filter((b) => b.level === level) : BOTS;
  return pool[Math.floor(Math.random() * pool.length)];
};
export const LEVEL_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
export const LEVEL_STARS: Record<Difficulty, string> = { easy: '⭐', medium: '⭐⭐', hard: '⭐⭐⭐' };
