import { describe, expect, it } from "vitest";
import { EMOJIS, PHRASES, cpuReplies, cpuSays } from "../src/app/chat";

const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };

describe("quick chat", () => {
  it("offers a full grid of faces and a list of lines, no repeats", () => {
    expect(EMOJIS.length % 4).toBe(0);
    expect(new Set(EMOJIS).size).toBe(EMOJIS.length);
    expect(new Set(PHRASES).size).toBe(PHRASES.length);
  });

  it("the computer always says something when a game ends, and sometimes nothing otherwise", () => {
    for (const level of ["easy", "normal", "hard"] as const) {
      expect(cpuSays(level, "itWon", seq(0.99, 0))).not.toBeNull();
      expect(cpuSays(level, "youWon", seq(0.99, 0))).not.toBeNull();
      expect(cpuSays(level, "youFouled", seq(0.99))).toBeNull();
      expect(cpuSays(level, "itFouled", seq(0, 0))).not.toBeNull();
    }
  });

  it("answers in kind", () => {
    expect(cpuReplies("normal", { text: "Good luck!" }, seq(0, 0))).toEqual({ text: "You too!" });
    expect(cpuReplies("normal", { emoji: "👍" }, seq(0, 0))?.emoji).toBeTruthy();
    expect(cpuReplies("hard", { text: "Good luck!" }, seq(0.99))).toBeNull();
  });
});
