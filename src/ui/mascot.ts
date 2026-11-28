// Clinky, the Coin Clash mascot: a little gold coin with big eyes and red toy shoes.
// It waves on the home screen, thinks while the other player moves, cheers when
// you win and looks sad when you lose. Drawn in SVG, animated in styles.css.
import { h } from './dom';

export type Mood = 'happy' | 'wave' | 'think' | 'cheer' | 'sad' | 'wow';

let uid = 0;

function svg(): string {
  const id = `mz${++uid}`;
  return `<svg viewBox="0 0 120 132" class="mascot-svg" aria-hidden="true">
  <defs>
    <radialGradient id="${id}g" cx=".36" cy=".3" r=".85">
      <stop offset="0" stop-color="#fff4b0"/><stop offset=".45" stop-color="#ffcc1a"/><stop offset="1" stop-color="#e08e00"/>
    </radialGradient>
  </defs>
  <ellipse class="mz-shadow" cx="60" cy="126" rx="30" ry="5" fill="#00000022"/>
  <g class="mz-body">
    <g class="mz-feet">
      <ellipse cx="44" cy="114" rx="13" ry="8" fill="#e8322f"/><ellipse cx="76" cy="114" rx="13" ry="8" fill="#e8322f"/>
      <ellipse cx="40" cy="111" rx="5" ry="2.5" fill="#ffffff66"/><ellipse cx="72" cy="111" rx="5" ry="2.5" fill="#ffffff66"/>
    </g>
    <g class="mz-arm mz-arm-l"><path d="M18 64 q-12 -2 -14 -14" stroke="#e08e00" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="4" cy="49" r="6" fill="#fff"/></g>
    <g class="mz-arm mz-arm-r"><path d="M102 64 q12 -2 14 -14" stroke="#e08e00" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="116" cy="49" r="6" fill="#fff"/></g>
    <circle cx="60" cy="62" r="48" fill="#c97a00"/>
    <circle cx="60" cy="58" r="47" fill="url(#${id}g)"/>
    <circle cx="60" cy="58" r="37" fill="none" stroke="#fff3a6" stroke-width="4" opacity=".8"/>
    <path d="M60 14 l3.5 7 7.5 1 -5.5 5 1.5 7.5 -7 -4 -7 4 1.5 -7.5 -5.5 -5 7.5 -1z" fill="#fff" opacity=".9"/>
    <ellipse cx="30" cy="38" rx="8" ry="14" fill="#ffffff70" transform="rotate(30 30 38)"/>
    <g class="mz-eyes">
      <g class="mz-eye-open">
        <ellipse cx="44" cy="56" rx="9" ry="11" fill="#fff"/><ellipse cx="76" cy="56" rx="9" ry="11" fill="#fff"/>
        <g class="mz-pupils"><circle cx="45" cy="58" r="5.5" fill="#1d2b53"/><circle cx="77" cy="58" r="5.5" fill="#1d2b53"/>
        <circle cx="47" cy="55" r="2" fill="#fff"/><circle cx="79" cy="55" r="2" fill="#fff"/></g>
      </g>
      <g class="mz-eye-closed"><path d="M35 58 q9 -10 18 0 M67 58 q9 -10 18 0" stroke="#1d2b53" stroke-width="4.5" stroke-linecap="round" fill="none"/></g>
    </g>
    <path class="b-sad" d="M35 45 l14 -6 M85 45 l-14 -6" stroke="#9a5a00" stroke-width="4" stroke-linecap="round" fill="none"/>
    <path class="b-think" d="M35 41 q8 -7 16 -2 M69 43 l15 -1" stroke="#9a5a00" stroke-width="4" stroke-linecap="round" fill="none"/>
    <ellipse cx="32" cy="72" rx="7" ry="4.5" fill="#ff6f91" opacity=".6"/><ellipse cx="88" cy="72" rx="7" ry="4.5" fill="#ff6f91" opacity=".6"/>
    <g class="mz-mouth">
      <path class="m-smile" d="M48 74 q12 12 24 0" stroke="#7a3a00" stroke-width="4.5" stroke-linecap="round" fill="none"/>
      <path class="m-open" d="M46 72 q14 20 28 0 z" fill="#7a2a1a"/>
      <path class="m-sad" d="M49 82 q11 -9 22 0" stroke="#7a3a00" stroke-width="4.5" stroke-linecap="round" fill="none"/>
      <ellipse class="m-o" cx="60" cy="79" rx="6" ry="7" fill="#7a2a1a"/>
      <path class="m-hmm" d="M51 79 q5 -3 9 0 t9 0" stroke="#7a3a00" stroke-width="4" stroke-linecap="round" fill="none"/>
    </g>
  </g>
</svg>`;
}

const LINES: Partial<Record<Mood, string[]>> = {
  cheer: ['Yay! You did it! 🎉', 'Amazing!', 'Super star! ⭐'],
  sad: ['So close!', 'Try again! 💪', 'Next time!'],
  wow: ['What a game!', 'Wow!'],
};

export class Mascot {
  el: HTMLElement;
  private bubble: HTMLElement;
  private bubbleTimer: number | undefined;
  mood: Mood = 'happy';

  constructor(size: 'big' | 'small' | 'tiny' = 'big', mood: Mood = 'happy') {
    this.bubble = h('div', { class: 'mz-bubble', hidden: true });
    const art = h('div', { class: 'mz-art' });
    art.innerHTML = svg();
    this.el = h('div', { class: `mascot ${size}`, onclick: () => this.poke() }, this.bubble, art);
    this.set(mood);
  }

  set(mood: Mood) {
    this.mood = mood;
    this.el.dataset.mood = mood;
  }

  /** Show a speech bubble for a moment. */
  say(text: string, ms = 2600) {
    clearTimeout(this.bubbleTimer);
    this.bubble.textContent = text;
    this.bubble.hidden = false;
    this.bubble.classList.remove('pop');
    void this.bubble.offsetWidth;
    this.bubble.classList.add('pop');
    if (ms > 0) this.bubbleTimer = window.setTimeout(() => (this.bubble.hidden = true), ms);
  }

  /** React with a matching line, e.g. react('cheer'). */
  react(mood: Mood, text?: string) {
    this.set(mood);
    const opts = LINES[mood];
    const line = text ?? (opts ? opts[Math.floor(Math.random() * opts.length)] : '');
    if (line) this.say(line);
  }

  private poke() {
    this.el.classList.remove('jump');
    void this.el.offsetWidth;
    this.el.classList.add('jump');
  }

  /**
   * Follow a game's status line: happy on your turn, thinking on theirs,
   * cheering when you win, sad when you lose.
   */
  follow(status: HTMLElement) {
    const update = () => {
      const t = status.textContent ?? '';
      if (/you win|player \d wins/i.test(t)) this.react('cheer');
      else if (/draw/i.test(t)) this.react('wow');
      else if (/ wins|you lose/i.test(t)) this.react('sad');
      else if (/your turn/i.test(t)) this.set('happy');
      else if (/turn|thinking/i.test(t)) this.set('think');
    };
    new MutationObserver(update).observe(status, { childList: true, characterData: true, subtree: true });
    update();
    return this;
  }
}
