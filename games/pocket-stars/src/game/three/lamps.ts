import * as THREE from "three";
import { H, W } from "../../core/table";
import { lightBeam } from "./lightBeam";

/**
 * The lamps over the table: two emerald glass shades on a brass bar, hanging low as over a club's
 * table, each glowing warm inside with a bright bulb, and a faint cone of light under it in the air.
 * The game uses only their light (table3d.ts): hanging this low, the fixtures would come between
 * any camera and the table, so they are never added to the scene.
 *
 * World axes as in table3d.ts: X = table x, Z = table y, Y up, centimetres, cloth at y 0.
 */

/** Where each lamp's bulb hangs (the balls' shadows on the cloth fall away from these). */
export const LAMPS: THREE.Vector3[] = [new THREE.Vector3(W * 0.3, 90, H / 2), new THREE.Vector3(W * 0.7, 90, H / 2)];

/** Height of a shade's bottom rim above the cloth. */
const RIM_Y = 84;
const BAR_Y = 118;

export interface Lamps {
  /** The shades, bar and rods. */
  fixtures: THREE.Group;
  /** The cones of light in the air (shown with the room's other shafts). */
  cones: THREE.Mesh[];
  /** The warm light they give. */
  lights: THREE.PointLight[];
}

export function buildLamps(): Lamps {
  const fixtures = new THREE.Group();
  fixtures.name = "lamps";
  const brass = new THREE.MeshStandardMaterial({ color: "#b8893f", metalness: 1, roughness: 0.32 });
  // deep green glass, polished, catching the room a little
  const glass = new THREE.MeshPhysicalMaterial({ color: "#0b4a31", roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 });
  // the white enamel inside, lit by the bulb
  const inside = new THREE.MeshBasicMaterial({ color: "#ffe2b0", side: THREE.BackSide });
  const bulbMat = new THREE.MeshBasicMaterial({ color: "#fff6e4", toneMapped: false });
  const rodMat = new THREE.MeshStandardMaterial({ color: "#1a1714", metalness: 0.6, roughness: 0.5 });

  // a dome: wide rim, rounding over to a small neck
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const r = 4 + 15.5 * Math.cos((t * Math.PI) / 2) ** 0.85;
    const y = 15.5 * Math.sin((t * Math.PI) / 2) ** 1.25;
    profile.push(new THREE.Vector2(r, y));
  }
  const shadeGeo = new THREE.LatheGeometry(profile, 72);
  const innerGeo = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p.x * 0.97, p.y * 0.97)), 72);

  const cones: THREE.Mesh[] = [];
  const lights: THREE.PointLight[] = [];
  for (const at of LAMPS) {
    const lamp = new THREE.Group();
    lamp.position.set(at.x, RIM_Y, at.z);
    const shade = new THREE.Mesh(shadeGeo, glass);
    const inner = new THREE.Mesh(innerGeo, inside);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(19.5, 0.45, 10, 72), brass);
    rim.rotation.x = Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 3, 32), brass);
    cap.position.y = 16.8;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, BAR_Y - RIM_Y - 18, 12), brass);
    stem.position.y = 18 + (BAR_Y - RIM_Y - 18) / 2;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(3.6, 24, 16), bulbMat);
    bulb.position.y = at.y - RIM_Y;
    lamp.add(shade, inner, rim, cap, stem, bulb);
    fixtures.add(lamp);

    const light = new THREE.PointLight("#ffd49a", 5200, 0, 2);
    light.position.copy(at);
    lights.push(light);

    // the cone under the shade, soft and faint, spreading to the table
    const cone = lightBeam(new THREE.Vector3(at.x, RIM_Y - 1, at.z), new THREE.Vector3(at.x, 0, at.z), 18, "#ffd9a2", 0.06, {
      spread: 2.4, fadeTop: RIM_Y + 1, fullTop: RIM_Y - 12, fullLow: 30, fadeLow: 4,
    });
    cones.push(cone);
  }
  // the bar they hang from, and the two rods up to the ceiling
  const x0 = LAMPS[0].x - 26, x1 = LAMPS[1].x + 26;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, x1 - x0, 20), brass);
  bar.rotation.z = Math.PI / 2;
  bar.position.set((x0 + x1) / 2, BAR_Y, H / 2);
  fixtures.add(bar);
  for (const x of [x0, x1]) {
    const end = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), brass);
    end.position.set(x, BAR_Y, H / 2);
    fixtures.add(end);
  }
  for (const x of [W * 0.42, W * 0.58]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 300, 8), rodMat);
    rod.position.set(x, BAR_Y + 150, H / 2);
    fixtures.add(rod);
  }
  return { fixtures, cones, lights };
}
