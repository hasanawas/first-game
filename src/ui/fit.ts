// Keeps each screen inside the window, so nobody has to scroll on a phone or laptop.
// In a game the board's holes get a little smaller until everything fits.
// Other short screens shrink a little as a whole (never below 70%).
// Long lists (coins, settings, leaderboards) are still allowed to scroll.
const LISTS = new Set(['coins', 'settings', 'leaders']);

let frame = 0;
let fitting = false;

const overflow = () => document.documentElement.scrollHeight - window.innerHeight;
const screenName = () => location.hash.replace(/^#\/?/, '').split('/')[0];

function shrinkBoard(board: HTMLElement) {
  for (let i = 0; i < 4; i++) {
    const over = overflow();
    if (over <= 0) return;
    const hole = board.querySelector<HTMLElement>('.hole');
    const column = board.querySelector('.column');
    if (!hole || !column) return;
    const cell = hole.offsetHeight;
    const rows = column.children.length;
    const next = Math.max(24, Math.floor(cell - over / (rows + 0.95)) - 1);
    if (next >= cell) return;
    const before = board.style.getPropertyValue('--cell');
    board.style.setProperty('--cell', `${next}px`);
    // If a smaller board didn't help (something else is too tall), keep the bigger board.
    if (overflow() >= over) {
      if (before) board.style.setProperty('--cell', before);
      else board.style.removeProperty('--cell');
      return;
    }
  }
}

function shrinkContent(content: HTMLElement) {
  const over = overflow();
  if (over <= 0) return;
  const now = Number(content.style.zoom || 1);
  const h = content.offsetHeight * now;
  const z = Math.max(0.7, Math.floor(((h - over) / h) * now * 100) / 100);
  if (z < now) content.style.zoom = String(z);
}

/** full: start again from full size (new screen or window resized). Otherwise only shrink more if needed. */
function fit(full: boolean) {
  const root = document.getElementById('screen');
  const content = root?.firstElementChild as HTMLElement | null;
  if (!root || !content) return;
  fitting = true;
  const board = root.querySelector<HTMLElement>('.board-wrap:not(.mini)');
  if (full) {
    content.style.zoom = '';
    board?.style.removeProperty('--cell');
  }
  if (board) shrinkBoard(board);
  if (!LISTS.has(screenName())) shrinkContent(content);
  fitting = false;
}

export function fitScreen(full = true) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => fit(full));
}

/** Call once at start-up: fits every new screen, on resize, and when a screen grows. */
export function startFitting() {
  const root = document.getElementById('screen')!;
  window.addEventListener('resize', () => fitScreen(true));
  const grew = new ResizeObserver(() => {
    if (!fitting && overflow() > 0) fitScreen(false);
  });
  new MutationObserver(() => {
    grew.disconnect();
    if (root.firstElementChild) grew.observe(root.firstElementChild);
    // Fit right away, before the new page is first drawn, so it never shows big and then jumps smaller.
    fit(true);
  }).observe(root, { childList: true });
}
