import { describe, it, expect } from 'vitest';
import { chooseMove, Difficulty } from '../src/game/ai';
import { fromMoves, drop, findWinner, isFull, emptyBoard, Board, Player, other } from '../src/game/board';

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function play(a: Difficulty, b: Difficulty, seed: number): 0 | 1 | 2 {
  const rng = seeded(seed);
  let board: Board = emptyBoard();
  let p: Player = 1;
  for (;;) {
    const col = chooseMove(board, p, p === 1 ? a : b, rng, 120); // shorter thinking keeps tests quick
    board = drop(board, col, p).board;
    const w = findWinner(board);
    if (w) return w.winner;
    if (isFull(board)) return 0;
    p = other(p);
  }
}

describe('computer opponent', () => {
  it('medium and hard take an immediate win', () => {
    // P1 has 1,2,3,4 on the bottom row; columns 0 and 5 both win.
    const winBoard = fromMoves([1, 8, 2, 8, 3, 7, 4, 7]); // P1 to move
    expect([0, 5]).toContain(chooseMove(winBoard, 1, 'medium'));
    expect([0, 5]).toContain(chooseMove(winBoard, 1, 'hard'));
    // P1 has 0,1,2,3: only column 4 stops them.
    const b = fromMoves([0, 8, 1, 8, 2, 7, 3]); // P2 to move
    expect(chooseMove(b, 2, 'hard')).toBe(4); // and blocks
  });

  it('always returns a legal column', () => {
    const b = fromMoves([4, 4, 4, 4, 4, 4, 4, 4]); // column 4 is full (8 rows)
    for (const lvl of ['easy', 'medium', 'hard'] as const) {
      expect(chooseMove(b, 1, lvl)).not.toBe(4);
    }
  });

  it('hard beats easy most of the time', () => {
    let hardWins = 0;
    for (let s = 1; s <= 6; s++) {
      if (play('hard', 'easy', s) === 1) hardWins++;
      if (play('easy', 'hard', s + 100) === 2) hardWins++;
    }
    expect(hardWins).toBeGreaterThanOrEqual(11);
  }, 60_000);

  it('medium beats easy most of the time', () => {
    let wins = 0;
    for (let s = 1; s <= 10; s++) if (play('medium', 'easy', s) === 1) wins++;
    expect(wins).toBeGreaterThanOrEqual(8);
  }, 60_000);
});
