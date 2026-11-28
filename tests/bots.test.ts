import { describe, it, expect } from 'vitest';
import { allBots, botsOnlineNow, botNearLevel, searchBots, faceFor } from '../src/game/bots';

describe('online players', () => {
  it('have valid, unique usernames', () => {
    const bots = allBots();
    expect(bots.length).toBeGreaterThanOrEqual(50);
    for (const b of bots) expect(b.name).toMatch(/^[A-Za-z0-9_]{3,16}$/);
    expect(new Set(bots.map((b) => b.id)).size).toBe(bots.length);
  });

  it('show 15 to 25 online at any hour', () => {
    const day = Date.UTC(2026, 11, 3);
    for (let h = 0; h < 24; h++) {
      const n = botsOnlineNow(day + h * 3600000).length;
      expect(n).toBeGreaterThanOrEqual(15);
      expect(n).toBeLessThanOrEqual(25);
    }
  });

  it('come and go a few at a time', () => {
    const t = Date.UTC(2026, 11, 3, 14);
    const a = new Set(botsOnlineNow(t).map((b) => b.id));
    const b = botsOnlineNow(t + 5 * 60000).map((x) => x.id);
    const same = b.filter((id) => a.has(id)).length;
    expect(same).toBeGreaterThan(b.length / 2);
  });

  it('grow levels over time', () => {
    const now = allBots(Date.UTC(2026, 11, 1));
    const later = allBots(Date.UTC(2027, 2, 1));
    const sum = (x: { lvl: number }[]) => x.reduce((a, b) => a + b.lvl, 0);
    expect(sum(later)).toBeGreaterThan(sum(now));
  });

  it('can be searched and matched by level', () => {
    expect(searchBots('nim').some((b) => b.name === 'nimesh_22')).toBe(true);
    expect(botNearLevel(5)).toBeTruthy();
    expect(faceFor('Hasan')).toBe(faceFor('hasan'));
  });
});
