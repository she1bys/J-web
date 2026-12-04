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

/** Table directions for "up" and "left" on screen, for the light on the balls. */
const lightDir = (v: View): Vec => (v.upright ? { x: 0.4, y: -0.38 } : { x: -0.38, y: -0.4 });

// ————— Balls —————

export const BALL_COLORS: Record<number, string> = {
  0: "#f4f1ea", 1: "#f7c21a", 2: "#2f6fe0", 3: "#e5402f", 4: "#7c4bd8", 5: "#ff8424", 6: "#1f9e55", 7: "#8e2b2b", 8: "#101010",
};
export const colorOf = (n: number): string => BALL_COLORS[n > 8 ? n - 8 : n];

const hexRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/** One ball's look: a small canvas redrawn as the ball rolls. */
export class BallArt {
  readonly canvas = document.createElement("canvas");
  /** Body-to-table rotation, row major. */
  rot = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  private size = 0;
  private dirty = true;
  private readonly rgb: [number, number, number];

  constructor(readonly n: number, random: () => number = Math.random) {
    this.rgb = hexRgb(colorOf(n));
    // Start each ball turned a different way, numbers mostly facing up.
    this.turn((random() - 0.5) * 0.8, (random() - 0.5) * 0.8, random() * Math.PI * 2);
    this.turn(0, Math.PI / 2 * (random() < 0.5 ? 1 : -1) * 0.9, 0);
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
    this.rot = out;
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
    if (size !== this.size) {
      this.size = this.canvas.width = this.canvas.height = size;
      this.dirty = true;
    }
    if (!this.dirty) return this.canvas;
    this.dirty = false;
    const g = this.canvas.getContext("2d")!;
    const img = g.createImageData(size, size);
    const d = img.data;
    const m = this.rot;
    const half = size / 2;
    const light = lightDir(v);
    const [cr, cg, cb] = this.rgb;
    const n = this.n;
    const stripe = n > 8;
    const edge = 1 - 1.4 / rpx;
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
          // The cue ball has small red dots so you can see it spin.
          const dot = Math.max(Math.abs(qx), Math.abs(qy), Math.abs(qz)) > 0.965;
          if (dot) { r = 226; gg = 64; b = 88; }
        } else {
          const spot = Math.abs(qx) > 0.84;
          const white = spot || (stripe && Math.abs(qz) > 0.5);
          if (white) { r = 248; gg = 246; b = 240; }
        }
        // A flat highlight and a crisp dark rim, nothing fancier.
        const hl = (u - light.x) ** 2 + (w - light.y) ** 2 < 0.045;
        if (hl) { r = r + (255 - r) * 0.55; gg = gg + (255 - gg) * 0.55; b = b + (255 - b) * 0.55; }
        if (dist > edge) { r *= 0.35; gg *= 0.35; b *= 0.35; }
        const i = (py * size + px) * 4;
        d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = alpha * 255;
      }
    }
    g.putImageData(img, 0, 0);
    if (n !== 0) {
      // Numbers on both spots, when they face up.
      for (const sign of [1, -1]) {
        const px = m[0] * sign, py = m[3] * sign, pz = m[6] * sign;
        if (pz > -0.45) continue;
        const face = Math.min(1, (-pz - 0.45) / 0.35);
        g.save();
        g.translate(half + px * rpx, half + py * rpx);
        g.rotate(Math.atan2(m[5], m[2]) + Math.PI / 2);
        g.scale(1, -pz);
        g.globalAlpha = face;
        g.fillStyle = "#111";
        g.font = `700 ${Math.max(6, rpx * 0.62)}px "Comic Sans MS", "Comic Neue", sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(n), 0, rpx * 0.04);
        g.restore();
      }
    }
    return this.canvas;
  }
}

// ————— The table —————

export interface Cloth { cloth: string; dark: string }

/** The table, drawn once per size or colour change. */
export function drawTable(ctx: CanvasRenderingContext2D, v: View, cloth: Cloth): void {
  useView(ctx, v);
  const px = 1 / v.k; // one css pixel, in cm
  const round = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };
  // Frame
  round(-RAIL, -RAIL, W + RAIL * 2, H + RAIL * 2, 7);
  ctx.fillStyle = "#111114";
  ctx.fill();
  ctx.lineWidth = 2 * px;
  ctx.strokeStyle = "#f2f2f2";
  ctx.stroke();
  // Cushion rubber, the throats running into each pocket, then the cloth
  ctx.fillStyle = cloth.dark;
  ctx.fillRect(-CUSH, -CUSH, W + CUSH * 2, H + CUSH * 2);
  const jaws = (pk: (typeof POCKETS)[number]) => CUSHIONS.filter(s => {
    const near = (p: Vec) => Math.hypot(p.x - pk.x, p.y - pk.y) < 14;
    return near(s.a) && near(s.b);
  });
  const throats: Vec[][] = [];
  for (const pk of POCKETS) {
    const js = jaws(pk);
    if (js.length < 2) continue;
    const pts: Vec[] = [];
    for (const s of js) {
      // The end nearer the cloth first.
      const far = Math.hypot(s.a.x - pk.x, s.a.y - pk.y) > Math.hypot(s.b.x - pk.x, s.b.y - pk.y);
      pts.push(...(far ? [s.a, s.b] : [s.b, s.a]));
    }
    throats.push([pts[0], pts[1], pts[3], pts[2]]);
  }
  for (const ring of throats) {
    ctx.beginPath();
    ctx.moveTo(ring[0].x, ring[0].y);
    for (const p of ring.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = cloth.dark;
    ctx.fill();
  }
  ctx.fillStyle = cloth.cloth;
  ctx.fillRect(0, 0, W, H);
  // Pocket holes
  for (const pk of POCKETS) {
    ctx.beginPath();
    // Corner holes sit a little in from the pocket centre so they meet the cloth.
    const cx = pk.corner ? pk.x - Math.sign(pk.x - W / 2) * 1.1 : pk.x;
    const cy = pk.corner ? pk.y - Math.sign(pk.y - H / 2) * 1.1 : pk.y + Math.sign(pk.y) * 0.6;
    ctx.arc(cx, cy, pk.corner ? 5.6 : 4.7, 0, Math.PI * 2);
    ctx.fillStyle = "#000";
    ctx.fill();
    ctx.lineWidth = 2 * px;
    ctx.strokeStyle = "#f2f2f2";
    ctx.stroke();
  }
  // Cushion noses
  ctx.lineWidth = 1.5 * px;
  ctx.strokeStyle = "rgba(255,255,255,0.38)";
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const s of CUSHIONS) {
    ctx.moveTo(s.a.x, s.a.y);
    ctx.lineTo(s.b.x, s.b.y);
  }
  ctx.stroke();
  // Diamonds
  ctx.fillStyle = "#f2f2f2";
  const dia = (x: number, y: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y - 0.9); ctx.lineTo(x + 0.9, y); ctx.lineTo(x, y + 0.9); ctx.lineTo(x - 0.9, y);
    ctx.fill();
  };
  const off = CUSH + (RAIL - CUSH) * 0.5;
  for (const f of DIAMONDS) {
    dia(f * W, -off); dia(f * W, H + off);
  }
  for (const f of [0.25, 0.5, 0.75]) {
    dia(-off, f * H); dia(W + off, f * H);
  }
  // Head string and foot spot
  ctx.setLineDash([2.2, 2.2]);
  ctx.lineWidth = 1 * px;
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.moveTo(HEAD_X, 0); ctx.lineTo(HEAD_X, H);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  for (const p of [FOOT, { x: HEAD_X, y: H / 2 }]) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Small still stars for the black around the table. */
export function drawStars(ctx: CanvasRenderingContext2D, width: number, height: number, dpr: number, seed = 3): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

/** The cue, lying along `angle` behind the cue ball, pulled back by `pull` cm. */
export function drawCue(ctx: CanvasRenderingContext2D, v: View, at: Vec, angle: number, pull: number, look: CueLook, alpha = 1): void {
  useView(ctx, v);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(at.x, at.y);
  ctx.rotate(angle + Math.PI);
  const start = R + 1.4 + pull;
  const length = 148;
  const tip = 0.75, butt = 1.55; // half widths
  const half = (d: number) => tip + (butt - tip) * (d / length);
  const piece = (from: number, to: number, color: string) => {
    ctx.beginPath();
    ctx.moveTo(start + from, -half(from));
    ctx.lineTo(start + to, -half(to));
    ctx.lineTo(start + to, half(to));
    ctx.lineTo(start + from, half(from));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  piece(0, 1, "#3c78d8");
  piece(1, 3, "#f6f6f6");
  piece(3, 92, look.shaft);
  piece(92, 94, look.band);
  piece(94, length - 3, look.butt);
  piece(length - 3, length, "#111");
  // Outline the whole cue.
  ctx.beginPath();
  ctx.moveTo(start, -half(0));
  ctx.lineTo(start + length, -half(length));
  ctx.lineTo(start + length, half(length));
  ctx.lineTo(start, half(0));
  ctx.closePath();
  ctx.lineWidth = 1.2 / v.k;
  ctx.strokeStyle = "#000";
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
