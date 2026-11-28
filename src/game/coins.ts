// Coin designs. Everyone starts with the classic red / yellow coins.
// A design unlocks for free when you reach its level, or you can buy it earlier
// with diamonds. The server keeps the real levels and prices (app_config 'coins');
// the numbers here are the defaults shown before it answers. The look of each
// design is in styles.css (.d-<id>).
import type { Player } from './board';
import { levelForXp } from './progress';

export type Tier = 'basic' | 'rare' | 'epic' | 'legend';

export interface CoinDesign {
  id: string;
  name: string;
  level: number;
  price: number;
  tier: Tier;
  family: string; // main colour, used so the two players never look alike
}

export const COINS: CoinDesign[] = [
  { id: 'classic', name: 'Classic', level: 1, price: 0, tier: 'basic', family: 'classic' },
  { id: 'bubble', name: 'Bubbles', level: 2, price: 30, tier: 'basic', family: 'blue' },
  { id: 'star', name: 'Star', level: 3, price: 50, tier: 'basic', family: 'purple' },
  { id: 'heart', name: 'Heart', level: 4, price: 60, tier: 'basic', family: 'pink' },
  { id: 'candy', name: 'Candy', level: 5, price: 80, tier: 'rare', family: 'red' },
  { id: 'silver', name: 'Silver', level: 6, price: 120, tier: 'rare', family: 'grey' },
  { id: 'flower', name: 'Flower', level: 8, price: 150, tier: 'rare', family: 'green' },
  { id: 'gold', name: 'Gold', level: 10, price: 200, tier: 'epic', family: 'yellow' },
  { id: 'ocean', name: 'Ocean', level: 12, price: 250, tier: 'epic', family: 'blue' },
  { id: 'platinum', name: 'Platinum', level: 15, price: 350, tier: 'epic', family: 'grey' },
  { id: 'galaxy', name: 'Galaxy', level: 18, price: 450, tier: 'legend', family: 'purple' },
  { id: 'rainbow', name: 'Rainbow', level: 22, price: 600, tier: 'legend', family: 'rainbow' },
];

export const TIER_LABEL: Record<Tier, string> = { basic: 'Basic', rare: 'Rare', epic: 'Epic', legend: 'Legend' };

export const coinById = (id: string | null | undefined) => COINS.find((c) => c.id === id) ?? COINS[0];

/** Use the server's levels and prices when we have them. */
export function applyCoinConfig(cfg: Record<string, { level?: number; price?: number }> | null | undefined) {
  if (!cfg) return;
  for (const c of COINS) {
    const s = cfg[c.id];
    if (s?.level != null) c.level = s.level;
    if (s?.price != null) c.price = s.price;
  }
}

export interface CoinOwner {
  xp: number;
  owned_coins?: string[] | null;
}

export function hasCoin(p: CoinOwner | null | undefined, id: string): boolean {
  const c = coinById(id);
  if (c.id === 'classic') return true;
  if (!p) return false;
  return (p.owned_coins ?? []).includes(c.id) || levelForXp(p.xp) >= c.level;
}

/** Coins that become free exactly when going from level `from` to level `to`. */
export function coinsUnlockedBetween(from: number, to: number): CoinDesign[] {
  return COINS.filter((c) => c.level > from && c.level <= to);
}

/**
 * What each player's coins look like on the board. Classic is red for player 1
 * and yellow for player 2. If both players would look alike (same colour family),
 * player 2 shows plain classic coins in a colour that stands out.
 */
export function boardLooks(d1: string | null | undefined, d2: string | null | undefined): Record<Player, string> {
  const look = (id: string | null | undefined, p: Player) => {
    const c = coinById(id);
    return c.id === 'classic' ? (p === 1 ? 'red' : 'yellow') : c.id;
  };
  const fam = (l: string) => (l === 'red' ? 'red' : l === 'yellow' ? 'yellow' : coinById(l).family);
  const l1 = look(d1, 1);
  let l2 = look(d2, 2);
  if (fam(l1) === fam(l2)) l2 = fam(l1) === 'yellow' ? 'red' : 'yellow';
  return { 1: l1, 2: l2 };
}
