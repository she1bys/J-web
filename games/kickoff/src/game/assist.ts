// Driver assists for the player's own car (Joana's Games). They only change what the player asks of the car, the same
// way a hand on the pad would, so the simulation underneath stays exactly as it was: bots, replays and online play see
// ordinary inputs. Each one can be turned off in Settings, Controls.
//
//  - Landing help: falling towards the floor with the car tilted and no air input, the car levels itself so it lands
//    on its wheels instead of bouncing off its roof or side.
//  - Smooth keyboard steering: a key turns the wheels over a moment instead of all at once, so small corrections at
//    speed don't throw the car sideways. (A stick is already smooth.)
//  - Get back up: on its roof or side for a moment, the car presses jump for you, which rolls it back over.

import * as K from '../sim/consts.ts';
import type { Car, Controls } from '../sim/car.ts';
import { cross, dot, len, v3 } from '../sim/vec.ts';

export type AssistSettings = { landing: boolean; smoothSteer: boolean; autoRecover: boolean };

const LAND_LOOKAHEAD = 0.75; // s: start levelling this long before the wheels would touch
const LAND_KP = 3.2; // how hard it turns towards level, per radian off
const LAND_KD = 0.55; // and how much it holds back the spin it already has
const LAND_STICK = 0.15; // any air input stronger than this and the player is flying the car: hands off
const WALL_CLEAR = 600 * K.CM; // near a wall the car may be meant to land on it: hands off

const STEER_RISE = 7; // per second, from straight to full lock in about 1/7 s
const STEER_FALL = 12; // back to straight a little faster

const RECOVER_AFTER = 0.45; // s on the roof or side before jump is pressed for you
const RECOVER_GAP = 1.0; // s before it tries again

export class Assist {
  private steer = 0;
  private stuck = 0;
  private cooldown = 0;
  private pulse = false;

  reset(): void {
    this.steer = 0;
    this.stuck = 0;
    this.cooldown = 0;
    this.pulse = false;
  }

  /** Adjust the controls the player gave for one step of the car. */
  apply(car: Car, c: Controls, s: AssistSettings, usingPad: boolean, dt = 1 / K.TICK_RATE): void {
    // ---- smooth keyboard steering ----
    if (s.smoothSteer && !usingPad && car.isOnGround) {
      const target = c.steer;
      const rate = Math.abs(target) > Math.abs(this.steer) && Math.sign(target) !== -Math.sign(this.steer) ? STEER_RISE : STEER_FALL;
      const step = rate * dt;
      this.steer += Math.max(-step, Math.min(step, target - this.steer));
      // a powerslide wants the full turn at once
      c.steer = c.handbrake ? target : this.steer;
    } else {
      this.steer = c.steer;
    }

    // ---- landing help ----
    if (s.landing) this.land(car, c);

    // ---- get back up ----
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse) {
      // one step held, one let go, so the car sees a fresh press
      this.pulse = false;
      return;
    }
    const up = car.up;
    const upsideDown = !car.isOnGround && car.worldContact.hasContact && car.worldContact.normal.z > 0.7 && up.z < 0.25;
    if (s.autoRecover && upsideDown && !c.jump && car.body.vel.z < 1 && len(car.body.vel) < 400 * K.CM) {
      this.stuck += dt;
      if (this.stuck >= RECOVER_AFTER && this.cooldown === 0) {
        c.jump = true;
        this.pulse = true;
        this.stuck = 0;
        this.cooldown = RECOVER_GAP;
      }
    } else {
      this.stuck = 0;
    }
  }

  private land(car: Car, c: Controls): void {
    if (car.isOnGround || car.worldContact.hasContact) return;
    if (car.isFlipping || car.isAutoFlipping || car.isJumping) return;
    if (c.boost || Math.abs(c.pitch) > LAND_STICK || Math.abs(c.roll) > LAND_STICK) return;
    const b = car.body;
    const p = b.pos;
    // only over the open floor, not by a wall or in a goal, where the car may be meant to land on the wall
    if (Math.abs(p.x) > K.ARENA.halfX - WALL_CLEAR || Math.abs(p.y) > K.ARENA.halfY - WALL_CLEAR) return;
    const vz = b.vel.z;
    if (vz > 0) return; // still going up: the player has time
    // when the wheels would reach the floor, falling under gravity
    const h = p.z - 17 * K.CM; // the car's middle rests about 17 cm up
    if (h <= 0) return;
    const g = -K.GRAVITY_Z;
    const t = (vz + Math.sqrt(vz * vz + 2 * g * h)) / g;
    if (t > LAND_LOOKAHEAD) return;

    const up = car.up;
    const worldUp = v3(0, 0, 1);
    // the axis to turn about to stand the car up, scaled by how far off it is
    const axis = cross(up, worldUp);
    const s = len(axis);
    const angle = Math.atan2(s, up.z);
    if (angle < 0.08) return; // level enough
    const k = s > 1e-6 ? angle / s : 0;
    const err = v3(axis.x * k, axis.y * k, axis.z * k);
    // the car turns about -right when pitching and -forward when rolling (sim/car.ts updateAirTorque)
    const r = car.right;
    const f = car.forward;
    const dirPitch = v3(-r.x, -r.y, -r.z);
    const dirRoll = v3(-f.x, -f.y, -f.z);
    const w = b.angVel;
    // more urgent the closer the floor
    const urgency = 1 + (LAND_LOOKAHEAD - t) * 1.5;
    const pitch = (dot(err, dirPitch) * LAND_KP - dot(w, dirPitch) * LAND_KD) * urgency;
    const roll = (dot(err, dirRoll) * LAND_KP - dot(w, dirRoll) * LAND_KD) * urgency;
    // blend with what the player is holding (small inputs are kept, the rest is filled in)
    c.pitch = clamp1(c.pitch + pitch);
    c.roll = clamp1(c.roll + roll);
  }
}

const clamp1 = (x: number): number => Math.max(-1, Math.min(1, x));
