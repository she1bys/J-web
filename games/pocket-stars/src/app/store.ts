import { PLATFORM, readJSON, removeKey, writeJSON } from "@joanagame/shared";
import type { Level } from "../core/ai";
import type { Graphics } from "../game/quality";
import type { Ball } from "../core/physics";
import type { RulesState } from "../core/rules";

/** Everything Pocket Stars keeps on this device. */

const key = (k: string) => `${PLATFORM.storagePrefix}.pocket-stars.${k}`;

export const CLOTHS = [
  { id: "teal", name: "Teal", cloth: "#0d7468", dark: "#095449" },
  { id: "blue", name: "Blue", cloth: "#1d58b0", dark: "#163f80" },
  { id: "plum", name: "Plum", cloth: "#5e3796", dark: "#43266d" },
  { id: "rose", name: "Rose", cloth: "#a8345f", dark: "#7a2544" },
  { id: "graphite", name: "Graphite", cloth: "#3b4048", dark: "#2a2e34" },
] as const;

export const CUES = [
  { id: "maple", name: "Maple", shaft: "#e9d3a8", butt: "#1b1b1b", band: "#ffffff" },
  { id: "pink", name: "Pink", shaft: "#f1dcc0", butt: "#ff5fa2", band: "#000000" },
  { id: "mint", name: "Mint", shaft: "#ecdcbf", butt: "#3ccf9a", band: "#000000" },
  { id: "night", name: "Night", shaft: "#d9c7a5", butt: "#23345e", band: "#ffd24a" },
] as const;

export type Guide = "long" | "short";
/** The camera: straight down over the table, or a player's eye behind the cue ball. */
export type Camera = "top" | "player";

export interface Settings {
  cloth: string;
  cue: string;
  sound: boolean;
  guide: Guide;
  level: Level;
  /** The last bet made against the computer. */
  bet: number;
  camera: Camera;
  /** Hide what the computer says in chat. */
  muteChat: boolean;
  /** How sharp the table is drawn (`src/game/quality.ts`). */
  graphics: Graphics;
}

const DEFAULTS: Settings = { cloth: "teal", cue: "maple", sound: true, guide: "long", level: "normal", camera: "top", bet: 10, muteChat: false, graphics: "sharp" };

export function loadSettings(): Settings {
  const s = readJSON<Partial<Settings>>(key("settings"), {});
  return { ...DEFAULTS, ...(s && typeof s === "object" ? s : {}) };
}

export const saveSettings = (s: Settings): void => void writeJSON(key("settings"), s);

export const clothOf = (id: string) => CLOTHS.find(c => c.id === id) ?? CLOTHS[0];
export const cueOf = (id: string) => CUES.find(c => c.id === id) ?? CUES[0];

/** Who's playing: against the computer at a level, or two people on one device. */
export type Mode = { kind: "cpu"; level: Level } | { kind: "local" };

export interface SavedMatch {
  mode: Mode;
  names: [string, string];
  balls: Ball[];
  rules: RulesState;
  shots: number;
  at: number;
  /** Money already taken from the wallet for this game; a win pays back double. */
  bet?: number;
}

export function loadMatch(): SavedMatch | null {
  const m = readJSON<SavedMatch | null>(key("match"), null);
  return m && Array.isArray(m.balls) && m.balls.length === 16 && m.rules && m.rules.winner === null ? m : null;
}

export const saveMatch = (m: SavedMatch): void => void writeJSON(key("match"), m);
export const clearMatch = (): void => removeKey(key("match"));

export interface Record { played: number; won: number }
export type Stats = { [L in Level]: Record };

export function loadStats(): Stats {
  const blank = (): Record => ({ played: 0, won: 0 });
  const s = readJSON<Partial<Stats>>(key("stats"), {});
  return { easy: { ...blank(), ...s.easy }, normal: { ...blank(), ...s.normal }, hard: { ...blank(), ...s.hard } };
}

export function addResult(level: Level, won: boolean): Stats {
  const s = loadStats();
  s[level].played++;
  if (won) s[level].won++;
  writeJSON(key("stats"), s);
  return s;
}
