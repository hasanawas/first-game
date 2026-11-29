// All sounds and music are generated in code with the Web Audio API,
// so there are no audio files to download or license. Zero cost, tiny app.
import { settings, saveSettings } from './settings';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicTimer: number | undefined;

function ac(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.8;
  master.connect(ctx.destination);
  musicGain = ctx.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(master);
  return ctx;
}

/** True once the browser has let sound start. */
export function audioRunning() {
  return ctx?.state === 'running';
}

/** Browsers only allow sound after the user touches the page. */
export function unlockAudio() {
  const c = ac();
  if (c && c.state !== 'running') c.resume().catch(() => {});
  if (settings.music) startMusic();
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number, dest?: AudioNode, glideTo?: number) {
  const c = ac();
  if (!c || !master) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(dest || master);
  o.start(start);
  o.stop(start + dur + 0.05);
}

export type Sfx = 'drop' | 'click' | 'win' | 'lose' | 'draw' | 'tick' | 'chat' | 'coins' | 'victory' | 'defeat';

/** A note that wobbles a little (vibrato), for the friendly "wah wah" after a loss. */
function wobble(freq: number, start: number, dur: number, vol: number, depth = 6) {
  const c = ac();
  if (!c || !master) return;
  const o = c.createOscillator();
  const lfo = c.createOscillator();
  const lfoGain = c.createGain();
  const g = c.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(freq, start);
  lfo.frequency.setValueAtTime(5.5, start);
  lfoGain.gain.setValueAtTime(depth, start);
  lfo.connect(lfoGain).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.04);
  g.gain.setValueAtTime(vol, start + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(master);
  o.start(start);
  lfo.start(start);
  o.stop(start + dur + 0.05);
  lfo.stop(start + dur + 0.05);
}

/** How long the coin-by-coin chime takes for a line of `n` coins (seconds). */
export const chainTime = (n: number) => n * 0.12;

/**
 * One chime per connected coin as it lights up. happy: bright notes going up (you won).
 * Otherwise soft, low notes (the other player connected their coins).
 */
export function chimeChain(n: number, happy: boolean) {
  if (!settings.sound) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime;
  const up = [523, 587, 659, 784, 880, 1047, 1175];
  const low = [330, 311, 294, 277, 262, 247, 233];
  for (let k = 0; k < n; k++) {
    const at = t + chainTime(k);
    if (happy) {
      tone(up[k % up.length], at, 0.22, 'triangle', 0.22);
      tone(up[k % up.length] * 2, at, 0.12, 'sine', 0.06); // little sparkle on top
    } else tone(low[k % low.length], at, 0.18, 'sine', 0.14);
  }
}

export function play(s: Sfx, delay = 0) {
  if (!settings.sound) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  switch (s) {
    case 'drop':
      tone(520, t, 0.12, 'triangle', 0.35, undefined, 180);
      tone(90, t + 0.02, 0.15, 'sine', 0.4);
      break;
    case 'click':
      tone(880, t, 0.05, 'square', 0.08);
      break;
    case 'tick':
      tone(1200, t, 0.04, 'sine', 0.12);
      break;
    case 'chat':
      tone(660, t, 0.08, 'sine', 0.15);
      tone(990, t + 0.07, 0.1, 'sine', 0.15);
      break;
    case 'coins':
      [1318, 1568, 2093].forEach((f, i) => tone(f, t + i * 0.07, 0.15, 'triangle', 0.18));
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.11, 0.3, 'triangle', 0.3));
      tone(1047, t + 0.45, 0.6, 'sine', 0.2);
      break;
    case 'lose':
      [392, 330, 262].forEach((f, i) => tone(f, t + i * 0.16, 0.3, 'sawtooth', 0.12));
      break;
    case 'victory': {
      // A short fanfare: a quick run up, then a big bright chord, with sparkles.
      [523, 659, 784].forEach((f, i) => tone(f, t + i * 0.09, 0.16, 'square', 0.07));
      [523, 659, 784, 1047].forEach((f) => tone(f, t + 0.3, 0.9, 'triangle', 0.16));
      tone(262, t + 0.3, 0.9, 'sine', 0.2);
      [2093, 2637, 3136, 2637, 3520].forEach((f, i) => tone(f, t + 0.45 + i * 0.08, 0.12, 'sine', 0.05));
      break;
    }
    case 'defeat':
      // A friendly "wah wah wah wahhh", not a harsh buzz.
      [392, 370, 349].forEach((f, i) => wobble(f, t + i * 0.32, 0.3, 0.16, 0));
      wobble(330, t + 0.96, 0.9, 0.16, 7);
      tone(165, t + 0.96, 0.9, 'sine', 0.12);
      break;
    case 'draw':
      [440, 440].forEach((f, i) => tone(f, t + i * 0.18, 0.2, 'triangle', 0.2));
      break;
  }
}

/**
 * The start-up logo's sound (about 3 seconds): a coin rolling in, slowing down,
 * then a long, shiny "ching" as it settles. `at` is how far into the logo animation we are
 * (seconds), so the sound lines up even if the app took a moment to load.
 * Browsers only allow sound before the first tap inside the app, not on a web page,
 * so on the website it plays only if sound is already allowed.
 */
export function playIntro(at: number) {
  if (!settings.sound) return;
  const c = ac();
  if (!c || !master) return;
  if (c.state !== 'running') {
    // Allowed only if resuming works without a tap (it does in the app); then start from where the logo is now.
    const asked = performance.now();
    c.resume().then(() => {
      if (c.state === 'running') playIntro(at + (performance.now() - asked) / 1000);
    }).catch(() => {});
    return;
  }
  const t0 = c.currentTime - at; // when the logo animation started
  const when = (s: number) => t0 + s;
  const now = c.currentTime;
  // Rolling: metal clinks that slow down as the coin arrives (0 - 1 s), over a soft rumble.
  let s = 0.02;
  let gap = 0.045;
  while (s < 1.0) {
    if (when(s) > now) clink(2400 + s * 300, when(s), 0.05 + s * 0.05, 0.08);
    s += gap;
    gap *= 1.09;
  }
  if (when(1.0) > now) noiseBurst(Math.max(now, when(0)), Math.max(0.1, when(1.0) - Math.max(now, when(0))), 0.05, 900, 0.8);
  // Then it settles with a long, shiny "ching" that rings out to about 3 seconds.
  if (when(1.1) > now - 0.05) coinRing(2093, Math.max(now, when(1.1)), 0.17, 3.25);
}

/** A short burst of filtered noise (the scrape of metal, or a rumble). */
function noiseBurst(start: number, dur: number, vol: number, freq: number, q: number) {
  const c = ac();
  if (!c || !master) return;
  const src = c.createBufferSource();
  src.buffer = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = src.buffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(bp).connect(g).connect(master);
  src.start(start);
}

/** One quick metal coin tap: out-of-tune overtones that fade fast, plus a tiny click. */
function clink(freq: number, start: number, vol: number, ring: number) {
  noiseBurst(start, 0.02, vol * 0.8, freq * 1.5, 2);
  [[1, 1, 1], [1.47, 0.6, 0.8], [2.09, 0.45, 0.6], [2.56, 0.3, 0.5], [3.21, 0.2, 0.35]].forEach(([r, v, d]) =>
    tone(freq * r, start, ring * d, 'sine', vol * v),
  );
}

/** A coin ringing out for a long time (the final "ching"). */
function coinRing(freq: number, start: number, vol: number, ring: number) {
  noiseBurst(start, 0.03, vol, freq * 1.4, 1.5);
  [[1, 1, 1], [1.003, 0.5, 0.95], [1.47, 0.5, 0.7], [2.09, 0.4, 0.5], [2.56, 0.25, 0.35], [3.21, 0.15, 0.25]].forEach(([r, v, d]) =>
    tone(freq * r, start, ring * d, 'sine', vol * v),
  );
}

export function vibrate(pattern: number | number[]) {
  // Works on Android browsers; iPhones ignore it (Apple doesn't allow it on the web).
  if (settings.vibration && 'vibrate' in navigator) navigator.vibrate(pattern);
}

// --- Background music: a happy, bouncy tune made in code (no files, no licence). ---
// 8 bars that loop: bass, soft chords, a tune on top and a light shaker.
// Chords go C, G, Am, F (the classic cheerful pop pattern).
const STEP = 0.25; // one eighth note at 120 beats a minute
const MUSIC_VOL = 0.32;
const N: Record<string, number> = {
  G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99,
};
const BARS = [
  { bass: 130.81, chord: [261.63, 329.63, 392] }, // C
  { bass: 98, chord: [246.94, 293.66, 392] }, // G
  { bass: 110, chord: [261.63, 329.63, 440] }, // Am
  { bass: 87.31, chord: [261.63, 349.23, 440] }, // F
];
// One letter-number per eighth note, '-' is a rest. 2 lines of 4 bars.
const TUNE = [
  'E5 - G5 - E5 D5 C5 -', 'D5 - B4 - D5 - G4 -', 'C5 - E5 - A4 B4 C5 -', 'A4 - C5 - D5 C5 A4 -',
  'C5 E5 G5 - G5 - E5 -', 'B4 D5 G5 - D5 - B4 -', 'A4 C5 E5 - D5 C5 B4 -', 'A4 - C5 - B4 - - -',
].flatMap((bar) => bar.split(' ').map((n) => N[n] ?? 0));

let noise: AudioBuffer | null = null;
function shaker(at: number, vol: number) {
  const c = ac();
  if (!c || !musicGain) return;
  if (!noise) {
    noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.05), c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  }
  const src = c.createBufferSource();
  src.buffer = noise;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7000;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(hp).connect(g).connect(musicGain);
  src.start(at);
}

// No background music while a game is being played (only on the menus).
const GAME_PAGES = ['play', 'match', 'game', 'room'];
const inGame = () => GAME_PAGES.includes(location.hash.replace(/^#\/?/, '').split('/')[0]);
window.addEventListener('hashchange', () => {
  if (inGame()) stopMusic();
  else if (settings.music && ctx?.state === 'running') startMusic();
});

const musicListeners: ((on: boolean) => void)[] = [];
/** Run cb whenever music is switched on or off (e.g. to update a mute button). */
export function onMusicChange(cb: (on: boolean) => void) {
  musicListeners.push(cb);
}

/** Turn background music on or off, remember it, and update every mute button. */
export function setMusic(on: boolean) {
  settings.music = on;
  saveSettings();
  if (on) {
    unlockAudio();
    startMusic();
  } else stopMusic();
  musicListeners.forEach((cb) => cb(on));
}

let quiet = false;
/** Turn the music right down (e.g. while Clinky is talking in the How to play video), or back up. */
export function setMusicQuiet(on: boolean) {
  quiet = on;
  const c = ctx;
  if (!c || !musicGain || musicTimer === undefined) return;
  musicGain.gain.cancelScheduledValues(c.currentTime);
  musicGain.gain.setValueAtTime(musicGain.gain.value, c.currentTime);
  musicGain.gain.linearRampToValueAtTime(on ? MUSIC_VOL * 0.12 : MUSIC_VOL, c.currentTime + 0.5);
}

export function startMusic() {
  if (inGame()) return;
  const c = ac();
  if (!c || !musicGain || musicTimer !== undefined) return;
  // Fade in gently instead of starting loud.
  musicGain.gain.cancelScheduledValues(c.currentTime);
  musicGain.gain.setValueAtTime(0.0001, c.currentTime);
  musicGain.gain.linearRampToValueAtTime(quiet ? MUSIC_VOL * 0.12 : MUSIC_VOL, c.currentTime + 1.2);
  let next = c.currentTime + 0.1;
  let step = 0;
  const schedule = () => {
    if (!settings.music || inGame()) return stopMusic();
    while (next < c.currentTime + 1.2) {
      const bar = BARS[Math.floor(step / 8) % 4];
      const beat = step % 8;
      if (beat === 0 || beat === 4) tone(bar.bass, next, STEP * 1.8, 'triangle', 0.55, musicGain!);
      if (beat === 3 || beat === 7) tone(bar.bass * 2, next, STEP * 0.8, 'triangle', 0.3, musicGain!);
      if (beat === 2 || beat === 6) for (const f of bar.chord) tone(f, next, STEP * 1.2, 'triangle', 0.09, musicGain!);
      const note = TUNE[step % TUNE.length];
      if (note) {
        tone(note, next, STEP * 1.6, 'triangle', 0.3, musicGain!);
        tone(note * 2, next, STEP * 0.9, 'sine', 0.05, musicGain!);
      }
      shaker(next, beat % 2 ? 0.05 : 0.11);
      next += STEP;
      step++;
    }
  };
  schedule();
  musicTimer = window.setInterval(schedule, 300);
}

export function stopMusic() {
  if (musicTimer !== undefined) clearInterval(musicTimer);
  musicTimer = undefined;
  // Fade out quickly so notes already queued don't keep playing after mute.
  if (ctx && musicGain) {
    musicGain.gain.cancelScheduledValues(ctx.currentTime);
    musicGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
  }
}

document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend();
  else ctx.resume();
});
