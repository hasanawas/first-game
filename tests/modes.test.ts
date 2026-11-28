import { describe, it, expect, afterAll } from 'vitest';
import { setMode, emptyBoard, fromMoves, findWinner, COLS, ROWS, modeOfBoard, MODES } from '../src/game/board';
import { chooseMove } from '../src/game/ai';

describe('game modes', () => {
  afterAll(() => setMode(5));

  it('4 in a row uses a 7 x 6 board', () => {
    setMode(4);
    expect([COLS, ROWS]).toEqual([7, 6]);
    expect(emptyBoard().length).toBe(42);
    expect(findWinner(fromMoves([0, 6, 1, 6, 2, 6, 3]))?.cells.length).toBe(4);
    expect(MODES[4].seconds).toBe(0);
  });

  it('5 in a row uses a 10 x 8 board', () => {
    setMode(5);
    expect([COLS, ROWS]).toEqual([10, 8]);
    expect(emptyBoard().length).toBe(80);
  });

  it('6 in a row uses a 13 x 10 board and needs six', () => {
    setMode(6);
    expect([COLS, ROWS]).toEqual([13, 10]);
    expect(emptyBoard().length).toBe(130);
    expect(findWinner(fromMoves([0, 12, 1, 12, 2, 12, 3, 11, 4]))).toBeNull();
    expect(findWinner(fromMoves([0, 12, 1, 12, 2, 12, 3, 11, 4, 11, 5]))?.cells.length).toBe(6);
  });

  it('the mode can be read from the board size', () => {
    expect(modeOfBoard(new Array(42))).toBe(4);
    expect(modeOfBoard(new Array(80))).toBe(5);
    expect(modeOfBoard(new Array(130))).toBe(6);
  });

  it('the robot plays every mode and takes a win', () => {
    setMode(4);
    expect(chooseMove(fromMoves([0, 6, 1, 6, 2, 5]), 1, 'hard', Math.random, 150)).toBe(3);
    setMode(6);
    const b = fromMoves([0, 12, 1, 12, 2, 12, 3, 11, 4, 11]); // P1 has 0..4, needs column 5
    setMode(5); // chooseMove works the mode out from the board itself
    expect(chooseMove(b, 1, 'medium')).toBe(5);
  });
});
