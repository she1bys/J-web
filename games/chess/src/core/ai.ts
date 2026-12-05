import { BISHOP, CAPTURE, Chess, KING, KNIGHT, PAWN, QUEEN, ROOK, fileOf, flagsOf, fromSq, promoOf, rankOf, toSq, uci } from "./chess";

/**
 * The computer players. One search for all three: alpha-beta with iterative deepening, a
 * transposition table, a quiet search through captures, null moves, killer and history move
 * ordering and late-move reductions. The levels differ in how deep and long they look, and in
 * how much they let their judgement wander when choosing between moves.
 */

export type Level = "easy" | "normal" | "hard";

const LEVELS: Record<Level, { depth: number; ms: number; noise: number }> = {
  // Pip looks one move ahead (and through the captures that follow) and often picks a move it likes less
  easy: { depth: 1, ms: 300, noise: 140 },
  // Nova looks three moves ahead with a little wobble
  normal: { depth: 3, ms: 600, noise: 22 },
  // Orion thinks as deep as a second and a half allows
  hard: { depth: 40, ms: 1500, noise: 0 },
};

export const MATE = 30000;
const INF = 32000;

// ————— judging a position —————

const VALUE = [0, 100, 320, 330, 500, 900, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0]; // how much each piece counts towards "middlegame"

// Square tables, from white's side, rank 8 at the top as you'd look at a board.
// prettier-ignore
const PST_MG: number[][] = [
  [],
  [ // pawn
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 22, 22, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -22, -22, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0],
  [ // knight
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50],
  [ // bishop
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -12, -10, -10, -12, -10, -20],
  [ // rook
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 3, 0, 0],
  [ // queen
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20],
  [ // king, middlegame: tucked away behind its pawns
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, -5, -5, -5, -5, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20],
];
// prettier-ignore
const KING_EG = [ // king, endgame: out into the middle
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50];
/** Extra for a pawn with no enemy pawn ahead of it, by how far it has come. */
const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];

/** The table entry for a piece of either colour on a square. */
const pst = (table: number[], sq: number, white: boolean): number => table[white ? (7 - rankOf(sq)) * 8 + fileOf(sq) : sq];

/** How good the position is for the side to move, in hundredths of a pawn. */
export function evaluate(c: Chess): number {
  const b = c.board;
  let mg = 0, eg = 0, phase = 0;
  let wb = 0, bb = 0;
  // the furthest-back pawn of each colour on each file, for passed pawns
  const wMin = [8, 8, 8, 8, 8, 8, 8, 8], bMax = [-1, -1, -1, -1, -1, -1, -1, -1];
  const wPawns = [0, 0, 0, 0, 0, 0, 0, 0], bPawns = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (p === PAWN) { wPawns[fileOf(sq)]++; wMin[fileOf(sq)] = Math.min(wMin[fileOf(sq)], rankOf(sq)); }
    else if (p === -PAWN) { bPawns[fileOf(sq)]++; bMax[fileOf(sq)] = Math.max(bMax[fileOf(sq)], rankOf(sq)); }
  }
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p) continue;
    const t = p > 0 ? p : -p, white = p > 0, s = white ? 1 : -1;
    phase += PHASE[t];
    if (t === KING) {
      mg += s * pst(PST_MG[KING], sq, white);
      eg += s * pst(KING_EG, sq, white);
      continue;
    }
    const v = VALUE[t] + pst(PST_MG[t], sq, white);
    mg += s * v;
    eg += s * (t === PAWN ? VALUE[t] + 10 : VALUE[t]);
    if (t === BISHOP) white ? wb++ : bb++;
    if (t === PAWN) {
      const f = fileOf(sq), r = rankOf(sq);
      if (white) {
        let passed = true;
        for (let df = -1; df <= 1 && passed; df++) if (f + df >= 0 && f + df < 8 && bMax[f + df] > r) passed = false;
        if (passed) { mg += PASSED[r] / 2; eg += PASSED[r]; }
        if (wPawns[f] > 1) { mg -= 8; eg -= 12; }
        if ((f === 0 || !wPawns[f - 1]) && (f === 7 || !wPawns[f + 1])) { mg -= 10; eg -= 10; }
      } else {
        let passed = true;
        for (let df = -1; df <= 1 && passed; df++) if (f + df >= 0 && f + df < 8 && wMin[f + df] < r) passed = false;
        if (passed) { mg -= PASSED[7 - r] / 2; eg -= PASSED[7 - r]; }
        if (bPawns[f] > 1) { mg += 8; eg += 12; }
        if ((f === 0 || !bPawns[f - 1]) && (f === 7 || !bPawns[f + 1])) { mg += 10; eg += 10; }
      }
    } else if (t === ROOK) {
      const f = fileOf(sq);
      const own = white ? wPawns[f] : bPawns[f], theirs = white ? bPawns[f] : wPawns[f];
      if (!own) { mg += s * (theirs ? 10 : 20); eg += s * 10; }
    }
  }
  if (wb >= 2) { mg += 30; eg += 45; }
  if (bb >= 2) { mg -= 30; eg -= 45; }
  // in a won endgame, push the losing king to the edge and bring ours close
  const ph = Math.min(phase, 24);
  let score = (mg * ph + eg * (24 - ph)) / 24;
  if (ph <= 6 && Math.abs(score) > 300) {
    const [wk, bk] = c.kings;
    const loser = score > 0 ? bk : wk;
    const edge = Math.max(3 - fileOf(loser), fileOf(loser) - 4) + Math.max(3 - rankOf(loser), rankOf(loser) - 4);
    const near = 14 - Math.abs(fileOf(wk) - fileOf(bk)) - Math.abs(rankOf(wk) - rankOf(bk));
    score += Math.sign(score) * (edge * 12 + near * 6);
  }
  return Math.round(score) * c.turn + 12; // a small bonus for having the move
}

// ————— the search —————

const TT_BITS = 20, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
const EXACT = 1, LOWER = 2, UPPER = 3;

export interface SearchResult { move: number; score: number; depth: number; nodes: number }

/** A small seeded random number source, so tests can repeat a game exactly. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Aborted extends Error {}

export class Searcher {
  private readonly ttKey = new Int32Array(TT_SIZE);
  private readonly ttMove = new Int32Array(TT_SIZE);
  private readonly ttScore = new Int16Array(TT_SIZE);
  private readonly ttDepth = new Int8Array(TT_SIZE);
  private readonly ttFlag = new Int8Array(TT_SIZE);
  private readonly killers = new Int32Array(256);
  private readonly history = new Int32Array(64 * 64);
  private nodes = 0;
  private deadline = 0;
  private c!: Chess;

  /** The best move found within the depth and time limits. */
  search(c: Chess, maxDepth: number, ms: number): SearchResult {
    this.c = c;
    this.nodes = 0;
    this.deadline = Date.now() + ms;
    this.killers.fill(0);
    this.history.fill(0);
    const root = c.legalMoves();
    let best: SearchResult = { move: root[0] ?? 0, score: 0, depth: 0, nodes: 0 };
    if (root.length <= 1) return best;
    for (let depth = 1; depth <= maxDepth; depth++) {
      try {
        const score = this.negamax(depth, -INF, INF, 0, true);
        const move = this.ttMove[c.hashLo & TT_MASK];
        if (root.includes(move)) best = { move, score, depth, nodes: this.nodes };
        if (Math.abs(score) > MATE - 100) break; // a mate is found: no need to look further
      } catch (e) {
        if (e instanceof Aborted) break;
        throw e;
      }
      if (Date.now() > this.deadline - ms * 0.45) break; // the next depth won't finish in time
    }
    best.nodes = this.nodes;
    return best;
  }

  /** Every legal move's own score at a depth (slower than search: no cut-offs between moves). */
  scoreAll(c: Chess, depth: number, ms: number): { move: number; score: number }[] {
    this.c = c;
    this.deadline = Date.now() + ms;
    const out: { move: number; score: number }[] = [];
    for (const m of c.legalMoves()) {
      c.make(m);
      let score: number;
      try {
        score = -this.negamax(depth - 1, -INF, INF, 1, true);
      } catch (e) {
        if (!(e instanceof Aborted)) throw e;
        // out of time: judge the rest at a glance
        this.deadline = Infinity;
        score = -this.quiesce(-INF, INF, 1);
        this.deadline = 0;
      }
      c.unmake();
      out.push({ move: m, score });
    }
    return out;
  }

  private negamax(depth: number, alpha: number, beta: number, ply: number, allowNull: boolean): number {
    const c = this.c;
    if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) throw new Aborted();
    if (ply > 0 && (c.halfmove >= 100 || c.repeated() || c.insufficientMaterial())) return 0;
    const check = c.inCheck();
    if (check) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta, ply);
    if (ply >= 120) return evaluate(c);

    // the table: a result from before for this position
    const slot = c.hashLo & TT_MASK;
    let ttMove = 0;
    if (this.ttKey[slot] === c.hashHi) {
      ttMove = this.ttMove[slot];
      if (ply > 0 && this.ttDepth[slot] >= depth) {
        let s = this.ttScore[slot];
        if (s > MATE - 300) s -= ply; else if (s < -MATE + 300) s += ply;
        const f = this.ttFlag[slot];
        if (f === EXACT || (f === LOWER && s >= beta) || (f === UPPER && s <= alpha)) return s;
      }
    }

    // a free move for them: if we're still winning, this line is too good to need a proper look
    if (allowNull && !check && depth >= 3 && ply > 0 && beta < MATE - 300 && this.hasPieces()) {
      c.makeNull();
      const s = -this.negamax(depth - 3, -beta, -beta + 1, ply + 1, false);
      c.unmakeNull();
      if (s >= beta) return beta;
    }

    const moves = c.generate([]);
    const scores = moves.map(m => this.order(m, ttMove, ply));
    const start = alpha;
    let best = -INF, bestMove = 0, legal = 0;
    for (let i = 0; i < moves.length; i++) {
      // pick the most promising move left
      let k = i;
      for (let j = i + 1; j < moves.length; j++) if (scores[j] > scores[k]) k = j;
      const m = moves[k];
      moves[k] = moves[i]; moves[i] = m;
      const sk = scores[k]; scores[k] = scores[i]; scores[i] = sk;
      if (!c.make(m)) continue;
      legal++;
      const quiet = !(flagsOf(m) & CAPTURE) && !promoOf(m);
      let s: number;
      if (legal === 1) s = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        // later quiet moves first get a quicker, shallower look
        const reduce = quiet && !check && depth >= 3 && legal > 4 && !c.inCheck() ? 1 + (legal > 12 ? 1 : 0) : 0;
        s = -this.negamax(depth - 1 - reduce, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && (reduce || s < beta)) s = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      }
      c.unmake();
      if (s > best) { best = s; bestMove = m; }
      if (s > alpha) alpha = s;
      if (alpha >= beta) {
        if (quiet) {
          this.killers[ply * 2 + 1] = this.killers[ply * 2];
          this.killers[ply * 2] = m;
          this.history[(fromSq(m) << 6) | toSq(m)] += depth * depth;
        }
        break;
      }
    }
    if (!legal) return check ? -MATE + ply : 0;

    const flag = best >= beta ? LOWER : best > start ? EXACT : UPPER;
    let stored = best;
    if (stored > MATE - 300) stored += ply; else if (stored < -MATE + 300) stored -= ply;
    this.ttKey[slot] = c.hashHi;
    this.ttMove[slot] = bestMove;
    this.ttScore[slot] = stored;
    this.ttDepth[slot] = depth;
    this.ttFlag[slot] = flag;
    return best;
  }

  /** Play out the captures until things are quiet, so a move isn't judged halfway through a trade. */
  private quiesce(alpha: number, beta: number, ply: number): number {
    const c = this.c;
    if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) throw new Aborted();
    const stand = evaluate(c);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (ply > 60) return stand;
    const moves = c.generate([], true);
    const scores = moves.map(m => this.order(m, 0, ply));
    for (let i = 0; i < moves.length; i++) {
      let k = i;
      for (let j = i + 1; j < moves.length; j++) if (scores[j] > scores[k]) k = j;
      const m = moves[k];
      moves[k] = moves[i]; moves[i] = m;
      const sk = scores[k]; scores[k] = scores[i]; scores[i] = sk;
      // a capture that can't lift us near alpha even for free isn't worth a look
      const gain = VALUE[Math.abs(c.board[toSq(m)])] + (promoOf(m) ? 800 : 0);
      if (stand + gain + 200 < alpha && !promoOf(m) && gain) continue;
      if (!c.make(m)) continue;
      const s = -this.quiesce(-beta, -alpha, ply + 1);
      c.unmake();
      if (s >= beta) return s;
      if (s > alpha) alpha = s;
    }
    return alpha;
  }

  private order(m: number, ttMove: number, ply: number): number {
    if (m === ttMove) return 1e7;
    const b = this.c.board;
    if (flagsOf(m) & CAPTURE) {
      const victim = Math.abs(b[toSq(m)]) || PAWN;
      return 1e6 + victim * 100 - Math.abs(b[fromSq(m)]);
    }
    if (promoOf(m) === QUEEN) return 9e5;
    if (m === this.killers[ply * 2]) return 8e5;
    if (m === this.killers[ply * 2 + 1]) return 7e5;
    return this.history[(fromSq(m) << 6) | toSq(m)];
  }

  /** The side to move has more than pawns (null moves are unsafe in pawn endings). */
  private hasPieces(): boolean {
    const b = this.c.board, us = this.c.turn;
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq] * us;
      if (p >= KNIGHT && p <= QUEEN) return true;
    }
    return false;
  }
}

let shared: Searcher | null = null;

/**
 * The computer's move for the position after `moves` (long form) from `fen`, at a level. Returns
 * the move in long form, or "" if there are no legal moves.
 */
export function chooseMove(fen: string, moves: string[], level: Level, seed: number): string {
  const c = new Chess(fen);
  for (const u of moves) {
    const m = c.parse(u);
    if (!m) break;
    c.make(m);
  }
  return uci(pickMove(c, level, seeded(seed)));
}

export function pickMove(c: Chess, level: Level, random: () => number): number {
  const s = (shared ??= new Searcher());
  const cfg = LEVELS[level];
  const legal = c.legalMoves();
  if (legal.length <= 1) return legal[0] ?? 0;
  // the strongest player varies its first few moves a little, so no two games are the same
  const opening = level === "hard" && c.plies < 8;
  if (cfg.noise || opening) {
    const depth = opening ? 3 : cfg.depth;
    const noise = opening ? 14 : cfg.noise;
    const scored = s.scoreAll(c, depth, cfg.ms);
    let best = scored[0];
    let top = -Infinity;
    for (const x of scored) {
      // a mate in hand is never thrown away
      const wobble = Math.abs(x.score) > MATE - 300 ? 0 : (random() - 0.5) * 2 * noise;
      if (x.score + wobble > top) { top = x.score + wobble; best = x; }
    }
    return best.move;
  }
  return s.search(c, cfg.depth, cfg.ms).move;
}

/** The piece names and values the computer player uses, for tests. */
export const PIECE_VALUE = { pawn: VALUE[PAWN], knight: VALUE[KNIGHT], bishop: VALUE[BISHOP], rook: VALUE[ROOK], queen: VALUE[QUEEN] };
