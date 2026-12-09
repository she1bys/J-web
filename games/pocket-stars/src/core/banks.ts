/**
 * The bank trainer: ten one-cushion banks. The object ball must come off the long cushion across
 * the table and into the lit pocket on the other side. A layout is built from the pocket: its mouth
 * mirrored in the cushion gives the line to send the ball along; then it's checked with the real
 * physics (cushions don't bounce like mirrors), and only one that can be made is kept, with a
 * stroke that makes it.
 */
import { cloneBalls, newBall, simulate, strike, type Ball } from "./physics";
import { H, POCKETS, R, W, onCloth, type Vec } from "./table";

export const BANK_SHOTS = 10;

export interface BankLayout {
  cue: Vec;
  obj: Vec;
  pocket: number;
  /** A stroke that makes it (for the tests, and a hint). */
  aim: number;
  power: number;
}

const unit = (v: Vec): Vec => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
const rotate = (v: Vec, a: number): Vec => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });

/** Where the long cushions are clear of the pockets (with room to spare), for the bounce. */
function onRail(x: number): boolean {
  const gap = 18;
  return (x > gap && x < W / 2 - gap) || (x > W / 2 + gap && x < W - gap);
}

/** Does this stroke put the 1 in the pocket, the cue ball staying up? */
export function makes(cue: Vec, obj: Vec, pocket: number, aim: number, power: number): boolean {
  const balls: Ball[] = [newBall(0, cue.x, cue.y), newBall(1, obj.x, obj.y)];
  const sim = cloneBalls(balls);
  strike(sim[0], aim, power, 0, 0);
  simulate(sim, 12);
  return sim[1].pocket === pocket && sim[0].pocket === null;
}

export function bankLayout(random: () => number = Math.random): BankLayout {
  for (let tries = 0; tries < 400; tries++) {
    const pk = POCKETS[Math.floor(random() * POCKETS.length)];
    const top = pk.mouth.y < H / 2;
    // off the long cushion across the table: the bottom one for a pocket on the top rail
    const line = top ? H - R : R;
    const mirror = { x: pk.mouth.x, y: 2 * line - pk.mouth.y };
    const obj = { x: 30 + random() * (W - 60), y: top ? H * (0.45 + random() * 0.35) : H * (0.2 + random() * 0.35) };
    const d = unit({ x: mirror.x - obj.x, y: mirror.y - obj.y });
    if (Math.abs(d.y) < 0.4) continue;
    const t = (line - obj.y) / d.y;
    const hit = obj.x + d.x * t;
    if (!onRail(hit)) continue;
    const ghost = { x: obj.x - d.x * 2 * R, y: obj.y - d.y * 2 * R };
    const cut = random() * 22 * (Math.PI / 180) * (random() < 0.5 ? -1 : 1);
    const v = rotate(d, cut);
    const cue = { x: ghost.x - v.x * (25 + random() * 40), y: ghost.y - v.y * (25 + random() * 40) };
    if (!onCloth(obj, 6) || !onCloth(cue, 6) || Math.hypot(cue.x - obj.x, cue.y - obj.y) < 2 * R + 6) continue;
    const base = Math.atan2(ghost.y - cue.y, ghost.x - cue.x);
    for (const power of [0.5, 0.62, 0.42]) {
      for (let k = 0; k <= 24; k++) {
        const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.004;
        if (makes(cue, obj, pk.id, base + off, power)) return { cue, obj, pocket: pk.id, aim: base + off, power };
      }
    }
  }
  // (never in practice: a plain straight bank across the middle)
  const pk = POCKETS[4];
  const obj = { x: W / 2 + 30, y: H * 0.35 }, cue = { x: W / 2 + 70, y: H * 0.3 };
  return { cue, obj, pocket: pk.id, aim: Math.atan2(obj.y - cue.y, obj.x - cue.x), power: 0.5 };
}
