# Admin guide: changing the game's settings

All the numbers live in one table so you can change them **without touching code**.
Changes take effect immediately.

**Where:** Supabase dashboard → **Table Editor** → `app_config`. Click the `value` cell
of a row to edit it, then **Save**.

## Diamonds and timer (`economy`)

```json
{
  "start_diamonds": 50,       // diamonds a new player gets
  "pvp_entry": 10,            // each player pays this to start an online game
  "pvp_prize": 20,            // the winner receives this
  "ai_reward": {"easy": 2, "medium": 4, "hard": 6},  // for beating the computer
  "ai_daily_cap": 60,         // max diamonds per day from the computer
  "turn_seconds": 20,         // old setting, now replaced by `modes` below
  "max_timeouts": 3           // timeouts in a row before you lose
}
```
(The `//` notes are just explanations; don't type them into the cell.)

## Game types and timers (`modes`)

```json
{"4": {"seconds": 0}, "5": {"seconds": 30}, "6": {"seconds": 20}, "idle_seconds": 120}
```
Seconds per move online for each game type (4, 5 or 6 in a row). `0` means no timer;
the server still ends a turn after `idle_seconds` so nobody waits forever.

## Daily login reward (`daily_reward`)

```json
{"enabled": true, "base": 5, "streak_bonus": 2, "streak_cap": 7}
```
- Day 1 gives `base` (5). Each day in a row adds `streak_bonus` (2) more, up to
  `streak_cap` extra days: day 2 = 7, day 3 = 9, ... day 8+ = 19.
- **To turn it off:** change `"enabled": true` to `"enabled": false`. Players simply stop
  seeing the reward popup. Turn it back on any time.

## XP (`xp`) and leaderboard points (`points`)

```json
{"win": 30, "draw": 10, "loss": 5, "ai": {"easy": 5, "medium": 10, "hard": 20}}
{"win": 3, "draw": 1}
```

## Other handy things

- **Give a player diamonds** (e.g. a prize): Table Editor → `profiles` → edit their `diamonds`.
- **Ban a player:** Authentication → Users → find `username@players.coinclash.game` → Ban user.
- **Reset a forgotten password:** there is no email reset (the emails are pretend).
  In SQL Editor run, with their username and a new password:
  `update auth.users set encrypted_password = extensions.crypt('newpass123', extensions.gen_salt('bf')) where email = 'name@players.coinclash.game';`

## Computer players in the online list (`bot_matches`)

The online list and Quick match also offer computer players (defined in `src/game/bots.ts`)
so there is always someone to play. Matches against them use the same entry fee and prize
as online games and are settled on the server (`supabase/migrations/003_bot_matches.sql`),
which replays every move to check the result.

```json
{"daily_paid_wins": 10}
```
- After this many wins against computer players in one day, a win just returns the entry
  fee, which stops anyone farming diamonds.

## Coin designs (`coins`)

Each coin design unlocks for free at a level, or a player can buy it earlier with diamonds.

```json
{"gold": {"level": 10, "price": 200}, "platinum": {"level": 15, "price": 350}, ...}
```
- Change `level` or `price` for any design. The app reads the new numbers when it opens.
- The look of each design is in `src/styles.css` (search for `d-gold`), and the list of
  designs is in `src/game/coins.ts`. A new design needs both, plus a row here.
