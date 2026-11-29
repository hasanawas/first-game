// Clinky's voice for the How to play video. Free and offline: it uses the phone's own
// text-to-speech (the browser's speech in the web game, Android's speech in the app).
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { isNativeApp } from '../platform';

const KEY = 'coinclash.voice';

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

export const canSpeak = () => isNativeApp || 'speechSynthesis' in window;

/** A warm English voice, if the phone has one. */
function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
  const liked = [/google uk english female/i, /samantha/i, /google us english/i, /female/i, /zira/i, /karen/i, /moira/i];
  for (const re of liked) {
    const v = voices.find((x) => re.test(x.name));
    if (v) return v;
  }
  return voices[0];
}
if ('speechSynthesis' in window) speechSynthesis.getVoices(); // starts loading the list

/** Say a line. Resolves when it has been said (or straight away if the voice is off). */
export function speak(text: string): Promise<void> {
  stopVoice();
  if (!voiceOn() || !canSpeak()) return Promise.resolve();
  const clean = text.replace(/[\p{Extended_Pictographic}️]/gu, '').trim();
  if (isNativeApp) {
    return TextToSpeech.speak({ text: clean, lang: 'en-US', rate: 0.95, pitch: 1.15, volume: 1 }).catch(() => {});
  }
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(clean);
    const v = pickVoice();
    if (v) u.voice = v;
    u.lang = v?.lang ?? 'en-US';
    u.rate = 0.95;
    u.pitch = 1.15;
    // Some browsers never fire "end", so never wait longer than the line could take.
    const guard = window.setTimeout(resolve, 1500 + clean.split(/\s+/).length * 550);
    const done = () => {
      clearTimeout(guard);
      resolve();
    };
    u.onend = done;
    u.onerror = done;
    speechSynthesis.speak(u);
  });
}

export function stopVoice() {
  if (isNativeApp) TextToSpeech.stop().catch(() => {});
  else if ('speechSynthesis' in window) speechSynthesis.cancel();
}
