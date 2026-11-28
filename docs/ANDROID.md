# Android app (later)

The game is built so the same code becomes an Android app with **Capacitor** (free).
Nothing needs rewriting. When you're ready, these are the steps (I can do them for you):

1. `npm install @capacitor/core @capacitor/cli @capacitor/android`
2. `npx cap init "Coin Clash" com.hasanawas.coinclash --web-dir dist`
3. `npm run build && npx cap add android && npx cap sync`
4. Open the `android/` folder in **Android Studio** (free) → *Build → Build APK*.

What the app version adds:
- **Vibration on every phone**, and a home-screen icon without the browser bar.
- **True nearby play without internet** (Wi-Fi hotspot / local network discovery), using a
  native plugin. The website can't do this because browsers aren't allowed to search the
  local network.
- Optionally publishing to Google Play (one-time $25 developer fee, which is the only paid
  step; you can also share the APK file directly for free).

Already in place: portrait layout, touch controls, safe-area padding for notched phones,
offline practice mode, and an app icon.
