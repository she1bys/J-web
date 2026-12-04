import * as THREE from "three";
import type { Rng } from "../../core/random";
import { Block } from "../world/blocks";
import type { World } from "../world/World";
import { boxCollides, moveBox } from "../physics";
import { shadedBox } from "../player/Character";
import { Item } from "../items/items";

/**
 * Original creatures for this game:
 * - Fluffbun: a round, fluffy hopper with long pink ears. Friendly. Drops fluff (for beds).
 * - Mossback: a slow, sturdy grazer with a mossy shell. Friendly. Drops meat.
 * - Gloom: a dark floating wisp with glowing eyes. Comes out at night and in dark places,
 *   can't appear near torchlight, fades in sunlight. Hostile.
 */
export type CreatureKind = "fluffbun" | "mossback" | "gloom";

interface KindInfo {
  health: number;
  speed: number;
  halfWidth: number;
  height: number;
  hostile: boolean;
  flies: boolean;
}

export const KINDS: Record<CreatureKind, KindInfo> = {
  fluffbun: { health: 6, speed: 2.4, halfWidth: 0.3, height: 0.7, hostile: false, flies: false },
  mossback: { health: 12, speed: 1.3, halfWidth: 0.45, height: 1.1, hostile: false, flies: false },
  gloom: { health: 10, speed: 2.9, halfWidth: 0.35, height: 1.0, hostile: true, flies: true },
};

export class Creature {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  health: number;
  onGround = false;
  /** Seconds left of the current wander/rest decision. */
  think = 0;
  wantX = 0;
  wantZ = 0;
  fleeing = 0;
  hurtFlash = 0;
  attackCooldown = 0;
  ambientTimer = 3 + Math.random() * 10;
  fading = 0;
  private legs: THREE.Object3D[] = [];
  private ears: THREE.Object3D[] = [];
  private body: THREE.Object3D | null = null;
  private walk = 0;
  private materials: THREE.MeshBasicMaterial[] = [];

  constructor(readonly kind: CreatureKind) {
    this.health = KINDS[kind].health;
    this.build();
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh && !o.userData.glow) {
        const m = o.material as THREE.MeshBasicMaterial;
        m.userData.base = m.color.clone(); // each part's own colour, scaled by light later
        this.materials.push(m);
      }
    });
  }

  get info(): KindInfo {
    return KINDS[this.kind];
  }

  private add(m: THREE.Object3D, x: number, y: number, z: number, parent: THREE.Object3D = this.group): THREE.Object3D {
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  private build(): void {
    if (this.kind === "fluffbun") {
      const body = new THREE.Group();
      this.body = body;
      this.group.add(body);
      this.add(shadedBox(0.6, 0.5, 0.62, 0xfbf8ff), 0, 0.3, 0, body); // fluffy body
      this.add(shadedBox(0.66, 0.2, 0.5, 0xf1ecfa), 0, 0.42, 0, body); // fluff ruff
      this.add(shadedBox(0.4, 0.36, 0.34, 0xfbf8ff), 0, 0.52, -0.3, body); // head
      for (const s of [-1, 1]) {
        const ear = new THREE.Group();
        this.add(shadedBox(0.1, 0.36, 0.08, 0xfbf8ff), 0, 0.18, 0, ear);
        this.add(shadedBox(0.05, 0.26, 0.02, 0xff8ab8), 0, 0.18, -0.045, ear);
        ear.position.set(0.11 * s, 0.68, -0.28);
        ear.rotation.z = -0.15 * s;
        body.add(ear);
        this.ears.push(ear);
        this.add(shadedBox(0.06, 0.06, 0.02, 0x1a1a1a), 0.1 * s, 0.56, -0.475, body); // eyes
        const foot = this.add(shadedBox(0.14, 0.08, 0.22, 0xeee8f6), 0.18 * s, 0.04, 0.05);
        this.legs.push(foot);
      }
      this.add(shadedBox(0.08, 0.06, 0.03, 0xff5c9a), 0, 0.49, -0.48, body); // nose
      this.add(shadedBox(0.18, 0.18, 0.12, 0xffffff), 0, 0.36, 0.34, body); // tail puff
    } else if (this.kind === "mossback") {
      const body = new THREE.Group();
      this.body = body;
      this.group.add(body);
      this.add(shadedBox(0.86, 0.42, 1.1, 0x8a6a4a), 0, 0.6, 0, body); // body
      this.add(shadedBox(0.94, 0.2, 1.0, 0x4f8a3a), 0, 0.88, 0.04, body); // mossy shell
      this.add(shadedBox(0.6, 0.12, 0.6, 0x67a24a), 0, 1.02, 0.08, body);
      this.add(shadedBox(0.48, 0.4, 0.42, 0x9a7a58), 0, 0.72, -0.66, body); // head
      this.add(shadedBox(0.3, 0.16, 0.08, 0xd8c8a8), 0, 0.62, -0.88, body); // snout
      for (const s of [-1, 1]) {
        this.add(shadedBox(0.07, 0.07, 0.02, 0x1a1a1a), 0.13 * s, 0.82, -0.875, body);
        this.add(shadedBox(0.06, 0.16, 0.06, 0xe8e0c8), 0.2 * s, 0.98, -0.7, body); // little horns
      }
      for (const [x, z] of [[-0.3, -0.38], [0.3, -0.38], [-0.3, 0.38], [0.3, 0.38]]) {
        const leg = new THREE.Group();
        this.add(shadedBox(0.2, 0.42, 0.2, 0x6e5238), 0, -0.21, 0, leg);
        leg.position.set(x, 0.42, z);
        this.group.add(leg);
        this.legs.push(leg);
      }
    } else {
      const body = new THREE.Group();
      this.body = body;
      this.group.add(body);
      const dark = new THREE.MeshBasicMaterial({ color: 0x2a1640, transparent: true, opacity: 0.9 });
      const wisp = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), dark);
      this.add(wisp, 0, 0.55, 0, body);
      for (let k = 0; k < 3; k++) {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.4 - k * 0.1, 0.22, 0.4 - k * 0.1), dark);
        this.add(tail, 0, 0.18 - k * 0.14, 0.05 * k, body);
        this.legs.push(tail);
      }
      // Glowing eyes stay bright in the dark
      const glow = new THREE.MeshBasicMaterial({ color: 0xff5c9a });
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.02), glow);
        eye.userData.glow = true;
        this.add(eye, 0.14 * s, 0.62, -0.32, body);
      }
    }
  }

  /** Animate legs/ears/bobbing; tint red when hurt; light level 0–1. */
  animate(dt: number, light: number): void {
    const speed = Math.hypot(this.vel.x, this.vel.z);
    this.walk += dt * (2 + speed * 4);
    const swing = Math.sin(this.walk) * Math.min(0.7, speed * 0.4);
    if (this.kind === "mossback") this.legs.forEach((l, i) => (l.rotation.x = i % 2 ? swing : -swing));
    if (this.kind === "fluffbun") {
      this.ears.forEach((e, i) => (e.rotation.x = Math.sin(this.walk * 0.7 + i) * 0.15 - (this.onGround ? 0 : 0.35)));
      this.legs.forEach((l, i) => (l.position.z = 0.05 + (i ? swing : -swing) * 0.08));
    }
    if (this.kind === "gloom" && this.body) {
      this.body.position.y = Math.sin(this.walk * 0.6) * 0.08;
      this.legs.forEach((l, i) => (l.position.x = Math.sin(this.walk * 0.9 + i) * 0.06));
    }
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    const fade = this.fading > 0 ? Math.max(0, 1 - this.fading) : 1;
    // Glooms are creatures of the dark: they don't darken at night.
    const level = this.kind === "gloom" ? 1 : light;
    for (const m of this.materials) {
      if (this.hurtFlash > 0) m.color.setRGB(1, 0.35, 0.35);
      else m.color.copy(m.userData.base).multiplyScalar(level);
      if (this.kind === "gloom") m.opacity = 0.9 * fade;
    }
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
  }

  dispose(): void {
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.group.removeFromParent();
  }
}

export interface CreatureWorld {
  world: World;
  rng: Rng;
  player: THREE.Vector3;
  /** Combined brightness at a cell, 0–15 (sky scaled by daylight, or block light). */
  lightLevel(x: number, y: number, z: number): number;
  daylight: number;
  /** Night creatures allowed (survival with the rule on). */
  hostile: boolean;
  /** Friendly animals allowed. */
  animals: boolean;
}

/** Drops when a creature is defeated. */
export function creatureDrops(kind: CreatureKind, rng: Rng): { id: number; count: number }[] {
  if (kind === "fluffbun") return [{ id: Item.Fluff, count: 1 + Math.floor(rng() * 2) }];
  if (kind === "mossback") return [{ id: Item.RawMeat, count: 1 + Math.floor(rng() * 3) }];
  return rng() < 0.5 ? [{ id: Item.Coal, count: 1 }] : [];
}

/** What each friendly creature likes to eat. */
export const FAVOURITE_FOOD: Partial<Record<CreatureKind, readonly number[]>> = {
  fluffbun: [Item.Seeds, Item.Wheat, Item.Apple],
  mossback: [Item.Wheat, Item.Apple],
};

const MAX_ANIMALS = 10;
const MAX_GLOOMS = 6;

/** Spawns, moves and removes creatures around the player. */
export class Creatures {
  readonly list: Creature[] = [];
  private spawnTimer = 1;

  constructor(private scene: THREE.Scene) {}

  add(kind: CreatureKind, x: number, y: number, z: number): Creature {
    const c = new Creature(kind);
    c.pos.set(x, y, z);
    c.yaw = Math.random() * Math.PI * 2;
    this.scene.add(c.group);
    this.list.push(c);
    return c;
  }

  remove(c: Creature): void {
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    c.dispose();
  }

  /** Returns gloom attacks this frame (damage to the player) and sounds to play. */
  update(dt: number, cw: CreatureWorld): { hits: number; sounds: { name: string; at: THREE.Vector3 }[] } {
    const out = { hits: 0, sounds: [] as { name: string; at: THREE.Vector3 }[] };
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 2.5;
      this.trySpawn(cw);
    }
    for (const c of [...this.list]) {
      const dist = c.pos.distanceTo(cw.player);
      // Too far away: quietly removed (new ones appear nearer)
      if (dist > 64 || (c.info.hostile && !cw.hostile)) {
        this.remove(c);
        continue;
      }
      if (c.info.hostile) this.updateGloom(c, dt, cw, dist, out);
      else this.updateAnimal(c, dt, cw);
      c.ambientTimer -= dt;
      if (c.ambientTimer <= 0 && dist < 20) {
        c.ambientTimer = 6 + Math.random() * 12;
        out.sounds.push({ name: `creature.${c.kind}`, at: c.pos.clone() });
      }
      const l = cw.lightLevel(Math.floor(c.pos.x), Math.floor(c.pos.y + 0.5), Math.floor(c.pos.z));
      c.animate(dt, Math.max(0.08, Math.pow(0.82, 15 - l)));
      if (c.fading >= 1) this.remove(c);
    }
    return out;
  }

  private updateAnimal(c: Creature, dt: number, cw: CreatureWorld): void {
    const { world } = cw;
    c.think -= dt;
    c.fleeing = Math.max(0, c.fleeing - dt);
    if (c.fleeing > 0) {
      // Run away from the player
      const ax = c.pos.x - cw.player.x;
      const az = c.pos.z - cw.player.z;
      const m = Math.hypot(ax, az) || 1;
      c.wantX = ax / m;
      c.wantZ = az / m;
    } else if (c.think <= 0) {
      c.think = 2 + cw.rng() * 5;
      if (cw.rng() < 0.4) c.wantX = c.wantZ = 0;
      else {
        const a = cw.rng() * Math.PI * 2;
        c.wantX = Math.cos(a);
        c.wantZ = Math.sin(a);
      }
    }
    const speed = c.info.speed * (c.fleeing > 0 ? 1.8 : 1);
    // Don't walk off cliffs (more than 3 blocks)
    const aheadX = Math.floor(c.pos.x + c.wantX * 0.8);
    const aheadZ = Math.floor(c.pos.z + c.wantZ * 0.8);
    let drop = 0;
    while (drop < 4 && !world.isSolid(aheadX, Math.floor(c.pos.y) - 1 - drop, aheadZ)) drop++;
    if (drop >= 4 && c.fleeing <= 0) c.wantX = c.wantZ = 0;
    c.vel.x = c.wantX * speed;
    c.vel.z = c.wantZ * speed;
    if (c.wantX || c.wantZ) c.yaw = Math.atan2(-c.wantX, -c.wantZ);
    const inWater = world.isWater(Math.floor(c.pos.x), Math.floor(c.pos.y + 0.3), Math.floor(c.pos.z));
    c.vel.y = inWater ? Math.min(c.vel.y + 18 * dt, 2) : Math.max(-30, c.vel.y - 24 * dt);
    // Fluffbuns hop as they go
    if (c.kind === "fluffbun" && c.onGround && (c.wantX || c.wantZ)) c.vel.y = 5.2;
    const { halfWidth: hw, height: h } = c.info;
    const bx = moveBox(world, c.pos, hw, h, "x", c.vel.x * dt);
    const bz = moveBox(world, c.pos, hw, h, "z", c.vel.z * dt);
    if ((bx || bz) && c.onGround) c.vel.y = 7.5; // hop up a block
    const by = moveBox(world, c.pos, hw, h, "y", c.vel.y * dt);
    c.onGround = by && c.vel.y < 0;
    if (by) c.vel.y = 0;
  }

  private updateGloom(c: Creature, dt: number, cw: CreatureWorld, dist: number, out: { hits: number; sounds: { name: string; at: THREE.Vector3 }[] }): void {
    const { world } = cw;
    // Sunlight on a gloom makes it fade away
    const sky = world.skyLight(Math.floor(c.pos.x), Math.floor(c.pos.y + 0.5), Math.floor(c.pos.z));
    if (sky >= 12 && cw.daylight > 0.6) c.fading += dt * 0.7;
    if (c.fading > 0) return;
    c.attackCooldown -= dt;
    const target = new THREE.Vector3(cw.player.x, cw.player.y + 0.9, cw.player.z);
    const to = target.clone().sub(c.pos);
    const chasing = dist < 24;
    if (chasing) {
      to.normalize();
      c.vel.lerp(to.multiplyScalar(c.info.speed), Math.min(1, dt * 2));
      c.yaw = Math.atan2(-to.x, -to.z);
    } else {
      c.vel.multiplyScalar(0.95);
    }
    const { halfWidth: hw, height: h } = c.info;
    moveBox(world, c.pos, hw, h, "x", c.vel.x * dt);
    moveBox(world, c.pos, hw, h, "z", c.vel.z * dt);
    moveBox(world, c.pos, hw, h, "y", c.vel.y * dt);
    if (dist < 1.3 && c.attackCooldown <= 0) {
      c.attackCooldown = 1.1;
      out.hits += 3;
      out.sounds.push({ name: "creature.gloom.attack", at: c.pos.clone() });
    }
  }

  private trySpawn(cw: CreatureWorld): void {
    const { world, rng } = cw;
    const animals = this.list.filter(c => !c.info.hostile).length;
    const glooms = this.list.length - animals;
    const pick = (rMin: number, rMax: number) => {
      const a = rng() * Math.PI * 2;
      const r = rMin + rng() * (rMax - rMin);
      return [Math.floor(cw.player.x + Math.cos(a) * r), Math.floor(cw.player.z + Math.sin(a) * r)] as const;
    };
    // Friendly animals: on grassy ground in daylight
    if (cw.animals && animals < MAX_ANIMALS && rng() < 0.7) {
      const [x, z] = pick(18, 40);
      const y = world.surfaceY(x, z);
      const ground = world.get(x, y, z);
      if (y > 0 && world.topY(x, z) === y && (ground === Block.Grass || ground === Block.SnowyGrass)) {
        const kind: CreatureKind = ground === Block.SnowyGrass || rng() < 0.55 ? "fluffbun" : "mossback";
        const n = 1 + Math.floor(rng() * 3);
        for (let k = 0; k < n; k++) {
          const c = this.add(kind, x + 0.5 + (rng() - 0.5) * 2, y + 1, z + 0.5 + (rng() - 0.5) * 2);
          if (boxCollides(world, c.pos, c.info.halfWidth, c.info.height)) this.remove(c);
        }
      }
    }
    // Glooms: in darkness only (night, caves), never near torchlight
    if (cw.hostile && glooms < MAX_GLOOMS && rng() < 0.6) {
      const [x, z] = pick(14, 30);
      // Try the surface, or somewhere in a cave below it
      const top = world.surfaceY(x, z);
      const tries = [top + 1, Math.floor(1 + rng() * Math.max(1, top - 2))];
      for (const y of tries) {
        if (y <= 1 || world.get(x, y, z) !== Block.Air || world.get(x, y + 1, z) !== Block.Air) continue;
        if (!world.isSolid(x, y - 1, z) && y !== top + 1) continue;
        if (cw.lightLevel(x, y, z) > 4 || world.blockLight(x, y, z) > 3) continue;
        this.add("gloom", x + 0.5, y + 0.2, z + 0.5);
        break;
      }
    }
  }

  /** The creature the ray hits first within `reach`, if any. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, reach: number): { creature: Creature; distance: number } | null {
    let best: { creature: Creature; distance: number } | null = null;
    const box = new THREE.Box3();
    const ray = new THREE.Ray(origin, dir);
    const hit = new THREE.Vector3();
    for (const c of this.list) {
      const { halfWidth: hw, height: h } = c.info;
      box.min.set(c.pos.x - hw - 0.1, c.pos.y, c.pos.z - hw - 0.1);
      box.max.set(c.pos.x + hw + 0.1, c.pos.y + h + 0.1, c.pos.z + hw + 0.1);
      if (!ray.intersectBox(box, hit)) continue;
      const d = hit.distanceTo(origin);
      if (d <= reach && (!best || d < best.distance)) best = { creature: c, distance: d };
    }
    return best;
  }

  /** Hit a creature; returns true if it was defeated. */
  hurt(c: Creature, damage: number, from: THREE.Vector3): boolean {
    c.health -= damage;
    c.hurtFlash = 0.25;
    const away = c.pos.clone().sub(from).setY(0).normalize();
    c.vel.addScaledVector(away, 6);
    c.vel.y = c.info.flies ? 2 : 5;
    if (!c.info.hostile) c.fleeing = 5;
    return c.health <= 0;
  }

  clear(): void {
    for (const c of [...this.list]) this.remove(c);
  }

  dispose(): void {
    this.clear();
  }
}
