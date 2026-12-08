/**
 * How many real pixels the table is drawn with, per css pixel.
 *
 * "sharp" (the default) draws at the screen's own density, so a phone's 3× screen gets every one
 * of its pixels (a 6.1" phone held sideways: 2556 × 1179, not 1704 × 786). A 1× or 1.25× screen
 * (most desktop monitors) is drawn at 1.5× and scaled down, which smooths edges and the fine
 * weave of the cloth the way supersampling does. "smooth" stops at 2× for older or hot phones.
 * Either way the picture never goes over about 4K's worth of pixels (3840 × 2160), so a huge
 * window doesn't ask for more than a graphics chip can give.
 */
export type Graphics = "sharp" | "smooth";

/** 3840 × 2160 */
export const MAX_PIXELS = 3840 * 2160;

export function renderScale(dpr: number, width: number, height: number, graphics: Graphics, cap = Infinity): number {
  const d = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  let k = graphics === "sharp" ? Math.min(3, Math.max(d, 1.5)) : Math.min(2, d);
  k = Math.min(k, cap);
  const px = Math.max(1, width) * Math.max(1, height);
  k = Math.min(k, Math.sqrt(MAX_PIXELS / px));
  return Math.max(1, Math.round(k * 100) / 100);
}

/**
 * The safety net: if a device can't keep up at full sharpness (the median frame takes longer than
 * 40 ms, under 25 frames a second, over the last two seconds) the picture steps down a quarter,
 * never below 1.5×, and stays there for the session. 25 is below the 30 a phone in low-power mode
 * holds itself to, so that alone never costs sharpness.
 */
export class FrameWatch {
  private readonly times: number[] = [];
  private quietUntil = 0;

  /** Ignore the next moment (after a resize, a menu, a new shader). */
  hush(now: number, ms = 3000): void {
    this.quietUntil = now + ms;
    this.times.length = 0;
  }

  /** One frame's interval; true when the picture should step down. */
  add(now: number, ms: number): boolean {
    if (now < this.quietUntil || ms <= 0 || ms > 250) return false;
    this.times.push(ms);
    if (this.times.length < 120) return false;
    const sorted = [...this.times].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    this.times.length = 0;
    return median > 40;
  }
}
