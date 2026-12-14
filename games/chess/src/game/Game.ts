import { chooseMove, pickMove, seeded, type Level } from "../core/ai";
import {
  CASTLE, Chess, EN_PASSANT, PAWN, START_FEN, flagsOf, fromSq, promoOf, toSq, uci, type Color, type Status,
} from "../core/chess";
import { sfxCapture, sfxCastle, sfxCheck, sfxIllegal, sfxLift, sfxMove, sfxPromote } from "../ui/audio";
import { Board3D, type Marks } from "./board3d";

/** Who plays: you against the computer (as white or black), two people on one device, or you against a friend online. */
export type Mode = { kind: "cpu"; level: Level; you: Color } | { kind: "local" } | { kind: "online"; id: string; you: Color };

/** "them": a friend online is to move. */
export type Phase = "idle" | "you" | "cpu" | "them" | "moving" | "over";

export interface GameHooks {
  /** Something the HUD shows changed. */
  update(): void;
  /** The game ended. */
  over(status: Status, winner: Color | 0): void;
  /** A pawn reached the last rank: which piece should it become? */
  promote(color: Color): Promise<number>;
  /** The model couldn't load. */
  failed(message: string): void;
  /** You made a move in an online game (in long form, "e2e4"): send it. */
  moved?(move: string, ply: number): void;
}

const modelUrl = new URL("models/set.bin", document.baseURI).href;

/**
 * One game of chess on the 3D board: whose turn it is, picking and moving pieces by tapping or
 * dragging, the computer's replies (worked out off the main thread), take-backs, and the end.
 */
export class Game {
  readonly board3d = new Board3D(modelUrl);
  readonly canvas = this.board3d.canvas;
  chess = new Chess();
  startFen = START_FEN;
  mode: Mode = { kind: "local" };
  phase: Phase = "idle";
  /** Turn the board to face whoever is to move (two players on one device). */
  turnBoard = true;
  /** The pieces each side has taken, in the order they were taken. */
  takenBy: { white: number[]; black: number[] } = { white: [], black: [] };
  /** The moves in standard notation, for the move list. */
  sans: string[] = [];
  private selected = -1;
  private targets: number[] = [];
  private press: { id: number; sq: number; x: number; y: number; dragging: boolean; wasSelected: boolean } | null = null;
  private hover = -1;
  private worker: Worker | null = null;
  private job = 0;
  private last = performance.now();

  constructor(private readonly hooks: GameHooks) {
    this.board3d.ready.then(() => {
      this.board3d.setPieces(this.chess.board, this.takenBy.white, this.takenBy.black);
      this.hooks.update();
    }, e => this.hooks.failed(e instanceof Error ? e.message : String(e)));
    this.canvas.addEventListener("pointerdown", e => this.down(e));
    this.canvas.addEventListener("pointermove", e => this.moveTo(e));
    this.canvas.addEventListener("pointerup", e => this.up(e, true));
    this.canvas.addEventListener("pointercancel", e => this.up(e, false));
    window.addEventListener("resize", () => this.resize());
    this.resize();
    try {
      this.worker = new Worker(new URL("../core/ai.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<{ id: number; move: string }>) => this.cpuMoved(e.data.id, e.data.move);
      this.worker.onerror = () => {
        // the worker failed: think on the main thread from now on
        this.worker = null;
        if (this.phase === "cpu") this.think();
      };
    } catch {
      this.worker = null;
    }
    requestAnimationFrame(t => this.frame(t));
  }

  private resize(): void {
    this.board3d.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2));
  }

  setInset(inset: { top: number; right: number; bottom: number; left: number }): void {
    this.board3d.setInset(inset);
  }

  private frame(t: number): void {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    this.board3d.render(dt);
    requestAnimationFrame(n => this.frame(n));
  }

  // ————— starting and stopping —————

  /** Start a game from the moves played so far (none for a new game). */
  start(mode: Mode, moves: string[] = [], fen = START_FEN, live = true): void {
    this.job++;
    this.mode = mode;
    this.startFen = fen;
    this.replay(moves);
    this.selected = -1;
    this.board3d.lift(-1);
    this.targets = [];
    this.press = null;
    this.board3d.setSide(this.viewSide(), true);
    if (this.board3d.loaded) this.board3d.setPieces(this.chess.board, this.takenBy.white, this.takenBy.black);
    this.phase = live ? "you" : "idle";
    if (live) this.next(false);
    this.paintMarks();
    this.hooks.update();
  }

  /** Stop playing (back to the menu): the board stays, the computer stops thinking. */
  stop(): void {
    this.job++;
    this.phase = "idle";
    this.selected = -1;
    this.board3d.lift(-1);
    this.targets = [];
    this.paintMarks();
  }

  private replay(moves: string[]): void {
    this.chess = new Chess(this.startFen);
    this.takenBy = { white: [], black: [] };
    this.sans = [];
    for (const u of moves) {
      const m = this.chess.parse(u);
      if (!m) break;
      this.record(m);
    }
  }

  /** Make a move on the rules' board, noting its notation and what it took. */
  private record(m: number): void {
    const mover = this.chess.turn;
    this.sans.push(this.chess.san(m));
    this.chess.make(m);
    const cap = this.chess.lastCaptured();
    if (cap) (mover > 0 ? this.takenBy.white : this.takenBy.black).push(cap);
  }

  /** The moves so far, in long form (for saving). */
  get moves(): string[] {
    return this.chess.history.map(uci);
  }

  /** The side the view faces. */
  private viewSide(): Color {
    if (this.mode.kind !== "local") return this.mode.you;
    return this.turnBoard ? this.chess.turn : 1;
  }

  get humanTurn(): boolean {
    return this.mode.kind === "local" || this.chess.turn === this.mode.you;
  }

  /** A friend's move arrived (online): play it, if it's theirs to make and legal. False if not. */
  remoteMove(move: string): boolean {
    if (this.mode.kind !== "online" || this.phase !== "them") return false;
    const m = this.chess.parse(move);
    if (!m) return false;
    void this.play(m);
    return true;
  }

  /** Stop where it stands: the game ended some other way (a resignation, a draw agreed online). */
  end(): void {
    this.job++;
    this.phase = "over";
    this.selected = -1;
    this.board3d.lift(-1);
    this.targets = [];
    this.paintMarks();
    this.hooks.update();
  }

  // ————— turns —————

  /** After a move (or at the start): is the game over, and if not, who moves? */
  private next(announce: boolean): void {
    const status = this.chess.status();
    if (announce && this.chess.inCheck() && status === "play") sfxCheck();
    if (status !== "play") {
      this.phase = "over";
      const winner: Color | 0 = status === "checkmate" ? (-this.chess.turn as Color) : 0;
      this.paintMarks();
      this.hooks.update();
      this.hooks.over(status, winner);
      return;
    }
    if (this.mode.kind === "local" && this.turnBoard) this.board3d.setSide(this.chess.turn);
    if (this.humanTurn) this.phase = "you";
    else if (this.mode.kind === "online") this.phase = "them";
    else this.think();
    this.paintMarks();
    this.hooks.update();
  }

  private think(): void {
    if (this.mode.kind !== "cpu") return;
    this.phase = "cpu";
    const id = ++this.job;
    const level = this.mode.level;
    const started = performance.now();
    const seed = (Math.random() * 2 ** 31) | 0;
    const msg = { id, fen: this.startFen, moves: this.moves, level, seed };
    // a little pause before even an instant reply, so it feels like someone thought about it
    const minWait = level === "easy" ? 700 : 450;
    const deliver = (move: string) => {
      const wait = Math.max(0, minWait - (performance.now() - started));
      window.setTimeout(() => this.cpuMoved(id, move), wait);
    };
    if (this.worker) {
      this.pending = deliver;
      this.worker.postMessage(msg);
    } else {
      // no workers (very old browsers): think here, after the frame shows "thinking"
      window.setTimeout(() => deliver(uci(pickMove(this.chess, level, seeded(seed)))), 60);
    }
  }

  private pending: ((move: string) => void) | null = null;

  private cpuMoved(id: number, move: string): void {
    if (this.pending && id === this.job) {
      const deliver = this.pending;
      this.pending = null;
      deliver(move);
      return;
    }
    if (id !== this.job || this.phase !== "cpu") return;
    const m = this.chess.parse(move);
    if (!m) {
      // should never happen; fall back to thinking right here
      const again = chooseMove(this.startFen, this.moves, "normal", 1);
      const m2 = this.chess.parse(again);
      if (m2) void this.play(m2);
      return;
    }
    void this.play(m);
  }

  /** Play a legal move: animate it, then hand over the turn. */
  private async play(m: number): Promise<void> {
    const job = this.job;
    const c = this.chess;
    const from = fromSq(m), to = toSq(m), flags = flagsOf(m);
    const piece = c.board[from];
    const castle = flags & CASTLE ? (toSq(m) > fromSq(m) ? [from + 3, from + 1] as [number, number] : [from - 4, from - 1] as [number, number]) : null;
    const taken = flags & EN_PASSANT ? to - 8 * c.turn : c.board[to] ? to : -1;
    const promo = promoOf(m);
    // your move in an online game goes to your friend
    if (this.mode.kind === "online" && c.turn === this.mode.you) this.hooks.moved?.(uci(m), c.plies);
    this.selected = -1;
    this.board3d.lift(-1);
    this.targets = [];
    this.hover = -1;
    this.phase = "moving";
    this.record(m);
    this.paintMarks();
    this.hooks.update();
    await this.board3d.move({ from, to, taken, rook: castle, becomes: promo ? promo * Math.sign(piece) : piece });
    if (job !== this.job) return;
    if (castle) sfxCastle();
    else if (taken >= 0) sfxCapture();
    else sfxMove();
    if (promo) sfxPromote();
    this.next(true);
  }

  /** Take back your last move (and the computer's reply to it). */
  undo(): boolean {
    if (this.phase === "moving" || this.phase === "idle" || this.mode.kind === "online") return false;
    let back = this.mode.kind === "cpu" ? (this.chess.turn === this.mode.you ? 2 : 1) : 1;
    if (this.phase === "over" && this.mode.kind === "cpu" && this.chess.turn !== this.mode.you) back = 1;
    const moves = this.moves;
    if (moves.length < back) back = moves.length;
    if (!back) return false;
    // never leave the computer to move first after a take-back: go back to your turn
    let keep = moves.slice(0, moves.length - back);
    if (this.mode.kind === "cpu") {
      const you = this.mode.you;
      const sideToMove = (n: number) => ((new Chess(this.startFen).turn * (n % 2 ? -1 : 1)) as Color);
      while (keep.length && sideToMove(keep.length) !== you) keep = keep.slice(0, -1);
      if (sideToMove(keep.length) !== you) return false;
    }
    this.job++;
    this.pending = null;
    this.replay(keep);
    this.board3d.setPieces(this.chess.board, this.takenBy.white, this.takenBy.black);
    this.selected = -1;
    this.board3d.lift(-1);
    this.targets = [];
    this.next(false);
    return true;
  }

  // ————— the player's hands —————

  private mine(sq: number): boolean {
    const p = this.chess.board[sq];
    return p !== 0 && Math.sign(p) === this.chess.turn;
  }

  private select(sq: number): void {
    this.selected = sq;
    this.board3d.lift(sq);
    this.targets = sq >= 0 ? [...new Set(this.chess.legalMoves().filter(m => fromSq(m) === sq).map(toSq))] : [];
    this.paintMarks();
  }

  /** Move the picked piece to a square, asking which piece a pawn becomes. */
  private async tryMove(to: number): Promise<boolean> {
    const from = this.selected;
    const options = this.chess.legalMoves().filter(m => fromSq(m) === from && toSq(m) === to);
    if (!options.length) return false;
    let m = options[0];
    if (options.length > 1) {
      this.phase = "moving"; // nothing else can happen while choosing
      const type = await this.hooks.promote(this.chess.turn);
      this.phase = "you";
      if (!type) { this.board3d.drag(from, null); this.select(-1); return true; }
      m = options.find(o => promoOf(o) === type) ?? options[0];
    }
    await this.play(m);
    return true;
  }

  private down(e: PointerEvent): void {
    if (this.phase !== "you" || !this.board3d.loaded || this.press) return;
    let sq = this.board3d.squareAt(e.clientX, e.clientY);
    // With a piece picked up, a tap that lands on another piece standing in front of one of its
    // moves (a pawn hiding the foot of the knight behind it) means the square under the finger.
    if (this.selected >= 0 && !this.targets.includes(sq) && !this.mine(sq)) {
      const floor = this.board3d.squareAt(e.clientX, e.clientY, false);
      if (this.targets.includes(floor)) sq = floor;
    }
    if (sq < 0) { this.select(-1); return; }
    if (this.selected >= 0 && this.targets.includes(sq) && !this.mine(sq)) {
      void this.tryMove(sq);
      return;
    }
    if (this.mine(sq)) {
      const was = this.selected === sq;
      this.select(sq);
      sfxLift();
      this.press = { id: e.pointerId, sq, x: e.clientX, y: e.clientY, dragging: false, wasSelected: was };
      this.canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (this.selected >= 0 && this.chess.board[sq]) sfxIllegal();
    this.select(-1);
  }

  private moveTo(e: PointerEvent): void {
    const p = this.press;
    if (!p || p.id !== e.pointerId) {
      // a mouse hovering: a pointer hand over your own pieces and their moves
      if (e.pointerType === "mouse" && this.phase === "you" && this.board3d.loaded) {
        const sq = this.board3d.squareAt(e.clientX, e.clientY);
        this.canvas.style.cursor = sq >= 0 && (this.mine(sq) || this.targets.includes(sq)) ? "pointer" : "default";
      }
      return;
    }
    if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) p.dragging = true;
    if (!p.dragging) return;
    const at = this.board3d.dragPoint(e.clientX, e.clientY);
    if (!at) return;
    this.board3d.drag(p.sq, at);
    const sq = this.squareUnder(at);
    const hover = this.targets.includes(sq) ? sq : -1;
    if (hover !== this.hover) { this.hover = hover; this.paintMarks(); }
  }

  private up(e: PointerEvent, ok: boolean): void {
    const p = this.press;
    if (!p || p.id !== e.pointerId) return;
    this.press = null;
    this.hover = -1;
    if (!p.dragging) {
      // a second tap on the picked piece puts it down again
      if (p.wasSelected) this.select(-1);
      return;
    }
    const at = ok ? this.board3d.dragPoint(e.clientX, e.clientY) : null;
    const sq = at ? this.squareUnder(at) : -1;
    if (sq >= 0 && this.targets.includes(sq)) {
      void this.tryMove(sq).then(moved => { if (!moved) this.board3d.drag(p.sq, null); });
    } else {
      if (sq >= 0 && sq !== p.sq) sfxIllegal();
      this.board3d.drag(p.sq, null);
      this.paintMarks();
    }
  }

  /** The square below a point on the board. */
  private squareUnder(at: { x: number; z: number }): number {
    const f = Math.floor(at.x + 4), r = Math.floor(4 - at.z);
    return f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1;
  }

  /** Keyboard: Escape lets go of a picked piece. */
  key(e: KeyboardEvent): boolean {
    if (e.key === "Escape" && this.selected >= 0) {
      this.select(-1);
      return true;
    }
    return false;
  }

  private paintMarks(): void {
    const c = this.chess;
    const lm = c.lastMove();
    let check = -1;
    if (this.phase !== "idle" && c.inCheck()) check = c.kings[c.turn > 0 ? 0 : 1];
    const marks: Marks = {
      selected: this.selected,
      targets: this.targets.map(sq => ({ sq, capture: c.board[sq] !== 0 || (Math.abs(c.board[this.selected]) === PAWN && sq === c.ep) })),
      last: lm ? [fromSq(lm), toSq(lm)] : null,
      check,
      hover: this.hover,
    };
    this.board3d.setMarks(marks);
  }

  /** Which kind of piece stands on a square, for tests. */
  pieceAt(name: string): number {
    const f = name.charCodeAt(0) - 97, r = +name[1] - 1;
    return this.chess.board[r * 8 + f];
  }

  /** Is the king of the side to move in check? */
  get check(): boolean {
    return this.chess.inCheck();
  }

  /** For tests: play a move given in long form, as if the player had made it. */
  async playUci(u: string): Promise<boolean> {
    if (this.phase !== "you") return false;
    const m = this.chess.parse(u);
    if (!m) return false;
    await this.play(m);
    return true;
  }
}

