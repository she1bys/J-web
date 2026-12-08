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
/** The radius the cloth is rounded to at the edge of a hole (cm). */
export const EDGE_R = 0.9;
/** The fastest a ball goes into the pocket (cm/s): a hard pot. */
const MAX_IN = 320;
/**
 * The pocket's mouth gathers a ball in as it rolls the last few centimetres (in the game it is
 * already in): its line turns toward the hole's middle at up to TURN radians a second, and one
 * creeping in is drawn on, over the dip of the mouth, up to CREEP cm/s at PULL cm/s².
 */
const TURN = 9, CREEP = 30, PULL = 260;
/** How high the back of the pocket (the rail's facing) stands above the cloth. */
const BACK_TOP = 4.5;

export interface Fall {
  p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; spin: THREE.Vector3; hole: Vec; t: number;
  /** away from the table (unit, plan): the side of the hole with the rail's facing behind it */
  out: Vec;
}

const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3();

export function startDrop(ball: Ball, hole: Vec, q: THREE.Quaternion): Fall {
  // Carrying on exactly as it went in: no sudden turn or push. The pocket's mouth gathers it in
  // from here (dropStep). A ball that has all but stopped is set rolling, very gently, at the hole.
  let vx = ball.v.x, vz = ball.v.y;
  const speed = Math.hypot(vx, vz);
  if (speed < 0.5) {
    const tx = hole.x - ball.p.x, tz = hole.y - ball.p.y;
    const l = Math.hypot(tx, tz) || 1;
    vx = (tx / l) * 0.5; vz = (tz / l) * 0.5;
  } else if (speed > MAX_IN) { vx *= MAX_IN / speed; vz *= MAX_IN / speed; }
  const v = new THREE.Vector3(vx, 0, vz);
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

/** The pull of the pocket's mouth on a ball still on the flat of the cloth (see TURN). */
function gather(f: Fall, d: number, dt: number): void {
  const v = f.v;
  const ux = (f.hole.x - f.p.x) / d, uz = (f.hole.y - f.p.z) / d;
  let sp = Math.hypot(v.x, v.z);
  if (sp < 1e-6) { v.x = ux * 1e-3; v.z = uz * 1e-3; sp = 1e-3; }
  // turn the line toward the hole's middle, at most TURN·dt this step; a fast ball turns
  // faster, on a curve tight enough to bring it over the lip (wider, it would circle the hole)
  const dx = v.x / sp, dz = v.z / sp;
  const off = Math.atan2(dx * uz - dz * ux, dx * ux + dz * uz);
  const turn = Math.max(TURN, (2 * sp) / (d + HOLE_R + EDGE_R)) * dt;
  const a = THREE.MathUtils.clamp(off, -turn, turn);
  const c = Math.cos(a), s = Math.sin(a);
  const nx = dx * c - dz * s, nz = dx * s + dz * c;
  // and a ball creeping in is drawn on, gently
  if (sp < CREEP) sp = Math.min(CREEP, sp + PULL * dt);
  v.x = nx * sp; v.z = nz * sp;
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
    if (d >= HOLE_R + EDGE_R && !below) {
      // still on the flat of the cloth: rolling, held up by it
      p.y = R; v.y = 0;
      gather(f, d, dt);
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0) { const k = Math.max(0, sp - 0.012 * G * dt) / sp; v.x *= k; v.z *= k; }
      f.spin.set(v.z, 0, -v.x).divideScalar(R);
    } else v.y -= G * dt;
    p.addScaledVector(v, dt);
    // The edge of the hole is rounded (the cloth is drawn down over it): the ball rolls over that
    // curve, its centre swinging down round it, until it falls away into the pocket.
    {
      const qx = p.x - f.hole.x, qz = p.z - f.hole.y;
      const qd = Math.hypot(qx, qz) || 1e-6;
      // the nearest point of the curve's core: a ring EDGE_R outside the hole, EDGE_R down
      const rx = f.hole.x + (qx / qd) * (HOLE_R + EDGE_R), rz = f.hole.y + (qz / qd) * (HOLE_R + EDGE_R);
      tmpV.set(p.x - rx, p.y + EDGE_R, p.z - rz);
      const dl = tmpV.length();
      if (dl < R + EDGE_R && dl > 1e-6 && qd < HOLE_R + EDGE_R) {
        tmpV.divideScalar(dl);
        p.addScaledVector(tmpV, R + EDGE_R - dl);
        const vn = v.dot(tmpV);
        if (vn < 0) v.addScaledVector(tmpV, -vn); // held on the curve, no bounce: it's cloth
        // still rolling, now about the point where it touches the edge
        f.spin.crossVectors(tmpV, v).divideScalar(R);
      }
    }
    // The jaws and the pocket's facing, all round the hole: a ball that has tipped over the lip
    // never climbs back out onto the cloth. Heading out again (a hard one skimming across the
    // mouth), it knocks against them, loses its speed and drops.
    if (p.y >= 0 && p.y < R - 1e-3) {
      const qx = p.x - f.hole.x, qz = p.z - f.hole.y;
      const qd = Math.hypot(qx, qz);
      if (qd > 1e-6 && qd < HOLE_R + EDGE_R && qd > funnelR(0) - R) {
        const wx = qx / qd, wz = qz / qd;
        const vn = v.x * wx + v.z * wz;
        if (vn > 0) {
          v.x -= wx * vn * 1.35; v.z -= wz * vn * 1.35;
          v.x *= 0.8; v.z *= 0.8;
          f.spin.multiplyScalar(0.6);
        }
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

