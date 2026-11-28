// Very small hash router: "#/online" shows the online screen, "#/game/123" a game, etc.
// Hash URLs work on GitHub Pages without any server setup.
export type Cleanup = (() => void) | void;
export type Screen = (root: HTMLElement, params: string[]) => Cleanup;

const routes: Record<string, Screen> = {};
let cleanup: Cleanup;

export function route(name: string, screen: Screen) {
  routes[name] = screen;
}

export function go(path: string) {
  if (location.hash === '#' + path) render();
  else location.hash = path;
}

export function render() {
  const [name = '', ...params] = location.hash.replace(/^#\/?/, '').split('/');
  const root = document.getElementById('screen')!;
  if (cleanup) cleanup();
  root.innerHTML = '';
  root.scrollTop = 0;
  cleanup = (routes[name] ?? routes[''])(root, params.map(decodeURIComponent));
}

window.addEventListener('hashchange', render);
