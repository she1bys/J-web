import { syncDeviceData } from "@joanagame/shared/sync";

/**
 * Start here: with a signed-in account, bring its saved data to this device first (a moment at
 * most), so everything is read the way you left it on any device; then start the game.
 */
// Settings, controls, your car and the music choices (not the graphics tier Auto picked for this device).
const DEVICE_ONLY = new Set(["carball.auto.v3", "carball.autoTier"]);
await syncDeviceData({ game: "kickoff", keys: k => (k.startsWith("carball.") && !DEVICE_ONLY.has(k)) || k.startsWith("kickoff.music."), late: "reload" });
await import("./main");
// plays offline once opened (sw.js keeps the songs and models as they're first used)
void import("@joanagame/shared/offline").then(m => m.registerOffline(), () => {});
// Friends see which game you're in, and their messages pop up over the game.
void import("@joanagame/shared/social").then(m => m.startPresence("kickoff"), () => {});
void import("@joanagame/shared/messageBanner").then(m => m.showMessageBanners(), () => {});
// the party's voice, while you're in one (top right: the touch stick has the bottom left)
void import("@joanagame/shared/partyBar").then(m => m.showPartyBar({ playing: "kickoff", corner: "top-right" }), () => {});
// the console's guide over the game: Home, or hold the controller's View button
void import("@joanagame/shared/guide").then(m => m.startSystemGuide({ game: "kickoff", launcherUrl: new URL("../../", location.href).href }), () => {});
