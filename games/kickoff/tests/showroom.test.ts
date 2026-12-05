// The title screen's showroom camera (src/game/showroom.ts). Run: node tests/showroom.test.ts
import { SHOW_SPOT, SHOW_YAW, showAngle, showroomView } from '../src/game/showroom.ts';

let failed = 0;
const check = (name: string, ok: boolean): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'} ${name}`);
};

// Where the car's centre lands across the screen: -1 left edge, 0 middle, +1 right edge.
const across = (angle: number, aspect: number): number => {
  const v = showroomView(angle, aspect);
  const f = v.forward, u = v.up;
  // the simulation's right of (dx, dy) is (-dy, dx); in 3D, right = up x forward
  const r = { x: u.y * f.z - u.z * f.y, y: u.z * f.x - u.x * f.z, z: u.x * f.y - u.y * f.x };
  const d = { x: SHOW_SPOT.x - v.pos.x, y: SHOW_SPOT.y - v.pos.y, z: 40 - v.pos.z };
  const depth = d.x * f.x + d.y * f.y + d.z * f.z;
  const side = d.x * r.x + d.y * r.y + d.z * r.z;
  const halfV = Math.atan(Math.tan((v.fov * Math.PI) / 360) * (9 / 16));
  return side / (depth * Math.tan(halfV) * aspect);
};

for (const aspect of [16 / 9, 4 / 3, 21 / 9]) {
  const x = across(0, aspect);
  check(`at ${aspect.toFixed(2)} the car sits right of the middle, clear of the menu (${x.toFixed(2)})`, x > 0.2 && x < 0.5);
}
const v = showroomView(0, 16 / 9);
check('the camera is low, beside the car', v.pos.z > 30 && v.pos.z < 120);
check('the view is level enough (up mostly up)', v.up.z > 0.95);
check('the camera looks down the pitch towards the orange goal', v.forward.y > 0.9);
const nose = { x: Math.cos(SHOW_YAW), y: Math.sin(SHOW_YAW) };
check('the car faces the camera', nose.x * v.forward.x + nose.y * v.forward.y < -0.5);
let sway = 0;
for (let t = 0; t < 30; t += 0.1) sway = Math.max(sway, Math.abs(showAngle('title', t)));
check('on the title the camera only drifts a little', sway > 0.02 && sway < 0.15);
check('in the Garage it goes all the way round', Math.abs(showAngle('garage', 46) - 2 * Math.PI) < 1e-9);
for (let a = 0; a < 2 * Math.PI; a += 0.5) {
  const x = across(a, 16 / 9);
  if (!(x > 0.2 && x < 0.5)) check(`orbit ${a.toFixed(1)}: car stays right of the middle`, false);
}
check('the car stays right of the middle all the way round', true);

if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
