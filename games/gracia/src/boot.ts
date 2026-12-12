import { syncDeviceData } from "@joanagame/shared/sync";

/**
 * Start here: with a signed-in account, bring its saved data to this device first (a moment at
 * most), so everything is read the way you left it on any device; then start the game.
 */
// The settings (the worlds have their own cloud saves: see app/cloud.ts).
await syncDeviceData({ game: "gracia", keys: k => k === "joana.settings", late: "reload" });
await import("./main");
