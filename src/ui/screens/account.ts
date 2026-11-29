import { h, toast, errorText, modal } from '../dom';
import { go } from '../router';
import * as api from '../../net/api';
import { settings, saveSettings } from '../../settings';
import { setMusic, play, vibrate } from '../../audio';
import { levelForXp, xpForLevel } from '../../game/progress';
import { checkDailyReward } from '../daily';
import { bigBtn, backBtn } from './home';
import { syncLobby } from '../lobby';
import { showGuide } from '../guide';
import { isNativeApp, APP_DOWNLOAD_URL, PRIVACY_URL } from '../../platform';

async function askDeleteAccount() {
  const sure = await modal(
    'Delete your account?',
    'Your name, level, diamonds, coins, friends and scores will be gone forever. This cannot be undone.',
    ['Keep my account', 'Delete forever'],
  );
  if (sure !== 1) return;
  try {
    await api.deleteAccount();
    syncLobby();
    toast('Your account was deleted. Bye! 👋');
    go('/');
  } catch (err) {
    toast(errorText(err));
  }
}

export function loginScreen(root: HTMLElement) {
  if (!api.online) return go('/');
  if (api.me()) {
    const back = sessionStorage.getItem('afterLogin');
    sessionStorage.removeItem('afterLogin');
    location.hash = back || '#/';
    return;
  }
  let creating = false;
  const user = h('input', { placeholder: 'Your player name', maxLength: 16, autocomplete: 'username', autocapitalize: 'off', required: true });
  const pass = h('input', { type: 'password', placeholder: 'Password', minLength: 6, autocomplete: 'current-password', required: true });
  const submit = h('button', { class: 'btn primary big', type: 'submit' }, 'Sign in');
  const title = h('h1', {}, 'Sign in');
  const face = h('div', { class: 'center', style: { fontSize: '64px' } }, '😀');
  const hint = h('div', { class: 'note', hidden: true }, 'Name: 3 to 16 letters or numbers. Password: 6 or more. Remember your password!');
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
            toast(`Welcome, ${api.me()?.username}! 👋`);
            syncLobby();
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
      face,
      title,
      user,
      pass,
      hint,
      submit,
      switcher,
      h('button', { class: 'btn ghost', type: 'button', onclick: () => go('/') }, '⬅ Back'),
    ),
  );
}

export function settingsScreen(root: HTMLElement) {
  const toggle = (key: 'sound' | 'music' | 'vibration' | 'robotTimer', label: string, after?: (on: boolean) => void) =>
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
          h('div', { class: 'avatar' }, '😀'),
          h('b', {}, p.username),
          h('div', {}, `⭐ Level ${level} · ${p.xp} / ${xpForLevel(level + 1)} XP`),
          h(
            'div',
            { class: 'stat-row' },
            h('span', { class: 'stat' }, `💎 ${p.diamonds}`),
            h('span', { class: 'stat' }, `🏆 ${p.wins + p.ai_wins} wins`),
            p.streak > 0 && h('span', { class: 'stat' }, `🔥 ${p.streak} day${p.streak === 1 ? '' : 's'}`),
          ),
        ),
      toggle('sound', '🔊 Sound effects', (on) => on && play('click')),
      toggle('music', '🎵 Background music', (on) => setMusic(on)),
      toggle('vibration', '📳 Vibration', (on) => on && vibrate(50)),
      toggle('robotTimer', '⏱️ Timer vs Robot (5 and 6)'),
      h('button', { class: 'btn', onclick: () => showGuide() }, '📖 How to play'),
      // Only on the website: people already in the app don't need it.
      !isNativeApp && h('button', { class: 'btn', onclick: () => (location.href = APP_DOWNLOAD_URL) }, '📲 Get the Android app'),
      p
        ? h('button', { class: 'btn', onclick: () => api.signOut().then(() => (syncLobby(), toast('Signed out'), go('/'))) }, 'Sign out')
        : api.online && bigBtn('🔑', 'Sign in', 'or make a new account', 'green', () => go('/login')),
      backBtn('/'),
      h(
        'p',
        { class: 'small center' },
        'Coin Clash v0.2 · ',
        h('a', { href: PRIVACY_URL, target: '_blank', rel: 'noopener' }, 'Privacy policy'),
        // Google Play requires a way to delete the account from inside the app.
        p && ' · ',
        p && h('a', { href: '#', onclick: (e: Event) => (e.preventDefault(), askDeleteAccount()) }, 'Delete my account'),
      ),
      // The voice recordings' licence (CC BY 4.0) asks for this credit.
      h('p', { class: 'small center credits' }, "Clinky's voice: made with Piper, from the LibriTTS dataset (CC BY 4.0)."),
    ),
  );
}

