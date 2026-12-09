import { describe, expect, it } from "vitest";
import { champion, decide, newParty, nextMatch, pairing } from "../src/core/party";

describe("the party cup", () => {
  it("plays both semifinals, then the winners meet in the final", () => {
    let p = newParty(["Ana", "Ben", "Cai", "Dee"]);
    expect(nextMatch(p)).toBe(0);
    expect(pairing(p, 0)).toEqual([0, 1]);
    expect(pairing(p, 2)).toBeNull();
    p = decide(p, 0, 1); // Ben
    expect(nextMatch(p)).toBe(1);
    expect(pairing(p, 1)).toEqual([2, 3]);
    p = decide(p, 1, 0); // Cai
    expect(nextMatch(p)).toBe(2);
    expect(pairing(p, 2)).toEqual([1, 2]);
    expect(champion(p)).toBeNull();
    p = decide(p, 2, 1);
    expect(champion(p)).toBe(2);
    expect(p.players[champion(p)!]).toBe("Cai");
    expect(nextMatch(p)).toBeNull();
  });

  it("a match can't be decided twice, nor the final before its players are known", () => {
    const p = newParty(["A", "B", "C", "D"]);
    expect(decide(p, 2, 0)).toBe(p);
    const q = decide(p, 0, 0);
    expect(decide(q, 0, 1)).toBe(q);
    expect(p.winners).toEqual([null, null, null]); // the original is left as it was
  });
});
