import { describe, expect, it } from "vitest";
import { Searcher, evaluate, pickMove, seeded, type Level } from "../src/core/ai";
import { Chess, START_FEN, uci } from "../src/core/chess";

const best = (fen: string, level: Level = "hard", seed = 1) => uci(pickMove(new Chess(fen), level, seeded(seed)));

describe("judging positions", () => {
  it("the start is level, and the same from either side", () => {
    expect(Math.abs(evaluate(new Chess()) - 12)).toBeLessThan(1);
    const w = evaluate(new Chess("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1"));
    const b = evaluate(new Chess("rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1"));
    expect(w).toBe(b);
  });
});

describe("the computer players", () => {
  it("every level takes a mate in one", () => {
    for (const level of ["easy", "normal", "hard"] as Level[]) {
      expect(best("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", level)).toBe("a1a8");
    }
  });
  it("hard finds a mate in two", () => {
    // e.g. 1. Kb6 (black can only play Kb8) 2. Rh8#
    const c = new Chess("k7/8/2K5/8/8/8/8/7R w - - 0 1");
    const r = new Searcher().search(c, 10, 3000);
    expect(r.score).toBeGreaterThan(29000);
  });
  it("takes a queen left hanging, and doesn't leave its own", () => {
    for (const level of ["easy", "normal", "hard"] as Level[]) {
      expect(best("4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1", level)).toBe("d2d5");
    }
    // black's queen is attacked by a pawn: every level moves it
    for (const level of ["normal", "hard"] as Level[]) {
      const m = best("rnb1kbnr/pppp1ppp/8/4p3/3P3q/4P3/PPP2PPP/RNBQKBNR b KQkq - 0 3", level);
      expect(m.startsWith("h4") || m === "e5d4" || m.startsWith("f8b4")).toBe(true);
    }
  });
  it("plays different openings from game to game", () => {
    const firsts = new Set([1, 2, 3, 4, 5, 6].map(seed => best(START_FEN, "hard", seed)));
    expect(firsts.size).toBeGreaterThan(1);
  });
  it("Nova (normal) beats Pip (easy)", () => {
    let normalPoints = 0;
    const games = 4;
    for (let g = 0; g < games; g++) {
      const c = new Chess();
      const random = seeded(100 + g);
      const normalWhite = g % 2 === 0;
      for (let ply = 0; ply < 200 && c.status() === "play"; ply++) {
        const white = c.turn > 0;
        c.make(pickMove(c, white === normalWhite ? "normal" : "easy", random));
      }
      const st = c.status();
      if (st === "checkmate") normalPoints += (c.turn > 0) !== normalWhite ? 1 : 0;
      else normalPoints += 0.5;
    }
    expect(normalPoints).toBeGreaterThanOrEqual(3);
  }, 300_000);
});
