import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { G, newBall } from "../src/core/physics";
import { POCKETS, R, W } from "../src/core/table";
import { CUP_DEPTH, CUP_TOP, HOLE_R, REST_Y, dropStep, funnelR, startDrop } from "../src/game/three/pocketDrop";
import { DROP_TIME } from "../src/game/three/table3d";

// Balls going into a pocket, in 3D: they carry on as they went in, roll over the lip, fall under
// standard gravity and end up out of sight in the pocket, never back on the rail.
const corner = POCKETS[0], side = POCKETS[1];
const entries: [string, number, number, number, number, { x: number; y: number }][] = [
  ["corner, slow, straight in", 1.8, 1.8, -60, -60, corner],
  ["corner, hard, straight in", 1.8, 1.8, -320, -320, corner],
  ["corner, along the rail", 4, R, -150, 0, corner],
  ["side, straight in", W / 2, 1.3, 0, -120, side],
  ["side, hard at an angle", W / 2 - 2, 1.3, 150, -260, side],
];

describe("a ball going down a pocket", () => {
  it("uses standard gravity", () => expect(G).toBeCloseTo(980.665, 3));

  for (const [name, x, y, vx, vy, hole] of entries) {
    it(name, () => {
      const b = newBall(1, x, y);
      b.v = { x: vx, y: vy };
      const f = startDrop(b, hole, new THREE.Quaternion());
      let gone = Infinity, highest = -Infinity;
      for (let t = 0; t <= 0.6; t += 0.005) {
        dropStep(f, t);
        highest = Math.max(highest, f.p.y);
        const d = Math.hypot(f.p.x - hole.x, f.p.z - hole.y);
        // once below the cloth it is inside the pocket's shaft
        if (f.p.y < 0) expect(d).toBeLessThanOrEqual(HOLE_R - R + 1e-6);
        if (f.p.y < -R && gone === Infinity) gone = t;
      }
      expect(highest).toBeLessThanOrEqual(R + 1e-6); // never jumps up onto the rail
      expect(gone).toBeLessThan(0.35); // out of sight quickly, well inside the drop's time
      expect(f.p.y).toBeCloseTo(REST_Y, 3); // resting at the bottom
    });
  }

  it("falls like a dropped ball: about √(2h/g) from the lip to the bottom", () => {
    // straight down the middle at the slowest entry speed: time from leaving the cloth to the bottom
    const b = newBall(1, corner.x + 4, corner.y + 4);
    b.v = { x: -50, y: -50 };
    const f = startDrop(b, corner, new THREE.Quaternion());
    let leave = -1, land = -1;
    for (let t = 0; t <= 0.6; t += 0.001) {
      dropStep(f, t);
      if (leave < 0 && f.p.y < R - 0.05) leave = t;
      if (land < 0 && f.p.y <= REST_Y + 1e-6) land = t;
    }
    const free = Math.sqrt((2 * (R - REST_Y)) / G);
    expect(land - leave).toBeGreaterThan(free * 0.8);
    expect(land - leave).toBeLessThan(free * 1.6);
  });

  it("a ball that only just trickles in creeps over the edge and is gone before the drop ends", () => {
    // at the far edge of the corner's catch, barely moving
    const b = newBall(1, corner.x + 5.9 * Math.SQRT1_2, corner.y + 5.9 * Math.SQRT1_2);
    b.v = { x: -2, y: -2 };
    const f = startDrop(b, { x: -0.4, y: -0.4 }, new THREE.Quaternion());
    let under = Infinity;
    for (let t = 0; t <= DROP_TIME; t += 0.005) {
      dropStep(f, t);
      if (under === Infinity && f.p.y < -R) under = t;
    }
    expect(under).toBeLessThan(DROP_TIME - 0.15);
    expect(f.p.y).toBeCloseTo(REST_Y, 3);
  });

  it("comes to rest wholly under the cup's floor, out of sight", () => {
    // the top of the ball below the floor the cups are drawn with (table3d)
    expect(REST_Y + R).toBeLessThan(CUP_TOP - CUP_DEPTH);
  });

  it("is steered down the funnel: it ends in the throat's middle", () => {
    for (const [, x, y, vx, vy, hole] of entries) {
      const b = newBall(1, x, y);
      b.v = { x: vx, y: vy };
      const f = startDrop(b, hole, new THREE.Quaternion());
      dropStep(f, 0.6);
      expect(Math.hypot(f.p.x - hole.x, f.p.z - hole.y)).toBeLessThanOrEqual(funnelR(-CUP_DEPTH) - R + 0.3);
    }
  });

  it("goes on exactly as it went in: no sudden turn or push", () => {
    const b = newBall(1, 4, R);
    b.v = { x: -38, y: 0 };
    const f = startDrop(b, corner, new THREE.Quaternion());
    expect(f.v.x).toBe(-38);
    expect(f.v.y).toBe(0);
    expect(f.v.z).toBe(0);
  });

  it("is gathered in smoothly: along the rail, its line turns a little each frame", () => {
    const b = newBall(1, 3.2, 3.8);
    b.v = { x: -38, y: 0 };
    const f = startDrop(b, corner, new THREE.Quaternion());
    let prev = Math.atan2(f.v.z, f.v.x), gone = Infinity;
    for (let i = 1; i <= 36; i++) {
      dropStep(f, i / 60);
      if (f.p.y >= R - 1e-6) {
        const a = Math.atan2(f.v.z, f.v.x);
        const turn = Math.abs(Math.atan2(Math.sin(a - prev), Math.cos(a - prev)));
        expect(turn).toBeLessThan(0.2); // never a kink
        prev = a;
      }
      if (f.p.y < -R && gone === Infinity) gone = i / 60;
    }
    expect(gone).toBeLessThan(DROP_TIME - 0.15);
  });

  it("a ball all but stopped at the mouth is drawn in gently and gone in time", () => {
    const b = newBall(1, corner.x + 7, corner.y + 4);
    b.v = { x: -1, y: 0 };
    const f = startDrop(b, corner, new THREE.Quaternion());
    let last = 1, gone = Infinity;
    for (let i = 1; i <= 36; i++) {
      dropStep(f, i / 60);
      const sp = Math.hypot(f.v.x, f.v.z);
      if (f.p.y >= R - 1e-6) { expect(sp - last).toBeLessThan(6); last = sp; } // no jump in speed
      if (f.p.y < -R && gone === Infinity) gone = i / 60;
    }
    expect(gone).toBeLessThan(DROP_TIME - 0.1);
  });
  // Hard pots that once climbed back out over the far lip and circled the pocket on the rail
  // (from simulated full-power shots: where the game counted them in, and how fast).
  const skims: [string, number, number, number, number, number][] = [
    ["side, skimming across the mouth", 109.4, 111.3, 453, 54, 4],
    ["side, skimming the other way", 114.8, 0.4, -606, -104, 1],
    ["corner, crossing the hole off its middle", 219.3, 1.2, 354, 151, 2],
    ["corner, hard down the end rail", 3.2, 3.4, 133, -415, 0],
    ["corner, caught at the far edge of its catch", 2.2, 107.9, -350, -91, 5],
  ];
  for (const [name, x, y, vx, vy, pk] of skims) {
    it(`a hard pot never comes back out: ${name}`, () => {
      const hole = { x: POCKETS[pk].x, y: POCKETS[pk].y };
      const b = newBall(1, x, y);
      b.v = { x: vx, y: vy };
      const f = startDrop(b, hole, new THREE.Quaternion());
      const d0 = Math.hypot(x - hole.x, y - hole.y);
      let far = 0, gone = Infinity;
      for (let t = 0; t <= DROP_TIME; t += 0.005) {
        dropStep(f, t);
        far = Math.max(far, Math.hypot(f.p.x - hole.x, f.p.z - hole.y));
        if (f.p.y < -R && gone === Infinity) gone = t;
      }
      expect(far).toBeLessThanOrEqual(d0 + 0.5); // no further from the hole than where it went in
      expect(gone).toBeLessThan(0.4);
      expect(f.p.y).toBeCloseTo(REST_Y, 3);
    });
  }
});
