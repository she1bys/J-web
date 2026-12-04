import * as THREE from "three";
import { Character } from "../player/Character";
import type { NetPlayer } from "../../net/protocol";

interface Remote {
  character: Character;
  tag: THREE.Sprite;
  /** Where the server last said they are; drawn easing toward it. */
  target: THREE.Vector3;
  pos: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  speed: number;
}

/** A floating name above someone's head. */
function nameTag(name: string): THREE.Sprite {
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const font = "700 28px Silkscreen, monospace";
  g.font = font;
  c.width = Math.ceil(g.measureText(name).width) + 24;
  c.height = 44;
  g.font = font;
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#fff";
  g.textBaseline = "middle";
  g.fillText(name, 12, c.height / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  s.scale.set((c.width / c.height) * 0.32, 0.32, 1);
  s.position.y = 2.25;
  return s;
}

/** Other people in a shared world: their characters, name tags and smooth movement. */
export class RemotePlayers {
  private list = new Map<number, Remote>();

  constructor(private scene: THREE.Scene) {}

  get count(): number {
    return this.list.size;
  }

  add(p: NetPlayer): void {
    this.remove(p.id);
    const character = new Character(p.look);
    const tag = nameTag(p.name);
    character.root.add(tag);
    const pos = new THREE.Vector3(p.x, p.y, p.z);
    character.root.position.copy(pos);
    this.scene.add(character.root);
    this.list.set(p.id, { character, tag, target: pos.clone(), pos, yaw: p.yaw, targetYaw: p.yaw, speed: 0 });
  }

  remove(id: number): void {
    const r = this.list.get(id);
    if (!r) return;
    (r.tag.material as THREE.SpriteMaterial).map?.dispose();
    r.tag.material.dispose();
    r.character.dispose();
    this.list.delete(id);
  }

  moved(id: number, x: number, y: number, z: number, yaw: number): void {
    const r = this.list.get(id);
    if (!r) return;
    r.target.set(x, y, z);
    r.targetYaw = yaw;
  }

  update(dt: number, light: number): void {
    for (const r of this.list.values()) {
      const before = r.pos.clone();
      // Ease toward the latest position (updates come ten times a second).
      const k = Math.min(1, dt * 12);
      if (r.pos.distanceTo(r.target) > 8) r.pos.copy(r.target); // teleported
      else r.pos.lerp(r.target, k);
      let dy = r.targetYaw - r.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      r.yaw += dy * k;
      const moved = Math.hypot(r.pos.x - before.x, r.pos.z - before.z) / Math.max(dt, 1e-3);
      r.speed += (moved - r.speed) * Math.min(1, dt * 8);
      r.character.root.position.copy(r.pos);
      r.character.root.rotation.y = r.yaw;
      r.character.animate(dt, r.speed, r.target.y - r.pos.y > 0.3);
      r.character.setLight(light);
    }
  }

  dispose(): void {
    for (const id of [...this.list.keys()]) this.remove(id);
  }
}
