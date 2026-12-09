/**
 * The table, top down, in centimetres. x runs along the long side to the right, y runs down.
 * (0, 0) is the top-left corner of the cloth inside the cushions. The playing area is a standard
 * 8-foot table's (224 × 112 cm), the size of the table model it is drawn with. The balls are drawn
 * and played a little bigger than real ones (70 mm across rather than 57) so they read well on a
 * small screen against the pockets; the pockets catch a little more generously than a real one's
 * so shots feel fair.
 */

export interface Vec { x: number; y: number }

export const W = 224;
export const H = 112;
/** Ball radius. */
export const R = 3.5;

/** The cue ball starts here, and must be placed behind the head string (x < HEAD_X) for the break. */
export const HEAD_X = W / 4;
/** Where the front ball of the rack sits. */
export const FOOT: Vec = { x: (W * 3) / 4, y: H / 2 };

/** A straight piece of cushion; balls bounce off its line and round off its ends. */
export interface Segment {
  a: Vec; b: Vec; /** unit normal pointing into the table */ n: Vec;
  /** a pocket's jaw (its facing), which takes a ball differently from a cushion (physics.ts) */ jaw?: boolean;
}

export interface Pocket {
  id: number; x: number; y: number;
  /** a ball whose centre gets this close drops */ r: number;
  /** where the mouth opens, for aiming */ mouth: Vec;
  corner: boolean;
  /** The middle of the hole as the table shows it: a ball whose centre is over it tips in. */
  hole: Vec;
}

/** How near the middle of a pocket's visible hole a ball's centre must come for it to tip in. */
export const HOLE_TIP = 5.3;

/** How far the cushions stop short of a corner, along each rail. */
const CORNER_GAP = 9.6;
/** Half the width of a side pocket's opening. */
const SIDE_GAP = 6.9;

function seg(ax: number, ay: number, bx: number, by: number, inside: Vec, jaw = false): Segment {
  const dx = bx - ax, dy = by - ay;
  const len = Math.hypot(dx, dy);
  let n = { x: -dy / len, y: dx / len };
  // Point the normal towards the given inside point.
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  if ((inside.x - mx) * n.x + (inside.y - my) * n.y < 0) n = { x: -n.x, y: -n.y };
  return jaw ? { a: { x: ax, y: ay }, b: { x: bx, y: by }, n, jaw } : { a: { x: ax, y: ay }, b: { x: bx, y: by }, n };
}

function buildCushions(): Segment[] {
  const c = CORNER_GAP, s = SIDE_GAP;
  const mid = { x: W / 2, y: H / 2 };
  const out: Segment[] = [];
  // Long rails, split by the side pockets, with jaws angled into each pocket.
  for (const y of [0, H]) {
    const o = y === 0 ? -1 : 1; // outward
    out.push(seg(c, y, W / 2 - s, y, mid), seg(W / 2 + s, y, W - c, y, mid));
    // Corner jaws
    out.push(seg(c, y, c - 4.6, y + o * 4.2, mid, true), seg(W - c, y, W - c + 4.6, y + o * 4.2, mid, true));
    // Side jaws: they turn in a little, then run straight back.
    out.push(seg(W / 2 - s, y, W / 2 - s + 1.4, y + o * 5, mid, true), seg(W / 2 + s, y, W / 2 + s - 1.4, y + o * 5, mid, true));
  }
  for (const x of [0, W]) {
    const o = x === 0 ? -1 : 1;
    out.push(seg(x, c, x, H - c, mid));
    out.push(seg(x, c, x + o * 4.2, c - 4.6, mid, true), seg(x, H - c, x + o * 4.2, H - c + 4.6, mid, true));
  }
  return out;
}

export const CUSHIONS: Segment[] = buildCushions();

export const POCKETS: Pocket[] = [
  { id: 0, x: -2.4, y: -2.4, r: 5.9, mouth: { x: 2.2, y: 2.2 }, corner: true, hole: { x: -0.4, y: -0.4 } },
  { id: 1, x: W / 2, y: -3.8, r: 5.2, mouth: { x: W / 2, y: 1.2 }, corner: false, hole: { x: W / 2, y: -4.4 } },
  { id: 2, x: W + 2.4, y: -2.4, r: 5.9, mouth: { x: W - 2.2, y: 2.2 }, corner: true, hole: { x: W + 0.4, y: -0.4 } },
  { id: 3, x: W + 2.4, y: H + 2.4, r: 5.9, mouth: { x: W - 2.2, y: H - 2.2 }, corner: true, hole: { x: W + 0.4, y: H + 0.4 } },
  { id: 4, x: W / 2, y: H + 3.8, r: 5.2, mouth: { x: W / 2, y: H - 1.2 }, corner: false, hole: { x: W / 2, y: H + 4.4 } },
  { id: 5, x: -2.4, y: H + 2.4, r: 5.9, mouth: { x: 2.2, y: H - 2.2 }, corner: true, hole: { x: -0.4, y: H + 0.4 } },
];

/** The diamonds on the rails, as fractions along each side (for drawing). */
export const DIAMONDS = [1 / 8, 2 / 8, 3 / 8, 5 / 8, 6 / 8, 7 / 8];

/** The point on a segment closest to p. */
export function closestOnSegment(p: Vec, s: Segment): Vec {
  const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
  const t = Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / (dx * dx + dy * dy)));
  return { x: s.a.x + dx * t, y: s.a.y + dy * t };
}

/** Is a ball centre here fully on the cloth, clear of every cushion? */
export function onCloth(p: Vec, margin = 0): boolean {
  const m = R + margin;
  return p.x >= m && p.x <= W - m && p.y >= m && p.y <= H - m;
}
