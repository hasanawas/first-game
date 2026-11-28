// Computer opponent. Three levels:
//  - easy:   mostly random, sometimes notices a win or a block.
//  - medium: looks 4 moves ahead, occasionally makes a casual move.
//  - hard:   looks as far ahead as it can in ~0.8s with alpha-beta search.
//
// "Looking ahead" = minimax: try every move, assume the opponent replies with their best move,
// and so on, then score the final positions with a simple heuristic.

import { Board, COLS, ROWS, WIN, Player, idx, dropRow, validColumns, winAt, other, setMode, modeOfBoard } from './board';

export type Difficulty = 'easy' | 'medium' | 'hard';

// Try middle columns first: they are usually better, which makes alpha-beta prune much more.
// Try middle columns first (worked out again whenever the mode changes).
let ORDER: number[] = [];
let LINES: number[][] = [];
let MID = 0;
let shapeKey = '';
function prepare() {
  const key = `${COLS}x${ROWS}x${WIN}`;
  if (key === shapeKey) return;
  shapeKey = key;
  ORDER = Array.from({ length: COLS }, (_, i) => i).sort((a, b) => Math.abs(a - (COLS - 1) / 2) - Math.abs(b - (COLS - 1) / 2));
  MID = COLS >> 1;
  LINES = [];
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      for (const [dr, dc] of dirs) {
        const er = r + dr * (WIN - 1);
        const ec = c + dc * (WIN - 1);
        if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
        const line: number[] = [];
        for (let k = 0; k < WIN; k++) line.push(idx(r + dr * k, c + dc * k));
        LINES.push(line);
      }
}
const WIN_SCORE = 1_000_000;

type Rng = () => number;

function immediateWin(board: Board, player: Player): number {
  for (const c of validColumns(board)) {
    const r = dropRow(board, c);
    board[idx(r, c)] = player;
    const w = winAt(board, r, c);
    board[idx(r, c)] = 0;
    if (w) return c;
  }
  return -1;
}

// Points for a run of WIN cells, by how many coins are still MISSING from it
// (1 missing = one move from winning). The same table works for 4, 5 and 6 in a row.
const MINE = [0, 90, 30, 8, 3, 1, 1];
const THEIRS = [0, 100, 34, 9, 3, 1, 1];
const score = (table: number[], n: number) => (n === 0 || n >= WIN ? 0 : table[WIN - n]);

/** Heuristic value of a position from `me`'s point of view. */
export function evaluate(board: Board, me: Player): number {
  prepare();
  let s = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = MID - 1; c <= MID + 1; c++) {
      const v = board[idx(r, c)];
      const w = c === MID ? 4 : 2;
      if (v === me) s += w;
      else if (v !== 0) s -= w;
    }
  }
  for (const line of LINES) {
    let mine = 0, theirs = 0;
    for (const i of line) {
      const v = board[i];
      if (v === me) mine++;
      else if (v !== 0) theirs++;
    }
    if (mine && theirs) continue;
    s += score(MINE, mine) - score(THEIRS, theirs);
  }
  return s;
}

class Timeout extends Error {}

function negamax(
  board: Board,
  depth: number,
  alpha: number,
  beta: number,
  player: Player,
  movesLeft: number,
  deadline: number,
  counter: { n: number },
): number {
  if ((++counter.n & 1023) === 0 && Date.now() > deadline) throw new Timeout();
  if (movesLeft === 0) return 0;
  if (depth === 0) return evaluate(board, player);
  let best = -Infinity;
  for (const c of ORDER) {
    const r = dropRow(board, c);
    if (r === -1) continue;
    const i = idx(r, c);
    board[i] = player;
    let val: number;
    if (winAt(board, r, c)) val = WIN_SCORE + depth; // prefer quicker wins
    else val = -negamax(board, depth - 1, -beta, -alpha, other(player), movesLeft - 1, deadline, counter);
    board[i] = 0;
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function searchRoot(board: Board, player: Player, depth: number, deadline: number): { col: number; score: number } {
  const counter = { n: 0 };
  const movesLeft = board.filter((v) => v === 0).length;
  let bestCol = -1;
  let best = -Infinity;
  let alpha = -Infinity;
  for (const c of ORDER) {
    const r = dropRow(board, c);
    if (r === -1) continue;
    const i = idx(r, c);
    board[i] = player;
    let val: number;
    if (winAt(board, r, c)) val = WIN_SCORE + depth;
    else val = -negamax(board, depth - 1, -Infinity, -alpha, other(player), movesLeft - 1, deadline, counter);
    board[i] = 0;
    if (val > best) {
      best = val;
      bestCol = c;
    }
    if (best > alpha) alpha = best;
  }
  return { col: bestCol, score: best };
}

function bestMove(board: Board, player: Player, maxDepth: number, timeMs: number): number {
  const work = board.slice();
  const deadline = Date.now() + timeMs;
  let col = validColumns(work)[0];
  for (let d = 1; d <= maxDepth; d++) {
    try {
      const res = searchRoot(work, player, d, deadline);
      col = res.col;
      if (res.score >= WIN_SCORE) break; // found a forced win
    } catch (e) {
      if (e instanceof Timeout) break;
      throw e;
    }
  }
  return col;
}

/** Pick a column for `player`. `rng` is injectable so tests are repeatable. */
export function chooseMove(board: Board, player: Player, level: Difficulty, rng: Rng = Math.random, hardMs = 800): number {
  setMode(modeOfBoard(board));
  prepare();
  const valid = validColumns(board);
  if (valid.length === 0) throw new Error('No moves left');
  const work = board.slice();
  const random = () => valid[Math.floor(rng() * valid.length)];

  if (level === 'easy') {
    const win = immediateWin(work, player);
    if (win !== -1 && rng() < 0.6) return win;
    const block = immediateWin(work, other(player));
    if (block !== -1 && rng() < 0.4) return block;
    return random();
  }

  if (level === 'medium') {
    const win = immediateWin(work, player);
    if (win !== -1) return win;
    const block = immediateWin(work, other(player));
    if (block !== -1 && rng() < 0.9) return block;
    if (rng() < 0.15) return random();
    return bestMove(work, player, 4, 300);
  }

  return bestMove(work, player, ROWS * COLS, hardMs);
}
