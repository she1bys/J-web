/** Pocket Stars' fixed names and tables, shared by the App and its screens. */
import type { MenuItem } from "@joanagame/shared/menu";
import type { Level } from "../core/ai";

export const GAME_ID = "pocket-stars";
/** The computer players, weakest first: each after Nova opens once you've beaten the one before. */
export const LEVELS: Level[] = ["easy", "normal", "wild", "hard", "expert"];
export const LEVEL_NAMES: Record<Level, string> = { easy: "Easy", normal: "Normal", wild: "Wild", hard: "Hard", expert: "Expert" };
export const LEVEL_TEXT: Record<Level, string> = {
  easy: "Pip is learning: plenty of misses, and the odd lucky pot.",
  normal: "Nova pots the easy ones and plays safe when it can't.",
  wild: "Blaze sees the pots, then hits everything far too hard. Expect chaos.",
  hard: "Orion sees every angle and rarely leaves you a shot.",
  expert: "Vega weighs every shot, misses almost nothing and always plays for the next one.",
};
/** Who you must beat before meeting each player (none: open from the start). */
export const UNLOCK: Partial<Record<Level, Level>> = { wild: "normal", expert: "hard" };
export const TITLE = "Pocket Stars";
/** The cup: who you meet in each round, what each round is called, what winning it pays. */
export const CUP: { level: Level; name: string; prize: number }[] = [
  { level: "easy", name: "Round one", prize: 20 },
  { level: "normal", name: "Semifinal", prize: 40 },
  { level: "hard", name: "Final", prize: 150 },
];
/** The Masters, open to Cup winners: the three hardest, for more. */
export const MASTERS: typeof CUP = [
  { level: "wild", name: "Round one", prize: 60 },
  { level: "hard", name: "Semifinal", prize: 120 },
  { level: "expert", name: "Final", prize: 400 },
];
export const roundsOf = (masters?: boolean) => (masters ? MASTERS : CUP);
export const cupName = (masters?: boolean) => (masters ? "Masters" : "Cup");
/** What each new challenge star pays into the wallet. */
export const STAR_PRIZE = 10;
/** The index of the row with this label (for coming back to the row you left from). */
export const rowOf = (items: MenuItem[], label?: string): number | undefined => {
  const i = label ? items.findIndex(it => it.label === label) : -1;
  return i >= 0 ? i : undefined;
};
export const HELP: [string, string][] = [
  ["Aim", "Drag on the table to turn the cue, or tap a ball or a spot to point straight at it. Arrow keys and the mouse wheel work too."],
  ["Fine aim", "Drag the ridged wheel on the right for tiny turns. Hold Shift with the arrows or the wheel for finer still."],
  ["Shoot", "Pull the power bar down and let go. Or hold Space and let go."],
  ["Controller", "Plug in a game pad: the left stick turns the cue (the bumpers for tiny turns), squeeze the right trigger for power and let go to shoot, or hold A. X is spin, Y the camera, pressing the left stick the replay, Start pauses, and View opens the tuckzed guide. In menus, the d-pad moves, A picks and B goes back."],
  ["Spin", "Tap the white ball at the top right (or press S) and pick where the cue hits it: low to screw back, high to follow, left or right to bend off cushions."],
  ["Chat", "Tap the speech bubble by your name (or press T) to send a face or a quick line. Against the computer, its bubble button mutes what it says."],
  ["Ball in hand", "After a foul, drag the cue ball anywhere. For the break it goes behind the line."],
  ["Groups", "Pot a ball after the break to take that group: solids (1–7) or stripes (9–15)."],
  ["The black", "Clear your group, then tap a pocket to call it (it lights up gold) and sink the black there. The black early, or in the wrong pocket, loses."],
  ["Fouls", "Scratching, missing everything, hitting the other group first, or no ball reaching a cushion after the hit gives your opponent ball in hand."],
  ["9-ball", "Nine balls. Always hit the lowest one on the table first (it's lit up at the top). Pot the 9 on a good shot to win, even straight off the break or in a combination."],
  ["10-ball", "Ten balls, lowest first, as in 9-ball. But the 10 only wins as the last ball, in the pocket you call for it. Down any earlier, it comes back to the spot."],
  ["Straight pool", "Any ball, but call the pocket on every shot after the break (it follows your aim; tap a pocket to choose another). Each ball potted on a good call is a point; first to 25 wins. A foul costs a point. With one ball left, the other fourteen are racked again and you keep going."],
  ["Challenges", "A set shot to clear in a few goes. Pot every ball (but any shown dimmed, which must stay up) before your shots run out. Fewer shots, more stars; a scratch ends the try."],
  ["Practice", "A full rack on your own. Clear the table at your own pace, and press Z (or the arrow button) to take a shot back. P shows where the cue ball and the first ball hit will roll."],
];
