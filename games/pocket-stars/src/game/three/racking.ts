import * as THREE from "three";
import { R, type Vec } from "../../core/table";

/**
 * Racking: as a rack begins, the balls roll in from around the spot to their places (the middle
 * ones first), held in a wooden triangle that then lifts away. A 9-ball diamond has no triangle:
 * its balls just roll in. World axes as in table3d.ts: X = table x, Z = table y, Y up, cm.
 */

const ROLL = 0.5; // s for each ball to roll in
const STAGGER = 0.035; // s between one ball and the next
const LIFT_AT = 0.25; // s after the last ball is in, the triangle goes up
const LIFT = 0.45; // s it takes to lift and fade
const BAR = 1.3; // the triangle's wood: width and height (cm)

const ease = (k: number) => 1 - (1 - k) ** 3;

interface Roll { n: number; from: Vec; delay: number }

export class Racking {
  readonly group = new THREE.Group();
  private rolls: Roll[] = [];
  private born = 0;
  private end = 0;
  private frame: THREE.Group | null = null;
  private readonly wood = new THREE.MeshStandardMaterial({ color: "#6b3f1f", roughness: 0.55, metalness: 0, transparent: true });

  get active(): boolean {
    return this.rolls.length > 0 || this.frame !== null;
  }

  /** Rack these balls (where they will sit) from `now` (s). */
  start(balls: { n: number; p: Vec }[], now: number, random: () => number = Math.random): void {
    this.stop();
    if (balls.length < 2) return;
    const c = balls.reduce((a, b) => ({ x: a.x + b.p.x / balls.length, y: a.y + b.p.y / balls.length }), { x: 0, y: 0 });
    const far = Math.max(...balls.map(b => Math.hypot(b.p.x - c.x, b.p.y - c.y)));
    // the middle ones first, as a racker's hands push the outer ones in round them
    const order = [...balls].sort((a, b) => Math.hypot(a.p.x - c.x, a.p.y - c.y) - Math.hypot(b.p.x - c.x, b.p.y - c.y));
    this.rolls = order.map((b, i) => {
      const dx = b.p.x - c.x, dy = b.p.y - c.y, d = Math.hypot(dx, dy) || 1;
      const out = 6 + 10 * (d / (far || 1)) + random() * 4;
      const turn = (random() - 0.5) * 0.9;
      const ux = dx / d, uy = dy / d;
      return { n: b.n, from: { x: (ux * Math.cos(turn) - uy * Math.sin(turn)) * out, y: (ux * Math.sin(turn) + uy * Math.cos(turn)) * out }, delay: i * STAGGER };
    });
    this.born = now;
    const lastIn = (balls.length - 1) * STAGGER + ROLL;
    this.end = lastIn + LIFT_AT + LIFT;
    const corners = triangleCorners(balls.map(b => b.p), c, far);
    if (corners) {
      this.frame = buildTriangle(corners, c, this.wood);
      this.group.add(this.frame);
    }
  }

  /** Done at once (the player shot, or a new rack came). */
  stop(): void {
    this.rolls = [];
    if (this.frame) {
      this.group.remove(this.frame);
      this.frame.traverse(o => (o as THREE.Mesh).geometry?.dispose());
      this.frame = null;
    }
  }

  /** Where ball `n` is still to roll from (offset, cm) and how far it has to go, at `now`; null once it's in. */
  offset(n: number, now: number): { x: number; y: number; left: number } | null {
    const r = this.rolls.find(x => x.n === n);
    if (!r) return null;
    const k = Math.max(0, Math.min(1, (now - this.born - r.delay) / ROLL));
    if (k >= 1) return null;
    const f = 1 - ease(k);
    return { x: r.from.x * f, y: r.from.y * f, left: Math.hypot(r.from.x, r.from.y) * f };
  }

  /** Move on to `now`: the triangle fades in, holds, and lifts away; all done, it is cleared. */
  update(now: number): void {
    const t = now - this.born;
    if (this.frame) {
      const liftAt = this.end - LIFT;
      const k = Math.max(0, Math.min(1, (t - liftAt) / LIFT));
      this.frame.position.y = ease(k) * 9;
      this.wood.opacity = Math.min(1, t / 0.15) * (1 - k);
    }
    if (t >= this.end) this.stop();
  }
}

/**
 * The rack's three corner balls, if it is a triangle (8-ball, 10-ball, straight pool): the three
 * furthest from the middle, a third of a turn apart. A diamond (9-ball) has only two that far.
 */
function triangleCorners(ps: Vec[], c: Vec, far: number): Vec[] | null {
  const outer = ps.filter(p => Math.hypot(p.x - c.x, p.y - c.y) > far * 0.95);
  if (outer.length !== 3) return null;
  return outer;
}

/** A wooden triangle round the rack: each corner pushed out so the wood sits just clear of the balls. */
function buildTriangle(corners: Vec[], c: Vec, wood: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const clear = R + 0.3 + BAR / 2;
  const v = corners.map(p => {
    const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy);
    return new THREE.Vector3(p.x + (dx / d) * clear * 2, BAR / 2, p.y + (dy / d) * clear * 2);
  });
  for (let i = 0; i < 3; i++) {
    const a = v[i], b = v[(i + 1) % 3];
    const len = a.distanceTo(b) + BAR;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(len, BAR, BAR), wood);
    bar.position.copy(a).add(b).multiplyScalar(0.5);
    bar.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    bar.castShadow = true;
    g.add(bar);
  }
  return g;
}
