// Computer opponent. Four levels:
//  - easy:   mostly random, sometimes notices a win or a block.
//  - medium: looks 4 moves ahead, occasionally makes a casual move.
//  - hard:   looks as far ahead as it can in ~0.8s with alpha-beta search.
//  - super:  thinks 3 times longer and remembers positions it already worked out, so it sees much further ahead.
//
// "Looking ahead" = minimax: try every move, assume the opponent replies with their best move,
// and so on, then score the final positions with a simple heuristic.

import { Board, COLS, ROWS, WIN, Player, idx, dropRow, validColumns, winAt, other, setMode, modeOfBoard } from './board';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'super';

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

// ---------------------------------------------------------------------
// Super Hard: the same idea as Hard, but it remembers positions it has already
// worked out (a "transposition table") and tries the best move from last time first.
// That lets it look several moves further ahead in the same time.
// ---------------------------------------------------------------------
let ZOB: Int32Array[] = []; // [player][cell] random numbers, two 32-bit halves per cell
let zobKey = '';
function prepareZobrist() {
  const key = `${COLS}x${ROWS}`;
  if (key === zobKey) return;
  zobKey = key;
  let seed = 0x2545f491;
  const rnd = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return seed | 0;
  };
  ZOB = [new Int32Array(0), new Int32Array(ROWS * COLS * 2), new Int32Array(ROWS * COLS * 2)];
  for (const p of [1, 2]) for (let i = 0; i < ROWS * COLS * 2; i++) ZOB[p][i] = rnd();
}

interface Entry { depth: number; value: number; flag: 0 | 1 | 2; best: number } // flag 0 exact, 1 lower, 2 upper

function superMove(board: Board, player: Player, timeMs: number): number {
  prepareZobrist();
  const work = board.slice();
  const deadline = Date.now() + timeMs;
  const table = new Map<number, Entry>();
  let h1 = 0, h2 = 0;
  for (let i = 0; i < work.length; i++) if (work[i]) { h1 ^= ZOB[work[i]][i * 2]; h2 ^= ZOB[work[i]][i * 2 + 1]; }
  const counter = { n: 0 };
  const key = () => h1 * 1048576 + (h2 & 0xfffff); // stays a safe whole number

  function search(depth: number, alpha: number, beta: number, pl: Player, movesLeft: number): number {
    if ((++counter.n & 1023) === 0 && Date.now() > deadline) throw new Timeout();
    if (movesLeft === 0) return 0;
    if (depth === 0) return evaluate(work, pl);
    const k = key() ^ (pl === 2 ? 1 : 0);
    const e = table.get(k);
    const alpha0 = alpha;
    if (e && e.depth >= depth) {
      if (e.flag === 0) return e.value;
      if (e.flag === 1 && e.value > alpha) alpha = e.value;
      else if (e.flag === 2 && e.value < beta) beta = e.value;
      if (alpha >= beta) return e.value;
    }
    const order = e && e.best >= 0 ? [e.best, ...ORDER.filter((c) => c !== e.best)] : ORDER;
    let best = -Infinity;
    let bestCol = -1;
    for (const c of order) {
      const r = dropRow(work, c);
      if (r === -1) continue;
      const i = idx(r, c);
      work[i] = pl;
      let val: number;
      if (winAt(work, r, c)) val = WIN_SCORE + depth;
      else {
        h1 ^= ZOB[pl][i * 2]; h2 ^= ZOB[pl][i * 2 + 1];
        try {
          val = -search(depth - 1, -beta, -alpha, other(pl), movesLeft - 1);
        } finally {
          h1 ^= ZOB[pl][i * 2]; h2 ^= ZOB[pl][i * 2 + 1];
        }
      }
      work[i] = 0;
      if (val > best) { best = val; bestCol = c; }
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    if (table.size > 1_500_000) table.clear(); // keep memory use small on phones
    table.set(k, { depth, value: best, flag: best <= alpha0 ? 2 : best >= beta ? 1 : 0, best: bestCol });
    return best;
  }

  const movesLeft = work.filter((v) => v === 0).length;
  let col = validColumns(work)[0];
  for (let d = 1; d <= movesLeft; d++) {
    try {
      // Root: search each move fully so we know which one is best.
      const e = table.get(key() ^ (player === 2 ? 1 : 0));
      const order = e && e.best >= 0 ? [e.best, ...ORDER.filter((c) => c !== e.best)] : ORDER;
      let best = -Infinity, bestCol = -1, alpha = -Infinity;
      for (const c of order) {
        const r = dropRow(work, c);
        if (r === -1) continue;
        const i = idx(r, c);
        work[i] = player;
        let val: number;
        if (winAt(work, r, c)) val = WIN_SCORE + d;
        else {
          h1 ^= ZOB[player][i * 2]; h2 ^= ZOB[player][i * 2 + 1];
          try {
            val = -search(d - 1, -Infinity, -alpha, other(player), movesLeft - 1);
          } finally {
            h1 ^= ZOB[player][i * 2]; h2 ^= ZOB[player][i * 2 + 1];
          }
        }
        work[i] = 0;
        if (val > best) { best = val; bestCol = c; }
        if (best > alpha) alpha = best;
      }
      col = bestCol;
      table.set(key() ^ (player === 2 ? 1 : 0), { depth: d, value: best, flag: 0, best: bestCol });
      if (best >= WIN_SCORE) break;
    } catch (err) {
      if (err instanceof Timeout) break;
      throw err;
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

  if (level === 'super') return superMove(work, player, hardMs * 3);
  return bestMove(work, player, ROWS * COLS, hardMs);
}
