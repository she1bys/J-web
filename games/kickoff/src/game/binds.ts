// Rebindable controls, one table per device, like the genre's reference: every action has its buttons on the
// controller and its keys (or mouse buttons) on the keyboard. The sticks stay where they are (left steers and aims in
// the air, right looks), and so do the menu buttons and pause, so a bad binding can always be undone.

export type BindAction =
  | 'forward' | 'reverse' | 'steerLeft' | 'steerRight' | 'pitchUp' | 'pitchDown'
  | 'jump' | 'boost' | 'powerslide' | 'airRoll' | 'airRollLeft' | 'airRollRight'
  | 'ballCam' | 'rearView' | 'lookLeft' | 'lookRight' | 'scoreboard'
  | 'reset' | 'fpFront' | 'fpCar' | 'fpPop' | 'fpShot'
  | 'kickUp' | 'kickDown' | 'kickLeft' | 'kickRight' | 'block'
  | 'qc1' | 'qc2' | 'qc3' | 'qc4' | 'chat' | 'teamChat';

// key codes ('KeyW', 'Space', ...) and mouse buttons ('Mouse0' left, 'Mouse1' middle, 'Mouse2' right)
export type Binds = { keys: Record<BindAction, string[]>; pad: Record<BindAction, number[]> };

// The four air kicks are switched off for now (2026-12-03): ?kicks=1 turns them back on. The block stays.
export const KICKS = typeof location !== 'undefined' && new URLSearchParams(location.search).get('kicks') === '1';

declare const FANTASY: boolean; // Fantasy mode's files are there (vite.config.ts)
export const HAS_FANTASY = typeof FANTASY !== 'undefined' && FANTASY;

// shown in this order, in groups
export const BIND_GROUPS: { title: string; actions: BindAction[] }[] = [
  { title: 'Driving', actions: ['forward', 'reverse', 'steerLeft', 'steerRight', 'jump', 'boost', 'powerslide'] },
  { title: 'In the air', actions: ['pitchUp', 'pitchDown', 'airRoll', 'airRollLeft', 'airRollRight'] },
  ...(!HAS_FANTASY ? [] : KICKS ? [{ title: 'Kicks and block (Fantasy mode, in the air)', actions: ['kickUp', 'kickDown', 'kickLeft', 'kickRight', 'block'] as BindAction[] }]
    : [{ title: 'Block (Fantasy mode, in the air)', actions: ['block'] as BindAction[] }]),
  { title: 'Camera', actions: ['ballCam', 'rearView', 'lookLeft', 'lookRight', 'scoreboard'] },
  { title: 'Free play', actions: ['reset', 'fpFront', 'fpCar', 'fpPop', 'fpShot'] },
  { title: 'Chat', actions: ['qc1', 'qc2', 'qc3', 'qc4', 'chat', 'teamChat'] },
];

export const BIND_LABEL: Record<BindAction, string> = {
  forward: 'Drive', reverse: 'Brake / reverse', steerLeft: 'Steer left', steerRight: 'Steer right',
  pitchUp: 'Nose up', pitchDown: 'Nose down', jump: 'Jump', boost: 'Boost', powerslide: 'Powerslide',
  airRoll: 'Air roll', airRollLeft: 'Air roll left', airRollRight: 'Air roll right',
  kickUp: 'Flying kick', kickDown: 'Axe kick', kickLeft: 'Roundhouse left', kickRight: 'Roundhouse right', block: 'Block',
  ballCam: 'Ball camera', rearView: 'Rear view', lookLeft: 'Look left', lookRight: 'Look right', scoreboard: 'Scoreboard',
  reset: 'Reset', fpFront: 'Ball in front', fpCar: 'Ball on car', fpPop: 'Ball up', fpShot: 'Shot at goal',
  qc1: 'Quick chat: information', qc2: 'Quick chat: compliments', qc3: 'Quick chat: reactions', qc4: 'Quick chat: apologies', chat: 'Chat', teamChat: 'Team chat',
};

// on the controller the left stick steers and aims and the right stick looks; these are not rebound there
export const PAD_FIXED: BindAction[] = ['steerLeft', 'steerRight', 'pitchUp', 'pitchDown', 'lookLeft', 'lookRight'];

export const defaultBinds = (): Binds => ({
  keys: {
    forward: ['KeyW', 'ArrowUp'], reverse: ['KeyS', 'ArrowDown'], steerLeft: ['KeyA'], steerRight: ['KeyD'],
    pitchUp: ['KeyS'], pitchDown: ['KeyW'], jump: ['KeyK', 'Mouse2'], boost: ['Mouse0', 'KeyJ'], powerslide: ['ShiftLeft'],
    airRoll: ['ShiftLeft'], airRollLeft: ['KeyQ'], airRollRight: ['KeyE'],
    kickUp: ['KeyR'], kickDown: ['KeyF'], kickLeft: ['KeyZ'], kickRight: ['KeyX'], block: ['KeyV'],
    ballCam: ['Space'], rearView: ['Mouse1', 'KeyC'], lookLeft: ['ArrowLeft'], lookRight: ['ArrowRight'], scoreboard: ['Tab'],
    reset: ['Backspace', 'Digit3'], fpFront: ['Digit1'], fpCar: ['Digit2'], fpPop: ['Digit4'], fpShot: ['Digit5'],
    // (online matches only, where the free play keys do nothing)
    qc1: ['Digit1'], qc2: ['Digit2'], qc3: ['Digit3'], qc4: ['Digit4'], chat: ['KeyT'], teamChat: ['KeyY'],
  },
  // standard gamepad buttons: 0 cross/A, 1 circle/B, 2 square/X, 3 triangle/Y, 4 L1/LB, 5 R1/RB, 6 L2/LT, 7 R2/RT,
  // 8 share/view, 9 options/menu, 10 L3, 11 R3, 12 up, 13 down, 14 left, 15 right
  pad: {
    forward: [7], reverse: [6], steerLeft: [], steerRight: [], pitchUp: [], pitchDown: [],
    jump: [0], boost: [1], powerslide: [2], airRoll: [6], airRollLeft: [4], airRollRight: [5],
    // the d-pad, in the air only: on the ground it keeps its other uses (input.ts)
    kickUp: [12], kickDown: [13], kickLeft: [14], kickRight: [15],
    block: [2], // in the air only: on the ground this button is the powerslide
    ballCam: [3], rearView: [11], lookLeft: [], lookRight: [], scoreboard: [10], // L3 held (blendi, 2026-11-24)
    reset: [14], fpFront: [13], fpCar: [12], fpPop: [15], fpShot: [],
    // quick chat on the d-pad, as the reference: up info, left praise, right reactions, down sorry (online matches only)
    qc1: [12], qc2: [14], qc3: [15], qc4: [13], chat: [], teamChat: [],
  },
});

// Ready-made controller layouts (tuckzed), offered above the button list. Each starts from the default and
// moves a few actions; anything not named stays where the default puts it.
export type PadLayout = { name: string; pad: Partial<Record<BindAction, number[]>> };
export const PAD_LAYOUTS: PadLayout[] = [
  { name: 'Standard', pad: {} },
  // boost and powerslide on the shoulders, so the right thumb never leaves jump
  { name: 'Bumpers', pad: { boost: [5], powerslide: [4], airRoll: [4], airRollLeft: [2], airRollRight: [1] } },
  // for worn or stiff triggers: drive and reverse on the face buttons, jump on R1
  { name: 'Buttons', pad: { forward: [0], reverse: [2], jump: [5], boost: [1], powerslide: [4], airRoll: [4], airRollLeft: [6], airRollRight: [7] } },
];
export function layoutBinds(i: number): Binds['pad'] {
  const d = defaultBinds().pad;
  for (const [a, b] of Object.entries(PAD_LAYOUTS[i]?.pad ?? {})) d[a as BindAction] = [...(b as number[])];
  return d;
}
/** Which ready-made layout the controller's buttons match, or -1 for a layout of the player's own. */
export function matchLayout(pad: Binds['pad']): number {
  const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
  return PAD_LAYOUTS.findIndex((_, i) => {
    const l = layoutBinds(i);
    return (Object.keys(l) as BindAction[]).every((a) => same(l[a], pad[a] ?? []));
  });
}

// buttons that cannot be taken: pause / back on the controller, Escape on the keyboard
// (Menu pauses; View opens the console's guide and the Xbox button is the PC's Game Bar: never a game's)
export const PAD_RESERVED = new Set([8, 9, 16]);
export const KEY_RESERVED = new Set(['Escape']);

export function mergeBinds(raw: unknown): Binds {
  const d = defaultBinds();
  const o = raw as Partial<Binds> | null;
  if (!o || typeof o !== 'object') return d;
  for (const a of Object.keys(d.keys) as BindAction[]) {
    const k = o.keys?.[a];
    if (Array.isArray(k) && k.every((x) => typeof x === 'string')) d.keys[a] = k.slice(0, 2);
    const p = o.pad?.[a];
    if (Array.isArray(p) && p.every((x) => Number.isInteger(x))) d.pad[a] = p.slice(0, 2);
    // (View is the console's guide now: a binding saved on it keeps only its other button, or the default)
    if (d.pad[a].some((x) => PAD_RESERVED.has(x) && x !== 9)) {
      const kept = d.pad[a].filter((x) => !PAD_RESERVED.has(x));
      d.pad[a] = kept.length ? kept : defaultBinds().pad[a].filter((x) => !PAD_RESERVED.has(x));
    }
    // the scoreboard was on Share until 2026-11-24: a binding still on that old default moves to L3
    if (a === 'scoreboard' && Array.isArray(p) && p.length === 1 && p[0] === 8) d.pad[a] = [10];
  }
  return d;
}

// ---- names and symbols ----

export type PadStyle = 'ps' | 'xbox';
// Xbox pads (and other XInput pads) name their buttons A B X Y; PlayStation pads use the shapes
export const padStyleOf = (id: string): PadStyle => (/054c|playstation|dualshock|dualsense|wireless controller/i.test(id) ? 'ps' : /xbox|xinput|045e/i.test(id) ? 'xbox' : 'ps');

const KEY_NAMES: Record<string, string> = {
  Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', AltLeft: 'L Alt', AltRight: 'R Alt',
  Tab: 'Tab', Backspace: 'Backspace', Enter: 'Enter', CapsLock: 'Caps', Backquote: '`', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Delete: 'Del', Insert: 'Ins', Home: 'Home', End: 'End',
  PageUp: 'PgUp', PageDown: 'PgDn', Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
};
export function keyName(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
