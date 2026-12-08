/**
 * The player's level: experience (XP) for pots, wins, cleared racks, challenge stars and badges,
 * kept on this device. Each level takes a little more than the last, and each pays a reward.
 */
import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";

const key = `${PLATFORM.storagePrefix}.pocket-stars.xp`;

/** What things are worth. */
export const XP = {
  pot: 10,
  win: { easy: 60, normal: 120, wild: 170, hard: 220, expert: 340 },
  /** A game against the computer, won or lost. */
  played: 20,
  cleared: 80,
  star: 30,
  daily: 50,
  badge: 100,
} as const;

/** Money for reaching each new level. */
export const LEVEL_PRIZE = 25;

/** XP to go from level `n` to `n + 1`. */
export const stepFor = (n: number): number => 100 + 50 * (n - 1);

export interface Level {
  level: number;
  /** XP into this level, and how much the whole level takes. */
  into: number;
  need: number;
}

export function levelOf(xp: number): Level {
  let level = 1, left = Math.max(0, Math.floor(xp));
  while (left >= stepFor(level)) { left -= stepFor(level); level++; }
  return { level, into: left, need: stepFor(level) };
}

const TITLES: [number, string][] = [[40, "Legend"], [30, "Master"], [20, "Pro"], [15, "Shark"], [10, "Hustler"], [5, "Regular"], [1, "Rookie"]];

/** What a player of this level is called. */
export const titleOf = (level: number): string => TITLES.find(([at]) => level >= at)![1];

export function loadXp(): number {
  const n = readJSON<number>(key, 0);
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Add XP; returns the levels before and after (equal unless one was reached). */
export function addXp(n: number): { from: number; to: number; xp: number } {
  const before = loadXp();
  const xp = before + Math.max(0, Math.round(n));
  writeJSON(key, xp);
  return { from: levelOf(before).level, to: levelOf(xp).level, xp };
}
