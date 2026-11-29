// Confetti and the big result card shown at the end of a game.
import { h } from './dom';
import { Mascot } from './mascot';

const COLORS = ['#e8322f', '#ffc400', '#22b455', '#1e6fff', '#ff7a1a', '#ffffff'];

export function confetti(ms = 2600) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = h('canvas', { class: 'confetti' });
  document.body.append(c);
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr;
  c.height = innerHeight * dpr;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const parts = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 80,
    y: innerHeight * 0.45,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 16 - 6,
    s: 6 + Math.random() * 8,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.4,
    c: COLORS[Math.floor(Math.random() * COLORS.length)],
    round: Math.random() < 0.3,
  }));
  const start = performance.now();
  const frame = (t: number) => {
    const age = t - start;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, age - ms + 600) / 600);
    for (const p of parts) {
      p.vy += 0.42;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.s / 2, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    }
    if (age < ms) requestAnimationFrame(frame);
    else c.remove();
  };
  requestAnimationFrame(frame);
}

export interface ResultOpts {
  emoji: string;
  title: string;
  text?: string;
  reward?: string;
  again?: string;
  win?: boolean;
  /** Don't throw confetti again (the card is shown a second time). */
  quiet?: boolean;
  /** A short line such as "💬 Sam wants a rematch!" */
  note?: string;
  /** Show a big "Rematch" button with this label; the "again" button becomes a small one. */
  rematch?: string;
  /** Show "Add as friend" for the other player. */
  friend?: { name: string; add: () => Promise<string> };
}

/** How long the finished board stays on screen before the result card, so players can look at it. */
export const BOARD_LOOK_MS = 3500;

export type ResultChoice = 'rematch' | 'again' | 'home';

/** Shows the end-of-game card. Resolves 'rematch', 'again' or 'home'. */
export function showResult(o: ResultOpts): Promise<ResultChoice> {
  if (o.win && !o.quiet) confetti();
  return new Promise((resolve) => {
    const done = (v: ResultChoice) => {
      wrap.remove();
      resolve(v);
    };
    const rewardEl = h('div', { class: 'reward', hidden: !o.reward }, o.reward ?? '');
    const buddy = new Mascot('big', o.win ? 'cheer' : /draw/i.test(o.title) ? 'wow' : 'sad');
    const wrap = h(
      'div',
      { class: 'result-wrap' },
      h(
        'div',
        { class: 'result', role: 'dialog', 'aria-modal': 'true' },
        h('div', { class: 'result-buddy' }, buddy.el, h('span', { class: 'result-emoji' }, o.emoji)),
        h('h2', {}, o.title),
        o.text ? h('p', {}, o.text) : null,
        rewardEl,
        o.note ? h('div', { class: 'result-note' }, o.note) : null,
        o.friend ? friendBtn(o.friend) : null,
        o.rematch
          ? h(
              'div',
              { class: 'actions' },
              h('button', { class: 'big-btn green rematch-btn', onclick: () => done('rematch') }, h('span', { class: 'ico' }, '🔄'), h('span', {}, h('b', {}, o.rematch))),
              h(
                'div',
                { class: 'actions-row' },
                h('button', { class: 'btn ghost', onclick: () => done('again') }, o.again ?? 'New game'),
                h('button', { class: 'btn ghost', onclick: () => done('home') }, '🏠 Home'),
                h('button', { class: 'btn ghost', 'aria-label': 'Look at the board', onclick: () => wrap.classList.add('peek') }, '👀'),
              ),
            )
          : h(
              'div',
              { class: 'actions' },
              h('button', { class: 'big-btn green', onclick: () => done('again') }, h('span', { class: 'ico' }, '🔄'), h('span', {}, h('b', {}, o.again ?? 'Play again'))),
              h('button', { class: 'btn ghost', onclick: () => done('home') }, '🏠 Home'),
              // Hide the card for a while to look at the finished board again.
              h('button', { class: 'btn ghost', onclick: () => wrap.classList.add('peek') }, '👀 Board'),
            ),
      ),
      h('button', { class: 'btn primary peek-back', onclick: () => wrap.classList.remove('peek') }, '🏆 Back to result'),
    );
    (wrap as any).setReward = (r: string) => {
      rewardEl.textContent = r;
      rewardEl.hidden = false;
    };
    document.body.append(wrap);
    currentResult = wrap;
  });
}

function friendBtn(f: NonNullable<ResultOpts['friend']>) {
  const b = h('button', { class: 'btn friend-btn' }, `➕ Add ${f.name} as a friend`) as HTMLButtonElement;
  b.onclick = async () => {
    b.disabled = true;
    b.textContent = await f.add();
  };
  return b;
}

let currentResult: HTMLElement | null = null;
/** Update the reward line after the server answers. */
export function setResultReward(text: string) {
  (currentResult as any)?.setReward?.(text);
}
export function closeResult() {
  currentResult?.remove();
  currentResult = null;
}
