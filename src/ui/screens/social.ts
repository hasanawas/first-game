import { pickGameType } from '../requests';
import type { Mode } from '../../game/board';
import { h, toast, errorText } from '../dom';
import { go } from '../router';
import * as api from '../../net/api';
import { needOnline } from './online';
import { backBtn } from './home';
import { inviteToLobby } from '../lobby';
import { levelForXp, xpForLevel } from '../../game/progress';
import { allBots, botLeaders, botFriends, botsOnlineNow, setBotFriend, askBotFriend, searchBots, faceFor, Bot } from '../../game/bots';
import { showProfile } from '../profile';
import { playBot } from '../botInvites';

export function leadersScreen(root: HTMLElement) {
  if (!api.online) return void needOnline(root);
  let period: api.Period = 'day';
  const table = h('div', { class: 'list' });
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const labels = { day: 'Today', week: 'Week', month: 'Month', all: 'All' } as const;

  const draw = async () => {
    tabs.innerHTML = '';
    for (const p of ['day', 'week', 'month', 'all'] as const) {
      tabs.append(h('button', { class: `tab ${p === period ? 'on' : ''}`, role: 'tab', onclick: () => ((period = p), draw()) }, labels[p]));
    }
    table.innerHTML = '';
    table.append(h('div', { class: 'spinner' }));
    const shown = period;
    // Real players from the server, together with everyone else who played.
    const real = await api.leaderboard(period).catch(() => [] as api.LeaderRow[]);
    if (shown !== period) return; // another tab was picked meanwhile
    const taken = new Set(real.map((r) => r.username.toLowerCase()));
    const rows = [...real.map((r) => ({ name: r.username, level: r.level, points: Number(r.points) })), ...botLeaders(period).filter((b) => !taken.has(b.name.toLowerCase()))]
      .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
      .slice(0, 50);
    table.innerHTML = '';
    if (!rows.length) table.append(h('div', { class: 'note' }, 'No games yet. Be the first! 🚀'));
    const mine = api.me()?.username;
    rows.forEach((r, k) => {
      const rank = k + 1;
      const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;
      table.append(
        h(
          'div',
          { class: `row ${r.name === mine ? 'me' : ''}` },
          h('span', { class: 'rank' }, medal),
          h('span', { class: 'name' }, r.name, h('small', {}, ` Lv ${r.level}`)),
          h('span', { class: 'pts' }, `${r.points} pts`),
        ),
      );
    });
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
    // Friends among the players you met in matches.
    const bf = botFriends();
    const onlineIds = new Set(botsOnlineNow().filter((b) => !b.busy).map((b) => b.id));
    const people: { f: api.Friend; bot?: Bot }[] = friends.map((f) => ({ f }));
    for (const b of allBots()) {
      const st = bf[b.id];
      if (!st) continue;
      friendIds.add(b.id);
      people.push({ bot: b, f: { id: b.id, username: b.name, level: b.lvl, status: st === 'yes' ? 'accepted' : 'pending', incoming: st === 'in' } });
    }
    // Requests first, then friends who are online.
    people.sort((x, y) => Number(y.f.incoming && y.f.status === 'pending') - Number(x.f.incoming && x.f.status === 'pending'));
    if (!people.length) list.append(h('div', { class: 'note' }, 'No friends yet. Search for a name above! 👆'));
    for (const { f, bot } of people) {
      const play = () => playWith(f.username, f.id, bot);
      const remove = () => (bot ? (setBotFriend(bot.id, null), draw()) : api.removeFriend(f.id).then(draw));
      const answer = (yes: boolean) => (bot ? (setBotFriend(bot.id, yes ? 'yes' : null), draw()) : api.respondFriend(f.id, yes).then(draw));
      const actions =
        f.status === 'accepted'
          ? [
              h('button', { class: 'btn small primary', onclick: play }, '🎮 Play'),
              h('button', { class: 'btn small', 'aria-label': `Remove ${f.username}`, onclick: remove }, '✕'),
            ]
          : f.incoming
            ? [
                h('button', { class: 'btn small primary', onclick: () => answer(true) }, '✓ Yes'),
                h('button', { class: 'btn small', onclick: () => answer(false) }, '✕'),
              ]
            : [h('small', { class: 'muted' }, 'Asked ⏳')];
      const open = () => showProfile(f.username, { canPlay: f.status === 'accepted' }).then((r) => (r === 'play' ? play() : draw()));
      const dot = bot && f.status === 'accepted' ? (onlineIds.has(bot.id) ? ' 🟢' : '') : '';
      list.append(
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'avatar', onclick: open }, f.status === 'accepted' ? faceFor(f.username) : '💌'),
          h('span', { class: 'name', onclick: open }, f.username, h('small', {}, f.incoming && f.status === 'pending' ? ' wants to be friends' : ` · Lv ${f.level}${dot}`)),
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
      const real = await api.searchPlayers(q);
      if (seq !== searchSeq) return; // a newer search is on its way
      const lower = q.toLowerCase();
      const hits: (api.PlayerHit & { bot?: Bot })[] = [
        ...real,
        ...searchBots(q).map((b) => ({ id: b.id, username: b.name, xp: xpForLevel(b.lvl), wins: b.wins, bot: b })),
      ]
        .sort((a, b) => Number(!a.username.toLowerCase().startsWith(lower)) - Number(!b.username.toLowerCase().startsWith(lower)))
        .slice(0, 12);
      results.replaceChildren();
      if (!hits.length) results.append(h('div', { class: 'note' }, `No player called “${q}” 🤔`));
      for (const p of hits) {
        const isFriend = friendIds.has(p.id);
        const playHit = () => playWith(p.username, p.id, p.bot);
        results.append(
          h(
            'div',
            { class: 'row' },
            h('span', { class: 'avatar', onclick: () => showProfile(p.username).then((r) => (r === 'play' ? playHit() : draw())) }, faceFor(p.username)),
            h('span', { class: 'name', onclick: () => showProfile(p.username).then((r) => (r === 'play' ? playHit() : draw())) }, p.username, h('small', {}, ` · Lv ${p.bot ? p.bot.lvl : levelForXp(p.xp)} · ${p.wins} wins`)),
            h('button', { class: 'btn small', onclick: () => playHit() }, '🎮'),
            isFriend
              ? h('small', { class: 'muted' }, 'Friend ✓')
              : h(
                  'button',
                  {
                    class: 'btn small primary',
                    onclick: async () => {
                      if (p.bot) {
                        askBotFriend(p.bot);
                        toast(`Friend request sent to ${p.username}`);
                        return draw();
                      }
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

  /** Pick 4, 5 or 6 in a row, then send the game request. */
  async function playWith(username: string, id: string, bot?: Bot) {
    const mode = await pickGameType(username, bot?.face ?? faceFor(username));
    if (!mode) return;
    if (bot) return playBot(bot, mode);
    challenge(username, id, mode);
  }

  async function challenge(username: string, id: string, mode: Mode) {
    try {
      const g = await api.createRoom(username, mode);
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
