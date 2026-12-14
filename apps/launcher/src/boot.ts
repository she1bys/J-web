import { PLATFORM, readJSON } from "@joanagame/shared";
import { syncDeviceData } from "@joanagame/shared/sync";

/**
 * Start here: with a signed-in account, bring its saved data to this device first (a moment at
 * most), so everything is read the way you left it on any device; then start the launcher.
 */
const P = PLATFORM.storagePrefix;
// The intro's chime (vite/intro.ts), from the start: it keeps time with the letters.
const root = document.documentElement;
if (root.classList.contains("intro") && !root.classList.contains("intro-calm")) {
  const p = readJSON<{ sound?: boolean; volume?: "low" | "medium" | "high" }>(`${P}.prefs`, {});
  if (p.sound !== false)
    void import("./components/sound").then(s => {
      s.setSoundVolume(s.VOLUMES[p.volume ?? "medium"] ?? s.VOLUMES.medium);
      return s.introChime();
    });
}
// Your picture beside the intro's greeting (when it greets you by name).
const greeting = document.querySelector("#intro .in-tag.named");
if (greeting)
  void import("@joanagame/shared/avatar").then(({ avatarImg, avatarPic }) => {
    const img = avatarImg(avatarPic(readJSON<{ avatar?: unknown } | null>(`${P}.profile`, null)?.avatar), 30, "in-face");
    img.addEventListener("load", () => img.classList.add("in"), { once: true });
    greeting.prepend(img);
  });
// Your launcher settings, "Continue playing", your avatar and your chat choices (muted, cleared, pinned).
const KEYS = new Set([`${P}.prefs`, `${P}.activity`, `${P}.avatar`, `${P}.chat`]);
await syncDeviceData({ game: "launcher", keys: k => KEYS.has(k), late: "event", delay: 250 });
await import("./main");
