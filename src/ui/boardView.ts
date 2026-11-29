// Draws the board for the current mode (7x6, 10x8 or 13x10) and turns taps into column choices.
// On your turn a coin floats above the board and follows your finger.
import { Board, COLS, ROWS, idx, Player, dropRow } from '../game/board';
import { h } from './dom';
import { chainTime, chimeChain } from '../audio';

export class BoardView {
  el: HTMLElement; // wrapper: ghost coin + board
  private board_el: HTMLElement;
  private ghost: HTMLElement;
  private cells: HTMLElement[] = [];
  private shown: number[] = new Array(COLS * ROWS).fill(0);
  private enabled = false;
  private turn: Player = 1;
  private board: Board | null = null;
  private ghostCol = COLS >> 1;
  private looks: Record<Player, string> = { 1: 'red', 2: 'yellow' };
  // When the newest coin finishes falling. The next player's waiting coin stays hidden
  // until then, so it never covers (or looks like it swallows) a coin that is still falling.
  private dropEnds = 0;
  private ghostTimer = 0;

  constructor(private onColumn: (col: number) => void) {
    this.board_el = h('div', { class: 'board', role: 'grid', 'aria-label': 'Game board' });
    this.ghost = h('div', { class: 'drop-coin p1', hidden: true, 'aria-hidden': 'true' });
    this.el = h('div', { class: 'board-wrap' }, this.ghost, this.board_el);
    this.rebuild();
    this.board_el.addEventListener('pointerleave', () => this.preview(-1));
    this.board_el.addEventListener('keydown', (e) => {
      const n = Number(e.key);
      if (n >= 1 && n <= COLS) this.tap(n - 1);
      if (e.key === 'ArrowLeft') this.preview(Math.max(0, this.ghostCol - 1));
      if (e.key === 'ArrowRight') this.preview(Math.min(COLS - 1, this.ghostCol + 1));
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') this.tap(this.ghostCol);
    });
    this.board_el.tabIndex = 0;
    window.addEventListener('resize', this.placeGhost);
    // The board can shrink to fit the window; keep the waiting coin above the right column.
    this.sizeWatch.observe(this.board_el);
  }
  private sizeWatch = new ResizeObserver(() => this.placeGhost());

  /** (Re)draw the empty holes for the current mode's board size. */
  rebuild() {
    this.board_el.replaceChildren();
    this.cells = [];
    this.shown = new Array(COLS * ROWS).fill(0);
    this.board = null;
    this.ghostCol = COLS >> 1;
    for (const el of [this.el, this.board_el]) {
      el.style.setProperty('--cols', String(COLS));
      el.style.setProperty('--rows', String(ROWS));
    }
    for (let col = 0; col < COLS; col++) {
      const column = h('div', {
        class: 'column',
        role: 'button',
        'aria-label': `Column ${col + 1}`,
        onpointerup: () => this.tap(col),
        onpointerenter: () => this.preview(col),
        onpointerdown: () => this.preview(col),
      });
      for (let row = ROWS - 1; row >= 0; row--) {
        const cell = h('div', { class: 'hole' });
        this.cells[idx(row, col)] = cell;
        column.append(cell);
      }
      this.board_el.append(column);
    }
  }

  private tap(col: number) {
    if (!this.enabled || !this.board || dropRow(this.board, col) === -1) return;
    this.enabled = false;
    this.ghost.hidden = true;
    this.onColumn(col);
  }

  private preview(col: number) {
    this.board_el.querySelectorAll('.column.hover').forEach((c) => c.classList.remove('hover'));
    if (col < 0 || !this.enabled) return;
    this.board_el.children[col]?.classList.add('hover');
    this.ghostCol = col;
    this.placeGhost();
  }

  private placeGhost = () => {
    const colEl = this.board_el.children[this.ghostCol] as HTMLElement | undefined;
    if (!colEl) return;
    const x = this.board_el.offsetLeft + colEl.offsetLeft + colEl.offsetWidth / 2;
    this.ghost.style.left = `${x}px`;
  };

  setEnabled(on: boolean, turn: Player = this.turn) {
    this.enabled = on;
    this.turn = turn;
    this.board_el.classList.toggle('my-turn', on);
    this.ghost.className = `drop-coin p${turn} d-${this.looks[turn]}`;
    clearTimeout(this.ghostTimer);
    this.ghost.hidden = true;
    if (on) {
      const wait = Math.max(0, this.dropEnds - performance.now());
      const show = () => {
        if (!this.enabled) return;
        this.placeGhost();
        this.ghost.hidden = false;
      };
      if (wait > 0) this.ghostTimer = window.setTimeout(show, wait);
      else requestAnimationFrame(show);
    } else this.board_el.querySelectorAll('.column.hover').forEach((c) => c.classList.remove('hover'));
  }

  /** Update to a new board. New coins fall in with a bounce. */
  setBoard(board: Board, animate = true) {
    this.board = board;
    for (let i = 0; i < board.length; i++) {
      if (board[i] === this.shown[i]) continue;
      const cell = this.cells[i];
      cell.innerHTML = '';
      if (board[i] !== 0) {
        const row = Math.floor(i / COLS);
        const coin = h('div', { class: `coin p${board[i]} d-${this.looks[board[i] as Player]}` });
        if (animate) {
          // Like a real coin: longer drops take longer, but it speeds up as it falls (gravity).
          const dur = 0.32 + Math.sqrt(ROWS - row) * 0.19;
          coin.classList.add('falling');
          coin.style.setProperty('--fall', String(ROWS - row + 0.6));
          coin.style.setProperty('--dur', `${dur}s`);
          // Once it has landed it goes back to a plain coin, so nothing can replay or hide it.
          coin.addEventListener('animationend', (e) => {
            if (e.animationName === 'land') coin.classList.remove('falling');
          });
          this.dropEnds = Math.max(this.dropEnds, performance.now() + dur * 1000);
        }
        cell.append(coin);
      }
      this.shown[i] = board[i];
    }
  }

  /** Which coin design each player uses (see boardLooks in game/coins.ts). */
  setLooks(looks: Record<Player, string>) {
    const same = looks[1] === this.looks[1] && looks[2] === this.looks[2];
    this.looks = looks;
    if (!same && this.board) {
      // Redraw the coins already on the board in their new look, without dropping them again.
      this.shown.fill(-1);
      this.setBoard(this.board, false);
    }
    this.ghost.className = `drop-coin p${this.turn} d-${looks[this.turn]}`;
  }

  /**
   * Light up the connected coins one by one, with a chime for each, once the last coin has landed.
   * happy: the player on this phone won. Returns the seconds until the last coin has lit up,
   * so the win or lose tune can follow straight after.
   */
  highlight(cells: number[], happy = true): number {
    // Go along the line in order, so the chime climbs from one end to the other.
    const line = [...cells].sort((a, b) => a - b);
    const wait = Math.max(0, this.dropEnds - performance.now()) + 450; // fall + bounce
    window.setTimeout(() => {
      line.forEach((i, n) => {
        const c = this.cells[i].firstElementChild as HTMLElement | null;
        if (c) {
          c.classList.remove('falling');
          c.style.setProperty('--pop-delay', `${chainTime(n)}s`);
          c.classList.add('win');
        }
      });
      chimeChain(line.length, happy);
      this.board_el.classList.add('done');
    }, wait);
    return wait / 1000 + chainTime(line.length) + 0.1;
  }

  reset() {
    this.board_el.classList.remove('done');
    if (this.cells.length !== COLS * ROWS) this.rebuild();
    this.setBoard(new Array(COLS * ROWS).fill(0));
  }

  destroy() {
    clearTimeout(this.ghostTimer);
    this.sizeWatch.disconnect();
    window.removeEventListener('resize', this.placeGhost);
  }
}
