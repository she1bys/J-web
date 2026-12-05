import type { Ball } from "../core/physics";
import { CUSHIONS, DIAMONDS, FOOT, H, HEAD_X, POCKETS, R, W, type Vec } from "../core/table";

/**
 * Drawing, in a flat 2D style: solid colours and clean outlines on black. Everything is drawn in
 * table centimetres through a transform, so the same code draws the table across a wide screen
 * or standing up on a tall one.
 */

/** Wood (well, black frame) around the cushions, and the cushion rubber, in cm. */
export const RAIL = 11;
export const CUSH = 2.6;

export interface View {
  /** css pixels per cm */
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
  const outerW = W + RAIL * 2, outerH = H + RAIL * 2;
  const upright = availH > availW * 1.15;
  const [tw, th] = upright ? [outerH, outerW] : [outerW, outerH];
  const k = Math.min(availW / tw, availH / th);
  const ox = inset.left + (availW - tw * k) / 2 + RAIL * k;
  const oy = inset.top + (availH - th * k) / 2 + RAIL * k;
  return { k, ox, oy, upright, dpr };
}

/** Set a canvas context to draw in table centimetres. */
export function useView(ctx: CanvasRenderingContext2D, v: View): void {
  const s = v.dpr;
  if (v.upright) ctx.setTransform(0, -v.k * s, v.k * s, 0, v.ox * s, (v.oy + W * v.k) * s);
  else ctx.setTransform(v.k * s, 0, 0, v.k * s, v.ox * s, v.oy * s);
}

export function toScreen(v: View, p: Vec): Vec {
  return v.upright ? { x: v.ox + p.y * v.k, y: v.oy + (W - p.x) * v.k } : { x: v.ox + p.x * v.k, y: v.oy + p.y * v.k };
}

export function toTable(v: View, x: number, y: number): Vec {
  return v.upright ? { x: W - (y - v.oy) / v.k, y: (x - v.ox) / v.k } : { x: (x - v.ox) / v.k, y: (y - v.oy) / v.k };
}

/**
 * The light: above the table, towards the top-left of the screen. As a unit vector in table
 * coordinates (z points down into the table), from the surface towards the lamp.
 */
export function lightOf(v: View): [number, number, number] {
  const sx = -0.42, sy = -0.52, sz = -0.74;
  // Screen directions turn with the table when it stands up.
  const [x, y] = v.upright ? [-sy, sx] : [sx, sy];
  const l = Math.hypot(x, y, sz);
  return [x / l, y / l, sz / l];
}

// ————— Balls —————

export const BALL_COLORS: Record<number, string> = {
  0: "#f6f3ea", 1: "#f9c01b", 2: "#1f5fd6", 3: "#e2352a", 4: "#6a3fc7", 5: "#ff7a1a", 6: "#148a4a", 7: "#8a2424", 8: "#141414",
};
export const colorOf = (n: number): string => BALL_COLORS[n > 8 ? n - 8 : n];

const hexRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/** The white number spot on a ball, as pixels to wrap onto the sphere. */
const DECAL = 96;
const decals = new Map<number, Uint8ClampedArray>();
function decal(n: number): Uint8ClampedArray {
  let d = decals.get(n);
  if (d) return d;
  const c = document.createElement("canvas");
  c.width = c.height = DECAL;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f8f6ef";
  g.beginPath();
  g.arc(DECAL / 2, DECAL / 2, DECAL / 2 - 1, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#111";
  g.font = `700 ${n > 9 ? 44 : 54}px "Arial Rounded MT Bold", "Comic Sans MS", "Comic Neue", Arial, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(n), DECAL / 2, DECAL / 2 + 3);
  if (n === 6 || n === 9) g.fillRect(DECAL / 2 - 14, DECAL / 2 + 25, 28, 5);
  d = g.getImageData(0, 0, DECAL, DECAL).data;
  decals.set(n, d);
  return d;
}

/** How big the number spot is, as an angle from its pole. */
const SPOT = 0.52;
const SPOT_SIN = Math.sin(SPOT), SPOT_COS = Math.cos(SPOT);

/**
 * One ball's picture: a lit sphere (soft light from the lamp, a bright shine, a little colour
 * bounced up from the cloth) with its stripe and numbers wrapped round it, redrawn as it rolls.
 */
export class BallArt {
  readonly canvas = document.createElement("canvas");
  /** Body-to-table rotation, row major. */
  rot = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  private key = "";
  private dirty = true;
  private readonly rgb: [number, number, number];
  bounce: [number, number, number] = [13, 116, 104];

  constructor(readonly n: number, random: () => number = Math.random) {
    this.rgb = hexRgb(colorOf(n));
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
    const n0 = Math.hypot(out[0], out[3], out[6]);
    out[0] /= n0; out[3] /= n0; out[6] /= n0;
    this.rot = out;
    this.dirty = true;
  }

  /** Redraw on the next frame (after a colour change). */
  invalidate(): void {
    this.dirty = true;
  }

  /** Roll the art along with the ball's spin for dt seconds. */
  roll(b: Ball, dt: number): void {
    // Spin about each axis, from the ball's roll (s) and side spin (e). z points down into the table.
    this.turn((b.s.y / R) * dt, (-b.s.x / R) * dt, (b.e / R) * dt);
  }

  draw(v: View): HTMLCanvasElement {
    const rpx = R * v.k * v.dpr;
    const size = Math.ceil(rpx * 2) + 2;
    const key = `${size}|${v.upright}`;
    if (key !== this.key) {
      this.key = key;
      this.canvas.width = this.canvas.height = size;
      this.dirty = true;
    }
    if (!this.dirty) return this.canvas;
    this.dirty = false;
    const g = this.canvas.getContext("2d")!;
    const img = g.createImageData(size, size);
    const d = img.data;
    const m = this.rot;
    const half = size / 2;
    const [lx, ly, lz] = lightOf(v);
    // Halfway between the light and the eye (straight above): where the shine sits.
    const hl = Math.hypot(lx, ly, lz - 1);
    const hx = lx / hl, hy = ly / hl, hz = (lz - 1) / hl;
    const [cr, cg, cb] = this.rgb;
    const [br, bg, bb] = this.bounce;
    const n = this.n;
    const stripe = n > 8;
    const tex = n === 0 ? null : decal(n);
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const u = (px + 0.5 - half) / rpx, w = (py + 0.5 - half) / rpx;
        const r2 = u * u + w * w;
        const dist = Math.sqrt(r2);
        const alpha = Math.min(1, Math.max(0, (1 - dist) * rpx + 0.5));
        if (alpha <= 0) continue;
        const z = -Math.sqrt(Math.max(0, 1 - r2));
        // Into the ball's own frame (transpose of rot).
        const qx = m[0] * u + m[3] * w + m[6] * z;
        const qy = m[1] * u + m[4] * w + m[7] * z;
        const qz = m[2] * u + m[5] * w + m[8] * z;
        let r = cr, gg = cg, b = cb;
        if (n === 0) {
          // A cue ball with two small red dots, so you can see it spin.
          if (Math.abs(qx) > 0.975) { r = 214; gg = 52; b = 70; }
        } else {
          if (stripe && Math.abs(qz) > 0.5) { r = 246; gg = 243; b = 234; }
          if (Math.abs(qx) > SPOT_COS) {
            const sgn = qx > 0 ? 1 : -1;
            const tu = (sgn * qy) / SPOT_SIN, tv = qz / SPOT_SIN;
            const ix = Math.min(DECAL - 1, Math.max(0, Math.round((tu * 0.5 + 0.5) * (DECAL - 1))));
            const iy = Math.min(DECAL - 1, Math.max(0, Math.round((tv * 0.5 + 0.5) * (DECAL - 1))));
            const ti = (iy * DECAL + ix) * 4;
            const a = tex![ti + 3] / 255;
            if (a > 0) {
              r = r + (tex![ti] - r) * a; gg = gg + (tex![ti + 1] - gg) * a; b = b + (tex![ti + 2] - b) * a;
            }
          }
        }
        // Light: soft ambient, the lamp, colour bounced up from the cloth, then the shine.
        const nl = u * lx + w * ly + z * lz;
        const diffuse = nl > 0 ? nl : 0;
        const lit = 0.34 + 0.78 * diffuse;
        const under = Math.max(0, -(u * lx + w * ly)) * (1 + z) * 0.22;
        const nh = u * hx + w * hy + z * hz;
        const shine = nh > 0 ? nh ** 90 * 1.1 + nh ** 12 * 0.16 : 0;
        // A darker rim keeps balls apart from each other and from the cloth.
        const rim = dist > 0.93 ? 1 - (dist - 0.93) * 3.2 : 1;
        r = (r * lit + br * under) * rim + 255 * shine;
        gg = (gg * lit + bg * under) * rim + 255 * shine;
        b = (b * lit + bb * under) * rim + 255 * shine;
        const i = (py * size + px) * 4;
        d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = alpha * 255;
      }
    }
    g.putImageData(img, 0, 0);
    return this.canvas;
  }
}

/** Soft shadows on the cloth, cast away from the lamp. */
export function drawShadows(ctx: CanvasRenderingContext2D, v: View, balls: Ball[]): void {
  useView(ctx, v);
  const [lx, ly] = lightOf(v);
  for (const b of balls) {
    if (b.pocket !== null) continue;
    const x = b.p.x - lx * R * 0.75, y = b.p.y - ly * R * 0.75;
    const grad = ctx.createRadialGradient(x, y, R * 0.2, x, y, R * 1.25);
    grad.addColorStop(0, "rgba(0,0,0,0.5)");
    grad.addColorStop(0.6, "rgba(0,0,0,0.22)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, R * 1.25, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ————— The table —————

export interface Cloth { cloth: string; dark: string }

const mix = (hex: string, to: number, k: number): string => {
  const [r, g, b] = hexRgb(hex);
  const f = (c: number) => Math.round(c + (to - c) * k);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
};

let feltNoise: HTMLCanvasElement | null = null;
/** A fine speckle that makes the cloth read as felt. */
function felt(): HTMLCanvasElement {
  if (feltNoise) return feltNoise;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    // An integer hash per pixel, so neighbouring specks don't line up into streaks.
    let h = Math.imul((i >> 2) ^ 0x9e3779b9, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    const v = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    const on = v > 0.5;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = on ? 255 : 0;
    img.data[i + 3] = Math.round(Math.abs(v - 0.5) * 36);
  }
  g.putImageData(img, 0, 0);
  return (feltNoise = c);
}

/** The table, drawn once per size or colour change: wooden rails, cushions, felt, pockets. */
export function drawTable(ctx: CanvasRenderingContext2D, v: View, cloth: Cloth): void {
  useView(ctx, v);
  const px = 1 / v.k; // one css pixel, in cm
  // Drop shadow of the whole table on the sky.
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 28 * v.dpr;
  ctx.shadowOffsetY = 10 * v.dpr;
  ctx.beginPath();
  ctx.roundRect(-RAIL, -RAIL, W + RAIL * 2, H + RAIL * 2, 6);
  ctx.fillStyle = "#4a2a16";
  ctx.fill();
  ctx.restore();

  // Wooden rails, lit from above: lighter on top, a bevel along both edges, faint grain.
  const wood = ctx.createLinearGradient(0, -RAIL, 0, H + RAIL);
  wood.addColorStop(0, "#8a5531");
  wood.addColorStop(0.5, "#6e4024");
  wood.addColorStop(1, "#56301a");
  ctx.beginPath();
  ctx.roundRect(-RAIL, -RAIL, W + RAIL * 2, H + RAIL * 2, 6);
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.save();
  ctx.clip();
  let s = 5;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.lineWidth = 0.18;
  for (let i = 0; i < 90; i++) {
    const y = -RAIL + rnd() * (H + RAIL * 2);
    ctx.strokeStyle = rnd() < 0.5 ? "rgba(40,18,6,0.22)" : "rgba(255,210,160,0.08)";
    ctx.beginPath();
    ctx.moveTo(-RAIL, y);
    for (let x = -RAIL; x <= W + RAIL; x += 20) ctx.lineTo(x, y + Math.sin(x * 0.05 + i) * 0.6);
    ctx.stroke();
  }
  ctx.restore();
  ctx.lineWidth = 1.2 * px;
  ctx.strokeStyle = "rgba(255,220,180,0.35)";
  ctx.beginPath();
  ctx.roundRect(-RAIL + 0.5, -RAIL + 0.5, W + RAIL * 2 - 1, H + RAIL * 2 - 1, 5.5);
  ctx.stroke();
  ctx.strokeStyle = "#2a160a";
  ctx.lineWidth = 2 * px;
  ctx.beginPath();
  ctx.roundRect(-RAIL, -RAIL, W + RAIL * 2, H + RAIL * 2, 6);
  ctx.stroke();

  // Cushion rubber (covered in cloth), lighter towards the nose.
  ctx.fillStyle = cloth.dark;
  ctx.fillRect(-CUSH, -CUSH, W + CUSH * 2, H + CUSH * 2);
  const band = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const gr = ctx.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, mix(cloth.dark, 0, 0.35));
    gr.addColorStop(1, mix(cloth.cloth, 255, 0.08));
    ctx.fillStyle = gr;
    ctx.fillRect(rx, ry, rw, rh);
  };
  band(0, -CUSH, 0, 0, 0, -CUSH, W, CUSH);
  band(0, H + CUSH, 0, H, 0, H, W, CUSH);
  band(-CUSH, 0, 0, 0, -CUSH, 0, CUSH, H);
  band(W + CUSH, 0, W, 0, W, 0, CUSH, H);

  // Pocket throats between the jaws.
  const jaws = (pk: (typeof POCKETS)[number]) => CUSHIONS.filter(sg => {
    const near = (p: Vec) => Math.hypot(p.x - pk.x, p.y - pk.y) < 14;
    return near(sg.a) && near(sg.b);
  });
  for (const pk of POCKETS) {
    const js = jaws(pk);
    if (js.length < 2) continue;
    const pts: Vec[] = [];
    for (const sg of js) {
      const far = Math.hypot(sg.a.x - pk.x, sg.a.y - pk.y) > Math.hypot(sg.b.x - pk.x, sg.b.y - pk.y);
      pts.push(...(far ? [sg.a, sg.b] : [sg.b, sg.a]));
    }
    const ring = [pts[0], pts[1], pts[3], pts[2]];
    ctx.beginPath();
    ctx.moveTo(ring[0].x, ring[0].y);
    for (const p of ring.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = mix(cloth.dark, 0, 0.25);
    ctx.fill();
  }

  // The felt: lit in the middle by the lamp, falling off to the edges, with a fine speckle.
  ctx.fillStyle = cloth.cloth;
  ctx.fillRect(0, 0, W, H);
  const lamp = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.62);
  lamp.addColorStop(0, "rgba(255,255,255,0.10)");
  lamp.addColorStop(0.55, "rgba(255,255,255,0)");
  lamp.addColorStop(1, "rgba(0,0,0,0.3)");
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  const tl = toScreen(v, { x: 0, y: 0 }), br = toScreen(v, { x: W, y: H });
  ctx.fillStyle = ctx.createPattern(felt(), "repeat")!;
  ctx.fillRect(Math.min(tl.x, br.x), Math.min(tl.y, br.y), Math.abs(br.x - tl.x), Math.abs(br.y - tl.y));
  ctx.restore();
  useView(ctx, v);
  // The cushions cast a little shadow onto the felt.
  const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const gr = ctx.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, "rgba(0,0,0,0.32)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gr;
    ctx.fillRect(rx, ry, rw, rh);
  };
  edge(0, 0, 0, 2.4, 0, 0, W, 2.4);
  edge(0, H, 0, H - 1.6, 0, H - 1.6, W, 1.6);
  edge(0, 0, 2.4, 0, 0, 0, 2.4, H);
  edge(W, 0, W - 1.6, 0, W - 1.6, 0, 1.6, H);

  // Pockets: a dark hole with a rubber rim.
  for (const pk of POCKETS) {
    const cx = pk.corner ? pk.x - Math.sign(pk.x - W / 2) * 1.1 : pk.x;
    const cy = pk.corner ? pk.y - Math.sign(pk.y - H / 2) * 1.1 : pk.y + Math.sign(pk.y) * 0.6;
    const r = pk.corner ? 5.6 : 4.8;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1.1, 0, Math.PI * 2);
    ctx.fillStyle = "#1b1b1d";
    ctx.fill();
    const hole = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, 0, cx, cy, r);
    hole.addColorStop(0, "#000");
    hole.addColorStop(0.8, "#050506");
    hole.addColorStop(1, "#1a1a1c");
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = hole;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 0.6, Math.PI * 1.05, Math.PI * 1.6);
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.stroke();
  }
  // Cushion noses
  ctx.lineWidth = 1 * px;
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const sg of CUSHIONS) {
    ctx.moveTo(sg.a.x, sg.a.y);
    ctx.lineTo(sg.b.x, sg.b.y);
  }
  ctx.stroke();
  // Mother-of-pearl diamonds
  const dia = (x: number, y: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y - 1); ctx.lineTo(x + 0.75, y); ctx.lineTo(x, y + 1); ctx.lineTo(x - 0.75, y);
    ctx.closePath();
    ctx.fillStyle = "#f4ecdc";
    ctx.fill();
    ctx.lineWidth = 0.18;
    ctx.strokeStyle = "rgba(60,30,10,0.6)";
    ctx.stroke();
  };
  const off = CUSH + (RAIL - CUSH) * 0.5;
  for (const f of DIAMONDS) {
    dia(f * W, -off); dia(f * W, H + off);
  }
  for (const f of [0.25, 0.5, 0.75]) {
    dia(-off, f * H); dia(W + off, f * H);
  }
  // Head string and spots
  ctx.setLineDash([2.2, 2.2]);
  ctx.lineWidth = 1 * px;
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.beginPath();
  ctx.moveTo(HEAD_X, 0); ctx.lineTo(HEAD_X, H);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  for (const p of [FOOT, { x: HEAD_X, y: H / 2 }]) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The night sky around the table: deep blue, darker towards the bottom, with small stars. */
export function drawStars(ctx: CanvasRenderingContext2D, width: number, height: number, dpr: number, seed = 3): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#172457");
  sky.addColorStop(0.55, "#0e1640");
  sky.addColorStop(1, "#080d2a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const count = Math.min(380, Math.round((width * height) / 3200));
  for (let i = 0; i < count; i++) {
    const z = rnd() ** 2.4;
    ctx.globalAlpha = 0.25 + z * 0.65;
    ctx.fillStyle = rnd() < 0.15 ? "#d6e4ff" : "#ffffff";
    ctx.beginPath();
    ctx.arc(rnd() * width, rnd() * height, 0.3 + z * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ————— Cue and guide —————

export interface CueLook { shaft: string; butt: string; band: string }

/** The cue, lying along `angle` behind the cue ball, pulled back by `pull` cm; round, with its shadow. */
export function drawCue(ctx: CanvasRenderingContext2D, v: View, at: Vec, angle: number, pull: number, look: CueLook, alpha = 1): void {
  useView(ctx, v);
  const [lx, ly] = lightOf(v);
  const start = R + 1.4 + pull;
  const length = 148;
  const tip = 0.72, butt = 1.6; // half widths
  const half = (d: number) => tip + (butt - tip) * (d / length);
  const outline = (dx = 0, dy = 0) => {
    ctx.beginPath();
    ctx.moveTo(start + dx, -half(0) + dy);
    ctx.lineTo(start + length + dx, -half(length) + dy);
    ctx.lineTo(start + length + dx, half(length) + dy);
    ctx.lineTo(start + dx, half(0) + dy);
    ctx.closePath();
  };
  ctx.save();
  ctx.globalAlpha = alpha;
  // Shadow on the cloth, offset away from the lamp (worked out in the cue's own frame).
  ctx.save();
  ctx.translate(at.x - lx * 3, at.y - ly * 3);
  ctx.rotate(angle + Math.PI);
  outline();
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fill();
  ctx.restore();

  ctx.translate(at.x, at.y);
  ctx.rotate(angle + Math.PI);
  // Which side of the cue faces the lamp, so the shine sits on that side.
  const side = -Math.sin(angle + Math.PI) * lx + Math.cos(angle + Math.PI) * ly > 0 ? 1 : -1;
  const piece = (from: number, to: number, color: string) => {
    ctx.beginPath();
    ctx.moveTo(start + from, -half(from));
    ctx.lineTo(start + to, -half(to));
    ctx.lineTo(start + to, half(to));
    ctx.lineTo(start + from, half(from));
    ctx.closePath();
    const w = half(to);
    const gr = ctx.createLinearGradient(0, -w * side, 0, w * side);
    gr.addColorStop(0, mix(color, 255, 0.45));
    gr.addColorStop(0.3, mix(color, 255, 0.12));
    gr.addColorStop(0.7, color);
    gr.addColorStop(1, mix(color, 0, 0.5));
    ctx.fillStyle = gr;
    ctx.fill();
  };
  piece(0, 1, "#2f6bcc");
  piece(1, 3, "#f2f0ea");
  piece(3, 92, look.shaft);
  piece(92, 94, look.band);
  piece(94, length - 3, look.butt);
  piece(length - 3, length, "#141414");
  outline();
  ctx.lineWidth = 0.8 / v.k;
  ctx.strokeStyle = "rgba(0,0,0,0.7)";
  ctx.stroke();
  ctx.restore();
}

export interface Guide {
  from: Vec;
  /** Where the cue ball centre is when it first touches something. */
  contact: Vec;
  target: Ball | null;
  legal: boolean;
  angle: number;
  long: boolean;
}

export function drawGuide(ctx: CanvasRenderingContext2D, v: View, g: Guide): void {
  useView(ctx, v);
  const px = 1 / v.k;
  const dx = Math.cos(g.angle), dy = Math.sin(g.angle);
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 1.6 * px;
  ctx.beginPath();
  ctx.moveTo(g.from.x + dx * R, g.from.y + dy * R);
  ctx.lineTo(g.contact.x - dx * R, g.contact.y - dy * R);
  ctx.stroke();
  // Ghost ball
  ctx.beginPath();
  ctx.arc(g.contact.x, g.contact.y, R, 0, Math.PI * 2);
  ctx.lineWidth = 1.6 * px;
  ctx.strokeStyle = g.legal ? "#ffffff" : "#ff6b81";
  ctx.stroke();
  if (!g.legal) {
    const c = R * 0.62;
    ctx.beginPath();
    ctx.moveTo(g.contact.x - c, g.contact.y - c); ctx.lineTo(g.contact.x + c, g.contact.y + c);
    ctx.moveTo(g.contact.x + c, g.contact.y - c); ctx.lineTo(g.contact.x - c, g.contact.y + c);
    ctx.stroke();
    return;
  }
  if (g.target) {
    const nx = g.target.p.x - g.contact.x, ny = g.target.p.y - g.contact.y;
    const nl = Math.hypot(nx, ny) || 1;
    const ux = nx / nl, uy = ny / nl;
    const cut = Math.max(0, dx * ux + dy * uy);
    const objLen = (g.long ? 44 : 16) * (0.35 + 0.65 * cut);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.moveTo(g.target.p.x + ux * R, g.target.p.y + uy * R);
    ctx.lineTo(g.target.p.x + ux * (R + objLen), g.target.p.y + uy * (R + objLen));
    ctx.stroke();
    // Where the cue ball heads off (the tangent line).
    let tx = dx - ux * cut, ty = dy - uy * cut;
    const tl = Math.hypot(tx, ty);
    if (tl > 0.05) {
      tx /= tl; ty /= tl;
      const cueLen = (g.long ? 26 : 10) * Math.min(1, tl * 1.3);
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.beginPath();
      ctx.moveTo(g.contact.x + tx * R, g.contact.y + ty * R);
      ctx.lineTo(g.contact.x + tx * (R + cueLen), g.contact.y + ty * (R + cueLen));
      ctx.stroke();
    }
  } else if (g.long) {
    // Off the cushion: show the first bounce.
    let rx = dx, ry = dy;
    if (g.contact.x <= R + 0.01 || g.contact.x >= W - R - 0.01) rx = -rx;
    if (g.contact.y <= R + 0.01 || g.contact.y >= H - R - 0.01) ry = -ry;
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.moveTo(g.contact.x + rx * R, g.contact.y + ry * R);
    ctx.lineTo(g.contact.x + rx * 30, g.contact.y + ry * 30);
    ctx.stroke();
  }
}

/** Rings for picking the pocket for the black; the called one solid, the others dashed. */
export function drawPocketCall(ctx: CanvasRenderingContext2D, v: View, called: number | null, t: number): void {
  useView(ctx, v);
  const px = 1 / v.k;
  for (const pk of POCKETS) {
    const on = pk.id === called;
    ctx.beginPath();
    ctx.arc(pk.x, pk.y, pk.r + 3 + (on ? Math.sin(t * 5) * 0.6 : 0), 0, Math.PI * 2);
    ctx.setLineDash(on ? [] : [1.5, 1.5]);
    ctx.lineWidth = (on ? 2.5 : 1.5) * px;
    ctx.strokeStyle = on ? "#ffffff" : "rgba(255,255,255,0.5)";
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

/** A dashed ring around the cue ball while it can be moved; red where it can't go. */
export function drawHandRing(ctx: CanvasRenderingContext2D, v: View, at: Vec, ok: boolean, t: number): void {
  useView(ctx, v);
  ctx.beginPath();
  ctx.arc(at.x, at.y, R * 1.9, 0, Math.PI * 2);
  ctx.setLineDash([1.6, 1.4]);
  ctx.lineDashOffset = -t * 4;
  ctx.lineWidth = 2 / v.k;
  ctx.strokeStyle = ok ? "#ffffff" : "#ff6b81";
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
}

/** The kitchen (behind the head string), shaded while the cue ball must go there. */
export function drawKitchen(ctx: CanvasRenderingContext2D, v: View): void {
  useView(ctx, v);
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(0, 0, HEAD_X, H);
}
