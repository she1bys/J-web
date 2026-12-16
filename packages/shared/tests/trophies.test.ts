import { beforeEach, describe, expect, it } from "vitest";
import { TROPHY_SETS, countUp, earnTrophies, earnTrophy, earnedTrophies, hasTrophy, nextTrophies, rarityName, rarityText, setCount, trophyCount, trophyCounts, trophyProgress, trophySet } from "../src/trophies";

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

describe("what to aim for next", () => {
  it("puts the trophies under way first, closest to done, and never the platinum", () => {
    setCount("chess", "wins", 6);
    setCount("pocket-stars", "rating", 1210);
    expect(trophyCount("chess", "wins")).toBe(6);
    const next = nextTrophies({ max: 3 });
    expect(next.slice(0, 2).map(t => t.def.id)).toEqual(["rated1400", "wins10"]);
    expect(next[2]!.progress).toBeNull();
    expect(next[0]!.have).toBe("1,210 of 1,400");
    expect(nextTrophies({ game: "chess", max: 50 }).some(t => t.def.tier === "platinum")).toBe(false);
  });

  it("leaves out a trophy once won", () => {
    setCount("chess", "wins", 6);
    earnTrophy("chess", "wins10", { popup: false });
    expect(nextTrophies({ game: "chess", max: 50 }).some(t => t.def.id === "wins10")).toBe(false);
  });

  it("says how rare a trophy is", () => {
    expect(rarityText(0.123)).toBe("12% of players");
    expect(rarityText(0.004)).toBe("under 1% of players");
    expect(rarityText(0.05)).toBe("5% of players");
    expect(rarityName(0.04)).toBe("Ultra rare");
    expect(rarityName(0.12)).toBe("Rare");
    expect(rarityName(0.5)).toBeNull();
  });
});
