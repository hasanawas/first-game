// Games on this phone: practice vs the robot, or two people taking turns.
import { h, toast, errorText } from '../dom';
import { go } from '../router';
import { BoardView } from '../boardView';
import { Mascot } from '../mascot';
import { PlayerCards, Countdown, modeTag } from '../players';
import { showResult, BOARD_LOOK_MS, setResultReward, closeResult } from '../celebrate';
import { Board, Player, emptyBoard, drop, winAt, isFull, other, setMode, MODES } from '../../game/board';
import { Difficulty } from '../../game/ai';
import { askComputer } from '../../game/aiClient';
import { LEVEL_LABEL } from '../../game/bots';
import { play, vibrate } from '../../audio';
import { settings } from '../../settings';
import { me, startAiGame, claimAiWin, refreshProfile } from '../../net/api';
import { levelForXp } from '../../game/progress';
import { boardLooks } from '../../game/coins';

let firstPlayerNext: Player = 1;

export function localGameScreen(root: HTMLElement, params: string[]) {
  // #/play/ai/<level>  #/play/local
  const mode: 'ai' | 'local' = params[0] === 'ai' ? 'ai' : 'local';
  const bot = undefined as { name: string } | undefined;
  const level: Difficulty = (['easy', 'medium', 'hard', 'super'].includes(params[1]) ? params[1] : 'easy') as Difficulty;
  const vsComputer = mode !== 'local';
  // The game mode picked on the home screen: 4, 5 or 6 in a row.
  const gameMode = settings.mode;
  setMode(gameMode);
  const TURN_MS = MODES[gameMode].seconds * 1000;
  const useTimer = mode === 'ai' && settings.robotTimer && TURN_MS > 0;

  let alive = true;
  let board: Board;
  let turn: Player;
  let moves: number[];
  let human: Player = 1;
  let over = false;
  let sessionId: Promise<string | null> = Promise.resolve(null);
  const score = { you: 0, them: 0 };

  const p = me();
  const youName = p ? p.username : 'You';
  const robotFace = { easy: '🐣', medium: '🦊', hard: '🦁', super: '🐲' }[level];
  const them = vsComputer
    ? { face: robotFace, name: `${LEVEL_LABEL[level]} Robot`, sub: '' }
    : { face: '😺', name: 'Player 2', sub: '' };
  const you = vsComputer ? { face: '😀', name: youName, sub: p ? `Lv ${levelForXp(p.xp)}` : '' } : { face: '😀', name: 'Player 1', sub: '' };

  const status = h('div', { class: 'status' });
  const buddy = new Mascot('small').follow(status);
  const hint = h('div', { class: 'hint' });
  const view = new BoardView((col) => move(col));
  let cards: PlayerCards;
  const cardsSlot = h('div', { class: 'cards-slot' });
  const timer = new Countdown(
    (f, s) => {
      cards.setTimer(turn, f, s);
      if (s <= 5 && s > 0 && turn === human) play('tick');
    },
    () => {
      // Time's up: the slow player loses, the other player wins.
      if (over || !alive) return;
      finish(other(turn), [], true);
    },
  );

  root.append(
    h(
      'div',
      { class: 'game' },
      cardsSlot,
      h('div', { class: 'status-row' }, buddy.el, status),
      h('div', { class: 'board-area' }, view.el),
      hint,
      h('div', { class: 'game-actions' }, h('button', { class: 'btn ghost', onclick: () => go(mode === 'local' ? '/nearby' : '/practice') }, '⬅ Leave')),
    ),
  );

  function drawCards() {
    const youCoin = human;
    // Your own coin design; the robot and "Player 2" use the classic coins.
    const mine = me()?.coin_design ?? 'classic';
    const looks = youCoin === 1 ? boardLooks(mine, 'classic') : boardLooks('classic', mine);
    view.setLooks(looks);
    cards = new PlayerCards({ ...you, coin: youCoin, look: looks[youCoin] }, { ...them, coin: other(youCoin), look: looks[other(youCoin)] });
    cards.setMiddle(`${score.you} : ${score.them}`);
    cardsSlot.replaceChildren(modeTag(gameMode, useTimer ? MODES[gameMode].seconds : 0), cards.el);
  }

  function label(pl: Player) {
    if (!vsComputer) return pl === 1 ? "Player 1's" : "Player 2's";
    return pl === human ? 'Your' : `${bot ? bot.name : 'Robot'}'s`;
  }

  function drawStatus(text?: string) {
    status.textContent = text ?? (vsComputer && turn !== human ? `${bot ? bot.name : 'Robot'} is thinking… 🤔` : `${label(turn)} turn!`);
    status.dataset.turn = String(turn);
    status.classList.remove('pulse');
    void status.offsetWidth;
    status.classList.add('pulse');
    hint.textContent = !over && (!vsComputer || turn === human) && moves.length < 2 ? '👆 Tap a column to drop your coin' : '';
  }

  function start() {
    closeResult();
    board = emptyBoard();
    moves = [];
    over = false;
    // Take turns going first each round.
    const first = firstPlayerNext;
    firstPlayerNext = other(first);
    turn = 1;
    human = vsComputer ? first : 1;
    drawCards();
    view.reset();
    if (vsComputer && me()) sessionId = startAiGame(level, human, gameMode).catch(() => null);
    next();
  }

  function next() {
    drawStatus();
    cards.setActive(turn);
    const humanTurn = !vsComputer || turn === human;
    view.setEnabled(humanTurn, turn);
    if (useTimer && humanTurn) timer.start(TURN_MS);
    else timer.stop();
    if (!humanTurn) {
      const minMs = 500;
      askComputer(board, turn, level, minMs).then((col) => {
        if (alive && !over) move(col, true);
      });
    }
  }

  function move(col: number, forced = false) {
    if (over) return;
    if (vsComputer && !forced && turn !== human) return;
    timer.stop();
    const res = drop(board, col, turn);
    board = res.board;
    moves.push(col);
    view.setBoard(board);
    play('drop');
    vibrate(15);
    const win = winAt(board, res.row, col);
    if (win) return void finish(win.winner, win.cells);
    if (isFull(board)) return void finish(0, []);
    turn = other(turn);
    next();
  }

  async function finish(winner: 0 | Player, cells: number[], timedOut = false) {
    over = true;
    timer.stop();
    view.setEnabled(false);
    cards.setActive(null);
    hint.textContent = '';
    const youWon = vsComputer ? winner === human : winner !== 0;
    // The tune plays once the connected coins have lit up.
    const tuneIn = winner !== 0 && cells.length ? view.highlight(cells, youWon) : 0;
    if (winner !== 0) {
      // "you" is the left card: you vs the computer, or Player 1 on a shared phone.
      if (winner === human) score.you++;
      else score.them++;
    }
    cards.setMiddle(`${score.you} : ${score.them}`);
    drawStatus(winner === 0 ? "It's a draw!" : vsComputer ? (youWon ? 'You win! 🎉' : `${bot ? bot.name : 'Robot'} wins`) : `Player ${winner} wins! 🎉`);
    play(winner === 0 ? 'draw' : youWon ? 'victory' : 'defeat', tuneIn);
    vibrate(youWon ? [40, 60, 40, 60, 120] : 200);

    let earning: Promise<void> = Promise.resolve();
    if (vsComputer && youWon && me()) {
      earning = (async () => {
        try {
          const sid = await sessionId;
          if (!sid) return;
          const r = await claimAiWin(sid, moves);
          await refreshProfile();
          if (r.reward > 0) {
            play('coins');
            setResultReward(`+${r.reward} 💎`);
          } else if (r.capped) setResultReward('Daily 💎 limit reached');
        } catch (e) {
          toast(errorText(e));
        }
      })();
    }

    await new Promise((r) => setTimeout(r, BOARD_LOOK_MS));
    if (!alive) return;
    const res = await showResult(
      winner === 0
        ? { emoji: '🤝', title: 'Draw!', text: 'So close! Try again?' }
        : vsComputer
          ? youWon
            ? { emoji: '🏆', title: 'You win!', text: me() ? 'Great playing!' : 'Sign in to collect 💎 diamonds.', win: true }
            : { emoji: timedOut ? '⏰' : '😅', title: timedOut ? 'Time up!' : 'Oh no!', text: timedOut ? `You ran out of time, so ${bot ? bot.name : 'the robot'} wins.` : `${bot ? bot.name : 'The robot'} got ${gameMode} in a row.`, again: 'Try again' }
          : { emoji: '🏆', title: `${winner === 1 ? 'Player 1' : 'Player 2'} wins!`, text: timedOut ? `Player ${other(winner as Player)} ran out of time.` : undefined, win: true },
    );
    void earning;
    if (!alive) return;
    if (res === 'again') start();
    else go('/');
  }

  start();
  return () => {
    alive = false;
    timer.stop();
    view.destroy();
    closeResult();
  };
}
