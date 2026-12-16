# Putting Coin Clash on Google Play (step by step, from zero)

This guide assumes you have never published an app before. Do the parts in order.
The only cost is Google's **one-time US $25** developer fee. Everything else is free.

**How long it takes:** about 1 hour of clicking, plus waiting: identity check (1 to 3 days),
a **14-day closed test with at least 12 testers** (required for new personal accounts), then
Google's review (usually 1 to 7 days). Plan on about 3 weeks in total.

**Words you'll see**

| Word | What it means |
| --- | --- |
| Play Console | Google's website where you manage your app: play.google.com/console |
| App bundle (.aab) | The file you upload to Google Play. GitHub builds it for you. |
| Upload key | Your private "signature" that proves an upload came from you. Already made for you. |
| Track | A group of people who get a version: *internal*, *closed testing*, *open testing*, *production* (everyone). |
| Package name | The app's permanent ID: `io.github.hasanawas.coinclash`. It can never change. |

---

## Part 1: Things to have ready (5 minutes)

1. A **Google account** (Gmail). You can use your own, or make a new one just for the game.
2. A **debit or credit card** for the $25 fee.
3. A **government photo ID** (passport, driving licence or national ID card) for the identity check.
4. An **Android phone** (Google checks that the developer owns one).
5. A **public contact email** that will be shown on the store page. A new free Gmail such as
   `coinclash.game@gmail.com` keeps your personal email private.

---

## Part 2: Make your Google Play developer account (15 minutes + 1 to 3 days)

1. Open **https://play.google.com/console/signup** and sign in with your Google account.
2. Choose **Yourself** (a personal account). Choose *An organisation* only if you have a registered company.
3. Fill in your **developer name** (shown on the store, for example "Coin Clash Games"), your
   legal name and address, and your contact email and phone. Google sends codes to check them.
4. Answer the short questions about your experience (any answer is fine).
5. Pay the **$25** fee.
6. Upload your **ID** when asked and wait for the email saying you're verified (usually 1 to 3 days).
7. Install the **Google Play Console** app on your Android phone and sign in, if the Console asks
   you to verify your device.

---

## Part 3: Put your upload key into GitHub (5 minutes, only once)

Your private upload key is already made. It's in the project files, in the folder
**google-play/SECRET-upload-key**. GitHub needs it to sign the app.

1. Open **https://github.com/hasanawas/first-game/settings/secrets/actions**
2. Click **New repository secret**.
   - Name: `RELEASE_KEYSTORE_BASE64`
   - Secret: open `RELEASE_KEYSTORE_BASE64.txt`, copy **all** of the text, paste it.
   - Click **Add secret**.
3. Click **New repository secret** again.
   - Name: `RELEASE_KEYSTORE_PASSWORD`
   - Secret: copy the text from `RELEASE_KEYSTORE_PASSWORD.txt`.
   - Click **Add secret**.
4. **Make a backup:** download `coin-clash-upload.keystore` and `RELEASE_KEYSTORE_PASSWORD.txt`
   and keep them somewhere private and safe (for example a private Google Drive folder).
   Never share them or put them in the code. (If the key is ever lost, Google Play support
   can reset it, but it takes a few days.)
5. After the backup, delete the **SECRET-upload-key** folder from the project files.

## Part 4: Switch on account deletion in Supabase (2 minutes, only once)

Google requires that players can delete their account. The game now has a **Delete my
account** link at the bottom of Settings. To make it work:

1. Open your project on **https://supabase.com/dashboard** → **SQL Editor** → **New query**.
2. Paste everything from `supabase/migrations/009_delete_account.sql` (also in the project
   files as `coin-clash-sql/009_delete_account.sql`) and click **Run**.

## Part 5: Build the app bundle (5 minutes)

1. Open **https://github.com/hasanawas/first-game/actions/workflows/play.yml**
2. Click **Run workflow** → **Run workflow** (green button).
3. Wait about 5 minutes until it shows a green tick. Click the run, scroll down to
   **Artifacts**, and download **coin-clash-aab-…**. It's a zip: unzip it to get
   **coin-clash.aab**.

(After this, GitHub builds a new bundle by itself every time a change is merged.)

---

## Part 6: Create the app in Play Console (5 minutes)

1. Open **https://play.google.com/console** → **Create app**.
2. App name: **Coin Clash**. Default language: **English (United States)** (or United Kingdom).
3. App or game: **Game**. Free or paid: **Free**.
4. Tick the two declarations (Developer Program Policies and US export laws) → **Create app**.

## Part 7: Fill in "App content" (30 minutes)

In the left menu open **Policy and programs → App content** (or follow the **Dashboard**
checklist). Fill in each card:

**Privacy policy**
- URL: `https://hasanawas.github.io/first-game/privacy.html`

**App access**
- Choose **All or some functionality is restricted**, then **Add instructions**:
  - Name: `Online play`
  - Username: a test player you create in the game (for example `playreview`)
  - Password: its password
  - Note: `Playing vs the robot and with a friend needs no account. Online play needs this login.`

**Ads**
- **No, my app does not contain ads.**

**Content rating**
- Email: your contact email. Category: **Game** (or "All other app types" if Game isn't listed).
- Violence, fear, sexuality, language, drugs, gambling: answer **No** to all.
- "Can users interact or exchange content?": **Yes**. Add that chat is limited to preset
  emojis and phrases.
- "Does the app share the user's location?": **No**.
- "Digital purchases?": **No** (diamonds are earned in the game, never bought with money).
- Expected result: **Everyone / PEGI 3**.

**Target audience and content**
- Age groups: tick the ages you're aiming for. Because children play Coin Clash, tick
  **6 to 8, 9 to 12, 13 to 15, 16 to 17, and 18+** (skip "5 and under" unless you mean it).
- Because you include children, Google applies its **Families policy**. Coin Clash already
  fits it: no ads, no real-money purchases, no personal details asked, chat limited to
  presets, and the privacy policy covers children.
- "Could your store listing unintentionally appeal to children?" won't be asked once you
  include child ages.
- If asked about "Teacher Approved", you can say **no** for now.

**News app**: No. **COVID-19 app**: No. **Government app**: No. **Financial features**: none.
**Health**: none.

**Advertising ID**
- "Does your app use advertising ID?": **No**.

**Data safety** (what the game collects)
- Does your app collect or share any of the required user data types? **Yes**
- Is all user data encrypted in transit? **Yes**
- Account creation: **Username and password**
- Delete account URL: `https://hasanawas.github.io/first-game/privacy.html#delete`
- Can users ask for some data to be deleted without deleting the account? **No**
- Data types to tick, each one **Collected**, **not shared**, **not processed ephemerally**,
  **optional** (people can play without an account), purpose **App functionality** (and
  **Account management** for the user ID):
  - **Personal info → User IDs** (the player name)
  - **Messages → Other in-app messages** (the emojis and preset phrases)
  - **App activity → Other actions** (game moves, wins, levels, friends)
- Leave everything else unticked. Preview the summary, then **Submit**.

## Part 8: Store listing (15 minutes)

Open **Grow users → Store presence → Main store listing**. Everything is ready in the project
files folder **google-play**:

- Text: copy from `google-play/store-listing.md` (name, short and full description).
- App icon: `app-icon-512.png`
- Feature graphic: `feature-graphic-1024x500.png`
- Phone screenshots: the 4 files in `google-play/screenshots`
- Then **Store settings**: category **Game → Board**, your contact email, website
  `https://hasanawas.github.io/first-game/`.

Click **Save**.

---

## Part 9: Closed test with 12 testers for 14 days (required for new personal accounts)

1. **Find 12 or more testers** with Android phones: family, friends, classmates. You need
   their Gmail addresses. They must stay in the test for **14 days in a row**.
2. Play Console → **Test and release → Testing → Closed testing** → **Create track**
   (or use the ready-made "Closed testing - Alpha" track) → **Manage track**.
3. **Testers** tab → **Create email list**, name it "Friends", paste the Gmail addresses
   (one per line or comma separated) → **Save**. Tick the list. Add a feedback email.
4. **Releases** tab → **Create new release**.
   - If asked about **Play App Signing**, keep **Use Google-generated key** (recommended)
     and continue. Google keeps the final signing key safe for you.
   - Upload **coin-clash.aab** (from Part 5).
   - Release name fills itself in. Release notes: copy from `store-listing.md`.
   - **Next** → **Save** → **Send for review** (on the Publishing overview page).
5. When it's approved (often 1 to 3 days), go back to the **Testers** tab and copy the
   **join link**. Send it to your testers. Each tester:
   - opens the link on their Android phone (signed in with the Gmail you added),
   - taps **Become a tester**,
   - then taps **Download it on Google Play** and installs Coin Clash.
6. Ask testers to open the game now and then over the 14 days. Fix anything they report.
   (New versions can be sent to them with one click: see Part 11.)

## Part 10: Apply for production and go live

1. After 14 days with 12+ testers, the **Dashboard** shows **Apply for production**.
   Answer the questions honestly (how you found testers, what feedback you got, what you
   changed). Google replies in about 7 days.
2. When approved: **Test and release → Production** → **Create new release** → **Add from
   library** (pick the latest bundle) → **Next** → **Save** → **Send for review**.
3. After review the app is live at:
   **https://play.google.com/store/apps/details?id=io.github.hasanawas.coinclash**
4. Tell me when it's live, and I'll switch the website's **Get the Android app** button to
   the Play Store link.

---

## Part 11: One-click upload to your closed test

GitHub builds a new app bundle (`coin-clash-aab-<number>`) every time a change is merged.
The **Send to Google Play closed test** workflow takes the newest one, unzips it and uploads
it to your closed test, so your testers get the update. You run it by hand, when you choose.

**One-time setup (about 20 minutes)**

1. Open **https://console.cloud.google.com** (same Google account as Play Console). Accept
   the terms if asked. Click the project picker at the top → **New project** → name
   `coin-clash` → **Create**. Make sure `coin-clash` is selected at the top.
2. In the top search bar type **Google Play Android Developer API** → open it → **Enable**.
3. Menu (☰) → **IAM & Admin → Service accounts** → **+ Create service account**.
   Name: `github-play-upload` → **Create and continue** → skip "Grant access" →
   **Continue** → **Done**.
4. Click the new service account → **Keys** tab → **Add key → Create new key → JSON →
   Create**. A `.json` file downloads. Keep it private, like a password.
   (If it says key creation is disabled by an organisation policy, tell Claude.)
5. On the **Details** tab copy its **Email**
   (like `github-play-upload@coin-clash-123456.iam.gserviceaccount.com`).
6. Play Console → left menu **Users and permissions** (from the All apps home) →
   **Invite new users** → paste that email → **App permissions** tab → **Add app** →
   tick **Coin Clash** → **Apply** → tick **Release apps to testing tracks** →
   **Apply** → **Invite user** → **Send invitation**. (No email needs accepting.)
7. GitHub → **https://github.com/hasanawas/first-game/settings/secrets/actions** →
   **New repository secret** → Name `PLAY_SERVICE_ACCOUNT_JSON` → open the `.json` file
   with Notepad, copy **everything** and paste → **Add secret**. Then delete the `.json` file.

New permissions can take up to a day to start working.

**Each time you want to send a build to testers**

1. Open **https://github.com/hasanawas/first-game/actions/workflows/play-upload.yml**
2. **Run workflow** → keep the track `CoinClash Closed Testing` → optionally type what's new →
   **Run workflow**.
3. Wait for the green tick (about 1 minute). Testers get the update within a few hours.

To make a fresh build first, run **Actions → Google Play release → Run workflow**, wait for
its green tick, then run the upload. The upload always picks the newest build.

---

## Good to know

- **Version numbers** go up by themselves (`1.0.<build number>`). Google needs a bigger
  number for each upload, which GitHub handles.
- **The test APK** (the GitHub download link) keeps working. Because it's signed with a
  different key, uninstall it before installing the Play Store version on the same phone.
- **Updates** to the website (GitHub Pages) still happen instantly. App users get new
  versions through Google Play.
- **Rejections** happen to most first apps. Google's email says what to fix. Send me the
  email and I'll fix it.
