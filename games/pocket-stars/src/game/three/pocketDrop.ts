import * as THREE from "three";
import { G, type Ball } from "../../core/physics";
import { H, R, W, type Vec } from "../../core/table";

/** How deep the dark cups under the pockets are (cm below the cloth). Falling balls rest out of sight at the bottom. */
export const CUP_DEPTH = 8;
/** The cups hang this far below the cloth (their lip tucks under the edge of the model's hole). */
export const CUP_TOP = -0.4;
/**
 * Where a fallen ball's centre comes to rest: wholly under the cup's floor, so the floor hides it
 * and nothing of it is left to vanish when the drop is over.
 */
export const REST_Y = CUP_TOP - CUP_DEPTH - R - 0.5;

// A small 3D simulation of its own, for the picture only (the game has already counted the ball
// in): gravity, the round lip of the hole, the pocket's wall and the ball's spin.

/** The holes' radius in the model (cm, measured): the pocket below is a round shaft as wide. */
export const HOLE_R = 5.3;
/**
 * Below the hole the pocket narrows like a funnel to a throat a little wider than a ball, so the
 * ball is steered down the middle as it falls, and from above the dark funnel walls show round it.
 */
export const THROAT_R = 4.1;
/** The funnel's radius at height y (cm; 0 the cloth, −CUP_DEPTH the bottom). */
export const funnelR = (y: number): number => HOLE_R + (THROAT_R - HOLE_R) * THREE.MathUtils.clamp(-y / CUP_DEPTH, 0, 1);
/** How high the back of the pocket (the rail's facing) stands above the cloth. */
const BACK_TOP = 4.5;

export interface Fall {
  p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; spin: THREE.Vector3; hole: Vec; t: number;
  /** away from the table (unit, plan): the side of the hole with the rail's facing behind it */
  out: Vec;
}

const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3();

export function startDrop(ball: Ball, hole: Vec, q: THREE.Quaternion): Fall {
  // as it went in, but at least at a gentle roll, and on a line that finds the hole (the game's
  // pockets catch a little wide of the model's holes)
  let vx = ball.v.x, vz = ball.v.y;
  let speed = Math.hypot(vx, vz);
  const tx = hole.x - ball.p.x, tz = hole.y - ball.p.y;
  const dist = Math.hypot(tx, tz) || 1;
  const ux = tx / dist, uz = tz / dist;
  if (speed < 1) { vx = ux; vz = uz; speed = 1; }
  let dx = vx / speed, dz = vz / speed;
  // how far the line passes from the hole's middle; past a third of the hole, it bends in
  const along = tx * dx + tz * dz;
  const miss = Math.abs(tx * dz - tz * dx);
  if (along <= 0 || miss > HOLE_R * 0.35) {
    const k = along <= 0 ? 1 : Math.min(1, (miss - HOLE_R * 0.35) / HOLE_R);
    dx += (ux - dx) * k; dz += (uz - dz) * k;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
  }
  // (a slow ball creeps to the edge and tips over it; a fast one is checked at the back)
  speed = THREE.MathUtils.clamp(speed, 32, 320);
  const v = new THREE.Vector3(dx * speed, 0, dz * speed);
  // the back of the pocket faces away from the nearest point of the cloth
  const cx = THREE.MathUtils.clamp(hole.x, 0, W), cy = THREE.MathUtils.clamp(hole.y, 0, H);
  const ol = Math.hypot(hole.x - cx, hole.y - cy) || 1;
  return {
    out: { x: (hole.x - cx) / ol, y: (hole.y - cy) / ol },
    p: new THREE.Vector3(ball.p.x, R, ball.p.y), v, q: q.clone(),
    // rolling: spin axis up × v, rate |v| / R
    spin: new THREE.Vector3(v.z, 0, -v.x).divideScalar(R),
    hole, t: 0,
  };
}

/** Run a falling ball on to time `t` (s since it went in). */
export function dropStep(f: Fall, t: number): void {
  const H_STEP = 1 / 600;
  while (f.t + H_STEP <= t) {
    f.t += H_STEP;
    const dt = H_STEP;
    const p = f.p, v = f.v;
    const ox = p.x - f.hole.x, oz = p.z - f.hole.y;
    const d = Math.hypot(ox, oz);
    const below = p.y < R - 1e-4;
    if (d > HOLE_R && !below) {
      // still on the cloth: rolling, held up by it
      p.y = R; v.y = 0;
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0) { const k = Math.max(0, sp - 0.012 * G * dt) / sp; v.x *= k; v.z *= k; }
      f.spin.set(v.z, 0, -v.x).divideScalar(R);
    } else v.y -= G * dt;
    p.addScaledVector(v, dt);
    // the lip: a circle round the hole at cloth height; the ball rolls over it and is pushed off it
    {
      const qx = p.x - f.hole.x, qz = p.z - f.hole.y;
      const qd = Math.hypot(qx, qz) || 1e-6;
      const rx = f.hole.x + (qx / qd) * HOLE_R, rz = f.hole.y + (qz / qd) * HOLE_R;
      tmpV.set(p.x - rx, p.y, p.z - rz);
      const dl = tmpV.length();
      if (dl < R && dl > 1e-6) {
        tmpV.divideScalar(dl);
        p.addScaledVector(tmpV, R - dl);
        const vn = v.dot(tmpV);
        if (vn < 0) v.addScaledVector(tmpV, -vn * 1.25); // a soft knock: most of the push goes
      }
    }
    // The shaft's wall: below the cloth all round, and above it at the back, where the rail's
    // facing stands. The ball knocks against it, loses most of its speed and falls on.
    {
      const qx = p.x - f.hole.x, qz = p.z - f.hole.y;
      const qd = Math.hypot(qx, qz);
      // the wall where the ball's lower half meets it: narrowing as it goes down
      const lim = Math.max(0.25, funnelR(p.y - R * 0.6) - R);
      const back = qd > 1e-6 && (qx * f.out.x + qz * f.out.y) / qd > -0.15;
      if (qd > lim && (p.y < 0 || (back && p.y < BACK_TOP && qd < HOLE_R + R))) {
        const wx = qx / qd, wz = qz / qd;
        p.x = f.hole.x + wx * lim; p.z = f.hole.y + wz * lim;
        const vn = v.x * wx + v.z * wz;
        if (vn > 0) {
          v.x -= wx * vn * 1.35; v.z -= wz * vn * 1.35; // back off the wall at 35 %
          v.x *= 0.8; v.z *= 0.8;
          f.spin.multiplyScalar(0.6);
        }
      }
    }
    // turn the ball by its spin
    const w = f.spin.length();
    if (w > 0) {
      tmpQ.setFromAxisAngle(tmpV.copy(f.spin).divideScalar(w), w * dt);
      f.q.premultiply(tmpQ);
    }
    // deep enough: it rests out of sight
    if (p.y < REST_Y) { p.y = REST_Y; v.set(0, 0, 0); f.spin.set(0, 0, 0); }
  }
}

