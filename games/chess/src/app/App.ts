import { PLATFORM, account, forgetActivity, recordActivity } from "@joanagame/shared";
import { Menu, type MenuItem } from "@joanagame/shared/menu";
import { earnTrophies, startTrophySync } from "@joanagame/shared/trophies";
import type { Level } from "../core/ai";
import { BISHOP, KNIGHT, QUEEN, ROOK, START_FEN, type Color, type Status } from "../core/chess";
import { Game, type Mode } from "../game/Game";
import { setSound, sfxResult, sfxTap, unlockAudio } from "../ui/audio";
import { CPU_NAMES, CPU_PIECE, playerAvatar } from "../ui/avatars";
import { h, icon } from "../ui/dom";
import { PlayClock, launcherUrl } from "./platform";
import {
  addResult, clearGame, loadGame, loadSettings, loadStats, saveGame, saveSettings,
  type ColorChoice, type SavedGame, type Settings,
} from "./store";

const GAME_ID = "chess";
const TITLE = "Midnight Chess";
const LEVELS: Level[] = ["easy", "normal", "hard"];
const LEVEL_NAMES: Record<Level, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const LEVEL_TEXT: Record<Level, string> = {
  easy: "Pip looks one move ahead and often misses things. A friendly first opponent.",
  normal: "Nova looks a few moves ahead and punishes pieces left hanging.",
  hard: "Orion thinks deep and rarely forgives a mistake.",
};
const VALUES = [0, 1, 3, 3, 5, 9, 0];

const MODEL_PAGE = "https://sketchfab.com/3d-models/chess-set-15daf94ae5c74e1282c0a97ac9dd0f29";

const HELP: [string, string][] = [
  ["Moving", "Tap one of your pieces to see where it can go: dots for empty squares, rings round pieces you can take. Then tap a square, or drag the piece there."],
  ["Take back", "The curled arrow (or Z) takes back your last move. Against the computer its reply goes too."],
  ["Turn the board", "The circling arrows (or F) turn the board round, to look from the other side."],
  ["Castling", "Move your king two squares towards a rook; the rook jumps over. Neither may have moved, and the king can't castle out of, through or into check."],
  ["Promotion", "A pawn that reaches the far end becomes a queen, rook, bishop or knight: you choose."],
  ["Winning", "Checkmate: the king is in check and has no way out."],
  ["Draws", "Stalemate (no legal move but not in check), the same position three times, fifty moves each without a capture or pawn move, or too few pieces left to mate."],
];

/** The whole game screen: the 3D board, the HUD around it, and the menus over it. */
export class App {
  readonly game: Game;
  private settings: Settings = loadSettings();
  private names: [string, string] = ["White", "Black"];
  private readonly clock = new PlayClock(GAME_ID);
  private readonly menu = new Menu({ move: () => sfxTap(), select: () => sfxTap(), back: () => sfxTap() });

  private readonly hud = h("div", { class: "hud", hidden: true });
  /** The player cards: [white, black]. */
  private readonly cards: [HTMLElement, HTMLElement] = [h("div", { class: "player" }), h("div", { class: "player" })];
  private readonly status = h("div", { class: "status", "aria-live": "polite" });
  private readonly undoBtn = h("button", { class: "ui-square", type: "button", "aria-label": "Take back a move", title: "Take back (Z)" }, icon("undo"));
  private readonly flipBtn = h("button", { class: "ui-square", type: "button", "aria-label": "Turn the board round", title: "Turn the board round (F)" }, icon("flip"));
  private readonly farSeat = h("div", { class: "seat seat-far" });
  private readonly nearSeat = h("div", { class: "seat seat-near" });
  private readonly toast = h("div", { class: "toast", role: "status" });
  private readonly loading = h("div", { class: "loading" }, h("div", { class: "spinner", "aria-hidden": "true" }), "Setting up the board");
  private toastTimer = 0;
  private viewFlipped = false;
  private promoting = false;
  private resigned: Color | 0 = 0;
  /** A move was taken back in this game (for the "No take-backs" trophy). */
  private tookBack = false;
  /** Names typed for two-player games. */
  private localNames: [string, string] = ["Player 1", "Player 2"];

  constructor(private readonly root: HTMLElement) {
    startTrophySync();
    setSound(this.settings.sound);
    this.game = new Game({
      update: () => this.updateHud(),
      over: (status, winner) => this.over(status, winner),
      promote: color => this.askPromotion(color),
      failed: message => {
        this.loading.textContent = `${message}. Check your connection and reload.`;
      },
    });
    this.game.turnBoard = this.settings.turnBoard;
    this.buildHud();
    root.append(h("div", { class: "stage" }, this.game.canvas, h("div", { class: "vignette", "aria-hidden": "true" }), this.hud, this.toast, this.loading, this.menu.el));
    void this.game.board3d.ready.then(() => {
      this.loading.remove();
      this.updateHud();
    }, () => undefined);
    this.layout();
    window.addEventListener("resize", () => this.layout());
    window.addEventListener("keydown", e => this.onKey(e));
    window.addEventListener("pointerdown", () => unlockAudio(), { capture: true });
    account.subscribe(() => {
      if (this.game.mode.kind === "cpu" && !this.hud.hidden) {
        this.names[this.game.mode.you > 0 ? 0 : 1] = this.myName();
        this.updateHud();
      }
      if (this.localNames[0] === "Player 1" && this.myName() !== "You") this.localNames[0] = this.myName();
    });

    // The pieces stand ready behind the menu.
    this.game.start({ kind: "local" }, [], START_FEN, false);
    const saved = loadGame();
    if (new URLSearchParams(location.search).has("continue") && saved) this.resume(saved);
    else this.showMenu();
  }

  private myName(): string {
    const n = account.state.status === "signed-in" ? account.displayName : "";
    return n && n !== "Guest" ? n : "You";
  }

  private save(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    setSound(this.settings.sound);
    this.game.turnBoard = this.settings.turnBoard;
  }

  /** Room for the HUD: the board fits in what's left. */
  private layout(): void {
    const narrow = window.innerWidth < 560;
    const short = window.innerHeight < 460;
    const wide = window.innerWidth / window.innerHeight > 1.25;
    this.root.classList.toggle("narrow", narrow);
    this.root.classList.toggle("short", short);
    this.root.classList.toggle("wide", wide);
    // the player cards sit at the top and bottom, or at the sides on a wide screen
    if (wide) this.game.setInset({ top: short ? 56 : 70, right: 12, bottom: short ? 8 : 14, left: 12 });
    else this.game.setInset({ top: narrow ? 118 : 128, right: 8, bottom: narrow ? 74 : 84, left: 8 });
  }

  // ————— HUD —————

  private buildHud(): void {
    const pause = h("button", { class: "ui-square", type: "button", "aria-label": "Pause", title: "Pause (Esc)", onclick: () => this.showPause() }, icon("menu"));
    this.undoBtn.addEventListener("click", () => this.takeBack());
    this.flipBtn.addEventListener("click", () => this.flip());
    const top = h("div", { class: "hud-top" }, h("div", { class: "hud-btns" }, pause, this.undoBtn, this.flipBtn), this.status);
    this.hud.append(top, this.farSeat, this.nearSeat);
  }

  /** Turn the board round by hand. */
  private flip(): void {
    sfxTap();
    this.viewFlipped = !this.viewFlipped;
    this.applySide();
  }

  private applySide(): void {
    const g = this.game;
    const base: Color = g.mode.kind === "cpu" ? g.mode.you : g.turnBoard ? g.chess.turn : 1;
    const side = (this.viewFlipped ? -base : base) as Color;
    g.board3d.setSide(side);
    // the card of whoever sits nearest the view goes at the bottom
    const near = this.cards[side > 0 ? 0 : 1], far = this.cards[side > 0 ? 1 : 0];
    if (near.parentNode !== this.nearSeat) this.nearSeat.replaceChildren(near);
    if (far.parentNode !== this.farSeat) this.farSeat.replaceChildren(far);
  }

  private takeBack(): void {
    if (this.game.undo()) {
      this.tookBack = true;
      sfxTap();
      this.store();
      this.updateHud();
    }
  }

  private pieceImg(p: number, size = 96): Node {
    const src = this.game.board3d.pieceImage(p, size);
    return src ? h("img", { src, alt: "", draggable: "false" }) : h("span");
  }

  /** A player's picture: your avatar, a piece for the computer and for two people on one device. */
  private avatarFor(color: Color): Node {
    const g = this.game;
    if (g.mode.kind === "cpu") {
      if (color === g.mode.you) return playerAvatar();
      return this.pieceImg(CPU_PIECE[g.mode.level] * color);
    }
    return this.pieceImg(6 * color);
  }

  private updateHud(): void {
    const g = this.game;
    if (this.hud.hidden) return;
    const c = g.chess;
    // material: what each side has taken, and who is ahead
    const score = (list: number[]) => list.reduce((s, p) => s + VALUES[Math.abs(p)], 0);
    const lead = score(g.takenBy.white) - score(g.takenBy.black);
    for (const [i, color] of [[0, 1], [1, -1]] as [number, Color][]) {
      const card = this.cards[i];
      const taken = color > 0 ? g.takenBy.white : g.takenBy.black;
      const row = h("div", { class: "taken" });
      for (const p of [...taken].sort((a, b) => Math.abs(a) - Math.abs(b))) {
        const src = g.board3d.pieceImage(p, 48);
        if (src) row.append(h("img", { class: "taken-piece", src, alt: "", draggable: "false" }));
      }
      const ahead = lead * color;
      if (ahead > 0) row.append(h("span", { class: "lead" }, `+${ahead}`));
      card.classList.toggle("active", c.turn === color && g.phase !== "over" && g.phase !== "idle");
      card.classList.toggle("black", color < 0);
      card.replaceChildren(
        h("div", { class: "avatar" }, this.avatarFor(color)),
        h("div", { class: "pinfo" }, h("div", { class: "pname" }, this.names[i]), row),
      );
    }
    const turnName = this.names[c.turn > 0 ? 0 : 1];
    const cpu = g.mode.kind === "cpu";
    const yours = cpu && c.turn === (g.mode as { you: Color }).you;
    let text = "";
    if (g.phase === "cpu") text = `${turnName} is thinking`;
    else if (g.phase === "you" || g.phase === "moving") {
      const who = cpu && yours ? "Your move" : `${turnName} to move`;
      text = g.check ? `Check · ${who}` : who;
    }
    const lastSan = g.sans[g.sans.length - 1];
    this.status.replaceChildren(
      h("span", { class: "status-main" }, text),
      lastSan && g.phase !== "idle" ? h("span", { class: "status-last" }, `${Math.ceil(g.sans.length / 2)}.${g.sans.length % 2 ? "" : ".."} ${lastSan}`) : "",
    );
    this.status.classList.toggle("check", g.check && g.phase !== "over");
    this.undoBtn.disabled = g.chess.plies === 0 || g.phase === "moving" || g.phase === "over";
    this.applySide();
  }

  private say(text: string): void {
    this.toast.textContent = text;
    this.toast.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove("show"), 2400);
  }

  // ————— games —————

  private play(mode: Mode, names: [string, string], moves: string[] = [], fen = START_FEN): void {
    this.names = names;
    this.viewFlipped = false;
    this.menu.hide();
    this.hud.hidden = false;
    this.game.start(mode, moves, fen);
    if (!moves.length) this.tookBack = false;
    this.updateHud();
    this.clock.start(moves.length === 0);
    this.note("Playing");
    if (!moves.length) {
      if (mode.kind === "cpu") this.say(mode.you > 0 ? "You play white. Your move" : `You play black. ${names[0]} moves first`);
      else this.say(`${names[0]} plays white and moves first`);
    }
    this.store();
  }

  private startCpu(level: Level, color: ColorChoice): void {
    unlockAudio();
    clearGame();
    const you: Color = color === "white" ? 1 : color === "black" ? -1 : Math.random() < 0.5 ? 1 : -1;
    const names: [string, string] = you > 0 ? [this.myName(), CPU_NAMES[level]] : [CPU_NAMES[level], this.myName()];
    this.play({ kind: "cpu", level, you }, names);
  }

  private resume(saved: SavedGame): void {
    const names: [string, string] = [...saved.names];
    if (saved.mode.kind === "cpu") names[saved.mode.you > 0 ? 0 : 1] = this.myName();
    this.play(saved.mode, names, saved.moves, saved.fen);
  }

  private title(): string {
    const m = this.game.mode;
    return m.kind === "cpu" ? `vs ${CPU_NAMES[m.level]} (${LEVEL_NAMES[m.level]})` : `${this.names[0]} vs ${this.names[1]}`;
  }

  private note(detail: string): void {
    if (detail !== "Playing") forgetActivity(GAME_ID, "?continue");
    recordActivity({ game: GAME_ID, title: this.title(), detail, resume: detail === "Playing" ? "?continue" : undefined });
  }

  private store(): void {
    const g = this.game;
    if (g.phase === "over" || g.phase === "idle") return;
    saveGame({ mode: g.mode, names: this.names, fen: g.startFen, moves: g.moves, at: Date.now() });
  }

  private over(status: Status, winner: Color | 0): void {
    clearGame();
    this.clock.stop();
    const g = this.game;
    const cpu = g.mode.kind === "cpu" ? g.mode : null;
    const youWon = cpu ? winner === cpu.you : null;
    const stats = cpu ? addResult(cpu.level, winner === 0 ? "drawn" : youWon ? "won" : "lost") : null;
    this.trophies(status, winner, cpu, stats);
    const winnerName = winner ? this.names[winner > 0 ? 0 : 1] : "";
    this.note(winner === 0 ? "Draw" : cpu ? (youWon ? "You won" : `${winnerName} won`) : `${winnerName} won`);
    sfxResult(winner === 0 ? null : cpu ? !!youWon : true);
    window.setTimeout(() => this.showOver(status, winner), 1100);
  }

  /** The trophies a finished game earns (each shows the platform's "Trophy unlocked"). */
  private trophies(status: Status, winner: Color | 0, cpu: Extract<Mode, { kind: "cpu" }> | null, stats: ReturnType<typeof addResult> | null): void {
    const ids: string[] = [];
    if (!cpu || !stats) {
      if (this.game.chess.plies >= 2) ids.push("two-player");
    } else {
      ids.push("first-game");
      if (winner === 0) ids.push("draw");
      if (winner === cpu.you) {
        ids.push({ easy: "beat-pip", normal: "beat-nova", hard: "beat-orion" }[cpu.level]);
        if (status === "checkmate" && !this.resigned && this.game.chess.plies <= 50) ids.push("quick-mate");
        if (cpu.level !== "easy" && !this.tookBack) ids.push("no-takebacks");
        if (stats.easy.won + stats.normal.won + stats.hard.won >= 10) ids.push("wins10");
        if (stats.hard.won >= 5) ids.push("orion5");
      }
    }
    // after the result has sunk in
    window.setTimeout(() => earnTrophies(GAME_ID, ids), 1400);
  }

  /** Ask which piece a pawn on the last rank becomes. */
  private askPromotion(color: Color): Promise<number> {
    return new Promise(resolve => {
      this.promoting = true;
      const pick = (type: number) => {
        this.promoting = false;
        earnTrophies(GAME_ID, ["promote"]);
        this.menu.hide();
        resolve(type);
      };
      const choices = [[QUEEN, "Queen", "The strongest piece. Almost always the right choice."], [ROOK, "Rook", "Straight lines, as far as it likes."], [BISHOP, "Bishop", "Diagonals, as far as it likes."], [KNIGHT, "Knight", "Jumps in an L, over anything. Sometimes it gives a surprise check."]] as const;
      this.menu.show({
        head: "Promotion",
        title: "Your pawn becomes",
        dim: true,
        items: choices.map(([t, label, desc]) => ({ label, desc, image: this.game.board3d.pieceImage(t * color, 96), run: () => pick(t) })),
        back: () => pick(0),
      });
    });
  }

  // ————— menus —————

  /** Credit for the chess set, and the terms its licence asks us to post. */
  private credit(): Node {
    const f = document.createDocumentFragment();
    f.append("Chess set: ", h("a", { href: MODEL_PAGE, target: "_blank", rel: "noopener" }, "“Chess Set”"),
      " by Maxime Gerardin, used under the Sketchfab Free Standard licence, modified. ",
      "The 3D model is part of this game only: it may not be extracted, downloaded or reused on its own.");
    return f;
  }

  private soundRow(): MenuItem {
    return {
      kind: "option", label: "Sound", value: this.settings.sound ? "on" : "off",
      options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
      desc: "Wooden knocks when pieces land, and a bell for check.",
      change: v => this.save({ sound: v === "on" }),
    };
  }

  showMenu(): void {
    this.hud.hidden = true;
    this.clock.stop();
    if (this.game.phase !== "idle") this.game.start({ kind: "local" }, [], START_FEN, false);
    this.game.board3d.setSide(1);
    const saved = loadGame();
    const items: MenuItem[] = [];
    if (saved) {
      const who = saved.mode.kind === "cpu" ? `vs ${CPU_NAMES[saved.mode.level]}` : `${saved.names[0]} vs ${saved.names[1]}`;
      items.push({ label: "Continue", tag: `${who} · move ${Math.floor(saved.moves.length / 2) + 1}`, desc: "Pick up your unfinished game where you left it.", run: () => { unlockAudio(); this.resume(saved); } });
    }
    items.push(
      { label: "Play the computer", desc: "Pick an opponent from easy to hard, and your colour.", run: () => this.showCpu() },
      { label: "Two players", desc: "Take turns on this device. The board turns to face whoever is to move.", run: () => this.showLocal() },
      { label: "How to play", desc: "Moving, castling, promotion, and how games are won and drawn.", run: () => this.showHelp(() => this.showMenu()) },
      this.soundRow(),
      { label: `Back to ${PLATFORM.name}`, desc: "All your games.", run: () => { location.href = launcherUrl(); } },
    );
    this.menu.show({ kicker: PLATFORM.name, kickerHref: launcherUrl(), title: TITLE, head: "Main menu", items, foot: this.credit() });
  }

  private showCpu(): void {
    const stats = loadStats();
    let level: Level = this.settings.level;
    let color: ColorChoice = this.settings.color;
    const record = (l: Level) => {
      const r = stats[l];
      return r.played ? ` You've won ${r.won} of ${r.played}${r.drawn ? `, drawn ${r.drawn}` : ""}.` : "";
    };
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, head: "Play the computer",
      back: () => this.showMenu(),
      items: [
        {
          kind: "option", label: "Opponent", value: level,
          options: LEVELS.map(l => ({ value: l, label: `${CPU_NAMES[l]} · ${LEVEL_NAMES[l]}` })),
          desc: v => LEVEL_TEXT[v as Level] + record(v as Level),
          change: v => { level = v as Level; this.save({ level }); },
        },
        {
          kind: "option", label: "You play", value: color,
          options: [{ value: "white", label: "White" }, { value: "black", label: "Black" }, { value: "random", label: "Either" }],
          desc: "White moves first. Either: a coin toss.",
          change: v => { color = v as ColorChoice; this.save({ color }); },
        },
        { label: "Start game", desc: "Good luck!", run: () => this.startCpu(level, color) },
      ],
      selected: 2,
    });
  }

  private showLocal(): void {
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, head: "Two players",
      back: () => this.showMenu(),
      items: [
        { kind: "input", label: "White", value: this.localNames[0], maxLength: 16, desc: "The name of whoever plays white (and moves first).", change: v => { this.localNames[0] = v; } },
        { kind: "input", label: "Black", value: this.localNames[1], maxLength: 16, desc: "The name of whoever plays black.", change: v => { this.localNames[1] = v; } },
        {
          kind: "option", label: "Turn the board", value: this.settings.turnBoard ? "on" : "off",
          options: [{ value: "on", label: "Each move" }, { value: "off", label: "Off" }],
          desc: "Turn the board round after each move, so each player sees it from their own side.",
          change: v => this.save({ turnBoard: v === "on" }),
        },
        {
          label: "Start game", desc: "Pass the device back and forth.",
          run: () => {
            unlockAudio();
            clearGame();
            const clean = (s: string, d: string) => s.trim().slice(0, 16) || d;
            this.play({ kind: "local" }, [clean(this.localNames[0], "Player 1"), clean(this.localNames[1], "Player 2")]);
          },
        },
      ],
      selected: 3,
    });
  }

  private showHelp(back: () => void): void {
    this.menu.show({
      kicker: TITLE, title: "How to play", head: "Rules and controls", dim: !this.hud.hidden,
      back,
      items: [...HELP.map(([label, desc]) => ({ label, desc, run: () => undefined })), { label: "Done", run: back }],
    });
  }

  private showPause(): void {
    if (this.hud.hidden || this.promoting) return;
    if (this.game.phase === "over") { this.showMenu(); return; }
    sfxTap();
    const g = this.game;
    const resume = () => this.menu.hide();
    const items: MenuItem[] = [
      { label: "Resume", desc: "Back to the board.", run: resume },
      { label: "Take back a move", desc: g.mode.kind === "cpu" ? "Your last move and the computer's reply both go." : "The last move goes.", disabled: g.chess.plies === 0, run: () => { this.takeBack(); resume(); } },
      this.soundRow(),
    ];
    if (g.mode.kind === "local") {
      items.push({
        kind: "option", label: "Turn the board", value: this.settings.turnBoard ? "on" : "off",
        options: [{ value: "on", label: "Each move" }, { value: "off", label: "Off" }],
        desc: "Turn the board round after each move.",
        change: v => { this.save({ turnBoard: v === "on" }); this.applySide(); },
      });
    }
    items.push(
      { label: "How to play", desc: "The rules and controls.", run: () => this.showHelp(() => this.showPause()) },
      { label: "Resign", desc: g.mode.kind === "cpu" ? "Give up this game." : "The player to move gives up.", run: () => this.confirmResign() },
      { label: "Quit to main menu", desc: "Your game is saved: you can continue it later.", run: () => this.showMenu() },
    );
    this.menu.show({ kicker: TITLE, title: "Paused", head: "Pause menu", items, back: resume, dim: true });
  }

  private confirmResign(): void {
    const g = this.game;
    const loser: Color = g.mode.kind === "cpu" ? g.mode.you : g.chess.turn;
    const who = g.mode.kind === "cpu" ? "You resign" : `${this.names[loser > 0 ? 0 : 1]} resigns`;
    this.menu.show({
      kicker: TITLE, title: "Resign?", head: who, dim: true,
      back: () => this.showPause(),
      items: [
        { label: "Keep playing", run: () => this.menu.hide() },
        {
          label: "Resign", desc: "The game ends and counts as a loss.",
          run: () => {
            this.menu.hide();
            g.stop();
            g.phase = "over";
            this.resigned = loser;
            this.over("checkmate", -loser as Color);
          },
        },
      ],
    });
  }

  private showOver(status: Status, winner: Color | 0): void {
    const g = this.game;
    const cpu = g.mode.kind === "cpu" ? g.mode : null;
    const winnerName = winner ? this.names[winner > 0 ? 0 : 1] : "";
    let title: string;
    if (winner === 0) title = "Draw";
    else if (cpu) title = winner === cpu.you ? "You win" : `${winnerName} wins`;
    else title = `${winnerName} wins`;
    const reasons: Record<Status, string> = {
      checkmate: "Checkmate",
      stalemate: "Stalemate: no legal moves, but not in check",
      repetition: "The same position three times",
      fifty: "Fifty moves without a capture or a pawn move",
      material: "Not enough pieces left to checkmate",
      play: "",
    };
    let reason = reasons[status];
    if (this.resigned) {
      reason = cpu ? "You resigned" : `${this.names[this.resigned > 0 ? 0 : 1]} resigned`;
      this.resigned = 0;
    }
    const moves = g.sans.length ? Math.ceil(g.sans.length / 2) : 0;
    const stats = cpu ? loadStats()[cpu.level] : null;
    const subtitle = `${moves} moves${stats ? ` · you've won ${stats.won} of ${stats.played} against ${CPU_NAMES[cpu!.level]}` : ""}`;
    this.menu.show({
      kicker: reason, title, subtitle, head: "Game over",
      items: [
        {
          label: "Play again", desc: cpu ? "A new game against the same opponent, with the colours swapped." : "A new game, with the colours swapped.",
          run: () => {
            const mode: Mode = cpu ? { ...cpu, you: (this.settings.color === "random" ? (Math.random() < 0.5 ? 1 : -1) : -cpu.you) as Color } : { kind: "local" };
            const names: [string, string] = cpu
              ? (mode.kind === "cpu" && mode.you > 0 ? [this.myName(), CPU_NAMES[cpu.level]] : [CPU_NAMES[cpu.level], this.myName()])
              : [this.names[1], this.names[0]];
            this.play(mode, names);
          },
        },
        { label: "See the board", desc: "Look at the final position. The menu button brings you back.", run: () => this.menu.hide() },
        { label: "Main menu", run: () => this.showMenu() },
      ],
    });
  }

  private onKey(e: KeyboardEvent): void {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (this.menu.open) return; // the menu handles its own keys
    if (e.key === "Escape") {
      if (this.game.key(e)) return;
      if (!this.hud.hidden) this.showPause();
      return;
    }
    if (this.hud.hidden) return;
    if (e.key === "z" || e.key === "Z") this.takeBack();
    else if (e.key === "f" || e.key === "F") this.flip();
  }
}
