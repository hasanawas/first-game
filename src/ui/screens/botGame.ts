// An online-style match against a computer player from the online list.
// It looks and plays like a normal online game: same entry fee and prize (settled
// on the server), the same 20-second timer, natural thinking time and the odd emoji.
import { h, toast, errorText, modal } from '../dom';
import { go } from '../router';
import { BoardView } from '../boardView';
import { Mascot } from '../mascot';
import { PlayerCards, Countdown } from '../players';
import { showResult, closeResult } from '../celebrate';
import { Board, Player, emptyBoard, drop, winAt, isFull, other, validColumns, dropRow, idx, setMode, MODES } from '../../game/board';
import { settings } from '../../settings';
import { askComputer } from '../../game/aiClient';
import { botById, botNearLevel, Bot } from '../../game/bots';
import { CHAT_EMOJIS, CHAT_PHRASES } from '../../game/chat';
import { levelForXp } from '../../game/progress';
import { boardLooks } from '../../game/coins';
import { play, vibrate } from '../../audio';
import * as api from '../../net/api';

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function botGameScreen(root: HTMLElement, params: string[]) {
  const me = api.me();
  if (!me) return go('/online');
  const bot: Bot = botById(params[0]) ?? botNearLevel(levelForXp(me.xp));
  const gameMode = settings.mode;
  setMode(gameMode);
  const TURN_MS = MODES[gameMode].seconds * 1000; // 0 = no timer (4 in a row)

  let alive = true;
  let board: Board = emptyBoard();
  let turn: Player = 1;
  let human: Player = Math.random() < 0.5 ? 1 : 2;
  let moves: number[] = [];
  let over = true;
  let matchId: string | null = null;
  let stake = 10;
  let prize = 20;

  const view = new BoardView((col) => move(col, false));
  const status = h('div', { class: 'status' }, 'Getting ready…');
  const buddy = new Mascot('small').follow(status);
  const cardsSlot = h('div');
  const bubbles = h('div', { class: 'bubbles' });
  let cards: PlayerCards;

  const countdown = new Countdown(
    (f, s) => {
      cards.setTimer(turn, f, s);
      if (s <= 5 && s > 0 && turn === human) play('tick');
    },
    () => {
      if (over || !alive || turn !== human) return;
      const cols = validColumns(board);
      toast('⏰ Time up! A coin was dropped for you.');
      move(pick(cols), true);
    },
  );

  root.append(
    h(
      'div',
      { class: 'game online' },
      cardsSlot,
      h('div', { class: 'status-row' }, buddy.el, status),
      h('div', { class: 'board-area', style: { position: 'relative' } }, view.el, bubbles),
      h('div', { class: 'emoji-row', 'aria-label': 'Send an emoji' }, ...CHAT_EMOJIS.map((e) => h('button', { class: 'emoji', onclick: () => say(e, 'emoji', true) }, e))),
      h('div', { class: 'emoji-row', 'aria-label': 'Send a message' }, ...CHAT_PHRASES.map((t) => h('button', { class: 'phrase', onclick: () => say(t, 'text', true) }, t))),
      h('div', { class: 'game-actions' }, h('button', { class: 'btn ghost', onclick: leave }, '🏳️ Leave')),
    ),
  );

  function say(body: string, kind: 'emoji' | 'text', mine: boolean) {
    if (!alive) return;
    if (!mine) play('chat');
    const b = h('div', { class: `bubble ${mine ? 'mine' : 'theirs'} ${kind === 'emoji' ? 'emoji' : ''}` }, body);
    bubbles.append(b);
    setTimeout(() => b.remove(), 3000);
    // Sometimes they answer back, like a real person would.
    if (mine && Math.random() < bot.chatty * 0.6) {
      const reply = body === 'Good game!' || body === 'Thanks!' ? pick(['Good game!', '👍', '🤝']) : body === 'Hello!' ? pick(['Hello!', '👋', 'Good luck!']) : pick(['😂', '👍', '😎', 'Wow!']);
      setTimeout(() => say(reply, CHAT_EMOJIS.includes(reply) ? 'emoji' : 'text', false), 900 + Math.random() * 1800);
    }
  }

  /** Sometimes the other player reacts to what happens on the board. */
  function maybeReact(chance: number, options: string[]) {
    if (Math.random() < chance * bot.chatty) {
      const r = pick(options);
      setTimeout(() => say(r, CHAT_EMOJIS.includes(r) || r === '👋' ? 'emoji' : 'text', false), 500 + Math.random() * 1500);
    }
  }

  async function start() {
    closeResult();
    status.textContent = 'Getting ready…';
    human = other(human); // take turns going first
    try {
      matchId = await api.startBotMatch(bot.level, human, gameMode);
    } catch (e) {
      toast(errorText(e));
      return go('/online');
    }
    api.refreshProfile();
    const eco = await api.economy();
    stake = eco.pvp_entry;
    prize = eco.pvp_prize;
    if (!alive) return;
    board = emptyBoard();
    moves = [];
    turn = 1;
    over = false;
    const mine = api.me()?.coin_design ?? me!.coin_design;
    const looks = human === 1 ? boardLooks(mine, bot.coin) : boardLooks(bot.coin, mine);
    view.setLooks(looks);
    cards = new PlayerCards(
      { face: '😀', name: me!.username, sub: `Lv ${levelForXp(api.me()?.xp ?? me!.xp)}`, coin: human, look: looks[human] },
      { face: '😺', name: bot.name, sub: `Lv ${bot.lvl}`, coin: other(human), look: looks[other(human)] },
    );
    cards.setMiddle(`${stake * 2} 💎`, `${gameMode} in a row`);
    cardsSlot.replaceChildren(cards.el);
    view.reset();
    maybeReact(0.7, ['Hello!', 'Good luck!', '👋', '😎']);
    next();
  }

  function next() {
    const mine = turn === human;
    cards.setActive(turn);
    status.textContent = mine ? 'Your turn! 👆' : `${bot.name}'s turn`;
    status.dataset.turn = String(turn);
    status.classList.remove('pulse');
    void status.offsetWidth;
    status.classList.add('pulse');
    view.setEnabled(mine, turn);
    if (TURN_MS) countdown.start(TURN_MS);
    else countdown.stop();
    if (!mine) botTurn();
  }

  /** Thinking time like a person: quick when the move is obvious, longer in the middle game. */
  function thinkTime(): number {
    const n = moves.length;
    const obvious = n === 0 || validColumns(board).some((c) => {
      const r = dropRow(board, c);
      for (const p of [1, 2] as Player[]) {
        board[idx(r, c)] = p;
        const w = winAt(board, r, c);
        board[idx(r, c)] = 0;
        if (w) return true;
      }
      return false;
    });
    const base = obvious ? 900 + Math.random() * 1200 : n < 6 ? 1200 + Math.random() * 2000 : 1800 + Math.random() * 4200;
    return Math.min(TURN_MS ? TURN_MS * 0.55 : 9000, base * bot.speed);
  }

  async function botTurn() {
    const startBoard = board;
    const [col] = await Promise.all([askComputer(board, turn, bot.level, 0), wait(thinkTime())]);
    if (!alive || over || board !== startBoard) return;
    move(col, true);
  }

  function move(col: number, forced: boolean) {
    if (over) return;
    if (!forced && turn !== human) return;
    countdown.stop();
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

  async function finish(winner: 0 | Player, cells: number[], left = false) {
    over = true;
    countdown.stop();
    view.setEnabled(false);
    cards?.setActive(null);
    if (winner !== 0 && cells.length) view.highlight(cells);
    const won = winner === human;
    status.textContent = winner === 0 ? "It's a draw!" : won ? 'You win! 🎉' : `${bot.name} wins`;
    let result: Awaited<ReturnType<typeof api.finishBotMatch>> | null = null;
    try {
      if (matchId) result = await api.finishBotMatch(matchId, left ? null : moves, left);
      api.refreshProfile();
    } catch (e) {
      toast(errorText(e));
    }
    matchId = null;
    if (left || !alive) return;
    play(winner === 0 ? 'draw' : won ? 'win' : 'lose');
    vibrate(won ? [40, 60, 40, 60, 120] : 200);
    maybeReact(0.8, won ? ['Good game!', '👏', '😮', 'Wow!'] : winner === 0 ? ['Good game!', '🤝'] : ['Good game!', '😎', '🎉']);
    await wait(1100);
    if (!alive) return;
    const paid = result?.paid ?? 0;
    const res = await showResult(
      winner === 0
        ? { emoji: '🤝', title: 'Draw!', text: 'Your diamonds are returned.' }
        : won
          ? { emoji: '🏆', title: 'You win!', text: `You beat ${bot.name}!`, reward: `+${paid || prize} 💎`, win: true }
          : { emoji: '😅', title: 'Good try!', text: `${bot.name} got ${gameMode} in a row.`, reward: `-${stake} 💎` },
    );
    if (!alive) return;
    if (res === 'again') go('/online');
    else go('/');
  }

  async function leave() {
    if (!over) {
      const i = await modal('Leave the game? 😮', `If you leave now, ${bot.name} wins the ${prize} 💎.`, ['Keep playing', 'Leave']);
      if (i !== 1) return;
      await finish(other(human), [], true);
    }
    go('/online');
  }

  start();
  return () => {
    // Leaving the screen mid-game counts as leaving the match.
    if (!over && matchId) api.finishBotMatch(matchId, null, true).then(() => api.refreshProfile()).catch(() => {});
    alive = false;
    countdown.stop();
    view.destroy();
    closeResult();
  };
}
