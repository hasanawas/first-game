import { settings } from '../../settings';
import { h, toast, errorText } from '../dom';
import { go } from '../router';
import * as api from '../../net/api';
import { needOnline } from './online';
import { backBtn } from './home';
import { inviteToLobby } from '../lobby';
import { levelForXp } from '../../game/progress';

export function leadersScreen(root: HTMLElement) {
  if (!api.online) return void needOnline(root);
  let period: 'week' | 'month' | 'all' = 'week';
  const table = h('div', { class: 'list' });
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const labels = { week: 'This week', month: 'This month', all: 'All time' } as const;

  const draw = async () => {
    tabs.innerHTML = '';
    for (const p of ['week', 'month', 'all'] as const) {
      tabs.append(h('button', { class: `tab ${p === period ? 'on' : ''}`, role: 'tab', onclick: () => ((period = p), draw()) }, labels[p]));
    }
    table.innerHTML = '';
    table.append(h('div', { class: 'spinner' }));
    try {
      const rows = await api.leaderboard(period);
      table.innerHTML = '';
      if (!rows.length) table.append(h('div', { class: 'note' }, 'No games yet. Be the first! 🚀'));
      const mine = api.me()?.username;
      for (const r of rows) {
        const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : `#${r.rank}`;
        table.append(
          h(
            'div',
            { class: `row ${r.username === mine ? 'me' : ''}` },
            h('span', { class: 'rank' }, medal),
            h('span', { class: 'name' }, r.username, h('small', {}, ` Lv ${r.level}`)),
            h('span', { class: 'pts' }, `${r.points} pts`),
          ),
        );
      }
    } catch (e) {
      table.innerHTML = '';
      table.append(h('p', {}, errorText(e)));
    }
  };

  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, '🏆 Top players'),
      h('div', { class: 'note' }, 'Win online = 3 points · Draw = 1'),
      tabs,
      table,
      backBtn('/'),
    ),
  );
  draw();
}

export function friendsScreen(root: HTMLElement) {
  if (!needOnline(root)) return;
  const list = h('div', { class: 'list' });
  const results = h('div', { class: 'list', 'aria-live': 'polite' });
  const input = h('input', {
    type: 'search',
    placeholder: '🔍 Find a player by name',
    maxLength: 16,
    autocapitalize: 'off',
    autocomplete: 'off',
    'aria-label': 'Find a player',
  });
  let friendIds = new Set<string>();
  let searchTimer: number | undefined;
  let searchSeq = 0;

  const draw = async () => {
    let friends: api.Friend[] = [];
    try {
      friends = await api.listFriends();
    } catch (e) {
      list.replaceChildren(h('p', { class: 'note' }, errorText(e)));
      return;
    }
    friendIds = new Set(friends.map((f) => f.id));
    list.replaceChildren();
    if (!friends.length) list.append(h('div', { class: 'note' }, 'No friends yet. Search for a name above! 👆'));
    for (const f of friends) {
      const actions =
        f.status === 'accepted'
          ? [
              h('button', { class: 'btn small primary', onclick: () => challenge(f.username, f.id) }, '🎮 Play'),
              h('button', { class: 'btn small', 'aria-label': `Remove ${f.username}`, onclick: () => api.removeFriend(f.id).then(draw) }, '✕'),
            ]
          : f.incoming
            ? [
                h('button', { class: 'btn small primary', onclick: () => api.respondFriend(f.id, true).then(draw) }, '✓ Yes'),
                h('button', { class: 'btn small', onclick: () => api.respondFriend(f.id, false).then(draw) }, '✕'),
              ]
            : [h('small', { class: 'muted' }, 'Asked ⏳')];
      list.append(
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'avatar' }, f.status === 'accepted' ? '😀' : '💌'),
          h('span', { class: 'name' }, f.username, h('small', {}, f.incoming && f.status === 'pending' ? ' wants to be friends' : ` · Lv ${f.level}`)),
          ...actions,
        ),
      );
    }
    search();
  };

  // Live search: results appear as you type.
  async function search() {
    const q = input.value.trim();
    const seq = ++searchSeq;
    if (!q) {
      results.replaceChildren();
      return;
    }
    results.replaceChildren(h('div', { class: 'spinner' }));
    try {
      const hits = await api.searchPlayers(q);
      if (seq !== searchSeq) return; // a newer search is on its way
      results.replaceChildren();
      if (!hits.length) results.append(h('div', { class: 'note' }, `No player called “${q}” 🤔`));
      for (const p of hits) {
        const isFriend = friendIds.has(p.id);
        results.append(
          h(
            'div',
            { class: 'row' },
            h('span', { class: 'avatar' }, '😀'),
            h('span', { class: 'name' }, p.username, h('small', {}, ` · Lv ${levelForXp(p.xp)} · ${p.wins} wins`)),
            h('button', { class: 'btn small', onclick: () => challenge(p.username, p.id) }, '🎮'),
            isFriend
              ? h('small', { class: 'muted' }, 'Friend ✓')
              : h(
                  'button',
                  {
                    class: 'btn small primary',
                    onclick: async () => {
                      try {
                        const r = await api.addFriend(p.username);
                        toast(r === 'accepted' ? `You and ${p.username} are friends! 🎉` : `Friend request sent to ${p.username}`);
                        draw();
                      } catch (err) {
                        toast(errorText(err));
                      }
                    },
                  },
                  '➕ Add',
                ),
          ),
        );
      }
    } catch (e) {
      if (seq === searchSeq) results.replaceChildren(h('div', { class: 'note' }, errorText(e)));
    }
  }
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(search, 250);
  });

  async function challenge(username: string, id: string) {
    try {
      const g = await api.createRoom(username, settings.mode);
      inviteToLobby(id, g);
      go(g.status === 'active' ? `/game/${g.id}` : `/room/wait/${g.id}`);
    } catch (e) {
      toast(errorText(e));
    }
  }

  root.append(
    h(
      'div',
      { class: 'panel' },
      h('h1', {}, '👥 Friends'),
      input,
      results,
      h('h2', { class: 'section' }, 'My friends'),
      list,
      backBtn('/'),
    ),
  );
  draw();
  input.focus();
  return () => clearTimeout(searchTimer);
}
