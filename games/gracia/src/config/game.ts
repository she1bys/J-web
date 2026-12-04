/**
 * Project-wide identity. `title` is shown only on the main menu (title screen).
 */
export const GAME = {
  title: "GRACIA",
  credits: ["3D engine: three.js", "Pixel font: Silkscreen", "by Jason Kottke"],
  /**
   * Prefix for everything saved in the browser. Kept from the first version of the game:
   * changing it would make existing saved worlds and settings disappear.
   */
  storagePrefix: "joana",
  /** Seconds in one day-and-night cycle. */
  daySeconds: 600,
  /**
   * The multiplayer server players use unless they type another one (see docs/MULTIPLAYER.md),
   * e.g. "gracia-server.yourname.workers.dev". Empty: players enter it themselves.
   */
  multiplayerServer: "",
} as const;
