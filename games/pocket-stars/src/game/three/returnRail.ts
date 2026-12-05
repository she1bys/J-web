import * as THREE from "three";
import { H, R, W } from "../../core/table";

/**
 * The ball return: an open wire rail that comes out of the side of the table at the foot end,
 * turns down round a rounded elbow and runs beside the frame to a closed end, where potted balls
 * line up. Four chrome wires hold each ball (two at its sides, two under it), tied together by
 * hoops underneath.
 *
 * Potted balls come out from under the wood and roll down it gently, picking up a little speed on
 * its slight slope, as balls do in a real return: about 0.2 m/s at first, 0.6 m/s by the end of an
 * empty rail (three seconds or so), less far and less time as the line fills up.
 *
 * World axes as in table3d.ts: X = table x, Z = table y, Y up, centimetres.
 */

/** Ball centres in the rail: low, so they come out from under the frame's wood. */
export const TRAY_Y = -2;
const START_X = W + 4; // under the wood (the model's frame ends at about W + 12)
const ELBOW_X = W + 14; // where the turn begins, just past the frame
const TURN = 8; // the elbow's radius, along the middle of the rail
const RUN_Z = 10; // how far down the side the rail comes out
const END_Z = H + 8; // the closed end, where the first ball stops
const WIRE = 0.42; // wire radius

const STRAIGHT = ELBOW_X - START_X;
const BEND = (TURN * Math.PI) / 2;
/** The rail's length along its middle, from under the table to the last ball's place. */
export const RAIL_LENGTH = STRAIGHT + BEND + (END_Z - RUN_Z - TURN);

const SPEED = 22; // cm/s as a ball comes out from under the table
const SLOPE = 14; // cm/s² it gains on the rail's slope (net of rolling resistance)
/** How long after one ball the next can come out (s), so they never overlap. */
export const TRAY_GAP = 0.45;

export interface RailPoint { x: number; z: number; dx: number; dz: number }

/** The middle of the rail `s` cm along it, and which way it runs there. */
export function railAt(s: number): RailPoint {
  const t = Math.max(0, Math.min(RAIL_LENGTH, s));
  if (t <= STRAIGHT) return { x: START_X + t, z: RUN_Z, dx: 1, dz: 0 };
  if (t <= STRAIGHT + BEND) {
    const a = -Math.PI / 2 + (t - STRAIGHT) / TURN;
    return { x: ELBOW_X + TURN * Math.cos(a), z: RUN_Z + TURN + TURN * Math.sin(a), dx: -Math.sin(a), dz: Math.cos(a) };
  }
  return { x: ELBOW_X + TURN, z: RUN_Z + TURN + (t - STRAIGHT - BEND), dx: 0, dz: 1 };
}

/** Where the `i`-th ball in the line stops (cm along the rail): the first against the end. */
export function slotAt(i: number): number {
  return RAIL_LENGTH - i * (R * 2 + 0.08);
}

/** How far a ball has rolled `t` s after coming out, on its way to place `i`. */
export function rolled(i: number, t: number): number {
  const d = Math.max(0, t) * (SPEED + (SLOPE * Math.max(0, t)) / 2);
  return Math.min(slotAt(i), d);
}

/** How long a ball takes from coming out to stopping in place `i` (s). */
export function rollTime(i: number): number {
  const d = slotAt(i);
  return (-SPEED + Math.sqrt(SPEED * SPEED + 2 * SLOPE * d)) / SLOPE;
}

/** The wire rail itself, on its own (it stays when the model table replaces the drawn one). */
export function buildReturnRail(): THREE.Group {
  const rail = new THREE.Group();
  rail.name = "returnRail";
  const chrome = new THREE.MeshPhysicalMaterial({ color: "#e4e8ef", metalness: 1, roughness: 0.16, envMapIntensity: 1.35 });

  const side = R + WIRE; // the side wires, level with the balls' middles
  const low = (R + WIRE) * 0.5, lowY = -(R + WIRE) * 0.866; // the two under them
  const points = (lateral: number, y: number): THREE.Vector3[] => {
    const out: THREE.Vector3[] = [];
    const along = (s: number, k: number) => {
      const p = railAt(s);
      // to the right of the way the rail runs, in the table plane
      out.push(new THREE.Vector3(p.x - p.dz * lateral * k, TRAY_Y + y, p.z + p.dx * lateral * k));
    };
    for (let s = 0; s <= RAIL_LENGTH + 1e-6; s += 1) along(s, 1);
    // round the closed end, and back along the other side
    const end = railAt(RAIL_LENGTH);
    for (let j = 1; j < 16; j++) {
      const a = (j / 16) * Math.PI;
      out.push(new THREE.Vector3(end.x - lateral * Math.cos(a), TRAY_Y + y, end.z + lateral * Math.sin(a)));
    }
    for (let s = RAIL_LENGTH; s >= -1e-6; s -= 1) along(s, -1);
    return out;
  };
  for (const [lateral, y] of [[side, 0], [low, lowY]] as const) {
    const curve = new THREE.CatmullRomCurve3(points(lateral, y), false, "centripetal");
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 720, WIRE, 10, false), chrome);
    tube.castShadow = true;
    rail.add(tube);
  }

  // hoops under the balls tying the four wires together, every so often (none under the table)
  const hoop = new THREE.TorusGeometry(side, WIRE * 0.9, 8, 24, Math.PI).rotateZ(Math.PI);
  const basis = new THREE.Matrix4();
  for (let s = STRAIGHT - 1; s < RAIL_LENGTH; s += 15) {
    const p = railAt(s);
    const m = new THREE.Mesh(hoop, chrome);
    // local x across the rail, y up, z along it
    basis.makeBasis(new THREE.Vector3(p.dz, 0, -p.dx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(p.dx, 0, p.dz));
    m.quaternion.setFromRotationMatrix(basis);
    m.position.set(p.x, TRAY_Y, p.z);
    m.castShadow = true;
    rail.add(m);
  }
  return rail;
}
