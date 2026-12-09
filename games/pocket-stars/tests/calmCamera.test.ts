import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { PlayerCamera } from "../src/game/three/camera";

/** Reduced motion: the player's camera cuts to each new view instead of gliding there. */
describe("the player's camera with reduced motion", () => {
  const aim = { stage: "aim" as const, at: { x: 60, y: 60 }, angle: 0.3 };
  const watch = { stage: "watch" as const, at: { x: 60, y: 60 }, angle: 0.3 };
  const after = (cut: boolean, frames: number) => {
    const pc = new PlayerCamera();
    pc.cut = cut;
    const cam = new THREE.PerspectiveCamera(55, 16 / 9, 1, 5000);
    for (let i = 0; i < 120; i++) pc.update(cam, aim, 1 / 60);
    for (let i = 0; i < frames; i++) pc.update(cam, watch, 1 / 60);
    return cam.position.clone();
  };

  it("glides to the whole-table view over most of a second", () => {
    const settled = after(false, 120);
    expect(after(false, 1).distanceTo(settled)).toBeGreaterThan(20);
  });

  it("cuts straight to it", () => {
    expect(after(true, 1).distanceTo(after(true, 120))).toBeLessThan(0.01);
  });

  it("turns with the aim at once", () => {
    const pc = new PlayerCamera();
    pc.cut = true;
    const cam = new THREE.PerspectiveCamera(55, 16 / 9, 1, 5000);
    pc.update(cam, aim, 1 / 60);
    const before = cam.position.clone();
    pc.update(cam, { ...aim, angle: 1.3 }, 1 / 60);
    const one = cam.position.clone();
    pc.update(cam, { ...aim, angle: 1.3 }, 1 / 60);
    expect(one.distanceTo(before)).toBeGreaterThan(10);
    expect(one.distanceTo(cam.position)).toBeLessThan(0.01);
  });
});
