import { registerOffline } from "@joanagame/shared/offline";

/** Register the service worker (production builds only), so the game works offline. */
export function enableOffline(): void {
  // (works after the load event too: main is imported by boot.ts, often once it has fired)
  registerOffline();
}

/**
 * Ask the browser to keep this site's data (saved worlds) even when space is low.
 * Browsers grant it more readily once the site is installed or used often. Call from a tap.
 */
export function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    /* not supported */
  }
}
