import { h, toast, errorText } from '../dom';
import { go } from '../router';
import * as api from '../../net/api';
import { settings, saveSettings } from '../../settings';
import { startMusic, stopMusic, play, vibrate } from '../../audio';
import { levelForXp, xpForLevel } from '../../game/progress';
import { checkDailyReward } from '../daily';

export function loginScreen(root: HTMLElement) {
  if (!api.online) return go('/');
  let creating = false;
  const user = h('input', { placeholder: 'Username', maxLength: 16, autocomplete: 'username', autocapitalize: 'off', required: true });
  const pass = h('input', { type: 'password', placeholder: 'Password', minLength: 6, autocomplete: 'current-password', required: true });
  const submit = h('button', { class: 'btn primary big', type: 'submit' }, 'Sign in');
  const title = h('h1', {}, 'Sign in');
  const hint = h('p', { class: 'muted small', hidden: true }, 'Username: 3–16 letters, numbers or _. Password: at least 6 characters. Please remember it: there is no email reset.');
  const switcher = h('button', { class: 'btn ghost', type: 'button', onclick: () => setMode(!creating) }, 'New here? Create an account');

  function setMode(c: boolean) {
    creating = c;
    title.textContent = c ? 'Create account' : 'Sign in';
    submit.textContent = c ? 'Create account' : 'Sign in';
    switcher.textContent = c ? 'Have an account? Sign in' : 'New here? Create an account';
    pass.autocomplete = c ? 'new-password' : 'current-password';
    hint.hidden = !c;
  }

  root.append(
    h(
      'form',
      {
        class: 'panel',
        onsubmit: async (e: Event) => {
          e.preventDefault();
          submit.disabled = true;
          try {
            if (creating) await api.signUp(user.value.trim(), pass.value);
            else await api.signIn(user.value.trim(), pass.value);
            toast(`Welcome, ${api.me()?.username}!`);
            const back = sessionStorage.getItem('afterLogin');
            sessionStorage.removeItem('afterLogin');
            location.hash = back || '#/';
            checkDailyReward();
          } catch (err) {
            toast(errorText(err));
          } finally {
            submit.disabled = false;
          }
        },
      },
      title,
      user,
      pass,
      hint,
      submit,
      switcher,
      h('button', { class: 'btn ghost', type: 'button', onclick: () => go('/') }, '← Back'),
    ),
  );
}

export function settingsScreen(root: HTMLElement) {
  const toggle = (key: keyof typeof settings, label: string, after?: (on: boolean) => void) =>
    h(
      'label',
      { class: 'toggle' },
      h('span', {}, label),
      h('input', {
        type: 'checkbox',
        role: 'switch',
        checked: settings[key],
        onchange: (e: Event) => {
          settings[key] = (e.target as HTMLInputElement).checked;
          saveSettings();
          after?.(settings[key]);
        },
      }),
    );

  const p = api.me();
  const level = p ? levelForXp(p.xp) : 1;
  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, '⚙️ Settings'),
      p &&
        h(
          'div',
          { class: 'profile-card' },
          h('b', {}, p.username),
          h('div', {}, `Level ${level} · ${p.xp} / ${xpForLevel(level + 1)} XP`),
          h('div', {}, `💎 ${p.diamonds} diamonds`),
          h('div', { class: 'muted small' }, `Online: ${p.wins} wins · ${p.losses} losses · ${p.draws} draws · vs computer: ${p.ai_wins} wins`),
          p.streak > 0 && h('div', { class: 'muted small' }, `🔥 Login streak: ${p.streak} day${p.streak === 1 ? '' : 's'}`),
        ),
      toggle('sound', '🔊 Sound effects', (on) => on && play('click')),
      toggle('music', '🎵 Background music', (on) => (on ? startMusic() : stopMusic())),
      toggle('vibration', '📳 Vibration', (on) => on && vibrate(50)),
      p
        ? h('button', { class: 'btn', onclick: () => api.signOut().then(() => (toast('Signed out'), go('/'))) }, 'Sign out')
        : api.online && h('button', { class: 'btn primary', onclick: () => go('/login') }, 'Sign in / Create account'),
      h('button', { class: 'btn ghost', onclick: () => go('/') }, '← Back'),
      h('p', { class: 'muted small center' }, 'Coin Clash v0.1'),
    ),
  );
}

