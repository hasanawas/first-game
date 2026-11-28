// Keeps the player in the online lobby while signed in, so friends can see them
// and invites pop up wherever they are in the app.
import * as api from '../net/api';
import { modal, toast, errorText } from './dom';
import { go } from './router';
import { play, vibrate } from '../audio';
import { startBotInvites } from './botInvites';

let lobby: ReturnType<typeof api.joinLobby> | null = null;
let players: api.LobbyPlayer[] = [];
const listeners = new Set<(p: api.LobbyPlayer[]) => void>();

export function onlinePlayers() {
  return players;
}

export function watchPlayers(fn: (p: api.LobbyPlayer[]) => void) {
  listeners.add(fn);
  fn(players);
  return () => listeners.delete(fn);
}

export function inviteToLobby(to: string, game: api.Game) {
  lobby?.invite(to, game);
}

export function syncLobby() {
  const signedIn = api.online && !!api.me();
  if (signedIn) startBotInvites();
  if (signedIn && !lobby) {
    lobby = api.joinLobby(
      (list) => {
        players = list;
        listeners.forEach((f) => f(players));
      },
      async (inv) => {
        play('chat');
        vibrate([60, 40, 60]);
        const i = await modal(`${inv.from.username} wants to play! 🎮`, 'Join their game? It uses your normal online entry.', ['Play!', 'No thanks']);
        if (i !== 0) {
          api.cancelRoom(inv.gameId).catch(() => {});
          return;
        }
        try {
          const g = await api.joinRoom(inv.code);
          await api.refreshProfile();
          go(`/game/${g.id}`);
        } catch (e) {
          toast(errorText(e));
        }
      },
    );
  } else if (!signedIn && lobby) {
    lobby.leave();
    lobby = null;
    players = [];
  }
}
