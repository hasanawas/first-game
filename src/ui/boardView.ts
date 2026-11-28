// Draws the 7x6 board and turns taps into column choices.
import { Board, COLS, ROWS, idx, Player, dropRow } from '../game/board';
import { h } from './dom';

export class BoardView {
  el: HTMLElement;
  private cells: HTMLElement[] = [];
  private shown: number[] = new Array(COLS * ROWS).fill(0);
  private enabled = false;
  private turn: Player = 1;
  private board: Board | null = null;

  constructor(private onColumn: (col: number) => void) {
    this.el = h('div', { class: 'board', role: 'grid', 'aria-label': 'Game board' });
    // Build top row first so the grid reads naturally (row 5 at the top).
    for (let col = 0; col < COLS; col++) {
      const column = h('div', {
        class: 'column',
        role: 'button',
        'aria-label': `Column ${col + 1}`,
        onpointerup: () => this.tap(col),
        onpointerenter: () => this.preview(col),
        onpointerleave: () => this.preview(-1),
      });
      column.dataset.col = String(col);
      for (let row = ROWS - 1; row >= 0; row--) {
        const cell = h('div', { class: 'hole' });
        this.cells[idx(row, col)] = cell;
        column.append(cell);
      }
      this.el.append(column);
    }
    this.el.addEventListener('keydown', (e) => {
      const n = Number(e.key);
      if (n >= 1 && n <= COLS) this.tap(n - 1);
    });
    this.el.tabIndex = 0;
  }

  private tap(col: number) {
    if (!this.enabled || !this.board || dropRow(this.board, col) === -1) return;
    this.onColumn(col);
  }

  private preview(col: number) {
    this.el.querySelectorAll('.column.hover').forEach((c) => c.classList.remove('hover'));
    if (col >= 0 && this.enabled) this.el.children[col]?.classList.add('hover');
  }

  setEnabled(on: boolean, turn: Player = this.turn) {
    this.enabled = on;
    this.turn = turn;
    this.el.classList.toggle('my-turn', on);
    this.el.dataset.turn = String(turn);
    if (!on) this.preview(-1);
  }

  /** Update to a new board. New coins animate falling in. */
  setBoard(board: Board) {
    this.board = board;
    for (let i = 0; i < board.length; i++) {
      if (board[i] === this.shown[i]) continue;
      const cell = this.cells[i];
      cell.innerHTML = '';
      if (board[i] !== 0) {
        const row = Math.floor(i / COLS);
        const coin = h('div', { class: `coin p${board[i]}` });
        coin.style.setProperty('--fall', String(ROWS - row + 0.5));
        coin.style.setProperty('--dur', `${0.18 + (ROWS - row) * 0.05}s`);
        cell.append(coin);
      }
      this.shown[i] = board[i];
    }
    this.el.querySelectorAll('.coin.win').forEach((c) => c.classList.remove('win'));
  }

  highlight(cells: number[]) {
    for (const i of cells) this.cells[i].firstElementChild?.classList.add('win');
    this.el.classList.add('done');
  }

  reset() {
    this.el.classList.remove('done');
    this.setBoard(new Array(COLS * ROWS).fill(0));
  }
}
