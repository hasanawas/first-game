// Clinky's voice for the How to play video: 9 short recordings in public/voice
// (clinky-1.mp3 .. clinky-9.mp3), so the voice sounds the same on every phone and works offline.
// Made with the free Piper voice engine from the LibriTTS dataset (CC BY 4.0), see Settings > Credits.

const KEY = 'coinclash.voice';
let current: HTMLAudioElement | null = null;
let finish: (() => void) | null = null;

export function voiceOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setVoiceOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* private mode */
  }
  if (!on) stopVoice();
}

/** Play recording number n. Resolves when it has finished (or straight away if the voice is off). */
export function speak(n: number): Promise<void> {
  stopVoice();
  if (!voiceOn()) return Promise.resolve();
  return new Promise((resolve) => {
    const a = new Audio(`${import.meta.env.BASE_URL}voice/clinky-${n}.mp3`);
    current = a;
    finish = resolve;
    const done = () => {
      if (current === a) {
        current = null;
        finish = null;
      }
      resolve();
    };
    a.addEventListener('ended', done);
    a.addEventListener('error', done);
    a.play().catch(done); // blocked or missing: carry on without the voice
  });
}

export function stopVoice() {
  if (current) {
    current.pause();
    current = null;
  }
  finish?.();
  finish = null;
}
