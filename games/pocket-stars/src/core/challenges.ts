import { newBall, type Ball } from "./physics";
import { newRules } from "./rules";
import type { Match } from "./match";
import { POCKETS, R, W, H, type Vec } from "./table";

/**
 * Challenges: set layouts to clear in a few shots, for up to three stars. Pot every ball on the
 * table (but any in `avoid`) before the shots run out; a scratch, or an avoided ball going down,
 * ends the try. Fewer shots, more stars: `par` or fewer for three, one more for two.
 *
 * The layouts are made from the pockets' mouths, so a "straight in" really is dead straight.
 * `tests/challenges.test.ts` checks each is on the cloth with no balls overlapping, and that the
 * hard computer can clear each one in its shots.
 */

export interface Challenge {
  name: string;
  /** What to do, for the menu. */
  text: string;
  cue: Vec;
  /** Ball number and where it sits. */
  balls: { n: number; at: Vec }[];
  /** Shots allowed. */
  shots: number;
  /** Clear it in this many for three stars. */
  par: number;
  /** Pot them lowest first, hitting the lowest first each shot. */
  ordered?: boolean;
  /** These must stay on the table. */
  avoid?: number[];
  /** Position drills: where the cue ball must stop when the table's cleared (centre, radius in cm). */
  target?: { x: number; y: number; r: number };
}

const mouth = (id: number): Vec => POCKETS[id].mouth;
/** The point `d` cm from `from`, going away from `to` (behind a ball, on its line to a pocket). */
const back = (from: Vec, to: Vec, d: number): Vec => {
  const l = Math.hypot(from.x - to.x, from.y - to.y) || 1;
  return { x: from.x + ((from.x - to.x) / l) * d, y: from.y + ((from.y - to.y) / l) * d };
};
/** `t` of the way from a to b. */
const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** Turn the point p about c by `deg` degrees. */
const turn = (p: Vec, c: Vec, deg: number): Vec => {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
};

// Pockets: 0 top left, 1 top middle, 2 top right, 3 bottom right, 4 bottom middle, 5 bottom left.
const b1 = lerp(mouth(2), { x: W / 2, y: H / 2 }, 0.32);
const side = { x: W / 2 + 0.5, y: 22 };
const cut = { x: 178, y: 30 };
const longBall = lerp(mouth(3), { x: 0, y: 0 }, 0.12);
const pair = [{ x: 40, y: 26 }, { x: 186, y: 88 }];
const blackGuard = { x: 196, y: 24 };
const trainTo = { x: W, y: H - 26 };
const train = [lerp(mouth(5), trainTo, 0.1), lerp(mouth(5), trainTo, 0.22), lerp(mouth(5), trainTo, 0.34)];
const combo = lerp(mouth(0), { x: W / 2, y: H / 2 }, 0.2);
const rail = { x: 150, y: R + 0.1 };
const drawBall = lerp(mouth(1), { x: W / 2, y: H }, 0.3);
const cutThin = lerp(mouth(0), { x: W / 2, y: H / 2 }, 0.3);
/** The position drills' balls. */
const mid = { x: W / 2, y: H / 2 };
const d = {
  stop: lerp(mouth(3), mid, 0.38), follow: lerp(mouth(2), mid, 0.3), draw: lerp(mouth(5), mid, 0.3),
  tangent: lerp(mouth(0), mid, 0.28), middle: { x: W / 2 + 1, y: H - 20 },
  rail: lerp(mouth(1), { x: W * 0.7, y: H }, 0.25), long: lerp(mouth(3), mid, 0.45),
};
/** One step along a diamond of touching balls. */
const dia = 2 * R * 0.87 + 0.1;


export const CHALLENGES: Challenge[] = [
  {
    name: "Straight in", text: "One ball, dead in line with the corner. Nice and firm.",
    cue: back(b1, mouth(2), 40), balls: [{ n: 1, at: b1 }], shots: 3, par: 1,
  },
  {
    name: "Middle pocket", text: "Send the 2 straight down into the middle pocket.",
    cue: back(side, mouth(1), 45), balls: [{ n: 2, at: side }], shots: 3, par: 1,
  },
  {
    name: "First cut", text: "The 3 isn't in line: hit it a little to one side to cut it into the corner.",
    cue: turn(back(cut, mouth(2), 46), cut, 24), balls: [{ n: 3, at: cut }], shots: 3, par: 1,
  },
  {
    name: "The long one", text: "All the way down the table into the far corner. Keep your line steady.",
    cue: back(longBall, mouth(3), 120), balls: [{ n: 4, at: longBall }], shots: 4, par: 1,
  },
  {
    name: "Two corners", text: "Two balls at opposite ends of the table. Clear them both.",
    cue: { x: W / 2, y: H / 2 }, balls: [{ n: 5, at: pair[0] }, { n: 6, at: pair[1] }], shots: 5, par: 2,
  },
  {
    name: "Mind the black", text: "Pot the 7, but the black sits right by it and must stay on the table.",
    cue: back(b1, mouth(2), 36),
    balls: [{ n: 7, at: b1 }, { n: 8, at: blackGuard }], shots: 4, par: 1, avoid: [8],
  },
  {
    name: "Down the rail", text: "Three balls lined up toward the bottom left corner. Take them one by one.",
    cue: back(train[2], mouth(5), 34), balls: train.map((at, i) => ({ n: 9 + i, at })), shots: 6, par: 3,
  },
  {
    name: "Combination", text: "Hit the 12 into the 13 and the 13 drops. Then finish the 12.",
    cue: back(back(combo, mouth(0), 2 * R + 0.3), mouth(0), 30),
    balls: [{ n: 13, at: combo }, { n: 12, at: back(combo, mouth(0), 2 * R + 0.3) }], shots: 5, par: 2,
  },
  {
    name: "One, two, three", text: "Pot them in order: the cue ball must hit the lowest ball first, every shot.",
    cue: { x: 60, y: 56 },
    balls: [{ n: 1, at: { x: 100, y: 30 } }, { n: 2, at: { x: 170, y: 80 } }, { n: 3, at: { x: 40, y: 90 } }],
    shots: 6, par: 3, ordered: true,
  },
  {
    name: "On the cushion", text: "The 14 is frozen to the cushion. Roll it along the rail into the corner.",
    cue: { x: 112, y: 30 }, balls: [{ n: 14, at: rail }], shots: 4, par: 1,
  },
  {
    name: "Middle and corner", text: "The 15 by the middle pocket, the 9 near the corner. Two shots if your position's good.",
    cue: back(drawBall, mouth(1), 30),
    balls: [{ n: 15, at: drawBall }, { n: 9, at: { x: 40, y: 82 } }], shots: 5, par: 2,
  },
  {
    name: "Around the black", text: "Three balls round the black. Clear them, and the black stays up.",
    cue: { x: 56, y: 56 },
    balls: [
      { n: 8, at: { x: 150, y: 56 } }, { n: 1, at: { x: 186, y: 26 } }, { n: 2, at: { x: 186, y: 86 } }, { n: 3, at: { x: 112, y: 92 } },
    ],
    shots: 7, par: 3, avoid: [8],
  },
  {
    name: "Little cluster", text: "Four balls bunched in the middle. Split them up and clear the table.",
    cue: { x: 56, y: 56 },
    balls: [
      { n: 4, at: { x: 150, y: 56 } }, { n: 5, at: { x: 150 + 2 * R * 0.87 + 0.1, y: 56 - R - 0.05 } },
      { n: 6, at: { x: 150 + 2 * R * 0.87 + 0.1, y: 56 + R + 0.05 } }, { n: 7, at: { x: 150 + 4 * R * 0.87 + 0.2, y: 56 } },
    ],
    shots: 9, par: 5,
  },
  {
    name: "Run of five", text: "The 1 to the 5, in order. Plan where the cue ball goes next.",
    cue: { x: 50, y: 40 },
    balls: [
      { n: 1, at: { x: 90, y: 70 } }, { n: 2, at: { x: 160, y: 30 } }, { n: 3, at: { x: 196, y: 84 } },
      { n: 4, at: { x: 120, y: 90 } }, { n: 5, at: { x: 30, y: 84 } },
    ],
    shots: 9, par: 5, ordered: true,
  },
  {
    name: "Clear the solids", text: "All seven solids, with the black in the way. Clear them and leave the black.",
    cue: { x: 40, y: 56 },
    balls: [
      { n: 8, at: { x: 112, y: 56 } },
      { n: 1, at: { x: 80, y: 24 } }, { n: 2, at: { x: 150, y: 28 } }, { n: 3, at: { x: 196, y: 40 } },
      { n: 4, at: { x: 186, y: 90 } }, { n: 5, at: { x: 140, y: 84 } }, { n: 6, at: { x: 86, y: 92 } }, { n: 7, at: { x: 26, y: 24 } },
    ],
    shots: 12, par: 7, avoid: [8],
  },

  // ————— Chapter two —————
  {
    name: "Thin cut", text: "Only a sliver of the 9 to hit: cut it hard into the corner.",
    cue: turn(back(cutThin, mouth(0), 44), cutThin, -42), balls: [{ n: 9, at: cutThin }], shots: 4, par: 1,
  },
  {
    name: "Both middles", text: "One ball by each middle pocket. Pot one, then come back for the other.",
    cue: { x: 60, y: H / 2 },
    balls: [{ n: 10, at: lerp(mouth(1), { x: W / 2, y: H / 2 }, 0.28) }, { n: 11, at: lerp(mouth(4), { x: W / 2, y: H / 2 }, 0.26) }],
    shots: 5, par: 2,
  },
  {
    name: "Four corners", text: "A ball near every corner. Go round the table.",
    cue: { x: W / 2, y: H / 2 },
    balls: [0, 2, 3, 5].map((p, i) => ({ n: 1 + i, at: lerp(mouth(p), { x: W / 2, y: H / 2 }, 0.16) })),
    shots: 8, par: 4,
  },
  {
    name: "Rail runners", text: "Two balls frozen on the top cushion. Roll each one down the rail.",
    cue: { x: W / 2, y: 70 },
    balls: [{ n: 12, at: { x: 52, y: R + 0.1 } }, { n: 13, at: { x: 176, y: R + 0.1 } }],
    shots: 6, par: 2,
  },
  {
    name: "Guarded", text: "The black sits between you and the 14. Find a way round and leave it up.",
    cue: { x: 50, y: 40 },
    balls: [{ n: 8, at: { x: 120, y: 46 } }, { n: 14, at: lerp(mouth(2), { x: W / 2, y: H / 2 }, 0.3) }],
    shots: 5, par: 1, avoid: [8],
  },
  {
    name: "In order, four", text: "The 1 to the 4, lowest first every shot, spread round the table.",
    cue: { x: W / 2, y: H / 2 },
    balls: [{ n: 1, at: { x: 40, y: 30 } }, { n: 2, at: { x: 186, y: 28 } }, { n: 3, at: { x: 184, y: 86 } }, { n: 4, at: { x: 44, y: 82 } }],
    shots: 8, par: 4, ordered: true,
  },
  {
    name: "The diamond", text: "Five balls in a diamond, far from every pocket. Break it open and clear up.",
    cue: { x: 50, y: H / 2 },
    balls: [
      { n: 9, at: { x: 150, y: H / 2 } }, { n: 10, at: { x: 150 + dia, y: H / 2 - R - 0.05 } }, { n: 11, at: { x: 150 + dia, y: H / 2 + R + 0.05 } },
      { n: 12, at: { x: 150 + 2 * dia, y: H / 2 } }, { n: 13, at: { x: 150 + 2 * dia, y: H / 2 - 2 * R - 0.1 } },
    ],
    shots: 12, par: 7,
  },
  {
    name: "Long and short", text: "One sits on the far corner's lip, the other right at the end of the table. Both, please.",
    cue: { x: 70, y: 60 },
    balls: [{ n: 6, at: lerp(mouth(3), { x: W / 2, y: H / 2 }, 0.05) }, { n: 7, at: lerp(mouth(5), { x: W / 2, y: H / 2 }, 0.12) }],
    shots: 5, par: 2,
  },
  {
    name: "Run of six", text: "The 1 to the 6, in order. Every shot sets up the next.",
    cue: { x: 40, y: 56 },
    balls: [
      { n: 1, at: { x: 80, y: 30 } }, { n: 2, at: { x: 150, y: 80 } }, { n: 3, at: { x: 196, y: 26 } },
      { n: 4, at: { x: 120, y: 30 } }, { n: 5, at: { x: 30, y: 88 } }, { n: 6, at: { x: 190, y: 92 } },
    ],
    shots: 11, par: 6, ordered: true,
  },
  {
    name: "Open table", text: "Ten balls spread all over, the black among them. Clear the ten and leave the black.",
    cue: { x: 30, y: H / 2 },
    balls: [
      { n: 8, at: { x: W / 2, y: H / 2 } },
      { n: 1, at: { x: 60, y: 22 } }, { n: 2, at: { x: 100, y: 84 } }, { n: 3, at: { x: 150, y: 24 } }, { n: 4, at: { x: 200, y: 60 } },
      { n: 9, at: { x: 176, y: 94 } }, { n: 10, at: { x: 64, y: 96 } }, { n: 11, at: { x: 120, y: 30 } }, { n: 12, at: { x: 34, y: 80 } },
      { n: 13, at: { x: 196, y: 20 } }, { n: 14, at: { x: 140, y: 74 } },
    ],
    shots: 16, par: 10, avoid: [8],
  },
  // ————— Chapter three: position —————
  // One ball to pot, and a ring the cue ball must stop in. Each ring is where a sound shot of
  // the kind leaves it (stun, follow, draw...); `tests/challenges.test.ts` finds shots that do it.
  {
    name: "Stop shot", text: "Pot the 1 and stop the cue ball dead, in the ring where the 1 was. Firm, and a touch below the middle.",
    cue: back(d.stop, mouth(3), 32), balls: [{ n: 1, at: d.stop }], shots: 3, par: 1,
    target: { x: 177.6, y: 88.2, r: 7 },
  },
  {
    name: "Follow on", text: "Pot the 2 and let the cue ball roll on after it, into the ring. Hit above the middle.",
    cue: back(d.follow, mouth(2), 30), balls: [{ n: 2, at: d.follow }], shots: 3, par: 1,
    target: { x: 211, y: 7.5, r: 7 },
  },
  {
    name: "Screw back", text: "Pot the 3 and draw the cue ball back to where it started. Hit below the middle.",
    cue: back(d.draw, mouth(5), 30), balls: [{ n: 3, at: d.draw }], shots: 3, par: 1,
    target: { ...back(d.draw, mouth(5), 30), r: 7 },
  },
  {
    name: "Middle draw", text: "The 5 into the middle pocket, and the cue ball drawn back into the ring.",
    cue: back(d.middle, mouth(4), 38), balls: [{ n: 5, at: d.middle }], shots: 3, par: 1,
    target: { x: 113.8, y: 76.5, r: 7 },
  },
  {
    name: "Long draw", text: "A long way to the 7, and back again past where you started. Plenty of draw, plenty of cue.",
    cue: back(d.long, mouth(3), 60), balls: [{ n: 7, at: d.long }], shots: 3, par: 1,
    target: { x: 108.7, y: 54.4, r: 9 },
  },
  {
    name: "The tangent", text: "A cut: after the hit the cue ball runs off square to the 4's path. Send it on into the ring.",
    cue: turn(back(d.tangent, mouth(0), 40), d.tangent, 30), balls: [{ n: 4, at: d.tangent }], shots: 3, par: 1,
    target: { x: 86, y: 89.8, r: 9 },
  },
  {
    name: "Off the cushion", text: "Cut the 6 into the top middle pocket; the cue ball comes off the cushion into the ring.",
    cue: turn(back(d.rail, mouth(1), 45), d.rail, -28), balls: [{ n: 6, at: d.rail }], shots: 3, par: 1,
    target: { x: 186.5, y: 46.2, r: 9 },
  },
];

/** Where the position drills start in the list. */
export const DRILLS = CHALLENGES.findIndex(c => c.target);

/** The challenges in chapters, for the menu: `from` and `to` are indices into CHALLENGES (`to` exclusive). */
export const CHAPTERS: readonly { name: string; text: string; from: number; to: number }[] = [
  { name: "First shots", text: "Straight pots, cuts, combinations and short runs: the basics, one table at a time.", from: 0, to: CHALLENGES.findIndex(c => c.name === "Thin cut") },
  { name: "Harder tables", text: "Thin cuts, frozen balls, guarded pots and long runs in order.", from: CHALLENGES.findIndex(c => c.name === "Thin cut"), to: DRILLS },
  { name: "Position drills", text: "Pot the ball and send the cue ball into the ring: stop, follow, draw and the tangent line.", from: DRILLS, to: CHALLENGES.length },
];


/** Stars for clearing a challenge in `used` shots (0 when not cleared). */
export const starsFor = (c: Challenge, cleared: boolean, used: number): number =>
  !cleared ? 0 : used <= c.par ? 3 : used <= c.par + 1 ? 2 : 1;

/** A challenge set up on the table, ready for its first shot. */
export function challengeMatch(id: number | Challenge): Match {
  const c = typeof id === "number" ? CHALLENGES[id] : id;
  const rules = newRules(0, "challenge");
  rules.shotsLeft = c.shots;
  if (c.ordered) rules.ordered = true;
  if (c.avoid) rules.avoid = [...c.avoid];
  if (c.target) rules.target = { ...c.target };
  const balls: Ball[] = [newBall(0, c.cue.x, c.cue.y), ...c.balls.map(b => newBall(b.n, b.at.x, b.at.y))];
  return { balls: balls.sort((a, b) => a.n - b.n), rules, shots: 0 };
}

// ————— The daily challenge —————

/** A day's key, e.g. "2026-12-08", in local time. */
export const dayKey = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** A small, good random number source from a seed (mulberry32). */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hashText = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * The day's challenge: the same for everyone on that day. Three to five balls, each a fair way
 * out from a pocket (so there's a pot to be had), the cue ball somewhere clear, and on some days
 * the black in among them, to be left up. Shots: one per ball and three to spare.
 */
export function dailyChallenge(day: string): Challenge {
  const random = seededRandom(hashText(`pocket-stars:${day}`));
  const count = 3 + Math.floor(random() * 3);
  const black = random() < 0.4;
  const pool = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  const nums: number[] = [];
  while (nums.length < count) {
    const n = pool.splice(Math.floor(random() * pool.length), 1)[0];
    nums.push(n);
  }
  const balls: { n: number; at: Vec }[] = [];
  const clear = (p: Vec, gap: number) =>
    p.x > R + 2 && p.x < W - R - 2 && p.y > R + 2 && p.y < H - R - 2 && balls.every(b => Math.hypot(b.at.x - p.x, b.at.y - p.y) >= gap);
  for (const n of nums) {
    for (let tries = 0; tries < 200; tries++) {
      const pk = POCKETS[Math.floor(random() * POCKETS.length)];
      const toward = { x: W * (0.25 + random() * 0.5), y: H * (0.3 + random() * 0.4) };
      const at = lerp(pk.mouth, toward, 0.15 + random() * 0.45);
      if (clear(at, 4 * R)) { balls.push({ n, at }); break; }
    }
  }
  if (black) {
    for (let tries = 0; tries < 200; tries++) {
      const at = { x: W * (0.2 + random() * 0.6), y: H * (0.25 + random() * 0.5) };
      if (clear(at, 3 * R)) { balls.push({ n: 8, at }); break; }
    }
  }
  let cue: Vec = { x: W / 4, y: H / 2 };
  for (let tries = 0; tries < 400; tries++) {
    const at = { x: W * (0.1 + random() * 0.8), y: H * (0.15 + random() * 0.7) };
    if (clear(at, 7 * R)) { cue = at; break; }
  }
  const pots = balls.filter(b => b.n !== 8).length;
  const date = new Date(`${day}T12:00:00`);
  return {
    name: `${DAYS[date.getDay()] ?? "Today"}'s table`,
    text: `Today's layout: pot the ${pots} balls${black ? " and leave the black up" : ""}.`,
    cue, balls, shots: pots + 3, par: pots, avoid: black ? [8] : undefined,
  };
}
