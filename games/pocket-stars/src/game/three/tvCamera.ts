import * as THREE from "three";
import { H, POCKETS, W, type Vec } from "../../core/table";
import type { Ball } from "../../core/physics";

/**
 * The replay's camera, as television shows a shot again: down low behind the cue ball as it's
 * struck, then off after the ball that matters (the fastest object ball, else the cue ball) from
 * a little above and behind it, the picture leading it a touch; and as a ball that goes in nears
 * its pocket, a cut to a camera low behind that pocket, watching it come in and drop, then a cut
 * back. Eased within each shot, cut between them.
 *
 * World axes as in table3d.ts: X = table x, Z = table y, Y up, centimetres.
 */
export class TvCamera {
  private t = 0;
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private star = 0;
  private dir = new THREE.Vector2(1, 0);
  /** Watching a ball into its pocket: which, from where, and how long after it dropped. */
  private pocketCam: { n: number; eye: THREE.Vector3; after: number } | null = null;
  private readonly done = new Set<number>();

  /** A replay starts: the shot played from `at` along `angle`. */
  start(at: Vec, angle: number): void {
    this.t = 0;
    this.star = 0;
    this.pocketCam = null;
    this.done.clear();
    this.dir.set(Math.cos(angle), Math.sin(angle));
    this.eye.set(at.x - this.dir.x * 58, 20, at.y - this.dir.y * 58);
    this.look.set(at.x + this.dir.x * 70, 0, at.y + this.dir.y * 70);
  }

  /**
   * Point the camera for this frame (`dt` s since the last). `pots`: the balls this replay will
   * pot, and their pockets (the physics plays a shot the same way every time).
   */
  update(camera: THREE.PerspectiveCamera, balls: readonly Ball[], pots: ReadonlyMap<number, number>, dt: number): void {
    this.t += dt;
    const pc = this.pocketCam;
    if (pc) {
      // watching it in: the camera stays put, the picture follows the ball down
      const b = balls.find(x => x.n === pc.n);
      if (!b || b.pocket !== null) pc.after += dt;
      if (b && b.pocket === null) this.look.lerp(new THREE.Vector3(b.p.x, 0, b.p.y), 1 - Math.exp(-dt * 6));
      if (pc.after > 0.7) {
        this.pocketCam = null;
        // cut back to the ball that's still going, from where it is
        this.pickStar(balls);
        const s = balls.find(x => x.n === this.star);
        if (s) this.followFrom(s, true);
      } else {
        this.eye.copy(pc.eye);
        this.aim(camera);
        return;
      }
    } else {
      // a ball going in, near its pocket now: cut to the pocket
      for (const b of balls) {
        const pk = pots.get(b.n);
        if (pk === undefined || b.pocket !== null || this.done.has(b.n)) continue;
        const p = POCKETS[pk];
        const dx = p.x - b.p.x, dy = p.y - b.p.y, d = Math.hypot(dx, dy);
        const sp = Math.hypot(b.v.x, b.v.y);
        if (d > 55 || sp < 8 || (b.v.x * dx + b.v.y * dy) / (d * sp) < 0.6 || this.t < 0.35) continue;
        // behind the pocket, outwards from the table, low, looking back at the ball coming
        const ox = p.x - W / 2, oy = p.y - H / 2;
        const out = p.corner ? new THREE.Vector2(ox, oy).normalize() : new THREE.Vector2(0, Math.sign(oy));
        const back = new THREE.Vector2(-dx / d, -dy / d).add(out).normalize();
        this.done.add(b.n);
        this.pocketCam = { n: b.n, eye: new THREE.Vector3(p.x + back.x * 34, 17, p.y + back.y * 34), after: 0 };
        this.eye.copy(this.pocketCam.eye);
        this.look.set((p.x + b.p.x) / 2, 0, (p.y + b.p.y) / 2);
        this.aim(camera);
        return;
      }
    }
    // following: the cue ball as it's struck, then whichever ball matters most
    if (this.t > 0.4) this.pickStar(balls);
    const s = balls.find(x => x.n === this.star && x.pocket === null) ?? balls.find(x => x.n === 0);
    if (s) this.followFrom(s, false, dt);
    this.aim(camera);
  }

  /** The ball to follow: the fastest object ball moving, else the cue ball; kept while it moves. */
  private pickStar(balls: readonly Ball[]): void {
    const cur = balls.find(x => x.n === this.star && x.pocket === null);
    const curSp = cur ? Math.hypot(cur.v.x, cur.v.y) : 0;
    let best: Ball | null = null, bestSp = 0;
    for (const b of balls) {
      if (b.pocket !== null) continue;
      const sp = Math.hypot(b.v.x, b.v.y) * (b.n === 0 ? 0.6 : 1);
      if (sp > bestSp) { best = b; bestSp = sp; }
    }
    // (only change to another ball when the one followed has all but stopped, or another is much faster)
    if (best && best.n !== this.star && (curSp < 12 || bestSp > curSp * 2.5)) this.star = best.n;
  }

  /** A little above and behind `b` as it travels, the picture leading it; `jump`: be there at once. */
  private followFrom(b: Ball, jump: boolean, dt = 0): void {
    const sp = Math.hypot(b.v.x, b.v.y);
    if (sp > 10) this.dir.lerp(new THREE.Vector2(b.v.x / sp, b.v.y / sp), jump ? 1 : 1 - Math.exp(-dt * 1.5)).normalize();
    const lead = Math.min(40, sp * 0.25);
    const lx = clamp(b.p.x + this.dir.x * lead, 0, W), ly = clamp(b.p.y + this.dir.y * lead, 0, H);
    // behind it and off to one side, so it's seen crossing the cloth rather than going straight away
    const side = new THREE.Vector2(-this.dir.y, this.dir.x);
    const wantEye = new THREE.Vector3(b.p.x - this.dir.x * 95 + side.x * 45, 62, b.p.y - this.dir.y * 95 + side.y * 45);
    const wantLook = new THREE.Vector3(lx, 0, ly);
    if (jump) { this.eye.copy(wantEye); this.look.copy(wantLook); return; }
    this.eye.lerp(wantEye, 1 - Math.exp(-dt * 1.6));
    this.look.lerp(wantLook, 1 - Math.exp(-dt * 3.5));
  }

  private aim(camera: THREE.PerspectiveCamera): void {
    camera.position.copy(this.eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.look);
    camera.updateMatrixWorld();
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
