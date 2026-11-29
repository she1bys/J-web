import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Creatures, creatureDrops } from "../src/game/entities/Creatures";
import { World } from "../src/game/world/World";
import { Block } from "../src/game/world/blocks";
import { Lighting } from "../src/game/world/Lighting";
import { createRng } from "../src/core/random";
import { Item } from "../src/game/items/items";

function field(): World {
  const w = new World(96, 24, 96);
  w.fill(0, 0, 0, 95, 4, 95, Block.Dirt);
  w.fill(0, 5, 0, 95, 5, 95, Block.Grass);
  return w;
}

const shared = createRng(5);
const ctx = (w: World, over: Partial<Parameters<Creatures["update"]>[1]> = {}) => ({
  world: w,
  rng: shared,
  player: new THREE.Vector3(48, 6, 48),
  daylight: 1,
  hostile: true,
  animals: true,
  lightLevel: (x: number, y: number, z: number) => Math.max(w.skyLight(x, y, z), w.blockLight(x, y, z)),
  ...over,
});

describe("creatures", () => {
  it("animals appear on grass by day; glooms don't appear in daylight", () => {
    const w = field();
    new Lighting(w).computeAll();
    const c = new Creatures(new THREE.Scene());
    for (let i = 0; i < 40; i++) c.update(0.25, ctx(w));
    expect(c.list.some(x => x.kind === "fluffbun" || x.kind === "mossback")).toBe(true);
    expect(c.list.some(x => x.kind === "gloom")).toBe(false);
  });

  it("glooms appear at night, but never in torchlight, and not when turned off", () => {
    const w = field();
    new Lighting(w).computeAll();
    const night = (x: number, y: number, z: number) => Math.max(Math.round(w.skyLight(x, y, z) * 0.1), w.blockLight(x, y, z));
    const c = new Creatures(new THREE.Scene());
    for (let i = 0; i < 80; i++) c.update(0.25, ctx(w, { daylight: 0.1, animals: false, lightLevel: night }));
    expect(c.list.some(x => x.kind === "gloom")).toBe(true);

    const off = new Creatures(new THREE.Scene());
    for (let i = 0; i < 80; i++) off.update(0.25, ctx(w, { daylight: 0.1, animals: false, hostile: false, lightLevel: night }));
    expect(off.list.length).toBe(0);

    // Torches everywhere around the player: nowhere dark enough
    const lit = field();
    for (let x = 2; x < 96; x += 6) for (let z = 2; z < 96; z += 6) lit.set(x, 6, z, Block.Torch);
    new Lighting(lit).computeAll();
    const lc = new Creatures(new THREE.Scene());
    const litNight = (x: number, y: number, z: number) => Math.max(Math.round(lit.skyLight(x, y, z) * 0.1), lit.blockLight(x, y, z));
    for (let i = 0; i < 80; i++) lc.update(0.25, ctx(lit, { daylight: 0.1, animals: false, lightLevel: litNight }));
    expect(lc.list.some(x => x.kind === "gloom")).toBe(false);
  });

  it("can be hurt and defeated, and drop the right things", () => {
    const c = new Creatures(new THREE.Scene());
    const bun = c.add("fluffbun", 10, 6, 10);
    expect(c.hurt(bun, 2, new THREE.Vector3(9, 6, 10))).toBe(false);
    expect(bun.fleeing).toBeGreaterThan(0);
    expect(c.hurt(bun, 10, new THREE.Vector3(9, 6, 10))).toBe(true);
    const rng = createRng(1);
    expect(creatureDrops("fluffbun", rng)[0].id).toBe(Item.Fluff);
    expect(creatureDrops("mossback", rng)[0].id).toBe(Item.RawMeat);
  });

  it("a nearby gloom attacks", () => {
    const w = field();
    new Lighting(w).computeAll();
    const c = new Creatures(new THREE.Scene());
    c.add("gloom", 48, 6.5, 48.8);
    const night = () => 0;
    let hits = 0;
    for (let i = 0; i < 10; i++) hits += c.update(0.1, ctx(w, { daylight: 0.1, animals: false, lightLevel: night })).hits;
    expect(hits).toBeGreaterThan(0);
  });
});
