# Android app

The same game code is wrapped into an Android app with **Capacitor** (free). The Android
project lives in the `android/` folder, and GitHub builds the APK for you on every change.
You don't need Android Studio or anything installed on your computer.

## Install the test app on your phone

1. On your Android phone, open this link in Chrome:
   **https://github.com/hasanawas/first-game/releases/download/apk-latest/coin-clash.apk**
   (or open the [Latest test APK](https://github.com/hasanawas/first-game/releases/tag/apk-latest)
   release page and tap `coin-clash.apk`).
2. When the download finishes, tap **Open**. If Chrome warns that the file might be
   harmful, tap **Download anyway**: it's your own app, it's just not from the Play Store.
3. Android asks to allow installs from this source: tap **Settings**, switch on
   **Allow from this source**, then go back and tap **Install**.
   (On some phones: *Settings → Apps → Special app access → Install unknown apps → Chrome*.)
4. If Play Protect shows "Unrecognised app", tap **More details → Install anyway**.
5. Open **Coin Clash** from your home screen.

**Updating:** download the link again and install. It replaces the old version and keeps
your login. (If you ever see "App not installed", uninstall Coin Clash first, then install.)

## How the APK is built

`.github/workflows/android.yml` runs on GitHub's free servers:

- On every push to `main`, or when you press **Actions → Android APK → Run workflow**, it
  builds the APK and publishes it as the **Latest test APK** release (the link above).
- On a pull request, the APK is attached to the run under **Artifacts** (a zip file;
  you must be signed in to GitHub to download it).

The online features use the same Supabase settings as the website
(`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` repository variables).

Test builds are signed with a test key kept in the repo (`android/app/test-signing.keystore`),
so each new build can update the previous one. The Google Play version is signed with a
private upload key instead (kept in GitHub secrets): see [GOOGLE_PLAY.md](GOOGLE_PLAY.md).

## Building it yourself (optional)

Needs Node 22, Java 21 and Android Studio (all free).

```bash
npm run android:sync   # build the game and copy it into android/
npm run android:open   # open in Android Studio, then Build → Build APK(s)
```

## What the app adds over the website

- Home-screen icon and full-screen play without the browser bar.
- Vibration works on every phone.
- **Later:** true nearby play without internet (Wi-Fi hotspot / local network discovery),
  using a native plugin. The website can't do this because browsers aren't allowed to
  search the local network.
- **Google Play:** see [GOOGLE_PLAY.md](GOOGLE_PLAY.md) (one-time $25 developer fee, which is
  the only paid step; sharing the APK file directly stays free).
