/**
 * Whether a frame needs drawing at all.
 *
 * Most of the time nothing on the table moves: a player looks at the shot, a menu is up, the
 * computer is thinking. Drawing the same picture 60 times a second then only warms the phone and
 * drains its battery, so the table is drawn only when what it shows has changed.
 *
 * Each frame the renderer lists the numbers the picture depends on (the camera, each ball, the
 * cue, the aiming lines, the rings…), its "signature". A frame is drawn when the signature differs
 * from the last one drawn; about 30 times a second (`animMs`) while something moves by itself (a
 * pulsing ring, the turning hand: slow, gentle movements); after `invalidate`, when something
 * outside the list has changed (a new cloth, room or size); and in any case every `idleMs`, so
 * anything slow (the drifting haze in a light beam, a texture just loaded) still shows.
 */
export class FrameGate {
  private last: number[] = [];
  private drawnAt = -Infinity;
  private dirty = true;
  /** Frames drawn and skipped since the gate was made (for tests). */
  drawn = 0;
  skipped = 0;

  constructor(readonly idleMs = 500, readonly animMs = 33) {}

  /** Something the signature doesn't see has changed: draw the next frame. */
  invalidate(): void {
    this.dirty = true;
  }

  /**
   * @param sig the numbers this frame's picture depends on
   * @param animated something on screen moves by itself
   * @param now the time, in ms
   */
  shouldDraw(sig: readonly number[], animated: boolean, now: number): boolean {
    const since = now - this.drawnAt;
    const draw = this.dirty || since >= this.idleMs || (animated && since >= this.animMs) || !same(sig, this.last);
    if (draw) {
      this.dirty = false;
      this.drawnAt = now;
      this.last = sig.slice();
      this.drawn++;
    } else this.skipped++;
    return draw;
  }
}

/** Equal to well under anything that would show (a thousandth of a cm, of a radian). */
function same(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (x === y) continue;
    if (!(Math.abs(x - y) <= 1e-4)) return false;
  }
  return true;
}
