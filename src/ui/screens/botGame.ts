// An online-style match against a computer player from the online list.
// It looks and plays like a normal online game: same entry fee and prize (settled
// on the server), the same 20-second timer, natural thinking time and the odd emoji.
import { h, toast, errorText, modal } from '../dom';
import { go, setLeaveGuard } from '../router';
import { BoardView } from '../boardView';
import { Mascot } from '../mascot';
import { PlayerCards, Countdown, modeTag } from '../players';
import { showResult, BOARD_LOOK_MS, closeResult } from '../celebrate';
import { Mode, isMode, Board, Player, emptyBoard, drop, winAt, isFull, other, validColumns, dropRow, idx, setMode, MODES, ROWS } from '../../game/board';
import { settings } from '../../settings';
import { askComputer } from '../../game/aiClient';
import { resultFriend } from '../profile';
import { waitingFor } from '../requests';
import { botById, botNearLevel, faceFor, recordBotResult, botFriends, setBotFriend, Bot } from '../../game/bots';
import { CHAT_EMOJIS } from '../../game/chat';
import { chatButton, emojiRow } from '../chatButton';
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
  // The game type picked for this match (from Friends or a request), else the one on the home screen.
  const asked = Number(params[1]);
  const gameMode: Mode = isMode(asked) ? asked : settings.mode;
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
  const cardsSlot = h('div', { class: 'cards-slot' });
  const bubbles = h('div', { class: 'bubbles' });
  let cards: PlayerCards;

  const countdown = new Countdown(
    (f, s) => {
      cards.setTimer(turn, f, s);
      if (s <= 5 && s > 0 && turn === human) play('tick');
    },
    () => {
      // Time's up: like a real match, running out of time loses.
      if (over || !alive || turn !== human) return;
      finish(other(human), [], false, true);
    },
  );

  root.append(
    h(
      'div',
      { class: 'game online' },
      // Chat bubbles pop up under the player cards, never on top of the board.
      h('div', { class: 'game-top' }, cardsSlot, h('div', { class: 'status-row' }, buddy.el, status), bubbles),
      h('div', { class: 'board-area' }, view.el),
      emojiRow((b, k) => say(b, k, true)),
      h('div', { class: 'game-actions' }, h('button', { class: 'btn ghost', onclick: leave }, '🏳️ Leave'), chatButton((b, k) => say(b, k, true))),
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
      { face: faceFor(me!.username), name: me!.username, sub: `Lv ${levelForXp(api.me()?.xp ?? me!.xp)}`, coin: human, look: looks[human] },
      { face: bot.face, name: bot.name, sub: `Lv ${bot.lvl}`, coin: other(human), look: looks[other(human)] },
    );
    cards.setMiddle(`${stake * 2} 💎`);
    cardsSlot.replaceChildren(modeTag(gameMode, MODES[gameMode].seconds), cards.el);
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
    let base = obvious ? 900 + Math.random() * 1200 : n < 2 ? 700 + Math.random() * 1300 : n < 6 ? 1200 + Math.random() * 2000 : 1800 + Math.random() * 4200;
    // Now and then a long think, or a very quick answer, like a real person.
    const r = Math.random();
    if (!obvious && n > 6 && r < 0.08) base = 7000 + Math.random() * 6000;
    else if (r > 0.94) base = 500 + Math.random() * 500;
    const cap = TURN_MS ? TURN_MS * (0.45 + Math.random() * 0.35) : 14000;
    return Math.min(cap, base * bot.speed);
  }

  /** Columns where `p` would win right now. */
  function winningCols(b: Board, p: Player): number[] {
    return validColumns(b).filter((c) => {
      const r = dropRow(b, c);
      b[idx(r, c)] = p;
      const w = winAt(b, r, c);
      b[idx(r, c)] = 0;
      return !!w;
    });
  }

  /**
   * People make small mistakes. Sometimes the computer player picks a different,
   * harmless-looking column instead of its best one (never one that hands you the
   * win straight away), and very rarely misses a block. It never cheats.
   */
  function humanize(best: number): number {
    if (Math.random() >= bot.slip) return best;
    const me2 = turn;
    const you = other(me2);
    const mustWin = winningCols(board, me2);
    if (mustWin.includes(best) && Math.random() > 0.25) return best;
    const mustBlock = winningCols(board, you);
    if (mustBlock.includes(best) && Math.random() > 0.35) return best;
    const safe = validColumns(board).filter((c) => {
      if (c === best) return false;
      // Try it on a copy: would our coin here let the other player win right on top of it?
      // (Row 0 is the bottom, so the space above is r + 1. This used to look at r - 1 on the
      // real board and wipe out the coin underneath, which made coins vanish.)
      const r = dropRow(board, c);
      if (r + 1 >= ROWS) return true;
      const test = board.slice();
      test[idx(r, c)] = me2;
      test[idx(r + 1, c)] = you;
      return !winAt(test, r + 1, c);
    });
    // Prefer columns near the one it meant to play, like a slip of the finger.
    const near = safe.filter((c) => Math.abs(c - best) <= 2);
    const pool = near.length ? near : safe;
    return pool.length ? pick(pool) : best;
  }

  async function botTurn() {
    const startBoard = board;
    const [best] = await Promise.all([askComputer(board, turn, bot.level, 0), wait(thinkTime())]);
    if (!alive || over || board !== startBoard) return;
    const col = humanize(best);
    move(col, true);
    // A strong move: now they can win next turn.
    if (!over && winningCols(board, other(human)).length >= 1) maybeReact(0.35, ['😎', '🔥', '😂']);
  }

  function move(col: number, forced: boolean) {
    if (over) return;
    if (!forced && turn !== human) return;
    countdown.stop();
    const blocked = turn === human && moves.length > 4 && winningCols(board, other(human)).includes(col);
    const res = drop(board, col, turn);
    board = res.board;
    moves.push(col);
    view.setBoard(board);
    play('drop');
    vibrate(15);
    const win = winAt(board, res.row, col);
    if (win) return void finish(win.winner, win.cells);
    if (isFull(board)) return void finish(0, []);
    if (blocked) maybeReact(0.9, ['Oops!', '😮', 'Nice move!', '🙈', '😢']);
    turn = other(turn);
    next();
  }

  async function finish(winner: 0 | Player, cells: number[], left = false, timedOut = false) {
    over = true;
    countdown.stop();
    view.setEnabled(false);
    cards?.setActive(null);
    const won = winner === human;
    // The tune plays once the connected coins have lit up.
    const tuneAt = performance.now() + (winner !== 0 && cells.length ? view.highlight(cells, won) : 0) * 1000;
    status.textContent = winner === 0 ? "It's a draw!" : won ? 'You win! 🎉' : `${bot.name} wins`;
    let result: Awaited<ReturnType<typeof api.finishBotMatch>> | null = null;
    try {
      // A time-out is settled like leaving: the computer player wins.
      if (matchId) result = await api.finishBotMatch(matchId, left || timedOut ? null : moves, left || timedOut);
      api.refreshProfile();
    } catch (e) {
      toast(errorText(e));
    }
    matchId = null;
    recordBotResult(bot.id, left || timedOut ? true : winner === 0 ? null : winner !== human);
    if (left || !alive) return;
    play(winner === 0 ? 'draw' : won ? 'victory' : 'defeat', Math.max(0, tuneAt - performance.now()) / 1000);
    vibrate(won ? [40, 60, 40, 60, 120] : 200);
    maybeReact(0.8, won ? ['Good game!', '👏', '😮', 'Wow!'] : winner === 0 ? ['Good game!', '🤝'] : ['Good game!', '😎', '🎉']);
    // After a loss some players just leave; others want a rematch.
    const botLost = won;
    const leaves = botLost && Math.random() < bot.sore;
    const wantsRematch = !leaves && Math.random() < 0.55 + bot.chatty * 0.3;
    if (wantsRematch) setTimeout(() => say('Play again?', 'text', false), 1400 + Math.random() * 1200);
    await wait(BOARD_LOOK_MS);
    if (!alive) return;
    if (leaves) toast(`${bot.name} left`);
    // Sometimes they ask to be friends after a good game.
    if (!botFriends()[bot.id] && Math.random() < 0.18 + bot.chatty * 0.2) {
      setTimeout(() => {
        setBotFriend(bot.id, 'in');
        toast(`💌 ${bot.name} wants to be friends! See Friends.`);
      }, 4000 + Math.random() * 5000);
    }
    const paid = result?.paid ?? 0;
    const friend = botFriends()[bot.id] ? undefined : await resultFriend(bot.name);
    let canRematch = !leaves;
    let first = true;
    while (alive) {
      const res = await showResult({
        again: canRematch ? 'New game' : 'Find a new game',
        rematch: canRematch ? `Rematch ${bot.name}` : undefined,
        note: canRematch && wantsRematch ? `💬 ${bot.name} wants a rematch!` : undefined,
        quiet: !first,
        friend,
        ...(winner === 0
          ? { emoji: '🤝', title: 'Draw!', text: 'Your diamonds are returned.' }
          : won
            ? { emoji: '🏆', title: 'You win!', text: `You beat ${bot.name}!`, reward: `+${paid || prize} 💎`, win: true }
            : { emoji: timedOut ? '⏰' : '😅', title: timedOut ? 'Time up!' : 'Good try!', text: timedOut ? `You ran out of time, so ${bot.name} wins.` : `${bot.name} got ${gameMode} in a row.`, reward: `-${stake} 💎` }),
      });
      first = false;
      if (!alive) return;
      if (res === 'rematch') {
        const answer = await askRematch(wantsRematch, botLost);
        if (!alive) return;
        if (answer === 'yes') return void start();
        if (answer === 'no') canRematch = false;
        continue;
      }
      return void go(res === 'again' ? '/online' : '/');
    }
  }

  /**
   * Ask for a rematch and wait for an answer like a person would give: quick and
   * almost always yes if they asked for one, otherwise it depends on their mood.
   */
  async function askRematch(theyAsked: boolean, theyLost: boolean): Promise<'yes' | 'no' | 'cancel'> {
    let cancelled = false;
    const w = waitingFor({ face: bot.face, name: bot.name, mode: gameMode, rematch: true });
    w.onCancel(() => (cancelled = true));
    const yesChance = theyAsked ? 0.95 : theyLost ? 0.62 - bot.sore * 0.4 : 0.7;
    wait(theyAsked ? 1000 + Math.random() * 1500 : 2000 + Math.random() * 3500).then(() => {
      if (Math.random() < yesChance) w.yes(`${bot.name} said yes! 🎉`);
      else w.no(pick([`${bot.name} said no thanks 🙈`, `${bot.name} has to go now. Bye! 👋`, `${bot.name} wants a break 😴`]));
    });
    const ok = await w.result;
    return ok ? 'yes' : cancelled ? 'cancel' : 'no';
  }

  async function leave() {
    if (!over) {
      const i = await modal('Leave the game? 😮', `If you leave now, ${bot.name} wins the ${prize} 💎.`, ['Keep playing', 'Leave']);
      if (i !== 1) return;
      await finish(other(human), [], true);
    }
    go('/online');
  }

  // Tapping the bottom bar mid-game asks first; leaving still counts as a loss.
  setLeaveGuard(async () => over || (await modal('Leave the game? 😮', `If you leave now, ${bot.name} wins the ${prize} 💎.`, ['Keep playing', 'Leave'])) === 1);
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
