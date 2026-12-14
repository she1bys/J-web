import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";
import { earnTrophy, trophySet, type TrophyTier } from "@joanagame/shared/trophies";

const GAME = "pocket-stars";

/** Badges for things done at the table. Kept on this device with when each was won. */

export interface Achievement { id: string; name: string; text: string; tier: TrophyTier }

/** The badges are the game's trophies (their names, lines and metals are in @joanagame/shared's trophySets). */
export const ACHIEVEMENTS: Achievement[] = trophySet(GAME)!.trophies.filter(t => t.tier !== "platinum");

const key = `${PLATFORM.storagePrefix}.pocket-stars.awards`;

/** What's been won, and when (ms since 1970). */
export function loadAwards(): Record<string, number> {
  const a = readJSON<Record<string, number>>(key, {});
  return a && typeof a === "object" ? a : {};
}

/** Win a badge; true the first time. */
export function award(id: string): boolean {
  const a = loadAwards();
  if (a[id] || !ACHIEVEMENTS.some(x => x.id === id)) return false;
  a[id] = Date.now();
  writeJSON(key, a);
  earnTrophy(GAME, id, { popup: false }); // the game shows its own notice (and the platform's for the platinum)
  return true;
}
