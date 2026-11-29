// The two player cards above the board, with a countdown ring on the active player.
import { h } from './dom';
import type { Player } from '../game/board';

export interface PlayerInfo {
  face: string;
  name: string;
  sub?: string;
  look?: string; // coin design shown on the card (see boardLooks)
}

export class PlayerCards {
  el: HTMLElement;
  private cards: Record<Player, HTMLElement>;
  private subs: Record<Player, HTMLElement>;
  private secs: Record<Player, HTMLElement>;
  private middle: HTMLElement;

  constructor(left: PlayerInfo & { coin: Player }, right: PlayerInfo & { coin: Player }, middle = 'VS') {
    const make = (p: PlayerInfo & { coin: Player }) => {
      const sub = h('span', { class: 'pscore', hidden: !p.sub }, p.sub ?? '');
      const secs = h('span', { class: 'secs', hidden: true });
      const card = h(
        'div',
        { class: 'pcard' },
        secs,
        h('div', { class: 'face' }, p.face, h('span', { class: `mini coin-face d-${p.look ?? (p.coin === 1 ? 'red' : 'yellow')}` })),
        h('div', { class: 'pinfo' }, h('span', { class: 'pname' }, p.name), sub),
      );
      return { card, sub, secs };
    };
    const l = make(left);
    const r = make(right);
    this.cards = { [left.coin]: l.card, [right.coin]: r.card } as unknown as Record<Player, HTMLElement>;
    this.subs = { [left.coin]: l.sub, [right.coin]: r.sub } as unknown as Record<Player, HTMLElement>;
    this.secs = { [left.coin]: l.secs, [right.coin]: r.secs } as unknown as Record<Player, HTMLElement>;
    this.middle = h('div', { class: 'vsbadge' }, middle);
    this.el = h('div', { class: 'players' }, l.card, this.middle, r.card);
  }

  setActive(p: Player | null) {
    for (const k of [1, 2] as Player[]) {
      this.cards[k].classList.toggle('active', k === p);
      if (k !== p) this.setTimer(k, null);
    }
  }

  setSub(p: Player, text: string) {
    this.subs[p].textContent = text;
    this.subs[p].hidden = !text;
  }

  setMiddle(text: string, small?: string) {
    this.middle.innerHTML = '';
    this.middle.append(text, small ? h('small', {}, small) : '');
  }

  /** fraction 0..1 of time left, or null to hide the timer. */
  setTimer(p: Player, fraction: number | null, secs = 0) {
    const face = this.cards[p].querySelector('.face') as HTMLElement;
    if (fraction === null) {
      face.style.setProperty('--ring', '0');
      this.secs[p].hidden = true;
      this.cards[p].classList.remove('low');
      return;
    }
    face.style.setProperty('--ring', String(Math.max(0, Math.min(1, fraction))));
    this.secs[p].hidden = false;
    this.secs[p].textContent = `${secs}s`;
    this.cards[p].classList.toggle('low', secs <= 5);
  }
}

/** Simple countdown that calls back every 200 ms and once when time is up. */
export class Countdown {
  private end = 0;
  private total = 20000;
  private timer: number | undefined;
  private fired = false;
  constructor(private onTick: (fraction: number, secs: number) => void, private onEnd: () => void) {}

  start(ms: number, total = ms) {
    this.stop();
    this.total = Math.max(1000, total);
    this.end = Date.now() + ms;
    this.fired = false;
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 200);
  }

  private tick() {
    const left = Math.max(0, this.end - Date.now());
    this.onTick(left / this.total, Math.ceil(left / 1000));
    if (left === 0 && !this.fired) {
      this.fired = true;
      this.stop();
      this.onEnd();
    }
  }

  stop() {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }

  get running() {
    return this.timer !== undefined;
  }
}

/** A clear label at the top of every game: which game type it is and the time for each move. */
export function modeTag(mode: number, seconds: number): HTMLElement {
  return h(
    'div',
    { class: 'mode-tag' },
    h('span', { class: 'mode-name' }, h('b', {}, String(mode)), ' in a row'),
    h('span', { class: 'mode-time' }, seconds ? `⏱️ ${seconds}s a move` : 'No time limit'),
  );
}
