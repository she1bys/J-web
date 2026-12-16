import type { TrophyTier } from "./trophyArt";

/**
 * Every game's trophies: what each is for, and its metal. A game's platinum is added on its own
 * (see trophies.ts): it comes with all the others. Change a name, a line or a metal here and the
 * games and the launcher all show it; an id, once given out, stays as it is (players keep it).
 */
export interface TrophyDef {
  id: string;
  name: string;
  text: string;
  tier: TrophyTier;
}

type Def = [id: string, name: string, text: string, tier: Exclude<TrophyTier, "platinum">];

export interface TrophySet {
  game: string;
  title: string;
  trophies: TrophyDef[];
}

const set = (game: string, title: string, defs: Def[]): TrophySet => ({
  game,
  title,
  trophies: [
    ...defs.map(([id, name, text, tier]) => ({ id, name, text, tier })),
    { id: "platinum", name: `${title} Platinum`, text: `Earn every other trophy in ${title}.`, tier: "platinum" as const },
  ],
});

/** Pocket Stars' are its achievements, by the same ids, so the ones already won count. */
const POCKET_STARS = set("pocket-stars", "Pocket Stars", [
  ["first-pot", "First pot", "Pot a ball.", "bronze"],
  ["double", "Two at once", "Pot two balls with one shot.", "bronze"],
  ["bank", "Off the cushion", "Pot a bank shot: the ball comes off a cushion on its way in.", "bronze"],
  ["combo", "Chain reaction", "Pot a ball with another ball (a combination).", "bronze"],
  ["kick", "The long way round", "Pot a ball after sending the cue ball off a cushion first.", "bronze"],
  ["long", "Long range", "Pot a ball from a metre and a half away or more.", "bronze"],
  ["run5", "On a roll", "Pot five balls in one visit to the table.", "bronze"],
  ["run8", "Table run", "Pot eight balls in one visit to the table.", "silver"],
  ["beat-easy", "Beat Pip", "Win a game against Pip.", "bronze"],
  ["beat-normal", "Beat Nova", "Win a game against Nova.", "bronze"],
  ["beat-wild", "Beat Blaze", "Win a game against Blaze, who hits everything hard.", "silver"],
  ["beat-hard", "Beat Orion", "Win a game against Orion.", "silver"],
  ["beat-expert", "Beat Vega", "Win a game against Vega, the best of them all.", "gold"],
  ["cup", "Cup winner", "Win the Pocket Stars Cup: Pip, Nova and Orion in a row.", "silver"],
  ["masters", "Master", "Win the Masters: Blaze, Orion and Vega in a row.", "gold"],
  ["league", "League champion", "Finish a league season top of the table.", "gold"],
  ["break-run", "Break and run", "Beat the computer without it taking a shot: break, then clear the table.", "gold"],
  ["run14", "Fourteen and one", "Pot 14 balls in one visit in straight pool against the computer.", "gold"],
  ["giant", "Giant killer", "Beat a computer player rated 300 or more above you.", "silver"],
  ["missions", "Mission accomplished", "Finish all three daily missions in a day.", "bronze"],
  ["rated1400", "Strong player", "Reach a rating of 1400, Orion's.", "silver"],
  ["golden", "Golden break", "Pot the 9 on your break in 9-ball.", "silver"],
  ["ten", "Called it", "Win a game of 10-ball against the computer.", "silver"],
  ["hole-in-one", "Hole in one", "Clear 3-ball on your own in two strokes: the break and one more.", "silver"],
  ["cuts18", "Sharpshooter", "Pot 18 of the 20 in a cut trainer session.", "silver"],
  ["cleared", "All cleared", "Clear a whole rack in practice.", "bronze"],
  ["fast", "Speed clearance", "Clear a practice rack in 20 shots or fewer.", "silver"],
  ["time20", "Against the clock", "Pot 20 balls in a time attack.", "bronze"],
  ["week", "Every day", "Clear the daily challenge seven days in a row.", "silver"],
  ["stars15", "Rising star", "Win 15 challenge stars.", "bronze"],
  ["stars45", "Superstar", "Win 45 challenge stars.", "silver"],
  ["drills", "Cue ball control", "Clear every position drill.", "silver"],
  ["drills3", "Pinpoint", "Win three stars on every position drill.", "gold"],
  ["stars-all", "Galaxy", "Win every challenge star there is.", "gold"],
  ["rich", "High roller", "Have $500 in your wallet.", "silver"],
]);

const CHESS = set("chess", "Midnight Chess", [
  ["first-game", "Opening move", "Finish a game against the computer.", "bronze"],
  ["beat-pip", "Beat Pip", "Win a game against Pip.", "bronze"],
  ["draw", "Honours even", "Draw a game against the computer.", "bronze"],
  ["promote", "Rise up", "Promote a pawn.", "bronze"],
  ["two-player", "Friendly game", "Finish a game against another player.", "bronze"],
  ["beat-nova", "Beat Nova", "Win a game against Nova.", "silver"],
  ["quick-mate", "Quick mate", "Checkmate the computer in 25 moves or fewer.", "silver"],
  ["no-takebacks", "No take-backs", "Beat Nova or Orion without taking back a move.", "silver"],
  ["online-win", "Online victory", "Beat a friend in a game online.", "silver"],
  ["wins10", "Ten wins", "Win 10 games against the computer.", "silver"],
  ["beat-orion", "Beat Orion", "Win a game against Orion, the strongest of them.", "gold"],
  ["orion5", "Orion's match", "Win 5 games against Orion.", "gold"],
]);

const KICKOFF = set("kickoff", "KICKOFF", [
  ["first-goal", "Off the mark", "Score a goal in a match.", "bronze"],
  ["first-win", "First win", "Win a match.", "bronze"],
  ["epic-save", "Epic save", "Make an epic save in a match.", "bronze"],
  ["demolition", "Demolition", "Demolish a car on the other team in a match.", "bronze"],
  ["hat-trick", "Hat trick", "Score three goals in one match.", "silver"],
  ["clean-sheet", "Clean sheet", "Win a match without letting a goal in.", "silver"],
  ["overtime", "Sudden death", "Win a match in overtime.", "silver"],
  ["mvp", "Most valuable", "Be the MVP of a 3v3 match.", "silver"],
  ["online-win", "Win online", "Win a match online.", "silver"],
  ["all-star", "All-Star", "Win a match against All-Star bots.", "gold"],
  ["wins10", "Ten wins", "Win 10 matches.", "gold"],
]);

/** Gracia's are its achievements, by the same ids (earned in any world). */
const GRACIA = set("gracia", "Gracia", [
  ["wood", "First harvest", "Collect wood from a tree.", "bronze"],
  ["table", "Workbench ready", "Make a crafting table.", "bronze"],
  ["pickaxe", "Pick it up", "Make a pickaxe.", "bronze"],
  ["stone", "Rock solid", "Make a stone pickaxe.", "bronze"],
  ["torch", "Little light", "Place a torch.", "bronze"],
  ["harvest", "Green thumb", "Harvest ripe wheat.", "bronze"],
  ["bread", "Fresh from the oven", "Eat bread.", "bronze"],
  ["chest", "Safekeeping", "Store something in a chest.", "bronze"],
  ["friend", "Animal friend", "Feed an animal.", "bronze"],
  ["sleep", "Sweet dreams", "Sleep through the night in a bed (survival).", "bronze"],
  ["deep", "Into the deep", "Go 15 blocks below the surface.", "silver"],
  ["iron", "Forged in fire", "Smelt an iron ingot.", "silver"],
  ["night", "Night owl", "Survive a whole night without dying (survival).", "silver"],
  ["builder", "Home builder", "Place 100 blocks.", "silver"],
  ["hunter", "Brave heart", "Defeat a night creature (survival).", "silver"],
  ["ironpick", "Iron will", "Make an iron pickaxe.", "gold"],
  ["wanderer", "Wanderer", "Walk 1,000 blocks.", "gold"],
]);

/** Every game's set, in the launcher's order. */
export const TROPHY_SETS: TrophySet[] = [POCKET_STARS, CHESS, KICKOFF, GRACIA];

export function trophySet(game: string): TrophySet | undefined {
  return TROPHY_SETS.find(s => s.game === game);
}

export function trophyDef(game: string, id: string): TrophyDef | undefined {
  return trophySet(game)?.trophies.find(t => t.id === id);
}

/** A trophy won by reaching a number: which running total the game keeps (`countUp`/`setCount`) and the number. */
export interface TrophyGoal { count: string; of: number }

const GOALS: Record<string, Record<string, TrophyGoal>> = {
  "pocket-stars": { rated1400: { count: "rating", of: 1400 }, week: { count: "daily-streak", of: 7 } },
  chess: { wins10: { count: "wins", of: 10 }, orion5: { count: "orion-wins", of: 5 } },
  kickoff: { wins10: { count: "wins", of: 10 } },
};

/** The number a trophy counts up to, for the ones that do (the rest are won in one go). */
export function trophyGoal(game: string, id: string): TrophyGoal | undefined {
  return GOALS[game]?.[id];
}
