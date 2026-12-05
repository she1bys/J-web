// The computer player. Called once per simulation step for every car it drives.
//
// Three layers:
//  - shared reading of the play, once per step for all bots (bot/predict.ts: where the ball will be; who gets to
//    it first; which player of each team goes for it and who covers),
//  - a decision every 0.1 to 0.25 s per bot (kickoff, hit the ball, fall back, cover, fetch boost), made late after
//    somebody else's touch, the way a person needs a moment to read a new bounce,
//  - the driving itself every step: steering, speed, jumps, dodges, air control, getting unstuck.
//
// Skill 0..1 (about 0.3 rookie, 0.6 pro, 0.9 all-star) sets:
//  - reaction time, how far ahead the ball is read, how square the contact is and how well timed the jumps,
//  - pace: a rookie lifts off the throttle and boosts only at the kickoff; a pro boosts to a canter; an all-star
//    uses all of it when pressed, and all levels above rookie work an unpressed ball at a pace it can be placed at,
//  - mechanics: jumps from 0.4, dodge shots from 0.45, double jumps from 0.55, aerials from 0.75,
//  - shooting: from 0.45 a ball too far out for this player's aim is carried closer first; a rolling ball is met
//    across its roll so that it leaves on the wanted line (half-learnt at pro, learnt at all-star),
//  - defending, from 0.7: getting home when the ball runs at our end, giving ground rather than diving in as the
//    last player back, shouldering a ball off its line from beside it, filling the goal mouth when a shot cannot
//    be reached, and taking the kickoff square on and a whisker late.
// Units: simulation units (0.5 m) and seconds. Team 0 attacks +y.

import { arenaDistance } from '../sim/arena.ts';
import type { Car, Controls } from '../sim/car.ts';
import * as K from '../sim/consts.ts';
import type { World } from '../sim/world.ts';
import { DOUBLE_REACH, JUMP_REACH, doubleJumpTime, jumpTime, maxDist, speedForRadius, turnRadius } from './bot/drive.ts';
import { type BallPath, PATH_DT, PATH_N, PATH_STEP, makePath, predictBall } from './bot/predict.ts';
import type { Game } from './game.ts';

const DT = K.DT;
const R = K.BALL.radius;
const HX = K.ARENA.halfX;
const HY = K.ARENA.halfY;
const GOAL_W = K.ARENA.goalHalfW;
const CORNER = HX + HY - K.ARENA.cornerCut;
const BOOST_RATE = K.BOOST_USED_PER_SECOND;
const CONTACT = 3.2; // car origin to ball centre, on the ground, when the nose meets the ball

// plans
const IDLE = 0, KICKOFF = 1, BALL = 2, GOTO = 3;
// ways to meet the ball
const GROUND = 0, JUMP = 1, DOUBLE = 2, AERIAL = 3, WALL = 4;
// moves in progress
const M_NONE = 0, M_DODGE = 1, M_JUMP = 2, M_AERIAL = 3, M_UNSTICK = 4;

type State = {
  seed: number;
  lastTick: number;
  nextDecision: number;
  holdUntil: number; // no input before this step (reaction to the kickoff)
  kickoffSeen: number;
  seenTouch: number;
  noiseUntil: number;
  noiseLat: number; noiseAim: number; noiseTime: number;
  // plan
  kind: number;
  T: number; // step at which the ball is met
  bx: number; by: number; bz: number;
  bvx: number; bvy: number; // how the ball will be moving then
  dx: number; dy: number; // the way the ball should leave
  cls: number;
  dodge: boolean;
  useBoost: boolean;
  go: boolean; // at full pace (not rolling up to a ball that is still in the air)
  planTouch: number; // the touch the plan was made after
  race: boolean; // somebody else is about to get there too
  soft: boolean; // a touch to set the ball up, not to send it away
  pressed: boolean; // the other side is close enough to the ball for speed to matter more than care
  tx: number; ty: number; // where to stand
  fx: number; fy: number; // what to face there
  arrive: number;
  via: number; // boost pad to pass over on the way, or -1
  // move in progress
  mech: number; mechTick: number; mechA: number; mechFlag: boolean;
  // hands
  steer: number; throttle: number; pitch: number; yaw: number; roll: number;
  boostOn: boolean; boostTick: number; hbOn: boolean; hbTick: number;
  // watchdogs
  ax: number; aTick: number; effort: number; unstickDir: number; // ax: distance covered since aTick
  orbit: number; breakUntil: number;
  passSide: number; passUntil: number;
  flipTap: number;
  wriggleUntil: number;
  hopUntil: number;
};

const states = new WeakMap<Car, State>();
let fixedSeed = 0;
// Tests call this to make runs repeatable (0 = a fresh random seed per car).
export function botSeed(n: number): void {
  fixedSeed = n >>> 0;
}

function newState(car: Car): State {
  let seed = (Math.random() * 4294967296) >>> 0;
  if (fixedSeed) {
    // mix the two numbers well, so that cars and runs get unrelated streams
    let h = (fixedSeed ^ Math.imul(car.id + 1, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    seed = (h ^ (h >>> 16)) >>> 0;
  }
  return {
    seed, lastTick: -1000, nextDecision: 0, holdUntil: 0, kickoffSeen: -1, seenTouch: -5, noiseUntil: 0,
    noiseLat: 0, noiseAim: 0, noiseTime: 0,
    kind: IDLE, T: 0, bx: 0, by: 0, bz: 0, bvx: 0, bvy: 0, dx: 0, dy: 1, cls: GROUND, dodge: false, useBoost: false, go: true, race: false, soft: false, pressed: false, planTouch: -9,
    tx: 0, ty: 0, fx: 0, fy: 0, arrive: 0, via: -1,
    mech: M_NONE, mechTick: 0, mechA: 0, mechFlag: false,
    steer: 0, throttle: 0, pitch: 0, yaw: 0, roll: 0, boostOn: false, boostTick: -100, hbOn: false, hbTick: -100,
    ax: 0, aTick: 0, effort: 0, unstickDir: 1, orbit: 0, breakUntil: 0, passSide: 1, passUntil: 0, flipTap: 0, wriggleUntil: 0, hopUntil: 0,
  };
}

function rand(st: State): number {
  // mulberry32
  let t = (st.seed = (st.seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gauss = (st: State): number => (rand(st) + rand(st) + rand(st) - 1.5) * 1.15;
const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const wrap = (a: number): number => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

// ---- the play, read once per step for every bot ----
type Shared = {
  tick: number;
  path: BallPath;
  pathMade: number;
  nextAnalysis: number;
  kickoff: boolean;
  kickoffStart: number;
  goTick: number; // when cars first moved at this kickoff
  eta: number[]; // seconds until each car can first reach the ball
  etaC: number[]; // the same, later for a car that is not going for it
  etaGo: number[]; // the same, counting against a car that would hit it the wrong way
  rank: number[]; // 0 goes for the ball, 1 supports, 2 stays back
  seen: number[]; // last step each car was driven from here
  attacker: [number, number];
};
const shareds = new WeakMap<World, Shared>();
function sharedOf(world: World): Shared {
  let sh = shareds.get(world);
  if (!sh) {
    sh = { tick: -1, path: makePath(), pathMade: -100, nextAnalysis: 0, kickoff: false, kickoffStart: -1, goTick: -1, eta: [], etaC: [], etaGo: [], rank: [], seen: [], attacker: [-1, -1] };
    shareds.set(world, sh);
  }
  return sh;
}

function refresh(sh: Shared, world: World): void {
  const tick = world.tick;
  if (sh.tick === tick) return;
  if (tick < sh.tick) {
    sh.pathMade = -100;
    sh.nextAnalysis = 0;
    sh.path.tick = -1;
  }
  sh.tick = tick;
  const p = sh.path;
  const b = world.ball;
  let stale = p.tick < 0 || tick - p.tick >= 36 || world.ballLastTouch.tick !== p.touchTick;
  if (!stale) {
    const k = tick - p.tick;
    if (k % PATH_STEP === 0) {
      const i = k / PATH_STEP;
      if (i >= p.n || Math.abs(b.pos.x - p.x[i]) + Math.abs(b.pos.y - p.y[i]) + Math.abs(b.pos.z - p.z[i]) > 0.05) stale = true;
    }
  }
  if (stale && tick - sh.pathMade >= 3) {
    predictBall(world, p);
    sh.pathMade = tick;
  }
  const ko = !world.ballGone && b.vel.x === 0 && b.vel.y === 0 && b.vel.z === 0 && Math.abs(b.pos.x) < 0.01 && Math.abs(b.pos.y) < 0.01;
  if (ko && !sh.kickoff) sh.kickoffStart = tick;
  sh.kickoff = ko;
  if (tick >= sh.nextAnalysis) {
    analyse(sh, world);
    sh.nextAnalysis = tick + 8;
  }
}

let etaSlice = 0;
// A quick reading of when a car could first touch the ball, the way a player sizes up a race.
function roughEta(car: Car, p: BallPath, tick: number, boostT: number): number {
  const pos = car.body.pos;
  const m = car.body.rot;
  const fx = m[0], fy = m[3];
  const vel = car.body.vel;
  const v = vel.x * fx + vel.y * fy;
  const air = car.isOnGround ? 0 : 0.25 + pos.z * 0.05;
  const el = (tick - p.tick) * DT;
  let dist = 0;
  for (let i = 0; i < p.n; i += 3) {
    const t = i * PATH_DT - el;
    if (t < 0) continue;
    if (p.z[i] > 5.6) continue;
    const dx = p.x[i] - pos.x, dy = p.y[i] - pos.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    dist = d - CONTACT;
    etaSlice = i;
    if (dist <= 0) return t;
    const cosA = (dx * fx + dy * fy) / d;
    const tTurn = (1 - cosA) * 0.5;
    const v0 = cosA > 0 ? (v > 0 ? v * cosA : 0) : 0;
    if (maxDist(v0, t - tTurn - air, boostT) >= dist) return t;
  }
  etaSlice = p.n - 1;
  return PATH_N * PATH_DT + dist / 30;
}

function analyse(sh: Shared, world: World): void {
  const tick = world.tick;
  const p = sh.path;
  const cars = world.cars;
  const ball = world.ball.pos;
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    if (car.isDemoed) {
      sh.eta[i] = sh.etaGo[i] = sh.etaC[i] = 50;
      continue;
    }
    const dir = car.team === 0 ? 1 : -1;
    const eta = roughEta(car, p, tick, car.boost / BOOST_RATE);
    sh.eta[i] = eta;
    // a car ahead of the ball has to come back round it before it can play it up the pitch
    const ahead = (car.body.pos.y - p.y[etaSlice]) * dir;
    let go = eta + (ahead > 2 ? 0.35 + ahead * 0.03 : 0);
    // a car counts as going for the ball only while it closes on it
    const dx = ball.x - car.body.pos.x, dy = ball.y - car.body.pos.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const idle = d > 8 && (car.body.vel.x * dx + car.body.vel.y * dy) / d < 5;
    // the other team's reading of this car: how much boost it has left cannot be seen, only whether it is burning
    sh.etaC[i] = roughEta(car, p, tick, car.isBoosting ? 1 : 0.4) + (idle ? 0.9 : 0);
    if (idle && (sh.seen[i] ?? -100) < tick - 2) go += 1.0;
    sh.etaGo[i] = go;
  }
  if (sh.kickoff && sh.goTick <= sh.kickoffStart) {
    // the kickoff is under way once any car has moved
    for (const c of cars) if (Math.abs(c.forwardSpeed) > 3) { sh.goTick = tick; break; }
  }
  for (let team = 0; team < 2; team++) {
    let best = -1;
    let bestScore = 1e9;
    if (sh.kickoff) {
      // the nearest takes it; a person just as near is left to it, unless they are still sitting there after "go"
      for (let i = 0; i < cars.length; i++) {
        if (cars[i].team !== team) continue;
        const q = cars[i].body.pos;
        const person = (sh.seen[i] ?? -100) < tick - 2;
        if (person && sh.goTick > sh.kickoffStart && tick - sh.goTick > 150 && Math.abs(cars[i].forwardSpeed) < 4) continue;
        const d = Math.sqrt(q.x * q.x + q.y * q.y) + i * 0.01 + (person ? -0.5 : 0);
        if (d < bestScore) { bestScore = d; best = i; }
      }
    } else {
      for (let i = 0; i < cars.length; i++) {
        if (cars[i].team !== team || cars[i].isDemoed) continue;
        const s = sh.etaGo[i] - (sh.attacker[team] === i ? 0.3 : 0);
        if (s < bestScore) { bestScore = s; best = i; }
      }
    }
    sh.attacker[team] = best;
    // of the others, the one nearest their own goal stays back
    const ownY = team === 0 ? -HY : HY;
    let last = -1;
    let lastD = 1e9;
    for (let i = 0; i < cars.length; i++) {
      if (cars[i].team !== team || i === best) continue;
      const q = cars[i].body.pos;
      const d = Math.abs(q.y - ownY) + Math.abs(q.x) * 0.3 - (sh.rank[i] === 2 ? 8 : 0);
      if (d < lastD) { lastD = d; last = i; }
    }
    for (let i = 0; i < cars.length; i++) {
      if (cars[i].team !== team) continue;
      sh.rank[i] = i === best ? 0 : i === last ? 2 : 1;
    }
  }
}

// ---- deciding ----
// Would a ball leaving (bx, by) along (dx, dy) roll into the goal this team defends?
function intoOwnGoal(bx: number, by: number, dx: number, dy: number, dir: number): boolean {
  if (dy * dir >= -0.05) return false;
  const t = (-HY * dir - by) / dy;
  return t < 150 && Math.abs(bx + dx * t) < GOAL_W + 7;
}

function minOppEta(sh: Shared, world: World, team: number): number {
  let e = 60;
  for (let i = 0; i < world.cars.length; i++) {
    if (world.cars[i].team !== team && sh.etaC[i] < e) e = sh.etaC[i];
  }
  return e;
}

// How to come at a ball at (bx, by) so that the car arrives at the contact spot (px, py) travelling along (dx, dy):
// aim behind the spot, by half the distance still to go, so the path bends onto the line; and never cut
// through the ball to get behind it. Leaves the point to steer at and the length of the drive.
let gAx = 0, gAy = 0, gNeed = 0, gOff = 0;
function approachGeom(posx: number, posy: number, fx: number, fy: number, bx: number, by: number, px: number, py: number, dx: number, dy: number, shrink: number, avoid = true): void {
  const qx = px - posx, qy = py - posy;
  const c2 = Math.sqrt(qx * qx + qy * qy);
  // bend for coming from the side, and room to turn when close and facing the wrong way
  let off = 0;
  if (c2 > 1.5) off = c2 * 0.5 * clamp((1 - (qx * dx + qy * dy) / c2) * 30, 0, 1);
  if (c2 < 12) {
    const turn = 7 * (0.85 - (fx * dx + fy * dy)) * (1 - c2 / 12);
    if (turn > off) off = turn;
  }
  off = Math.min(off, 16) * shrink;
  if (off < 1) {
    // near enough on the line: follow the line itself through the spot, which steers out what is left of the
    // misalignment before the touch
    gOff = 0;
    const along = -(qx * dx + qy * dy);
    const look = along < 0 ? clamp(-along * 0.6, 2.5, 8) : 2.5;
    gAx = px + dx * (along + look); gAy = py + dy * (along + look);
    gNeed = c2;
    return;
  }
  gOff = off;
  let ax = px - dx * off, ay = py - dy * off;
  const ex = ax - posx, ey = ay - posy;
  const el2 = ex * ex + ey * ey;
  let extra = off;
  if (avoid && el2 > 0.25) {
    const s = ((bx - posx) * ex + (by - posy) * ey) / el2;
    if (s > 0 && s < 1) {
      const perp = ((bx - posx) * ey - (by - posy) * ex) / Math.sqrt(el2);
      if (perp < 4.5 && perp > -4.5) {
        // the ball is in the way: go round it on the side the car is on already
        let side = dx * (posy - by) - dy * (posx - bx) >= 0 ? 1 : -1;
        let wx = bx - dy * side * 6.5 - dx * 1.5, wy = by + dx * side * 6.5 - dy * 1.5;
        if (arenaDistance(wx, wy, 1.5) < 2) { side = -side; wx = bx - dy * side * 6.5 - dx * 1.5; wy = by + dx * side * 6.5 - dy * 1.5; }
        ax = wx; ay = wy;
        extra = off + 7;
      }
    }
  }
  gAx = ax; gAy = ay;
  const la = Math.sqrt((ax - posx) * (ax - posx) + (ay - posy) * (ay - posy));
  // arriving behind the spot facing the wrong way means a turn right round, which is slow in this car
  if (la > 0.5) {
    const cosAd = ((ax - posx) * dx + (ay - posy) * dy) / la;
    if (cosAd < 0.3) extra += (0.3 - cosAd) * 14;
  }
  gNeed = la + extra;
}

// Pick the first moment this car can meet the ball and still send it somewhere useful.
function chooseHit(world: World, car: Car, st: State, sh: Shared, skill: number, save: boolean, oppEta: number, spend: boolean, force = 9): boolean {
  const p = sh.path;
  const tick = world.tick;
  const dir = car.team === 0 ? 1 : -1;
  const pos = car.body.pos;
  const m = car.body.rot;
  const v = car.body.vel.x * m[0] + car.body.vel.y * m[3];
  const onWall = m[8] < 0.8;
  const useBoost = car.boost > 0 && spend && (skill > 0.45 || (skill > 0.2 && save));
  const boostT = useBoost ? car.boost / BOOST_RATE : 0;
  const air = car.isOnGround ? 0 : 0.2 + pos.z * 0.05;
  const el = tick - p.tick;
  const horizon = save ? 4 : 1.6 + 2.4 * skill;
  const ownY = -HY * dir, oppY = HY * dir;
  let found = false;
  let fbI = -1;
  let best = 1e9;
  // stay with the touch already being set up unless something clearly better turns up
  const prevT = st.kind === BALL && st.planTouch === p.touchTick ? (st.T - tick) * DT : -9;
  const prevCls = st.cls;
  const stick = save || oppEta < prevT + 0.5 ? 0.15 : 0.4;
  const prevAng = prevT > -5 ? Math.atan2(st.dy, st.dx) : 9;
  const rolling = world.ball.pos.z < 3.4;
  for (let i = Math.ceil(el / PATH_STEP); i < p.n; i += 2) {
    const t = i * PATH_DT - el * DT;
    if (t > horizon && fbI >= 0) break;
    if (t > best + 0.45) break;
    const bx = p.x[i], by = p.y[i], bz = p.z[i];
    let cls = GROUND;
    if (bz > 2.55) {
      if (arenaDistance(bx, by, bz) < R + 0.6 && arenaDistance(bx, by, 10) < 5.5) {
        // rolling up a wall or a ramp, not just bouncing off it
        const j = Math.min(i + 6, p.n - 1);
        if (bz > 12 || skill < 0.7 || (by * dir > -20 && !save) || arenaDistance(p.x[j], p.y[j], p.z[j]) > R + 0.6 || p.z[j] < 2.55) continue;
        cls = WALL;
      } else if (bz <= 2.2 + JUMP_REACH * 0.9) cls = JUMP;
      else if (bz <= 2.2 + DOUBLE_REACH) cls = DOUBLE;
      else if (bz <= 13.5) cls = AERIAL;
      else continue;
      if (cls === JUMP && skill < 0.4) continue;
      if (cls === DOUBLE) {
        if (skill >= 0.75 && car.boost >= 30) cls = AERIAL;
        else if (skill < 0.55) continue;
      } else if (cls === AERIAL && (skill < 0.75 || car.boost < 30)) continue;
    }
    if (cls === GROUND) fbI = i;
    else if (cls !== WALL) {
      // a ball dropping or rising fast is too hard to time in the air
      if (Math.abs(p.vz[i]) > 13) continue;
      if (cls === JUMP) { if (t < jumpTime(bz - 2.2) + 0.08) continue; }
      else if (cls === DOUBLE) { if (t < doubleJumpTime(bz - 2.2) + 0.08) continue; }
      else if (t < 0.45 + (bz - 2.2) * 0.05) continue;
    }
    // an easier touch a little later beats a hard one now, unless there is no time
    let score = t + Math.abs(p.vz[i]) * 0.012;
    if (cls !== GROUND) score += (cls === JUMP ? 0.4 : cls === DOUBLE ? 0.8 : 0.6) * (save || oppEta < t + 0.5 ? 0.15 : 1);
    if (cls === prevCls && Math.abs(t - prevT) < 0.12 && !(rolling && cls === GROUND)) score -= stick;
    if (score >= best) continue;
    // where the ball should go
    const u = (by * dir + HY) / (2 * HY);
    let d0x: number, d0y: number, flex: number, kDir: number;
    if (save || u < 0.3) {
      // clear: away from our goal, a little up the pitch
      let ex = bx, ey = by - ownY;
      const l = Math.sqrt(ex * ex + ey * ey) || 1;
      ex = (ex / l) * 0.65; ey = (ey / l) * 0.65 + dir * 0.35;
      const l2 = Math.sqrt(ex * ex + ey * ey) || 1;
      d0x = ex / l2; d0y = ey / l2;
      flex = save ? 1.25 : 0.9;
      kDir = save ? 0.05 : 0.3;
    } else {
      let tx = st.noiseAim, ty = oppY;
      // from a tight angle, across the face of the goal and in at the far post
      if (Math.abs(bx) > 24 && (oppY - by) * dir < Math.abs(bx) * 0.7) { tx = -Math.sign(bx) * (GOAL_W - 6); ty = oppY + dir * 3.5; }
      const ex = tx - bx, ey = ty - by;
      const l = Math.sqrt(ex * ex + ey * ey) || 1;
      d0x = ex / l; d0y = ey / l;
      flex = u > 0.62 ? 0.22 : 0.4;
      kDir = u > 0.62 ? 0.9 : 0.5;
      if (oppEta - t < 0.4) { flex += 0.4; kDir *= 0.5; }
    }
    const cx = bx - pos.x, cy = by - pos.y;
    const c = Math.sqrt(cx * cx + cy * cy);
    const ang0 = Math.atan2(d0y, d0x);
    const delta = wrap(Math.atan2(cy, cx) - ang0);
    const absD = Math.abs(delta);
    // first the wanted line, give or take; failing that, hit it the way the car is coming, at a price
    for (let cand = 0; cand < 2; cand++) {
      let dx: number, dy: number;
      let pen = 0;
      if (force < 9) {
        // the caller has said which way it must go
        if (cand === 1) break;
        dx = Math.cos(force); dy = Math.sin(force);
      } else if (cand === 0) {
        let angD = ang0 + clamp(delta, -flex, flex);
        if (prevAng < 9 && Math.abs(t - prevT) < 1.2 && Math.abs(wrap(prevAng - ang0)) <= flex + 0.05) angD = prevAng;
        dx = Math.cos(angD); dy = Math.sin(angD);
        if (intoOwnGoal(bx, by, dx, dy, dir)) { dx = d0x; dy = d0y; }
      } else {
        if (absD <= flex + 0.05 || c < 0.5 || cls === WALL) break;
        dx = cx / c; dy = cy / c;
        pen = 0.1 + (absD - flex) * kDir + (!save && oppEta > t + 0.8 ? 0.7 : 0);
        if (score + pen >= best) break;
        if (intoOwnGoal(bx, by, dx, dy, dir)) break;
        if (!save && dy * dir < (u < 0.3 ? 0.05 : -0.3)) break;
        const corner = u > 0.62 && Math.abs(bx) > GOAL_W + 12 && dy * dir > 0.3;
        if (corner) pen = 0.1 + (absD - flex) * 0.3 + (oppEta > t + 0.8 ? 0.4 : 0); // off the wall beside their goal is no bad place for it
        else if (!save && u > 0.5 && dx * d0x + dy * d0y < 0.25) break;
      }
      const px = bx - dx * CONTACT, py = by - dy * CONTACT;
      if (cls !== WALL && arenaDistance(px, py, 1.5) < 1.2) continue; // no room behind the ball
      let need: number;
      let tAvail = t - air;
      let v0 = Math.max(v, 0);
      if (cls === WALL || onWall) {
        const qx = px - pos.x, qy = py - pos.y;
        need = Math.sqrt(qx * qx + qy * qy) + (cls === WALL ? bz * 0.8 : 0) + pos.z;
        const cosA = c > 0.01 ? (cx * m[0] + cy * m[3]) / c : 1;
        tAvail -= (1 - cosA) * 0.5;
      } else {
        approachGeom(pos.x, pos.y, m[0], m[3], bx, by, px, py, dx, dy, 1);
        need = gNeed;
        const ex = gAx - pos.x, ey = gAy - pos.y;
        const el2 = Math.sqrt(ex * ex + ey * ey);
        const cosH = el2 > 0.3 ? (ex * m[0] + ey * m[3]) / el2 : 1;
        // for a ball on the ground, guess early rather than late: being late corrects itself, being early overshoots
        if (rolling && cls === GROUND) tAvail -= (1 - cosH) * 0.3;
        else tAvail -= (1 - cosH) * 0.5 + (cosH < 0 ? 0.2 : 0) + (cls === GROUND ? 0 : 0.07);
        v0 = v > 0 && cosH > 0 ? v * cosH : 0;
      }
      if (tAvail <= 0 || maxDist(v0, tAvail, boostT) < need - 0.5) continue;
      found = true;
      best = score + pen;
      st.kind = BALL;
      st.T = tick + Math.round(t / DT);
      st.bx = bx; st.by = by; st.bz = bz;
      st.bvx = p.vx[i]; st.bvy = p.vy[i];
      st.dx = dx; st.dy = dy;
      st.cls = cls;
      st.useBoost = useBoost;
      st.planTouch = p.touchTick;
      st.soft = false;
      if (!save && u >= 0.3 && oppEta > t + 0.8 && skill >= 0.45) {
        if (cand === 1) st.soft = true;
        else {
          // how wide the goal looks from there against how straight this player hits it
          const gy = (oppY - by) * dir;
          const gd = Math.sqrt(bx * bx + gy * gy) || 1;
          const open = ((GOAL_W - 4) / gd) * (gy / gd);
          if (open < 2.2 * (0.07 + 0.2 * (1 - skill))) st.soft = true;
        }
      }
      break;
    }
  }
  if (!found) {
    // nothing in reach in time: chase where it will be
    const i = fbI >= 0 ? fbI : p.n - 1;
    const bx = p.x[i], by = p.y[i];
    let ex = bx, ey = by + HY * dir;
    const l = Math.sqrt(ex * ex + ey * ey) || 1;
    ex /= l; ey /= l;
    st.kind = BALL;
    st.T = tick + Math.max(1, Math.round((i * PATH_DT) / DT) - el);
    st.bx = bx; st.by = by; st.bz = Math.min(p.z[i], 2.5);
    st.bvx = 0; st.bvy = 0;
    st.dx = ex; st.dy = ey;
    st.cls = GROUND;
    st.useBoost = useBoost;
    st.soft = false;
  }
  return found;
}

function clampField(st: State, x: number, y: number, margin: number): void {
  const inMouth = Math.abs(x) < GOAL_W - 4;
  const my = inMouth ? HY + 6 : HY - margin;
  x = clamp(x, -(HX - margin), HX - margin);
  y = clamp(y, -my, my);
  const over = Math.abs(x) + Math.abs(y) - (CORNER - margin * 1.4);
  if (over > 0 && !inMouth) {
    x -= Math.sign(x) * over * 0.5;
    y -= Math.sign(y) * over * 0.5;
  }
  st.tx = x; st.ty = y;
}

// A boost pad worth the detour on the way to (tx, ty), or -1.
function pickPad(world: World, car: Car, tx: number, ty: number, maxSmall: number, maxBig: number): number {
  const pos = car.body.pos;
  const m = car.body.rot;
  const direct = Math.sqrt((tx - pos.x) * (tx - pos.x) + (ty - pos.y) * (ty - pos.y));
  let best = -1;
  let bestScore = 1e9;
  const pads = world.pads;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    const max = pad.big ? maxBig : maxSmall;
    if (max <= 0) continue;
    const dx = pad.x - pos.x, dy = pad.y - pos.y;
    const d1 = Math.sqrt(dx * dx + dy * dy);
    if (!pad.active) continue;
    const d2 = Math.sqrt((tx - pad.x) * (tx - pad.x) + (ty - pad.y) * (ty - pad.y));
    let detour = d1 + d2 - direct;
    // turning right round for it costs as well
    const ahead = d1 > 0.5 ? (dx * m[0] + dy * m[3]) / d1 : 1;
    if (ahead < 0.3) detour += (0.3 - ahead) * 14;
    if (detour > max) continue;
    const score = detour / (pad.big ? 6 : 1);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return best;
}

function decide(world: World, car: Car, st: State, sh: Shared, skill: number): void {
  const tick = world.tick;
  const dir = car.team === 0 ? 1 : -1;
  const pos = car.body.pos;
  st.via = -1;
  if (world.ballGone) {
    st.kind = IDLE;
    return;
  }
  if (tick >= st.noiseUntil) {
    st.noiseUntil = tick + 150 + Math.floor(rand(st) * 90);
    const k = 1 - skill;
    st.noiseLat = gauss(st) * (0.05 + 2.6 * Math.pow(k, 1.15));
    st.noiseTime = gauss(st) * 0.11 * Math.pow(k, 0.8);
    // which part of the goal to shoot at: away from whoever guards it, with error
    let ax = (rand(st) - 0.5) * 16;
    if (skill > 0.5) {
      for (const o of world.cars) {
        if (o.team === car.team || o.isDemoed) continue;
        if ((HY * dir - o.body.pos.y) * dir < 30 && Math.abs(o.body.pos.x) < GOAL_W) ax = o.body.pos.x > 0 ? -9 - rand(st) * 3 : 9 + rand(st) * 3;
      }
    }
    st.noiseAim = clamp(ax + gauss(st) * (1 + 11 * k), -GOAL_W - 6, GOAL_W + 6);
    st.dodge = skill >= 0.45 && rand(st) < 0.25 + skill * 0.75;
  }
  const p = sh.path;
  const rank = sh.rank[car.id] ?? 0;
  const teamSize = world.cars.length / 2;
  const ownY = -HY * dir;

  if (sh.kickoff) {
    if (rank === 0) {
      st.kind = KICKOFF;
      return;
    }
    // the others move up behind the kickoff, or stay home
    st.kind = GOTO;
    if (rank === 1) clampField(st, pos.x * 0.4, -dir * 34, 6);
    else clampField(st, 0, ownY + dir * 26, 6);
    st.fx = 0; st.fy = 0;
    st.arrive = 0;
    st.useBoost = false;
    return;
  }

  const el = tick - p.tick;
  const myEta = sh.eta[car.id] ?? 9;
  const oppEta = minOppEta(sh, world, car.team);
  const threat = p.goalIndex >= 0 && p.goalTeam !== car.team;
  const threatT = threat ? p.goalIndex * PATH_DT - el * DT : 99;
  let attack = rank === 0;
  if (threat && !attack) {
    // the ball is going in: whoever can still get there goes
    const a = sh.attacker[car.team];
    if (myEta < threatT && (a < 0 || sh.eta[a] > threatT - 0.1 || rank === 2)) attack = true;
  }

  if (attack) {
    // where the ball will be when the other side gets to it
    const oi = clamp(Math.round((oppEta / PATH_DT) + el / PATH_STEP), 0, p.n - 1);
    const sx = p.x[oi], sy = p.y[oi];
    const gx = -sx, gy = ownY - sy;
    const gl = Math.sqrt(gx * gx + gy * gy) || 1;
    const dBall = Math.sqrt((sx - pos.x) * (sx - pos.x) + (sy - pos.y) * (sy - pos.y));
    const goalSide = (pos.y - sy) * dir < -4;
    const lose = myEta - oppEta;
    const beaten = !threat && skill >= 0.4 && lose > 0.45 + (1 - skill) * 0.4 && oppEta < 1.8;
    // a ball running at our end with this car the wrong side of it cannot be played from here at all
    const ballNow = world.ball;
    const runningHome = !threat && skill >= 0.7 && ballNow.vel.y * dir < -10 && (pos.y - ballNow.pos.y) * dir > 2 && ballNow.pos.y * dir < 40;
    // Shadowing a ball that is being run at our goal, from beside it: there is no hitting it back up the pitch
    // from there, but it can be shouldered off its line towards the far touchline, from just ahead of it.
    const bn = ballNow.pos;
    const level = (pos.y - bn.y) * dir;
    if (skill >= 0.7 && ballNow.vel.y * dir < -10 && bn.z < 3.2 && bn.y * dir < 50 && level > -3 && level < 12 && Math.abs(bn.x - pos.x) < 16 && Math.abs(bn.x - pos.x) > 2) {
      const away = bn.x > pos.x ? 1 : -1;
      if (chooseHit(world, car, st, sh, skill, true, oppEta, true, Math.atan2(0.6 * dir, 0.8 * away)) && (st.T - tick) * DT < 1.3) {
        st.race = true;
        st.soft = false;
        return;
      }
    }
    if (!goalSide && gl > 30 && ((beaten && dBall > 25) || runningHome)) {
      // on the wrong side of the ball: get back between it and our goal before anything else
      const dist = clamp(gl * 0.55, 18, 50);
      st.kind = GOTO;
      clampField(st, sx + (gx / gl) * dist, sy + (gy / gl) * dist, 5);
      st.fx = sx; st.fy = sy;
      st.arrive = 10;
      st.useBoost = car.boost > 8;
      if (car.boost < 50) st.via = pickPad(world, car, st.tx, st.ty, 3, 8);
    } else if (beaten && goalSide && skill >= 0.7 && rank !== 1 && sy * dir < 30 && gl > 36 && dBall < 30) {
      // They will have the next touch, and this car is what stands between them and the goal. Diving in is how
      // the goal gets left open: give ground instead, keep the ball in front, and take it when it comes loose.
      const dist = 22;
      st.kind = GOTO;
      clampField(st, sx + (gx / gl) * dist, sy + (gy / gl) * dist, 5);
      st.fx = sx; st.fy = sy;
      st.arrive = 10;
      st.useBoost = false;
    } else {
      // boost is for a close race, a save, or when there is plenty: not for a ball that is ours or theirs anyway
      // and up their end some is kept back for getting home
      const spend = threat || car.boost > 100 - 85 * skill || (Math.abs(lose) < 0.8 && (car.boost > 35 || sy * dir < 10));
      const found = chooseHit(world, car, st, sh, skill, threat, oppEta, spend);
      if (threat && !found && skill >= 0.7) {
        // no getting to it before it is in: at least be in the goal mouth where it is headed
        st.kind = GOTO;
        clampField(st, clamp(p.x[p.goalIndex], -(GOAL_W - 3), GOAL_W - 3), ownY + dir * 2, 3);
        st.fx = ballNow.pos.x; st.fy = ballNow.pos.y;
        st.arrive = 0;
        st.useBoost = car.boost > 0;
        return;
      }
      const tRem = (st.T - tick) * DT;
      st.race = threat || Math.abs(oppEta - tRem) < 0.35;
      st.pressed = threat || oppEta < tRem + 1.2;
      if (st.cls === GROUND && !threat) {
        const safeEnd = (world.ball.pos.y - ownY) * dir > 60;
        if (skill > 0.3 && car.boost < 30 && tRem > 1.5 && safeEnd && (lose > 0.8 || lose < -1)) st.via = pickPad(world, car, st.bx, st.by, 8, 26);
        else if (car.boost < 80 && tRem > 0.8) st.via = pickPad(world, car, st.bx - st.dx * 6, st.by - st.dy * 6, skill > 0.3 ? 2.5 : 1.2, skill > 0.3 ? 5 : 2.5);
      }
    }
    return;
  }

  // cover: support behind the play, or stay back between the ball and our goal
  const fi = clamp(Math.round(0.6 / PATH_DT + el / PATH_STEP), 0, p.n - 1);
  const bx = p.x[fi], by = p.y[fi];
  const up = (by - ownY) * dir; // how far up the pitch the ball is, from our goal line
  let tx: number, ty: number;
  if (rank === 1 && teamSize > 2) {
    // second player: behind the ball, shaded to the middle, ready for the pass or the rebound
    tx = bx * 0.5;
    ty = by - dir * (up > 110 ? 26 : 34);
  } else if (up < 46 || threat) {
    // danger: into the goal mouth, towards the far post
    const gx2 = bx, gy2 = by - ownY;
    const gl2 = Math.sqrt(gx2 * gx2 + gy2 * gy2) || 1;
    tx = clamp((gx2 / gl2) * 8 - Math.sign(bx) * 3, -12, 12);
    ty = ownY + dir * Math.max(2, (gy2 / gl2) * dir * 8);
  } else {
    const back = teamSize > 2 ? 0.34 : 0.52;
    tx = clamp(bx * 0.3, -18, 18);
    ty = ownY + dir * clamp(up * back, 8, teamSize > 2 ? 60 : 90);
  }
  // nobody waits parked: drift round the spot, as a player keeps the car rolling
  const ph = tick * DT * 0.9 + car.id * 2.1;
  tx += Math.sin(ph) * 12;
  ty += up < 46 || threat ? dir * (1 + Math.cos(ph)) * 5 : Math.cos(ph) * 9;
  // off the ramps round the goal frame, where a car loses its footing
  if ((ty - ownY) * dir < 7) ty = ownY + dir * 7;
  st.kind = GOTO;
  clampField(st, tx, ty, 5);
  st.fx = bx; st.fy = by;
  st.arrive = 0;
  const far = Math.sqrt((st.tx - pos.x) * (st.tx - pos.x) + (st.ty - pos.y) * (st.ty - pos.y));
  // sprint home when out of position with the ball coming our way
  st.useBoost = skill > 0.35 && far > 45 && up < 110 && (pos.y - by) * dir > -10 && car.boost > 15;
  if (car.boost < 75 && !threat && far > 6) {
    const want = car.boost < 35 ? 34 : 14;
    st.via = pickPad(world, car, st.tx, st.ty, skill > 0.3 ? 5 : 2, skill > 0.3 ? (up < 60 ? want * 0.5 : want) : 6);
  }
}

// ---- driving ----
// the hands' outputs for this step, before smoothing
let oT = 0, oS = 0, oB = false, oH = false, oJ = false, oP = 0, oY = 0, oR = 0, oDM = -1;
// where the nose is being pointed, for the watchdogs
let aimAng = 0;

// Steer and set speed towards a point. `want` is the speed to hold.
function driveAt(car: Car, st: State, skill: number, ax: number, ay: number, az: number, want: number, boostOk: boolean, slideOk: boolean, brakeOk = true): void {
  const pos = car.body.pos;
  const m = car.body.rot;
  const ex = ax - pos.x, ey = ay - pos.y, ez = az - pos.z;
  const lx = ex * m[0] + ey * m[3] + ez * m[6];
  const ly = ex * m[1] + ey * m[4] + ez * m[7];
  const ang = Math.atan2(ly, lx);
  aimAng = ang;
  const vel = car.body.vel;
  const v = vel.x * m[0] + vel.y * m[3] + vel.z * m[6];
  const absAng = Math.abs(ang);
  // a beginner does not keep the throttle flat to the floor
  if (skill < 0.5) want = Math.min(want, 20 + 16 * skill);
  else if (skill < 0.8) want = Math.min(want, 28 + (skill - 0.5) * 45);
  let steer = clamp(ang * 3.2, -1, 1);
  let throttle: number;
  let hb = false;
  // a target inside the turning circle cannot be reached by turning harder: slow down, or slide
  const r = turnRadius(v);
  const cyc = Math.abs(ly) - r;
  const inside = lx * lx + cyc * cyc < r * r * 0.92;
  if (absAng > 1.9 && v < 6 && lx * lx + ly * ly < 12 * 12 && v > -20 && brakeOk) {
    // close behind: back up to it, steering the other way
    throttle = -1;
    steer = -clamp((ang > 0 ? Math.PI - ang : -Math.PI - ang) * -3, -1, 1);
    oT = throttle; oS = steer; oB = false; oH = false;
    return;
  }
  // Turning measured on this handling (tests/bot-uturn.ts): for a sharp turn, braking from speed and coasting
  // from a canter beat holding the throttle; a powerslide only pays at the start of a turn right round.
  let sharp = false;
  if (inside) {
    want = Math.min(want, 9);
    steer = ang > 0 ? 1 : -1;
    sharp = true;
  } else if (absAng > 1.2) {
    if (slideOk && skill > 0.3 && absAng > 2.2 && v > 16 && v < 32) hb = true;
    want = Math.min(want, 14);
    steer = ang > 0 ? 1 : -1;
    sharp = true;
  } else if (absAng > 0.6) {
    want = Math.min(want, 32);
  }
  const dv = want - v;
  if (hb) throttle = 1;
  else if (dv > 1) throttle = 1;
  else if (dv > -2) throttle = clamp(dv * 0.5, 0.03, 1);
  else if (dv > -9 || !(sharp || brakeOk)) throttle = 0;
  else throttle = -1;
  oT = throttle; oS = steer; oH = hb;
  oB = boostOk && dv > 3.5 && absAng < 0.22 && v < 45.4 && throttle > 0.9;
}

// Roll, pitch and yaw towards a wanted nose direction and roof direction.
function airOrient(car: Car, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void {
  const m = car.body.rot;
  const w = car.body.angVel;
  const lfx = fx * m[0] + fy * m[3] + fz * m[6];
  const lfy = fx * m[1] + fy * m[4] + fz * m[7];
  const lfz = fx * m[2] + fy * m[5] + fz * m[8];
  const luy = ux * m[1] + uy * m[4] + uz * m[7];
  const luz = ux * m[2] + uy * m[5] + uz * m[8];
  const wx = w.x * m[0] + w.y * m[3] + w.z * m[6];
  const wy = w.x * m[1] + w.y * m[4] + w.z * m[7];
  const wz = w.x * m[2] + w.y * m[5] + w.z * m[8];
  const pitchErr = Math.atan2(lfz, Math.sqrt(lfx * lfx + lfy * lfy)) * (lfx < 0 ? 1.5 : 1);
  const yawErr = Math.atan2(lfy, lfx);
  const rollErr = Math.atan2(luy, luz);
  oP = clamp(3.4 * pitchErr + 0.95 * wy, -1, 1);
  oY = clamp(3.4 * yawErr - 1.0 * wz, -1, 1);
  oR = clamp(2.6 * rollErr + 0.4 * wx, -1, 1);
}

function recover(world: World, car: Car, st: State): void {
  const pos = car.body.pos;
  const vel = car.body.vel;
  const m = car.body.rot;
  oT = 1; oS = 0; oB = false; oH = false; oJ = false;
  if (car.isFlipping) { oP = 0; oY = 0; oR = 0; return; }
  if (world.tick < st.wriggleUntil) {
    // wedged on its side or against another car: rock it, roll it, and hop
    const k = st.wriggleUntil - world.tick;
    oT = k % 80 < 40 ? 1 : -1;
    oR = k % 120 < 60 ? 1 : -1;
    oP = 0; oY = 0;
    oJ = k % 45 < 4;
    oDM = 0;
    oS = oR;
    return;
  }
  // land flat on whatever is coming: the floor, or a wall when falling along one
  let ux = 0, uy = 0, uz = 1;
  const qx = pos.x + vel.x * 0.25, qy = pos.y + vel.y * 0.25, qz = pos.z + vel.z * 0.25;
  if (pos.z > 4 && arenaDistance(qx, qy, qz) < 2.5) {
    const h = 0.05;
    const nx = arenaDistance(qx + h, qy, qz) - arenaDistance(qx - h, qy, qz);
    const ny = arenaDistance(qx, qy + h, qz) - arenaDistance(qx, qy - h, qz);
    const nz = arenaDistance(qx, qy, qz + h) - arenaDistance(qx, qy, qz - h);
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l > 1e-9 && nz / l > -0.3) { ux = nx / l; uy = ny / l; uz = nz / l; }
  }
  // nose along the way it is travelling, flattened onto that surface
  let fx = vel.x, fy = vel.y, fz = vel.z;
  if (fx * fx + fy * fy + fz * fz < 16) { fx = m[0]; fy = m[3]; fz = m[6]; }
  const dn = fx * ux + fy * uy + fz * uz;
  fx -= ux * dn; fy -= uy * dn; fz -= uz * dn;
  const l = Math.sqrt(fx * fx + fy * fy + fz * fz);
  if (l < 1e-3) { fx = m[0]; fy = m[3]; fz = 0; } else { fx /= l; fy /= l; fz /= l; }
  airOrient(car, fx, fy, fz, ux, uy, uz);
  // lying on the roof: jump rolls it over
  if (car.worldContact.hasContact && m[8] < -0.5) {
    oP = 0; oY = 0; oR = 0;
    const k = world.tick - st.flipTap;
    if (k > 50) st.flipTap = world.tick;
    oJ = k >= 0 && k < 4;
    oDM = 0;
  }
}

function startMech(st: State, kind: number, tick: number): void {
  st.mech = kind;
  st.mechTick = tick;
  st.mechA = 0;
  st.mechFlag = false;
}

function runMech(world: World, car: Car, st: State, skill: number): void {
  const tick = world.tick;
  const el = tick - st.mechTick;
  const pos = car.body.pos;
  const m = car.body.rot;
  const ball = world.ball;
  oT = 1; oS = 0; oB = false; oH = false; oJ = false; oP = 0; oY = 0; oR = 0;
  const bx = ball.pos.x - pos.x, by = ball.pos.y - pos.y, bz = ball.pos.z - pos.z;
  if (st.mech === M_UNSTICK) {
    oT = st.unstickDir;
    oS = st.mechA;
    if (el > 100 || (el > 30 && Math.abs(car.forwardSpeed) > 14)) st.mech = M_NONE;
    return;
  }
  if (st.mech === M_DODGE) {
    // a short hop, then the dodge towards the ball
    if (el < 5) oJ = true;
    else if (el >= st.mechA && el < st.mechA + 3 && !car.hasFlipped && !car.isOnGround) {
      const lx = bx * m[0] + by * m[3];
      const ly = bx * m[1] + by * m[4];
      const a = world.ballGone ? 0 : clamp(Math.atan2(ly, lx), -0.9, 0.9);
      oJ = true;
      oP = -Math.cos(a);
      oY = Math.sin(a);
      oDM = 1;
    }
    if ((el > 24 && car.isOnGround) || el > 200) st.mech = M_NONE;
    else if (el > st.mechA + 3 && !car.isFlipping && !car.isOnGround) {
      st.mech = M_NONE; // the dodge is over: land it
    }
    return;
  }
  if (st.mech === M_JUMP) {
    const hold = st.mechA;
    if (el < hold) oJ = true;
    const dbl = st.cls === DOUBLE;
    if (dbl && el >= hold + 3 && el < hold + 7 && !car.hasDoubleJumped) {
      oJ = true;
      oDM = 0;
      return;
    }
    const d3 = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
    if (!car.isFlipping) {
      // nose at the ball, a little up
      const hz = clamp(bz / d3, -0.3, 0.6);
      const hl = Math.sqrt(bx * bx + by * by) || 1;
      const k = Math.sqrt(1 - hz * hz);
      airOrient(car, (bx / hl) * k, (by / hl) * k, hz, 0, 0, 1);
    }
    if (!dbl && st.dodge && el > hold + 1 && !car.hasFlipped && !car.hasDoubleJumped && !car.isOnGround && !world.ballGone) {
      const rv = car.body.vel;
      const bv = ball.vel;
      const closing = ((rv.x - bv.x) * bx + (rv.y - bv.y) * by + (rv.z - bv.z) * bz) / d3;
      const tc = (d3 - R - 1.5) / Math.max(closing, 4);
      if (tc < 0.1 && bz < 2.4 && bz > -1.2) {
        const lx = bx * m[0] + by * m[3];
        const ly = bx * m[1] + by * m[4];
        const a = clamp(Math.atan2(ly, lx), -1.1, 1.1);
        oJ = true;
        oP = -Math.cos(a);
        oY = Math.sin(a);
        oR = 0;
        oDM = 1;
      }
    }
    if ((el > 20 && car.isOnGround) || el > 360 || (el > hold + 8 && tick > st.T + 20 && !car.isFlipping)) st.mech = M_NONE;
    return;
  }
  if (st.mech === M_AERIAL) {
    // fly to where the ball will be: point the rocket along the push still needed, and burn while it lines up
    const T = (st.T - tick) * DT;
    const vel = car.body.vel;
    if (el < 24) oJ = true;
    const tx = st.bx - st.dx * 1.6, ty = st.by - st.dy * 1.6, tz = st.bz - 0.7;
    let ax = 0, ay = 0, az = 0, al = 0;
    if (T > 0.04) {
      const k = 2 / (T * T);
      ax = (tx - pos.x - vel.x * T) * k;
      ay = (ty - pos.y - vel.y * T) * k;
      az = (tz - pos.z - vel.z * T - 0.5 * K.GRAVITY_Z * T * T) * k;
      al = Math.sqrt(ax * ax + ay * ay + az * az);
    }
    if (el >= 27 && el < 31 && !car.hasDoubleJumped && !st.mechFlag && az > 5) {
      oJ = true;
      oDM = 0;
      if (el === 30) st.mechFlag = true;
      return;
    }
    if (al > 2.5) {
      airOrient(car, ax / al, ay / al, az / al, 0, 0, 1);
      const along = (m[0] * ax + m[3] * ay + m[6] * az) / al;
      oB = along > 0.86 && al > 3.5;
      oT = along > 0.5 ? 1 : 0;
    } else {
      const d3 = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
      airOrient(car, bx / d3, by / d3, bz / d3, 0, 0, 1);
    }
    if ((el > 20 && car.isOnGround) || T < -0.12 || el > 420 || (car.lastBallHitTick > st.mechTick && el > 10)) st.mech = M_NONE;
    return;
  }
  st.mech = M_NONE;
}

function execBall(world: World, car: Car, st: State, skill: number): void {
  const tick = world.tick;
  const pos = car.body.pos;
  const m = car.body.rot;
  const vel = car.body.vel;
  const ball = world.ball;
  const dir = car.team === 0 ? 1 : -1;
  const v = vel.x * m[0] + vel.y * m[3] + vel.z * m[6];
  let tRem = (st.T - tick) * DT;
  let bx = st.bx, by = st.by;
  const bz = st.bz;
  let dx = st.dx, dy = st.dy;
  const nx = ball.pos.x - pos.x, ny = ball.pos.y - pos.y;
  const dNow = Math.sqrt(nx * nx + ny * ny) || 1;
  const closing = v - (ball.vel.x * nx + ball.vel.y * ny) / dNow;
  const tc = (dNow - CONTACT) / Math.max(closing, 5);
  const ground = st.cls === GROUND;

  if (st.cls === WALL || m[8] < 0.8) {
    // on or towards a wall: no arcs, drive straight at the spot over whatever surface is in the way
    const boostOk = st.useBoost && tRem < 1.5;
    const tz = st.cls === WALL ? bz : 0;
    const far = Math.sqrt((bx - pos.x) * (bx - pos.x) + (by - pos.y) * (by - pos.y) + (tz - pos.z) * (tz - pos.z));
    const pace = ball.pos.z > 3.4 && tRem > 0.1 ? clamp((far / tRem) * 1.05, 8, 46) : 46;
    driveAt(car, st, skill, bx, by, tz, pace, boostOk, false);
    return;
  }

  const hx = nx / dNow, hy = ny / dNow;
  const safe = !intoOwnGoal(ball.pos.x, ball.pos.y, hx, hy, dir);
  const lat = st.noiseLat;
  const boostT = st.useBoost ? car.boost / BOOST_RATE : 0;
  const ballFwd = ball.vel.x * m[0] + ball.vel.y * m[3];

  // with the ball this close, watch the ball itself rather than the plan
  const near = ground && ball.pos.z < 3.4 && (tRem < 0.3 || dNow < 8);
  if (ground && skill > 0.35) {
    // A rolling ball keeps some of its sideways roll through the touch. A good player meets it a little
    // across that roll, so that it leaves on the wanted line and not to one side of it.
    const comp = clamp((skill - 0.35) / 0.45, 0, 1) * 0.5;
    const bvx = near ? ball.vel.x : st.bvx, bvy = near ? ball.vel.y : st.bvy;
    const al = bvx * dx + bvy * dy;
    const wx = bvx - dx * al, wy = bvy - dy * al;
    const out = 1.3 * (st.soft ? clamp(Math.max(ballFwd, 0) + 7, 13, 24) : Math.max(v, 18)) + 4;
    const cx = dx * out - wx * comp, cy = dy * out - wy * comp;
    const cl = Math.sqrt(cx * cx + cy * cy) || 1;
    dx = cx / cl; dy = cy / cl;
  }
  if (near) {
    const k = clamp(tc, 0, 0.5) * clamp(0.25 + skill, 0, 1);
    bx = ball.pos.x + ball.vel.x * k;
    by = ball.pos.y + ball.vel.y * k;
    tRem = Math.max(tc, 0.01);
  }
  const px = bx - dx * CONTACT - dy * lat, py = by - dy * CONTACT + dx * lat;
  const qx = px - pos.x, qy = py - pos.y;
  const c2 = Math.sqrt(qx * qx + qy * qy);
  if (near) {
    const lx = qx * m[0] + qy * m[3], ly = qx * m[1] + qy * m[4];
    if (lx < -0.4 && Math.abs(ly) > 0.5 && dNow < 6.5 && ballFwd > 10 && hx * m[0] + hy * m[3] > 0.5) {
      // level with the spot or past it behind a ball that is running on: ease off and drift across behind it
      aimAng = 0;
      st.go = true;
      oT = lx < -1.6 || !safe ? -1 : 0;
      oS = clamp(ly * 0.35, -0.5, 0.5);
      oB = false; oH = false;
      return;
    }
  }
  approachGeom(pos.x, pos.y, m[0], m[3], bx, by, px, py, dx, dy, 1, false);
  const need = gNeed;
  const off = gOff;
  let ax = gAx, ay = gAy;
  const lined = off < 0.05;
  // keep off the ball itself on the way round to the far side of it
  if (dNow < 18 && ball.pos.z < 4.5 && !lined) {
    const tp = clamp((dNow - 3) / Math.max(v, 10), 0, 0.6);
    const ox = nx + ball.vel.x * tp, oy = ny + ball.vel.y * tp; // where the ball is when the car comes past
    const ex = ax - pos.x, ey = ay - pos.y;
    const el2 = ex * ex + ey * ey;
    if (el2 > 1) {
      const sAlong = (ox * ex + oy * ey) / el2;
      const perp = (ox * ey - oy * ex) / Math.sqrt(el2);
      if (sAlong > 0 && sAlong < 1.15 && perp < 4.8 && perp > -4.8) {
        const el = Math.sqrt(el2);
        // pass on the side that is nearer already, and stay with it
        if (tick > st.passUntil) {
          st.passSide = perp >= 0 ? 1 : -1;
          if (perp < 2 && perp > -2) {
            const room = arenaDistance(pos.x + ox - (ey / el) * 7, pos.y + oy + (ex / el) * 7, 1.5) - arenaDistance(pos.x + ox + (ey / el) * 7, pos.y + oy - (ex / el) * 7, 1.5);
            if (room > 2) st.passSide = 1; else if (room < -2) st.passSide = -1;
          }
        }
        st.passUntil = tick + 90;
        let side = st.passSide;
        let wx = pos.x + ox + (-ey / el) * side * 6.5, wy = pos.y + oy + (ex / el) * side * 6.5;
        if (arenaDistance(wx, wy, 1.5) < 2) { side = -side; st.passSide = side; wx = pos.x + ox + (-ey / el) * side * 6.5; wy = pos.y + oy + (ex / el) * side * 6.5; }
        ax = wx; ay = wy;
      }
    }
  }

  if (!lined && dNow < 8 && ball.pos.z < 4.5) {
    // and give it a wide berth while alongside: a nudge now only sends it the wrong way
    const ex = ax - pos.x, ey = ay - pos.y;
    const k = ((8 - dNow) / 8) * 1.3 * Math.sqrt(ex * ex + ey * ey);
    ax -= hx * k; ay -= hy * k;
  }

  // Pace. A ball on the ground is met as soon as possible. One still in the air is met on time and at a run: the
  // car keeps station on a mark that travels down the line of the shot and reaches the spot as the ball does,
  // waiting at the top of its run-up (backing up if it must) rather than circling underneath.
  let want = 46;
  let riding = false;
  if (!near && tRem > 0.05 && (!ground || ball.pos.z > 3.4)) {
    const full = maxDist(Math.max(v, 0), tRem, boostT);
    if (full > need * 1.15 + 2) {
      // the mark is where a car setting off from rest would have to be now to arrive with the ball
      const reach = skill < 0.5 ? 0.65 : 0.85;
      const top = 30;
      let run = Math.min(reach * maxDist(0, tRem, 0), top);
      const markSpeed = run < top ? (run - Math.min(reach * maxDist(0, tRem - 0.1, 0), top)) * 10 : 0;
      for (let k = 0; k < 4 && run > 3 && arenaDistance(px - dx * run, py - dy * run, 8) < 8.5; k++) run *= 0.6;
      const along = -(qx * dx + qy * dy); // how far past the spot the car is, along the line (negative: short of it)
      const aside = qx * dy - qy * dx;
      const facing = m[0] * dx + m[3] * dy;
      if (aside < 2.4 && aside > -2.4 && facing > 0.8 && along < 0.5) {
        riding = true;
        const gap = -run - along; // the mark is this far ahead of the car
        const target = clamp(markSpeed + gap * 3, -14, 40);
        const dv = target - v;
        oT = dv > 1.5 ? 1 : dv < -1.5 ? -1 : target > 1 ? 0.05 : 0;
        // hold the line
        const tx = px + dx * (along + 7), ty = py + dy * (along + 7);
        const ex = tx - pos.x, ey = ty - pos.y;
        const ang = Math.atan2(ex * m[1] + ey * m[4], ex * m[0] + ey * m[3]);
        oS = clamp(ang * 3, -1, 1) * (v < -1 ? -1 : 1);
        oB = false; oH = false;
        aimAng = Math.atan2(qx * m[1] + qy * m[4], qx * m[0] + qy * m[3]);
      } else {
        // get onto the line behind the mark
        const sx = px - dx * run, sy = py - dy * run;
        approachGeom(pos.x, pos.y, m[0], m[3], bx, by, sx, sy, dx, dy, 1, false);
        ax = gAx; ay = gAy;
        const dS = Math.sqrt((sx - pos.x) * (sx - pos.x) + (sy - pos.y) * (sy - pos.y));
        want = Math.min(32, dS * 1.5 + 6);
      }
      // once close to the moment, see this touch through
      if (tRem < 0.6 && st.nextDecision < st.T + 10) st.nextDecision = st.T + 10;
    }
  }
  st.go = want > 40;
  // coming round onto the line: no faster than the turn at the end of it allows, on top of what it takes to
  // get past a ball that is rolling the same way
  if (!lined) {
    const ex = ax - pos.x, ey = ay - pos.y;
    want = Math.min(want, Math.max(9, speedForRadius(off)) + Math.sqrt(ex * ex + ey * ey) * 1.2 + Math.max(0, ballFwd) * 1.3);
  }
  // with nobody pressing, a ball is worked at a pace the car can still be placed at
  if (!st.race && !st.pressed) want = Math.min(want, 34);
  if (st.soft && (near || tRem < 1.2)) {
    // set it up or carry it: arrive only a little quicker than the ball is rolling
    const touch = clamp(Math.max(ballFwd, 0) + 7, 13, 24);
    want = Math.min(want, touch + Math.max(0, dNow - CONTACT - 1) * 2.2);
  }
  let boostOk = st.useBoost;
  if (boostOk) {
    if (near) boostOk = !st.soft && lined && dNow > 5 && closing < 22 && (st.race || (skill > 0.55 && car.boost > 40));
    else {
      // boost only when the time is needed, or for a harder shot
      const noBoost = maxDist(Math.max(v, 0), tRem, 0);
      boostOk = want > 40 && (noBoost < need * 1.02 + 0.5 || (skill > 0.55 && car.boost > 40 && need < 30));
    }
  }
  if (st.via >= 0) {
    const pad = world.pads[st.via];
    const ex = pad.x - pos.x, ey = pad.y - pos.y;
    if (near || !pad.active || car.boost > 95 || ex * m[0] + ey * m[3] < 0.5 || tRem < 0.6) st.via = -1;
    else { ax = pad.x; ay = pad.y; }
  }
  if (!riding) driveAt(car, st, skill, ax, ay, 0, want, boostOk, !near, !lined || want < 40 || st.soft);
  if (!car.isOnGround || world.ballGone) return;

  // ---- leaving the ground ----
  if (st.cls === JUMP || st.cls === DOUBLE) {
    const rise = bz - 2.2;
    const tUp = st.cls === JUMP ? jumpTime(rise) : doubleJumpTime(rise);
    const tGo = tUp + st.noiseTime;
    if (tRem <= tGo && tRem > tGo - 0.1 && Math.abs(aimAng) < 0.3 && Math.abs(c2 - v * tRem) < 2.8 + v * 0.08) {
      startMech(st, M_JUMP, tick);
      st.mechA = st.cls === JUMP ? clamp(Math.round((tUp - 0.08) * K.TICK_RATE), 5, 24) : 24;
      oJ = true;
    }
    return;
  }
  if (st.cls === AERIAL) {
    if (tRem > 0.45 && tRem < 1.7 && Math.abs(aimAng) < 0.2) {
      const T = tRem;
      const k = 2 / (T * T);
      const lift = 14.5; // what the two jumps add
      const tx = bx - dx * 1.6, ty = by - dy * 1.6, tz = bz - 0.7;
      const ex = (tx - pos.x - vel.x * T) * k;
      const ey = (ty - pos.y - vel.y * T) * k;
      const ez = (tz - pos.z - (vel.z + lift) * T - 0.5 * K.GRAVITY_Z * T * T) * k;
      const al = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (al > 5 && al < 17 && ez > -3 && (al * T * BOOST_RATE) / K.BOOST_ACCEL_AIR < car.boost - 5) {
        startMech(st, M_AERIAL, tick);
        oJ = true;
      }
    }
    return;
  }
  // a dodge into the ball: for a shot on goal, a clearance, or to win a race to it
  if (near && lined && st.dodge && !st.soft && ball.pos.z < 2.7 && Math.abs(ball.vel.z) < 4 && v > 11 && safe) {
    const toLine = hy * dir > 0.2 ? (HY * dir - ball.pos.y) / hy : 1e9;
    const onTarget = toLine < 110 && Math.abs(ball.pos.x + hx * toLine) < GOAL_W + 4;
    const clearing = ball.pos.y * dir < -HY * 0.35 && hy * dir > 0;
    if (onTarget || clearing || st.race) {
      const side = Math.abs(nx * m[1] + ny * m[4]);
      if (side < 1.5 && hx * m[0] + hy * m[3] > 0.96) {
        if (closing > 8) {
          const tGo = 0.31 + st.noiseTime;
          if (tc < tGo && tc > 0.16) { startMech(st, M_DODGE, tick); st.mechA = 15; oJ = true; }
        } else if (dNow < 4.6 && v > 14) {
          // already pushing it along: flick it on
          startMech(st, M_DODGE, tick);
          st.mechA = 10;
          oJ = true;
        }
      }
    }
  }
}

// Seconds until the first car of the other team could be at a spot, driving straight at it flat out.
function soonestRival(world: World, car: Car, x: number, y: number): number {
  let best = 9;
  for (const o of world.cars) {
    if (o.team === car.team || o.isDemoed || !o.isOnGround) continue;
    const q = o.body.pos;
    const m = o.body.rot;
    const ex = x - q.x, ey = y - q.y;
    const dist = Math.sqrt(ex * ex + ey * ey);
    const dO = dist - CONTACT;
    if (dO <= 0) return 0;
    const cosA = (ex * m[0] + ey * m[3]) / dist;
    if (cosA < 0.7) continue; // not coming this way
    const vO = Math.max(0, o.body.vel.x * m[0] + o.body.vel.y * m[3]) * cosA;
    if (vO < 8 && dO > 10) continue; // nor is one standing still
    let lo = 0, hi = 5;
    for (let k = 0; k < 9; k++) {
      const mid = (lo + hi) / 2;
      if (maxDist(vO, mid, o.isBoosting ? 1 : 0) >= dO) hi = mid; else lo = mid;
    }
    if (hi < best) best = hi;
  }
  return best;
}

function execKickoff(world: World, car: Car, st: State, skill: number): void {
  const pos = car.body.pos;
  const m = car.body.rot;
  const v = car.body.vel.x * m[0] + car.body.vel.y * m[3];
  const d = Math.sqrt(pos.x * pos.x + pos.y * pos.y);
  // straighten up on the centre line first when starting beside it
  const contested = soonestRival(world, car, 0, 0) < 8;
  // (measured, tests/bot-kickoff.ts: square on and a whisker late wins most kickoffs; a touch off centre, as a
  // middling player takes it, wins fewer)
  let ax = st.noiseLat * 0.4 + (skill >= 0.5 && skill < 0.75 && contested ? (st.passSide > 0 ? 0.9 : -0.9) : 0), ay = 0;
  if (d > 30 && Math.abs(pos.x) < 12 && Math.abs(pos.x) > 0.5) { ax = 0; ay = pos.y * 0.45; }
  let want = 46;
  if (skill >= 0.75 && contested) {
    // Arrive just after the other side. Measured (tests/bot-kickoff.ts): the first car to the ball only knocks
    // it into the second one's nose, and it comes back over the first.
    const tOpp = soonestRival(world, car, 0, 0);
    if (tOpp < 8) {
      // unless this car gets there well clear of them anyway
      let lo = 0, hi = 5;
      for (let k = 0; k < 9; k++) {
        const mid = (lo + hi) / 2;
        if (maxDist(Math.max(v, 0), mid, car.boost / BOOST_RATE) >= d - CONTACT) hi = mid; else lo = mid;
      }
      if (tOpp - hi < 0.3) want = clamp((d - CONTACT) / Math.max(tOpp + 0.08, 0.05), 10, 46);
    }
  }
  // everybody floors it at the kickoff
  driveAt(car, st, 1, ax, ay, 0, want, skill >= 0.3, false);
  if (skill >= 0.5 && car.isOnGround && v > 14 && Math.abs(aimAng) < 0.15) {
    const tc = (d - CONTACT) / v;
    if (tc < 0.33 + st.noiseTime && tc > 0.15) {
      startMech(st, M_DODGE, world.tick);
      st.mechA = 15;
      oJ = true;
    }
  }
}

function execGoto(world: World, car: Car, st: State, skill: number): void {
  const pos = car.body.pos;
  const m = car.body.rot;
  const ex = st.tx - pos.x, ey = st.ty - pos.y;
  const dist = Math.sqrt(ex * ex + ey * ey);
  const v = car.body.vel.x * m[0] + car.body.vel.y * m[3] + car.body.vel.z * m[6];
  let ax = st.tx, ay = st.ty;
  if (st.via >= 0) {
    const pad = world.pads[st.via];
    const qx = pad.x - pos.x, qy = pad.y - pos.y;
    if (!pad.active || car.boost > 95 || qx * qx + qy * qy < 1) st.via = -1;
    else {
      driveAt(car, st, skill, pad.x, pad.y, 0, st.useBoost ? 46 : 30, st.useBoost, true);
      return;
    }
  }
  if (dist < 3.5 && m[8] > 0.8) {
    // there: stop, and nose round towards the play if it is side-on to it
    const fx = st.fx - pos.x, fy = st.fy - pos.y;
    const ang = Math.atan2(fx * m[1] + fy * m[4], fx * m[0] + fy * m[3]);
    aimAng = 0;
    oB = false; oH = false;
    if (Math.abs(ang) > 1.1 && Math.abs(v) < 6) {
      oT = 0.5;
      oS = ang > 0 ? 1 : -1;
    } else {
      oT = v > 2 ? -1 : v < -2 ? 1 : 0;
      oS = 0;
    }
    return;
  }
  // keep clear of the goal frame when driving in or out of a goal
  if (Math.abs(pos.y) > HY - 1 || Math.abs(ay) > HY - 1) {
    const sy = Math.abs(pos.y) > HY - 1 ? Math.sign(pos.y) : Math.sign(ay);
    const crossing = (Math.abs(pos.y) > HY - 1) !== (Math.abs(ay) > HY - 1) || Math.sign(pos.y) !== Math.sign(ay);
    if (crossing && Math.abs(ey) > 0.01) {
      const xc = pos.x + (ex * (sy * HY - pos.y)) / ey;
      if (Math.abs(xc) > GOAL_W - 4) { ax = clamp(xc, -(GOAL_W - 6), GOAL_W - 6); ay = sy * (HY - 3); }
    }
  }
  // The ball in the way: a car getting back or into position goes round it, wide. Running into the back of
  // a ball that is rolling at our own goal is how own goals are scored.
  const ball = world.ball;
  if (!world.ballGone && ball.pos.z < 4.5) {
    const rx = ball.pos.x + ball.vel.x * 0.3 - pos.x, ry = ball.pos.y + ball.vel.y * 0.3 - pos.y;
    const px = ax - pos.x, py = ay - pos.y;
    const pl = Math.sqrt(px * px + py * py);
    if (pl > 1) {
      const along = (rx * px + ry * py) / pl;
      const perp = (rx * py - ry * px) / pl;
      if (along > -2 && along < Math.min(pl, 24) && perp < 6 && perp > -6) {
        const side = perp >= 0 ? 1 : -1;
        ax = pos.x + rx + (-py / pl) * side * 7.5 + (px / pl) * 4;
        ay = pos.y + ry + (px / pl) * side * 7.5 + (py / pl) * 4;
      }
    }
  }
  // somebody in the way, nose to nose: go round them rather than push
  for (const o of world.cars) {
    if (o === car || o.isDemoed) continue;
    const rx = o.body.pos.x - pos.x, ry = o.body.pos.y - pos.y;
    const lx = rx * m[0] + ry * m[3], ly = rx * m[1] + ry * m[4];
    if (lx > 0 && lx < 5.5 && ly > -2.4 && ly < 2.4 && Math.abs(o.body.pos.z - pos.z) < 2) {
      const side = ly > 0 ? -1 : 1;
      ax = pos.x + m[0] * 3 + m[1] * side * 7;
      ay = pos.y + m[3] * 3 + m[4] * side * 7;
      break;
    }
  }
  const cap = st.useBoost ? 46 : 28;
  const want = Math.min(cap, dist * 1.5 + st.arrive);
  driveAt(car, st, skill, ax, ay, 0, want, st.useBoost && dist > 25, dist > 14);
}

// The stand-in type for what this file needs from the game, so tests can run without it.
type GameLike = { match: { frozenCars: boolean } };

const out: Controls = { throttle: 0, steer: 0, pitch: 0, yaw: 0, roll: 0, jump: false, boost: false, handbrake: false, dodgeMag: 0 };
const still: Controls = { throttle: 0, steer: 0, pitch: 0, yaw: 0, roll: 0, jump: false, boost: false, handbrake: false, dodgeMag: 0 };
const approach = (cur: number, target: number, step: number): number => (target > cur + step ? cur + step : target < cur - step ? cur - step : target);

export function botControls(world: World, car: Car, skill: number, game?: Game): Partial<Controls> {
  let st = states.get(car);
  if (!st) {
    st = newState(car);
    states.set(car, st);
  }
  const sh = sharedOf(world);
  const tick = world.tick;
  if (tick < st.lastTick || tick > st.lastTick + 240) {
    // a new session, or a long gap
    st.nextDecision = tick;
    st.mech = M_NONE;
    st.kind = IDLE;
    st.aTick = tick;
    st.ax = 0;
    st.effort = 0;
    st.boostTick = st.hbTick = tick - 100;
    st.steer = st.throttle = st.pitch = st.yaw = st.roll = 0;
  }
  st.lastTick = tick;
  sh.seen[car.id] = tick;
  skill = clamp(skill, 0, 1);
  refresh(sh, world);
  if (car.isDemoed) {
    st.mech = M_NONE;
    st.steer = st.throttle = 0;
    st.nextDecision = tick;
    return still;
  }
  // the kickoff: a moment to react to "go"
  const frozen = !!game && (game as GameLike).match.frozenCars;
  if (frozen || st.kickoffSeen !== sh.kickoffStart) {
    st.kickoffSeen = sh.kickoffStart;
    st.holdUntil = tick + Math.round((0.03 + (1 - skill) * (0.12 + 0.3 * rand(st))) * K.TICK_RATE);
    st.passSide = rand(st) < 0.5 ? 1 : -1;
    st.mech = M_NONE;
    st.nextDecision = tick;
    st.noiseUntil = tick;
    st.orbit = 0;
    st.breakUntil = 0;
  }
  if (frozen || (sh.kickoff && tick < st.holdUntil)) {
    st.steer = st.throttle = 0;
    st.aTick = tick;
    return still;
  }

  // read the play: late after somebody else's touch
  const touch = world.ballLastTouch.tick;
  if (touch !== st.seenTouch) {
    // a new touch, or the same push going on (which must not keep putting the next decision off)
    const fresh = touch - st.seenTouch > 30;
    st.seenTouch = touch;
    const mine = world.ballLastTouch.car === car.id;
    const delay = mine ? 0.06 + (1 - skill) * 0.4 : 0.1 + (1 - skill) * 0.4;
    const at = tick + Math.round(delay * K.TICK_RATE * (0.7 + 0.6 * rand(st)));
    if (fresh || st.nextDecision > at) st.nextDecision = at;
    if (mine) st.orbit = 0;
  }
  if (tick >= st.nextDecision && (st.mech === M_NONE || st.mech === M_UNSTICK)) {
    decide(world, car, st, sh, skill);
    st.nextDecision = tick + Math.round((0.1 + 0.14 * (1 - skill)) * K.TICK_RATE * (0.8 + 0.4 * rand(st)));
  }

  oT = 0; oS = 0; oB = false; oH = false; oJ = false; oP = 0; oY = 0; oR = 0; oDM = -1;
  aimAng = 0;
  const pos = car.body.pos;
  if (st.mech !== M_NONE) {
    runMech(world, car, st, skill);
  } else if (!car.isOnGround) {
    recover(world, car, st);
  } else if (st.kind === IDLE) {
    oT = 0;
  } else {
    if (tick < st.breakUntil && st.kind === BALL) {
      // circling the ball without getting to it: pull out behind it and come again
      driveAt(car, st, skill, st.bx - st.dx * 18, st.by - st.dy * 18, 0, 26, false, true);
    } else if (st.kind === KICKOFF) execKickoff(world, car, st, skill);
    else if (st.kind === BALL) execBall(world, car, st, skill);
    else execGoto(world, car, st, skill);

    if (st.kind === BALL && st.mech === M_NONE) {
      const bx = world.ball.pos.x - pos.x, by = world.ball.pos.y - pos.y;
      if (bx * bx + by * by < 15 * 15) {
        st.orbit += Math.abs(car.body.angVel.z) * DT;
        if (st.orbit > 7 && tick >= st.breakUntil) {
          st.breakUntil = tick + 130;
          st.orbit = 0;
        }
      } else st.orbit = 0;
    }
  }

  // not getting anywhere while trying to: back out and turn
  st.effort += Math.abs(oT) > 0.4 ? 1 : 0;
  {
    // distance covered, not distance from where it was: backing out and coming again is not being stuck
    const vel = car.body.vel;
    st.ax += Math.sqrt(vel.x * vel.x + vel.y * vel.y + vel.z * vel.z) * DT;
  }
  if (tick - st.aTick >= 90) {
    if (st.ax < (car.body.rot[8] < 0.6 ? 3 : 1.5) && st.effort > 70 && st.mech === M_NONE) {
      if (car.isOnGround && car.body.rot[8] < 0.6) {
        // wedged on a wall (the top corner of a goal, say): jump off it
        st.hopUntil = tick + 6;
      } else if (car.isOnGround) {
        startMech(st, M_UNSTICK, tick);
        st.unstickDir = oT >= 0 ? -1 : 1;
        st.mechA = aimAng >= 0 ? -1 : 1;
        if (st.unstickDir > 0) st.mechA = -st.mechA;
      } else st.wriggleUntil = tick + 150; // off its wheels and wedged: see recover()
    }
    st.ax = 0;
    st.aTick = tick;
    st.effort = 0;
  }

  if (tick < st.hopUntil) { oJ = true; oDM = 0; }

  // hands: sticks and triggers move at a person's pace, buttons are held a moment
  st.steer = approach(st.steer, oS, 0.11);
  st.throttle = approach(st.throttle, oT, 0.14);
  st.pitch = approach(st.pitch, oP, 0.16);
  st.yaw = approach(st.yaw, oY, 0.16);
  st.roll = approach(st.roll, oR, 0.16);
  if (oB !== st.boostOn && tick - st.boostTick >= (st.boostOn ? 14 : 10)) {
    st.boostOn = oB;
    st.boostTick = tick;
  }
  if (oH !== st.hbOn && tick - st.hbTick >= 10) {
    st.hbOn = oH;
    st.hbTick = tick;
  }
  if (st.mech !== M_NONE && st.mech !== M_AERIAL) st.boostOn = false;
  const dodge = oDM === 1;
  out.steer = st.steer;
  out.throttle = st.throttle;
  // the dodge's direction is read on the step the button goes down, so the stick is there already
  out.pitch = dodge ? oP : st.pitch;
  out.yaw = dodge ? oY : st.yaw;
  out.roll = dodge ? 0 : st.roll;
  if (dodge) { st.pitch = oP; st.yaw = oY; st.roll = 0; }
  if (oDM === 0) { out.pitch = out.yaw = out.roll = 0; st.pitch = st.yaw = st.roll = 0; }
  out.jump = oJ;
  out.boost = st.boostOn && car.boost > 0;
  out.handbrake = st.hbOn;
  out.dodgeMag = oDM >= 0 ? oDM : Math.abs(out.pitch) + Math.abs(out.yaw) + Math.abs(out.roll);
  return out;
}

// For tests and tuning: what a car's driver is doing.
export function botInfo(car: Car): Record<string, number | boolean> | null {
  const st = states.get(car);
  if (!st) return null;
  return {
    kind: st.kind, cls: st.cls, mech: st.mech, T: st.T, bx: st.bx, by: st.by, bz: st.bz, dx: st.dx, dy: st.dy,
    tx: st.tx, ty: st.ty, via: st.via, go: st.go, useBoost: st.useBoost, dodge: st.dodge, breakUntil: st.breakUntil,
    nextDecision: st.nextDecision, holdUntil: st.holdUntil, soft: st.soft, race: st.race,
  };
}
