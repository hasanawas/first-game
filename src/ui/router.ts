// Very small hash router: "#/online" shows the online screen, "#/game/123" a game, etc.
// Hash URLs work on GitHub Pages without any server setup.
export type Cleanup = (() => void) | void;
export type Screen = (root: HTMLElement, params: string[]) => Cleanup;

const routes: Record<string, Screen> = {};
export const GAME_PAGES = ['play', 'match', 'game'];
let cleanup: Cleanup;

export function route(name: string, screen: Screen) {
  routes[name] = screen;
}

// A game in progress can ask "Leave the game?" before another screen opens.
let leaveGuard: (() => Promise<boolean>) | null = null;
export function setLeaveGuard(guard: (() => Promise<boolean>) | null) {
  leaveGuard = guard;
}
/** Go somewhere, but first let a game in progress ask if that's OK. */
export async function leaveTo(path: string) {
  if (leaveGuard && !(await leaveGuard())) return;
  go(path);
}

export function go(path: string) {
  if (location.hash === '#' + path) render();
  else location.hash = path;
}

export function render() {
  const [name = '', ...params] = location.hash.replace(/^#\/?/, '').split('/');
  const root = document.getElementById('screen')!;
  if (cleanup) cleanup();
  leaveGuard = null;
  // In a game only the game shows: no top bar or bottom bar, so the board gets the whole screen.
  document.body.classList.toggle('in-game', GAME_PAGES.includes(name));
  root.innerHTML = '';
  root.scrollTop = 0;
  cleanup = (routes[name] ?? routes[''])(root, params.map(decodeURIComponent));
}

window.addEventListener('hashchange', render);
