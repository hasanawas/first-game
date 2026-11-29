// Tells the web code whether it is running inside the Android app (Capacitor)
// or in a normal browser. Capacitor injects `window.Capacitor` into the app.
export const isNativeApp: boolean = !!(window as any).Capacitor?.isNativePlatform?.();

// Public address of the website. Inside the app the page lives at
// https://localhost, so links we share with friends must point here instead.
export const WEB_URL: string = import.meta.env.VITE_PUBLIC_URL || 'https://hasanawas.github.io/first-game/';

/** Base URL for links shared with other players (always a real web address). */
export function shareBase(): string {
  return isNativeApp ? WEB_URL : `${location.origin}${location.pathname}`;
}

/**
 * Where the "Get the Android app" button in Settings sends people.
 * For now it downloads the test APK; change it to the Play Store link once the app is published there.
 */
export const APP_DOWNLOAD_URL = 'https://github.com/hasanawas/first-game/releases/download/apk-latest/coin-clash.apk';

/** The privacy policy page (public/privacy.html), also linked from the Google Play listing. */
export const PRIVACY_URL = `${WEB_URL}privacy.html`;
