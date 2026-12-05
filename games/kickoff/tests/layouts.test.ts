// The ready-made controller layouts (src/game/binds.ts). Run: node tests/layouts.test.ts
import { PAD_LAYOUTS, PAD_RESERVED, defaultBinds, layoutBinds, matchLayout, type BindAction } from '../src/game/binds.ts';

let failed = 0;
const check = (name: string, ok: boolean): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'} ${name}`);
};

check('the default buttons are the Standard layout', matchLayout(defaultBinds().pad) === 0);
PAD_LAYOUTS.forEach((l, i) => {
  const pad = layoutBinds(i);
  check(`${l.name} is recognised`, matchLayout(pad) === i);
  check(`${l.name} leaves Options free for pause`, Object.values(pad).every((b) => b.every((x) => !PAD_RESERVED.has(x))));
  // the actions used on the ground at the same moment must not share a button
  const ground: BindAction[] = ['forward', 'reverse', 'jump', 'boost', 'powerslide', 'ballCam'];
  const used = ground.flatMap((a) => pad[a]);
  check(`${l.name} gives each driving action its own button`, new Set(used).size === used.length);
});
const own = defaultBinds().pad;
own.jump = [3];
check('a layout of your own is not taken for a ready-made one', matchLayout(own) === -1);

if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
console.log('all layout checks passed');
