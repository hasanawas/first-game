// Game invites with the computer players, working like invites between people:
// you send a request and wait, and they may say yes or no. After you sign in,
// they sometimes invite you to a game too.
import { h, modal } from './dom';
import { go } from './router';
import { play, vibrate } from '../audio';
import { botsOnlineNow, botFriends, Bot, OnlineBot } from '../game/bots';
import { levelForXp } from '../game/progress';
import { settings } from '../settings';
import * as api from '../net/api';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Shows "Waiting for X…" until they answer. Resolves true if they said yes. */
export function inviteBot(b: Bot): Promise<boolean> {
  const now = botsOnlineNow().find((x) => x.id === b.id);
  return new Promise((resolve) => {
    let done = false;
    const text = h('p', {}, `Waiting for ${b.name} to answer…`);
    const cancel = h('button', { class: 'btn', onclick: () => finish(false) }, 'Cancel');
    const wrap = h(
      'div',
      { class: 'modal-wrap' },
      h(
        'div',
        { class: 'modal invite-wait', role: 'dialog', 'aria-modal': 'true' },
        h('div', { class: 'pc-face' }, b.face),
        h('h2', {}, 'Request sent! 📨'),
        text,
        h('div', { class: 'spinner' }),
        h('div', { class: 'modal-buttons' }, cancel),
      ),
    );
    document.body.append(wrap);
    function finish(ok: boolean) {
      if (done) return;
      done = true;
      wrap.remove();
      resolve(ok);
    }
    (async () => {
      // Offline players don't answer; busy ones say no; others mostly say yes.
      const answer = 2500 + Math.random() * 4500;
      await wait(now ? answer : 9000 + Math.random() * 4000);
      if (done) return;
      const friend = botFriends()[b.id] === 'yes';
      const yes = !!now && !now.busy && Math.random() < (friend ? 0.85 : 0.7);
      if (yes) {
        play('coins');
        text.textContent = `${b.name} said yes! 🎉`;
        await wait(900);
        finish(true);
      } else {
        play('chat');
        text.textContent = !now ? `${b.name} didn't answer. Maybe later!` : now.busy ? `${b.name} is in a game right now.` : `${b.name} said no thanks 🙈`;
        wrap.querySelector('.spinner')?.remove();
        cancel.textContent = 'OK';
      }
    })();
  });
}

/** Invite a computer player and start the match if they say yes. */
export async function playBot(b: Bot) {
  if (await inviteBot(b)) go(`/match/${b.id}`);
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
    play('chat');
    vibrate([60, 40, 60]);
    const i = await modal(`${from.name} wants to play! 🎮`, h('div', { class: 'pcard-full' }, h('div', { class: 'pc-face' }, from.face), h('p', {}, `Level ${from.lvl} · ${settings.mode} in a row. Join their game? It uses your normal online entry.`)), ['Play!', 'No thanks']);
    if (i === 0) go(`/match/${from.id}`);
    schedule(180000 + Math.random() * 240000);
  }
  schedule(25000 + Math.random() * 60000);
}
