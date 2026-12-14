import { beforeEach, describe, expect, it } from "vitest";
import { TROPHY_SETS, countUp, earnTrophies, earnTrophy, earnedTrophies, hasTrophy, trophyCounts, trophyProgress, trophySet } from "../src/trophies";

beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe("trophies", () => {
  it("every game's set has unique ids, real metals and one platinum, last", () => {
    for (const s of TROPHY_SETS) {
      const ids = s.trophies.map(t => t.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(s.trophies.filter(t => t.tier === "platinum").map(t => t.id)).toEqual(["platinum"]);
      expect(s.trophies.at(-1)!.tier).toBe("platinum");
      for (const t of s.trophies) expect(t.name.length && t.text.length).toBeTruthy();
      expect(s.trophies.some(t => t.tier === "gold")).toBe(true);
    }
  });

  it("earns each once, and ignores ids it doesn't know", () => {
    expect(earnTrophy("chess", "beat-pip", { popup: false }).map(t => t.id)).toEqual(["beat-pip"]);
    expect(earnTrophy("chess", "beat-pip", { popup: false })).toEqual([]);
    expect(earnTrophy("chess", "nope", { popup: false })).toEqual([]);
    expect(earnTrophy("chess", "platinum", { popup: false })).toEqual([]);
    expect(hasTrophy("chess", "beat-pip")).toBe(true);
    expect(trophyCounts()).toEqual({ platinum: 0, gold: 0, silver: 0, bronze: 1 });
    expect(trophyProgress("chess").earned).toBe(1);
  });

  it("gives the platinum with the last of the others", () => {
    const set = trophySet("kickoff")!;
    const rest = set.trophies.filter(t => t.tier !== "platinum").map(t => t.id);
    earnTrophies("kickoff", rest.slice(0, -1), { popup: false });
    expect(hasTrophy("kickoff", "platinum")).toBe(false);
    const won = earnTrophies("kickoff", rest.slice(-1), { popup: false });
    expect(won.map(t => t.id)).toEqual([rest.at(-1), "platinum"]);
    expect(trophyProgress("kickoff")).toEqual({ earned: set.trophies.length, total: set.trophies.length, share: 1 });
    expect(earnedTrophies("kickoff")).toHaveLength(set.trophies.length);
  });

  it("keeps running totals", () => {
    expect(countUp("kickoff", "wins")).toBe(1);
    expect(countUp("kickoff", "wins", 2)).toBe(3);
  });
});
