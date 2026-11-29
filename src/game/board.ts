// Pure game rules for Coin Clash. No UI code here, so it is easy to test
// and the same rules are mirrored on the server (supabase/migrations).
//
// There are three game modes, named after how many coins in a row you need:
//   4 in a row: 7 x 6 board, no timer
//   5 in a row: 10 x 8 board, 30 seconds per move
//   6 in a row: 13 x 10 board, 20 seconds per move
// The board is stored in a flat array (cols x rows cells). The mode can always be
// worked out from the board's size, which the server does as well.
// index = row * COLS + col, where row 0 is the BOTTOM row.
// A cell holds 0 (empty), 1 (player one) or 2 (player two).

export type Mode = 4 | 5 | 6;
export interface ModeInfo {
  mode: Mode;
  cols: number;
  rows: number;
  seconds: number; // per move; 0 = no timer
  name: string;
}
export const MODES: Record<Mode, ModeInfo> = {
  4: { mode: 4, cols: 7, rows: 6, seconds: 0, name: 'Classic' },
  5: { mode: 5, cols: 10, rows: 8, seconds: 30, name: 'Challenge' },
  6: { mode: 6, cols: 13, rows: 10, seconds: 20, name: 'Master' },
};
export const isMode = (m: unknown): m is Mode => m === 4 || m === 5 || m === 6;

// The rules of the game being played right now. Only one game runs at a time,
// so these are simply switched with setMode() when a game starts.
export let COLS = 9;
export let ROWS = 7;
/** How many coins in a row you need to win. */
export let WIN: number = 5;
export let CELLS = COLS * ROWS;

export function setMode(m: Mode) {
  const info = MODES[m] ?? MODES[5];
  COLS = info.cols;
  ROWS = info.rows;
  WIN = info.mode;
  CELLS = COLS * ROWS;
}

/** The mode a board belongs to, from its size. */
export function modeOfBoard(b: ArrayLike<unknown>): Mode {
  for (const m of [4, 5, 6] as Mode[]) if (MODES[m].cols * MODES[m].rows === b.length) return m;
  return 5;
}

export type Player = 1 | 2;
export type Cell = 0 | Player;
export type Board = Cell[];

export interface WinResult {
  winner: Player;
  cells: number[]; // indexes of the (at least) five winning cells
}

export const idx = (row: number, col: number) => row * COLS + col;

export function emptyBoard(): Board {
  return new Array<Cell>(CELLS).fill(0);
}

export const other = (p: Player): Player => (p === 1 ? 2 : 1);

/** Lowest empty row in a column, or -1 if the column is full. */
export function dropRow(board: Board, col: number): number {
  if (col < 0 || col >= COLS) return -1;
  for (let row = 0; row < ROWS; row++) {
    if (board[idx(row, col)] === 0) return row;
  }
  return -1;
}

export function canDrop(board: Board, col: number): boolean {
  return dropRow(board, col) !== -1;
}

export function validColumns(board: Board): number[] {
  const out: number[] = [];
  for (let c = 0; c < COLS; c++) if (canDrop(board, c)) out.push(c);
  return out;
}

/** Returns a NEW board with the coin dropped, plus the row it landed in. */
export function drop(board: Board, col: number, player: Player): { board: Board; row: number } {
  const row = dropRow(board, col);
  if (row === -1) throw new Error(`Column ${col} is full`);
  const next = board.slice();
  next[idx(row, col)] = player;
  return { board: next, row };
}

const DIRS: [number, number][] = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal /
  [1, -1], // diagonal \
];

/** Check whether the coin at (row,col) completes a line of five or more. */
export function winAt(board: Board, row: number, col: number): WinResult | null {
  const p = board[idx(row, col)];
  if (p === 0) return null;
  for (const [dr, dc] of DIRS) {
    const cells = [idx(row, col)];
    for (const sign of [1, -1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[idx(r, c)] === p) {
        cells.push(idx(r, c));
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (cells.length >= WIN) return { winner: p, cells };
  }
  return null;
}

/** Scan the whole board for a winner (used by tests and when loading saved games). */
export function findWinner(board: Board): WinResult | null {
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const w = winAt(board, row, col);
      if (w) return w;
    }
  }
  return null;
}

export function isFull(board: Board): boolean {
  return board.every((c) => c !== 0);
}

/** Rebuild a board from a list of columns played, player 1 moving first. */
export function fromMoves(moves: number[]): Board {
  let b = emptyBoard();
  let p: Player = 1;
  for (const m of moves) {
    b = drop(b, m, p).board;
    p = other(p);
  }
  return b;
}
