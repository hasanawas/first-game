import { describe, it, expect } from 'vitest';
import { boardLooks, hasCoin, coinsUnlockedBetween, COINS } from '../src/game/coins';

describe('coin designs', () => {
  it('classic coins are red and yellow', () => {
    expect(boardLooks('classic', 'classic')).toEqual({ 1: 'red', 2: 'yellow' });
  });

  it('the two players never look alike', () => {
    expect(boardLooks('gold', 'gold')).toEqual({ 1: 'gold', 2: 'red' });
    expect(boardLooks('gold', 'classic')).toEqual({ 1: 'gold', 2: 'red' });
    expect(boardLooks('classic', 'candy')).toEqual({ 1: 'red', 2: 'yellow' });
    expect(boardLooks('silver', 'platinum')).toEqual({ 1: 'silver', 2: 'yellow' });
    expect(boardLooks('star', 'heart')).toEqual({ 1: 'star', 2: 'heart' });
  });

  it('coins unlock by level or by buying', () => {
    expect(hasCoin(null, 'classic')).toBe(true);
    expect(hasCoin({ xp: 0 }, 'gold')).toBe(false);
    expect(hasCoin({ xp: 0, owned_coins: ['classic', 'gold'] }, 'gold')).toBe(true);
    expect(hasCoin({ xp: 200 }, 'star')).toBe(true); // level 3
    expect(coinsUnlockedBetween(9, 10).map((c) => c.id)).toEqual(['gold']);
  });

  it('every design has a unique id', () => {
    expect(new Set(COINS.map((c) => c.id)).size).toBe(COINS.length);
  });
});
