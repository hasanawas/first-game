// Online lobby: quick match, private rooms (code + QR), invites.
import qrcode from 'qrcode-generator';
import { shareBase } from '../../platform';
import { h, toast, errorText, modal } from '../dom';
import { go } from '../router';
import * as api from '../../net/api';
import { play } from '../../audio';
import { bigBtn, backBtn } from './home';
import { BOTS, LEVEL_STARS, randomBot } from '../../game/bots';
import { levelForXp } from '../../game/progress';
import { watchPlayers, inviteToLobby } from '../lobby';

/** Shows a message and returns false if the player can't use online features yet. */
export function needOnline(root: HTMLElement, back = '/'): boolean {
  if (!api.online) {
    root.append(
      h(
        'div',
        { class: 'panel' },
        h('h1', {}, 'Online is not switched on yet'),
        h('p', {}, 'The game owner needs to connect a free Supabase project. See docs/SETUP.md. Meanwhile you can play vs the computer or on one phone.'),
        h('button', { class: 'btn', onclick: () => go(back) }, '⬅ Back'),
      ),
    );
    return false;
  }
  if (!api.me()) {
    sessionStorage.setItem('afterLogin', location.hash);
    go('/login');
    return false;
  }
  return true;
}

export function onlineScreen(root: HTMLElement) {
  if (!needOnline(root)) return;
  let searching = false;
  let timer: number | undefined;
  let searchStarted = 0;
  const BOT_AFTER_MS = 10000;
  const info = h('div', { class: 'note' }, 'Entry 10 💎 · Winner gets 20 💎');
  api.economy().then((e) => (info.textContent = `Entry ${e.pvp_entry} 💎 · Winner gets ${e.pvp_prize} 💎`));
  const status = h('div', { class: 'searching', hidden: true }, h('div', { class: 'spinner' }), h('span', {}, 'Finding a player…'));
  const matchBtn = bigBtn('⚡', 'Quick match', 'Play the next free player', 'green', () => toggle());
  const list = h('div', { class: 'list' });

  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, 'Play Online'),
      matchBtn,
      status,
      info,
      h('h2', { class: 'section' }, '🟢 Online now'),
      list,
      bigBtn('🔢', 'Play with a code', 'Make or join a private room', 'white', () => go('/room')),
      backBtn('/'),
    ),
  );

  const drawList = (people: api.LobbyPlayer[]) => {
    list.replaceChildren(
      ...people.map((pl) =>
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'avatar' }, '😀'),
          h('span', { class: 'name' }, pl.username, h('small', {}, ` · Lv ${levelForXp(pl.xp)}`)),
          h('button', { class: 'btn small primary', onclick: () => challenge(pl) }, 'Play'),
        ),
      ),
      ...BOTS.map((b) =>
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'avatar' }, b.face),
          h('span', { class: 'name' }, `${b.name} `, h('small', {}, `🤖 Bot · ${LEVEL_STARS[b.level]}`)),
          h('button', { class: 'btn small', onclick: () => go(`/play/bot/${b.id}`) }, 'Play'),
        ),
      ),
    );
  };
  const stopWatching = watchPlayers(drawList);

  async function challenge(pl: api.LobbyPlayer) {
    try {
      const g = await api.createRoom(pl.username);
      inviteToLobby(pl.id, g);
      toast(`Invite sent to ${pl.username}!`);
      go(g.status === 'active' ? `/game/${g.id}` : `/room/wait/${g.id}`);
    } catch (e) {
      toast(errorText(e));
    }
  }

  api.currentGame().then((g) => {
    if (g?.status === 'active') go(`/game/${g.id}`);
  });

  async function poll() {
    try {
      const g = await api.findMatch();
      if (g && g.status === 'active') {
        play('coins');
        return go(`/game/${g.id}`);
      }
      if (g && g.status === 'waiting') return go(`/room/wait/${g.id}`);
    } catch (e) {
      toast(errorText(e));
      stop();
      return;
    }
    if (!searching) return;
    // Nobody free right now: play a bot instead so nobody waits forever.
    if (Date.now() - searchStarted > BOT_AFTER_MS) {
      stop();
      await api.cancelMatch().catch(() => {});
      const b = randomBot(['easy', 'medium', 'hard'][Math.min(2, Math.floor(levelForXp(api.me()?.xp ?? 0) / 5))] as any);
      toast(`No players free right now. You're playing ${b.name} 🤖`);
      return go(`/play/bot/${b.id}`);
    }
    timer = window.setTimeout(poll, 2000);
  }

  function stop() {
    searching = false;
    clearTimeout(timer);
    status.hidden = true;
    matchBtn.querySelector('b')!.textContent = 'Quick match';
  }

  function toggle() {
    if (searching) {
      stop();
      api.cancelMatch();
      return;
    }
    searching = true;
    searchStarted = Date.now();
    status.hidden = false;
    matchBtn.querySelector('b')!.textContent = 'Cancel';
    poll();
  }

  return () => {
    if (searching) api.cancelMatch();
    stop();
    stopWatching();
  };
}

function qrFor(text: string): HTMLElement {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const box = h('div', { class: 'qr' });
  box.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true } as any);
  return box;
}

export function roomScreen(root: HTMLElement, params: string[]) {
  if (!needOnline(root, '/nearby')) return;
  let stopped = false;
  let timer: number | undefined;

  if (params[0] === 'wait' && params[1]) return waitFor(params[1]);

  const codeInput = h('input', {
    class: 'code-input',
    maxLength: 6,
    placeholder: 'ABC123',
    autocapitalize: 'characters',
    autocomplete: 'off',
    inputMode: 'text',
  });
  const invites = h('div', { class: 'list' });

  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, 'Play with a code'),
      
      bigBtn('✨', 'Make a room', 'Get a code for your friend', 'pink', create),
      h('div', { class: 'join-row' }, codeInput, h('button', { class: 'btn primary', onclick: () => join(codeInput.value) }, 'Join')),
      invites,
      h('button', { class: 'btn ghost', onclick: () => go('/nearby') }, '⬅ Back'),
    ),
  );

  api.invitesForMe().then((list) => {
    if (!list.length) return;
    invites.append(h('h2', { class: 'section' }, '💌 Invites'));
    for (const g of list) {
      invites.append(
        h(
          'div',
          { class: 'row' },
          h('span', {}, `${g.from} challenged you`),
          h('button', { class: 'btn small primary', onclick: () => join(g.code!) }, 'Accept'),
          h('button', { class: 'btn small', onclick: () => api.cancelRoom(g.id).then(() => go('/room')) }, 'Decline'),
        ),
      );
    }
  });

  async function create() {
    try {
      const g = await api.createRoom();
      go(g.status === 'active' ? `/game/${g.id}` : `/room/wait/${g.id}`);
    } catch (e) {
      toast(errorText(e));
    }
  }

  function waitFor(id: string) {
    const box = h('div', { class: 'panel' }, h('div', { class: 'spinner' }));
    root.append(box);
    (async () => {
      const g = await api.getGame(id);
      if (!g || g.status === 'cancelled' || g.status === 'finished') return go('/room');
      if (g.status === 'active') return go(`/game/${g.id}`);
      const link = `${shareBase()}#/join/${g.code}`;
      box.innerHTML = '';
      box.append(
        h('h1', {}, 'Waiting for your friend…'),
        h('p', { class: 'note' }, g.invitee ? 'Your friend got an invite. Or share this code:' : 'Show this to your friend:'),
        h('div', { class: 'room-code' }, g.code ?? ''),
        qrFor(link),
        navigator.share
          ? h('button', { class: 'btn', onclick: () => navigator.share({ title: 'Coin Clash', text: `Play Coin Clash with me! Room code ${g.code}`, url: link }).catch(() => {}) }, 'Share link')
          : h('button', { class: 'btn', onclick: () => navigator.clipboard?.writeText(link).then(() => toast('Link copied')) }, 'Copy link'),
        h('button', { class: 'btn ghost', onclick: () => api.cancelRoom(g.id).then(() => go('/room')) }, 'Cancel room'),
      );
      const check = async () => {
        if (stopped) return;
        const now = await api.getGame(id).catch(() => null);
        if (now?.status === 'active') {
          play('coins');
          return go(`/game/${id}`);
        }
        if (now && now.status !== 'waiting') return go('/room');
        timer = window.setTimeout(check, 2000);
      };
      check();
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

async function join(code: string) {
  code = code.trim().toUpperCase();
  if (code.length !== 6) return toast('Room codes have 6 characters');
  try {
    const g = await api.joinRoom(code);
    await api.refreshProfile();
    go(g.status === 'active' ? `/game/${g.id}` : `/room/wait/${g.id}`);
  } catch (e) {
    toast(errorText(e));
  }
}

/** Opened from a QR code / shared link: #/join/ABC123 */
export function joinLinkScreen(root: HTMLElement, params: string[]) {
  if (!needOnline(root, '/nearby')) return;
  const code = params[0] ?? '';
  root.append(h('div', { class: 'panel' }, h('div', { class: 'spinner' })));
  modal('Join game?', `Join room ${code}? It costs the normal online entry fee.`, ['Join', 'Cancel']).then((i) =>
    i === 0 ? join(code) : go('/'),
  );
}
