// Runs the computer's thinking in the background so the screen never freezes.
import { chooseMove, Difficulty } from './ai';
import type { Board, Player } from './board';

self.onmessage = (e: MessageEvent<{ board: Board; player: Player; level: Difficulty }>) => {
  const { board, player, level } = e.data;
  (self as any).postMessage(chooseMove(board, player, level));
};
