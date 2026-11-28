# Setup guide: from zero to live

This guide takes about **20 minutes**. Steps marked **👉 You** need your hands
(clicking in a website); everything else is already done in the code.

---

## Part 1: Put the website online (GitHub Pages)

1. **👉 You:** Merge the pull request with the game code into `main`.
2. **👉 You:** Make sure the repository is **public** (GitHub Pages is free for public repos).
   *Settings → General → Danger Zone → Change visibility.*
3. **👉 You:** Turn on Pages:
   *Settings → Pages → Build and deployment → Source:* choose **GitHub Actions**.
4. Go to the **Actions** tab. The "Test and deploy" job runs by itself after each merge.
   When it's green, your game is live at:

   **https://hasanawas.github.io/first-game/**

   If it ran before you turned on Pages, open the job and press **Re-run all jobs**.

At this point practice mode and same-phone play work for everyone. Online features
show "not switched on yet" until Part 2.

---

## Part 2: Turn on online play (Supabase, free)

Supabase gives us accounts, the database and live updates. The free plan needs no card.

### 2.1 Create the project
1. **👉 You:** Go to <https://supabase.com>, click **Start your project**, sign in with GitHub.
2. **👉 You:** **New project**. Name: `coin-clash`. Make up a strong database password and
   save it in a password manager. Region: closest to most of your players. Plan: **Free**.
3. Wait ~2 minutes while it starts.

### 2.2 Create the tables and game rules
1. **👉 You:** In the left menu open **SQL Editor → New query**.
2. Open the file [`supabase/migrations/001_init.sql`](../supabase/migrations/001_init.sql)
   from this repository, copy **all** of it, paste it in, press **Run**.
   You should see "Success. No rows returned".
3. Do the same for every other file in `supabase/migrations/`, in number order
   (`002_safe_chat.sql`, ...). Each one only needs to be run once.

### 2.3 Allow sign-in with username + password
Players sign in with a username. Behind the scenes the game turns it into a private
pretend email (`name@players.coinclash.game`), so Supabase must not try to email it.

1. **👉 You:** **Authentication → Sign In / Providers → Email**:
   - **Enable Email provider:** on
   - **Confirm email:** **off** ← important
   - Press **Save**.

### 2.4 Copy the two connection values
1. **👉 You:** **Project Settings → API** (or the **Connect** button at the top). Copy:
   - **Project URL** (looks like `https://abcdxyz.supabase.co`)
   - **anon public** key (a long text starting with `eyJ...`, or `sb_publishable_...`)

   Both are *meant* to be public: the database rules from step 2.2 protect the data.
   **Never** copy the `service_role` / secret key anywhere.

2. **👉 You:** In GitHub: *Settings → Secrets and variables → Actions → **Variables** tab →
   New repository variable*. Add two:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon public key
3. **👉 You:** *Actions → Test and deploy → Run workflow*. When it's green, online play is live.

### 2.5 Try it
Open the game on two phones (or a phone and a computer), create two accounts, and press
**Play Online → Quick match** on both.

---

## Part 3: Running it on your own computer

1. Install **Node.js 20+** from <https://nodejs.org> (the "LTS" button).
2. Install **Git** from <https://git-scm.com> and download the code:
   ```bash
   git clone https://github.com/hasanawas/first-game.git
   cd first-game
   npm install
   ```
3. (Optional, for online features) copy `.env.example` to `.env.local` and paste the two
   values from step 2.4.
4. Start it: `npm run dev`, then open <http://localhost:5173>.

## Part 4: Testing

- `npm test`: checks the rules (wins in every direction, full columns) and that the computer
  player picks legal moves, takes wins, blocks, and that Hard beats Easy.
- `bash supabase/tests/run.sh`: checks the server rules on a throwaway database: entry
  fees, prizes, turn order, timeouts, leaving early, chat privacy, daily reward, friends,
  and that players can't give themselves diamonds. Needs PostgreSQL installed
  (on Linux run it as the `postgres` user).
- Both run automatically on GitHub for every pull request.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Online is not switched on yet" | Variables from step 2.4 missing, or the workflow wasn't re-run. |
| "Account created, but sign-in failed" | Turn **Confirm email** off (step 2.3). |
| Online stopped working after a quiet week | Free Supabase projects pause after ~7 days with no visitors. Open the Supabase dashboard and press **Restore project**. Once people play daily this doesn't happen. |
| Page is blank on GitHub Pages | Pages source must be **GitHub Actions** (Part 1, step 3). |
| No vibration on iPhone | Apple doesn't allow vibration from websites. It will work in the Android app. |
