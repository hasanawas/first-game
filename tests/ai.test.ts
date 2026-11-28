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
    const col = chooseMove(board, p, p === 1 ? a : b, rng);
    board = drop(board, col, p).board;
    const w = findWinner(board);
    if (w) return w.winner;
    if (isFull(board)) return 0;
    p = other(p);
  }
}

describe('computer opponent', () => {
  it('medium and hard take an immediate win', () => {
    const b = fromMoves([0, 6, 1, 6, 2]); // P2 to move; P1 threatens col 3
    const winBoard = fromMoves([0, 6, 1, 6, 2, 5]); // P1 to move, can win at 3
    expect(chooseMove(winBoard, 1, 'medium')).toBe(3);
    expect(chooseMove(winBoard, 1, 'hard')).toBe(3);
    expect(chooseMove(b, 2, 'hard')).toBe(3); // and blocks
  });

  it('always returns a legal column', () => {
    const b = fromMoves([3, 3, 3, 3, 3, 3]);
    for (const lvl of ['easy', 'medium', 'hard'] as const) {
      expect(chooseMove(b, 1, lvl)).not.toBe(3);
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
