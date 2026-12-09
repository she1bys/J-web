import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";
import { dayKey } from "../core/challenges";

/**
 * Daily missions: three small goals a day, the same three for everyone on a given day, each paying
 * into the wallet when it's done, and a bonus for all three. Progress is kept on this device and
 * starts again the next day.
 */

export type MissionEvent =
  /** Balls you potted with one shot. */
  | { kind: "pot"; n: number }
  /** A shot of yours worth a shout ("Bank shot!", "Combination!", "Double!"…). */
  | { kind: "shout"; text: string }
  /** Your visit to the table so far, in balls. */
  | { kind: "run"; n: number }
  /** A pot of a metre and a half or more. */
  | { kind: "long" }
  /** A game won against the computer. */
  | { kind: "win"; game: string; matched: boolean; clean: boolean }
  /** A practice rack cleared. */
  | { kind: "cleared" }
  /** A cut trainer pot. */
  | { kind: "cut" }
  /** Challenge stars won. */
  | { kind: "stars"; n: number };

export interface Mission {
  id: string;
  text: string;
  target: number;
  /** Paid into the wallet when it's done. */
  reward: number;
  /** How far one event takes it. */
  count(e: MissionEvent): number;
}

const shout = (t: string) => (e: MissionEvent) => (e.kind === "shout" && e.text === t ? 1 : 0);
const win = (f: (e: Extract<MissionEvent, { kind: "win" }>) => boolean) => (e: MissionEvent) => (e.kind === "win" && f(e) ? 1 : 0);

export const MISSIONS: Mission[] = [
  { id: "pot30", text: "Pot 30 balls", target: 30, reward: 40, count: e => (e.kind === "pot" ? e.n : 0) },
  { id: "pot60", text: "Pot 60 balls", target: 60, reward: 70, count: e => (e.kind === "pot" ? e.n : 0) },
  { id: "win2", text: "Win 2 games against the computer", target: 2, reward: 60, count: win(() => true) },
  { id: "win9", text: "Win a game of 9-ball", target: 1, reward: 50, count: win(e => e.game === "nine") },
  { id: "win10", text: "Win a game of 10-ball", target: 1, reward: 50, count: win(e => e.game === "ten") },
  { id: "win14", text: "Win a game of straight pool", target: 1, reward: 60, count: win(e => e.game === "straight") },
  { id: "matched", text: "Beat the Matched opponent", target: 1, reward: 60, count: win(e => e.matched) },
  { id: "clean", text: "Win a game without a foul", target: 1, reward: 70, count: win(e => e.clean) },
  { id: "bank3", text: "Pot 3 bank shots", target: 3, reward: 50, count: shout("Bank shot!") },
  { id: "combo", text: "Pot a combination", target: 1, reward: 50, count: shout("Combination!") },
  { id: "kick", text: "Pot a kick shot", target: 1, reward: 60, count: shout("Kick shot!") },
  { id: "double", text: "Pot two balls with one shot", target: 1, reward: 40, count: e => (e.kind === "pot" && e.n >= 2 ? 1 : 0) },
  { id: "run5", text: "Pot 5 balls in one visit", target: 1, reward: 50, count: e => (e.kind === "run" && e.n >= 5 ? 1 : 0) },
  { id: "long3", text: "Pot 3 long pots", target: 3, reward: 50, count: e => (e.kind === "long" ? 1 : 0) },
  { id: "cuts10", text: "Pot 10 in the cut trainer", target: 10, reward: 40, count: e => (e.kind === "cut" ? 1 : 0) },
  { id: "clear", text: "Clear a practice rack", target: 1, reward: 50, count: e => (e.kind === "cleared" ? 1 : 0) },
  { id: "stars3", text: "Win 3 challenge stars", target: 3, reward: 40, count: e => (e.kind === "stars" ? e.n : 0) },
];

/** For all three in a day. */
export const MISSION_BONUS = 50;
export const MISSIONS_A_DAY = 3;

/** The day's three, the same everywhere: picked by a random number source seeded with the date. */
export function missionsFor(day: string): Mission[] {
  let seed = 0;
  for (const ch of day) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  const random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pool = [...MISSIONS];
  const out: Mission[] = [];
  while (out.length < MISSIONS_A_DAY && pool.length) {
    const m = pool.splice(Math.floor(random() * pool.length), 1)[0];
    // (one win-a-game mission a day at most: they can't all be about winning)
    if (m.id.startsWith("win") || m.id === "matched" || m.id === "clean") {
      if (out.some(o => o.id.startsWith("win") || o.id === "matched" || o.id === "clean")) continue;
    }
    if (m.id.startsWith("pot") && out.some(o => o.id.startsWith("pot"))) continue;
    out.push(m);
  }
  return out;
}

export interface MissionState {
  day: string;
  progress: Record<string, number>;
  /** All three done (the bonus paid). */
  bonus: boolean;
}

const key = `${PLATFORM.storagePrefix}.pocket-stars.missions`;

export function loadMissions(day = dayKey()): MissionState {
  const s = readJSON<Partial<MissionState>>(key, {});
  if (!s || s.day !== day || typeof s.progress !== "object" || !s.progress) return { day, progress: {}, bonus: false };
  return { day, progress: s.progress, bonus: !!s.bonus };
}

/** How far along a mission is (capped at its target). */
export const progressOf = (s: MissionState, m: Mission): number => Math.min(m.target, s.progress[m.id] ?? 0);

/**
 * Count something done towards today's missions. Returns the ones it finished, and whether that
 * made all three (the bonus is then due); the caller pays.
 */
export function countMissions(events: MissionEvent[], day = dayKey(), state = loadMissions(day)): { state: MissionState; done: Mission[]; all: boolean } {
  const todays = missionsFor(day);
  const done: Mission[] = [];
  const progress = { ...state.progress };
  for (const m of todays) {
    const was = progress[m.id] ?? 0;
    if (was >= m.target) continue;
    const add = events.reduce((a, e) => a + m.count(e), 0);
    if (!add) continue;
    progress[m.id] = Math.min(m.target, was + add);
    if (progress[m.id] >= m.target) done.push(m);
  }
  const all = !state.bonus && todays.every(m => (progress[m.id] ?? 0) >= m.target);
  const next: MissionState = { day, progress, bonus: state.bonus || all };
  if (all || Object.keys(progress).some(k => progress[k] !== state.progress[k])) writeJSON(key, next);
  return { state: next, done, all };
}
