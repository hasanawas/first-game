import { h, toast, errorText } from '../dom';
import { go } from '../router';
import * as api from '../../net/api';
import { needOnline } from './online';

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
      if (!rows.length) table.append(h('p', { class: 'muted' }, 'No games yet. Be the first!'));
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
      h('h1', {}, '🏆 Leaderboard'),
      h('p', { class: 'muted small' }, 'Online games: win = 3 points, draw = 1.'),
      tabs,
      table,
      h('button', { class: 'btn ghost', onclick: () => go('/') }, '← Back'),
    ),
  );
  draw();
}

export function friendsScreen(root: HTMLElement) {
  if (!needOnline(root)) return;
  const list = h('div', { class: 'list' });
  const input = h('input', { placeholder: 'Friend’s username', maxLength: 16, autocapitalize: 'off', autocomplete: 'off' });

  const draw = async () => {
    list.innerHTML = '';
    let friends: api.Friend[] = [];
    try {
      friends = await api.listFriends();
    } catch (e) {
      list.append(h('p', {}, errorText(e)));
      return;
    }
    if (!friends.length) list.append(h('p', { class: 'muted' }, 'No friends yet. Add someone by their username.'));
    for (const f of friends) {
      const actions =
        f.status === 'accepted'
          ? [
              h('button', { class: 'btn small primary', onclick: () => challenge(f.username) }, '⚔️ Challenge'),
              h('button', { class: 'btn small', 'aria-label': `Remove ${f.username}`, onclick: () => api.removeFriend(f.id).then(draw) }, '✕'),
            ]
          : f.incoming
            ? [
                h('button', { class: 'btn small primary', onclick: () => api.respondFriend(f.id, true).then(draw) }, 'Accept'),
                h('button', { class: 'btn small', onclick: () => api.respondFriend(f.id, false).then(draw) }, 'Decline'),
              ]
            : [h('small', { class: 'muted' }, 'Request sent'), h('button', { class: 'btn small', onclick: () => api.removeFriend(f.id).then(draw) }, '✕')];
      list.append(h('div', { class: 'row' }, h('span', { class: 'name' }, f.username, h('small', {}, ` Lv ${f.level}`)), ...actions));
    }
  };

  async function challenge(username: string) {
    try {
      const g = await api.createRoom(username);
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
      h(
        'form',
        {
          class: 'join-row',
          onsubmit: async (e: Event) => {
            e.preventDefault();
            try {
              const r = await api.addFriend(input.value.trim());
              toast(r === 'accepted' ? 'You are now friends!' : 'Friend request sent');
              input.value = '';
              draw();
            } catch (err) {
              toast(errorText(err));
            }
          },
        },
        input,
        h('button', { class: 'btn primary', type: 'submit' }, 'Add'),
      ),
      list,
      h('button', { class: 'btn', onclick: () => go('/room') }, 'See game invites'),
      h('button', { class: 'btn ghost', onclick: () => go('/') }, '← Back'),
    ),
  );
  draw();
}
