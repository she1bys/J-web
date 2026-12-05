import { describe, expect, it } from "vitest";
import { cloneBalls, newBall, powerFor, rack, shotSpeed, simulate, step, strike, type Ball, type SimEvent } from "../src/core/physics";
import { H, POCKETS, R, W, onCloth } from "../src/core/table";

const cueAndOne = (cx: number, ox: number, y = H / 2): Ball[] => [newBall(0, cx, y), newBall(1, ox, y)];

describe("physics", () => {
  it("racks 15 balls without overlaps, with the black in the middle", () => {
    const balls = rack(() => 0.3);
    expect(balls).toHaveLength(16);
    expect(new Set(balls.map(b => b.n)).size).toBe(16);
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      expect(Math.hypot(balls[i].p.x - balls[j].p.x, balls[i].p.y - balls[j].p.y)).toBeGreaterThanOrEqual(2 * R);
    }
    const eight = balls.find(b => b.n === 8)!;
    expect(eight.p.y).toBeCloseTo(H / 2, 5);
  });

  it("a stun shot stops the cue ball dead and sends the object ball on", () => {
    const balls = cueAndOne(60, 75);
    strike(balls[0], 0, 0.5);
    // A quarter of a second later the object ball is well on its way and the cue ball has hardly moved.
    for (let i = 0; i < 250; i++) step(balls);
    expect(Math.abs(balls[0].p.x - (75 - 2 * R))).toBeLessThan(6);
    expect(balls[1].p.x).toBeGreaterThan(150);
  });

  it("back spin draws the cue ball back, top spin follows through", () => {
    const draw = cueAndOne(60, 80);
    strike(draw[0], 0, 0.4, 0, -1);
    let nearest = Infinity;
    for (let i = 0; i < 3000; i++) { step(draw); nearest = Math.min(nearest, draw[0].p.x); }
    expect(nearest).toBeLessThan(62);

    const follow = cueAndOne(60, 80);
    strike(follow[0], 0, 0.35, 0, 1);
    let furthest = 0;
    for (let i = 0; i < 3000; i++) { step(follow); furthest = Math.max(furthest, follow[0].p.x); }
    expect(furthest).toBeGreaterThan(110);
  });

  it("pots a straight shot into each corner and side pocket", () => {
    for (const pk of POCKETS) {
      const target = { x: pk.mouth.x + (W / 2 - pk.mouth.x) * 0.25, y: pk.mouth.y + (H / 2 - pk.mouth.y) * 0.25 };
      const dir = Math.atan2(pk.mouth.y - target.y, pk.mouth.x - target.x);
      const balls: Ball[] = [newBall(0, target.x - Math.cos(dir) * 30, target.y - Math.sin(dir) * 30), newBall(3, target.x, target.y)];
      strike(balls[0], dir, 0.45);
      const events = simulate(balls);
      expect(events.some(e => e.kind === "pocket" && e.ball === 3 && e.pocket === pk.id), `pocket ${pk.id}`).toBe(true);
    }
  });

  it("bounces off a cushion and comes to rest", () => {
    const balls = [newBall(0, W / 2 + 30, H / 2)];
    strike(balls[0], -Math.PI / 2, 0.3);
    const events = simulate(balls);
    expect(events.some(e => e.kind === "rail")).toBe(true);
    expect(balls[0].pocket).toBeNull();
    expect(balls[0].v.x).toBe(0);
    expect(balls[0].v.y).toBe(0);
  });

  it("side spin bends the bounce off a cushion", () => {
    const run = (spin: number) => {
      const b = [newBall(0, W / 4, H / 2)];
      strike(b[0], -Math.PI / 2, 0.3, spin, 0);
      simulate(b);
      return b[0].p.x;
    };
    expect(run(1)).toBeLessThan(run(0) - 3);
    expect(run(-1)).toBeGreaterThan(run(0) + 3);
  });

  it("never loses a ball off the table on hard breaks", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 25; i++) {
      const balls = rack(random);
      strike(balls[0], (random() - 0.5) * 0.08, 1, (random() - 0.5) * 2, (random() - 0.5) * 2);
      simulate(balls);
      for (const b of balls) {
        // On the cloth, or at worst resting in a pocket's jaws.
        if (b.pocket === null) expect(onCloth(b.p, -R), `ball ${b.n} at ${b.p.x},${b.p.y}`).toBe(true);
      }
      const copy = cloneBalls(balls);
      expect(copy).toEqual(balls);
    }
  });
});

describe("real-world speeds", () => {
  it("a lag shot at about 1.5 m/s goes up the 8-foot table and back", () => {
    const b = [newBall(0, 20, H / 2)];
    b[0].v = { x: 150, y: 0 };
    simulate(b);
    // Down the table, off the far cushion, and back past the middle.
    expect(b[0].p.x).toBeLessThan(W / 2);
    expect(b[0].p.x).toBeGreaterThan(5);
  });

  it("half power is a medium shot of around 4 m/s, full power a hard break", () => {
    expect(shotSpeed(0.5)).toBeGreaterThan(350);
    expect(shotSpeed(0.5)).toBeLessThan(450);
    expect(shotSpeed(1)).toBeGreaterThan(1000);
    expect(powerFor(shotSpeed(0.37))).toBeCloseTo(0.37, 5);
  });

  it("a cut ball is thrown slightly off the line of centres", () => {
    // Half-ball cut (30° line of centres): friction drags the object ball a little towards the cue
    // ball's path, so it leaves at a slightly thinner angle, as real balls do (1–4°).
    const balls: Ball[] = [newBall(0, 60, H / 2), newBall(1, 100, H / 2 + R)];
    strike(balls[0], 0, 0.3);
    const events: SimEvent[] = [];
    for (let i = 0; i < 2000 && !events.length; i++) step(balls, 1 / 1000, events);
    const ang = Math.atan2(balls[1].v.y, balls[1].v.x) * 180 / Math.PI;
    expect(ang).toBeGreaterThan(26);
    expect(ang).toBeLessThan(29.5);
  });
});
