import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { H, W } from "../src/core/table";
import { playerFov, watchSide, wholeTable } from "../src/game/three/camera";

const lens = (aspect: number): THREE.PerspectiveCamera => {
  const c = new THREE.PerspectiveCamera(playerFov(aspect), aspect, 2, 3000);
  c.updateProjectionMatrix();
  return c;
};

describe("the whole-table view after a shot", () => {
  for (const aspect of [16 / 9, 2.16, 4 / 3, 390 / 1266]) {
    it(`fits every pocket on a ${aspect.toFixed(2)} screen`, () => {
      const cam = lens(aspect);
      const eye = new THREE.Vector3(), look = new THREE.Vector3();
      for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.7]) {
        wholeTable(cam, watchSide({ x: 60, y: 30 }, angle, aspect), eye, look);
        cam.position.copy(eye);
        cam.lookAt(look);
        cam.updateMatrixWorld();
        for (const x of [-16, W / 2, W + 16]) for (const z of [-16, H + 16]) {
          const p = new THREE.Vector3(x, 0, z).project(cam);
          expect(Math.abs(p.x)).toBeLessThanOrEqual(0.81);
          expect(p.y).toBeLessThanOrEqual(0.71);
          expect(p.y).toBeGreaterThanOrEqual(-0.91);
        }
        // and it looks down at the table from above the lamps' light, not through the room
        expect(eye.y).toBeGreaterThan(150);
      }
    });
  }

  it("looks across a wide screen and down a tall one, from behind the shot", () => {
    expect(watchSide({ x: 100, y: 30 }, Math.PI / 2, 16 / 9)).toEqual({ x: 0, y: 1 });
    expect(watchSide({ x: 100, y: 80 }, -Math.PI / 2, 16 / 9)).toEqual({ x: 0, y: -1 });
    // a shot along the table on a wide screen: the side nearer the cue ball
    expect(watchSide({ x: 100, y: 20 }, 0, 16 / 9)).toEqual({ x: 0, y: 1 });
    expect(watchSide({ x: 40, y: 50 }, 0, 0.46)).toEqual({ x: 1, y: 0 });
  });
});

describe("the whole-table view on a tall screen's lens", () => {
  it("fills the picture, not a corner of it", () => {
    // as table3d's playerLens: the lower part of a taller picture
    const w = 390, h = 844, extra = Math.round(h * 0.5);
    const aspect = w / (h + extra);
    const cam = new THREE.PerspectiveCamera(playerFov(aspect), aspect, 2, 3000);
    cam.setViewOffset(w, h + extra, 0, extra, w, h);
    cam.updateProjectionMatrix();
    const eye = new THREE.Vector3(), look = new THREE.Vector3();
    wholeTable(cam, watchSide({ x: 60, y: 30 }, 0, aspect), eye, look);
    cam.position.copy(eye);
    cam.lookAt(look);
    cam.updateMatrixWorld();
    let lo = Infinity, hi = -Infinity, wide = 0;
    for (const x of [-16, W + 16]) for (const z of [-16, H + 16]) {
      const p = new THREE.Vector3(x, 0, z).project(cam);
      lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); wide = Math.max(wide, Math.abs(p.x));
    }
    // it reaches the band's top or bottom, or the sides
    expect(Math.max(hi - lo, wide * 2)).toBeGreaterThan(1.5);
    expect(hi).toBeLessThanOrEqual(0.71);
    expect(lo).toBeGreaterThanOrEqual(-0.91);
  });
});
