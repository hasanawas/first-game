import { h } from '../dom';
import { go } from '../router';
import { me, online } from '../../net/api';
import { LEVEL_STARS } from '../../game/bots';

/** A big, chunky, colourful button. */
export function bigBtn(icon: string, title: string, sub: string, color: string, onclick: () => void, disabled = false) {
  return h(
    'button',
    { class: `big-btn ${color}`, disabled, onclick: () => onclick() },
    h('span', { class: 'ico' }, icon),
    h('span', {}, h('b', {}, title), sub ? h('small', {}, sub) : null),
  );
}

const roundBtn = (icon: string, label: string, path: string) =>
  h('button', { class: 'round-btn', onclick: () => go(path) }, h('span', {}, icon), label);

export function backBtn(path: string) {
  return h('button', { class: 'btn ghost back', onclick: () => go(path) }, '⬅ Back');
}

export function homeScreen(root: HTMLElement) {
  root.append(
    h(
      'div',
      { class: 'home' },
      h(
        'div',
        { class: 'hero' },
        h('div', { class: 'hero-coins' }, ...['red', 'gold', 'star', 'heart', 'rainbow'].map((d, i) => h('span', { class: `coin d-${d}`, style: { animationDelay: `${i * 0.18}s` } }))),
        h('p', {}, 'Get 5 in a row to win!'),
      ),
      bigBtn('🤖', 'Play vs Robot', 'Easy, Medium or Hard', '', () => go('/practice')),
      bigBtn('👫', 'Play with a Friend', 'On this phone or with a code', 'pink', () => go('/nearby')),
      bigBtn('🌍', 'Play Online', online ? (me() ? 'Play people everywhere' : 'Sign in first') : 'Coming soon', 'green', () => go('/online')),
      h('div', { class: 'round-row' }, roundBtn('🪙', 'Coins', '/coins'), roundBtn('🏆', 'Top players', '/leaders'), roundBtn('👥', 'Friends', '/friends'), roundBtn('⚙️', 'Settings', '/settings')),
    ),
  );
}

export function practiceScreen(root: HTMLElement) {
  const p = me();
  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, 'Pick a robot'),
      h(
        'div',
        { class: 'levels' },
        bigBtn('🐣', 'Easy', `${LEVEL_STARS.easy}  Win +2 💎`, '', () => go('/play/ai/easy')),
        bigBtn('🦊', 'Medium', `${LEVEL_STARS.medium}  Win +4 💎`, 'pink', () => go('/play/ai/medium')),
        bigBtn('🦁', 'Hard', `${LEVEL_STARS.hard}  Win +6 💎`, 'purple', () => go('/play/ai/hard')),
      ),
      !p && online ? h('div', { class: 'note' }, 'Sign in to collect your 💎 diamonds.') : null,
      backBtn('/'),
    ),
  );
}

export function nearbyScreen(root: HTMLElement) {
  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, 'Play with a Friend'),
      bigBtn('📱', 'Same phone', 'Take turns, free', '', () => go('/play/local')),
      bigBtn('🔢', 'Two phones', online ? 'Share a code or QR' : 'Coming soon', 'pink', () => go('/room'), !online),
      backBtn('/'),
    ),
  );
}
