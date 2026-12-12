import { PLATFORM } from "@joanagame/shared";
import { syncDeviceData } from "@joanagame/shared/sync";

/**
 * Start here: with a signed-in account, bring its saved data to this device first (a moment at
 * most), so everything is read the way you left it on any device; then start the game.
 */
const P = PLATFORM.storagePrefix;
// Settings, stats and the game in progress.
await syncDeviceData({ game: "chess", keys: k => k.startsWith(`${P}.chess.`), late: "reload" });
await import("./main");
