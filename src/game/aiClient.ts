import type { Difficulty } from './ai';
import type { Board, Player } from './board';
import { chooseMove } from './ai';

let worker: Worker | null = null;
try {
  worker = new Worker(new URL('./aiWorker.ts', import.meta.url), { type: 'module' });
} catch {
  worker = null;
}

/** Ask the computer for a move. Waits at least `minMs` so it feels like it's thinking. */
export function askComputer(board: Board, player: Player, level: Difficulty, minMs = 450): Promise<number> {
  const started = Date.now();
  const result = new Promise<number>((resolve) => {
    if (!worker) return resolve(chooseMove(board, player, level));
    const w = worker;
    const onMsg = (e: MessageEvent<number>) => {
      w.removeEventListener('message', onMsg);
      resolve(e.data);
    };
    w.addEventListener('message', onMsg);
    w.postMessage({ board, player, level });
  });
  return result.then((col) => new Promise((r) => setTimeout(() => r(col), Math.max(0, minMs - (Date.now() - started)))));
}
