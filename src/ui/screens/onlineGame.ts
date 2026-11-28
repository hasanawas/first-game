// An online match. The server decides everything; this screen just shows it
// and sends our moves. Live updates arrive through Supabase Realtime, with a
// slow backup check every few seconds in case a phone's connection blips.
import { h, toast, errorText, modal } from '../dom';
import { go } from '../router';
import { BoardView } from '../boardView';
import * as api from '../../net/api';
import { play, vibrate } from '../../audio';
import type { Player } from '../../game/board';

const EMOJIS = ['👍', '😂', '😮', '😡', '🔥', '👏', '🤝', 'GG'];

export function onlineGameScreen(root: HTMLElement, params: string[]) {
  const id = params[0];
  const uid = api.myId();
  if (!id || !uid) return go('/online');

  let game: api.Game | null = null;
  let mine: Player = 1;
  let names: Record<string, string> = {};
  let alive = true;
  let sending = false;
  let deadlineAt = 0;
  let totalMs = 15000;
  let claimed = false;
  let lastTick = -1;
  let announced = false;

  const view = new BoardView((col) => move(col));
  const status = h('div', { class: 'status' });
  const players = h('div', { class: 'scoreline' });
  const timerBar = h('div', { class: 'timer' }, h('i'));
  const timerText = h('span', { class: 'timer-text' });
  const bubbles = h('div', { class: 'bubbles' });
  const log = h('div', { class: 'chat-log' });
  const input = h('input', { class: 'chat-input', maxLength: 200, placeholder: 'Say something…', enterKeyHint: 'send' });
  const leaveBtn = h('button', { class: 'btn ghost', onclick: leave }, '🏳️ Leave');

  root.append(
    h(
      'div',
      { class: 'game online' },
      players,
      h('div', { class: 'status-row' }, status, timerText),
      timerBar,
      h('div', { class: 'board-wrap' }, view.el, bubbles),
      h('div', { class: 'emoji-row' }, ...EMOJIS.map((e) => h('button', { class: 'emoji', onclick: () => chat(e, 'emoji') }, e))),
      h(
        'form',
        { class: 'chat-form', onsubmit: (ev: Event) => (ev.preventDefault(), input.value.trim() && chat(input.value.trim(), 'text'), (input.value = '')) },
        input,
        h('button', { class: 'btn small', type: 'submit' }, 'Send'),
      ),
      log,
      h('div', { class: 'game-actions' }, leaveBtn),
    ),
  );

  function nameOf(p: Player) {
    if (!game) return '';
    const pid = p === 1 ? game.player1 : game.player2;
    return pid === uid ? 'You' : names[pid ?? ''] ?? 'Opponent';
  }

  function apply(g: api.Game) {
    // Ignore older updates arriving late.
    if (game && g.moves.length < game.moves.length) return;
    if (game && g.moves.length === game.moves.length && game.status === 'finished') return;
    const newMove = game && g.moves.length > game.moves.length;
    game = g;
    mine = g.player1 === uid ? 1 : 2;
    view.setBoard(g.board as any);
    if (newMove) {
      play('drop');
      if (g.turn === mine && g.status === 'active') vibrate(30);
    }
    players.innerHTML = '';
    players.append(
      h('span', {}, h('i', { class: `dot p${mine}` }), nameOf(mine)),
      h('span', { class: 'vs' }, `${g.stake * 2} 💎 pot`),
      h('span', {}, nameOf(mine === 1 ? 2 : 1), h('i', { class: `dot p${mine === 1 ? 2 : 1}` })),
    );

    if (g.status === 'active') {
      const myTurn = g.turn === mine;
      view.setEnabled(myTurn && !sending, g.turn);
      status.textContent = myTurn ? 'Your turn!' : `${nameOf(g.turn)}'s turn`;
      status.dataset.turn = String(g.turn);
      // Count down using the server's own timestamps, so a wrong phone clock doesn't matter.
      const total = new Date(g.turn_deadline!).getTime() - new Date(g.updated_at).getTime();
      totalMs = Math.max(1000, total);
      deadlineAt = Date.now() + total;
      claimed = false;
    } else if (g.status === 'finished') {
      finished(g);
    } else if (g.status === 'cancelled') {
      go('/online');
    }
  }

  function finished(g: api.Game) {
    view.setEnabled(false);
    deadlineAt = 0;
    timerText.textContent = '';
    leaveBtn.textContent = '← Home';
    if (g.win_cells) view.highlight(g.win_cells);
    if (announced) return;
    announced = true;
    const won = g.winner === mine;
    const draw = g.winner === 0;
    const why: Record<string, string> = {
      four: '',
      left: won ? 'Your opponent left the game.' : 'You left the game.',
      timeout: won ? 'Your opponent ran out of time.' : 'You ran out of time too many times.',
      abandoned: won ? 'Your opponent disconnected.' : 'You were away too long.',
      draw: '',
    };
    status.textContent = draw ? "It's a draw" : won ? 'You win! 🎉' : 'You lose';
    play(draw ? 'draw' : won ? 'win' : 'lose');
    vibrate(won ? [40, 60, 40, 60, 120] : 200);
    api.refreshProfile();
    const prize = draw ? `Your ${g.stake} 💎 entry is returned.` : won ? `+${g.prize} 💎` : `-${g.stake} 💎`;
    setTimeout(() => {
      if (!alive) return;
      modal(status.textContent!, `${why[g.end_reason ?? ''] ?? ''} ${prize}`.trim(), ['Play again', 'Home']).then((i) =>
        go(i === 0 ? '/online' : '/'),
      );
    }, 900);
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
    const who = m.user_id === uid ? 'You' : names[m.user_id] ?? 'Opponent';
    log.prepend(h('div', { class: 'chat-line' }, h('b', {}, `${who}: `), m.body));
    if (m.user_id !== uid) play('chat');
    const b = h('div', { class: `bubble ${m.user_id === uid ? 'mine' : 'theirs'} ${m.kind}` }, m.body);
    bubbles.append(b);
    setTimeout(() => b.remove(), 3000);
  }

  async function leave() {
    if (game?.status === 'active') {
      const i = await modal('Leave the game?', `Leaving now counts as a loss and your opponent gets the ${game.prize} 💎.`, ['Stay', 'Leave']);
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

  // Turn timer: when it runs out, ask the server to check and play the auto-move.
  const tick = window.setInterval(() => {
    if (!game || game.status !== 'active' || !deadlineAt) return;
    const left = Math.max(0, deadlineAt - Date.now());
    const secs = Math.ceil(left / 1000);
    timerText.textContent = `⏱ ${secs}s`;
    (timerBar.firstElementChild as HTMLElement).style.width = `${Math.min(100, (left / totalMs) * 100)}%`;
    timerBar.classList.toggle('low', secs <= 5);
    if (secs <= 5 && secs !== lastTick && game.turn === mine && secs > 0) play('tick');
    lastTick = secs;
    if (left === 0 && !claimed && Date.now() - deadlineAt > 1200) {
      claimed = true;
      api.claimTimeout(game.id).then(apply).catch(() => (claimed = false));
    }
  }, 250);

  const backup = window.setInterval(async () => {
    const g = await api.getGame(id).catch(() => null);
    if (g && alive) apply(g);
  }, 4000);

  let unwatch = () => {};
  (async () => {
    const g = await api.getGame(id);
    if (!g || !alive) return go('/online');
    const profs = await api.getProfiles([g.player1, g.player2!].filter(Boolean));
    names = Object.fromEntries(Object.values(profs).map((p) => [p.id, p.username]));
    apply(g);
    (await api.chatHistory(id)).forEach((m) => log.prepend(h('div', { class: 'chat-line' }, h('b', {}, `${m.user_id === uid ? 'You' : names[m.user_id]}: `), m.body)));
    unwatch = api.watchGame(id, (ng) => alive && apply(ng), (m) => alive && showChat(m));
  })();

  return () => {
    alive = false;
    clearInterval(tick);
    clearInterval(backup);
    unwatch();
  };
}
