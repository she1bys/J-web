import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";

/** Badges for things done at the table. Kept on this device with when each was won. */

export interface Achievement { id: string; name: string; text: string }

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-pot", name: "First pot", text: "Pot a ball." },
  { id: "double", name: "Two at once", text: "Pot two balls with one shot." },
  { id: "bank", name: "Off the cushion", text: "Pot a bank shot: the ball comes off a cushion on its way in." },
  { id: "combo", name: "Chain reaction", text: "Pot a ball with another ball (a combination)." },
  { id: "kick", name: "The long way round", text: "Pot a ball after sending the cue ball off a cushion first." },
  { id: "long", name: "Long range", text: "Pot a ball from a metre and a half away or more." },
  { id: "run5", name: "On a roll", text: "Pot five balls in one visit to the table." },
  { id: "run8", name: "Table run", text: "Pot eight balls in one visit to the table." },
  { id: "beat-easy", name: "Beat Pip", text: "Win a game against Pip." },
  { id: "beat-normal", name: "Beat Nova", text: "Win a game against Nova." },
  { id: "beat-wild", name: "Beat Blaze", text: "Win a game against Blaze, who hits everything hard." },
  { id: "beat-hard", name: "Beat Orion", text: "Win a game against Orion." },
  { id: "beat-expert", name: "Beat Vega", text: "Win a game against Vega, the best of them all." },
  { id: "cup", name: "Cup winner", text: "Win the Pocket Stars Cup: Pip, Nova and Orion in a row." },
  { id: "masters", name: "Master", text: "Win the Masters: Blaze, Orion and Vega in a row." },
  { id: "league", name: "League champion", text: "Finish a league season top of the table." },
  { id: "break-run", name: "Break and run", text: "Beat the computer without it taking a shot: break, then clear the table." },
  { id: "run14", name: "Fourteen and one", text: "Pot 14 balls in one visit in straight pool against the computer." },
  { id: "giant", name: "Giant killer", text: "Beat a computer player rated 300 or more above you." },
  { id: "missions", name: "Mission accomplished", text: "Finish all three daily missions in a day." },
  { id: "rated1400", name: "Strong player", text: "Reach a rating of 1400, Orion's." },
  { id: "golden", name: "Golden break", text: "Pot the 9 on your break in 9-ball." },
  { id: "ten", name: "Called it", text: "Win a game of 10-ball against the computer." },
  { id: "hole-in-one", name: "Hole in one", text: "Clear 3-ball on your own in two strokes: the break and one more." },
  { id: "cuts18", name: "Sharpshooter", text: "Pot 18 of the 20 in a cut trainer session." },
  { id: "cleared", name: "All cleared", text: "Clear a whole rack in practice." },
  { id: "fast", name: "Speed clearance", text: "Clear a practice rack in 20 shots or fewer." },
  { id: "time20", name: "Against the clock", text: "Pot 20 balls in a time attack." },
  { id: "week", name: "Every day", text: "Clear the daily challenge seven days in a row." },
  { id: "stars15", name: "Rising star", text: "Win 15 challenge stars." },
  { id: "stars45", name: "Superstar", text: "Win 45 challenge stars." },
  { id: "drills", name: "Cue ball control", text: "Clear every position drill." },
  { id: "drills3", name: "Pinpoint", text: "Win three stars on every position drill." },
  { id: "stars-all", name: "Galaxy", text: "Win every challenge star there is." },
  { id: "rich", name: "High roller", text: "Have $500 in your wallet." },
];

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
  return true;
}
