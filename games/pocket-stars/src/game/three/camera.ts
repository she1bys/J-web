import * as THREE from "three";
import { H, W, type Vec } from "../../core/table";

/**
 * The player's-eye camera: someone standing at the table. While a shot is lined up it is behind
 * the cue ball, eyes a little above the cue, looking down the line of the shot; once the ball is
 * struck it steps back and up to watch; while the cue ball is being placed it holds still. Moves
 * between these are eased, and turning with the aim goes round the cue ball rather than through it.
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
const WATCH_BACK = 125;
const WATCH_EYE = 135;
const BLEND = 0.7; // seconds to move from one kind of view to another

const ease = (t: number) => (t >= 1 ? 1 : t * t * (3 - 2 * t));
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

  /** Point the camera for this frame (`dt` seconds since the last). */
  update(camera: THREE.PerspectiveCamera, shot: CameraShot, dt: number): void {
    if (shot.stage !== this.stage) {
      this.fromEye.copy(this.eye);
      this.fromLook.copy(this.look);
      this.blend = 0;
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
      this.yaw += shortest(this.yaw, shot.angle) * (1 - Math.exp(-dt * 18));
      this.focus.lerp(new THREE.Vector3(shot.at.x, 0, shot.at.y), 1 - Math.exp(-dt * 10));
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
      const dx = Math.cos(shot.angle), dz = Math.sin(shot.angle);
      // back and up from where the shot was played, looking between it and the middle of the table
      wantEye.set(shot.at.x - dx * WATCH_BACK, WATCH_EYE, shot.at.y - dz * WATCH_BACK);
      wantLook.set((shot.at.x + dx * 50 + W / 2) / 2, 0, (shot.at.y + dz * 50 + H / 2) / 2);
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
