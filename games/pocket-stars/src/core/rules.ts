import type { Ball, SimEvent } from "./physics";

/**
 * The rules of each kind of game.
 *
 * - **8-ball**: two players; one takes the solids (1–7), the other the stripes (9–15), decided by
 *   the first ball potted after the break. Pot all of yours, then the black into the pocket you
 *   called. Fouls hand the cue ball to the other player, to place anywhere.
 * - **9-ball**: balls 1–9; the cue ball must hit the lowest ball on the table first. Pot the 9 on
 *   a legal shot (in any order, even off the break) to win. Fouls give ball in hand.
 * - **Practice**: one player, a full rack, no opponent: clear the table at your own pace.
 * - **Challenge**: one player, a set layout, a few shots to pot the target balls (`challenges.ts`).
 */

export type Group = "solids" | "stripes";
export type Seat = 0 | 1;
export type Variant = "eight" | "nine" | "ten" | "straight" | "practice" | "challenge";

export interface RulesState {
  turn: Seat;
  groups: [Group | null, Group | null];
  /** The opening shot of the rack. */
  breakShot: boolean;
  /** Where the player to shoot may put the cue ball: nowhere (it stays), behind the head string, anywhere. */
  ballInHand: "none" | "kitchen" | "anywhere";
  winner: Seat | null;
  /** The kind of game (absent in games saved before there were others: 8-ball). */
  game?: Variant;
  /** Solo games: the cue ball may be moved before every shot. */
  freeCue?: boolean;
  /** Challenges: the balls must go down lowest first (the cue ball hits the lowest first). */
  ordered?: boolean;
  /** Challenges: balls that must stay on the table. */
  avoid?: number[];
  /** Challenges: shots left. */
  shotsLeft?: number;
  /** Position drills: the ring the cue ball must stop in when the table's cleared (centre, radius). */
  target?: { x: number; y: number; r: number };
  /** Practice: balls were moved by hand (a clearance then sets no record). */
  arranged?: boolean;
  /** Straight pool: each player's points, and the points to win. */
  points?: [number, number];
  goal?: number;
}

/** Straight pool: the points that win unless the game says otherwise. */
export const STRAIGHT_GOAL = 25;

export const variantOf = (s: RulesState): Variant => s.game ?? "eight";
/** One player against the table, not two against each other. */
export const solo = (s: RulesState): boolean => s.game === "practice" || s.game === "challenge";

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
  /** A ball that comes back to the foot spot (the black on the break, the 9 on a foul). */
  respot: number | null;
}

/** "You win" but "Nova wins". */
const verb = (name: string, v: string) => `${name} ${name === "You" ? v : `${v}s`}`;

export const groupOf = (n: number): Group | "black" | "cue" => (n === 0 ? "cue" : n === 8 ? "black" : n < 8 ? "solids" : "stripes");
export const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
export const otherGroup = (g: Group): Group => (g === "solids" ? "stripes" : "solids");

export function newRules(first: Seat = 0, game: Variant = "eight"): RulesState {
  const r: RulesState = { turn: first, groups: [null, null], breakShot: true, ballInHand: "kitchen", winner: null };
  if (game !== "eight") r.game = game;
  if (game === "practice" || game === "challenge") r.turn = 0;
  if (game === "challenge") { r.breakShot = false; r.ballInHand = "none"; }
  if (game === "straight") { r.points = [0, 0]; r.goal = STRAIGHT_GOAL; }
  return r;
}

/** The lowest numbered object ball on the table (the one to hit first in 9-ball). */
export function lowest(balls: Ball[], skip: number[] = []): number | null {
  let n: number | null = null;
  for (const b of balls) if (b.n !== 0 && b.pocket === null && !skip.includes(b.n) && (n === null || b.n < n)) n = b.n;
  return n;
}

/** Balls of a group still on the table. */
export function left(balls: Ball[], group: Group): number[] {
  return balls.filter(b => b.pocket === null && groupOf(b.n) === group).map(b => b.n);
}

/** Is this seat shooting at the black? */
export function onBlack(state: RulesState, balls: Ball[], seat: Seat = state.turn): boolean {
  // 10-ball: the 10 is the last ball, and its pocket is called like the black's
  if (variantOf(state) === "ten") return !state.breakShot && lowest(balls) === 10;
  // straight pool: every shot after the break is called
  if (variantOf(state) === "straight") return !state.breakShot;
  if (variantOf(state) !== "eight") return false;
  const g = state.groups[seat];
  return g !== null && left(balls, g).length === 0;
}

/** Which balls the player may hit first. */
export function legalTargets(state: RulesState, balls: Ball[]): number[] {
  const game = variantOf(state);
  if (game === "nine" || game === "ten" || state.ordered) {
    const n = lowest(balls, state.avoid);
    return n === null ? [] : [n];
  }
  if (game === "practice" || game === "challenge" || game === "straight") {
    const live = balls.filter(b => b.pocket === null && b.n !== 0).map(b => b.n);
    const ok = live.filter(n => !state.avoid?.includes(n));
    return ok.length ? ok : live;
  }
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
/**
 * The shot clock ran out: a foul, and the other player comes to the table with the cue ball in
 * hand (behind the head string if it was still the break, which they now take).
 */
export function timeOut(state: RulesState, names: [string, string] = ["Player 1", "Player 2"]): Outcome {
  const them = other(state.turn);
  const next: RulesState = { ...state, groups: [...state.groups] as RulesState["groups"], turn: them, ballInHand: state.breakShot ? "kitchen" : "anywhere" };
  // (straight pool: a foul like any other, so it costs a point)
  if (state.points) { next.points = [...state.points] as [number, number]; next.points[state.turn] -= 1; }
  return {
    state: next, foul: "Out of time", message: `Out of time! Ball in hand for ${names[them]}`,
    again: false, assigned: null, respotBlack: false, respot: null,
  };
}

export function judge(state: RulesState, before: Ball[], s: ShotSummary, calledPocket: number | null, names: [string, string] = ["Player 1", "Player 2"]): Outcome {
  const game = variantOf(state);
  if (game === "nine") return judgeNine(state, before, s, names);
  if (game === "ten") return judgeTen(state, before, s, calledPocket, names);
  if (game === "straight") return judgeStraight(state, s, calledPocket, names);
  if (game === "practice" || game === "challenge") return judgeSolo(state, before, s);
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
  const result = (o: Partial<Outcome>): Outcome => {
    const out: Outcome = { state: next, foul, message: "", again: false, assigned: null, respotBlack: false, respot: null, ...o };
    if (out.respotBlack) out.respot = 8;
    return out;
  };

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

/** "Ball in hand for Nova", or "Your ball in hand". */
const handFor = (name: string) => (name === "You" ? "Your ball in hand" : `Ball in hand for ${name}`);

/** 9-ball: the lowest ball first; the 9 down on a legal shot wins. */
function judgeNine(state: RulesState, before: Ball[], s: ShotSummary, names: [string, string]): Outcome {
  const me = state.turn, them = other(me);
  const low = lowest(before);
  const objects = s.pocketed.filter(p => p.ball !== 0);
  const nineDown = objects.some(p => p.ball === 9);

  let foul: string | null = null;
  if (s.scratched) foul = "Scratch";
  else if (s.firstHit === null) foul = "No ball hit";
  else if (s.firstHit !== low) foul = `Hit the ${low} first`;
  else if (state.breakShot) {
    if (objects.length === 0 && s.railBalls < 4) foul = "Weak break: four balls must reach a cushion";
  } else if (objects.length === 0 && !s.railAfterHit) foul = "No ball reached a cushion";

  const next: RulesState = { ...state, groups: [null, null], breakShot: false, ballInHand: "none" };
  const result = (o: Partial<Outcome>): Outcome => ({ state: next, foul, message: "", again: false, assigned: null, respotBlack: false, respot: null, ...o });

  if (nineDown && !foul) {
    next.winner = me;
    return result({ message: `${state.breakShot ? "The 9 on the break! " : ""}${verb(names[me], "win")}!` });
  }
  if (foul) {
    next.turn = them;
    next.ballInHand = "anywhere";
    // the 9 potted on a foul comes back
    return result({ message: `${foul}! ${handFor(names[them])}`, respot: nineDown ? 9 : null });
  }
  if (objects.length) return result({ again: true });
  next.turn = them;
  return result({});
}

/**
 * 10-ball: the lowest ball first, and the 10 wins only as the last ball, in the pocket called for
 * it. A 10 down any other way (on the break, early, in the wrong pocket, on a foul) comes back to
 * the foot spot; down in the wrong pocket as the last ball, it also ends the visit.
 */
function judgeTen(state: RulesState, before: Ball[], s: ShotSummary, calledPocket: number | null, names: [string, string]): Outcome {
  const me = state.turn, them = other(me);
  const low = lowest(before);
  const objects = s.pocketed.filter(p => p.ball !== 0);
  const ten = objects.find(p => p.ball === 10);

  let foul: string | null = null;
  if (s.scratched) foul = "Scratch";
  else if (s.firstHit === null) foul = "No ball hit";
  else if (s.firstHit !== low) foul = `Hit the ${low} first`;
  else if (state.breakShot) {
    if (objects.length === 0 && s.railBalls < 4) foul = "Weak break: four balls must reach a cushion";
  } else if (objects.length === 0 && !s.railAfterHit) foul = "No ball reached a cushion";

  const next: RulesState = { ...state, groups: [null, null], breakShot: false, ballInHand: "none" };
  const result = (o: Partial<Outcome>): Outcome => ({ state: next, foul, message: "", again: false, assigned: null, respot: ten ? 10 : null, respotBlack: false, ...o });

  if (foul) {
    next.turn = them;
    next.ballInHand = "anywhere";
    return result({ message: `${foul}! ${handFor(names[them])}` });
  }
  const last = low === 10;
  if (ten && last && (calledPocket === null || ten.pocket === calledPocket)) {
    next.winner = me;
    return result({ message: `${verb(names[me], "win")}!`, respot: null });
  }
  if (ten && last) {
    next.turn = them;
    return result({ message: `Wrong pocket! The 10 comes back up, ${names[them] === "You" ? "your" : `${names[them]}'s`} turn` });
  }
  const others = objects.filter(p => p.ball !== 10);
  if (others.length) return result({ again: true, message: ten ? "The 10 comes back up: it only counts as the last ball" : "" });
  next.turn = them;
  return result({ message: ten ? "The 10 comes back up: it only counts as the last ball" : "" });
}

/**
 * Straight pool (14.1, kept simple): any ball, but every shot after the break names a pocket. A
 * ball in that pocket keeps you at the table, and every ball the shot potted is a point; a shot
 * that misses the call scores nothing and ends the turn. A foul costs a point and gives ball in
 * hand. First to the goal wins. (The re-rack when one ball is left is `finishShot`'s.)
 */
function judgeStraight(state: RulesState, s: ShotSummary, calledPocket: number | null, names: [string, string]): Outcome {
  const me = state.turn, them = other(me);
  const objects = s.pocketed.filter(p => p.ball !== 0);
  let foul: string | null = null;
  if (s.scratched) foul = "Scratch";
  else if (s.firstHit === null) foul = "No ball hit";
  else if (state.breakShot) {
    if (objects.length === 0 && s.railBalls < 4) foul = "Weak break: four balls must reach a cushion";
  } else if (objects.length === 0 && !s.railAfterHit) foul = "No ball reached a cushion";

  const points: [number, number] = [...(state.points ?? [0, 0])] as [number, number];
  const goal = state.goal ?? STRAIGHT_GOAL;
  const next: RulesState = { ...state, groups: [null, null], breakShot: false, ballInHand: "none", points };
  const result = (o: Partial<Outcome>): Outcome => ({ state: next, foul, message: "", again: false, assigned: null, respotBlack: false, respot: null, ...o });
  const pts = (n: number) => `${n} point${n === 1 ? "" : "s"}`;

  if (foul) {
    points[me] -= 1;
    next.turn = them;
    next.ballInHand = "anywhere";
    return result({ message: `${foul}! Minus a point. ${handFor(names[them])}` });
  }
  const made = state.breakShot ? objects.length > 0 : objects.some(p => p.pocket === calledPocket);
  if (!made) {
    next.turn = them;
    return result({ message: objects.length ? "Not in the called pocket: no points" : "" });
  }
  points[me] += objects.length;
  if (points[me] >= goal) {
    next.winner = me;
    return result({ message: `${verb(names[me], "reach")} ${goal}. ${verb(names[me], "win")}!` });
  }
  return result({ again: true, message: objects.length > 1 ? `${pts(objects.length)}!` : "" });
}

/** Practice and challenges: one player, no opponent to hand the table to. */
function judgeSolo(state: RulesState, before: Ball[], s: ShotSummary): Outcome {
  const challenge = state.game === "challenge";
  const objects = s.pocketed.filter(p => p.ball !== 0);
  const low = state.ordered ? lowest(before, state.avoid) : null;
  const avoided = objects.find(p => state.avoid?.includes(p.ball));

  let foul: string | null = null;
  if (s.scratched) foul = "Scratch";
  else if (s.firstHit === null) foul = "No ball hit";
  else if (low !== null && s.firstHit !== low) foul = `Hit the ${low} first`;
  if (challenge && avoided) foul = `The ${avoided.ball === 8 ? "black" : avoided.ball} must stay up`;

  const next: RulesState = { ...state, groups: [null, null], turn: 0, breakShot: false, ballInHand: state.freeCue ? "anywhere" : "none" };
  if (challenge) next.shotsLeft = Math.max(0, (state.shotsLeft ?? 1) - 1);
  const result = (o: Partial<Outcome>): Outcome => ({ state: next, foul, message: "", again: true, assigned: null, respotBlack: false, respot: null, ...o });
  const after = before.map(b => ({ ...b, pocket: b.pocket ?? (s.pocketed.find(p => p.ball === b.n) ? -1 : null) }));
  const targets = after.filter(b => b.n !== 0 && b.pocket === null && !state.avoid?.includes(b.n));

  if (challenge) {
    // A scratch, a ball that must stay up going down, or a ball down out of order ends the try;
    // a plain miss only costs the shot.
    const ends = s.scratched || !!avoided || (low !== null && s.firstHit !== low && objects.length > 0);
    if (foul && ends) {
      next.winner = 1;
      return result({ again: false, message: `${foul}!` });
    }
    if (foul) {
      if (next.shotsLeft === 0) { next.winner = 1; return result({ again: false, message: "Out of shots!" }); }
      return result({ foul: null, message: `${foul === "No ball hit" ? "Missed" : foul}: that's a shot gone` });
    }
    if (targets.length === 0) {
      next.winner = 0;
      return result({ message: "Cleared!" });
    }
    if (next.shotsLeft === 0) {
      next.winner = 1;
      return result({ again: false, message: "Out of shots!" });
    }
    return result({});
  }

  // Practice: clear the table. A scratch puts the cue ball back in hand.
  if (targets.length === 0 && !s.scratched) {
    next.winner = 0;
    return result({ message: "Table cleared!" });
  }
  if (s.scratched) next.ballInHand = "anywhere";
  // the last ball down with the cue ball: it comes back up, or there'd be nothing left to play
  const last = objects[objects.length - 1];
  if (targets.length === 0 && last) return result({ message: "Scratch! The last ball comes back up", respot: last.ball });
  return result({ message: foul ? `${foul}!` : "" });
}
