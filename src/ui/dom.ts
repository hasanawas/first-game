// Tiny helper to build HTML elements in code: h('button', {class: 'btn', onclick}, 'Play')
type Child = Node | string | number | null | undefined | false;
type Props = Record<string, any>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && k !== 'list') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function toast(msg: string, ms = 2600) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, ms);
}

/** Shows a dialog. Resolves with the index of the button pressed (or -1 if closed). */
export function modal(title: string, body: Node | string, buttons: string[] = ['OK']): Promise<number> {
  return new Promise((resolve) => {
    const close = (i: number) => {
      wrap.remove();
      resolve(i);
    };
    const wrap = h(
      'div',
      { class: 'modal-wrap', onclick: (e: Event) => e.target === wrap && close(-1) },
      h(
        'div',
        { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
        h('h2', {}, title),
        typeof body === 'string' ? h('p', {}, body) : body,
        h('div', { class: 'modal-buttons' }, ...buttons.map((b, i) => h('button', { class: i === 0 ? 'btn primary' : 'btn', onclick: () => close(i) }, b))),
      ),
    );
    document.body.append(wrap);
  });
}

export function errorText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as any).message);
  return String(e);
}
