// Player preferences saved on this device (they don't need an account).
export interface Settings {
  sound: boolean;
  music: boolean;
  vibration: boolean;
  robotTimer: boolean; // 20-second move timer when playing the computer
}

const KEY = 'coinclash.settings';
const defaults: Settings = { sound: true, music: true, vibration: true, robotTimer: false };

function load(): Settings {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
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
