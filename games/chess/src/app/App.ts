import { PLATFORM, account, forgetActivity, myLook, recordActivity } from "@joanagame/shared";
import type { Level } from "../core/ai";
import { BISHOP, KNIGHT, QUEEN, ROOK, START_FEN, type Color, type Status } from "../core/chess";
import { Game, type Mode } from "../game/Game";
import { setSound, sfxResult, sfxTap, unlockAudio } from "../ui/audio";
import { CPU_NAMES, CPU_PIECE, playerAvatar } from "../ui/avatars";
import { h, icon, svg } from "../ui/dom";
import { PlayClock, launcherUrl } from "./platform";
import {
  addResult, clearGame, loadGame, loadSettings, loadStats, saveGame, saveSettings,
  type ColorChoice, type SavedGame, type Settings,
} from "./store";

const GAME_ID = "chess";
const TITLE = "Midnight Chess";
const LEVELS: Level[] = ["easy", "normal", "hard"];
const LEVEL_NAMES: Record<Level, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const VALUES = [0, 1, 3, 3, 5, 9, 0];

const MODEL_PAGE = "https://sketchfab.com/3d-models/chess-set-15daf94ae5c74e1282c0a97ac9dd0f29";

/** The whole game screen: the 3D board, the HUD around it, and the menus over it. */
export class App {
  readonly game: Game;
  private settings: Settings = loadSettings();
  private names: [string, string] = ["White", "Black"];
  private readonly clock = new PlayClock(GAME_ID);

  private readonly hud = h("div", { class: "hud", hidden: true });
  /** The player cards: [white, black]. */
  private readonly cards: [HTMLElement, HTMLElement] = [h("div", { class: "player" }), h("div", { class: "player" })];
  private readonly status = h("div", { class: "status", "aria-live": "polite" });
  private readonly undoBtn = h("button", { class: "icon-btn", type: "button", "aria-label": "Take back a move", title: "Take back (Z)" }, icon("undo"));
  private readonly flipBtn = h("button", { class: "icon-btn", type: "button", "aria-label": "Turn the board round", title: "Turn the board round (F)" }, icon("flip"));
  private readonly toast = h("div", { class: "toast", role: "status" });
  private readonly overlay = h("div", { class: "overlay", hidden: true });
  private readonly loading = h("div", { class: "loading" }, h("div", { class: "spinner", "aria-hidden": "true" }), "Setting up the board…");
  private toastTimer = 0;
  private promoting: ((type: number) => void) | null = null;

  constructor(private readonly root: HTMLElement) {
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
    root.append(h("div", { class: "stage" }, this.game.canvas, h("div", { class: "vignette", "aria-hidden": "true" }), this.hud, this.toast, this.loading, this.overlay));
    void this.game.board3d.ready.then(() => {
      this.loading.remove();
      this.updateHud();
      if (!this.hud.hidden) return;
      // the menu's pictures of the computer players need the model
      if (!this.overlay.hidden && this.overlay.classList.contains("menu")) this.showMenu();
    }, () => undefined);
    this.layout();
    window.addEventListener("resize", () => this.layout());
    window.addEventListener("keydown", e => this.onKey(e));
    window.addEventListener("pointerdown", () => unlockAudio(), { capture: true });
    account.subscribe(() => {
      if (this.game.mode.kind === "cpu" && !this.hud.hidden) {
        const you = this.game.mode.you > 0 ? 0 : 1;
        this.names[you] = this.myName();
        this.updateHud();
      }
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
    const pause = h("button", { class: "icon-btn", type: "button", "aria-label": "Pause", title: "Pause (Esc)", onclick: () => this.showPause() }, icon("menu"));
    this.undoBtn.addEventListener("click", () => this.takeBack());
    this.flipBtn.addEventListener("click", () => this.flip());
    const top = h("div", { class: "hud-top" }, h("div", { class: "hud-btns" }, pause, this.undoBtn, this.flipBtn), this.status);
    this.hud.append(top, this.farSeat, this.nearSeat);
  }

  private viewFlipped = false;
  private readonly farSeat = h("div", { class: "seat seat-far" });
  private readonly nearSeat = h("div", { class: "seat seat-near" });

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
      sfxTap();
      this.store();
      this.updateHud();
    }
  }

  /** A player's picture: your own character, a piece for the computer and for people without one. */
  private avatarFor(color: Color): Node {
    const g = this.game;
    const img = (p: number) => {
      const src = g.board3d.pieceImage(p, 96);
      return src ? h("img", { src, alt: "", draggable: "false" }) : h("span");
    };
    if (g.mode.kind === "cpu") {
      if (color === g.mode.you) {
        const look = myLook();
        return look ? svg(playerAvatar(look)) : img(6 * color);
      }
      return img(CPU_PIECE[g.mode.level] * color);
    }
    return img(6 * color);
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
      // grouped by piece, smallest first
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
    if (g.phase === "cpu") text = `${turnName} is thinking…`;
    else if (g.phase === "you" || g.phase === "moving") {
      const who = cpu ? (yours ? "Your move" : `${turnName} to move`) : `${turnName} to move`;
      text = g.check ? `Check! ${who}` : who;
    }
    if (g.phase === "over") text = "";
    const lastSan = g.sans[g.sans.length - 1];
    this.status.replaceChildren(
      h("span", { class: "status-main" }, text),
      lastSan && g.phase !== "idle" ? h("span", { class: "status-last" }, `${Math.ceil(g.sans.length / 2)}.${g.sans.length % 2 ? "" : ".."} ${lastSan}`) : "",
    );
    this.status.classList.toggle("check", g.check && g.phase !== "over");
    const movesMade = g.chess.plies > 0;
    this.undoBtn.disabled = !movesMade || g.phase === "moving" || g.phase === "over";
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
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
    this.hud.hidden = false;
    this.game.start(mode, moves, fen);
    this.updateHud();
    this.clock.start(moves.length === 0);
    this.note("Playing");
    if (!moves.length) {
      if (mode.kind === "cpu") this.say(mode.you > 0 ? "You play white: your move" : `You play black: ${names[0]} moves first`);
      else this.say(`${names[0]} plays white and moves first`);
    }
    this.store();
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
    if (cpu) addResult(cpu.level, winner === 0 ? "drawn" : youWon ? "won" : "lost");
    const winnerName = winner ? this.names[winner > 0 ? 0 : 1] : "";
    this.note(winner === 0 ? "Draw" : cpu ? (youWon ? "You won" : `${winnerName} won`) : `${winnerName} won`);
    sfxResult(winner === 0 ? null : cpu ? !!youWon : true);
    window.setTimeout(() => this.showOver(status, winner), 1100);
  }

  /** Ask which piece a pawn on the last rank becomes. */
  private askPromotion(color: Color): Promise<number> {
    return new Promise(resolve => {
      this.promoting = resolve;
      const pick = (type: number) => {
        this.promoting = null;
        this.overlay.hidden = true;
        this.overlay.replaceChildren();
        resolve(type);
      };
      const choices = [[QUEEN, "Queen"], [ROOK, "Rook"], [BISHOP, "Bishop"], [KNIGHT, "Knight"]] as const;
      this.open("dim",
        h("div", { class: "sheet promo" },
          h("h2", {}, "Your pawn becomes…"),
          h("div", { class: "promo-row" }, ...choices.map(([t, name]) =>
            h("button", { class: "promo-btn", type: "button", "aria-label": name, onclick: () => { sfxTap(); pick(t); } },
              h("img", { src: this.game.board3d.pieceImage(t * color, 128), alt: "", draggable: "false" }),
              h("span", {}, name)))),
          this.btn("Cancel", () => pick(0), "btn btn-ghost")));
    });
  }

  // ————— overlays —————

  private open(cls: string, ...children: (Node | string)[]): void {
    this.overlay.className = `overlay ${cls}`;
    this.overlay.replaceChildren(...children);
    this.overlay.hidden = false;
  }

  private close(): void {
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
  }

  private btn(label: string, onclick: () => void, cls = "btn"): HTMLButtonElement {
    return h("button", { class: cls, type: "button", onclick: () => { sfxTap(); onclick(); } }, label);
  }

  /** A row of choices where one is picked. */
  private segmented<T extends string>(label: string, options: { value: T; label: string }[], value: T, onPick: (v: T) => void): HTMLElement {
    const group = h("div", { class: "seg", role: "radiogroup", "aria-label": label });
    const paint = (v: T) => group.querySelectorAll("button").forEach(b => b.setAttribute("aria-checked", String(b.dataset.v === v)));
    for (const o of options) {
      group.append(h("button", { type: "button", role: "radio", "data-v": o.value, onclick: () => { sfxTap(); paint(o.value); onPick(o.value); } }, o.label));
    }
    paint(value);
    return group;
  }

  showMenu(): void {
    this.hud.hidden = true;
    this.clock.stop();
    if (this.game.phase !== "idle") this.game.start({ kind: "local" }, [], START_FEN, false);
    this.game.board3d.setSide(1);
    const saved = loadGame();
    const stats = loadStats();
    let tab: "cpu" | "local" = this.game.mode.kind === "local" && this.names[0] !== "White" ? "local" : "cpu";
    let level: Level = this.settings.level;
    let color: ColorChoice = this.settings.color;

    const recordText = () => {
      const r = stats[level];
      if (!r.played) return `${CPU_NAMES[level]} hasn't played you yet`;
      return `You've won ${r.won} of ${r.played} against ${CPU_NAMES[level]}${r.drawn ? ` (${r.drawn} drawn)` : ""}`;
    };
    const record = h("p", { class: "muted small" }, recordText());
    const faces = h("div", { class: "foes" }, ...LEVELS.map(l => {
      const src = this.game.board3d.pieceImage(-CPU_PIECE[l], 96);
      const b = h("button", { type: "button", class: "foe", role: "radio", "data-v": l, "aria-label": `${CPU_NAMES[l]}, ${LEVEL_NAMES[l]}` },
        src ? h("img", { src, alt: "", draggable: "false" }) : h("span", { class: "foe-blank" }),
        h("span", { class: "foe-name" }, CPU_NAMES[l]),
        h("span", { class: "foe-level" }, LEVEL_NAMES[l]));
      b.addEventListener("click", () => {
        sfxTap();
        level = l;
        this.save({ level: l });
        paintFoes();
        record.textContent = recordText();
      });
      return b;
    }));
    const paintFoes = () => faces.querySelectorAll<HTMLElement>(".foe").forEach(b => b.setAttribute("aria-checked", String(b.dataset.v === level)));
    paintFoes();
    const cpuPanel = h("div", { class: "panel" },
      h("div", { class: "field-label" }, "Opponent"),
      faces,
      record,
      h("div", { class: "opt" }, h("span", { class: "field-label" }, "You play"),
        this.segmented("Your colour", [{ value: "white", label: "White" }, { value: "black", label: "Black" }, { value: "random", label: "Either" }], color, v => {
          color = v;
          this.save({ color: v });
        })),
    );

    const p1 = h("input", { class: "input", maxlength: 16, value: this.myName() === "You" ? "Player 1" : this.myName(), "aria-label": "White's name" });
    const p2 = h("input", { class: "input", maxlength: 16, value: "Player 2", "aria-label": "Black's name" });
    const localPanel = h("div", { class: "panel", hidden: true },
      h("div", { class: "names" }, h("label", { class: "field-label" }, "White", p1), h("label", { class: "field-label" }, "Black", p2)),
      h("div", { class: "opt" }, h("span", { class: "field-label" }, "Turn the board each move"),
        this.segmented("Turn the board", [{ value: "on", label: "On" }, { value: "off", label: "Off" }], this.settings.turnBoard ? "on" : "off", v => this.save({ turnBoard: v === "on" }))),
      h("p", { class: "muted small" }, "Take turns on this device."),
    );

    const showTab = (t: "cpu" | "local") => {
      tab = t;
      cpuPanel.hidden = t !== "cpu";
      localPanel.hidden = t !== "local";
    };
    const tabs = this.segmented("Mode", [{ value: "cpu", label: "Computer" }, { value: "local", label: "Two players" }], tab, showTab);
    showTab(tab);

    const play = this.btn("Play", () => {
      unlockAudio();
      if (saved) clearGame();
      if (tab === "cpu") {
        const you: Color = color === "white" ? 1 : color === "black" ? -1 : Math.random() < 0.5 ? 1 : -1;
        const names: [string, string] = you > 0 ? [this.myName(), CPU_NAMES[level]] : [CPU_NAMES[level], this.myName()];
        this.play({ kind: "cpu", level, you }, names);
      } else {
        const clean = (s: string, d: string) => s.trim().slice(0, 16) || d;
        this.play({ kind: "local" }, [clean(p1.value, "Player 1"), clean(p2.value, "Player 2")]);
      }
    }, "btn btn-accent btn-big");

    const cont = saved
      ? h("div", { class: "continue" },
        h("div", {},
          h("div", { class: "continue-title" }, "Unfinished game"),
          h("div", { class: "muted small" }, `${saved.mode.kind === "cpu" ? `vs ${CPU_NAMES[saved.mode.level]}` : `${saved.names[0]} vs ${saved.names[1]}`} · move ${Math.floor(saved.moves.length / 2) + 1}`)),
        this.btn("Continue", () => { unlockAudio(); this.resume(saved); }, "btn"))
      : null;

    const soundBtn = h("button", { class: "icon-btn", type: "button", "aria-label": "Sound", "aria-pressed": String(this.settings.sound) }, icon(this.settings.sound ? "soundOn" : "soundOff"));
    soundBtn.addEventListener("click", () => {
      this.save({ sound: !this.settings.sound });
      soundBtn.setAttribute("aria-pressed", String(this.settings.sound));
      soundBtn.replaceChildren(icon(this.settings.sound ? "soundOn" : "soundOff"));
      sfxTap();
    });
    const helpBtn = h("button", { class: "icon-btn", type: "button", "aria-label": "How to play", onclick: () => this.showHelp() }, icon("help"));

    this.open("menu",
      h("div", { class: "menu-top" },
        h("a", { class: "back-link", href: launcherUrl() }, icon("back", 18), PLATFORM.name),
        h("div", { class: "menu-tools" }, helpBtn, soundBtn)),
      h("div", { class: "menu-card" },
        h("h1", { class: "title" }, TITLE),
        h("p", { class: "subtitle" }, "Chess on a carved wooden set"),
        cont ?? "",
        tabs, cpuPanel, localPanel, play),
      this.credit(),
    );
  }

  /** Credit for the chess set, and the terms its licence asks us to post. */
  private credit(): HTMLElement {
    return h("p", { class: "credit" },
      "Chess set: ", h("a", { href: MODEL_PAGE, target: "_blank", rel: "noopener" }, "“Chess Set”"),
      " by Maxime Gerardin, used under the Sketchfab Free Standard licence, modified. ",
      "The 3D model is part of this game only: it may not be extracted, downloaded or reused on its own.");
  }

  private showPause(): void {
    if (this.hud.hidden) return;
    if (this.game.phase === "over") { this.showMenu(); return; }
    sfxTap();
    const g = this.game;
    this.open("dim",
      h("div", { class: "sheet" },
        h("h2", {}, "Paused"),
        this.btn("Resume", () => this.close(), "btn btn-accent btn-big"),
        h("div", { class: "opt" }, h("span", {}, "Sound"),
          this.segmented("Sound", [{ value: "on", label: "On" }, { value: "off", label: "Off" }], this.settings.sound ? "on" : "off", v => this.save({ sound: v === "on" }))),
        g.mode.kind === "local"
          ? h("div", { class: "opt" }, h("span", {}, "Turn the board"),
            this.segmented("Turn the board", [{ value: "on", label: "Each move" }, { value: "off", label: "Off" }], this.settings.turnBoard ? "on" : "off", v => { this.save({ turnBoard: v === "on" }); this.applySide(); }))
          : "",
        h("div", { class: "row" },
          this.btn("How to play", () => this.showHelp(() => this.showPause())),
          this.btn("Resign", () => this.confirmResign())),
        this.btn("Quit to menu", () => this.showMenu(), "btn btn-ghost"),
      ));
  }

  private confirmResign(): void {
    const g = this.game;
    const loser: Color = g.mode.kind === "cpu" ? g.mode.you : g.chess.turn;
    const who = g.mode.kind === "cpu" ? "You resign" : `${this.names[loser > 0 ? 0 : 1]} resigns`;
    this.open("dim",
      h("div", { class: "sheet" },
        h("h2", {}, "Resign?"),
        h("p", { class: "muted", style: "text-align:center;margin:0" }, `${who} and the game ends.`),
        h("div", { class: "row" },
          this.btn("Keep playing", () => this.close(), "btn btn-primary"),
          this.btn("Resign", () => {
            this.close();
            g.stop();
            g.phase = "over";
            this.resigned = loser;
            this.over("checkmate", -loser as Color);
          }))));
  }

  private resigned: Color | 0 = 0;

  private showHelp(back?: () => void): void {
    const close = back ?? (() => this.showMenu());
    const rows: [string, string][] = [
      ["Move a piece", "Tap one of your pieces to see where it can go (dots, and rings round pieces you can take), then tap a square. Or drag the piece there."],
      ["Take back", "The curled arrow takes back your last move. Against the computer, its reply goes too."],
      ["Turn the board", "The circling arrows turn the board round to look from the other side."],
      ["Special moves", "Castling: move your king two squares towards a rook. En passant and promotion work as in real chess; a pawn reaching the far end becomes the piece you pick."],
      ["Winning", "Checkmate the other king: put it in check with no way out. A game is drawn by stalemate, three repeats of a position, fifty moves without a capture or pawn move, or too little left to mate."],
      ["Keys", "Esc pauses, Z takes back, F turns the board."],
    ];
    this.open(this.hud.hidden ? "menu" : "dim",
      h("div", { class: "sheet help" },
        h("h2", {}, "How to play"),
        h("dl", {}, ...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
        this.btn("Got it", close, "btn btn-accent btn-big")));
  }

  private showOver(status: Status, winner: Color | 0): void {
    const g = this.game;
    const cpu = g.mode.kind === "cpu" ? g.mode : null;
    const winnerName = winner ? this.names[winner > 0 ? 0 : 1] : "";
    let title: string;
    if (winner === 0) title = "Draw";
    else if (cpu) title = winner === cpu.you ? "You win!" : `${winnerName} wins`;
    else title = `${winnerName} wins!`;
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
    const stats = cpu ? loadStats()[cpu.level] : null;
    this.open("dim",
      h("div", { class: "sheet over" },
        h("div", { class: "over-avatar" }, winner ? this.avatarFor(winner) : this.avatarFor(1)),
        h("h2", {}, title),
        reason ? h("p", { class: "muted" }, reason) : "",
        h("p", { class: "muted small" }, `${g.sans.length ? Math.ceil(g.sans.length / 2) : 0} moves`),
        stats ? h("p", { class: "muted small" }, `You've won ${stats.won} of ${stats.played} against ${CPU_NAMES[cpu!.level]}`) : "",
        this.btn("Play again", () => {
          // swap colours for the next game
          const mode: Mode = cpu ? { ...cpu, you: (this.settings.color === "random" ? (Math.random() < 0.5 ? 1 : -1) : -cpu.you) as Color } : { kind: "local" };
          const names: [string, string] = cpu ? (mode.kind === "cpu" && mode.you > 0 ? [this.myName(), CPU_NAMES[cpu.level]] : [CPU_NAMES[cpu.level], this.myName()]) : [this.names[1], this.names[0]];
          this.play(mode, names);
        }, "btn btn-accent btn-big"),
        h("div", { class: "row" },
          this.btn("Look at the board", () => this.close()),
          this.btn("Menu", () => this.showMenu())),
      ));
  }

  private onKey(e: KeyboardEvent): void {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (e.key === "Escape") {
      if (this.promoting) return;
      if (this.game.key(e)) return;
      if (!this.overlay.hidden && !this.hud.hidden && this.game.phase !== "over") { this.close(); return; }
      if (!this.hud.hidden && this.game.phase !== "over") this.showPause();
      else if (!this.hud.hidden && this.overlay.hidden && this.game.phase === "over") this.showMenu();
      return;
    }
    if (!this.overlay.hidden || this.hud.hidden) return;
    if (e.key === "z" || e.key === "Z") this.takeBack();
    else if (e.key === "f" || e.key === "F") this.flip();
  }
}
