import * as THREE from "three";
import { H, W, type Vec } from "../../core/table";

/**
 * The player's-eye camera: someone standing at the table. While a shot is lined up it is behind
 * the cue ball, eyes a little above the cue, looking down the line of the shot; once the ball is
 * struck it rises and steps back to a view of the whole table (every pocket and ball in the
 * picture, clear of the HUD), from the side of the table the shot was played from; while the cue
 * ball is being placed it holds still. Moves between these are eased, and turning with the aim goes
 * round the cue ball rather than through it.
 *
 * World axes as in table3d.ts: X = table x, Z = table y, Y up, centimetres.
 */

export type CameraMode = "top" | "player";

/** What the player's camera should be doing this frame. */
export type CameraShot =
  | { stage: "aim"; at: Vec; angle: number }
  | { stage: "watch"; at: Vec; angle: number }
  | { stage: "hold" };

const BACK = 80; // behind the cue ball (cm)
const EYE = 40; // eyes above the cloth
const AHEAD = 75; // the point looked at, along the shot
const WATCH_PITCH = (56 * Math.PI) / 180; // how steeply the whole-table view looks down
const EDGE = 16; // the rails and pockets, beyond the cushions (cm)
const BLEND = 0.9; // seconds to move from one kind of view to another

// smoother at both ends than smoothstep: no jolt as a move starts or settles
const ease = (t: number) => (t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
const shortest = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class PlayerCamera {
  private readonly eye = new THREE.Vector3(-120, 170, H / 2);
  private readonly look = new THREE.Vector3(W / 2, 0, H / 2);
  private readonly fromEye = new THREE.Vector3();
  private readonly fromLook = new THREE.Vector3();
  private stage: CameraShot["stage"] | null = null;
  private blend = 1;
  private yaw = 0;
  private readonly focus = new THREE.Vector3();
  private readonly watchEye = new THREE.Vector3();
  private readonly watchLook = new THREE.Vector3();
  private watchKey = "";
  /** Reduced motion: go straight to each new view, and turn with the aim at once. */
  cut = false;

  /** Point the camera for this frame (`dt` seconds since the last). */
  update(camera: THREE.PerspectiveCamera, shot: CameraShot, dt: number): void {
    if (shot.stage !== this.stage) {
      this.fromEye.copy(this.eye);
      this.fromLook.copy(this.look);
      this.blend = this.cut ? 1 : 0;
      if (shot.stage === "aim") {
        // start turning from where the camera faces now
        this.yaw = Math.atan2(this.look.z - this.eye.z, this.look.x - this.eye.x);
        this.focus.set(shot.at.x, 0, shot.at.y);
      }
      this.stage = shot.stage;
    }
    const wantEye = new THREE.Vector3(), wantLook = new THREE.Vector3();
    if (shot.stage === "aim") {
      // follow the aim closely (it is what the player is turning), the ball a little less so
      this.yaw += shortest(this.yaw, shot.angle) * (this.cut ? 1 : 1 - Math.exp(-dt * 18));
      this.focus.lerp(new THREE.Vector3(shot.at.x, 0, shot.at.y), this.cut ? 1 : 1 - Math.exp(-dt * 10));
      const dx = Math.cos(this.yaw), dz = Math.sin(this.yaw);
      // with a cushion close behind the ball, step in a little and look down over the rail
      const tight = Math.max(0, 1 - roomBehind(this.focus.x, this.focus.z, dx, dz) / 32);
      // on a screen held upright, stand taller and look further down the table, so the table
      // fills the tall picture rather than the room above it
      const tall = Math.max(0, Math.min(1, (1.1 - camera.aspect) / 0.6)); // (table3d's lens: a tall screen)
      const back = BACK - 14 * tight, eye = EYE + 26 * tight + 16 * tall, ahead = AHEAD + 15 * tall;
      wantEye.set(this.focus.x - dx * back, eye, this.focus.z - dz * back);
      wantLook.set(this.focus.x + dx * ahead, 0, this.focus.z + dz * ahead);
    } else if (shot.stage === "watch") {
      // the whole table, worked out once per shot (and again if the screen changes shape)
      const key = `${shot.at.x},${shot.at.y},${shot.angle},${camera.aspect},${camera.fov}`;
      if (key !== this.watchKey) {
        this.watchKey = key;
        wholeTable(camera, watchSide(shot.at, shot.angle, camera.aspect), this.watchEye, this.watchLook);
      }
      wantEye.copy(this.watchEye);
      wantLook.copy(this.watchLook);
    } else {
      wantEye.copy(this.eye);
      wantLook.copy(this.look);
    }
    this.blend = Math.min(1, this.blend + dt / BLEND);
    const k = ease(this.blend);
    this.eye.copy(this.fromEye).lerp(wantEye, k);
    this.look.copy(this.fromLook).lerp(wantLook, k);
    camera.position.copy(this.eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.look);
    camera.updateMatrixWorld();
  }

  /** Forget the last view, so the next one starts from an overview behind the head of the table. */
  reset(): void {
    this.eye.set(-120, 170, H / 2);
    this.look.set(W / 2, 0, H / 2);
    this.stage = null;
  }
}

/**
 * Which way the whole-table view looks (a unit vector on the table). On a wide picture it looks
 * across the table from a long side, so the table's length lies across the screen; on a tall one,
 * down its length from an end. Of the two sides it takes the one behind the shot, or, for a shot
 * along the other axis, the one nearer the cue ball.
 */
export function watchSide(at: Vec, angle: number, aspect: number): Vec {
  const across = aspect >= 0.85;
  const along = across ? Math.sin(angle) : Math.cos(angle);
  const pos = across ? at.y - H / 2 : at.x - W / 2;
  const sign = Math.abs(along) > 0.3 ? Math.sign(along) : -Math.sign(pos || 1);
  return across ? { x: 0, y: sign } : { x: sign, y: 0 };
}

const probe = new THREE.PerspectiveCamera();

/**
 * Put `eye` and `look` where the camera sees the whole table, looking along `dir` at WATCH_PITCH:
 * the nearest distance at which every corner of the rails, at the cloth and at the rail top, lands
 * inside the picture with a margin (more at the top, where the scoreboard is, and at the sides,
 * where the power bar and the aiming tools are), centred in what's left. Uses the camera's own
 * lens, a tall screen's offset one included.
 */
export function wholeTable(camera: THREE.PerspectiveCamera, dir: Vec, eye: THREE.Vector3, look: THREE.Vector3): void {
  probe.copy(camera);
  const corners: THREE.Vector3[] = [];
  for (const x of [-EDGE, W + EDGE]) for (const z of [-EDGE, H + EDGE]) for (const y of [0, 9]) corners.push(new THREE.Vector3(x, y, z));
  const f = new THREE.Vector3(dir.x * Math.cos(WATCH_PITCH), -Math.sin(WATCH_PITCH), dir.y * Math.cos(WATCH_PITCH));
  const p = new THREE.Vector3(), c = new THREE.Vector3();
  // The band of the picture the table must sit in (normalised: -1 bottom, 1 top), clear of the
  // scoreboard at the top and the tools at the sides.
  const TOP = 0.7, BOTTOM = -0.9, SIDE = 0.8;
  // where the corners land with the camera `d` back from a point `s` along the view past the middle
  const span = (d: number, s: number) => {
    c.set(W / 2 + dir.x * s, 0, H / 2 + dir.y * s);
    probe.position.copy(c).addScaledVector(f, -d);
    probe.up.set(0, 1, 0);
    probe.lookAt(c);
    probe.updateMatrixWorld();
    probe.matrixWorldInverse.copy(probe.matrixWorld).invert();
    let x = 0, lo = Infinity, hi = -Infinity, behind = false;
    for (const k of corners) {
      p.copy(k).applyMatrix4(probe.matrixWorldInverse).applyMatrix4(probe.projectionMatrix);
      if (p.z > 1) behind = true;
      x = Math.max(x, Math.abs(p.x));
      lo = Math.min(lo, p.y);
      hi = Math.max(hi, p.y);
    }
    return { x, lo, hi, behind };
  };
  // At a distance, slide the view along the table until the table sits in the middle of the band
  // (a tall screen's lens looks above its own middle, so the plain middle of the table won't do).
  const centred = (d: number): number => {
    let a = -300, b = 300;
    for (let i = 0; i < 24; i++) {
      const m = (a + b) / 2;
      const r = span(d, m);
      // sliding forward moves the table down the picture
      if ((r.lo + r.hi) / 2 > (TOP + BOTTOM) / 2) a = m; else b = m;
    }
    return (a + b) / 2;
  };
  const fits = (d: number): boolean => {
    const r = span(d, centred(d));
    return !r.behind && r.x <= SIDE && r.hi <= TOP && r.lo >= BOTTOM;
  };
  let lo = 60, hi = 2500;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid; else lo = mid;
  }
  const s = centred(hi);
  look.set(W / 2 + dir.x * s, 0, H / 2 + dir.y * s);
  eye.copy(look).addScaledVector(f, -hi);
}

/** How far it is from (x, z) back to the cushions, going against (dx, dz). */
function roomBehind(x: number, z: number, dx: number, dz: number): number {
  let t = Infinity;
  if (dx > 1e-6) t = Math.min(t, x / dx); else if (dx < -1e-6) t = Math.min(t, (x - W) / dx);
  if (dz > 1e-6) t = Math.min(t, z / dz); else if (dz < -1e-6) t = Math.min(t, (z - H) / dz);
  return Math.max(0, t);
}

/** A vertical field of view that keeps at least `minH` degrees across, however narrow the screen. */
export function playerFov(aspect: number, minV = 52, minH = 62): number {
  const h = (minH * Math.PI) / 360;
  const v = (2 * Math.atan(Math.tan(h) / Math.max(0.2, aspect)) * 180) / Math.PI;
  return Math.max(minV, Math.min(100, v));
}
