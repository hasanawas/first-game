// Offline games: vs the computer, or two people sharing one phone.
import { h, modal, toast, errorText } from '../dom';
import { go } from '../router';
import { BoardView } from '../boardView';
import { Board, Player, emptyBoard, drop, winAt, isFull, other } from '../../game/board';
import { Difficulty } from '../../game/ai';
import { askComputer } from '../../game/aiClient';
import { play, vibrate } from '../../audio';
import { me, startAiGame, claimAiWin, refreshProfile } from '../../net/api';

let firstPlayerNext: Player = 1;

export function localGameScreen(root: HTMLElement, params: string[]) {
  const mode = params[0] === 'ai' ? 'ai' : 'local';
  const level = (['easy', 'medium', 'hard'].includes(params[1]) ? params[1] : 'easy') as Difficulty;
  let alive = true;
  let board: Board;
  let turn: Player;
  let moves: number[];
  let human: Player = 1;
  let over = false;
  let sessionId: Promise<string | null> = Promise.resolve(null);
  const score = { 1: 0, 2: 0 };

  const names = mode === 'ai' ? { 1: 'You', 2: `Computer (${level})` } : { 1: 'Player 1', 2: 'Player 2' };
  const status = h('div', { class: 'status' });
  const scoreEl = h('div', { class: 'scoreline' });
  const view = new BoardView((col) => move(col));
  const again = h('button', { class: 'btn primary', hidden: true, onclick: () => start() }, 'Play again');

  root.append(
    h(
      'div',
      { class: 'game' },
      scoreEl,
      status,
      view.el,
      h(
        'div',
        { class: 'game-actions' },
        h('button', { class: 'btn ghost', onclick: () => go(mode === 'ai' ? '/practice' : '/nearby') }, '← Leave'),
        again,
      ),
    ),
  );

  function label(p: Player) {
    return mode === 'ai' ? names[p === human ? 1 : 2] : names[p];
  }

  function drawStatus(text?: string) {
    scoreEl.innerHTML = '';
    scoreEl.append(
      h('span', {}, h('i', { class: `dot p${human}` }), `${label(human)} ${score[human]}`),
      h('span', { class: 'vs' }, 'vs'),
      h('span', {}, `${score[other(human)]} ${label(other(human))}`, h('i', { class: `dot p${other(human)}` })),
    );
    status.textContent = text ?? (mode === 'ai' && turn !== human ? 'Computer is thinking…' : (label(turn) === 'You' ? 'Your turn' : `${label(turn)}'s turn`));
    status.dataset.turn = String(turn);
  }

  function start() {
    board = emptyBoard();
    moves = [];
    over = false;
    again.hidden = true;
    // Take turns going first each round.
    const first = firstPlayerNext;
    firstPlayerNext = other(first);
    turn = 1;
    human = mode === 'ai' ? first : 1;
    view.reset();
    if (mode === 'ai' && me()) sessionId = startAiGame(level, human).catch(() => null);
    next();
  }

  function next() {
    drawStatus();
    const humanTurn = mode === 'local' || turn === human;
    view.setEnabled(humanTurn, turn);
    if (!humanTurn) {
      askComputer(board, turn, level).then((col) => {
        if (alive && !over) move(col, true);
      });
    }
  }

  function move(col: number, byComputer = false) {
    if (over) return;
    if (mode === 'ai' && !byComputer && turn !== human) return;
    const res = drop(board, col, turn);
    board = res.board;
    moves.push(col);
    view.setBoard(board);
    play('drop');
    vibrate(15);
    const win = winAt(board, res.row, col);
    if (win) return finish(win.winner, win.cells);
    if (isFull(board)) return finish(0, []);
    turn = other(turn);
    next();
  }

  async function finish(winner: 0 | Player, cells: number[]) {
    over = true;
    view.setEnabled(false);
    again.hidden = false;
    if (winner === 0) {
      drawStatus("It's a draw!");
      play('draw');
      return;
    }
    score[winner]++;
    view.highlight(cells);
    const youWon = mode === 'local' || winner === human;
    drawStatus(mode === 'ai' ? (youWon ? 'You win! 🎉' : 'Computer wins') : `${label(winner)} wins! 🎉`);
    play(youWon ? 'win' : 'lose');
    vibrate(youWon ? [40, 60, 40, 60, 120] : 200);

    if (mode === 'ai' && youWon && me()) {
      try {
        const sid = await sessionId;
        if (!sid) return;
        const r = await claimAiWin(sid, moves);
        await refreshProfile();
        if (r.reward > 0) {
          play('coins');
          toast(`+${r.reward} 💎 earned!`);
        } else if (r.capped) toast('Daily diamond limit from practice reached. Come back tomorrow!');
      } catch (e) {
        toast(errorText(e));
      }
    } else if (mode === 'ai' && youWon && !me()) {
      const pick = await modal('Nice win!', 'Create a free account to earn diamonds 💎 and climb the leaderboard.', ['Sign in', 'Not now']);
      if (pick === 0) go('/login');
    }
  }

  start();
  return () => {
    alive = false;
  };
}
