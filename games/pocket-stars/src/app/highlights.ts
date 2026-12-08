/**
 * Highlights: the best shots played here (the ones that get a shout: doubles, combinations, banks,
 * kicks, long pots), kept to watch again. The physics plays a shot out the same way every time, so
 * a shot is kept as the table it was struck on and the stroke: where it was aimed, how hard, what
 * spin. Kept on this device, the best twelve.
 */
import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";
import type { Ball } from "../core/physics";

const key = `${PLATFORM.storagePrefix}.pocket-stars.highlights`;
export const KEEP = 12;

export interface Highlight {
  /** The shout ("Bank shot!") and how good it is (1–3). */
  text: string;
  level: number;
  /** When, who played it, and in what ("Practice", "vs Nova"). */
  at: number;
  who: string;
  where: string;
  /** The table as it was struck: each ball's number, where it was, and its pocket if it was down. */
  balls: [number, number, number, number | null][];
  aim: number;
  power: number;
  spin: [number, number];
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function valid(h: unknown): h is Highlight {
  const x = h as Highlight;
  return !!x && typeof x.text === "string" && num(x.level) && num(x.at) && typeof x.who === "string" && typeof x.where === "string"
    && num(x.aim) && num(x.power) && Array.isArray(x.spin) && x.spin.length === 2 && x.spin.every(num)
    && Array.isArray(x.balls) && x.balls.length > 1 && x.balls.some(b => Array.isArray(b) && b[0] === 0)
    && x.balls.every(b => Array.isArray(b) && b.length === 4 && num(b[0]) && num(b[1]) && num(b[2]) && (b[3] === null || num(b[3])));
}

/** The highlights kept, newest first. */
export function loadHighlights(): Highlight[] {
  const list = readJSON<unknown[]>(key, []);
  return Array.isArray(list) ? list.filter(valid).sort((a, b) => b.at - a.at) : [];
}

/**
 * Add a shot to a list: when it's full, the least of them (the lowest level, then the oldest) goes,
 * which may be the new one. Returns the list (newest first) and whether the shot made it.
 */
export function withHighlight(list: Highlight[], h: Highlight, keep = KEEP): { list: Highlight[]; kept: boolean } {
  const all = [...list, h];
  while (all.length > keep) {
    let worst = 0;
    for (let i = 1; i < all.length; i++) {
      const a = all[i], w = all[worst];
      if (a.level < w.level || (a.level === w.level && a.at < w.at)) worst = i;
    }
    all.splice(worst, 1);
  }
  return { list: all.sort((a, b) => b.at - a.at), kept: all.includes(h) };
}

/** Keep a shot if it's among the best. */
export function keepHighlight(h: Highlight): boolean {
  const r = withHighlight(loadHighlights(), h);
  if (r.kept) writeJSON(key, r.list);
  return r.kept;
}

/** The table a highlight was struck on, as balls. */
export const ballsOf = (h: Highlight): Ball[] =>
  h.balls.map(([n, x, y, pocket]) => ({ n, p: { x, y }, v: { x: 0, y: 0 }, s: { x: 0, y: 0 }, e: 0, pocket }));

/** A table as a highlight keeps it. */
export const keepBalls = (balls: Ball[]): Highlight["balls"] => balls.map(b => [b.n, b.p.x, b.p.y, b.pocket]);
