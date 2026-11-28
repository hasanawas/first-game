// A player's card: face, level, wins and losses, best streak, coin and when they
// started. Real players and computer players get exactly the same card.
import { h, modal, toast, errorText } from './dom';
import { levelForXp } from '../game/progress';
import { coinById } from '../game/coins';
import { faceFor, botByName, botFriends, askBotFriend, setBotFriend, Bot } from '../game/bots';
import * as api from '../net/api';

export interface CardInfo {
  name: string;
  face: string;
  lvl: number;
  wins: number;
  losses: number;
  best?: number;
  since: string;
  fav?: 4 | 5 | 6;
  coin: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const botCard = (b: Bot): CardInfo => ({
  name: b.name,
  face: b.face,
  lvl: b.lvl,
  wins: b.wins,
  losses: b.losses,
  best: b.best,
  since: b.since,
  fav: b.fav,
  coin: b.coin,
});

/** Look a player up by name: a real account, or one of the computer players. */
export async function cardFor(name: string): Promise<{ info: CardInfo; bot?: Bot; id?: string } | null> {
  const bot = botByName(name);
  if (bot) return { info: botCard(bot), bot };
  const p = await api.playerCard(name);
  if (!p) return null;
  const d = new Date(p.created_at);
  return {
    id: p.id,
    info: {
      name: p.username,
      face: faceFor(p.username),
      lvl: levelForXp(p.xp),
      wins: p.wins,
      losses: p.losses,
      since: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`,
      coin: p.coin_design,
    },
  };
}

function cardBody(c: CardInfo): HTMLElement {
  const played = c.wins + c.losses;
  const rate = played ? Math.round((c.wins / played) * 100) : 0;
  const coin = coinById(c.coin);
  const stat = (n: string | number, label: string) => h('div', { class: 'pstat' }, h('b', {}, String(n)), h('small', {}, label));
  return h(
    'div',
    { class: 'pcard-full' },
    h('div', { class: 'pc-face' }, c.face),
    h('div', { class: 'pc-lvl' }, `Level ${c.lvl}`),
    h('div', { class: 'pc-stats' }, stat(c.wins, 'Wins'), stat(c.losses, 'Losses'), stat(`${rate}%`, 'Win rate'), ...(c.best ? [stat(c.best, 'Best streak')] : [])),
    h(
      'div',
      { class: 'pc-meta' },
      h('span', {}, h('span', { class: `coin-face d-${coin.id === 'classic' ? 'red' : coin.id}` }), ` ${coin.name} coins`),
      ...(c.fav ? [h('span', {}, `❤️ Likes ${c.fav} in a row`)] : []),
      h('span', {}, `📅 Playing since ${c.since}`),
    ),
  );
}

/**
 * Show a player's card with Play and Add friend buttons.
 * Returns 'play' when the player wants to challenge them.
 */
export async function showProfile(name: string, opts: { canPlay?: boolean } = {}): Promise<'play' | null> {
  let found: Awaited<ReturnType<typeof cardFor>>;
  try {
    found = await cardFor(name);
  } catch (e) {
    toast(errorText(e));
    return null;
  }
  if (!found) {
    toast(`Couldn't find ${name}`);
    return null;
  }
  const { info, bot, id } = found;
  let friendLabel = '➕ Add friend';
  if (bot) {
    const st = botFriends()[bot.id];
    friendLabel = st === 'yes' ? 'Friends ✓' : st === 'out' ? 'Asked ⏳' : st === 'in' ? '✓ Accept' : friendLabel;
  } else if (id) {
    const f = (await api.listFriends().catch(() => [] as api.Friend[])).find((x) => x.id === id);
    friendLabel = f?.status === 'accepted' ? 'Friends ✓' : f ? (f.incoming ? '✓ Accept' : 'Asked ⏳') : friendLabel;
  }
  const isMe = api.me()?.username.toLowerCase() === info.name.toLowerCase();
  const buttons = isMe ? ['OK'] : [...(opts.canPlay === false ? [] : ['🎮 Play']), friendLabel, 'Close'];
  const i = await modal(info.name, cardBody(info), buttons);
  if (isMe || i < 0) return null;
  const label = buttons[i];
  if (label === '🎮 Play') return 'play';
  if (label === '➕ Add friend' || label === '✓ Accept') {
    if (bot) {
      if (label === '✓ Accept') {
        setBotFriend(bot.id, 'yes');
        toast(`You and ${bot.name} are friends! 🎉`);
      } else {
        askBotFriend(bot);
        toast(`Friend request sent to ${bot.name}`);
      }
    } else {
      try {
        const r = await api.addFriend(info.name);
        toast(r === 'accepted' ? `You and ${info.name} are friends! 🎉` : `Friend request sent to ${info.name}`);
      } catch (e) {
        toast(errorText(e));
      }
    }
  }
  return null;
}

/** Is this player already a friend (or asked)? */
export async function isFriend(name: string): Promise<boolean> {
  const bot = botByName(name);
  if (bot) return !!botFriends()[bot.id];
  const friends = await api.listFriends().catch(() => [] as api.Friend[]);
  return friends.some((f) => f.username.toLowerCase() === name.toLowerCase());
}

/** Send a friend request to anyone by name. Returns a short line to show. */
export async function addAsFriend(name: string): Promise<string> {
  const bot = botByName(name);
  if (bot) {
    if (botFriends()[bot.id] === 'in') {
      setBotFriend(bot.id, 'yes');
      return `You and ${bot.name} are friends! 🎉`;
    }
    askBotFriend(bot);
    return 'Friend request sent ✓';
  }
  try {
    const r = await api.addFriend(name);
    return r === 'accepted' ? `You and ${name} are friends! 🎉` : 'Friend request sent ✓';
  } catch (e) {
    return errorText(e);
  }
}

/** The "Add as friend" part of a result card, or nothing if already friends. */
export async function resultFriend(name: string | undefined) {
  if (!name || !api.me() || (await isFriend(name))) return undefined;
  return { name, add: () => addAsFriend(name) };
}
