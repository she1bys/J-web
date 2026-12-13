import { PLATFORM } from "@joanagame/shared";
import { syncDeviceData } from "@joanagame/shared/sync";

/**
 * Start here: with a signed-in account, bring its saved data to this device first (a moment at
 * most), so everything is read the way you left it on any device; then start the launcher.
 */
const P = PLATFORM.storagePrefix;
// Your launcher settings, "Continue playing", your avatar and your chat choices (muted, cleared, pinned).
const KEYS = new Set([`${P}.prefs`, `${P}.activity`, `${P}.avatar`, `${P}.chat`]);
await syncDeviceData({ game: "launcher", keys: k => KEYS.has(k), late: "event", delay: 250 });
await import("./main");
