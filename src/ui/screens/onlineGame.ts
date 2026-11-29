// An online match. The server decides everything; this screen shows it and sends our moves.
// Live updates come through Supabase Realtime, with a slow backup check every few seconds.
import { faceFor } from '../../game/bots';
import { resultFriend } from '../profile';
import { waitingFor } from '../requests';
import { inviteToLobby, REMATCH_WAIT_MS } from '../lobby';
import { h, toast, errorText, modal } from '../dom';
import { go, setLeaveGuard } from '../router';
import { BoardView } from '../boardView';
import { Mascot } from '../mascot';
import { PlayerCards, Countdown, modeTag } from '../players';
import { showResult, BOARD_LOOK_MS, closeResult } from '../celebrate';
import * as api from '../../net/api';
import { play, vibrate } from '../../audio';
import { chatButton, emojiRow } from '../chatButton';
import { levelForXp } from '../../game/progress';
import { boardLooks } from '../../game/coins';
import { Player, Mode, MODES, isMode, setMode, modeOfBoard } from '../../game/board';

export function onlineGameScreen(root: HTMLElement, params: string[]) {
  const id = params[0];
  const uid = api.myId();
  if (!id || !uid) return go('/online');

  let game: api.Game | null = null;
  let mine: Player = 1;
  let profiles: Record<string, api.Profile> = {};
  let alive = true;
  let sending = false;
  let announced = false;
  let deadlineKey = ''; // which turn the countdown is running for
  let claimTimer: number | undefined;
  let cards: PlayerCards | null = null;
  let gameMode: Mode = 5;

  const view = new BoardView((col) => move(col));
  const status = h('div', { class: 'status' }, 'Getting ready…');
  const buddy = new Mascot('small').follow(status);
  const cardsSlot = h('div', { class: 'cards-slot' });
  const bubbles = h('div', { class: 'bubbles' });
  const leaveBtn = h('button', { class: 'btn ghost', onclick: leave }, '🏳️ Leave');

  const countdown = new Countdown(
    (fraction, secs) => {
      if (!game || !cards) return;
      // 4 in a row has no timer (the server only has a long idle limit).
      if (!MODES[gameMode].seconds) return;
      cards.setTimer(game.turn, fraction, secs);
      if (secs <= 5 && secs > 0 && game.turn === mine) play('tick');
    },
    () => claim(),
  );

  root.append(
    h(
      'div',
      { class: 'game online' },
      // Chat bubbles pop up under the player cards, never on top of the board.
      h('div', { class: 'game-top' }, cardsSlot, h('div', { class: 'status-row' }, buddy.el, status), bubbles),
      h('div', { class: 'board-area' }, view.el),
      emojiRow((b, k) => chat(b, k)),
      h('div', { class: 'game-actions' }, leaveBtn, chatButton((b, k) => chat(b, k))),
    ),
  );

  const nameOf = (pid: string | null) => (pid === uid ? 'You' : profiles[pid ?? '']?.username ?? 'Player');
  const pidOf = (p: Player) => (p === 1 ? game!.player1 : game!.player2);

  function buildCards() {
    if (!game) return;
    const theirs: Player = mine === 1 ? 2 : 1;
    const meP = profiles[uid!];
    const them = profiles[pidOf(theirs) ?? ''];
    const looks = boardLooks(profiles[game.player1]?.coin_design, profiles[game.player2 ?? '']?.coin_design);
    view.setLooks(looks);
    cards = new PlayerCards(
      { face: faceFor(meP?.username ?? 'You'), name: meP?.username ?? 'You', sub: meP ? `Lv ${levelForXp(meP.xp)}` : '', coin: mine, look: looks[mine] },
      { face: faceFor(them?.username ?? 'Player'), name: them?.username ?? 'Player', sub: them ? `Lv ${levelForXp(them.xp)}` : '', coin: theirs, look: looks[theirs] },
    );
    cards.setMiddle(`${game.stake * 2} 💎`);
    cardsSlot.replaceChildren(modeTag(gameMode, MODES[gameMode].seconds), cards.el);
  }

  function apply(g: api.Game) {
    // Ignore older updates arriving late.
    if (game && g.moves.length < game.moves.length) return;
    if (game && game.status === 'finished') return;
    const newMove = !!game && g.moves.length > game.moves.length;
    const first = !game;
    game = g;
    mine = g.player1 === uid ? 1 : 2;
    if (first) {
      // Use this game's mode (4, 5 or 6 in a row) for the board and the rules.
      gameMode = isMode(g.mode) ? g.mode : modeOfBoard(g.board);
      setMode(gameMode);
      view.rebuild();
      buildCards();
    }
    view.setBoard(g.board as any);
    if (newMove) {
      play('drop');
      if (g.turn === mine && g.status === 'active') vibrate(30);
    }

    if (g.status === 'active') {
      const myTurn = g.turn === mine;
      view.setEnabled(myTurn && !sending, g.turn);
      cards?.setActive(g.turn);
      const text = myTurn ? 'Your turn! 👆' : `${nameOf(pidOf(g.turn))}'s turn`;
      if (status.textContent !== text) {
        status.textContent = text;
        status.classList.remove('pulse');
        void status.offsetWidth;
        status.classList.add('pulse');
      }
      status.dataset.turn = String(g.turn);
      // Only restart the countdown when the server set a NEW deadline. (Before, every
      // backup refresh restarted it, so it never reached zero.) We count down using the
      // server's own timestamps, so a phone with the wrong clock still works.
      const key = `${g.moves.length}|${g.turn_deadline}`;
      if (key !== deadlineKey && g.turn_deadline) {
        deadlineKey = key;
        clearTimeout(claimTimer);
        const total = new Date(g.turn_deadline).getTime() - new Date(g.updated_at).getTime();
        countdown.start(total, Math.min(total, (MODES[gameMode].seconds || 120) * 1000));
      }
    } else if (g.status === 'finished') {
      finished(g);
    } else if (g.status === 'cancelled') {
      go('/online');
    }
  }

  /** Time is up: ask the server to check its clock and drop a coin for the slow player. */
  async function claim() {
    if (!game || game.status !== 'active') return;
    try {
      apply(await api.claimTimeout(game.id));
    } catch {
      /* try again below */
    }
    // If the server's clock wasn't quite there yet, ask again shortly.
    if (alive && game?.status === 'active') {
      claimTimer = window.setTimeout(() => {
        if (alive && game?.status === 'active' && `${game.moves.length}|${game.turn_deadline}` === deadlineKey) claim();
      }, 1500);
    }
  }

  async function finished(g: api.Game) {
    countdown.stop();
    clearTimeout(claimTimer);
    view.setEnabled(false);
    cards?.setActive(null);
    leaveBtn.textContent = '🏠 Home';
    if (announced) return; // already lit up and played
    announced = true;
    const won = g.winner === mine;
    // The tune plays once the connected coins have lit up.
    const tuneIn = g.win_cells ? view.highlight(g.win_cells, won) : 0;
    const draw = g.winner === 0;
    const why: Record<string, string> = {
      left: won ? 'The other player left.' : 'You left the game.',
      timeout: won ? 'The other player ran out of time.' : 'You ran out of time.',
      abandoned: won ? 'The other player went away.' : 'You were away too long.',
    };
    status.textContent = draw ? "It's a draw!" : won ? 'You win! 🎉' : 'You lose';
    play(draw ? 'draw' : won ? 'victory' : 'defeat', tuneIn);
    vibrate(won ? [40, 60, 40, 60, 120] : 200);
    api.refreshProfile();
    await new Promise((r) => setTimeout(r, BOARD_LOOK_MS));
    if (!alive) return;
    const themId = pidOf(mine === 1 ? 2 : 1);
    const themName = profiles[themId ?? '']?.username;
    const friend = await resultFriend(themName);
    let canRematch = !!themId && !!themName;
    let first = true;
    while (alive) {
      const res = await showResult({
        friend,
        quiet: !first,
        rematch: canRematch ? `Rematch ${themName}` : undefined,
        ...(draw
          ? { emoji: '🤝', title: 'Draw!', text: 'Your diamonds are returned.', again: canRematch ? 'New game' : 'Play again' }
          : won
            ? { emoji: '🏆', title: 'You win!', text: why[g.end_reason ?? ''] ?? 'Amazing!', reward: `+${g.prize} 💎`, win: true, again: canRematch ? 'New game' : undefined }
            : { emoji: '😅', title: 'Good try!', text: why[g.end_reason ?? ''] ?? 'You will get them next time!', reward: `-${g.stake} 💎`, again: canRematch ? 'New game' : 'Play again' }),
      });
      first = false;
      if (!alive) return;
      if (res === 'rematch') {
        const answer = await askRematch(g, themId!, themName!);
        if (!alive || answer === 'yes') return;
        if (answer === 'no') canRematch = false;
        continue;
      }
      return void go(res === 'again' ? '/online' : '/');
    }
  }

  /**
   * Ask the other player for a rematch of the same game type and wait for their answer.
   * If they had already asked us, the new game starts straight away.
   */
  async function askRematch(old: api.Game, themId: string, themName: string): Promise<'yes' | 'no' | 'cancel'> {
    const w = waitingFor({ face: faceFor(themName), name: themName, mode: gameMode, rematch: true });
    let cancelled = false;
    let room: api.Game | null = null;
    let pollTimer: number | undefined;
    w.onCancel(() => {
      cancelled = true;
      if (room) api.cancelRoom(room.id).catch(() => {});
    });
    const startedAt = Date.now();
    const poll = async () => {
      if (!alive || cancelled || !room) return;
      const now = await api.getGame(room.id).catch(() => null);
      if (!alive || cancelled) return;
      if (now?.status === 'active') return w.yes(`${themName} said yes! 🎉`);
      if (now && now.status !== 'waiting') return w.no(`${themName} said no thanks 🙈`);
      if (Date.now() - startedAt > REMATCH_WAIT_MS + 2000) {
        api.cancelRoom(room.id).catch(() => {});
        return w.no(`${themName} didn't answer. Maybe later!`);
      }
      pollTimer = window.setTimeout(poll, 1500);
    };
    try {
      try {
        room = await api.requestRematch(old.id);
      } catch (e) {
        // Before 010_rematch.sql is run, a rematch is a normal game request with the same game type.
        if (!/010_rematch/.test(errorText(e))) throw e;
        room = await api.createRoom(themName, gameMode);
      }
      if (cancelled) {
        if (room.status === 'waiting') api.cancelRoom(room.id).catch(() => {});
      } else if (room.status === 'active') w.yes(`${themName} said yes! 🎉`);
      else {
        inviteToLobby(themId, room, old.id);
        poll();
      }
    } catch (e) {
      w.no(errorText(e));
    }
    const ok = await w.result;
    clearTimeout(pollTimer);
    if (ok && alive && room) {
      await api.refreshProfile();
      go(`/game/${room.id}`);
      return 'yes';
    }
    return cancelled ? 'cancel' : 'no';
  }

  async function move(col: number) {
    if (!game || sending) return;
    sending = true;
    view.setEnabled(false);
    try {
      apply(await api.makeMove(game.id, col));
    } catch (e) {
      toast(errorText(e));
    } finally {
      sending = false;
      if (game?.status === 'active') view.setEnabled(game.turn === mine, game.turn);
    }
  }

  async function chat(body: string, kind: 'text' | 'emoji') {
    try {
      await api.sendChat(id, body, kind);
    } catch (e) {
      toast(errorText(e));
    }
  }

  function showChat(m: api.ChatMessage) {
    if (m.user_id !== uid) play('chat');
    const b = h('div', { class: `bubble ${m.user_id === uid ? 'mine' : 'theirs'} ${m.kind}` }, m.body);
    bubbles.append(b);
    setTimeout(() => b.remove(), 3000);
  }

  async function leave() {
    if (game?.status === 'active') {
      const i = await modal('Leave the game? 😮', `If you leave now, the other player wins the ${game.prize} 💎.`, ['Keep playing', 'Leave']);
      if (i !== 1) return;
      try {
        apply(await api.forfeit(game.id));
      } catch (e) {
        toast(errorText(e));
      }
      return;
    }
    go('/');
  }

  // Tapping the bottom bar mid-game asks first, and leaving gives up the game.
  setLeaveGuard(async () => {
    if (game?.status !== 'active') return true;
    const i = await modal('Leave the game? 😮', `If you leave now, the other player wins the ${game.prize} 💎.`, ['Keep playing', 'Leave']);
    if (i !== 1) return false;
    await api.forfeit(game.id).catch(() => {});
    return true;
  });

  const backup = window.setInterval(async () => {
    const g = await api.getGame(id).catch(() => null);
    if (g && alive) apply(g);
  }, 4000);

  let unwatch = () => {};
  (async () => {
    const g = await api.getGame(id);
    if (!g || !alive) return go('/online');
    profiles = await api.getProfiles([g.player1, g.player2!].filter(Boolean));
    if (!alive) return;
    apply(g);
    unwatch = api.watchGame(id, (ng) => alive && apply(ng), (m) => alive && showChat(m));
  })();

  return () => {
    alive = false;
    countdown.stop();
    clearTimeout(claimTimer);
    clearInterval(backup);
    view.destroy();
    closeResult();
    unwatch();
  };
}
