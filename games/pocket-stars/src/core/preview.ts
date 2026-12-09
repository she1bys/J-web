/**
 * The shot preview (practice): the shot played out ahead of time on a copy of the table, with the
 * spin and the power as they're set, so the paths it draws are where the balls will really go, off
 * cushions and all. The physics is the same every time, so the preview is exact.
 */
import { STEP, anyMoving, cloneBalls, step, strike, type Ball, type SimEvent } from "./physics";
import type { Vec } from "./table";

export interface PreviewPath { n: number; points: Vec[] }

/**
 * The cue ball's path, and the path of the first ball it hits, sampled every `every` steps.
 * `limit`: how many seconds of the shot to play out at most.
 */
export function previewPaths(balls: Ball[], aim: number, power: number, spinX: number, spinY: number, every = 8, limit = 10): PreviewPath[] {
  const sim = cloneBalls(balls);
  const cue = sim.find(b => b.n === 0);
  if (!cue || cue.pocket !== null) return [];
  strike(cue, aim, power, spinX, spinY);
  const events: SimEvent[] = [];
  const cuePath: Vec[] = [{ ...cue.p }];
  let first: Ball | null = null;
  let firstPath: Vec[] = [];
  const steps = Math.ceil(limit / STEP);
  for (let i = 0; i < steps && anyMoving(sim); i++) {
    step(sim, STEP, events);
    if (!first) {
      const hit = events.find(e => e.kind === "hit" && (e.a === 0 || e.b === 0));
      if (hit && hit.kind === "hit") {
        first = sim.find(b => b.n === (hit.a === 0 ? hit.b : hit.a)) ?? null;
        if (first) firstPath = [{ ...first.p }];
      }
    }
    if (i % every === 0) {
      if (cue.pocket === null) cuePath.push({ ...cue.p });
      if (first && first.pocket === null) firstPath.push({ ...first.p });
    }
  }
  if (cue.pocket === null) cuePath.push({ ...cue.p });
  if (first && first.pocket === null) firstPath.push({ ...first.p });
  const out: PreviewPath[] = [{ n: 0, points: cuePath }];
  if (first && firstPath.length > 1) out.push({ n: first.n, points: firstPath });
  return out;
}
