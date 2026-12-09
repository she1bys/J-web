import { describe, expect, it } from "vitest";
import { CUT_BANDS, CUT_SHOTS, addCuts, blankCuts, countCut, cutLayout, cutSession, ghostBall } from "../src/core/cuts";
import { newBall, simulate, strike } from "../src/core/physics";
import { POCKETS, R, onCloth } from "../src/core/table";

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** The cut as the layout plays: the turn between the cue ball's path and the object ball's. */
function cutOf(l: ReturnType<typeof cutLayout>): number {
  const g = ghostBall(l.obj, l.pocket);
  const a = Math.atan2(g.y - l.cue.y, g.x - l.cue.x);
  const m = POCKETS[l.pocket].mouth;
  const b = Math.atan2(m.y - l.obj.y, m.x - l.obj.x);
  let d = Math.abs(a - b) * 180 / Math.PI;
  if (d > 180) d = 360 - d;
  return d;
}

describe("cut trainer", () => {
  it("sets every layout on the cloth with the cut in its band", () => {
    const r = seeded(7);
    for (let band = 0; band < CUT_BANDS.length; band++) {
      for (let k = 0; k < 40; k++) {
        const l = cutLayout(band, r);
        expect(onCloth(l.obj, 4) && onCloth(l.cue, 4)).toBe(true);
        expect(Math.hypot(l.cue.x - l.obj.x, l.cue.y - l.obj.y)).toBeGreaterThan(2 * R);
        const c = cutOf(l);
        expect(c).toBeGreaterThanOrEqual(CUT_BANDS[band][0] - 0.5);
        expect(c).toBeLessThanOrEqual(CUT_BANDS[band][1] + 0.5);
      }
    }
  });

  it("the cut can be made: aimed at the ghost ball, most go in the pocket set", () => {
    const r = seeded(11);
    for (let band = 0; band < CUT_BANDS.length; band++) {
      let made = 0;
      const n = 20;
      for (let k = 0; k < n; k++) {
        const l = cutLayout(band, r);
        const cue = newBall(0, l.cue.x, l.cue.y), obj = newBall(1, l.obj.x, l.obj.y);
        const g = ghostBall(l.obj, l.pocket);
        strike(cue, Math.atan2(g.y - l.cue.y, g.x - l.cue.x), 0.32 + band * 0.05, 0, 0);
        simulate([cue, obj]);
        if (obj.pocket === l.pocket) made++;
      }
      expect(made, `band ${band}`).toBeGreaterThanOrEqual(n * 0.8);
    }
  });

  it("a session is twenty shots, four of each band", () => {
    const s = cutSession(seeded(3));
    expect(s).toHaveLength(CUT_SHOTS);
    for (let b = 0; b < CUT_BANDS.length; b++) expect(s.filter(x => x === b)).toHaveLength(4);
  });

  it("counts tries and pots by band", () => {
    let rec = blankCuts();
    rec = countCut(rec, 2, true);
    rec = countCut(rec, 2, false);
    rec = countCut(rec, 0, true);
    expect(rec[2]).toEqual({ tries: 2, made: 1 });
    expect(addCuts(rec, rec)[0]).toEqual({ tries: 2, made: 2 });
  });
});
