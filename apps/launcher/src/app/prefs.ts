import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";

/** Launcher preferences, kept on this device. */
export type Theme = "system" | "light" | "dark";

export interface Prefs {
  theme: Theme;
  /** Little sounds when pointing at and pressing things. */
  sound: boolean;
  /** Open games in this tab, or a new one. */
  openIn: "same" | "new";
}

const KEY = `${PLATFORM.storagePrefix}.prefs`;
const DEFAULTS: Prefs = { theme: "system", sound: true, openIn: "same" };

/** Light, dark, or whatever the device uses. */
export function applyTheme(theme: Theme): void {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0e0e0f" : "#ffffff");
}

export const loadPrefs = (): Prefs => ({ ...DEFAULTS, ...readJSON<Partial<Prefs>>(KEY, {}) });
export const savePrefs = (p: Prefs): void => void writeJSON(KEY, p);
