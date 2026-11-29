import './styles.css';
import { isNativeApp } from './platform';
import { route, render } from './ui/router';
import { startFitting } from './ui/fit';
import { mountTabbar } from './ui/tabbar';
import { mountTopbar } from './ui/topbar';
import { homeScreen, practiceScreen, nearbyScreen } from './ui/screens/home';
import { localGameScreen } from './ui/screens/localGame';
import { onlineScreen, roomScreen, joinLinkScreen } from './ui/screens/online';
import { onlineGameScreen } from './ui/screens/onlineGame';
import { botGameScreen } from './ui/screens/botGame';
import { leadersScreen, friendsScreen } from './ui/screens/social';
import { loginScreen, settingsScreen } from './ui/screens/account';
import { coinsScreen, watchLevelUps } from './ui/screens/coins';
import { applyCoinConfig } from './game/coins';
import { initAuth, coinConfig } from './net/api';
import { unlockAudio, audioRunning, playIntro } from './audio';
import { checkDailyReward } from './ui/daily';
import { syncLobby } from './ui/lobby';
import { maybeShowGuide } from './ui/guide';

route('', homeScreen);
route('practice', practiceScreen);
route('nearby', nearbyScreen);
route('play', localGameScreen);
route('online', onlineScreen);
route('room', roomScreen);
route('join', joinLinkScreen);
route('game', onlineGameScreen);
route('match', botGameScreen);
route('leaders', leadersScreen);
route('friends', friendsScreen);
route('login', loginScreen);
route('settings', settingsScreen);
route('coins', coinsScreen);

// Sound can only start after the first touch (browser rule).
// Keep trying on each tap until the phone lets sound play (some need a few taps).
const tryAudio = () => {
  unlockAudio();
  if (audioRunning()) {
    window.removeEventListener('pointerdown', tryAudio);
    window.removeEventListener('keydown', tryAudio);
  }
};
window.addEventListener('pointerdown', tryAudio);
window.addEventListener('keydown', tryAudio);

// The start-up logo's rolling-coin sound (plays where sound is allowed before a tap, e.g. the app).
{
  // How far the coin's roll-in animation has got, so the sound matches it.
  const roll = document.querySelector('#splash .sp-coin')?.getAnimations?.()[0];
  if (roll) playIntro(Number(roll.currentTime ?? 0) / 1000);
}

// The start-up screen in index.html: a coin rolls in, COIN CLASH arrives, then it fades away.
const splashDone = new Promise<void>((resolve) => {
  const el = document.getElementById('splash');
  if (!el) return resolve();
  const hide = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 500);
    resolve();
  };
  // A tap skips it.
  el.addEventListener('pointerdown', hide, { once: true });
  window.addEventListener('load', () => setTimeout(hide, Math.max(0, 2400 - performance.now())), { once: true });
  setTimeout(hide, 5000); // never stay longer than this
});

(async () => {
  mountTopbar(document.getElementById('topbar')!);
  mountTabbar(document.getElementById('tabbar')!);
  // Find out who is signed in first (usually instant), so links to online screens
  // don't bounce to the sign-in page. Never wait more than 2.5 s (slow internet).
  await Promise.race([initAuth().catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
  startFitting();
  render();
  watchLevelUps();
  coinConfig().then(applyCoinConfig).catch(() => {});
  syncLobby();
  // Let the start-up animation finish (about 2.4 seconds). The How to play guide comes
  // straight after the logo, before the home screen; the daily reward after that.
  await splashDone;
  await maybeShowGuide();
  checkDailyReward();
})();

// Offline support: cache the app so practice mode works without internet.
// Not needed inside the Android app: its files are already on the phone.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeApp) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
