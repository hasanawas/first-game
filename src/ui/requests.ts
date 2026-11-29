// Game requests between players: picking the game type for a friend, the
// "Waiting for X to answer…" card, and the "X wants to play!" card. People and
// the computer players use the same cards, so they look and feel the same.
import { h, toast } from './dom';
import { modeTag } from './players';
import { play, vibrate } from '../audio';
import { settings, saveSettings } from '../settings';
import { Mode, MODES } from '../game/board';

const TYPES: Mode[] = [4, 5, 6];
const typeHint = (m: Mode) => (MODES[m].seconds ? `⏱️ ${MODES[m].seconds}s a move` : 'No time limit');

/** "Play X: which game?" with one big button for each game type. Resolves the type, or null. */
export function pickGameType(name: string, face: string): Promise<Mode | null> {
  return new Promise((resolve) => {
    const close = (m: Mode | null) => {
      wrap.remove();
      if (m) {
        settings.mode = m; // remembered as the next game type too
        saveSettings();
      }
      resolve(m);
    };
    const wrap = h(
      'div',
      { class: 'modal-wrap', onclick: (e: Event) => e.target === wrap && close(null) },
      h(
        'div',
        { class: 'modal type-pick', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Pick a game to play with ${name}` },
        h('div', { class: 'pc-face' }, face),
        h('h2', {}, `Play ${name}`),
        h('p', {}, 'Which game? 👇'),
        h(
          'div',
          { class: 'type-list' },
          ...TYPES.map((m) =>
            h(
              'button',
              { class: `type-btn${settings.mode === m ? ' last' : ''}`, onclick: () => close(m) },
              h('span', { class: 'type-n' }, String(m)),
              h('span', { class: 'type-txt' }, h('b', {}, `${m} in a row`), h('small', {}, `${MODES[m].cols} × ${MODES[m].rows} · ${typeHint(m)}`)),
            ),
          ),
        ),
        h('div', { class: 'modal-buttons' }, h('button', { class: 'btn', onclick: () => close(null) }, 'Cancel')),
      ),
    );
    document.body.append(wrap);
  });
}

export interface Waiting {
  /** They said yes: show it for a moment, then `result` resolves true. */
  yes(text: string): void;
  /** They said no (or didn't answer): show why with an OK button; `result` resolves false. */
  no(text: string): void;
  /** Called if the player taps Cancel while waiting. */
  onCancel(fn: () => void): void;
  result: Promise<boolean>;
}

/** "Request sent! Waiting for X to answer…" with the game type showing. */
export function waitingFor(o: { face: string; name: string; mode: Mode; rematch?: boolean }): Waiting {
  let done = false;
  let cancelFn = () => {};
  let resolve!: (ok: boolean) => void;
  const result = new Promise<boolean>((r) => (resolve = r));
  const text = h('p', {}, `Waiting for ${o.name} to answer…`);
  const spinner = h('div', { class: 'spinner' });
  const cancel = h('button', { class: 'btn', onclick: () => finish(false, true) }, 'Cancel');
  const wrap = h(
    'div',
    { class: 'modal-wrap play-request' },
    h(
      'div',
      { class: 'modal invite-wait', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'pc-face' }, o.face),
      h('h2', {}, o.rematch ? 'Rematch asked! 🔄' : 'Request sent! 📨'),
      modeTag(o.mode, MODES[o.mode].seconds),
      text,
      spinner,
      h('div', { class: 'modal-buttons' }, cancel),
    ),
  );
  document.body.append(wrap);
  function finish(ok: boolean, byCancel = false) {
    if (done) return;
    done = true;
    wrap.remove();
    if (byCancel) cancelFn();
    resolve(ok);
  }
  return {
    result,
    onCancel: (fn) => (cancelFn = fn),
    yes(t) {
      if (done) return;
      play('coins');
      text.textContent = t;
      spinner.remove();
      cancel.disabled = true;
      setTimeout(() => finish(true), 900);
    },
    no(t) {
      if (done) return;
      play('chat');
      text.textContent = t;
      spinner.remove();
      cancel.textContent = 'OK';
      cancel.onclick = () => finish(false);
    },
  };
}

/**
 * "X wants to play!" (or "X wants a rematch!") showing the game type in big letters.
 * With `waitMs` a bar counts down, like a person who only waits a few seconds; if you
 * don't answer in time it is gone. Resolves true if you said yes in time.
 */
export function playRequest(o: {
  name: string;
  face: string;
  lvl?: number;
  mode: Mode;
  rematch?: boolean;
  waitMs?: number;
  /** Sometimes people cancel a bit early. */
  giveUpMs?: number;
  /** Lets the sender take the request back (e.g. a person cancels). */
  cancelled?: Promise<unknown>;
}): Promise<boolean> {
  const limit = o.waitMs ?? 0;
  const giveUp = o.giveUpMs ?? Infinity;
  const ends = limit ? Date.now() + Math.min(limit, giveUp) : Infinity;
  play('chat');
  vibrate([60, 40, 60]);
  return new Promise((resolve) => {
    let over = false;
    const bar = h('i');
    const secs = h('span', { class: 'req-secs' });
    const finish = (joined: boolean, note?: string) => {
      if (over) return;
      over = true;
      clearInterval(timer);
      wrap.remove();
      if (note) toast(note);
      resolve(joined);
    };
    const accept = () => {
      // Check the clock, not just the timer: if the phone was asleep, they stopped waiting long ago.
      if (Date.now() > ends) return finish(false, `${o.name} isn't waiting any more.`);
      finish(true);
    };
    const wrap = h(
      'div',
      { class: 'modal-wrap play-request incoming' },
      h(
        'div',
        { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
        h('h2', {}, o.rematch ? `${o.name} wants a rematch! 🔄` : `${o.name} wants to play! 🎮`),
        h(
          'div',
          { class: 'pcard-full' },
          h('div', { class: 'pc-face' }, o.face),
          modeTag(o.mode, MODES[o.mode].seconds),
          h('p', {}, `${o.lvl ? `Level ${o.lvl} · ` : ''}Uses your normal online entry.`),
        ),
        limit ? h('div', { class: 'req-timer' }, h('span', { class: 'req-track' }, bar), secs) : null,
        h(
          'div',
          { class: 'modal-buttons' },
          h('button', { class: 'btn primary', onclick: accept }, o.rematch ? 'Rematch!' : 'Play!'),
          h('button', { class: 'btn', onclick: () => finish(false) }, 'No thanks'),
        ),
      ),
    );
    const total = ends - Date.now();
    const tick = () => {
      if (!limit) return;
      const left = ends - Date.now();
      if (left <= 0) return finish(false, giveUp < limit ? `${o.name} cancelled the request.` : `${o.name} stopped waiting.`);
      // The bar always counts down from their full wait, even if they give up early.
      const visibleLeft = left + (limit - total);
      bar.style.width = `${Math.max(0, (visibleLeft / limit) * 100)}%`;
      secs.textContent = `${Math.ceil(visibleLeft / 1000)}s`;
    };
    const timer = window.setInterval(tick, 200);
    tick();
    o.cancelled?.then(() => finish(false, `${o.name} cancelled the request.`));
    document.body.append(wrap);
  });
}
