// The ticket-stub bar at the bottom of every page. The page you are on is the red ticket.
// In a game, tapping another page first asks "Leave the game?".
import { h } from './dom';
import { leaveTo } from './router';
import { showGuide } from './guide';

interface Tab {
  icon: string;
  label: string;
  path: string | null; // null: opens the How to play guide on top of the page
  pages: string[]; // first part of the address that counts as this tab
}

const TABS: Tab[] = [
  { icon: '🏠', label: 'Home', path: '/', pages: ['', 'practice', 'nearby', 'online', 'room', 'join', 'play', 'match', 'game'] },
  { icon: '🪙', label: 'Coins', path: '/coins', pages: ['coins'] },
  { icon: '🏆', label: 'Top', path: '/leaders', pages: ['leaders'] },
  { icon: '👥', label: 'Friends', path: '/friends', pages: ['friends'] },
  { icon: '📖', label: 'How to', path: null, pages: [] },
  { icon: '⚙️', label: 'Settings', path: '/settings', pages: ['settings', 'login'] },
];

export function mountTabbar(el: HTMLElement) {
  const buttons = TABS.map((t) =>
    h(
      'button',
      { class: 'tab-btn', onclick: () => (t.path === null ? showGuide() : leaveTo(t.path)) },
      h('span', {}, t.icon),
      t.label,
    ),
  );
  el.replaceChildren(...buttons);
  const mark = () => {
    const page = location.hash.replace(/^#\/?/, '').split('/')[0];
    TABS.forEach((t, i) => {
      const on = t.pages.includes(page);
      buttons[i].classList.toggle('on', on);
      if (on) buttons[i].setAttribute('aria-current', 'page');
      else buttons[i].removeAttribute('aria-current');
    });
  };
  mark();
  window.addEventListener('hashchange', mark);
}
