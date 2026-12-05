// Headless checks of the driver assists (src/game/assist.ts). Run: node tests/assist.test.ts
import * as K from '../src/sim/consts.ts';
import { World } from '../src/sim/world.ts';
import { quatFromYawPitchRoll, v3 } from '../src/sim/vec.ts';
import { noControls } from '../src/sim/car.ts';
import { Assist } from '../src/game/assist.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
};

const ON = { landing: true, smoothSteer: true, autoRecover: true };
const OFF = { landing: false, smoothSteer: false, autoRecover: false };

// Drop a car from a height, tilted, and see whether it is on its wheels a moment after touching down.
function drop(pitch: number, roll: number, zCm: number, spin: number, s: typeof ON): { touchUpZ: number; settle: number } {
  const w = new World();
  const car = w.addCar(0);
  w.ball.pos = v3(3000 * K.CM, 3000 * K.CM, 100 * K.CM);
  car.place(0, 0, zCm, 0.4);
  car.body.setRotation(quatFromYawPitchRoll(0.4, pitch, roll));
  car.body.angVel = v3(spin, -spin * 0.5, 0);
  const a = new Assist();
  let touchUpZ = NaN, touchAt = -1, settle = Infinity;
  for (let i = 0; i < 4 * K.TICK_RATE; i++) {
    const c = noControls();
    a.apply(car, c, s, true);
    Object.assign(car.controls, c);
    w.step();
    const touching = car.isOnGround || car.worldContact.hasContact || car.body.pos.z < 40 * K.CM;
    if (touchAt < 0 && touching) { touchAt = i; touchUpZ = car.up.z; }
    if (touchAt >= 0 && car.isOnGround && car.up.z > 0.98) { settle = (i - touchAt) / K.TICK_RATE; break; }
  }
  return { touchUpZ, settle };
}

let helped = 0, unhelped = 0, n = 0, settleOn = 0, settleOff = 0;
for (const [p, r, z, spin] of [
  [0.9, 0.2, 600, 0], [-0.8, 0.5, 700, 0.5], [0.3, 1.4, 650, 0], [0.2, -1.2, 800, -0.8],
  [1.2, 0, 900, 1], [-0.5, -0.9, 550, 0], [0.6, 2.2, 1000, 0], [-1.0, 0.8, 1200, 1.5],
] as const) {
  n++;
  const on = drop(p, r, z, spin, { ...OFF, landing: true });
  const off = drop(p, r, z, spin, OFF);
  if (on.touchUpZ > 0.9) helped++;
  if (off.touchUpZ > 0.9) unhelped++;
  settleOn += Math.min(on.settle, 4);
  settleOff += Math.min(off.settle, 4);
  console.log(`  drop pitch ${p} roll ${r} from ${z} cm: touches down level ${on.touchUpZ.toFixed(2)}, settled ${on.settle.toFixed(2)} s; without help ${off.touchUpZ.toFixed(2)}, ${off.settle.toFixed(2)} s`);
}
check('landing help touches down on the wheels', helped === n, `${helped}/${n}, without it ${unhelped}/${n}`);
check('and settles sooner', settleOn < settleOff * 0.6, `${(settleOn / n).toFixed(2)} s on average, without it ${(settleOff / n).toFixed(2)} s`);

// A stick held by the player is left alone.
{
  const w = new World();
  const car = w.addCar(0);
  car.place(0, 0, 500, 0);
  car.body.setRotation(quatFromYawPitchRoll(0, 0.8, 0));
  car.body.vel = v3(0, 0, -300 * K.CM);
  const c = { ...noControls(), pitch: -0.9 };
  new Assist().apply(car, c, ON, true);
  check('air input from the player is kept', c.pitch === -0.9 && c.roll === 0);
}

// Keyboard steering eases in; a stick does not.
{
  const w = new World();
  const car = w.addCar(0);
  car.place(0, -2000, 17, Math.PI / 2);
  for (let i = 0; i < 30; i++) w.step(); // settle on the wheels
  const a = new Assist();
  const c = { ...noControls(), steer: 1 };
  a.apply(car, c, ON, false);
  check('a steering key eases in', c.steer > 0 && c.steer < 0.2, c.steer.toFixed(3));
  for (let i = 0; i < 30; i++) { c.steer = 1; a.apply(car, c, ON, false); }
  check('and reaches full lock within a quarter second', c.steer === 1);
  const p = { ...noControls(), steer: 1 };
  new Assist().apply(car, p, ON, true);
  check('a stick steers at once', p.steer === 1);
}

// On its roof: jump is pressed for it and it rolls back over.
function roof(s: typeof ON): number {
  const w = new World();
  const car = w.addCar(0);
  w.ball.pos = v3(3000 * K.CM, 3000 * K.CM, 100 * K.CM);
  car.place(0, -1000, 60, 0);
  car.body.setRotation(quatFromYawPitchRoll(0, 0, Math.PI));
  const a = new Assist();
  for (let i = 0; i < 4 * K.TICK_RATE; i++) {
    const c = noControls();
    a.apply(car, c, s, true);
    Object.assign(car.controls, c);
    w.step();
  }
  return car.up.z;
}
const upOn = roof(ON), upOff = roof(OFF);
check('a car on its roof gets back up', upOn > 0.95, `up.z ${upOn.toFixed(2)}`);
check('without the help it stays on its roof', upOff < 0, `up.z ${upOff.toFixed(2)}`);

if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
console.log('all assist checks passed');
