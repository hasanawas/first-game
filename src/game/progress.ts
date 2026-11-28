// XP and level maths. The server uses the SAME formula (see level_for_xp in the SQL),
// so the level shown in the app always matches what is saved.
//
// Level n needs 50 * (n-1)^2 total XP: L2 = 50, L3 = 200, L4 = 450, L5 = 800 ...
// It gets slowly harder, which leaves room for unlockable coin designs at certain levels later.

export function levelForXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
}

export function xpForLevel(level: number): number {
  return 50 * (level - 1) ** 2;
}

/** 0..1 progress towards the next level. */
export function levelProgress(xp: number): number {
  const l = levelForXp(xp);
  const lo = xpForLevel(l);
  const hi = xpForLevel(l + 1);
  return (xp - lo) / (hi - lo);
}

// Coin designs that unlock with levels. Only "classic" exists for now;
// add entries here (and art in styles.css) when you want more.
export const COIN_DESIGNS = [{ id: 'classic', name: 'Classic', unlockLevel: 1 }];
