import { PLATFORM, account, avatarImg, forgetActivity, recordActivity } from "@joanagame/shared";
import { Menu, type MenuItem } from "@joanagame/shared/menu";
import { earnTrophies, setCount, startTrophySync } from "@joanagame/shared/trophies";
import type { Level } from "../core/ai";
import { BISHOP, KNIGHT, QUEEN, ROOK, START_FEN, type Color, type Status } from "../core/chess";
import { Game, type Mode } from "../game/Game";
import { setSound, sfxResult, sfxTap, unlockAudio } from "../ui/audio";
import { CPU_NAMES, CPU_PIECE, playerAvatar } from "../ui/avatars";
import { h, icon } from "../ui/dom";
import { PlayClock, launcherUrl } from "./platform";
import {
  answer, challenge, endGame, friends, isAround, loadOnline, me, myOnlineGames, onlineState, opponent, opponentId, sendMove, sideOf, watch,
  type OnlineGame, type Opponent,
} from "./online";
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
  /** The online game being played: the server's copy, your colour, your friend, and how to stop following it. */
  private online: { game: OnlineGame; you: Color; opp: Opponent; stop: () => void } | null = null;
  /** Following a challenge that hasn't been answered yet (stops it). */
  private waiting: (() => void) | null = null;
  /** The colour asked for in challenges. */
  private onlineColor: "white" | "black" | "random" = "random";
  /** The game ended with a draw both players agreed to. */
  private agreed = false;

  constructor(private readonly root: HTMLElement) {
    startTrophySync();
    setSound(this.settings.sound);
    this.game = new Game({
      update: () => this.updateHud(),
      over: (status, winner) => this.over(status, winner),
      promote: color => this.askPromotion(color),
      moved: (move, ply) => this.sendOnline(move, ply),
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
    const params = new URLSearchParams(location.search);
    const join = params.get("online");
    if (join && /^[0-9a-f-]{36}$/i.test(join)) void this.openOnline(join);
    else if (params.has("continue") && saved) this.resume(saved);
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
    const base: Color = g.mode.kind !== "local" ? g.mode.you : g.turnBoard ? g.chess.turn : 1;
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
    if (g.mode.kind === "online") return color === g.mode.you ? playerAvatar() : avatarImg(this.online?.opp.pic ?? 1, 48);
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
    const cpu = g.mode.kind !== "local";
    const yours = cpu && c.turn === (g.mode as { you: Color }).you;
    let text = "";
    if (g.phase === "cpu") text = `${turnName} is thinking`;
    else if (g.phase === "them") {
      const away = this.online && isAround(this.online.opp.id) === false;
      text = `${g.check ? "Check · " : ""}Waiting for ${turnName}${away ? " · away" : ""}`;
    } else if (g.phase === "you" || g.phase === "moving") {
      const who = cpu && yours ? "Your move" : `${turnName} to move`;
      text = g.check ? `Check · ${who}` : who;
    }
    // (a draw offer stands until the next move: it stays in sight, not only in a passing notice)
    const offer = g.phase !== "over" && this.online?.game.draw_offer;
    // (first, so a narrow screen that cuts the line short still shows it)
    if (offer && text) text = `${offer === me() ? "Draw offered" : `${this.online!.opp.name} offers a draw`} · ${text}`;
    const lastSan = g.sans[g.sans.length - 1];
    this.status.replaceChildren(
      h("span", { class: "status-main" }, text),
      lastSan && g.phase !== "idle" ? h("span", { class: "status-last" }, `${Math.ceil(g.sans.length / 2)}.${g.sans.length % 2 ? "" : ".."} ${lastSan}`) : "",
    );
    this.status.classList.toggle("check", g.check && g.phase !== "over");
    this.undoBtn.disabled = g.chess.plies === 0 || g.phase === "moving" || g.phase === "over";
    this.undoBtn.hidden = g.mode.kind === "online";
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
      if (mode.kind !== "local") this.say(mode.you > 0 ? "You play white. Your move" : `You play black. ${names[0]} moves first`);
      else this.say(`${names[0]} plays white and moves first`);
    } else if (mode.kind === "online") this.say(this.game.humanTurn ? "Your move" : `${names[this.game.chess.turn > 0 ? 0 : 1]} to move`);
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
    if (m.kind === "online") return `vs ${this.online?.opp.name ?? "a friend"} (online)`;
    return m.kind === "cpu" ? `vs ${CPU_NAMES[m.level]} (${LEVEL_NAMES[m.level]})` : `${this.names[0]} vs ${this.names[1]}`;
  }

  private note(detail: string): void {
    const m = this.game.mode;
    if (m.kind === "online") {
      const resume = `?online=${m.id}`;
      if (detail !== "Playing") forgetActivity(GAME_ID, resume);
      recordActivity({ game: GAME_ID, title: this.title(), detail, resume: detail === "Playing" ? resume : undefined });
      return;
    }
    if (detail !== "Playing") forgetActivity(GAME_ID, "?continue");
    recordActivity({ game: GAME_ID, title: this.title(), detail, resume: detail === "Playing" ? "?continue" : undefined });
  }

  private store(): void {
    const g = this.game;
    if (g.phase === "over" || g.phase === "idle" || g.mode.kind === "online") return;
    saveGame({ mode: g.mode, names: this.names, fen: g.startFen, moves: g.moves, at: Date.now() });
  }

  private over(status: Status, winner: Color | 0, told = false): void {
    const g = this.game;
    const net = g.mode.kind === "online" ? g.mode : null;
    // the server hears how it ended from the board that saw it (the other player's says the same; the second is ignored)
    if (net && !told && !this.resigned) void endGame(net.id, status, winner === 0 ? "draw" : winner > 0 ? "white" : "black").catch(() => undefined);
    if (net) { this.online?.stop(); } else clearGame();
    this.clock.stop();
    const cpu = g.mode.kind !== "local" ? g.mode : null;
    const youWon = cpu ? winner === cpu.you : null;
    const stats = cpu?.kind === "cpu" ? addResult(cpu.level, winner === 0 ? "drawn" : youWon ? "won" : "lost") : null;
    this.trophies(status, winner, cpu?.kind === "cpu" ? cpu : null, stats);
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
      const net = this.game.mode.kind === "online" ? this.game.mode : null;
      if (net && winner === net.you && this.game.chess.plies >= 2) ids.push("online-win");
    } else {
      ids.push("first-game");
      // (the launcher shows how far along "Ten wins" and "Orion's match" you are)
      setCount(GAME_ID, "wins", stats.easy.won + stats.normal.won + stats.hard.won);
      setCount(GAME_ID, "orion-wins", stats.hard.won);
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
    this.leaveOnline();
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
      { label: "Play a friend online", desc: `Challenge a friend on ${PLATFORM.name}. Each of you plays on your own device.`, run: () => void this.showOnline() },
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
    const net = g.mode.kind === "online" ? this.online : null;
    const offered = net?.game.draw_offer;
    const items: MenuItem[] = [
      { label: "Resume", desc: "Back to the board.", run: resume },
      net
        ? {
          label: offered && offered !== me() ? "Accept the draw" : "Offer a draw",
          tag: offered === me() ? "offered" : undefined,
          desc: offered && offered !== me() ? `${net.opp.name} offered a draw. Accept it and the game ends level.` : offered ? `Waiting for ${net.opp.name} to answer. It lapses when they move.` : `Ask ${net.opp.name} to call it a draw. It lapses when they move.`,
          disabled: offered === me(),
          run: () => { resume(); void endGame(net.game.id, "draw").then(() => { if (!offered) this.say("Draw offered"); }, e => this.say((e as Error).message)); },
        }
        : { label: "Take back a move", desc: g.mode.kind === "cpu" ? "Your last move and the computer's reply both go." : "The last move goes.", disabled: g.chess.plies === 0, run: () => { this.takeBack(); resume(); } },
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
      { label: "Resign", desc: g.mode.kind !== "local" ? "Give up this game." : "The player to move gives up.", run: () => this.confirmResign() },
      { label: "Quit to main menu", desc: net ? `The game waits for you both: carry on from Play a friend online.` : "Your game is saved: you can continue it later.", run: () => this.showMenu() },
    );
    this.menu.show({ kicker: TITLE, title: "Paused", head: "Pause menu", items, back: resume, dim: true });
  }

  private confirmResign(): void {
    const g = this.game;
    const loser: Color = g.mode.kind !== "local" ? g.mode.you : g.chess.turn;
    const who = g.mode.kind !== "local" ? "You resign" : `${this.names[loser > 0 ? 0 : 1]} resigns`;
    this.menu.show({
      kicker: TITLE, title: "Resign?", head: who, dim: true,
      back: () => this.showPause(),
      items: [
        { label: "Keep playing", run: () => this.menu.hide() },
        {
          label: "Resign", desc: "The game ends and counts as a loss.",
          run: () => {
            this.menu.hide();
            if (g.mode.kind === "online") void endGame(g.mode.id, "resign").catch(() => undefined);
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
    if (g.mode.kind === "online") return this.showOnlineOver(status, winner, g.mode);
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

  // ————— online, against a friend —————

  /** Online play: your games going on, and your friends to challenge. */
  private async showOnline(): Promise<void> {
    this.leaveOnline();
    const back = () => this.showMenu();
    await this.accountKnown();
    const state = onlineState();
    if (state !== "ready") {
      this.menu.show({
        kicker: PLATFORM.name, title: TITLE, head: "Play a friend online", back,
        items: state === "off"
          ? [{ label: "Not available here", desc: "Online play needs accounts, which this copy of the site doesn't have.", run: () => undefined }, { label: "Back", run: back }]
          : [
            { label: `Sign in on ${PLATFORM.name}`, desc: "Online play is between friends: sign in (it's free), add a friend in Social, then challenge them here.", run: () => { location.href = launcherUrl(); } },
            { label: "Back", run: back },
          ],
      });
      return;
    }
    this.menu.show({ kicker: PLATFORM.name, title: TITLE, head: "Play a friend online", back, items: [{ label: "Loading…", desc: "Finding your games and friends.", run: () => undefined }] });
    let games: OnlineGame[] = [];
    let problem = "";
    try { games = await myOnlineGames(); } catch (e) { problem = (e as Error).message; }
    if (!this.hud.hidden) return; // (started something meanwhile)
    const gameItems: MenuItem[] = [];
    for (const g of games) {
      const opp = await opponent(opponentId(g));
      const you = sideOf(g);
      const yourTurn = g.status === "playing" && (g.moves.length % 2 === 0 ? 1 : -1) === you;
      const tag = g.status === "invited" ? (g.created_by === me() ? "waiting" : "challenge!") : yourTurn ? "your move" : "their move";
      gameItems.push({
        label: `vs ${opp.name}`, tag, image: avatarImg(opp.pic, 64).src,
        desc: g.status === "invited"
          ? (g.created_by === me() ? `Waiting for ${opp.name} to accept your challenge.` : `${opp.name} challenges you. You'd play ${you > 0 ? "white" : "black"}.`)
          : `You play ${you > 0 ? "white" : "black"} · move ${Math.floor(g.moves.length / 2) + 1}.`,
        run: () => void this.openOnline(g.id),
      });
    }
    const list = friends().sort((a, b) => Number(b.online) - Number(a.online) || a.display_name.localeCompare(b.display_name));
    const friendItems: MenuItem[] = list.map(f => ({
      label: f.display_name, image: avatarImg(f.pic, 64).src,
      tag: f.online ? (f.playing === GAME_ID ? "in chess" : "online") : undefined,
      desc: `Challenge ${f.display_name}. They get a message to join, and the game starts when they accept.${f.online ? "" : " (They're away: they can answer later.)"}`,
      run: () => void this.sendChallenge(f.id),
    }));
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, head: "Play a friend online", back,
      items: [
        ...(problem ? [{ label: "Can't play online right now", desc: problem, run: () => void this.showOnline() }] : []),
        ...gameItems,
        {
          kind: "option", label: "You play", value: this.onlineColor,
          options: [{ value: "white", label: "White" }, { value: "black", label: "Black" }, { value: "random", label: "Either" }],
          desc: "Your colour in a challenge you send. Either: a coin toss.",
          change: v => { this.onlineColor = v as typeof this.onlineColor; },
        },
        ...(friendItems.length ? friendItems : [{ label: "Add a friend", desc: `You can challenge your friends on ${PLATFORM.name}. Add one in Social first.`, run: () => { location.href = `${launcherUrl()}social`; } }]),
        { label: "Back", run: back },
      ],
    });
  }

  /** Wait until it's known whether you're signed in. */
  private accountKnown(): Promise<void> {
    if (account.state.status !== "loading") return Promise.resolve();
    return new Promise(resolve => {
      const off = account.subscribe(s => {
        if (s.status === "loading") return;
        queueMicrotask(() => off());
        resolve();
      });
    });
  }

  private async sendChallenge(friend: string, rematch?: string, color = this.onlineColor): Promise<void> {
    unlockAudio();
    this.menu.show({ kicker: PLATFORM.name, title: TITLE, head: "Challenge", items: [{ label: "Sending…", run: () => undefined }] });
    try {
      const id = await challenge(friend, color, rematch);
      await this.openOnline(id);
    } catch (e) {
      this.menu.show({
        kicker: PLATFORM.name, title: TITLE, head: "Challenge",
        back: () => void this.showOnline(),
        items: [{ label: "Couldn't send it", desc: (e as Error).message, run: () => void this.showOnline() }, { label: "Back", run: () => void this.showOnline() }],
      });
    }
  }

  /** Open an online game by its id (a challenge to answer, one to wait on, one to play or one that ended). */
  private async openOnline(id: string): Promise<void> {
    this.leaveOnline();
    await this.accountKnown();
    if (onlineState() !== "ready") return void this.showOnline();
    let g: OnlineGame | null = null;
    let problem = "This game couldn't be found. It may have been taken back.";
    try { g = await loadOnline(id); } catch (e) { problem = (e as Error).message; }
    if (!g || !sideOf(g)) {
      this.menu.show({ kicker: PLATFORM.name, title: TITLE, head: "Online game", back: () => void this.showOnline(), items: [{ label: "Can't open it", desc: problem, run: () => void this.showOnline() }, { label: "Back", run: () => void this.showOnline() }] });
      return;
    }
    const opp = await opponent(opponentId(g));
    const you = sideOf(g) as Color;
    if (g.status === "playing") return this.startOnline(g, opp);
    if (g.status === "invited" && g.created_by === me()) return this.showWaiting(g, opp);
    if (g.status === "invited") {
      this.menu.show({
        kicker: PLATFORM.name, title: TITLE, head: `${opp.name} challenges you`, subtitle: `You play ${you > 0 ? "white" : "black"}`,
        back: () => void this.showOnline(),
        items: [
          { label: "Accept", desc: "Start the game now. You'll each play on your own device.", run: () => void answer(g!.id, true).then(() => this.openOnline(g!.id), e => this.say((e as Error).message)) },
          { label: "Decline", desc: `${opp.name} will see you said no.`, run: () => void answer(g!.id, false).then(() => this.showOnline(), () => this.showOnline()) },
        ],
      });
      return;
    }
    if (g.status === "over") {
      // the final position, and how it ended
      this.names = you > 0 ? [this.myName(), opp.name] : [opp.name, this.myName()];
      this.online = { game: g, you, opp, stop: () => undefined };
      this.viewFlipped = false;
      this.menu.hide();
      this.hud.hidden = false;
      this.game.start({ kind: "online", id: g.id, you }, g.moves, START_FEN, false);
      this.game.end();
      this.showOnlineOver(this.statusOf(g), this.winnerOf(g), { kind: "online", id: g.id, you });
      return;
    }
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, head: "Online game", back: () => void this.showOnline(),
      items: [{ label: g.created_by === me() ? `${opp.name} declined` : "Taken back", desc: g.created_by === me() ? "Maybe another time. Challenge someone else?" : `${opp.name} took the challenge back.`, run: () => void this.showOnline() }],
    });
  }

  /** Your challenge is out: wait for the answer. */
  private showWaiting(g: OnlineGame, opp: Opponent): void {
    const cancel = () => { this.leaveOnline(); void answer(g.id, false).catch(() => undefined).then(() => this.showOnline()); };
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, head: `Waiting for ${opp.name}`,
      subtitle: `You play ${sideOf(g) > 0 ? "white" : "black"}`,
      back: () => { this.leaveOnline(); void this.showOnline(); },
      items: [
        { label: isAround(opp.id) ? `${opp.name} is online` : `${opp.name} is away`, desc: `They've been sent a message to join. The game starts here as soon as they accept${isAround(opp.id) ? "" : ", even if that's later: it waits in Play a friend online"}.`, run: () => undefined },
        { label: "Take the challenge back", run: cancel },
        { label: "Back", desc: "The challenge stays open.", run: () => { this.leaveOnline(); void this.showOnline(); } },
      ],
    });
    this.waiting = watch(g.id, next => {
      if (next.status === "playing") { this.leaveOnline(); this.startOnline(next, opp); sfxResult(true); }
      else if (next.status === "declined") { this.leaveOnline(); void this.openOnline(g.id); }
    });
  }

  /** Play an online game from where it stands. */
  private startOnline(g: OnlineGame, opp: Opponent): void {
    unlockAudio();
    const you = sideOf(g) as Color;
    const stop = watch(g.id, next => this.fromServer(next));
    this.online = { game: g, you, opp, stop };
    this.agreed = false;
    this.tookBack = false;
    this.play({ kind: "online", id: g.id, you }, you > 0 ? [this.myName(), opp.name] : [opp.name, this.myName()], g.moves);
  }

  /** Stop following any online game or challenge. */
  private leaveOnline(): void {
    this.waiting?.();
    this.waiting = null;
    this.online?.stop();
    this.online = null;
  }

  /** Your move, to the server; if it's refused, the board goes back to the server's. */
  private sendOnline(move: string, ply: number): void {
    const o = this.online;
    if (!o) return;
    void sendMove(o.game.id, ply, move).catch(async e => {
      this.say(`Your move didn't go through: ${(e as Error).message}`);
      const g = await loadOnline(o.game.id).catch(() => null);
      if (g && this.online === o) this.resync(g);
    });
  }

  /** The server's copy changed: play your friend's move, or catch up, or end. */
  private fromServer(g: OnlineGame): void {
    const o = this.online;
    if (!o) return;
    const hadOffer = o.game.draw_offer;
    o.game = g;
    if (g.draw_offer && g.draw_offer !== me() && g.draw_offer !== hadOffer && g.status === "playing") {
      this.say(`${o.opp.name} offers a draw. Accept it in the menu`);
      sfxTap();
    }
    this.catchUp();
    if (g.status === "over" && this.game.phase !== "over" && (g.reason === "resign" || g.reason === "agreed")) {
      // they resigned, or the draw was agreed
      this.game.end();
      if (g.reason === "resign") this.resigned = (g.result === "white" ? -1 : 1) as Color;
      else this.agreed = true;
      this.over(this.statusOf(g), this.winnerOf(g), true);
    }
    this.updateHud();
  }

  /** Bring the board level with the server's moves: one new move animates; anything else jumps. */
  private catchUp(): void {
    const o = this.online;
    if (!o) return;
    const g = this.game;
    if (g.phase === "moving") { window.setTimeout(() => this.catchUp(), 250); return; }
    const local = g.moves, remote = o.game.moves;
    const same = remote.slice(0, Math.min(local.length, remote.length)).every((m, i) => m === local[i]);
    if (same && remote.length === local.length + 1 && g.phase === "them") {
      if (!g.remoteMove(remote[local.length])) this.resync(o.game);
    } else if (!same || remote.length > local.length + 1) this.resync(o.game);
  }

  private resync(server: OnlineGame): void {
    const o = this.online;
    if (!o) return;
    o.game = server;
    this.game.start({ kind: "online", id: server.id, you: o.you }, server.moves);
    this.updateHud();
  }

  private statusOf(g: OnlineGame): Status {
    const known: Status[] = ["checkmate", "stalemate", "fifty", "repetition", "material"];
    return known.includes(g.reason as Status) ? (g.reason as Status) : g.result === "draw" ? "stalemate" : "checkmate";
  }

  private winnerOf(g: OnlineGame): Color | 0 {
    return g.result === "white" ? 1 : g.result === "black" ? -1 : 0;
  }

  /** The end of an online game: who won and why, and a rematch. */
  private showOnlineOver(status: Status, winner: Color | 0, mode: Extract<Mode, { kind: "online" }>): void {
    const o = this.online;
    const name = o?.opp.name ?? "Your friend";
    const g = o?.game;
    const title = winner === 0 ? "Draw" : winner === mode.you ? "You win" : `${name} wins`;
    const reasons: Record<Status, string> = {
      checkmate: "Checkmate", stalemate: "Stalemate", repetition: "The same position three times",
      fifty: "Fifty moves without a capture or a pawn move", material: "Not enough pieces left to checkmate", play: "",
    };
    let reason = reasons[status];
    if (g?.reason === "resign" || this.resigned) reason = (g?.result ? (g.result === "white" ? -1 : 1) : this.resigned) === mode.you ? "You resigned" : `${name} resigned`;
    if (g?.reason === "agreed" || this.agreed) reason = "Draw agreed";
    this.resigned = 0;
    this.agreed = false;
    const moves = this.game.sans.length ? Math.ceil(this.game.sans.length / 2) : 0;
    this.menu.show({
      kicker: reason, title, subtitle: `${moves} moves · online against ${name}`, head: "Game over",
      items: [
        ...(o ? [{ label: "Rematch", desc: `Challenge ${name} again, with the colours swapped.`, run: () => void this.sendChallenge(o.opp.id, mode.id, mode.you > 0 ? "black" : "white") }] : []),
        { label: "See the board", desc: "Look at the final position. The menu button brings you back.", run: () => this.menu.hide() },
        { label: "Play a friend online", run: () => void this.showOnline() },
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
