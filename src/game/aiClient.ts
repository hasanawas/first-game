import type { Difficulty } from './ai';
import type { Board, Player } from './board';
import { chooseMove } from './ai';

let worker: Worker | null = null;
try {
  worker = new Worker(new URL('./aiWorker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('error', () => (worker = null));
} catch {
  worker = null;
}

/** Ask the computer for a move. Waits at least `minMs` so it feels like it's thinking. */
export function askComputer(board: Board, player: Player, level: Difficulty, minMs = 450): Promise<number> {
  const started = Date.now();
  const result = new Promise<number>((resolve) => {
    const local = () => setTimeout(() => resolve(chooseMove(board, player, level)), 30);
    if (!worker) return local();
    const w = worker;
    const done = (col: number) => {
      w.removeEventListener('message', onMsg);
      w.removeEventListener('error', onErr);
      resolve(col);
    };
    const onMsg = (e: MessageEvent<number>) => done(e.data);
    // If the background worker can't run here, think on the main thread instead.
    const onErr = () => {
      worker = null;
      done(chooseMove(board, player, level));
    };
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    w.postMessage({ board, player, level });
  });
  return result.then((col) => new Promise((r) => setTimeout(() => r(col), Math.max(0, minMs - (Date.now() - started)))));
}
