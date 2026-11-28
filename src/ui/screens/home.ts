import { h } from '../dom';
import { go } from '../router';
import { me, online } from '../../net/api';
import { LEVEL_STARS } from '../../game/bots';
import { Mascot } from '../mascot';
import { showGuide } from '../guide';
import { MODES, Mode } from '../../game/board';
import { settings, saveSettings } from '../../settings';

/** A big, chunky, colourful button. */
export function bigBtn(icon: string, title: string, sub: string, color: string, onclick: () => void, disabled = false) {
  return h(
    'button',
    { class: `big-btn ${color}`, disabled, onclick: () => onclick() },
    h('span', { class: 'ico' }, icon),
    h('span', {}, h('b', {}, title), sub ? h('small', {}, sub) : null),
  );
}

export function backBtn(path: string) {
  return h('button', { class: 'btn ghost back', onclick: () => go(path) }, '⬅ Back');
}

const MODE_TICKETS: { mode: Mode; title: string; color: string }[] = [
  { mode: 4, title: 'Classic', color: 'navy' },
  { mode: 5, title: 'Challenge', color: 'red' },
  { mode: 6, title: 'Master', color: 'olive' },
];

/** The three game modes as fairground tickets. Tapping one picks it. */
export function modeTickets(onPick?: (m: Mode) => void) {
  const wrap = h('div', { class: 'tickets', role: 'radiogroup', 'aria-label': 'Choose your game' });
  const draw = () =>
    wrap.replaceChildren(
      ...MODE_TICKETS.map((t) => {
        const info = MODES[t.mode];
        const on = settings.mode === t.mode;
        return h(
          'button',
          {
            class: `ticket ${t.color} ${on ? 'on' : ''}`,
            role: 'radio',
            'aria-checked': String(on),
            onclick: () => {
              settings.mode = t.mode;
              saveSettings();
              draw();
              onPick?.(t.mode);
            },
          },
          h('span', { class: 'num' }, String(t.mode)),
          h(
            'span',
            { class: 'txt' },
            h('b', {}, t.title.toUpperCase()),
            h('small', {}, `${t.mode} in a row · ${info.seconds ? `${info.seconds} seconds` : 'relax, no timer'}`),
          ),
          on ? h('span', { class: 'picked', 'aria-hidden': 'true' }, '✓') : null,
        );
      }),
    );
  draw();
  return wrap;
}

/** A small 4 / 5 / 6 switch shown on the play screens. */
export function modeSwitch(onPick?: (m: Mode) => void) {
  const wrap = h('div', { class: 'mode-switch', role: 'radiogroup', 'aria-label': 'Game mode' });
  const draw = () =>
    wrap.replaceChildren(
      ...([4, 5, 6] as Mode[]).map((m) =>
        h(
          'button',
          {
            class: settings.mode === m ? 'on' : '',
            role: 'radio',
            'aria-checked': String(settings.mode === m),
            onclick: () => {
              settings.mode = m;
              saveSettings();
              draw();
              onPick?.(m);
            },
          },
          h('b', {}, `${m} in a row`),
          h('small', {}, MODES[m].seconds ? `⏱ ${MODES[m].seconds}s` : 'no timer'),
        ),
      ),
    );
  draw();
  return wrap;
}

export function homeScreen(root: HTMLElement) {
  const buddy = new Mascot('small', 'wave');
  const name = me()?.username;
  const lines = [name ? `Hi ${name}! Pick a game 👇` : "Hi! I'm Clinky! Pick a game 👇", 'Then pick who to play! 👇', 'Tap me! 😄'];
  let n = 0;
  const talk = () => buddy.say(lines[n++ % lines.length], 0);
  const pill = (icon: string, label: string, path: string, disabled = false) =>
    h('button', { class: 'pill', disabled, onclick: () => go(path) }, h('span', { class: 'pill-ico' }, icon), label);
  const tab = (icon: string, label: string, onclick: () => void, on = false) =>
    h('button', { class: `tab-btn ${on ? 'on' : ''}`, onclick }, h('span', {}, icon), label);

  root.append(
    h(
      'div',
      { class: 'home ticket-home' },
      h(
        'div',
        { class: 'th-main' },
        h('div', { class: 'th-hi' }, buddy.el),
        h('div', { class: 'section-title' }, '— CHOOSE YOUR GAME —'),
        modeTickets(() => buddy.say(`${settings.mode} in a row! Now pick who to play 👇`, 0)),
        h('div', { class: 'pills' }, pill('🤖', 'Robot', '/practice'), pill('👫', 'Friend', '/nearby'), pill('🌍', 'Online', '/online/go', !online)),
      ),
      h(
        'nav',
        { class: 'tabbar' },
        tab('🏠', 'Home', () => go('/'), true),
        tab('🪙', 'Coins', () => go('/coins')),
        tab('🏆', 'Top', () => go('/leaders')),
        tab('👥', 'Friends', () => go('/friends')),
        tab('📖', 'How to', () => showGuide()),
        tab('⚙️', 'Settings', () => go('/settings')),
      ),
    ),
  );
  talk();
  const timer = window.setInterval(() => {
    buddy.set(n % 2 ? 'happy' : 'wave');
    talk();
  }, 7000);
  return () => clearInterval(timer);
}

export function practiceScreen(root: HTMLElement) {
  const p = me();
  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, 'Pick a robot'),
      modeSwitch(),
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
      modeSwitch(),
      bigBtn('📱', 'Same phone', 'Take turns, free', '', () => go('/play/local')),
      bigBtn('🔢', 'Two phones', online ? 'Share a code or QR' : 'Coming soon', 'pink', () => go('/room'), !online),
      backBtn('/'),
    ),
  );
}
