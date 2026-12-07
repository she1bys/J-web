import type { Ball, SimEvent } from "./physics";

/**
 * 8-ball rules. Two players; one takes the solids (1–7), the other the stripes (9–15), decided by
 * the first ball potted after the break. Pot all of yours, then the black into the pocket you
 * called. Fouls hand the cue ball to the other player, to place anywhere.
 */

export type Group = "solids" | "stripes";
export type Seat = 0 | 1;

export interface RulesState {
  turn: Seat;
  groups: [Group | null, Group | null];
  /** The opening shot of the rack. */
  breakShot: boolean;
  /** Where the player to shoot may put the cue ball: nowhere (it stays), behind the head string, anywhere. */
  ballInHand: "none" | "kitchen" | "anywhere";
  winner: Seat | null;
}

export interface ShotSummary {
  /** The first object ball the cue ball touched. */
  firstHit: number | null;
  pocketed: { ball: number; pocket: number }[];
  /** Did any ball touch a cushion after the cue ball first hit something? */
  railAfterHit: boolean;
  /** Object balls that touched a cushion at any point (for the break). */
  railBalls: number;
  scratched: boolean;
}

export interface Outcome {
  state: RulesState;
  foul: string | null;
  /** What to tell the players, e.g. "Scratch! Ball in hand for Sam". Empty for an ordinary miss. */
  message: string;
  /** The shooter keeps the table. */
  again: boolean;
  /** A group was just decided for the shooter. */
  assigned: Group | null;
  /** The black went down on the break and comes back to the foot spot. */
  respotBlack: boolean;
}

/** "You win" but "Nova wins". */
const verb = (name: string, v: string) => `${name} ${name === "You" ? v : `${v}s`}`;

export const groupOf = (n: number): Group | "black" | "cue" => (n === 0 ? "cue" : n === 8 ? "black" : n < 8 ? "solids" : "stripes");
export const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
export const otherGroup = (g: Group): Group => (g === "solids" ? "stripes" : "solids");

export function newRules(first: Seat = 0): RulesState {
  return { turn: first, groups: [null, null], breakShot: true, ballInHand: "kitchen", winner: null };
}

/** Balls of a group still on the table. */
export function left(balls: Ball[], group: Group): number[] {
  return balls.filter(b => b.pocket === null && groupOf(b.n) === group).map(b => b.n);
}

/** Is this seat shooting at the black? */
export function onBlack(state: RulesState, balls: Ball[], seat: Seat = state.turn): boolean {
  const g = state.groups[seat];
  return g !== null && left(balls, g).length === 0;
}

/** Which balls the player may hit first. */
export function legalTargets(state: RulesState, balls: Ball[]): number[] {
  const g = state.groups[state.turn];
  const live = balls.filter(b => b.pocket === null && b.n !== 0);
  if (g === null) return live.filter(b => b.n !== 8 || state.breakShot).map(b => b.n);
  const mine = left(balls, g);
  return mine.length ? mine : [8];
}

export function summarize(events: SimEvent[]): ShotSummary {
  let firstHit: number | null = null;
  let railAfterHit = false;
  const rails = new Set<number>();
  const pocketed: ShotSummary["pocketed"] = [];
  for (const e of events) {
    if (e.kind === "hit" && firstHit === null && (e.a === 0 || e.b === 0)) firstHit = e.a === 0 ? e.b : e.a;
    else if (e.kind === "rail") {
      if (firstHit !== null) railAfterHit = true;
      if (e.ball !== 0) rails.add(e.ball);
    } else if (e.kind === "pocket") pocketed.push({ ball: e.ball, pocket: e.pocket });
  }
  return { firstHit, pocketed, railAfterHit, railBalls: rails.size, scratched: pocketed.some(p => p.ball === 0) };
}

/**
 * Judge a shot.
 * @param before the balls as they were when the shot was taken
 * @param calledPocket the pocket called for the black (only matters on the black)
 */
export function judge(state: RulesState, before: Ball[], s: ShotSummary, calledPocket: number | null, names: [string, string] = ["Player 1", "Player 2"]): Outcome {
  const me = state.turn, them = other(me);
  const wasOnBlack = onBlack(state, before, me);
  const myGroup = state.groups[me];
  const objects = s.pocketed.filter(p => p.ball !== 0);
  const blackDown = objects.find(p => p.ball === 8);

  // Fouls, in the order a referee would call them.
  let foul: string | null = null;
  if (s.scratched) foul = "Scratch";
  else if (s.firstHit === null) foul = "No ball hit";
  else if (state.breakShot) {
    if (objects.length === 0 && s.railBalls < 4) foul = "Weak break: four balls must reach a cushion";
  } else if (myGroup === null) {
    if (s.firstHit === 8) foul = "Hit the black first";
  } else if (wasOnBlack ? s.firstHit !== 8 : groupOf(s.firstHit) !== myGroup) {
    foul = wasOnBlack ? "Hit the black first, it's your last ball" : `Hit ${myGroup === "solids" ? "a stripe" : "a solid"} first`;
  }
  if (!foul && !state.breakShot && objects.length === 0 && !s.railAfterHit) foul = "No ball reached a cushion";

  const next: RulesState = { ...state, groups: [...state.groups] as RulesState["groups"], breakShot: false, ballInHand: "none" };
  const result = (o: Partial<Outcome>): Outcome => ({ state: next, foul, message: "", again: false, assigned: null, respotBlack: false, ...o });

  // The black.
  if (blackDown) {
    if (state.breakShot) {
      // Down on the break: it comes back, and play carries on.
    } else {
      let reason = "";
      if (!wasOnBlack) reason = "Potted the black too early";
      else if (foul) reason = `Potted the black on a foul (${foul.toLowerCase()})`;
      else if (calledPocket !== null && blackDown.pocket !== calledPocket) reason = "The black went in the wrong pocket";
      if (reason) {
        next.winner = them;
        return result({ message: `${reason}. ${verb(names[them], "win")}!` });
      }
      next.winner = me;
      return result({ message: `${verb(names[me], "win")}!` });
    }
  }

  if (foul) {
    next.turn = them;
    next.ballInHand = "anywhere";
    return result({ message: `${foul}! ${names[them] === "You" ? "Your ball in hand" : `Ball in hand for ${names[them]}`}`, respotBlack: !!blackDown });
  }

  // Groups are decided by the first ball potted after the break.
  let assigned: Group | null = null;
  if (myGroup === null && !state.breakShot) {
    const first = objects.find(p => p.ball !== 8);
    if (first) {
      assigned = groupOf(first.ball) as Group;
      next.groups[me] = assigned;
      next.groups[them] = otherGroup(assigned);
    }
  }
  const nowMine = next.groups[me];
  const scored = state.breakShot || nowMine === null
    ? objects.some(p => p.ball !== 8)
    : objects.some(p => groupOf(p.ball) === nowMine);

  if (scored) {
    return result({
      again: true,
      assigned,
      respotBlack: !!blackDown,
      message: assigned ? `${verb(names[me], "take")} the ${assigned}` : "",
    });
  }
  next.turn = them;
  return result({ respotBlack: !!blackDown });
}
