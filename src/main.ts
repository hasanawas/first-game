import './styles.css';
import { isNativeApp } from './platform';
import { route, render } from './ui/router';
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
import { unlockAudio, play } from './audio';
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
window.addEventListener('pointerdown', unlockAudio, { once: true });
// A tiny click sound for every button press makes the app feel alive.
document.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest?.('button')) play('click');
});

(async () => {
  mountTopbar(document.getElementById('topbar')!);
  // Find out who is signed in first (usually instant), so links to online screens
  // don't bounce to the sign-in page. Never wait more than 2.5 s (slow internet).
  await Promise.race([initAuth().catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
  render();
  watchLevelUps();
  coinConfig().then(applyCoinConfig).catch(() => {});
  syncLobby();
  checkDailyReward();
  maybeShowGuide();
})();

// Offline support: cache the app so practice mode works without internet.
// Not needed inside the Android app: its files are already on the phone.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeApp) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
