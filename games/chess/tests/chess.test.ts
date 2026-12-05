import { describe, expect, it } from "vitest";
import { Chess, START_FEN, uci } from "../src/core/chess";

const play = (c: Chess, moves: string) => {
  for (const u of moves.split(" ").filter(Boolean)) {
    const m = c.parse(u);
    if (!m) throw new Error(`illegal ${u} in ${c.fen()}`);
    c.make(m);
  }
};

// Perft counts from the chess programming community's standard test positions.
describe("move generation (perft)", () => {
  it("start position", () => {
    const c = new Chess();
    expect([1, 2, 3, 4].map(d => c.perft(d))).toEqual([20, 400, 8902, 197281]);
    expect(c.fen()).toBe(START_FEN);
  });
  it("Kiwipete: castling, pins, en passant, promotions", () => {
    const c = new Chess("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
    expect([1, 2, 3].map(d => c.perft(d))).toEqual([48, 2039, 97862]);
  });
  it("position 3: en passant and discovered checks along the rank", () => {
    const c = new Chess("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1");
    expect([1, 2, 3, 4].map(d => c.perft(d))).toEqual([14, 191, 2812, 43238]);
  });
  it("position 4: promotions and castling under fire", () => {
    const c = new Chess("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1");
    expect([1, 2, 3].map(d => c.perft(d))).toEqual([6, 264, 9467]);
  });
  it("position 5", () => {
    const c = new Chess("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8");
    expect([1, 2, 3].map(d => c.perft(d))).toEqual([44, 1486, 62379]);
  });
  it("make and unmake leave the hash as it was, and it matches a fresh load", () => {
    const c = new Chess("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
    const h = [c.hashLo, c.hashHi];
    for (const m of c.legalMoves()) {
      c.make(m);
      const fresh = new Chess(c.fen());
      expect([c.hashLo, c.hashHi], uci(m)).toEqual([fresh.hashLo, fresh.hashHi]);
      c.unmake();
      expect([c.hashLo, c.hashHi]).toEqual(h);
    }
  });
});

describe("the end of the game", () => {
  it("fool's mate", () => {
    const c = new Chess();
    play(c, "f2f3 e7e5 g2g4");
    expect(c.san(c.parse("d8h4"))).toBe("Qh4#");
    play(c, "d8h4");
    expect(c.status()).toBe("checkmate");
  });
  it("stalemate", () => {
    expect(new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").status()).toBe("stalemate");
  });
  it("threefold repetition", () => {
    const c = new Chess();
    play(c, "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1");
    expect(c.status()).toBe("play");
    play(c, "f6g8");
    expect(c.repetitions()).toBe(3);
    expect(c.status()).toBe("repetition");
  });
  it("fifty moves", () => {
    expect(new Chess("8/8/8/4k3/8/8/4K3/R7 w - - 100 80").status()).toBe("fifty");
  });
  it("not enough to mate", () => {
    expect(new Chess("8/8/8/4k3/8/8/4K3/5N2 w - - 0 1").status()).toBe("material");
    expect(new Chess("8/8/2b5/4k3/8/8/4K3/5B2 w - - 0 1").status()).toBe("material"); // same-coloured bishops
    expect(new Chess("8/8/3b4/4k3/8/8/4K3/5B2 w - - 0 1").status()).toBe("play");
    expect(new Chess("8/8/8/4k3/8/8/4KP2/8 w - - 0 1").status()).toBe("play");
  });
});

describe("notation", () => {
  it("castles, captures, promotions and telling pieces apart", () => {
    const c = new Chess("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
    expect(c.san(c.parse("e1g1"))).toBe("O-O");
    expect(c.san(c.parse("e1c1"))).toBe("O-O-O");
    expect(c.san(c.parse("a1a8"))).toBe("Rxa8+");
    const d = new Chess("4k3/1P6/8/8/8/8/8/R4RK1 w - - 0 1");
    expect(d.san(d.parse("b7b8q"))).toBe("b8=Q+");
    expect(d.san(d.parse("a1d1"))).toBe("Rad1");
    const e = new Chess("4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1");
    expect(e.san(e.parse("e4d5"))).toBe("exd5");
  });
  it("en passant is only on offer when a pawn can take", () => {
    const c = new Chess();
    play(c, "e2e4");
    expect(c.fen()).toBe("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
    play(c, "d7d5 e4e5 f7f5");
    expect(c.ep).toBeGreaterThan(0);
    expect(c.san(c.parse("e5f6"))).toBe("exf6");
  });
});
