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

type Who = 'online' | 'robot' | 'friend';
const WHO_KEY = 'coinclash.homeWho';
const WHO: Record<Who, { icon: string; label: string; sub: string; path: string }> = {
  online: { icon: '🌍', label: 'Online', sub: 'Find a player at your level', path: '/online/go' },
  robot: { icon: '🤖', label: 'Robot', sub: 'Easy, Medium or Hard', path: '/practice' },
  friend: { icon: '👫', label: 'Friend', sub: 'Same phone or with a code', path: '/nearby' },
};

/** A little board of the picked game type, with a few coins on it. */
function boardPreview(mode: Mode) {
  const { cols, rows } = MODES[mode];
  const board = h('div', { class: 'stage-board' });
  board.style.setProperty('--cols', String(cols));
  board.style.setProperty('--rows', String(rows));
  // A game in progress: red is one coin away from a line.
  const mid = Math.floor(cols / 2) - Math.floor(mode / 2);
  const coins = new Map<string, 'r' | 'y'>();
  for (let k = 0; k < mode - 1; k++) coins.set(`0,${mid + k}`, 'r');
  coins.set(`0,${mid + mode - 1}`, 'y');
  coins.set(`1,${mid + 1}`, 'y');
  coins.set(`1,${mid + 2}`, 'r');
  coins.set(`2,${mid + 2}`, 'y');
  coins.set(`0,${mid - 1}`, 'y');
  for (let r = rows - 1; r >= 0; r--)
    for (let c = 0; c < cols; c++) {
      const k = coins.get(`${r},${c}`);
      board.append(h('i', { class: k ?? '' }));
    }
  return board;
}

export function homeScreen(root: HTMLElement) {
  const buddy = new Mascot('tiny', 'wave');
  const name = me()?.username;
  let who: Who = 'online';
  try {
    who = (localStorage.getItem(WHO_KEY) as Who) || 'online';
  } catch {
    /* ignore */
  }
  if (!WHO[who] || (who === 'online' && !online)) who = 'robot';

  const stage = h('div', { class: 'stage' });
  const rule = h('div', { class: 'stage-rule' });
  const whoRow = h('div', { class: 'who' });
  const playSub = h('small', {});
  const playBtn = h('button', { class: 'stage-play', onclick: () => go(WHO[who].path) }, h('b', {}, '▶ PLAY'), playSub);

  const lines = () => [name ? `Hi ${name}! 👋` : "Hi! I'm Clinky! 👋", `Line up ${settings.mode}!`, 'Tap PLAY! 👇'];
  let n = 0;
  const talk = () => buddy.say(lines()[n++ % 3], 3200);

  function drawStage() {
    const m = settings.mode;
    const info = MODES[m];
    stage.replaceChildren(h('div', { class: 'stage-buddy' }, buddy.el), boardPreview(m));
    rule.textContent = `${m} in a row · ${info.cols} × ${info.rows} board · ${info.seconds ? `${info.seconds} seconds a move` : 'relax, no timer'}`;
    buddy.say(`Line up ${m}!`, 2600);
  }
  function drawWho() {
    whoRow.replaceChildren(
      ...(Object.keys(WHO) as Who[]).map((k) =>
        h(
          'button',
          {
            class: `who-btn ${k === who ? 'on' : ''}`,
            disabled: k === 'online' && !online,
            'aria-pressed': String(k === who),
            onclick: () => {
              who = k;
              try {
                localStorage.setItem(WHO_KEY, k);
              } catch {
                /* ignore */
              }
              drawWho();
            },
          },
          h('span', {}, WHO[k].icon),
          WHO[k].label,
        ),
      ),
    );
    playSub.textContent = WHO[who].sub;
  }

  const tab = (icon: string, label: string, onclick: () => void, on = false) =>
    h('button', { class: `tab-btn ${on ? 'on' : ''}`, onclick }, h('span', {}, icon), label);

  root.append(
    h(
      'div',
      { class: 'home stage-home' },
      h(
        'div',
        { class: 'stage-main' },
        h('div', { class: 'stage-left' }, stage),
        h(
          'div',
          { class: 'stage-right' },
          h('div', { class: 'section-title' }, '— CHOOSE YOUR GAME —'),
          modeSwitch(() => drawStage()),
          rule,
          whoRow,
          playBtn,
        ),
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
  drawStage();
  drawWho();
  const first = window.setTimeout(talk, 400);
  const timer = window.setInterval(() => {
    buddy.set(n % 2 ? 'happy' : 'wave');
    talk();
  }, 6000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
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
