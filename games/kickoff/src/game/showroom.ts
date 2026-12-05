// The title screen's showroom: the player's car parked on the pitch, standing still, with the camera low beside it
// and drifting slowly, the menu on the left and the car to the right of the middle. In the Garage the camera goes
// round the car so every side of it shows.
//
// Positions are in centimetres, like the simulation's (x across the pitch, y towards the orange goal, z up). The
// simulation's "right" of a direction (dx, dy) is (-dy, dx): see m3Col(rot, 1) in game.ts.

import type { View } from './camera.ts';

export type ShowMode = 'title' | 'garage';

// the car stands on the centre spot, turned towards the camera's left; the camera looks down the pitch at the orange
// goal, so the goal and the stands behind it fill the background
export const SHOW_SPOT = { x: 0, y: 0 };
const LOOK = Math.PI / 2; // camera heading at rest (towards +y)
const NOSE = 0.72; // how far the nose is turned from the camera, towards the left of the screen (radians)
export const SHOW_YAW = LOOK + Math.PI + NOSE; // the car's heading (forward = (cos, sin))

const DIST = 360; // camera to car centre, along the ground (cm)
const HEIGHT = 62; // camera above the ground
const AIM_HEIGHT = 34; // the point it looks at, above the ground
const FOV = 52; // horizontal at 16:9, as View.fov
const PLACE = 0.34; // the car's centre sits this far right of the middle, as a share of half the screen's width
const SWAY = 0.09; // title: the camera drifts this far either way (radians) ...
const SWAY_PERIOD = 26; // ... over this many seconds
const ORBIT_PERIOD = 46; // garage: one turn round the car

// How far round the car the camera has gone (radians) after t seconds in the given mode.
export function showAngle(mode: ShowMode, t: number): number {
  return mode === 'garage' ? (t * 2 * Math.PI) / ORBIT_PERIOD : SWAY * Math.sin((t * 2 * Math.PI) / SWAY_PERIOD);
}

// The camera for the showroom. `angle` from showAngle; `aspect` is the screen's width over its height.
export function showroomView(angle: number, aspect: number): View {
  const head = LOOK + angle;
  const dx = Math.cos(head), dy = Math.sin(head); // camera towards the car
  const rx = -dy, ry = dx; // screen right
  const cam = { x: SHOW_SPOT.x - dx * DIST, y: SHOW_SPOT.y - dy * DIST, z: HEIGHT };
  // the screen's real half width at the car (View.fov is taken at 16:9 and the height is kept: game.ts render())
  const halfV = Math.atan(Math.tan((FOV * Math.PI) / 360) * (9 / 16));
  const halfW = DIST * Math.tan(halfV) * aspect;
  // aim at a point left of the car, so the car lands right of the middle (less so on a tall screen, where the menu
  // takes the whole width anyway)
  const off = halfW * PLACE * Math.min(1, aspect / 1.3);
  const aim = { x: SHOW_SPOT.x - rx * off, y: SHOW_SPOT.y - ry * off, z: AIM_HEIGHT };
  const fx = aim.x - cam.x, fy = aim.y - cam.y, fz = aim.z - cam.z;
  const n = Math.hypot(fx, fy, fz);
  const forward = { x: fx / n, y: fy / n, z: fz / n };
  // up: square to forward, towards the sky
  const ux = -forward.z * forward.x, uy = -forward.z * forward.y, uz = 1 - forward.z * forward.z;
  const un = Math.hypot(ux, uy, uz);
  return { pos: cam, forward, up: { x: ux / un, y: uy / un, z: uz / un }, fov: FOV };
}
