// Game invites with the computer players, working like invites between people:
// you send a request and wait, and they may say yes or no. After you sign in,
// they sometimes invite you to a game too.
import { go } from './router';
import { waitingFor, playRequest } from './requests';
import type { Mode } from '../game/board';
import { botsOnlineNow, botFriends, Bot, OnlineBot } from '../game/bots';
import { levelForXp } from '../game/progress';
import { settings } from '../settings';
import * as api from '../net/api';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Shows "Waiting for X…" with the game type until they answer. Resolves true if they said yes. */
export async function inviteBot(b: Bot, mode: Mode = settings.mode): Promise<boolean> {
  const now = botsOnlineNow().find((x) => x.id === b.id);
  const w = waitingFor({ face: b.face, name: b.name, mode });
  // Offline players don't answer; busy ones say no; others mostly say yes.
  // Long, timed games are a little less popular than quick ones.
  const answer = 2500 + Math.random() * 4500;
  wait(now ? answer : 9000 + Math.random() * 4000).then(() => {
    const friend = botFriends()[b.id] === 'yes';
    const yes = !!now && !now.busy && Math.random() < (friend ? 0.85 : 0.7) - (mode === 6 ? 0.08 : 0);
    if (yes) w.yes(`${b.name} said yes! 🎉`);
    else w.no(!now ? `${b.name} didn't answer. Maybe later!` : now.busy ? `${b.name} is in a game right now.` : `${b.name} said no thanks 🙈`);
  });
  return w.result;
}

/** The address of a match with a computer player, for the chosen game type. */
export const matchPath = (b: Bot, mode: Mode) => `/match/${b.id}/${mode}`;

/** Invite a computer player and start the match if they say yes. */
export async function playBot(b: Bot, mode: Mode = settings.mode) {
  if (await inviteBot(b, mode)) go(matchPath(b, mode));
}

/** Which game a computer player asks for: usually the one you play most, sometimes another. */
function botMode(): Mode {
  if (Math.random() < 0.65) return settings.mode;
  const all: Mode[] = [4, 5, 6];
  return all[Math.floor(Math.random() * all.length)];
}

/**
 * "X wants to play!" with a short countdown, like a real person who only waits a few
 * seconds. If you don't answer in time (or come back to the app later) it is gone,
 * and now and then they give up a bit early. Resolves true if you joined in time.
 */
function incomingRequest(from: OnlineBot, mode: Mode): Promise<boolean> {
  return playRequest({
    name: from.name,
    face: from.face,
    lvl: from.lvl,
    mode,
    waitMs: 12000 + Math.random() * 8000, // how long they wait: 12-20 seconds
    giveUpMs: Math.random() < 0.2 ? 5000 + Math.random() * 5000 : undefined, // sometimes they cancel early
  });
}

let started = false;
let shown = 0;

/** After signing in, now and then someone asks you for a game. */
export function startBotInvites() {
  if (started) return;
  started = true;
  const schedule = (ms: number) => setTimeout(tryInvite, ms);
  async function tryInvite() {
    if (shown >= 3) return;
    // Nobody sends you a request while the app is in the background.
    if (document.hidden) return void schedule(30000 + Math.random() * 30000);
    if (!api.me()) return void schedule(60000);
    const path = location.hash.replace(/^#/, '') || '/';
    const free = ['/', '/online', '/friends', '/leaders', '/coins'].includes(path) && !document.querySelector('.modal-wrap, .guide-wrap, .result-wrap');
    if (!free) return void schedule(20000 + Math.random() * 30000);
    const myLvl = levelForXp(api.me()!.xp);
    const pool = botsOnlineNow().filter((b) => !b.busy);
    const friends = pool.filter((b) => botFriends()[b.id] === 'yes');
    const near = pool.filter((b) => Math.abs(b.lvl - myLvl) <= 4);
    const list: OnlineBot[] = friends.length && Math.random() < 0.6 ? friends : near.length ? near : pool;
    const from = list[Math.floor(Math.random() * list.length)];
    if (!from) return void schedule(60000);
    shown++;
    const mode = botMode();
    if (await incomingRequest(from, mode)) go(matchPath(from, mode));
    schedule(180000 + Math.random() * 240000);
  }
  schedule(25000 + Math.random() * 60000);
}
