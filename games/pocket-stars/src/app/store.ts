import type { ThreeBall } from "../core/threeBall";
import { CUT_BANDS, blankCuts, type CutRecord } from "../core/cuts";
import { validLeague, type League } from "../core/league";
import { PLATFORM, readJSON, removeKey, writeJSON } from "@joanagame/shared";
import type { Level } from "../core/ai";
import { START_RATING } from "../core/rating";
import type { Graphics } from "../game/quality";
import type { Ball } from "../core/physics";
import type { RulesState } from "../core/rules";
import { DRILLS } from "../core/challenges";
import type { Party } from "../core/party";
import { CLUB_ROOM, type Room } from "../game/render";

/** Everything Pocket Stars keeps on this device. */

const key = (k: string) => `${PLATFORM.storagePrefix}.pocket-stars.${k}`;

/**
 * Cloths and cues. The first ones are everyone's; the rest are bought with winnings (`price`, in
 * wallet dollars) or won with challenge stars (`stars`, the total needed).
 */
export interface Cloth { id: string; name: string; cloth: string; dark: string; price?: number; stars?: number }
export interface Cue { id: string; name: string; shaft: string; butt: string; band: string; price?: number; stars?: number }
/** A room for the table (`Room` in `src/game/render.ts`), and what it costs. */
export interface RoomItem { id: string; name: string; text: string; look: Room; price?: number; stars?: number }

export const ROOMS: RoomItem[] = [
  { id: "club", name: "The club", text: "Warm lamps over a deep blue carpet: where it all started.", look: CLUB_ROOM },
  {
    id: "midnight", name: "Midnight", text: "Cool white light in the small hours, slate underfoot.", price: 150,
    look: { bg: "#05070d", fog: "#020305", floor: "#ffffff", sky: "#a9b8d8", ground: "#05060a", key: "#e9f0ff", pool: "#cfe0ff", side: ["#6f8cff", "#6f8cff"],
      pattern: { kind: "tiles", base: "#2a3040", line: "#11141c", glow: 0.22 } },
  },
  {
    id: "neon", name: "Neon bar", text: "Pink and blue tubes either side, purple in the shadows.", price: 300,
    look: { bg: "#12061e", fog: "#07020c", floor: "#ffffff", sky: "#c49cff", ground: "#0a0412", key: "#ffe1f4", pool: "#ffd0ee", side: ["#ff3ea5", "#33e1ff"],
      pattern: { kind: "grid", base: "#0c0614", line: "#ff3ea5", glow: 0.9 } },
  },
  {
    id: "terrace", name: "Sunset terrace", text: "Out on the tiles as the sun goes down, everything amber.", price: 400,
    look: { bg: "#3a1a12", fog: "#1a0b07", floor: "#ffffff", sky: "#ffcf9e", ground: "#2a1208", key: "#ffc27a", pool: "#ffd49a", side: ["#ff7a2e", "#ff9a3e"],
      pattern: { kind: "tiles", base: "#8a4a2c", line: "#4a2414", glow: 0.35 } },
  },
  {
    id: "arctic", name: "Arctic hall", text: "Pale ice light on a frosted floor.", price: 500,
    look: { bg: "#10202c", fog: "#081018", floor: "#ffffff", sky: "#e0f2ff", ground: "#1a2630", key: "#f2fbff", pool: "#e6f6ff", side: ["#9fd8ff", "#9fd8ff"],
      pattern: { kind: "boards", base: "#4e6272", line: "#33434f", glow: 0.2 } },
  },
  {
    id: "royal", name: "Royal room", text: "Gold lamps and a burgundy carpet, for the stars of the game.", stars: 20,
    look: { bg: "#0d1a12", fog: "#050a07", floor: "#ffffff", sky: "#f5deb0", ground: "#140808", key: "#ffe3a0", pool: "#ffd780", side: ["#ffc24e", "#ffc24e"],
      pattern: { kind: "carpet", base: "#5a1628", line: "rgba(255,200,90,0.28)", glow: 0.3 } },
  },
];

export const roomOf = (id: string): RoomItem => ROOMS.find(r => r.id === id) ?? ROOMS[0];

export const CLOTHS: Cloth[] = [
  { id: "teal", name: "Teal", cloth: "#0d7468", dark: "#095449" },
  { id: "blue", name: "Blue", cloth: "#1d58b0", dark: "#163f80" },
  { id: "plum", name: "Plum", cloth: "#5e3796", dark: "#43266d" },
  { id: "rose", name: "Rose", cloth: "#a8345f", dark: "#7a2544" },
  { id: "graphite", name: "Graphite", cloth: "#3b4048", dark: "#2a2e34" },
  { id: "forest", name: "Forest", cloth: "#1f6b2c", dark: "#164d20", price: 100 },
  { id: "crimson", name: "Crimson", cloth: "#8e1f2b", dark: "#651620", price: 150 },
  { id: "ocean", name: "Ocean", cloth: "#0f5f8c", dark: "#0b4466", price: 250 },
  { id: "midnight", name: "Midnight", cloth: "#1a2350", dark: "#121838", price: 500 },
  { id: "gold", name: "Champion gold", cloth: "#8a6d1f", dark: "#634e16", stars: 30 },
];

export const CUES: Cue[] = [
  { id: "maple", name: "Maple", shaft: "#e9d3a8", butt: "#1b1b1b", band: "#ffffff" },
  { id: "pink", name: "Pink", shaft: "#f1dcc0", butt: "#ff5fa2", band: "#000000" },
  { id: "mint", name: "Mint", shaft: "#ecdcbf", butt: "#3ccf9a", band: "#000000" },
  { id: "night", name: "Night", shaft: "#d9c7a5", butt: "#23345e", band: "#ffd24a" },
  { id: "rosewood", name: "Rosewood", shaft: "#e6cfa0", butt: "#5a1f14", band: "#e8a593", price: 150 },
  { id: "ice", name: "Ice", shaft: "#eee2c8", butt: "#9fd8ff", band: "#ffffff", price: 250 },
  { id: "ember", name: "Ember", shaft: "#e4cc9c", butt: "#c4361b", band: "#ffb347", price: 400 },
  { id: "galaxy", name: "Galaxy", shaft: "#dccaa6", butt: "#2a1450", band: "#c8a2ff", price: 750 },
  { id: "champion", name: "Champion", shaft: "#efdcb4", butt: "#0b0b0b", band: "#ffd36b", stars: 30 },
  { id: "superstar", name: "Superstar", shaft: "#f3e4c4", butt: "#f2efe8", band: "#ffd36b", stars: 45 },
];

export type Guide = "long" | "short" | "basic";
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
  /** The first-game tips have been seen (or skipped). */
  coached: boolean;
  /** The last match length picked: racks to win. */
  race: number;
  /** Buzz on phones that can. */
  haptics: boolean;
  /** The last shot clock picked, in seconds (0: none). */
  shotClock: number;
  /** Where the table stands (`ROOMS`). */
  room: string;
  /** Left: the power bar on the right of the table and the fine-aim roller on the left. */
  hand: "right" | "left";
  /** Practice: the shot preview, the real paths drawn while aiming. */
  preview: boolean;
  /** Play the computer: the matched opponent picked (in place of `level`). */
  matched: boolean;
  /** Movement on screen: as the device asks (its reduce-motion setting), all of it, or calmed. */
  motion: "auto" | "full" | "reduced";
}

const DEFAULTS: Settings = { cloth: "teal", cue: "maple", sound: true, guide: "long", level: "normal", camera: "top", bet: 10, muteChat: false, graphics: "sharp", rack: "eight", freeCue: false, coached: false, race: 1, haptics: true, shotClock: 0, room: "club", hand: "right", preview: false, matched: false, motion: "auto" };

export function loadSettings(): Settings {
  const s = readJSON<Partial<Settings>>(key("settings"), {});
  return { ...DEFAULTS, ...(s && typeof s === "object" ? s : {}) };
}

export const saveSettings = (s: Settings): void => void writeJSON(key("settings"), s);

export const clothOf = (id: string): Cloth => CLOTHS.find(c => c.id === id) ?? CLOTHS[0];
export const cueOf = (id: string): Cue => CUES.find(c => c.id === id) ?? CUES[0];

/** What's been bought ("cloth:ocean", "cue:ember"). */
export function loadOwned(): string[] {
  const o = readJSON<string[]>(key("owned"), []);
  return Array.isArray(o) ? o.filter(x => typeof x === "string") : [];
}

/** Is this cloth or cue yours: free, bought, or won with enough stars? */
export function owns(kind: "cloth" | "cue" | "room", item: { id: string; price?: number; stars?: number }, stars = loadStars().reduce((a, b) => a + b, 0)): boolean {
  if (item.stars !== undefined) return stars >= item.stars;
  if (item.price === undefined) return true;
  return loadOwned().includes(`${kind}:${item.id}`);
}

/** Keep a bought cloth or cue (the money is taken by the caller). */
export function addOwned(kind: "cloth" | "cue" | "room", id: string): void {
  const o = loadOwned();
  if (!o.includes(`${kind}:${id}`)) writeJSON(key("owned"), [...o, `${kind}:${id}`]);
}

/** Which game two players play. */
export type Rack = "eight" | "nine" | "ten" | "straight";

/** "9-ball", for titles and lists. */
export const rackName = (r: Rack | undefined): string => (r === "nine" ? "9-ball" : r === "ten" ? "10-ball" : r === "straight" ? "Straight pool" : "8-ball");

/**
 * Who's playing and what: against the computer at a level, two people on one device, practice
 * on your own, or a challenge (by its number in `core/challenges.ts`).
 */
export type Mode =
  | { kind: "cpu"; level: Level; game?: Rack; /** In the cup: the round (0 first, 2 the final). */ cup?: number; /** The cup is the Masters. */ masters?: boolean; /** Racks to win the match (1: a single game). */ race?: number; /** Seconds a shot (0: no clock). */ clock?: number; /** A league game: the round. */ league?: number; /** A matched game: the opponent plays at this rating (`level` is only its face). */ rated?: number }
  | { kind: "local"; game?: Rack; race?: number; clock?: number; /** In a party cup: its state, and the match being played. */ party?: Party & { match: number }; /** Watching the computer play itself: each seat's player. */ watch?: [Level, Level] }
  | { kind: "practice"; freeCue?: boolean; /** Time attack: three minutes to pot all you can. */ timed?: boolean; /** 3-ball: the players and their scores, and whose rack this is. */ three?: ThreeBall & { player: number }; /** The cut trainer. */ cuts?: boolean; /** Killer: the party game (its state is kept by the app). */ killer?: boolean; /** The bank trainer. */ banks?: boolean }
  | { kind: "challenge"; id: number; /** The daily challenge's day ("2026-12-08"); id is -1. */ daily?: string };

export interface SavedMatch {
  mode: Mode;
  names: [string, string];
  balls: Ball[];
  rules: RulesState;
  shots: number;
  at: number;
  /** Money already taken from the wallet for this game; a win pays back double. */
  bet?: number;
  /** Each player's numbers so far (`src/core/matchStats.ts`). */
  stats?: unknown;
  /** A race: racks won so far by each player. */
  frames?: [number, number];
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
  const one = (r: Record | undefined): Record => ({ ...blank(), ...(r && typeof r === "object" ? r : {}) });
  return { easy: one(s.easy), normal: one(s.normal), wild: one(s.wild), hard: one(s.hard), expert: one(s.expert) };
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

/** A challenge is open once the one before it has a star; the position drills, a track of their own, once the first does. */
export const challengeOpen = (stars: number[], id: number): boolean =>
  id === 0 || (stars[id === DRILLS ? 0 : id - 1] ?? 0) > 0;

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
  ten: Record;
  straight: Record;
  /** Practice racks cleared, and the fewest shots it took. */
  cleared: number;
  fewest: number;
  /** The most balls potted in a time attack. */
  timeBest: number;
  /** 3-ball on your own: the fewest strokes (0: none yet). */
  threeBest: number;
  /** The bank trainer: the most made out of ten. */
  bankBest: number;
  /** Your rating (`src/core/rating.ts`), how many games have moved it, and its best. */
  rating: number;
  rated: number;
  ratingBest: number;
  /** League seasons won, and your best finish (1–6; 0: no season finished). */
  leagues: number;
  leagueBest: number;
  /** Cups won, and the furthest round reached (1–3). */
  cups: number;
  cupBest: number;
  /** The Masters: won, and the furthest round reached (1–3). */
  masters: number;
  mastersBest: number;
}

const blankCareer = (): Career => ({
  shots: 0, potted: 0, potShots: 0, fouls: 0, bestRun: 0, longest: 0,
  eight: { played: 0, won: 0 }, nine: { played: 0, won: 0 }, ten: { played: 0, won: 0 }, straight: { played: 0, won: 0 }, cleared: 0, fewest: 0, timeBest: 0, threeBest: 0, bankBest: 0, rating: START_RATING, rated: 0, ratingBest: START_RATING, leagues: 0, leagueBest: 0, cups: 0, cupBest: 0, masters: 0, mastersBest: 0,
});

/** The cut trainer's record over every session: tries and pots in each band of angle. */
export function loadCutRecord(): CutRecord {
  const r = readJSON<unknown>(key("cuts"), null);
  const ok = Array.isArray(r) && r.length === CUT_BANDS.length &&
    r.every(x => x && typeof x.tries === "number" && typeof x.made === "number" && x.made >= 0 && x.made <= x.tries);
  return ok ? (r as CutRecord) : blankCuts();
}

export const saveCutRecord = (r: CutRecord): void => void writeJSON(key("cuts"), r);

/** The league season in progress (or just finished), if there is one. */
export function loadLeague(): League | null {
  const l = readJSON<unknown>(key("league"), null);
  return validLeague(l) ? l : null;
}

export const saveLeague = (l: League): void => void writeJSON(key("league"), l);

export function loadCareer(): Career {
  const c = readJSON<Partial<Career>>(key("career"), {});
  const b = blankCareer();
  if (!c || typeof c !== "object") return b;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
  const rec = (r: unknown): Record => ({ played: num((r as Record)?.played, 0), won: num((r as Record)?.won, 0) });
  return {
    shots: num(c.shots, 0), potted: num(c.potted, 0), potShots: num(c.potShots, 0), fouls: num(c.fouls, 0),
    bestRun: num(c.bestRun, 0), longest: num(c.longest, 0), eight: rec(c.eight), nine: rec(c.nine), ten: rec(c.ten), straight: rec(c.straight),
    cleared: num(c.cleared, 0), fewest: num(c.fewest, 0), timeBest: num(c.timeBest, 0), threeBest: num(c.threeBest, 0), bankBest: num(c.bankBest, 0), rating: num(c.rating, START_RATING), rated: num(c.rated, 0), ratingBest: num(c.ratingBest, START_RATING), leagues: num(c.leagues, 0), leagueBest: num(c.leagueBest, 0), cups: num(c.cups, 0), cupBest: num(c.cupBest, 0),
    masters: num(c.masters, 0), mastersBest: num(c.mastersBest, 0),
  };
}

/** Change your career record and keep it. */
export function updateCareer(f: (c: Career) => void): Career {
  const c = loadCareer();
  f(c);
  writeJSON(key("career"), c);
  return c;
}

/** The daily challenge: the best stars won on each day. */
export function loadDaily(): { [day: string]: number } {
  const d = readJSON<{ [day: string]: number }>(key("daily"), {});
  return d && typeof d === "object" ? d : {};
}

export function saveDaily(day: string, stars: number): number {
  const d = loadDaily();
  d[day] = Math.max(d[day] ?? 0, stars);
  writeJSON(key("daily"), d);
  return d[day];
}

/** Days in a row with the daily challenge cleared, up to today (or yesterday, if today's is still to do). */
export function dailyStreak(today: Date = new Date(), days = loadDaily()): number {
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!(days[key(d)] > 0)) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days[key(d)] > 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
