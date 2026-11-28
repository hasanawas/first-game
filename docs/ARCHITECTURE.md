# How Coin Clash is built (and why)

## The big picture

```
 Phone / computer browser                       Supabase (free plan)
┌──────────────────────────────┐   HTTPS    ┌───────────────────────────────┐
│ Coin Clash web app           │──────────▶ │ Auth: usernames + passwords   │
│  • screens, board, sounds    │            │ Postgres database             │
│  • rules + computer player   │ ◀────────  │  • tables (players, games...) │
│  • works offline (practice)  │  live      │  • game-logic functions       │
└──────────────────────────────┘  updates   │ Realtime: pushes moves & chat │
        ▲                                   └───────────────────────────────┘
        │ files served by
 GitHub Pages  ◀── built & tested by GitHub Actions on every merge
```

- **The app** is a plain web page (HTML, CSS, TypeScript). No game engine is needed: the
  board is 42 circles and the coin drop is a CSS animation, which is smooth on cheap phones
  and loads in under a second (about 22 KB of code after compression).
- **GitHub Pages** only serves files. It can't run code, keep secrets or store data. That's
  why the "brain" for online play lives in Supabase.
- **Supabase** is the server: accounts, database, and live updates.

## Technology choices, in simple terms

| Need | Choice | Why |
|---|---|---|
| Language | **TypeScript** | JavaScript with spell-check: catches mistakes before players see them. |
| Build tool | **Vite** | Fast, simple, makes the final small website. |
| UI | Plain DOM, no framework | The game has few screens; less code = faster on phones and easier to wrap as an app. |
| Computer player | Minimax with alpha-beta search, in a **Web Worker** | Classic, proven method. The worker lets the computer "think" without freezing the screen. |
| Sounds & music | **Web Audio API**, generated in code | No audio files to buy, license or download. |
| Offline | **Service worker** (PWA) | Game opens without internet; can be "installed" to the home screen. |
| Android app (later) | **Capacitor** | Wraps this same web app into an APK. No rewrite. |
| Hosting | **GitHub Pages** | Free, fast, automatic. |
| Backend | **Supabase** | See below. |

## Database choice: Supabase (PostgreSQL)

**Recommendation: Supabase, which is a PostgreSQL database plus accounts and live updates.**

Why it's the best fit for *this* game:

1. **It can enforce the rules on the server for free.** Diamonds are a currency, so the
   phone must never be trusted ("I won, give me 100 diamonds"). In Supabase, the game rules
   are written as database functions that run on the server: they check whose turn it is,
   whether the column is full, whether you have enough diamonds, who won, and pay out.
   *Firebase*, the other popular free option, can only do this with "Cloud Functions",
   which need the paid Blaze plan (a credit card). Without them, the economy can't be made safe.
2. **Leaderboards are easy and fast.** "Top 50 players this week" is one SQL query.
   Postgres is excellent at sorting, adding up and ranking.
3. **Live updates built in.** When your opponent moves, Supabase Realtime pushes the new
   board to your phone in a fraction of a second.
4. **Free plan, no card:** 500 MB database (enough for millions of games), 50,000 monthly
   active users, unlimited API calls.
5. **No lock-in.** It's standard PostgreSQL. You can move it anywhere later.

**The one catch:** free projects pause after about a week with no visitors at all. Restoring
is one click in the dashboard, and an active game never pauses.

## Database schema

```
profiles          one row per player
  id, username (unique, case-insensitive), diamonds (never below 0), xp,
  wins, losses, draws, ai_wins, last_daily, streak, ai_earned_today, coin_design

games             one row per online game (quick match or room)
  id, code (6-letter room code), player1, player2, invitee (friend challenge),
  status: waiting | active | finished | cancelled,
  board (42 numbers), moves (list of columns), turn (1/2), turn_deadline,
  timeouts (per player), winner (0 draw / 1 / 2), win_cells, end_reason,
  stake (entry fee), prize

match_queue       players currently looking for a quick match
game_messages     chat + emojis: game_id, user_id, kind (text/emoji), body (≤200 chars)
friendships       user_id → friend_id, status: pending | accepted
score_events      points earned per online game, with time (powers weekly/monthly boards)
ai_sessions       practice games vs computer (used to pay out diamonds safely)
app_config        your settings: diamond prices, rewards, daily-reward switch, XP amounts
```

## How security works

- **Row Level Security** (RLS) is on for every table. Players can only *read* what they
  should (their own games and chats, public profiles). **No player can write to any table
  directly**, except sending chat in their own game.
- All changes go through server functions (`find_match`, `make_move`, `claim_timeout`,
  `forfeit_game`, `claim_daily_reward`, `claim_ai_win`, ...). Each one checks the rules.
  Internal helpers live in a `private` schema the app can't call at all.
- Passwords are handled by Supabase Auth (securely hashed); the game never sees them.
- **Practice wins**: the computer runs on the phone (so it works offline), which means the
  server can't watch the game. Instead, the app sends the whole move list; the server replays
  it and checks it's a legal game that the player won, that it wasn't impossibly fast, that it
  hasn't been claimed already, and applies a **daily cap** (60 💎/day by default). A cheater
  could at most reach the cap, which keeps the economy safe.

## How an online game flows

1. **Quick match:** the app calls `find_match` every 2 s. The first player waits in
   `match_queue`; the second gets paired. Both pay the entry fee (10 💎) as the game starts.
2. **Moves:** `make_move(game, column)`. The server checks it's your turn, drops the coin,
   checks for five in a row or a full board, then sets the next turn's deadline (20 s).
3. **Live updates:** both phones subscribe to their game row; each change is pushed instantly.
   A backup check every 4 s covers flaky mobile connections.
4. **Timer:** when time runs out, either phone calls `claim_timeout`. The server checks the
   clock itself and plays a random move for the slow player. 3 timeouts in a row = loss.
5. **Leaving:** "Leave" calls `forfeit_game`: you lose and the opponent gets the prize.
   Closing the app works out the same way through timeouts.
6. **End:** the winner gets 20 💎, +30 XP and 3 leaderboard points; the loser +5 XP.
   A draw refunds both entry fees.

## Will it scale?

- The app itself is static files on GitHub's global network: effectively unlimited players.
- Each move is one small database call. The free Supabase plan comfortably handles hundreds
  of simultaneous games. If the game becomes very popular, Supabase's paid plan ($25/month)
  raises every limit with no code changes. You'd only do that once it's worth it.
- Indexes are in place for the hot paths (finding your games, leaderboards by time).

## Plans already prepared for

- **Coin designs:** `profiles.coin_design` and `COIN_DESIGNS` in `src/game/progress.ts`,
  with levels from XP (`level = floor(√(xp/50)) + 1`, same formula on server and app).
- **Turning off the daily reward:** one switch, see [ADMIN.md](ADMIN.md).
- **True offline nearby play** (hotspot/Bluetooth, no internet): needs native phone
  features, so it comes with the Android app. See [ANDROID.md](ANDROID.md).
