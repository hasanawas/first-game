import { h } from '../dom';
import { go } from '../router';
import { me, online } from '../../net/api';
import { play } from '../../audio';

const btn = (icon: string, title: string, sub: string, path: string, cls = '') =>
  h(
    'button',
    { class: `menu-btn ${cls}`, onclick: () => (play('click'), go(path)) },
    h('span', { class: 'menu-icon' }, icon),
    h('span', { class: 'menu-text' }, h('b', {}, title), h('small', {}, sub)),
  );

export function homeScreen(root: HTMLElement) {
  const p = me();
  root.append(
    h(
      'div',
      { class: 'home' },
      h('div', { class: 'hero' }, h('div', { class: 'hero-coins' }, ...[1, 2, 1, 2].map((n, i) => h('span', { class: `coin p${n}`, style: { animationDelay: `${i * 0.15}s` } }))), h('p', {}, 'Drop your coins. Line up four. Win!')),
      btn('🤖', 'Play vs Computer', 'Practice and earn diamonds', '/practice', 'primary'),
      btn('🌍', 'Play Online', online ? (p ? 'Quick match with anyone' : 'Sign in to play') : 'Coming soon', '/online'),
      btn('📶', 'Play Nearby', 'Same phone, or room code / QR', '/nearby'),
      h('div', { class: 'menu-row' }, btn('🏆', 'Leaderboard', '', '/leaders'), btn('👥', 'Friends', '', '/friends'), btn('⚙️', 'Settings', '', '/settings')),
    ),
  );
}

export function practiceScreen(root: HTMLElement) {
  const p = me();
  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, 'Play vs Computer'),
      h('p', { class: 'muted' }, p ? 'Win to earn diamonds 💎 and XP.' : online ? 'Sign in to earn diamonds 💎 when you win.' : 'Practice your moves.'),
      btn('🙂', 'Easy', 'Win: +2 💎', '/play/ai/easy'),
      btn('😎', 'Medium', 'Win: +4 💎', '/play/ai/medium'),
      btn('🔥', 'Hard', 'Win: +6 💎', '/play/ai/hard'),
      h('button', { class: 'btn ghost', onclick: () => go('/') }, '← Back'),
    ),
  );
}

export function nearbyScreen(root: HTMLElement) {
  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, 'Play Nearby'),
      btn('📱', 'Same phone', 'Take turns on one device (free)', '/play/local'),
      btn('🔢', 'Room code or QR', online ? 'Friend joins from their phone' : 'Needs online setup', '/room'),
      h('p', { class: 'muted small' }, 'Tip: both phones can be on the same Wi-Fi or hotspot. Direct phone-to-phone play without internet will come with the Android app.'),
      h('button', { class: 'btn ghost', onclick: () => go('/') }, '← Back'),
    ),
  );
}
