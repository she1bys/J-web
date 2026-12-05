/**
 * The rules of chess: the board, legal moves, check, mate and every draw.
 *
 * Squares are 0…63, a1 = 0, b1 = 1 … h8 = 63 (sq = rank * 8 + file). Pieces are small numbers,
 * positive for white and negative for black. A move is one number: from | to << 6 | promotion
 * piece << 12 | flags << 16. Moves are made and taken back in place (make / unmake), so the
 * computer player can search millions of positions without making garbage.
 */

export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export type Color = 1 | -1;
export const WHITE: Color = 1, BLACK: Color = -1;

export const CAPTURE = 1, EN_PASSANT = 2, CASTLE = 4, DOUBLE = 8;

export const fromSq = (m: number): number => m & 63;
export const toSq = (m: number): number => (m >> 6) & 63;
export const promoOf = (m: number): number => (m >> 12) & 7;
export const flagsOf = (m: number): number => m >> 16;
const encode = (from: number, to: number, promo: number, flags: number): number => from | (to << 6) | (promo << 12) | (flags << 16);

export const fileOf = (sq: number): number => sq & 7;
export const rankOf = (sq: number): number => sq >> 3;
export const sqName = (sq: number): string => "abcdefgh"[sq & 7] + (rankOf(sq) + 1);
export const sqFrom = (name: string): number => {
  const f = name.charCodeAt(0) - 97, r = name.charCodeAt(1) - 49;
  return f >= 0 && f < 8 && r >= 0 && r < 8 && name.length === 2 ? r * 8 + f : -1;
};

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Why a game is over, or "play" while it goes on. */
export type Status = "play" | "checkmate" | "stalemate" | "fifty" | "repetition" | "material";

// ————— tables worked out once —————

const KNIGHT_JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
/** The eight directions: the first four along files and ranks (rook), the last four diagonal (bishop). */
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];

function targets(steps: number[][]): number[][] {
  const out: number[][] = [];
  for (let sq = 0; sq < 64; sq++) {
    const list: number[] = [];
    for (const [df, dr] of steps) {
      const f = fileOf(sq) + df, r = rankOf(sq) + dr;
      if (f >= 0 && f < 8 && r >= 0 && r < 8) list.push(r * 8 + f);
    }
    out.push(list);
  }
  return out;
}
const KNIGHT_TO = targets(KNIGHT_JUMPS);
const KING_TO = targets(KING_STEPS);
/** RAYS[sq][d]: the squares from sq outwards in direction d, nearest first. */
const RAYS: number[][][] = [];
for (let sq = 0; sq < 64; sq++) {
  RAYS.push(DIRS.map(([df, dr]) => {
    const ray: number[] = [];
    for (let f = fileOf(sq) + df, r = rankOf(sq) + dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) ray.push(r * 8 + f);
    return ray;
  }));
}

/** The castling rights a move from or to a square keeps (WK 1, WQ 2, BK 4, BQ 8). */
const CASTLE_KEEP = new Int8Array(64).fill(15);
CASTLE_KEEP[0] = 15 & ~2; CASTLE_KEEP[7] = 15 & ~1; CASTLE_KEEP[4] = 15 & ~3;
CASTLE_KEEP[56] = 15 & ~8; CASTLE_KEEP[63] = 15 & ~4; CASTLE_KEEP[60] = 15 & ~12;

// Zobrist keys: two 32-bit halves, from a fixed seed so every device agrees.
let seed = 0x9e3779b9;
const rand32 = (): number => {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
  return seed | 0;
};
const Z_PIECE_LO = new Int32Array(12 * 64), Z_PIECE_HI = new Int32Array(12 * 64);
for (let i = 0; i < 12 * 64; i++) { Z_PIECE_LO[i] = rand32(); Z_PIECE_HI[i] = rand32(); }
const Z_CASTLE_LO = new Int32Array(16), Z_CASTLE_HI = new Int32Array(16);
for (let i = 0; i < 16; i++) { Z_CASTLE_LO[i] = rand32(); Z_CASTLE_HI[i] = rand32(); }
const Z_EP_LO = new Int32Array(8), Z_EP_HI = new Int32Array(8);
for (let i = 0; i < 8; i++) { Z_EP_LO[i] = rand32(); Z_EP_HI[i] = rand32(); }
const Z_SIDE_LO = rand32(), Z_SIDE_HI = rand32();
const zIndex = (p: number, sq: number): number => ((p > 0 ? p - 1 : 5 - p) << 6) | sq;

const PIECE_CHARS = " pnbrqk";
const MAX_PLY = 2048;

export class Chess {
  readonly board = new Int8Array(64);
  turn: Color = WHITE;
  /** Castling rights: white king side 1, queen side 2, black king side 4, queen side 8. */
  castling = 0;
  /** The square a pawn can capture onto en passant, or −1. */
  ep = -1;
  halfmove = 0;
  fullmove = 1;
  /** Where the kings are: [white, black]. */
  readonly kings = [4, 60];
  hashLo = 0;
  hashHi = 0;

  // what each made move needs to be taken back, and the position before it
  private ply = 0;
  private readonly uMove = new Int32Array(MAX_PLY);
  private readonly uCaptured = new Int8Array(MAX_PLY);
  private readonly uCastling = new Int8Array(MAX_PLY);
  private readonly uEp = new Int8Array(MAX_PLY);
  private readonly uHalf = new Int32Array(MAX_PLY);
  private readonly uLo = new Int32Array(MAX_PLY);
  private readonly uHi = new Int32Array(MAX_PLY);

  constructor(fen = START_FEN) {
    this.load(fen);
  }

  /** Set up a position from FEN. Throws on nonsense. */
  load(fen: string): void {
    const parts = fen.trim().split(/\s+/);
    const rows = parts[0]?.split("/") ?? [];
    if (rows.length !== 8) throw new Error("Bad FEN: needs 8 ranks");
    this.board.fill(0);
    let kings = 0;
    for (let i = 0; i < 8; i++) {
      let f = 0;
      const r = 7 - i;
      for (const ch of rows[i]) {
        if (ch >= "1" && ch <= "8") { f += +ch; continue; }
        const t = PIECE_CHARS.indexOf(ch.toLowerCase());
        if (t <= 0 || f > 7) throw new Error(`Bad FEN: '${ch}'`);
        const p = ch === ch.toUpperCase() ? t : -t;
        this.board[r * 8 + f] = p;
        if (t === KING) { this.kings[p > 0 ? 0 : 1] = r * 8 + f; kings++; }
        f++;
      }
      if (f !== 8) throw new Error("Bad FEN: rank length");
    }
    if (kings !== 2) throw new Error("Bad FEN: needs two kings");
    this.turn = parts[1] === "b" ? BLACK : WHITE;
    const c = parts[2] ?? "-";
    this.castling = (c.includes("K") ? 1 : 0) | (c.includes("Q") ? 2 : 0) | (c.includes("k") ? 4 : 0) | (c.includes("q") ? 8 : 0);
    // rights only where the king and rook still stand
    if (this.board[4] !== KING || this.board[7] !== ROOK) this.castling &= ~1;
    if (this.board[4] !== KING || this.board[0] !== ROOK) this.castling &= ~2;
    if (this.board[60] !== -KING || this.board[63] !== -ROOK) this.castling &= ~4;
    if (this.board[60] !== -KING || this.board[56] !== -ROOK) this.castling &= ~8;
    this.ep = parts[3] && parts[3] !== "-" ? sqFrom(parts[3]) : -1;
    if (this.ep >= 0 && !this.epPossible(this.ep)) this.ep = -1;
    this.halfmove = parts[4] ? Math.max(0, parseInt(parts[4], 10) || 0) : 0;
    this.fullmove = parts[5] ? Math.max(1, parseInt(parts[5], 10) || 1) : 1;
    this.ply = 0;
    this.rehash();
  }

  fen(): string {
    const rows: string[] = [];
    for (let r = 7; r >= 0; r--) {
      let row = "", empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 8 + f];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        const ch = PIECE_CHARS[Math.abs(p)];
        row += p > 0 ? ch.toUpperCase() : ch;
      }
      rows.push(row + (empty || ""));
    }
    const c = (this.castling & 1 ? "K" : "") + (this.castling & 2 ? "Q" : "") + (this.castling & 4 ? "k" : "") + (this.castling & 8 ? "q" : "");
    return `${rows.join("/")} ${this.turn > 0 ? "w" : "b"} ${c || "-"} ${this.ep >= 0 ? sqName(this.ep) : "-"} ${this.halfmove} ${this.fullmove}`;
  }

  private rehash(): void {
    let lo = 0, hi = 0;
    for (let sq = 0; sq < 64; sq++) {
      const p = this.board[sq];
      if (p) { lo ^= Z_PIECE_LO[zIndex(p, sq)]; hi ^= Z_PIECE_HI[zIndex(p, sq)]; }
    }
    lo ^= Z_CASTLE_LO[this.castling]; hi ^= Z_CASTLE_HI[this.castling];
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    if (this.turn < 0) { lo ^= Z_SIDE_LO; hi ^= Z_SIDE_HI; }
    this.hashLo = lo; this.hashHi = hi;
  }

  /** Whether a pawn of the side to move stands next to where an en passant capture would land. */
  private epPossible(ep: number): boolean {
    const pawn = PAWN * this.turn;
    const from = ep - 8 * this.turn; // the square the pushed pawn is on
    const f = fileOf(from);
    return (f > 0 && this.board[from - 1] === pawn) || (f < 7 && this.board[from + 1] === pawn);
  }

  /** Is the square attacked by the given side? */
  attacked(sq: number, by: Color): boolean {
    const b = this.board, f = fileOf(sq);
    if (by > 0) {
      if (f < 7 && sq >= 7 && b[sq - 7] === PAWN) return true;
      if (f > 0 && sq >= 9 && b[sq - 9] === PAWN) return true;
    } else {
      if (f > 0 && sq + 7 < 64 && b[sq + 7] === -PAWN) return true;
      if (f < 7 && sq + 9 < 64 && b[sq + 9] === -PAWN) return true;
    }
    const knight = KNIGHT * by, king = KING * by;
    for (const t of KNIGHT_TO[sq]) if (b[t] === knight) return true;
    for (const t of KING_TO[sq]) if (b[t] === king) return true;
    const rook = ROOK * by, bishop = BISHOP * by, queen = QUEEN * by;
    const rays = RAYS[sq];
    for (let d = 0; d < 8; d++) {
      const ray = rays[d];
      for (let i = 0; i < ray.length; i++) {
        const p = b[ray[i]];
        if (!p) continue;
        if (p === queen || p === (d < 4 ? rook : bishop)) return true;
        break;
      }
    }
    return false;
  }

  inCheck(side: Color = this.turn): boolean {
    return this.attacked(this.kings[side > 0 ? 0 : 1], -side as Color);
  }

  /**
   * Every move the side to move could make, before checking it doesn't leave its own king in
   * check (make() does that). With `noisy`, only captures and promotions (for the quiet search).
   */
  generate(out: number[], noisy = false): number[] {
    const b = this.board, us = this.turn;
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq] * us;
      if (p <= 0) continue;
      if (p === PAWN) this.pawnMoves(sq, out, noisy);
      else if (p === KNIGHT || p === KING) {
        for (const t of (p === KNIGHT ? KNIGHT_TO : KING_TO)[sq]) {
          const q = b[t] * us;
          if (q > 0) continue;
          if (q < 0) out.push(encode(sq, t, 0, CAPTURE));
          else if (!noisy) out.push(encode(sq, t, 0, 0));
        }
      } else {
        const rays = RAYS[sq];
        const d0 = p === BISHOP ? 4 : 0, d1 = p === ROOK ? 4 : 8;
        for (let d = d0; d < d1; d++) {
          const ray = rays[d];
          for (let i = 0; i < ray.length; i++) {
            const t = ray[i], q = b[t] * us;
            if (q > 0) break;
            if (q < 0) { out.push(encode(sq, t, 0, CAPTURE)); break; }
            if (!noisy) out.push(encode(sq, t, 0, 0));
          }
        }
      }
    }
    if (!noisy) this.castleMoves(out);
    return out;
  }

  private pawnMoves(sq: number, out: number[], noisy: boolean): void {
    const b = this.board, us = this.turn;
    const step = 8 * us, r = rankOf(sq), f = fileOf(sq);
    const last = us > 0 ? 6 : 1; // the rank a pawn promotes from
    const start = us > 0 ? 1 : 6;
    const promote = (to: number, flags: number) => {
      out.push(encode(sq, to, QUEEN, flags));
      if (!noisy) { out.push(encode(sq, to, KNIGHT, flags), encode(sq, to, ROOK, flags), encode(sq, to, BISHOP, flags)); }
    };
    const one = sq + step;
    if (!b[one]) {
      if (r === last) promote(one, 0);
      else if (!noisy) {
        out.push(encode(sq, one, 0, 0));
        if (r === start && !b[one + step]) out.push(encode(sq, one + step, 0, DOUBLE));
      }
    }
    for (const df of [-1, 1]) {
      if (f + df < 0 || f + df > 7) continue;
      const t = one + df;
      if (b[t] * us < 0) {
        if (r === last) promote(t, CAPTURE);
        else out.push(encode(sq, t, 0, CAPTURE));
      } else if (t === this.ep) out.push(encode(sq, t, 0, CAPTURE | EN_PASSANT));
    }
  }

  private castleMoves(out: number[]): void {
    const b = this.board;
    if (this.turn > 0) {
      if (this.castling & 1 && !b[5] && !b[6] && !this.attacked(4, BLACK) && !this.attacked(5, BLACK) && !this.attacked(6, BLACK)) out.push(encode(4, 6, 0, CASTLE));
      if (this.castling & 2 && !b[3] && !b[2] && !b[1] && !this.attacked(4, BLACK) && !this.attacked(3, BLACK) && !this.attacked(2, BLACK)) out.push(encode(4, 2, 0, CASTLE));
    } else {
      if (this.castling & 4 && !b[61] && !b[62] && !this.attacked(60, WHITE) && !this.attacked(61, WHITE) && !this.attacked(62, WHITE)) out.push(encode(60, 62, 0, CASTLE));
      if (this.castling & 8 && !b[59] && !b[58] && !b[57] && !this.attacked(60, WHITE) && !this.attacked(59, WHITE) && !this.attacked(58, WHITE)) out.push(encode(60, 58, 0, CASTLE));
    }
  }

  private put(sq: number, p: number): void {
    const old = this.board[sq];
    if (old) { this.hashLo ^= Z_PIECE_LO[zIndex(old, sq)]; this.hashHi ^= Z_PIECE_HI[zIndex(old, sq)]; }
    this.board[sq] = p;
    if (p) { this.hashLo ^= Z_PIECE_LO[zIndex(p, sq)]; this.hashHi ^= Z_PIECE_HI[zIndex(p, sq)]; }
  }

  /** Make a move. If it would leave the mover's king in check it is taken back and false returned. */
  make(m: number): boolean {
    const from = fromSq(m), to = toSq(m), promo = promoOf(m), flags = flagsOf(m);
    const b = this.board, us = this.turn;
    const piece = b[from];
    const n = this.ply++;
    this.uMove[n] = m;
    this.uCastling[n] = this.castling;
    this.uEp[n] = this.ep;
    this.uHalf[n] = this.halfmove;
    this.uLo[n] = this.hashLo;
    this.uHi[n] = this.hashHi;

    let captured = b[to];
    if (flags & EN_PASSANT) {
      const cap = to - 8 * us;
      captured = b[cap];
      this.put(cap, 0);
    }
    this.uCaptured[n] = captured;
    this.put(to, promo ? promo * us : piece);
    this.put(from, 0);
    if (flags & CASTLE) {
      if (to === 6) { this.put(5, ROOK); this.put(7, 0); }
      else if (to === 2) { this.put(3, ROOK); this.put(0, 0); }
      else if (to === 62) { this.put(61, -ROOK); this.put(63, 0); }
      else { this.put(59, -ROOK); this.put(56, 0); }
    }
    if (piece * us === KING) this.kings[us > 0 ? 0 : 1] = to;

    this.hashLo ^= Z_CASTLE_LO[this.castling]; this.hashHi ^= Z_CASTLE_HI[this.castling];
    this.castling &= CASTLE_KEEP[from] & CASTLE_KEEP[to];
    this.hashLo ^= Z_CASTLE_LO[this.castling]; this.hashHi ^= Z_CASTLE_HI[this.castling];
    if (this.ep >= 0) { this.hashLo ^= Z_EP_LO[this.ep & 7]; this.hashHi ^= Z_EP_HI[this.ep & 7]; }
    this.halfmove = piece * us === PAWN || captured ? 0 : this.halfmove + 1;
    if (us < 0) this.fullmove++;
    this.turn = -us as Color;
    this.hashLo ^= Z_SIDE_LO; this.hashHi ^= Z_SIDE_HI;
    this.ep = -1;
    if (flags & DOUBLE) {
      const ep = (from + to) >> 1;
      // only when a pawn can actually take it: otherwise the position is the same as without
      if (this.epPossible(ep)) {
        this.ep = ep;
        this.hashLo ^= Z_EP_LO[ep & 7]; this.hashHi ^= Z_EP_HI[ep & 7];
      }
    }
    if (this.attacked(this.kings[us > 0 ? 0 : 1], this.turn)) {
      this.unmake();
      return false;
    }
    return true;
  }

  /** Take back the last move made. */
  unmake(): void {
    const n = --this.ply;
    const m = this.uMove[n];
    const from = fromSq(m), to = toSq(m), promo = promoOf(m), flags = flagsOf(m);
    const b = this.board;
    const us = -this.turn as Color;
    this.turn = us;
    const moved = b[to];
    b[from] = promo ? PAWN * us : moved;
    b[to] = 0;
    const captured = this.uCaptured[n];
    if (flags & EN_PASSANT) b[to - 8 * us] = captured;
    else b[to] = captured;
    if (flags & CASTLE) {
      if (to === 6) { b[7] = ROOK; b[5] = 0; }
      else if (to === 2) { b[0] = ROOK; b[3] = 0; }
      else if (to === 62) { b[63] = -ROOK; b[61] = 0; }
      else { b[56] = -ROOK; b[59] = 0; }
    }
    if (b[from] * us === KING) this.kings[us > 0 ? 0 : 1] = from;
    this.castling = this.uCastling[n];
    this.ep = this.uEp[n];
    this.halfmove = this.uHalf[n];
    if (us < 0) this.fullmove--;
    this.hashLo = this.uLo[n];
    this.hashHi = this.uHi[n];
  }

  /** A "pass" for the search's null-move test: the other side moves again. */
  makeNull(): void {
    const n = this.ply++;
    this.uMove[n] = 0;
    this.uEp[n] = this.ep;
    this.uLo[n] = this.hashLo;
    this.uHi[n] = this.hashHi;
    this.uHalf[n] = this.halfmove;
    if (this.ep >= 0) { this.hashLo ^= Z_EP_LO[this.ep & 7]; this.hashHi ^= Z_EP_HI[this.ep & 7]; }
    this.ep = -1;
    this.turn = -this.turn as Color;
    this.hashLo ^= Z_SIDE_LO; this.hashHi ^= Z_SIDE_HI;
  }

  unmakeNull(): void {
    const n = --this.ply;
    this.ep = this.uEp[n];
    this.hashLo = this.uLo[n];
    this.hashHi = this.uHi[n];
    this.halfmove = this.uHalf[n];
    this.turn = -this.turn as Color;
  }

  /** The moves made so far (since load), oldest first. */
  get history(): number[] {
    return Array.from(this.uMove.subarray(0, this.ply));
  }

  get plies(): number {
    return this.ply;
  }

  lastMove(): number {
    return this.ply ? this.uMove[this.ply - 1] : 0;
  }

  /** The piece taken by the last move (0 if none). */
  lastCaptured(): number {
    return this.ply ? this.uCaptured[this.ply - 1] : 0;
  }

  legalMoves(): number[] {
    const out: number[] = [];
    for (const m of this.generate([])) {
      if (this.make(m)) { this.unmake(); out.push(m); }
    }
    return out;
  }

  hasLegalMove(): boolean {
    for (const m of this.generate([])) {
      if (this.make(m)) { this.unmake(); return true; }
    }
    return false;
  }

  /** How many times the current position has stood on the board (this time included). */
  repetitions(): number {
    let count = 1;
    // positions can only repeat since the last capture or pawn move; same side to move: every 2 plies
    const stop = Math.max(0, this.ply - this.halfmove);
    for (let i = this.ply - 2; i >= stop; i -= 2) {
      if (this.uLo[i] === this.hashLo && this.uHi[i] === this.hashHi) count++;
    }
    return count;
  }

  /** Has the current position appeared before (since the last irreversible move)? For the search. */
  repeated(): boolean {
    const stop = Math.max(0, this.ply - this.halfmove);
    for (let i = this.ply - 4; i >= stop; i -= 2) {
      if (this.uLo[i] === this.hashLo && this.uHi[i] === this.hashHi) return true;
    }
    return false;
  }

  /** Neither side has enough left to ever mate. */
  insufficientMaterial(): boolean {
    let minors = 0;
    const bishops: number[] = [];
    for (let sq = 0; sq < 64; sq++) {
      const t = Math.abs(this.board[sq]);
      if (!t || t === KING) continue;
      if (t === PAWN || t === ROOK || t === QUEEN) return false;
      minors++;
      if (t === BISHOP) bishops.push((fileOf(sq) + rankOf(sq)) & 1);
    }
    if (minors <= 1) return true;
    // only bishops, all on the same colour of square
    return bishops.length === minors && bishops.every(c => c === bishops[0]);
  }

  status(): Status {
    if (!this.hasLegalMove()) return this.inCheck() ? "checkmate" : "stalemate";
    if (this.insufficientMaterial()) return "material";
    if (this.halfmove >= 100) return "fifty";
    if (this.repetitions() >= 3) return "repetition";
    return "play";
  }

  /** The move in standard notation (Nf3, exd5, O-O, e8=Q+, Qxf7#), for a legal move in this position. */
  san(m: number): string {
    const from = fromSq(m), to = toSq(m), promo = promoOf(m), flags = flagsOf(m);
    const type = Math.abs(this.board[from]);
    let s: string;
    if (flags & CASTLE) s = fileOf(to) === 6 ? "O-O" : "O-O-O";
    else {
      const cap = flags & CAPTURE;
      if (type === PAWN) {
        s = (cap ? "abcdefgh"[fileOf(from)] + "x" : "") + sqName(to);
        if (promo) s += "=" + PIECE_CHARS[promo].toUpperCase();
      } else {
        s = PIECE_CHARS[type].toUpperCase();
        // tell apart two of the same piece that could both go there
        const rivals = this.legalMoves().filter(o => o !== m && toSq(o) === to && Math.abs(this.board[fromSq(o)]) === type).map(fromSq);
        if (rivals.length) {
          const sameFile = rivals.some(r => fileOf(r) === fileOf(from));
          const sameRank = rivals.some(r => rankOf(r) === rankOf(from));
          if (!sameFile) s += "abcdefgh"[fileOf(from)];
          else if (!sameRank) s += rankOf(from) + 1;
          else s += sqName(from);
        }
        s += (cap ? "x" : "") + sqName(to);
      }
    }
    if (this.make(m)) {
      if (this.inCheck()) s += this.hasLegalMove() ? "+" : "#";
      this.unmake();
    }
    return s;
  }

  /** Find a legal move from its long form ("e2e4", "e7e8q"), or 0. */
  parse(uci: string): number {
    const from = sqFrom(uci.slice(0, 2)), to = sqFrom(uci.slice(2, 4));
    const promo = uci.length > 4 ? PIECE_CHARS.indexOf(uci[4].toLowerCase()) : 0;
    return this.legalMoves().find(m => fromSq(m) === from && toSq(m) === to && promoOf(m) === (promo > 0 ? promo : 0)) ?? 0;
  }

  /** Count the leaf positions a given number of moves deep (for testing the move generator). */
  perft(depth: number): number {
    if (depth === 0) return 1;
    let n = 0;
    for (const m of this.generate([])) {
      if (!this.make(m)) continue;
      n += this.perft(depth - 1);
      this.unmake();
    }
    return n;
  }
}

/** A move in long form: e2e4, e7e8q. */
export function uci(m: number): string {
  const p = promoOf(m);
  return sqName(fromSq(m)) + sqName(toSq(m)) + (p ? PIECE_CHARS[p] : "");
}

/** The piece's letter for a piece type (P N B R Q K). */
export const pieceLetter = (type: number): string => PIECE_CHARS[type].toUpperCase();
