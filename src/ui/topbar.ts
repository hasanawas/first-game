import { h } from './dom';
import { me, onProfileChange, online } from '../net/api';
import { levelForXp, levelProgress } from '../game/progress';
import { go } from './router';

export function mountTopbar(el: HTMLElement) {
  const draw = () => {
    const p = me();
    el.innerHTML = '';
    el.append(
      h(
        'button',
        { class: 'logo', onclick: () => go('/'), 'aria-label': 'Coin Clash home' },
        h('img', { class: 'logo-mark', src: './icon.svg', alt: '' }),
        h('span', { class: 'logo-word' }, h('span', { class: 'w1' }, 'Coin'), h('span', { class: 'w2' }, 'Clash')),
      ),
      p
        ? h(
            'button',
            { class: 'chip', onclick: () => go('/settings'), 'aria-label': 'Your profile' },
            h('span', { class: 'lvl' }, String(levelForXp(p.xp))),
            h('span', { class: 'xpbar' }, h('i', { style: { width: `${Math.round(levelProgress(p.xp) * 100)}%` } })),
            h('span', { class: 'gems' }, `💎 ${p.diamonds}`),
          )
        : online
          ? h('button', { class: 'chip icon', onclick: () => go('/login') }, '🔑 Sign in')
          : h('button', { class: 'chip icon', onclick: () => go('/settings'), 'aria-label': 'Settings' }, '⚙️'),
    );
  };
  draw();
  onProfileChange(draw);
}
