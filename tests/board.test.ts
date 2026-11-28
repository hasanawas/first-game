import { describe, it, expect } from 'vitest';
import { emptyBoard, drop, dropRow, findWinner, fromMoves, isFull, validColumns, COLS, ROWS, idx } from '../src/game/board';

describe('board rules', () => {
  it('coins fall to the lowest empty row', () => {
    let b = emptyBoard();
    expect(dropRow(b, 3)).toBe(0);
    b = drop(b, 3, 1).board;
    expect(dropRow(b, 3)).toBe(1);
  });

  it('a full column cannot take more coins', () => {
    const b = fromMoves([0, 0, 0, 0, 0, 0]);
    expect(dropRow(b, 0)).toBe(-1);
    expect(validColumns(b)).not.toContain(0);
    expect(() => drop(b, 0, 1)).toThrow();
  });

  it('detects horizontal wins', () => {
    const w = findWinner(fromMoves([0, 0, 1, 1, 2, 2, 3]));
    expect(w?.winner).toBe(1);
    expect(w?.cells.length).toBe(4);
  });

  it('detects vertical wins', () => {
    expect(findWinner(fromMoves([0, 1, 0, 1, 0, 1, 0]))?.winner).toBe(1);
  });

  it('detects diagonal / wins', () => {
    // P1: 0,1,2,3 rising diagonal
    const w = findWinner(fromMoves([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]));
    expect(w?.winner).toBe(1);
  });

  it('detects diagonal \\ wins', () => {
    const w = findWinner(fromMoves([6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]));
    expect(w?.winner).toBe(1);
  });

  it('no winner on three in a row', () => {
    expect(findWinner(fromMoves([0, 0, 1, 1, 2]))).toBeNull();
  });

  it('knows when the board is full', () => {
    const b = emptyBoard().map(() => 1 as const);
    expect(isFull(b)).toBe(true);
    expect(COLS * ROWS).toBe(42);
    expect(idx(5, 6)).toBe(41);
  });
});
