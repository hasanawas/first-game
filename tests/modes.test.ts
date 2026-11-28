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

  it('6 in a row uses a 10 x 8 board and needs six', () => {
    setMode(6);
    expect(emptyBoard().length).toBe(80);
    expect(findWinner(fromMoves([0, 9, 1, 9, 2, 9, 3, 8, 4]))).toBeNull();
    expect(findWinner(fromMoves([0, 9, 1, 9, 2, 9, 3, 8, 4, 8, 5]))?.cells.length).toBe(6);
  });

  it('the mode can be read from the board size', () => {
    expect(modeOfBoard(new Array(42))).toBe(4);
    expect(modeOfBoard(new Array(63))).toBe(5);
    expect(modeOfBoard(new Array(80))).toBe(6);
  });

  it('the robot plays every mode and takes a win', () => {
    setMode(4);
    expect(chooseMove(fromMoves([0, 6, 1, 6, 2, 5]), 1, 'hard', Math.random, 150)).toBe(3);
    setMode(6);
    const b = fromMoves([0, 9, 1, 9, 2, 9, 3, 8, 4, 8]); // P1 has 0..4, needs column 5
    setMode(5); // chooseMove works the mode out from the board itself
    expect(chooseMove(b, 1, 'medium')).toBe(5);
  });
});
