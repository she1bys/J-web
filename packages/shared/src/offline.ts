/**
 * Register the app's service worker (sw.js, made by @joanagame/shared/vite's serviceWorker()), so
 * it starts fast and plays offline. Production builds only. Safe to call after the page has loaded:
 * every app starts from boot.ts and imports main later, often after the load event has been and gone.
 */
export function registerOffline(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const go = () => void navigator.serviceWorker.register("./sw.js").catch(() => { /* offline play is a bonus */ });
  if (document.readyState === "complete") go();
  else addEventListener("load", go, { once: true });
}
