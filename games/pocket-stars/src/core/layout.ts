import type { Ball } from "./physics";
import { H, R, W, onCloth } from "./table";

/**
 * A table written as a short code for a link: each ball still up as its number (4 bits) and where
 * it stands to half a centimetre (9 bits across, 8 down), packed and written in URL-safe base64,
 * after a version letter. Sixteen balls make 57 characters.
 */

const VERSION = "a";
const STEP = 0.5;
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function encodeLayout(balls: Ball[]): string {
  const bits: number[] = [];
  const put = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  for (const b of [...balls].filter(b => b.pocket === null).sort((a, c) => a.n - c.n)) {
    put(b.n, 4);
    put(Math.round(b.p.x / STEP), 9);
    put(Math.round(b.p.y / STEP), 8);
  }
  while (bits.length % 6) bits.push(0);
  let s = VERSION;
  for (let i = 0; i < bits.length; i += 6) s += ABC[bits.slice(i, i + 6).reduce((a, b) => a * 2 + b, 0)];
  return s;
}

/**
 * The balls a code describes, all sixteen (those not in it are down), or null for a code that
 * isn't one: unreadable, no cue ball or nothing to hit, a ball twice, off the cloth or overlapping.
 */
export function decodeLayout(code: string): Ball[] | null {
  if (!code.startsWith(VERSION) || code.length > 80) return null;
  const bits: number[] = [];
  for (const ch of code.slice(1)) {
    const v = ABC.indexOf(ch);
    if (v < 0) return null;
    for (let i = 5; i >= 0; i--) bits.push((v >> i) & 1);
  }
  let at = 0;
  const get = (n: number) => { let v = 0; for (let i = 0; i < n; i++) v = v * 2 + bits[at++]; return v; };
  const up = new Map<number, { x: number; y: number }>();
  while (bits.length - at >= 21) {
    const n = get(4), x = get(9) * STEP, y = get(8) * STEP;
    if (up.has(n)) return null;
    up.set(n, { x, y });
  }
  if (!up.has(0) || up.size < 2) return null;
  const placed = [...up.values()];
  for (const p of placed) if (!onCloth(p) || p.x > W || p.y > H) return null;
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++)
      if (Math.hypot(placed[i].x - placed[j].x, placed[i].y - placed[j].y) < 2 * R - STEP) return null;
  // rounding can leave touching balls (a rack) a hair into each other: ease them apart
  for (let k = 0; k < 30; k++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i], c = placed[j];
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
        const short = 2 * R + 0.06 - d;
        if (short <= 0) continue;
        a.x -= (dx / d) * short / 2; a.y -= (dy / d) * short / 2;
        c.x += (dx / d) * short / 2; c.y += (dy / d) * short / 2;
        moved = true;
      }
    if (!moved) break;
  }
  const balls: Ball[] = [];
  for (let n = 0; n <= 15; n++) {
    const p = up.get(n);
    balls.push({ n, p: p ?? { x: 0, y: 0 }, v: { x: 0, y: 0 }, s: { x: 0, y: 0 }, e: 0, pocket: p ? null : 0 });
  }
  return balls;
}
