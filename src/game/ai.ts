// Computer opponent. Three levels:
//  - easy:   mostly random, sometimes notices a win or a block.
//  - medium: looks 4 moves ahead, occasionally makes a casual move.
//  - hard:   looks as far ahead as it can in ~0.7s (usually 8-10 moves) with alpha-beta search.
//
// "Looking ahead" = minimax: try every move, assume the opponent replies with their best move,
// and so on, then score the final positions with a simple heuristic.

import { Board, COLS, ROWS, Player, idx, dropRow, validColumns, winAt, other } from './board';

export type Difficulty = 'easy' | 'medium' | 'hard';

// Try middle columns first: they are usually better, which makes alpha-beta prune much more.
const ORDER = [3, 2, 4, 1, 5, 0, 6];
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

function scoreWindow(a: number, b: number, c: number, d: number, me: Player): number {
  let mine = 0, theirs = 0;
  for (const v of [a, b, c, d]) {
    if (v === me) mine++;
    else if (v !== 0) theirs++;
  }
  if (mine && theirs) return 0;
  if (mine === 3) return 50;
  if (mine === 2) return 8;
  if (theirs === 3) return -55;
  if (theirs === 2) return -8;
  return 0;
}

/** Heuristic value of a position from `me`'s point of view. */
export function evaluate(board: Board, me: Player): number {
  let s = 0;
  for (let r = 0; r < ROWS; r++) {
    const v = board[idx(r, 3)];
    if (v === me) s += 6;
    else if (v !== 0) s -= 6;
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (c + 3 < COLS)
        s += scoreWindow(board[idx(r, c)], board[idx(r, c + 1)], board[idx(r, c + 2)], board[idx(r, c + 3)], me);
      if (r + 3 < ROWS)
        s += scoreWindow(board[idx(r, c)], board[idx(r + 1, c)], board[idx(r + 2, c)], board[idx(r + 3, c)], me);
      if (r + 3 < ROWS && c + 3 < COLS)
        s += scoreWindow(board[idx(r, c)], board[idx(r + 1, c + 1)], board[idx(r + 2, c + 2)], board[idx(r + 3, c + 3)], me);
      if (r + 3 < ROWS && c - 3 >= 0)
        s += scoreWindow(board[idx(r, c)], board[idx(r + 1, c - 1)], board[idx(r + 2, c - 2)], board[idx(r + 3, c - 3)], me);
    }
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
export function chooseMove(board: Board, player: Player, level: Difficulty, rng: Rng = Math.random): number {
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

  return bestMove(work, player, 42, 700);
}
