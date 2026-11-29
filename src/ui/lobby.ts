// Keeps the player in the online lobby while signed in, so friends can see them
// and invites pop up wherever they are in the app.
import * as api from '../net/api';
import { toast, errorText } from './dom';
import { go } from './router';
import { playRequest } from './requests';
import { faceFor } from '../game/bots';
import { levelForXp } from '../game/progress';
import { isMode } from '../game/board';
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

/** How long a rematch request waits for an answer. */
export const REMATCH_WAIT_MS = 30000;

/** Resolves once a waiting game is cancelled (the sender took the request back). */
function gameGone(id: string): Promise<void> {
  return new Promise((resolve) => {
    const check = async () => {
      if (!document.querySelector('.play-request.incoming')) return; // already answered
      const g = await api.getGame(id).catch(() => null);
      if (g && g.status !== 'waiting') resolve();
      else setTimeout(check, 3000);
    };
    setTimeout(check, 3000);
  });
}

export function inviteToLobby(to: string, game: api.Game, rematchOf?: string) {
  lobby?.invite(to, game, rematchOf);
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
        const mode = isMode(inv.mode) ? inv.mode : 5;
        // A rematch request goes away by itself if the sender gives up (they wait 30 seconds).
        const yes = await playRequest({
          name: inv.from.username,
          face: faceFor(inv.from.username),
          lvl: levelForXp(inv.from.xp ?? 0),
          mode,
          rematch: !!inv.rematchOf,
          waitMs: inv.rematchOf ? REMATCH_WAIT_MS : undefined,
          cancelled: gameGone(inv.gameId),
        });
        if (!yes) {
          api.cancelRoom(inv.gameId).catch(() => {});
          return;
        }
        try {
          // Saying yes to a rematch goes through the rematch rules (turns swap).
          const g = inv.rematchOf ? await api.requestRematch(inv.rematchOf).catch(() => api.joinRoom(inv.code)) : await api.joinRoom(inv.code);
          await api.refreshProfile();
          if (g.status === 'active') go(`/game/${g.id}`);
          else {
            // Their request had already gone; don't leave a new one of ours behind.
            if (g.status === 'waiting') api.cancelRoom(g.id).catch(() => {});
            toast(`${inv.from.username} isn't waiting any more.`);
          }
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
