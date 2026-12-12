import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";

/** Launcher preferences, kept on this device. */
export interface Prefs {
  /** Little sounds when pointing at and pressing things. */
  sound: boolean;
  /** Relaxing music behind the dashboard (only while sounds are on too). */
  music: boolean;
  /** Open games in this tab, or a new one. */
  openIn: "same" | "new";
}

const KEY = `${PLATFORM.storagePrefix}.prefs`;
const DEFAULTS: Prefs = { sound: true, music: true, openIn: "same" };

export function loadPrefs(): Prefs {
  const saved = readJSON<Partial<Prefs>>(KEY, {});
  return { sound: saved.sound ?? DEFAULTS.sound, music: saved.music ?? DEFAULTS.music, openIn: saved.openIn ?? DEFAULTS.openIn };
}
export const savePrefs = (p: Prefs): void => void writeJSON(KEY, p);
