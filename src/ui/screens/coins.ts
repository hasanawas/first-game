// Coin shop: every coin design, which ones you have, and how to get the rest
// (reach the level for free, or buy it now with diamonds).
import { h, toast, errorText, modal } from '../dom';
import { go } from '../router';
import * as api from '../../net/api';
import { COINS, CoinDesign, TIER_LABEL, hasCoin, applyCoinConfig } from '../../game/coins';
import { levelForXp } from '../../game/progress';
import { play, vibrate } from '../../audio';
import { backBtn } from './home';

/** A big shiny preview of a coin design. */
export const coinFace = (id: string, size = 64) =>
  h('span', { class: `coin-face d-${id === 'classic' ? 'red' : id}`, style: { width: `${size}px`, height: `${size}px` } });

export function coinsScreen(root: HTMLElement) {
  const grid = h('div', { class: 'coin-grid' });
  const note = h('div', { class: 'note' });

  function draw() {
    const p = api.me();
    const lvl = p ? levelForXp(p.xp) : 1;
    note.textContent = p
      ? `Level ${lvl} · 💎 ${p.diamonds}. Reach a level to unlock a coin for free, or buy it now!`
      : api.online
        ? 'Sign in to unlock and buy coins.'
        : 'Coins can be collected when online play is set up.';
    grid.replaceChildren(...COINS.map((c) => card(c, p, lvl)));
  }

  function card(c: CoinDesign, p: api.Profile | null, lvl: number) {
    const using = (p?.coin_design ?? 'classic') === c.id;
    const have = hasCoin(p, c.id);
    let action: HTMLElement;
    if (using) action = h('span', { class: 'coin-tag on' }, '✅ Using');
    else if (have) action = h('button', { class: 'btn small primary', onclick: () => use(c) }, 'Use');
    else if (!p) action = h('span', { class: 'coin-tag' }, `🔒 Lv ${c.level}`);
    else
      action = h(
        'button',
        { class: 'btn small buy', onclick: () => buy(c), disabled: p.diamonds < c.price },
        `💎 ${c.price}`,
      );
    return h(
      'div',
      { class: `coin-card tier-${c.tier} ${have ? '' : 'locked'} ${using ? 'using' : ''}` },
      h('span', { class: 'tier' }, TIER_LABEL[c.tier]),
      coinFace(c.id, 70),
      h('b', {}, c.name),
      have ? h('small', {}, c.id === 'classic' ? 'Free' : lvl >= c.level ? `Unlocked at Lv ${c.level}` : 'Bought') : h('small', {}, `Free at Lv ${c.level}`),
      action,
    );
  }

  async function use(c: CoinDesign) {
    try {
      await api.useCoin(c.id);
      play('coins');
      toast(`${c.name} coin is ready! 🪙`);
    } catch (e) {
      toast(errorText(e));
    }
  }

  async function buy(c: CoinDesign) {
    const i = await modal(`Buy ${c.name}?`, h('div', { class: 'center' }, coinFace(c.id, 96), h('p', {}, `For 💎 ${c.price}. It's free at level ${c.level}.`)), ['Buy', 'Not now']);
    if (i !== 0) return;
    try {
      await api.buyCoin(c.id);
      play('win');
      vibrate([30, 40, 30]);
      toast(`You got the ${c.name} coin! 🎉`);
    } catch (e) {
      toast(errorText(e));
    }
  }

  root.append(h('div', { class: 'panel' }, h('h1', {}, '🪙 My Coins'), note, grid, backBtn('/')));
  draw();
  const off = api.onProfileChange(draw);
  api.coinConfig().then((cfg) => {
    applyCoinConfig(cfg);
    draw();
  }).catch(() => {});
  if (!api.me() && api.online) {
    sessionStorage.setItem('afterLogin', '#/coins');
  }
  return () => off();
}

/** When you level up, show which coins just became free. */
export function watchLevelUps() {
  let last: { id: string; lvl: number } | null = null;
  api.onProfileChange(() => {
    const p = api.me();
    if (!p) return void (last = null);
    const lvl = levelForXp(p.xp);
    const key = `cc-level-${p.id}`;
    let seen = lvl;
    try {
      seen = Number(localStorage.getItem(key) ?? lvl);
      localStorage.setItem(key, String(lvl));
    } catch {
      /* private mode: just skip the popup */
    }
    if (last?.id === p.id) seen = Math.min(seen, last.lvl);
    last = { id: p.id, lvl };
    if (lvl <= seen) return;
    const fresh = COINS.filter((c) => c.level > seen && c.level <= lvl);
    play('win');
    modal(
      `Level ${lvl}! 🎉`,
      fresh.length
        ? h('div', { class: 'center' }, h('div', { class: 'unlock-row' }, ...fresh.map((c) => coinFace(c.id, 80))), h('p', {}, `New coin unlocked: ${fresh.map((c) => c.name).join(', ')}!`))
        : 'You are getting better and better!',
      fresh.length ? ['See my coins', 'Later'] : ['Yay!'],
    ).then((i) => {
      if (fresh.length && i === 0) go('/coins');
    });
  });
}
