import { describe, expect, it } from "vitest";
import { KILLER_LIVES, alive, killerShot, newKiller, winnerOf } from "../src/core/killer";

describe("killer", () => {
  it("starts everyone on three lives, player 1 to break", () => {
    const k = newKiller(["Ann", "Bo", "Cy"]);
    expect(k.lives).toEqual([KILLER_LIVES, KILLER_LIVES, KILLER_LIVES]);
    expect(k.turn).toBe(0);
    expect(winnerOf(k)).toBeNull();
  });

  it("a pot is safe, a miss or a foul costs a life; the turn always moves on", () => {
    let k = newKiller(["Ann", "Bo"]);
    let r = killerShot(k, true, false);
    expect(r.lost).toBe(false);
    expect(r.next.lives).toEqual([3, 3]);
    expect(r.next.turn).toBe(1);
    r = killerShot(r.next, false, false);
    expect(r.next.lives).toEqual([3, 2]);
    expect(r.next.turn).toBe(0);
    // potting on a foul doesn't save you
    r = killerShot(r.next, true, true);
    expect(r.lost).toBe(true);
    expect(r.next.lives).toEqual([2, 2]);
    k = r.next;
    expect(k.turn).toBe(1);
  });

  it("the out are skipped, and the last one left wins", () => {
    let k = { ...newKiller(["Ann", "Bo", "Cy"]), lives: [1, 3, 1], turn: 0 };
    let r = killerShot(k, false, false);
    expect(r.out).toBe(true);
    expect(r.next.turn).toBe(1);
    expect(alive(r.next)).toEqual([1, 2]);
    r = killerShot(r.next, true, false); // Bo safe
    expect(r.next.turn).toBe(2);
    r = killerShot(r.next, false, false); // Cy out
    expect(r.out).toBe(true);
    expect(winnerOf(r.next)).toBe(1);
    k = r.next;
    expect(alive(k)).toEqual([1]);
  });
});
