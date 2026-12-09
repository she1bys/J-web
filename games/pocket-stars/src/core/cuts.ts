/**
 * The cut trainer: one object ball, one pocket to put it in, and the cue ball set for a cut of a
 * given angle (how far the object ball's path turns from the cue ball's: 0° is dead straight).
 * A session is twenty shots, four at each band of angles, and the result is how often each band
 * went in. Layouts come from a random source, so a seeded one gives the same session every time.
 */
import { POCKETS, R, W, H, onCloth, type Vec } from "./table";

/** The bands of cut angle, in degrees. */
export const CUT_BANDS: [number, number][] = [[0, 15], [15, 30], [30, 45], [45, 60], [60, 75]];
export const CUT_SHOTS = 20;

export const bandName = (i: number): string => `${CUT_BANDS[i][0]}–${CUT_BANDS[i][1]}°`;

export interface CutLayout {
  cue: Vec;
  obj: Vec;
  /** The pocket the ball's to go in. */
  pocket: number;
  /** The cut, in degrees, and its band. */
  cut: number;
  band: number;
}

const unit = (v: Vec): Vec => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
const rotate = (v: Vec, a: number): Vec => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });

/** Where the cue ball must be when it touches the object ball to send it straight at the pocket. */
export function ghostBall(obj: Vec, pocket: number): Vec {
  const u = unit({ x: POCKETS[pocket].mouth.x - obj.x, y: POCKETS[pocket].mouth.y - obj.y });
  return { x: obj.x - u.x * 2 * R, y: obj.y - u.y * 2 * R };
}

/** A cut in a band of angles: the object ball out from a pocket, the cue ball back along the cut. */
export function cutLayout(band: number, random: () => number = Math.random): CutLayout {
  const [lo, hi] = CUT_BANDS[band];
  for (;;) {
    const pk = POCKETS[Math.floor(random() * POCKETS.length)];
    // into the table from the pocket: corners along the diagonal, sides straight out
    const base = pk.corner ? Math.atan2(Math.sign(H / 2 - pk.mouth.y), Math.sign(W / 2 - pk.mouth.x)) : pk.mouth.y < H / 2 ? Math.PI / 2 : -Math.PI / 2;
    const spread = (pk.corner ? 28 : 32) * (Math.PI / 180);
    const into = base + (random() * 2 - 1) * spread;
    const dObj = 22 + random() * 60;
    const obj = { x: pk.mouth.x + Math.cos(into) * dObj, y: pk.mouth.y + Math.sin(into) * dObj };
    const u = unit({ x: pk.mouth.x - obj.x, y: pk.mouth.y - obj.y });
    const ghost = { x: obj.x - u.x * 2 * R, y: obj.y - u.y * 2 * R };
    const cut = lo + random() * (hi - lo);
    const v = rotate(u, (random() < 0.5 ? -1 : 1) * cut * (Math.PI / 180));
    const dCue = 25 + random() * 55;
    const cue = { x: ghost.x - v.x * dCue, y: ghost.y - v.y * dCue };
    if (!onCloth(obj, 4) || !onCloth(cue, 4)) continue;
    if (Math.hypot(cue.x - obj.x, cue.y - obj.y) < 2 * R + 4) continue;
    return { cue, obj, pocket: pk.id, cut: Math.round(cut), band };
  }
}

/** A session's twenty bands, four of each, shuffled. */
export function cutSession(random: () => number = Math.random): number[] {
  const bands = Array.from({ length: CUT_SHOTS }, (_, i) => i % CUT_BANDS.length);
  for (let i = bands.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [bands[i], bands[j]] = [bands[j], bands[i]];
  }
  return bands;
}

/** Tries and pots in each band. */
export type CutRecord = { tries: number; made: number }[];

export const blankCuts = (): CutRecord => CUT_BANDS.map(() => ({ tries: 0, made: 0 }));

/** Count a shot in a record (a new record is returned). */
export function countCut(rec: CutRecord, band: number, made: boolean): CutRecord {
  return rec.map((r, i) => (i === band ? { tries: r.tries + 1, made: r.made + (made ? 1 : 0) } : r));
}

/** Two records added together (the session into the all-time one). */
export const addCuts = (a: CutRecord, b: CutRecord): CutRecord => a.map((r, i) => ({ tries: r.tries + (b[i]?.tries ?? 0), made: r.made + (b[i]?.made ?? 0) }));
