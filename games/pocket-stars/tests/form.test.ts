import { describe, expect, it } from "vitest";
import { FORM_KEEP, addForm, rateOf, streakText, type FormGame } from "../src/app/form";

const game = (won: boolean, shots: number, scoring: number, at = 0): FormGame =>
  ({ at, won, level: "normal", game: "eight", shots, scoring, potted: scoring });

describe("recent form", () => {
  it("keeps the last games, newest last", () => {
    let list: FormGame[] = [];
    for (let i = 0; i < FORM_KEEP + 3; i++) list = addForm(game(i % 2 === 0, 10, 4, i), list);
    expect(list).toHaveLength(FORM_KEEP);
    expect(list[0].at).toBe(3);
    expect(list[list.length - 1].at).toBe(FORM_KEEP + 2);
  });

  it("works out the potting rate over every shot, not as an average of games", () => {
    expect(rateOf([])).toBeNull();
    expect(rateOf([game(true, 0, 0)])).toBeNull();
    // 1 of 2 and 9 of 18: 10 of 20 shots
    expect(rateOf([game(true, 2, 1), game(false, 18, 9)])).toBe(50);
    expect(rateOf([game(true, 3, 1)])).toBe(33);
  });

  it("writes the last few results as W and L", () => {
    const list = [game(true, 1, 1), game(false, 1, 0), game(true, 1, 1), game(true, 1, 1), game(false, 1, 0), game(false, 1, 0)];
    expect(streakText(list)).toBe("L W W L L");
    expect(streakText(list, 2)).toBe("L L");
  });
});
