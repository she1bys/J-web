import { addPlayTime, showMessageBanners, showPartyBar, startPresence } from "@joanagame/shared";
import { startSystemGuide } from "@joanagame/shared/guide";

/** The tuckzed launcher this game lives in (two folders up: /games/pocket-stars/ → /). */
export const launcherUrl = (): string => (import.meta.env.DEV ? "http://localhost:5173/" : new URL("../../", location.href).href);

/** Counts time spent actually playing (not paused, not in another tab) for the player's profile. */
export class PlayClock {
  private since = 0;
  private timer = 0;
  private hidden = false;

  constructor(private readonly game: string) {
    // Friends see which game you're in, and their messages pop up over the game.
    startPresence(game);
    showMessageBanners({ launcherUrl: launcherUrl() });
    showPartyBar({ playing: game });
    // the console's guide over the game: Home, or hold the controller's View button
    startSystemGuide({ game, launcherUrl: launcherUrl() });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && this.since) {
        this.stop();
        this.hidden = true;
      } else if (document.visibilityState === "visible" && this.hidden) {
        this.hidden = false;
        this.start();
      }
    });
  }

  /** Start counting; `newSession` when a game has just started. */
  start(newSession = false): void {
    if (newSession) void addPlayTime(this.game, 0, true);
    if (this.since) return;
    this.since = performance.now();
    this.timer = window.setInterval(() => this.flush(), 60_000);
  }

  stop(): void {
    this.hidden = false;
    this.flush();
    this.since = 0;
    clearInterval(this.timer);
  }

  private flush(): void {
    if (!this.since) return;
    const now = performance.now();
    const seconds = (now - this.since) / 1000;
    this.since = now;
    if (seconds >= 1) void addPlayTime(this.game, seconds);
  }
}
