import { beforeEach, describe, expect, it } from "vitest";
import { MISSIONS, MISSIONS_A_DAY, countMissions, loadMissions, missionsFor, progressOf } from "../src/app/missions";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe("daily missions", () => {
  it("picks the same three for a day, different ones on other days, never two win or pot goals", () => {
    const seen = new Set<string>();
    for (let d = 1; d <= 28; d++) {
      const day = `2026-12-${String(d).padStart(2, "0")}`;
      const a = missionsFor(day), b = missionsFor(day);
      expect(a.map(m => m.id)).toEqual(b.map(m => m.id));
      expect(a).toHaveLength(MISSIONS_A_DAY);
      expect(new Set(a.map(m => m.id)).size).toBe(MISSIONS_A_DAY);
      expect(a.filter(m => m.id.startsWith("win") || m.id === "matched" || m.id === "clean").length).toBeLessThanOrEqual(1);
      expect(a.filter(m => m.id.startsWith("pot")).length).toBeLessThanOrEqual(1);
      seen.add(a.map(m => m.id).join());
    }
    expect(seen.size).toBeGreaterThan(20);
  });

  it("counts towards today's, finishes them once, and pays the bonus once", () => {
    const day = "2026-12-09";
    const todays = missionsFor(day);
    // every kind of event, many times over: enough to finish anything
    const events = [
      ...Array.from({ length: 30 }, () => ({ kind: "pot" as const, n: 2 })),
      ...["Bank shot!", "Combination!", "Kick shot!"].flatMap(text => Array.from({ length: 3 }, () => ({ kind: "shout" as const, text }))),
      { kind: "run" as const, n: 6 }, { kind: "long" as const }, { kind: "long" as const }, { kind: "long" as const },
      ...["eight", "nine", "ten", "straight"].map(game => ({ kind: "win" as const, game, matched: true, clean: true })),
      { kind: "cleared" as const }, ...Array.from({ length: 10 }, () => ({ kind: "cut" as const })), { kind: "stars" as const, n: 3 },
    ];
    const first = countMissions(events, day);
    expect(first.done.map(m => m.id).sort()).toEqual(todays.map(m => m.id).sort());
    expect(first.all).toBe(true);
    const again = countMissions(events, day);
    expect(again.done).toEqual([]);
    expect(again.all).toBe(false);
    for (const m of todays) expect(progressOf(loadMissions(day), m)).toBe(m.target);
  });

  it("keeps partial progress through the day and starts again the next", () => {
    const day = "2026-12-09";
    const m = missionsFor(day).find(x => x.target > 1) ?? MISSIONS[0];
    const ev = MISSIONS.find(x => x.id === m.id)!;
    // one step of whatever it counts
    const one = [{ kind: "pot" as const, n: 1 }, { kind: "shout" as const, text: "Bank shot!" }, { kind: "long" as const }, { kind: "cut" as const }, { kind: "stars" as const, n: 1 }, { kind: "win" as const, game: "eight", matched: false, clean: false }]
      .find(e => ev.count(e) === 1)!;
    countMissions([one], day);
    expect(progressOf(loadMissions(day), m)).toBe(1);
    expect(loadMissions("2026-12-10").progress).toEqual({});
  });
});
