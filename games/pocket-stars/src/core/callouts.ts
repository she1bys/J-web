import type { SimEvent } from "./physics";

/**
 * Shots worth a shout: a double (or more), a combination, a bank, a kick, a long pot. Read from
 * the shot's events; the caller only asks for legal pots (no foul). The best one wins.
 */

export interface Callout {
  /** For the table: "Bank shot!" */
  text: string;
  /** How special, 1–3 (louder and bigger the higher). */
  level: number;
}

/**
 * @param events the shot's events, in order
 * @param distance how far each potted ball rolled to its pocket (cm), by number
 */
export function callout(events: readonly SimEvent[], distance: Map<number, number> = new Map()): Callout | null {
  const pots = events.filter((e): e is Extract<SimEvent, { kind: "pocket" }> => e.kind === "pocket" && e.ball !== 0);
  if (pots.length === 0) return null;
  if (pots.length >= 3) return { text: pots.length === 3 ? "Triple!" : `${pots.length} in one!`, level: 3 };
  if (pots.length === 2) return { text: "Double!", level: 2 };

  const n = pots[0].ball;
  const at = events.indexOf(pots[0]);
  const before = events.slice(0, at);
  // the first ball that touched the potted one: not the cue ball, so another ball sent it in
  const firstTouch = before.find((e): e is Extract<SimEvent, { kind: "hit" }> => e.kind === "hit" && (e.a === n || e.b === n));
  const by = firstTouch ? (firstTouch.a === n ? firstTouch.b : firstTouch.a) : null;
  if (by !== null && by !== 0) return { text: "Combination!", level: 2 };
  // it came off a cushion after it was hit, on its way in
  const hitAt = firstTouch ? before.indexOf(firstTouch) : -1;
  if (hitAt >= 0 && before.slice(hitAt).some(e => e.kind === "rail" && e.ball === n)) return { text: "Bank shot!", level: 2 };
  // the cue ball went off a cushion before it reached any ball
  const firstHit = before.findIndex(e => e.kind === "hit" && (e.a === 0 || e.b === 0));
  if (firstHit > 0 && before.slice(0, firstHit).some(e => e.kind === "rail" && e.ball === 0)) return { text: "Kick shot!", level: 2 };
  const d = distance.get(n) ?? 0;
  if (d >= 150) return { text: "Long pot!", level: 1 };
  return null;
}
