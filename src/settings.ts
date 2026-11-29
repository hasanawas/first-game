// Player preferences saved on this device (they don't need an account).
import type { Mode } from './game/board';
export interface Settings {
  sound: boolean;
  music: boolean;
  vibration: boolean;
  robotTimer: boolean; // use the mode's move timer when playing the computer
  mode: Mode; // game mode last picked on the home screen: 4, 5 or 6 in a row
}

const KEY = 'coinclash.settings';
const defaults: Settings = { sound: true, music: true, vibration: true, robotTimer: true, mode: 5 };

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    // The robot timer used to be off by default; turn it on once for everyone (it can still be switched off).
    if (!saved.timerOnV2) Object.assign(saved, { robotTimer: true, timerOnV2: true });
    const s = { ...defaults, ...saved };
    if (![4, 5, 6].includes(s.mode)) s.mode = 5;
    return s;
  } catch {
    return { ...defaults };
  }
}

export const settings: Settings = load();

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* private mode: settings just won't persist */
  }
}
