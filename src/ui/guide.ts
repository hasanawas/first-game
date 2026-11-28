// "How to play": a short animated guide, like a little video with 4 scenes.
// It opens when the game starts or after signing in, unless the player ticked
// "Don't show this again". It can always be opened from the home screen.
import { h } from './dom';
import { play } from '../audio';

const HIDE_KEY = 'coinclash.hideGuide';
const SCENE_MS = 5200;

export function guideHidden(): boolean {
  try {
    return localStorage.getItem(HIDE_KEY) === '1';
  } catch {
    return false;
  }
}

function setHidden(on: boolean) {
  try {
    if (on) localStorage.setItem(HIDE_KEY, '1');
    else localStorage.removeItem(HIDE_KEY);
  } catch {
    /* private mode */
  }
}

/** Show the guide once per visit (unless the player turned it off). */
export function maybeShowGuide() {
  if (guideHidden()) return;
  try {
    if (sessionStorage.getItem('coinclash.guideSeen')) return;
    sessionStorage.setItem('coinclash.guideSeen', '1');
  } catch {
    /* ignore */
  }
  showGuide();
}

interface Scene {
  title: string;
  text: string;
  run: (demo: Demo) => void;
}

/** A tiny 7 x 4 board that plays out little stories. */
class Demo {
  el: HTMLElement;
  private holes: HTMLElement[] = [];
  private timers: number[] = [];
  extra: HTMLElement;
  constructor() {
    const board = h('div', { class: 'board mini' });
    board.style.setProperty('--cols', '7');
    for (let c = 0; c < 7; c++) {
      const col = h('div', { class: 'column' });
      for (let r = 3; r >= 0; r--) {
        const hole = h('div', { class: 'hole' });
        this.holes[r * 7 + c] = hole;
        col.append(hole);
      }
      board.append(col);
    }
    this.extra = h('div', { class: 'demo-extra' });
    this.el = h('div', { class: 'demo' }, h('div', { class: 'board-wrap mini' }, board), this.extra);
  }
  clear() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.holes.forEach((x) => x.replaceChildren());
    this.extra.replaceChildren();
    this.el.querySelector('.board')!.classList.remove('done');
  }
  at(ms: number, fn: () => void) {
    this.timers.push(window.setTimeout(fn, ms));
  }
  /** Drop a coin for player 1 (red) or 2 (cream) into column c. */
  drop(c: number, p: 1 | 2, tap = false) {
    let r = 0;
    while (r < 4 && this.holes[r * 7 + c].firstChild) r++;
    if (r >= 4) return;
    const coin = h('div', { class: `coin p${p} d-${p === 1 ? 'red' : 'yellow'}` });
    coin.style.setProperty('--fall', String(4 - r + 0.6));
    coin.style.setProperty('--dur', `${0.22 + (4 - r) * 0.06}s`);
    this.holes[r * 7 + c].append(coin);
    if (tap) {
      const finger = h('div', { class: 'demo-finger' }, '👆');
      finger.style.left = `${((c + 0.5) / 7) * 100}%`;
      this.el.querySelector('.board-wrap')!.append(finger);
      setTimeout(() => finger.remove(), 900);
    }
    play('drop');
  }
  glow(cells: [number, number][]) {
    this.el.querySelector('.board')!.classList.add('done');
    cells.forEach(([r, c], i) => {
      const coin = this.holes[r * 7 + c].firstElementChild as HTMLElement | null;
      if (coin) {
        coin.style.animationDelay = `${i * 0.08}s`;
        coin.classList.add('win');
      }
    });
  }
}

const SCENES: Scene[] = [
  {
    title: 'Drop a coin',
    text: 'Tap a column. Your coin falls to the lowest empty hole.',
    run: (d) => {
      d.at(300, () => d.drop(3, 1, true));
      d.at(1400, () => d.drop(4, 2));
      d.at(2500, () => d.drop(3, 1, true));
      d.at(3600, () => d.drop(2, 2));
    },
  },
  {
    title: 'Line them up',
    text: 'Get your coins in a row: across, up or on a slant. First to finish the line wins!',
    run: (d) => {
      [[1, 1], [5, 2], [2, 1], [5, 2], [3, 1], [6, 2], [4, 1]].forEach(([c, p], i) => d.at(250 + i * 450, () => d.drop(c, p as 1 | 2)));
      d.at(3600, () => {
        d.glow([[0, 1], [0, 2], [0, 3], [0, 4]]);
        play('win');
      });
    },
  },
  {
    title: 'Block them!',
    text: 'Watch the other player. When they almost have a line, drop a coin in the way.',
    run: (d) => {
      [[1, 2], [6, 1], [2, 2], [6, 1], [3, 2]].forEach(([c, p], i) => d.at(250 + i * 450, () => d.drop(c, p as 1 | 2)));
      d.at(2700, () => d.extra.replaceChildren(h('div', { class: 'demo-warn' }, '⚠️ 3 in a row!')));
      d.at(3700, () => d.drop(4, 1, true));
      d.at(4300, () => d.extra.replaceChildren(h('div', { class: 'demo-ok' }, '🛡️ Blocked!')));
    },
  },
  {
    title: 'Pick your game',
    text: 'Win games to earn 💎 diamonds and unlock shiny coins.',
    run: (d) => {
      d.extra.replaceChildren(
        h(
          'div',
          { class: 'demo-modes' },
          h('div', { class: 'ticket-mini t4' }, h('b', {}, '4'), 'No timer'),
          h('div', { class: 'ticket-mini t5' }, h('b', {}, '5'), '30 sec'),
          h('div', { class: 'ticket-mini t6' }, h('b', {}, '6'), '20 sec'),
        ),
      );
      d.el.classList.add('modes');
    },
  },
];

export function showGuide(): Promise<void> {
  document.querySelector('.guide-wrap')?.remove();
  return new Promise((resolve) => {
    let i = 0;
    let started = 0;
    let paused = false;
    let raf = 0;
    const demo = new Demo();
    const title = h('h3', {});
    const text = h('p', {});
    const bar = h('i');
    const time = h('span', { class: 'guide-time' });
    const dots = h('div', { class: 'dots' }, ...SCENES.map((_, n) => h('i', { onclick: () => go(n) })));
    const playBtn = h('button', { class: 'guide-play', 'aria-label': 'Pause', onclick: () => togglePause() }, '❚❚');
    const hide = h('input', { type: 'checkbox', checked: guideHidden() });
    const back = h('button', { class: 'btn', onclick: () => go(i - 1) }, '◀');
    const next = h('button', { class: 'btn primary big', onclick: () => (i < SCENES.length - 1 ? go(i + 1) : close()) }, 'Next ▶');

    const wrap = h(
      'div',
      { class: 'guide-wrap' },
      h(
        'div',
        { class: 'guide', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'How to play' },
        h('div', { class: 'guide-head' }, h('h2', {}, 'How to play'), h('button', { class: 'guide-x', 'aria-label': 'Close', onclick: () => close() }, '✕')),
        h('div', { class: 'guide-screen' }, demo.el, h('div', { class: 'guide-bar' }, playBtn, h('span', { class: 'track' }, bar), time)),
        h('div', { class: 'guide-text' }, h('span', { class: 'step-no' }), title, text),
        dots,
        h('label', { class: 'guide-check' }, hide, h('span', { class: 'tick' }), "Don't show this again"),
        h('div', { class: 'guide-actions' }, back, next),
      ),
    );

    function go(n: number) {
      i = Math.max(0, Math.min(SCENES.length - 1, n));
      const s = SCENES[i];
      demo.clear();
      demo.el.classList.remove('modes');
      (wrap.querySelector('.step-no') as HTMLElement).textContent = String(i + 1);
      title.textContent = s.title;
      text.textContent = s.text;
      [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
      back.disabled = i === 0;
      next.textContent = i === SCENES.length - 1 ? "Let's play! 🎉" : 'Next ▶';
      started = performance.now();
      paused = false;
      playBtn.textContent = '❚❚';
      s.run(demo);
    }

    function togglePause() {
      paused = !paused;
      playBtn.textContent = paused ? '▶' : '❚❚';
      if (!paused) go(i); // replay this scene
    }

    const total = SCENES.length * SCENE_MS;
    function tick(t: number) {
      if (!paused) {
        const inScene = Math.min(SCENE_MS, t - started);
        const done = i * SCENE_MS + inScene;
        bar.style.width = `${(done / total) * 100}%`;
        const sec = (ms: number) => `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}`;
        time.textContent = `${sec(done)} / ${sec(total)}`;
        // Move on by itself like a video, but stop at the last scene.
        if (inScene >= SCENE_MS && i < SCENES.length - 1) go(i + 1);
      }
      raf = requestAnimationFrame(tick);
    }

    function close() {
      setHidden(hide.checked);
      cancelAnimationFrame(raf);
      demo.clear();
      wrap.remove();
      resolve();
    }

    document.body.append(wrap);
    go(0);
    raf = requestAnimationFrame(tick);
  });
}
