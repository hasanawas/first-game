// One small "💬 Chat" button for games with another player. Tapping it opens a box with
// emojis and ready-made phrases (no typing, to keep it safe for children), so the chat
// never takes space away from the board.
import { h } from './dom';
import { CHAT_EMOJIS, CHAT_PHRASES } from '../game/chat';

export function chatButton(send: (body: string, kind: 'emoji' | 'text') => void): HTMLElement {
  let box: HTMLElement | null = null;
  const close = () => {
    box?.remove();
    box = null;
    btn.classList.remove('open');
  };
  const pickAndClose = (body: string, kind: 'emoji' | 'text') => {
    send(body, kind);
    close();
  };
  const open = () => {
    if (box) return close();
    box = h(
      'div',
      { class: 'chat-box-wrap', onclick: (e: Event) => e.target === box && close() },
      h(
        'div',
        { class: 'chat-box', role: 'dialog', 'aria-label': 'Send a message' },
        h('div', { class: 'chat-emojis' }, ...CHAT_EMOJIS.map((e) => h('button', { class: 'emoji', onclick: () => pickAndClose(e, 'emoji') }, e))),
        h('div', { class: 'chat-phrases' }, ...CHAT_PHRASES.map((t) => h('button', { class: 'phrase', onclick: () => pickAndClose(t, 'text') }, t))),
      ),
    );
    document.body.append(box);
    btn.classList.add('open');
  };
  const btn = h('button', { class: 'btn chat-btn', 'aria-label': 'Chat', onclick: open }, '💬 Chat');
  // Close the box when the game screen goes away.
  new MutationObserver((_, obs) => {
    if (!btn.isConnected) {
      close();
      obs.disconnect();
    }
  }).observe(document.getElementById('screen')!, { childList: true });
  return btn;
}

/** A row of quick emojis under the board: one tap sends it. The rest are in the Chat box. */
export function emojiRow(send: (body: string, kind: 'emoji' | 'text') => void): HTMLElement {
  return h('div', { class: 'quick-emojis', 'aria-label': 'Send an emoji' }, ...CHAT_EMOJIS.slice(0, 6).map((e) => h('button', { class: 'emoji', onclick: () => send(e, 'emoji') }, e)));
}
