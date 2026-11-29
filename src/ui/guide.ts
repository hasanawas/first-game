// "How to play": first a short animated video (Clinky explains each step on a
// little board), then "Try it yourself": two easy moves on a practice board.
// It opens when the game starts or after signing in, unless the player ticked
// "Don't show this again". It can always be opened from the home screen.
import { h } from './dom';
import { speak, stopVoice, voiceOn, setVoiceOn, canSpeak } from './voice';
import { play, unlockAudio, setMusicQuiet } from '../audio';
import { isNativeApp } from '../platform';
import { Mascot } from './mascot';

const HIDE_KEY = 'coinclash.hideGuide';
const C = 7; // columns on the little board
const R = 5; // rows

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

/** Show the guide once per visit (unless the player turned it off), right after the start-up logo. */
export function maybeShowGuide(): Promise<void> {
  if (guideHidden()) return Promise.resolve();
  try {
    if (sessionStorage.getItem('coinclash.guideSeen')) return Promise.resolve();
    sessionStorage.setItem('coinclash.guideSeen', '1');
  } catch {
    /* ignore */
  }
  return showGuide({ startup: true });
}

/** A tiny board that plays out little stories, and can be tapped in "try it". */
class Demo {
  el: HTMLElement;
  board: HTMLElement;
  private holes: HTMLElement[] = [];
  private cols: HTMLElement[] = [];
  private timers: number[] = [];
  label: HTMLElement;
  onTap: ((c: number) => void) | null = null;
  constructor() {
    this.board = h('div', { class: 'board mini' });
    this.board.style.setProperty('--cols', String(C));
    for (let c = 0; c < C; c++) {
      const col = h('div', { class: 'column', onclick: () => this.onTap?.(c) });
      for (let r = R - 1; r >= 0; r--) {
        const hole = h('div', { class: 'hole' });
        this.holes[r * C + c] = hole;
        col.append(hole);
      }
      this.cols.push(col);
      this.board.append(col);
    }
    this.label = h('div', { class: 'demo-label', hidden: true });
    this.el = h('div', { class: 'demo' }, this.label, h('div', { class: 'board-wrap mini' }, this.board));
  }
  clear() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.holes.forEach((x) => x.replaceChildren());
    this.cols.forEach((c) => c.classList.remove('lit', 'shake'));
    this.el.querySelectorAll('.demo-finger, .demo-arrow').forEach((x) => x.remove());
    this.board.classList.remove('done', 'tappable');
    this.say(null);
    this.onTap = null;
  }
  /** Empty the board but keep the scene's timers running. */
  wipe() {
    this.holes.forEach((x) => x.replaceChildren());
    this.board.classList.remove('done');
  }
  at(ms: number, fn: () => void) {
    this.timers.push(window.setTimeout(fn, ms));
  }
  /** Big label above the board, e.g. "Your turn". */
  say(text: string | null, kind: '' | 'red' | 'yellow' | 'ok' | 'warn' = '') {
    this.label.hidden = !text;
    this.label.className = `demo-label ${kind}`;
    this.label.textContent = text ?? '';
    if (text) {
      this.label.classList.remove('pop');
      void this.label.offsetWidth;
      this.label.classList.add('pop');
    }
  }
  top(c: number) {
    let r = 0;
    while (r < R && this.holes[r * C + c].firstChild) r++;
    return r;
  }
  /** Drop a coin for player 1 (red, you) or 2 (yellow, friend) into column c. */
  drop(c: number, p: 1 | 2, opts: { tap?: boolean; quiet?: boolean; arrow?: boolean } = {}) {
    const r = this.top(c);
    if (r >= R) return -1;
    const coin = h('div', { class: `coin p${p} d-${p === 1 ? 'red' : 'yellow'}` });
    coin.style.setProperty('--fall', opts.quiet ? '0' : String(R - r + 0.6));
    coin.style.setProperty('--dur', opts.quiet ? '0s' : `${0.3 + (R - r) * 0.08}s`);
    this.holes[r * C + c].append(coin);
    const wrap = this.el.querySelector('.board-wrap')!;
    if (opts.tap) {
      const finger = h('div', { class: 'demo-finger' }, '👆');
      finger.style.left = `${((c + 0.5) / C) * 100}%`;
      wrap.append(finger);
      setTimeout(() => finger.remove(), 1100);
    }
    if (opts.arrow) {
      const arrow = h('div', { class: 'demo-arrow' }, '⬇');
      arrow.style.left = `${((c + 0.5) / C) * 100}%`;
      wrap.append(arrow);
      setTimeout(() => arrow.remove(), 1500);
    }
    if (!opts.quiet) play('drop');
    return r;
  }
  light(cols: number[]) {
    this.cols.forEach((el, i) => el.classList.toggle('lit', cols.includes(i)));
  }
  shake(c: number) {
    const el = this.cols[c];
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }
  glow(cells: [number, number][]) {
    this.board.classList.add('done');
    cells.forEach(([r, c], i) => {
      const coin = this.holes[r * C + c].firstElementChild as HTMLElement | null;
      if (coin) {
        coin.style.animationDelay = `${i * 0.1}s`;
        coin.classList.add('win');
      }
    });
  }
  unglow() {
    this.board.classList.remove('done');
    this.el.querySelectorAll('.coin.win').forEach((c) => c.classList.remove('win'));
  }
}

interface Scene {
  title: string;
  text: string;
  buddy: string; // what Clinky says in the bubble
  voice: string; // what Clinky says out loud (the voice-over)
  ms: number;
  run: (d: Demo) => void;
}

const SCENES: Scene[] = [
  {
    title: 'Two players',
    text: 'You play the red coins. Your friend plays the yellow coins.',
    buddy: "Hi! I'm Clinky. Let me show you! 👋",
    voice: "Hi! I'm Clinky, and I'll show you how to play Coin Clash. There are two players. You play the red coins, and your friend plays the yellow coins.",
    ms: 6000,
    run: (d) => {
      d.at(600, () => {
        d.say('🔴 You', 'red');
        d.drop(2, 1);
      });
      d.at(2600, () => {
        d.say('🟡 Your friend', 'yellow');
        d.drop(4, 2);
      });
    },
  },
  {
    title: 'Tap a column',
    text: 'Tap any column. Your coin falls down to the lowest empty hole.',
    buddy: 'Tap, and down it goes! ⬇',
    voice: 'To play, just tap any column. Your coin drops all the way down to the lowest empty hole. Tap the same column again, and the next coin lands on top.',
    ms: 6500,
    run: (d) => {
      d.at(500, () => {
        d.light([3]);
        d.say('Tap here 👆');
      });
      d.at(1500, () => {
        d.drop(3, 1, { tap: true, arrow: true });
        d.light([]);
        d.say('It falls to the bottom!', 'ok');
      });
      d.at(3400, () => {
        d.light([3]);
        d.say('Tap again 👆');
      });
      d.at(4300, () => {
        d.drop(3, 1, { tap: true, arrow: true });
        d.light([]);
        d.say('It lands on top ✓', 'ok');
      });
    },
  },
  {
    title: 'Take turns',
    text: 'You drop one coin, then your friend drops one. Back and forth!',
    buddy: 'One for you, one for them.',
    voice: 'Players take turns. You drop one coin, then your friend drops one. Back and forth, back and forth!',
    ms: 6500,
    run: (d) => {
      const steps: [number, 1 | 2][] = [[3, 1], [4, 2], [2, 1], [3, 2], [5, 1]];
      steps.forEach(([c, p], i) =>
        d.at(400 + i * 1150, () => {
          d.say(p === 1 ? '🔴 Your turn' : "🟡 Friend's turn", p === 1 ? 'red' : 'yellow');
          d.drop(c, p, { tap: p === 1 });
        }),
      );
    },
  },
  {
    title: 'Make a line to win',
    text: 'Get 4 coins in a line: across ➡, up ⬆ or on a slant ↗. Then you win!',
    buddy: 'Four in a line wins! 🎉',
    voice: 'To win, get four of your coins in a line. It can go across, straight up, or on a slant. Like this. And this. And this!',
    ms: 10500,
    run: (d) => {
      // Across
      [[1, 1], [1, 2], [2, 1], [2, 2], [3, 1], [5, 2], [4, 1]].forEach(([c, p], i) => d.at(200 + i * 230, () => d.drop(c, p as 1 | 2, { quiet: i < 6 })));
      d.at(1900, () => {
        d.glow([[0, 1], [0, 2], [0, 3], [0, 4]]);
        d.say('Across ➡ You win!', 'ok');
        play('win');
      });
      // Up
      d.at(3700, () => {
        d.wipe();
        d.say(null);
        [[2, 1], [3, 2], [2, 1], [4, 2], [2, 1], [5, 2]].forEach(([c, p]) => d.drop(c, p as 1 | 2, { quiet: true }));
      });
      d.at(4300, () => d.drop(2, 1, { tap: true }));
      d.at(5000, () => {
        d.glow([[0, 2], [1, 2], [2, 2], [3, 2]]);
        d.say('Up ⬆ You win!', 'ok');
        play('win');
      });
      // Slant
      d.at(6800, () => {
        d.wipe();
        d.say(null);
        [[1, 1], [2, 2], [2, 1], [3, 2], [3, 2], [3, 1], [4, 2], [4, 2], [4, 2], [6, 1]].forEach(([c, p]) => d.drop(c, p as 1 | 2, { quiet: true }));
      });
      d.at(7400, () => d.drop(4, 1, { tap: true }));
      d.at(8100, () => {
        d.glow([[0, 1], [1, 2], [2, 3], [3, 4]]);
        d.say('Slant ↗ You win!', 'ok');
        play('win');
      });
    },
  },
  {
    title: 'Block your friend',
    text: 'Watch the yellow coins. If your friend has 3 in a line, drop your coin in the way!',
    buddy: 'Uh-oh, 3 yellow! Block it! 🛡️',
    voice: "Keep an eye on your friend's coins. If they get three in a line, drop your coin in the way to block them!",
    ms: 7500,
    run: (d) => {
      [[1, 2], [6, 1], [2, 2], [6, 1], [3, 2]].forEach(([c, p], i) => d.at(300 + i * 450, () => d.drop(c, p as 1 | 2)));
      d.at(2700, () => {
        d.say('⚠️ Yellow has 3!', 'warn');
        d.light([4]);
      });
      d.at(4300, () => {
        d.light([]);
        d.drop(4, 1, { tap: true });
      });
      d.at(5000, () => d.say('🛡️ Blocked! Great!', 'ok'));
    },
  },
  {
    title: 'Pick your game',
    text: '4 in a row has no timer. 5 in a row gives 30 seconds a move. 6 in a row gives 20 seconds. Win games to earn 💎 diamonds!',
    buddy: 'Start with 4. Easy peasy!',
    voice: 'You can pick your game. Four in a row has no timer. Five in a row gives you thirty seconds a move, and six in a row gives you twenty. Win games to earn diamonds!',
    ms: 7000,
    run: (d) => {
      d.el.classList.add('modes');
      d.el.append(
        h(
          'div',
          { class: 'demo-modes' },
          h('div', { class: 'ticket-mini t4' }, h('b', {}, '4'), 'No timer'),
          h('div', { class: 'ticket-mini t5' }, h('b', {}, '5'), '⏱ 30 sec'),
          h('div', { class: 'ticket-mini t6' }, h('b', {}, '6'), '⏱ 20 sec'),
        ),
      );
    },
  },
];

/**
 * startup: shown by itself when the game starts (or after signing in), on a plain background
 * before the home screen, with the "Don't show this again" tick. From the How to play
 * button it shows without the tick.
 */
export function showGuide(opts: { startup?: boolean } = {}): Promise<void> {
  document.querySelector('.guide-wrap')?.remove();
  return new Promise((resolve) => {
    let i = 0;
    let started = 0;
    let paused = false;
    let raf = 0;
    let trying = false;
    let speaking = false; // the voice-over is still talking
    let scene = 0; // counts scene starts, so an old line finishing doesn't affect a new scene
    const demo = new Demo();
    const buddy = new Mascot('tiny', 'wave');
    const title = h('h3', {});
    const text = h('p', {});
    const bar = h('i');
    const time = h('span', { class: 'guide-time' });
    const dots = h('div', { class: 'dots' }, ...SCENES.map((_, n) => h('i', { onclick: () => go(n) })), h('i', { class: 'try-dot', onclick: () => tryIt() }));
    const playBtn = h('button', { class: 'guide-play', 'aria-label': 'Pause', onclick: () => togglePause() }, '❚❚');
    const hide = h('input', { type: 'checkbox', checked: guideHidden() });
    const back = h('button', { class: 'btn', 'aria-label': 'Back', onclick: () => (trying ? go(SCENES.length - 1) : go(i - 1)) }, '◀');
    const next = h('button', { class: 'btn primary big', onclick: () => onNext() }, 'Next ▶');
    const stepNo = h('span', { class: 'step-no' });
    const controls = h('div', { class: 'guide-bar' }, playBtn, h('span', { class: 'track' }, bar), time);
    const voiceBtn = h('button', { class: 'guide-voice', 'aria-label': 'Voice on or off', onclick: () => toggleVoice() }, voiceOn() ? '🔊' : '🔇');
    // Browsers only allow sound after the first tap, so at start-up the video waits for one.
    const needTap = !isNativeApp && !(navigator as any).userActivation?.hasBeenActive;
    const startCover = h('button', { class: 'guide-start', onclick: () => begin() }, h('span', { class: 'guide-start-play' }, '▶'), h('b', {}, 'Watch how to play'), h('small', {}, '🔊 Turn your sound on'));

    const wrap = h(
      'div',
      { class: `guide-wrap${opts.startup ? ' startup' : ''}` },
      h(
        'div',
        { class: 'guide', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'How to play' },
        h('div', { class: 'guide-head' }, h('h2', {}, 'How to play'), canSpeak() ? voiceBtn : null, h('button', { class: 'guide-x', 'aria-label': 'Close', onclick: () => close() }, '✕')),
        h('div', { class: 'guide-screen' }, h('div', { class: 'guide-buddy' }, buddy.el), demo.el, controls, needTap ? startCover : null),
        h('div', { class: 'guide-text' }, stepNo, title, text),
        dots,
        opts.startup ? h('label', { class: 'guide-check' }, hide, h('span', { class: 'tick' }), "Don't show this again") : null,
        h('div', { class: 'guide-actions' }, back, next),
      ),
    );

    const total = SCENES.reduce((a, s) => a + s.ms, 0);
    const before = (n: number) => SCENES.slice(0, n).reduce((a, s) => a + s.ms, 0);

    function markDot(n: number) {
      [...dots.children].forEach((d, k) => d.classList.toggle('on', k === n));
    }

    function go(n: number, silent = false) {
      trying = false;
      controls.hidden = false;
      i = Math.max(0, Math.min(SCENES.length - 1, n));
      const s = SCENES[i];
      demo.clear();
      demo.el.classList.remove('modes');
      demo.el.querySelector('.demo-modes')?.remove();
      stepNo.textContent = String(i + 1);
      title.textContent = s.title;
      text.textContent = s.text;
      buddy.set(i === 0 ? 'wave' : 'happy');
      buddy.say(s.buddy, s.ms - 600);
      markDot(i);
      back.disabled = i === 0;
      next.textContent = i === SCENES.length - 1 ? 'Try it yourself ▶' : 'Next ▶';
      started = performance.now();
      paused = false;
      playBtn.textContent = '❚❚';
      s.run(demo);
      if (!silent) say(s.voice);
    }

    /** Clinky says a line out loud; the video waits for the line to finish before moving on. */
    function say(line: string) {
      startCover.remove(); // playing (or Next was tapped), so the Play button goes
      unlockAudio();
      const mine = ++scene;
      speaking = true;
      speak(line).then(() => {
        if (mine === scene) speaking = false;
      });
    }

    function toggleVoice() {
      setVoiceOn(!voiceOn());
      voiceBtn.textContent = voiceOn() ? '🔊' : '🔇';
      if (!voiceOn()) speaking = false;
      else if (!paused && !trying) say(SCENES[i].voice);
    }

    function begin() {
      unlockAudio();
      startCover.remove();
      go(0);
    }

    function onNext() {
      if (trying) return close();
      if (i < SCENES.length - 1) go(i + 1);
      else tryIt();
    }

    // ---------- Try it yourself: two easy moves ----------
    function tryIt() {
      trying = true;
      paused = true;
      controls.hidden = true;
      demo.clear();
      demo.el.classList.remove('modes');
      demo.el.querySelector('.demo-modes')?.remove();
      markDot(SCENES.length);
      back.disabled = false;
      stepNo.textContent = '★';
      next.textContent = 'Skip';
      task1();
    }

    function setTask(t: string, p: string, says: string) {
      title.textContent = t;
      text.textContent = p;
      say(p);
      buddy.set('happy');
      buddy.say(says, 0);
    }

    // Task 1: drop any coin.
    function task1() {
      setTask('Your turn! (1 of 2)', 'Tap any column on the board to drop your red coin.', 'Go on, tap a column! 👆');
      demo.board.classList.add('tappable');
      demo.say('🔴 Your turn', 'red');
      demo.onTap = (c) => {
        demo.onTap = null;
        demo.drop(c, 1);
        demo.say('Nice! 👍', 'ok');
        buddy.say('Nice drop! 👍', 0);
        demo.at(1100, () => {
          demo.say("🟡 Friend's turn", 'yellow');
          demo.drop(c === 3 ? 4 : 3, 2);
        });
        demo.at(2300, () => task2());
      };
    }

    // Task 2: finish a line of 4.
    function task2() {
      demo.clear();
      [[1, 1], [1, 2], [2, 1], [2, 2], [3, 1], [3, 2]].forEach(([c, p]) => demo.drop(c, p as 1 | 2, { quiet: true }));
      setTask('Win the game! (2 of 2)', 'You have 3 red coins in a row. Tap a glowing column to make 4 in a row!', 'So close! Tap a glowing column ✨');
      demo.board.classList.add('tappable');
      demo.say('🔴 Make 4 in a row!', 'red');
      demo.light([0, 4]);
      demo.onTap = (c) => {
        if (c !== 0 && c !== 4) {
          demo.shake(c);
          buddy.say('Try a glowing column ✨', 0);
          return;
        }
        demo.onTap = null;
        demo.light([]);
        demo.drop(c, 1);
        demo.at(500, () => {
          demo.glow(c === 0 ? [[0, 0], [0, 1], [0, 2], [0, 3]] : [[0, 1], [0, 2], [0, 3], [0, 4]]);
          demo.say('🎉 You win!', 'ok');
          play('win');
          buddy.react('cheer', "You did it! You're ready! 🎉");
          say("You did it! You're ready to play. Have fun!");
          title.textContent = "You're ready!";
          text.textContent = 'Now pick a game on the home screen and have fun.';
          next.textContent = "Let's play! 🎉";
        });
      };
    }

    function togglePause() {
      paused = !paused;
      playBtn.textContent = paused ? '▶' : '❚❚';
      if (paused) {
        stopVoice();
        speaking = false;
      }
      if (!paused) go(i); // replay this scene
    }

    function tick(t: number) {
      if (!paused && !trying) {
        const s = SCENES[i];
        const inScene = Math.min(s.ms, t - started);
        const done = before(i) + inScene;
        bar.style.width = `${(done / total) * 100}%`;
        const sec = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
        time.textContent = `${sec(done)} / ${sec(total)}`;
        // Moves on by itself like a video, and stops at the last scene.
        if (inScene >= s.ms && !speaking && i < SCENES.length - 1) go(i + 1);
      }
      raf = requestAnimationFrame(tick);
    }

    // Shrink the whole guide to fit short screens (e.g. a laptop browser), so the
    // video and the Next button are always on screen without scrolling.
    const card = wrap.firstElementChild as HTMLElement;
    const fitCard = () => {
      card.style.zoom = '';
      const room = window.innerHeight - 24;
      const tall = card.scrollHeight + 6;
      if (tall > room) card.style.zoom = String(Math.max(0.55, Math.floor((room / tall) * 100) / 100));
    };
    const sizeWatch = new ResizeObserver(() => requestAnimationFrame(fitCard));
    window.addEventListener('resize', fitCard);

    function close() {
      if (opts.startup) setHidden(hide.checked);
      stopVoice();
      setMusicQuiet(false);
      cancelAnimationFrame(raf);
      demo.clear();
      sizeWatch.disconnect();
      window.removeEventListener('resize', fitCard);
      wrap.remove();
      resolve();
    }

    setMusicQuiet(true); // keep the music soft so Clinky can be heard
    document.body.append(wrap);
    fitCard();
    sizeWatch.observe(card.querySelector('.guide-screen')!);
    if (needTap) {
      // Show the first scene still, behind the big Play button.
      go(0, true);
      demo.clear();
      paused = true;
      playBtn.textContent = '▶';
    } else go(0);
    raf = requestAnimationFrame(tick);
  });
}
