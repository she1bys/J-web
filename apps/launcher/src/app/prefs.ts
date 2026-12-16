import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";
import { inAndroidApp, inDesktopApp } from "../components/desktopApp";

/** Launcher preferences, kept on this device. */
export interface Prefs {
  /** Little sounds when pointing at and pressing things. */
  sound: boolean;
  /** How loud those sounds are. */
  volume: "low" | "medium" | "high";
  /** Open games in this tab, or a new one. */
  openIn: "same" | "new";
  /** Page slides, tiles arriving, the light sweeping a tile: as the device asks, or kept to a minimum. */
  motion: "auto" | "less";
  /** The lights and ribbons drifting behind every page, or holding still. */
  background: "moving" | "still";
  /** The scene behind every page. */
  theme: Theme;
  /** Which buttons the hints show: the pad you're holding, or always one kind. */
  buttons: "auto" | "xbox" | "ps";
  /** The strip of controller hints at the foot of the page (and the legend on Home). */
  hints: boolean;
  /** The clock in the top bar: as this device writes the time, or always 12- or 24-hour. */
  clock: "auto" | "12" | "24";
  /** Pop-ups when a friend comes online, starts a game or wins a trophy. */
  friendPops: boolean;
  /** Seasonal touches behind the pages: a little snow from December into the new year. */
  seasonal: boolean;
}

/** The scenes to choose from, and what they're called. */
export const THEMES = [
  ["ribbons", "Ribbons"],
  ["meadow", "Meadow"],
  ["sky", "Sky"],
  ["dusk", "Dusk"],
  ["orbs", "Orbs"],
  ["silver", "Silver"],
  ["mint", "Mint"],
  ["sunrise", "Sunrise"],
  ["blossom", "Blossom"],
  ["ocean", "Ocean"],
  ["lavender", "Lavender"],
  ["aurora", "Aurora"],
] as const;
export type Theme = (typeof THEMES)[number][0];

const KEY = `${PLATFORM.storagePrefix}.prefs`;
export const DEFAULT_PREFS: Prefs = { sound: true, volume: "medium", openIn: "same", motion: "auto", background: "moving", theme: "ribbons", buttons: "auto", hints: true, clock: "auto", friendPops: true, seasonal: true };

const pick = <T>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

export function loadPrefs(): Prefs {
  const s = readJSON<Partial<Prefs>>(KEY, {});
  const d = DEFAULT_PREFS;
  return {
    sound: typeof s.sound === "boolean" ? s.sound : d.sound,
    volume: pick(s.volume, ["low", "medium", "high"] as const, d.volume),
    // (in the Windows app, games open in its window: a new tab there would be a window of its own)
    openIn: inDesktopApp() || inAndroidApp() ? "same" : pick(s.openIn, ["same", "new"] as const, d.openIn),
    motion: pick(s.motion, ["auto", "less"] as const, d.motion),
    background: pick(s.background, ["moving", "still"] as const, d.background),
    theme: pick(s.theme, THEMES.map(t => t[0]), d.theme),
    buttons: pick(s.buttons, ["auto", "xbox", "ps"] as const, d.buttons),
    hints: typeof s.hints === "boolean" ? s.hints : d.hints,
    clock: pick(s.clock, ["auto", "12", "24"] as const, d.clock),
    friendPops: typeof s.friendPops === "boolean" ? s.friendPops : d.friendPops,
    seasonal: typeof s.seasonal === "boolean" ? s.seasonal : d.seasonal,
  };
}
export const savePrefs = (p: Prefs): void => void writeJSON(KEY, p);

/** Winter on the dashboard: 1 December to 6 January. */
export function isWinter(d = new Date()): boolean {
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
}
