import { PLATFORM } from "@joanagame/shared";
import { syncDeviceData } from "@joanagame/shared/sync";

/**
 * Start here: with a signed-in account, bring its saved data to this device first (a moment at
 * most), so everything is read the way you left it on any device; then start the game.
 */
const P = PLATFORM.storagePrefix;
// Progress, wallet, shop, achievements, missions, stats, highlights and settings.
await syncDeviceData({ game: "pocket-stars", keys: k => k.startsWith(`${P}.pocket-stars.`), late: "reload" });
await import("./main");
