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
  /** The game last picked for a match: 8-ball or 9-ball. */
  rack: Rack;
  /** Practice: move the cue ball before every shot. */
  freeCue: boolean;
}

const DEFAULTS: Settings = { cloth: "teal", cue: "maple", sound: true, guide: "long", level: "normal", camera: "top", bet: 10, muteChat: false, graphics: "sharp", rack: "eight", freeCue: false };

export function loadSettings(): Settings {
  const s = readJSON<Partial<Settings>>(key("settings"), {});
  return { ...DEFAULTS, ...(s && typeof s === "object" ? s : {}) };
}

export const saveSettings = (s: Settings): void => void writeJSON(key("settings"), s);

export const clothOf = (id: string) => CLOTHS.find(c => c.id === id) ?? CLOTHS[0];
export const cueOf = (id: string) => CUES.find(c => c.id === id) ?? CUES[0];

/** Which game two players play. */
export type Rack = "eight" | "nine";

/**
 * Who's playing and what: against the computer at a level, two people on one device, practice
 * on your own, or a challenge (by its number in `core/challenges.ts`).
 */
export type Mode =
  | { kind: "cpu"; level: Level; game?: Rack }
  | { kind: "local"; game?: Rack }
  | { kind: "practice"; freeCue?: boolean }
  | { kind: "challenge"; id: number };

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
  return m && Array.isArray(m.balls) && m.balls.length >= 2 && m.balls[0]?.n === 0 && m.rules && m.rules.winner === null && m.mode?.kind !== "challenge" ? m : null;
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

/** The best stars won on each challenge, by its number (0 or missing: not cleared yet). */
export function loadStars(): number[] {
  const s = readJSON<number[]>(key("stars"), []);
  return Array.isArray(s) ? s.map(n => (typeof n === "number" && n >= 0 && n <= 3 ? Math.floor(n) : 0)) : [];
}

/** Keep a challenge's stars if they beat the best so far; returns the best. */
export function saveStars(id: number, stars: number): number {
  const s = loadStars();
  while (s.length <= id) s.push(0);
  s[id] = Math.max(s[id], stars);
  writeJSON(key("stars"), s);
  return s[id];
}

/** A challenge is open once the one before it has a star. */
export const challengeOpen = (stars: number[], id: number): boolean => id === 0 || (stars[id - 1] ?? 0) > 0;

/** Your play over time (only your own shots: against the computer, in practice and in challenges). */
export interface Career {
  shots: number;
  /** Object balls you've potted. */
  potted: number;
  /** Shots that potted at least one ball. */
  potShots: number;
  fouls: number;
  /** Most balls potted in one visit to the table. */
  bestRun: number;
  /** The longest pot: how far the ball rolled to the pocket (cm). */
  longest: number;
  /** Games against the computer, by game. */
  eight: Record;
  nine: Record;
  /** Practice racks cleared, and the fewest shots it took. */
  cleared: number;
  fewest: number;
}

const blankCareer = (): Career => ({
  shots: 0, potted: 0, potShots: 0, fouls: 0, bestRun: 0, longest: 0,
  eight: { played: 0, won: 0 }, nine: { played: 0, won: 0 }, cleared: 0, fewest: 0,
});

export function loadCareer(): Career {
  const c = readJSON<Partial<Career>>(key("career"), {});
  const b = blankCareer();
  if (!c || typeof c !== "object") return b;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
  const rec = (r: unknown): Record => ({ played: num((r as Record)?.played, 0), won: num((r as Record)?.won, 0) });
  return {
    shots: num(c.shots, 0), potted: num(c.potted, 0), potShots: num(c.potShots, 0), fouls: num(c.fouls, 0),
    bestRun: num(c.bestRun, 0), longest: num(c.longest, 0), eight: rec(c.eight), nine: rec(c.nine),
    cleared: num(c.cleared, 0), fewest: num(c.fewest, 0),
  };
}

/** Change your career record and keep it. */
export function updateCareer(f: (c: Career) => void): Career {
  const c = loadCareer();
  f(c);
  writeJSON(key("career"), c);
  return c;
}
