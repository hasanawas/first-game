# Coin Clash

Drop your coins, line them up, win! A free, mobile-first two-player game for the web
and Android.

- **Three game types** (pick one on the home screen):
  - **4 · Classic:** 4 in a row on a 7 × 6 board, no timer.
  - **5 · Challenge:** 5 in a row on a 9 × 7 board, 30 seconds per move.
  - **6 · Master:** 6 in a row on a 10 × 8 board, 20 seconds per move.
  Two players take turns dropping a coin into a column. The coin falls to the lowest
  empty hole. Line up your coins across, up, or diagonally to win.
- **Start-up animation:** a gold coin rolls in and COIN CLASH appears while the game loads.
- **Home screen:** fits on one screen. A slim top bar, Clinky, the 4 / 5 / 6 game tickets, Robot / Friend / Online, and a bottom tab bar.
- **How to play:** a short animated guide followed by a two-move practice game, opens on start and after signing in, with
  a "Don't show this again" tick box. It can always be opened from the home screen.
- **Coin designs:** everyone starts with classic coins. Bubbles, Star, Heart, Candy, Silver,
  Flower, Gold, Ocean, Platinum, Galaxy and Rainbow unlock at higher levels, or can be
  bought earlier with diamonds.
- **Play vs Computer:** Easy, Medium and Hard. Works offline. Signed-in players earn diamonds.
- **Play Online:** tap PLAY and get matched with a player at your level (same game type).
  Emojis and ready-made phrases, game requests that can be accepted or turned down,
  player cards, and "Add as a friend" after every match.
- **Play Nearby:** two people on one phone, or a private room with a 6-letter code / QR code.
- **Accounts:** username + password. Diamonds, XP and levels, friends, and weekly,
  monthly and all-time leaderboards.
- **Daily reward** with a streak bonus (can be switched off at any time).
- **Sound effects, music and vibration**, each with its own on/off switch. A happy background tune plays from the first tap; the 🎵 button at the top mutes it on any screen.

## Cost: $0

| Piece | Service | Free? |
|---|---|---|
| Website hosting | GitHub Pages | Yes, for public repos |
| Building & testing | GitHub Actions | Yes, for public repos |
| Accounts, database, live updates | Supabase (free plan) | Yes, no card needed |
| Sounds & music | Generated in code | No files to buy |

## Quick start (on your computer)

You need [Node.js](https://nodejs.org) 20 or newer installed.

```bash
npm install      # download the tools (once)
npm run dev      # start the game at http://localhost:5173
```

Open the address it prints. Practice mode and same-phone play work straight away.
Online features need the free Supabase setup in **[docs/SETUP.md](docs/SETUP.md)**.

To try it on your phone while developing: run `npm run dev -- --host`, then open the
"Network" address it prints on a phone that's on the same Wi-Fi.

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the game locally with instant reload |
| `npm test` | Check the game rules and computer player |
| `bash supabase/tests/run.sh` | Check the database rules (needs Postgres installed) |
| `npm run build` | Make the final website in `dist/` |
| `npm run preview` | Look at the final website locally |

## Documents

- **[docs/SETUP.md](docs/SETUP.md)**: step by step, from zero to the game live on the internet.
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**: how it's built, the database, and why.
- **[docs/ADMIN.md](docs/ADMIN.md)**: changing diamond prices, turning off the daily reward, etc.
- **[docs/ANDROID.md](docs/ANDROID.md)**: install the Android test app on your phone, and how it is built.

## Project layout

```
src/game/        Game rules, computer player, XP/levels (no screen code)
src/ui/          Screens, board drawing, menus
src/net/api.ts   Everything that talks to the online server
src/audio.ts     Sound effects, music, vibration
supabase/        Database setup (migrations) and database tests
tests/           Automatic tests for the rules and computer player
public/          Icons, app manifest, offline support
```
