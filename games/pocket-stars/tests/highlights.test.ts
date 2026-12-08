import { describe, expect, it } from "vitest";
import { ballsOf, keepBalls, withHighlight, type Highlight } from "../src/app/highlights";
import { newMatch } from "../src/core/match";
import { cloneBalls, simulate, strike } from "../src/core/physics";

const shot = (level: number, at: number): Highlight => ({ text: "Bank shot!", level, at, who: "You", where: "Practice", balls: [[0, 50, 50, null], [1, 100, 50, null]], aim: 0, power: 0.5, spin: [0, 0] });

describe("highlights", () => {
  it("keeps the best: when full, the lowest level goes first, then the oldest", () => {
    let list: Highlight[] = [];
    for (let i = 0; i < 3; i++) list = withHighlight(list, shot(1, i), 3).list;
    const triple = shot(3, 10);
    let r = withHighlight(list, triple, 3);
    expect(r.kept).toBe(true);
    expect(r.list.map(h => h.at)).toEqual([10, 2, 1]); // the oldest long pot went
    r = withHighlight(r.list, shot(2, 11), 3);
    expect(r.list.map(h => h.at)).toEqual([11, 10, 2]);
    // a level 1 shot is newer than the level 1 left, so that one goes
    r = withHighlight(r.list, shot(1, 12), 3);
    expect(r.kept).toBe(true);
    expect(r.list.map(h => h.at)).toEqual([12, 11, 10]);
    // and one worse than everything kept isn't kept
    const full = [shot(2, 1), shot(2, 2), shot(3, 3)];
    expect(withHighlight(full, shot(1, 9), 3).kept).toBe(false);
  });

  it("plays out exactly the same from what's kept", () => {
    const m = newMatch(0, () => 0.42, "practice");
    const h: Highlight = { ...shot(2, 1), balls: keepBalls(m.balls), aim: 0.013, power: 0.93, spin: [0.2, -0.4] };
    const play = (balls: typeof m.balls) => {
      const b = cloneBalls(balls);
      strike(b[0], h.aim, h.power, h.spin[0], h.spin[1]);
      simulate(b);
      return b.map(x => [x.n, x.p.x, x.p.y, x.pocket]);
    };
    const kept = JSON.parse(JSON.stringify(h)) as Highlight;
    expect(play(ballsOf(kept))).toEqual(play(m.balls));
  });
});
