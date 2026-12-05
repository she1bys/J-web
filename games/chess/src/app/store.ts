import { PLATFORM, readJSON, removeKey, writeJSON } from "@joanagame/shared";
import type { Level } from "../core/ai";
import type { Mode } from "../game/Game";

/** Everything Midnight Chess keeps on this device. */

const key = (k: string) => `${PLATFORM.storagePrefix}.chess.${k}`;

/** Which colour you play against the computer. */
export type ColorChoice = "white" | "black" | "random";

export interface Settings {
  sound: boolean;
  level: Level;
  color: ColorChoice;
  /** Two players: turn the board to face whoever is to move. */
  turnBoard: boolean;
}

const DEFAULTS: Settings = { sound: true, level: "normal", color: "white", turnBoard: true };

export function loadSettings(): Settings {
  const s = readJSON<Partial<Settings>>(key("settings"), {});
  return { ...DEFAULTS, ...(s && typeof s === "object" ? s : {}) };
}

export const saveSettings = (s: Settings): void => void writeJSON(key("settings"), s);

export interface SavedGame {
  mode: Mode;
  names: [string, string];
  fen: string;
  moves: string[];
  at: number;
}

export function loadGame(): SavedGame | null {
  const g = readJSON<SavedGame | null>(key("game"), null);
  return g && g.mode && typeof g.fen === "string" && Array.isArray(g.moves) && Array.isArray(g.names) ? g : null;
}

export const saveGame = (g: SavedGame): void => void writeJSON(key("game"), g);
export const clearGame = (): void => removeKey(key("game"));

export interface Record { played: number; won: number; drawn: number }
export type Stats = { [L in Level]: Record };

export function loadStats(): Stats {
  const blank = (): Record => ({ played: 0, won: 0, drawn: 0 });
  const s = readJSON<Partial<Stats>>(key("stats"), {});
  return { easy: { ...blank(), ...s.easy }, normal: { ...blank(), ...s.normal }, hard: { ...blank(), ...s.hard } };
}

export function addResult(level: Level, result: "won" | "lost" | "drawn"): Stats {
  const s = loadStats();
  s[level].played++;
  if (result === "won") s[level].won++;
  if (result === "drawn") s[level].drawn++;
  writeJSON(key("stats"), s);
  return s;
}
