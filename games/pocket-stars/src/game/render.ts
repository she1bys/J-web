import type { Ball, Segment } from "../core/physics";
import { H, R, W, type Vec } from "../core/table";

/**
 * Where the table sits on screen, and the bits the 3D scene (three/table3d.ts) and the HUD share:
 * ball colours, each ball's turn as it rolls, and the shapes of the cloth, cue and aiming guide.
 * The camera looks straight down, so the plane through the balls' centres maps to the screen by
 * this one scale and offset; taps are turned back into table centimetres the same way.
 */

/** Wood around the cushions, and the cushion rubber, in cm. */
export const RAIL = 16;
export const CUSH = 2.6;
/** Room beside the foot rail for the ball-return rail, where potted balls line up (cm). */
export const TRAY = 13;

export interface View {
  /** css pixels per cm, on the plane through the balls' centres */
  k: number;
  ox: number;
  oy: number;
  /** Long side standing up (tall screens): the break end is at the bottom. */
  upright: boolean;
  dpr: number;
}

export function makeView(width: number, height: number, inset: { top: number; right: number; bottom: number; left: number }, dpr: number): View {
  const availW = Math.max(50, width - inset.left - inset.right);
  const availH = Math.max(50, height - inset.top - inset.bottom);
  // a little room beyond the rails, for the frame's sides seen in perspective, and (standing up)
  // the return rail past the foot end
  // (lying down, the table sits in the middle and the rail beside it uses the HUD's right margin)
  const upright = availH > availW * 1.15;
  const outerW = W + RAIL * 2 + 6 + (upright ? TRAY : 0), outerH = H + RAIL * 2 + 6;
  const [tw, th] = upright ? [outerH, outerW] : [outerW, outerH];
  const k = Math.min(availW / tw, availH / th);
  const ox = inset.left + (availW - tw * k) / 2 + (RAIL + 3) * k;
  // standing up, the foot end (and the return rail past it) is at the top
  const oy = inset.top + (availH - th * k) / 2 + (RAIL + 3 + (upright ? TRAY : 0)) * k;
  return { k, ox, oy, upright, dpr };
}

export function toScreen(v: View, p: Vec): Vec {
  return v.upright ? { x: v.ox + p.y * v.k, y: v.oy + (W - p.x) * v.k } : { x: v.ox + p.x * v.k, y: v.oy + p.y * v.k };
}

export function toTable(v: View, x: number, y: number): Vec {
  return v.upright ? { x: W - (y - v.oy) / v.k, y: (x - v.ox) / v.k } : { x: (x - v.ox) / v.k, y: (y - v.oy) / v.k };
}

// ————— Balls —————

export const BALL_COLORS: Record<number, string> = {
  0: "#f6f3ea", 1: "#f9c01b", 2: "#1f5fd6", 3: "#e2352a", 4: "#6a3fc7", 5: "#ff7a1a", 6: "#148a4a", 7: "#8a2424", 8: "#141414",
};
export const colorOf = (n: number): string => BALL_COLORS[n > 8 ? n - 8 : n];

/** How a ball is turned as it rolls: its body-to-table rotation (row major; z points down into the table). */
export class BallArt {
  rot = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  constructor(readonly n: number, random: () => number = Math.random) {
    // Start each ball turned a different way, numbers mostly facing up.
    this.turn((random() - 0.5) * 0.9, (random() - 0.5) * 0.9, random() * Math.PI * 2);
    this.turn(0, Math.PI / 2 * (random() < 0.5 ? 1 : -1) * 0.85, 0);
  }

  /** Turn by a small rotation vector (radians about table x, y, z). */
  turn(ax: number, ay: number, az: number): void {
    const angle = Math.hypot(ax, ay, az);
    if (angle < 1e-6) return;
    const x = ax / angle, y = ay / angle, z = az / angle;
    const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
    const m = [
      t * x * x + c, t * x * y - s * z, t * x * z + s * y,
      t * x * y + s * z, t * y * y + c, t * y * z - s * x,
      t * x * z - s * y, t * y * z + s * x, t * z * z + c,
    ];
    const r = this.rot;
    const out = new Array<number>(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[i * 3 + j] = m[i * 3] * r[j] + m[i * 3 + 1] * r[3 + j] + m[i * 3 + 2] * r[6 + j];
    // Keep it a clean rotation (tiny errors build up over thousands of frames).
    for (let j = 0; j < 3; j++) {
      const n = Math.hypot(out[j], out[3 + j], out[6 + j]);
      out[j] /= n; out[3 + j] /= n; out[6 + j] /= n;
    }
    this.rot = out;
  }

  /** Roll along with the ball's spin for dt seconds. */
  roll(b: Ball, dt: number): void {
    // Spin about each axis, from the ball's roll (s) and side spin (e). z points down into the table.
    this.turn((b.s.y / R) * dt, (-b.s.x / R) * dt, (b.e / R) * dt);
  }
}

// ————— Looks and the guide —————

export interface Cloth { cloth: string; dark: string }

/**
 * Where the table stands: the colour beyond it (from above, and the dark it fades into from a
 * player's eye), the carpet, the light from the sky and the floor, the lamp over the table and
 * its pool of light, and the low lamps on the two long sides.
 */
export interface Room {
  bg: string; fog: string; floor: string; sky: string; ground: string; key: string; pool: string; side: [string, string];
  /** The floor's own pattern (none: the club's carpet), and how much it glows of itself. */
  pattern?: { kind: "carpet" | "tiles" | "grid" | "boards"; base: string; line: string; glow: number };
}

/** The club: as the table has always stood. */
export const CLUB_ROOM: Room = {
  bg: "#0b1233", fog: "#050609", floor: "#2f3352", sky: "#d8c9a8", ground: "#120d06",
  key: "#ffd793", pool: "#ffcc6e", side: ["#ffb24e", "#ffb24e"],
};
export type { CueLook } from "./three/models";

export interface Guide {
  from: Vec;
  /** Where the cue ball centre is when it first touches something. */
  contact: Vec;
  target: Ball | null;
  legal: boolean;
  angle: number;
  /** Short straight lines: where the object ball goes, and where the cue ball goes off it (shotGuide). */
  objLine: Segment | null;
  cueLine: Segment | null;
}
