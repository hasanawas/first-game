// All sounds and music are generated in code with the Web Audio API,
// so there are no audio files to download or license. Zero cost, tiny app.
import { settings } from './settings';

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
  musicGain.gain.value = 0.12;
  musicGain.connect(master);
  return ctx;
}

/** Browsers only allow sound after the user touches the page. */
export function unlockAudio() {
  const c = ac();
  if (c && c.state === 'suspended') c.resume();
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

export type Sfx = 'drop' | 'click' | 'win' | 'lose' | 'draw' | 'tick' | 'chat' | 'coins';

export function play(s: Sfx) {
  if (!settings.sound) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime;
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
    case 'draw':
      [440, 440].forEach((f, i) => tone(f, t + i * 0.18, 0.2, 'triangle', 0.2));
      break;
  }
}

export function vibrate(pattern: number | number[]) {
  // Works on Android browsers; iPhones ignore it (Apple doesn't allow it on the web).
  if (settings.vibration && 'vibrate' in navigator) navigator.vibrate(pattern);
}

// --- Background music: a calm loop of 4 chords with a little melody on top. ---
const CHORDS = [
  [220, 277.2, 329.6], // A
  [174.6, 220, 261.6], // F
  [196, 246.9, 293.7], // G
  [164.8, 207.7, 246.9], // E
];
const MELODY = [659, 587, 523, 587, 659, 784, 659, 523, 587, 523, 494, 440, 494, 523, 587, 494];

export function startMusic() {
  const c = ac();
  if (!c || !musicGain || musicTimer !== undefined) return;
  const beat = 0.5;
  let next = c.currentTime + 0.1;
  let step = 0;
  const schedule = () => {
    if (!settings.music) return stopMusic();
    while (next < c.currentTime + 1.5) {
      if (step % 8 === 0) {
        for (const f of CHORDS[(step / 8) % 4]) tone(f, next, beat * 8, 'sine', 0.25, musicGain!);
      }
      if (step % 2 === 0) tone(MELODY[(step / 2) % MELODY.length], next, beat * 1.5, 'triangle', 0.12, musicGain!);
      next += beat;
      step++;
    }
  };
  schedule();
  musicTimer = window.setInterval(schedule, 400);
}

export function stopMusic() {
  if (musicTimer !== undefined) clearInterval(musicTimer);
  musicTimer = undefined;
}

document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend();
  else ctx.resume();
});
