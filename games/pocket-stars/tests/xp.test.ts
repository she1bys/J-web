import { beforeEach, describe, expect, it } from "vitest";
import { addXp, levelOf, loadXp, stepFor, titleOf } from "../src/app/xp";

// (the tests run in Node: a stand-in for the browser's storage)
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage ??= {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
};

describe("levels", () => {
  it("starts at level 1 with 100 to go", () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, need: 100 });
  });
  it("each level takes 50 more than the last", () => {
    expect(stepFor(1)).toBe(100);
    expect(stepFor(2)).toBe(150);
    expect(levelOf(100)).toEqual({ level: 2, into: 0, need: 150 });
    expect(levelOf(249)).toEqual({ level: 2, into: 149, need: 150 });
    expect(levelOf(250).level).toBe(3);
  });
  it("names the levels", () => {
    expect(titleOf(1)).toBe("Rookie");
    expect(titleOf(4)).toBe("Rookie");
    expect(titleOf(5)).toBe("Regular");
    expect(titleOf(22)).toBe("Pro");
    expect(titleOf(99)).toBe("Legend");
  });
});

describe("keeping XP", () => {
  beforeEach(() => localStorage.clear());
  it("adds up and reports a level reached", () => {
    expect(addXp(60)).toEqual({ from: 1, to: 1, xp: 60 });
    expect(addXp(60)).toEqual({ from: 1, to: 2, xp: 120 });
    expect(loadXp()).toBe(120);
  });
  it("never goes down", () => {
    addXp(50);
    addXp(-30);
    expect(loadXp()).toBe(50);
  });
});
