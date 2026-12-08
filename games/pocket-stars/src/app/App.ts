import { Menu, type MenuItem } from "@joanagame/shared/menu";
import { PLATFORM, account, forgetActivity, myLook, recordActivity } from "@joanagame/shared";
import type { Level } from "../core/ai";
import { newMatch, type Match } from "../core/match";
import { groupOf, other, type Outcome, type Seat } from "../core/rules";
import { Game, type Seats } from "../game/Game";
import { ballImage, cueImage, drawRoller, drawSpin, faceImage } from "../game/three/hud3d";
import { setSound, sfxBack, sfxChat, sfxCoins, sfxMove, sfxResult, sfxTap, unlockAudio } from "../ui/audio";
import { EMOJIS, PHRASES, cpuReplies, cpuSays, type ChatEvent, type ChatMessage } from "./chat";
import { CPU_NAMES, playerAvatar } from "../ui/avatars";
import { H, W } from "../core/table";
import { RAIL } from "../game/render";
import { h, icon, svg } from "../ui/dom";
import { PlayClock, launcherUrl } from "./platform";
import { PAYOUT, balance, betChoices, earn, money, moneyIcon, spend } from "./wallet";
import {
  CLOTHS, CUES, addResult, clearMatch, clothOf, cueOf, loadMatch, loadSettings, loadStats, saveMatch, saveSettings,
  type Mode, type SavedMatch, type Settings,
} from "./store";

const GAME_ID = "pocket-stars";
const LEVELS: Level[] = ["easy", "normal", "hard"];
const LEVEL_NAMES: Record<Level, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const LEVEL_TEXT: Record<Level, string> = {
  easy: "Pip is learning: plenty of misses, and the odd lucky pot.",
  normal: "Nova pots the easy ones and plays safe when it can't.",
  hard: "Orion sees every angle and rarely leaves you a shot.",
};
const TITLE = "Pocket Stars";
/** The index of the row with this label (for coming back to the row you left from). */
const rowOf = (items: MenuItem[], label?: string): number | undefined => {
  const i = label ? items.findIndex(it => it.label === label) : -1;
  return i >= 0 ? i : undefined;
};
const HELP: [string, string][] = [
  ["Aim", "Drag on the table to turn the cue, or tap a ball or a spot to point straight at it. Arrow keys and the mouse wheel work too."],
  ["Fine aim", "Drag the ridged wheel on the right for tiny turns. Hold Shift with the arrows or the wheel for finer still."],
  ["Shoot", "Pull the power bar down and let go. Or hold Space and let go."],
  ["Spin", "Tap the white ball at the top right (or press S) and pick where the cue hits it: low to screw back, high to follow, left or right to bend off cushions."],
  ["Chat", "Tap the speech bubble by your name (or press T) to send a face or a quick line. Against the computer, its bubble button mutes what it says."],
  ["Ball in hand", "After a foul, drag the cue ball anywhere. For the break it goes behind the line."],
  ["Groups", "Pot a ball after the break to take that group: solids (1–7) or stripes (9–15)."],
  ["The black", "Clear your group, then tap a pocket to call it (it lights up gold) and sink the black there. The black early, or in the wrong pocket, loses."],
  ["Fouls", "Scratching, missing everything, hitting the other group first, or no ball reaching a cushion after the hit gives your opponent ball in hand."],
];

/** The whole game screen: the table canvas, the HUD around it, and the menus over it. */
export class App {
  readonly game: Game;
  private settings: Settings = loadSettings();
  private mode: Mode = { kind: "cpu", level: "normal" };
  private names: [string, string] = ["You", "Nova"];
  private firstBreak: Seat = 0;
  /** Money on this game (already out of the wallet). */
  private bet = 0;
  /** The bet on the game that just finished. */
  private lastBet = 0;
  private readonly stake = h("div", { class: "stake" });
  private readonly clock = new PlayClock(GAME_ID);

  private readonly hud = h("div", { class: "hud", hidden: true });
  /** Each player's name bar and ball rack, beside their picture. */
  private readonly sides: [HTMLElement, HTMLElement] = [h("div", { class: "pside" }), h("div", { class: "pside right" })];
  /** Each player's picture, framed; the one to play is lit. */
  private readonly faces: [HTMLElement, HTMLElement] = [h("div", { class: "face" }), h("div", { class: "face right" })];
  /** The pot between the two pictures: the bet, or a friendly game. */
  private readonly pot = h("div", { class: "pot" });
  /** Whose turn and what to do, in a pill on the near rail. */
  private readonly status = h("div", { class: "status", "aria-live": "polite" });
  private readonly cameraBtn = h("button", { class: "ui-square corner-btn", type: "button" });
  private readonly menuBtn = h("button", { class: "ui-square menu-btn", type: "button", "aria-label": "Pause", title: "Pause (Esc)" });
  /** Each player's chat button, at the outer end of their name bar (the computer's mutes it). */
  private readonly chatBtns: [HTMLButtonElement, HTMLButtonElement] = [
    h("button", { class: "chat-btn", type: "button" }), h("button", { class: "chat-btn right", type: "button" }),
  ];
  /** What each player last said, in a bubble under their picture. */
  private readonly bubbles: [HTMLElement, HTMLElement] = [
    h("div", { class: "bubble", "aria-live": "polite" }), h("div", { class: "bubble right", "aria-live": "polite" }),
  ];
  private readonly faceSlots: [HTMLElement, HTMLElement] = [h("div", { class: "face-slot" }), h("div", { class: "face-slot" })];
  private bubbleTimers: [number, number] = [0, 0];
  /** The quick chat panel: faces and lines to send. */
  private readonly chatPanel = h("div", { class: "chat-panel", hidden: true, role: "dialog", "aria-label": "Quick chat" });
  private chatTab: "emoji" | "text" = "emoji";
  /** When the computer last said something (it doesn't chatter). */
  private cpuSpoke = 0;
  /** Top right: the spin ball, and the camera under it. */
  private readonly corner = h("div", { class: "hud-corner" });
  /** The balls the shot in play has potted, popping in as they drop. */
  private readonly potBox = h("div", { class: "pot-box", hidden: true, "aria-label": "Potted this shot" });
  private potShown: number[] = [];
  private readonly toast = h("div", { class: "toast", role: "status" });
  private readonly menu = new Menu({ move: () => sfxMove(), select: () => sfxTap(), back: () => sfxBack() });
  /** The spin picker sits here, over the table. */
  private readonly sheet = h("div", { class: "sheet-layer", hidden: true });
  private readonly power = h("div", { class: "power", "aria-label": "Power: pull down and let go to shoot" });
  /** The cue in the power bar: a picture of the 3D cue that slides down as you pull. */
  private readonly powerCue = h("img", { class: "power-cue", alt: "", draggable: "false" });
  /** How hard the shot will be, in per cent, over the power bar. */
  private readonly powerPct = h("span", { class: "power-pct", "aria-live": "off" }, "0%");
  private readonly fine = h("div", { class: "fine", "aria-label": "Fine aim: drag up or down" });
  private readonly roller = h("canvas", { class: "fine-roller" });
  private readonly aimTools = h("div", { class: "aim-tools" });
  private readonly spinBtn = h("button", { class: "spin-btn", type: "button", "aria-label": "Cue ball spin" });
  private readonly spinPic = h("canvas", { class: "spin-pic", width: 92, height: 92 });
  private toastTimer = 0;
  /** "You win!" across the table, as the game ends. */
  private readonly banner = h("div", { class: "win-banner", "aria-live": "assertive" });
  /** The end of a game: the winner, the two players face to face, what was won. */
  private readonly results = h("div", { class: "results", hidden: true, role: "dialog", "aria-label": "Game over" });
  private resultsKeys: ((e: KeyboardEvent) => void) | null = null;

  constructor(private readonly root: HTMLElement) {
    setSound(this.settings.sound);
    this.game = new Game({
      update: () => this.updateHud(),
      say: text => this.say(text),
      shotDone: out => this.shotDone(out),
    });
    this.game.guideLong = this.settings.guide === "long";
    this.game.cameraMode = this.settings.camera;
    this.game.graphics = this.settings.graphics;
    this.applyLook();
    this.buildHud();
    root.append(h("div", { class: "stage" }, this.game.canvas, h("div", { class: "vignette", "aria-hidden": "true" }), this.hud, this.toast, this.banner, this.results, this.sheet, this.menu.el));
    this.layout();
    window.addEventListener("resize", () => this.layout());
    // The power bar follows the computer's cue and the Space key too.
    const tick = () => {
      // a menu over a game (pause, its submenus, a confirmation) stops the game, the computer too
      this.game.paused = this.menu.open && !this.hud.hidden;
      if (!this.hud.hidden) this.paintPower();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.addEventListener("keydown", e => this.onKey(e, true));
    window.addEventListener("keyup", e => this.onKey(e, false));
    window.addEventListener("pointerdown", () => unlockAudio(), { capture: true });
    // closing the page mid-shot: the shot still counts, as it would have
    window.addEventListener("pagehide", () => { if (!this.hud.hidden) this.game.finishNow(); });
    account.subscribe(() => {
      if (this.mode.kind === "cpu" && !this.hud.hidden) this.names[0] = this.myName();
    });

    // A demo rack sits behind the menu.
    this.game.start(newMatch(0), { names: ["", ""], cpu: [null, null] }, false);
    const params = new URLSearchParams(location.search);
    const saved = loadMatch();
    if (params.has("continue") && saved) this.resume(saved);
    else this.showMenu();
  }

  private myName(): string {
    const n = account.state.status === "signed-in" ? account.displayName : "";
    return n && n !== "Guest" ? n : "You";
  }

  private applyLook(): void {
    const c = clothOf(this.settings.cloth);
    this.game.setLook({ cloth: c.cloth, dark: c.dark }, cueOf(this.settings.cue));
    this.powerCue.src = cueImage(cueOf(this.settings.cue), 24, 300);
  }

  private save(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    setSound(this.settings.sound);
    this.game.guideLong = this.settings.guide === "long";
    this.game.cameraMode = this.settings.camera;
    this.game.graphics = this.settings.graphics;
    this.paintCameraBtn();
    this.applyLook();
  }

  /** Switch between the view from above and the player's eye. */
  private toggleCamera(): void {
    const camera = this.settings.camera === "top" ? "player" : "top";
    this.save({ camera });
    this.say(camera === "top" ? "View from above" : "Player's view");
  }

  private paintCameraBtn(): void {
    const top = this.settings.camera === "top";
    const label = `Camera: ${top ? "view from above" : "player's view"}. Switch (C)`;
    this.cameraBtn.setAttribute("aria-label", label);
    this.cameraBtn.title = label;
    this.cameraBtn.replaceChildren(icon(top ? "camTop" : "camPlayer"));
  }

  /**
   * The HUD around the table. Lying down (a computer, a phone on its side): the scoreboard across
   * the top (names and racks either side of the two pictures, the pot between them), the pause
   * button top left and the spin ball top right, the table in the middle, the tall power bar in the
   * left margin, the return rail and the fine-aim roller in the right one, and whose turn it is in a
   * pill on the near rail. On a phone held upright the table takes the whole width, and the power
   * bar and the aiming tools sit on its long rails, where they cover no cloth.
   */
  private layout(): void {
    const vw = window.innerWidth, vh = window.innerHeight;
    const narrow = vw < 560;
    const short = vh < 460;
    const rails = narrow && vh > vw * 1.35;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    this.root.classList.toggle("narrow", narrow);
    this.root.classList.toggle("short", short);
    this.root.classList.toggle("rails", rails);
    for (const el of [this.power, this.aimTools, this.menuBtn, this.corner, this.status, this.toast]) el.removeAttribute("style");
    const st = this.hud.style;
    if (rails) {
      // the scoreboard in two rows over the table; the spin ball goes back on the rail by the roller
      if (this.spinBtn.parentNode !== this.aimTools) this.aimTools.prepend(this.spinBtn);
      st.setProperty("--av", `${clamp(Math.round(vw * 0.12), 38, 52)}px`);
      this.game.setInset({ top: 132, right: 4, bottom: 10, left: 4 });
      const b = this.game.tableBox();
      const k = b.w / (H + RAIL * 2); // px per cm
      const rail = RAIL * k;
      const clothTop = b.y + rail, clothBottom = b.y + b.h - rail;
      const y0 = (clothTop + clothBottom) / 2 + 12 * k, y1 = clothBottom - 13 * k;
      const wide = Math.round(clamp(rail - 9, 26, 38));
      const put = (el: HTMLElement, cx: number) =>
        el.setAttribute("style", `left:${Math.round(cx - wide / 2)}px;top:${Math.round(y0)}px;height:${Math.round(y1 - y0)}px;--w:${wide}px`);
      // over the wood and the cushion, not the bed of the cloth
      put(this.power, b.x + rail * 0.4);
      put(this.aimTools, b.x + b.w - rail * 0.4);
      // the turn pill over the head rail, at the bottom
      const pillY = Math.round(b.y + b.h - rail / 2);
      for (const el of [this.status, this.toast]) el.setAttribute("style", `top:${pillY}px`);
      return;
    }
    if (this.spinBtn.parentNode !== this.corner) this.corner.prepend(this.spinBtn);
    const top = Math.round(clamp(vh * 0.14, 58, 112));
    const bottom = Math.round(clamp(vh * 0.035, 6, 34));
    const side = Math.round(clamp(vw * 0.1, 84, 170));
    st.setProperty("--av", `${top - (short ? 12 : 22)}px`);
    this.game.setInset({ top, right: side, bottom, left: side });
    const b = this.game.tableBox();
    const k = b.w / (W + RAIL * 2);
    const rail = RAIL * k;
    const colTop = Math.round(b.y + rail * 0.6), colH = Math.round(b.h - rail * 1.2);
    // the power bar a little nearer the table than the screen's edge
    const pw = Math.round(clamp(k * 13, 38, 58));
    const px = Math.round(b.x * 0.58 - pw / 2);
    this.power.setAttribute("style", `left:${px}px;top:${colTop}px;height:${colH}px;--w:${pw}px`);
    // the roller just past the return rail (which runs about 10 cm out from the wood)
    const fw = Math.round(clamp(k * 9, 28, 46));
    const fx = Math.round(Math.min(b.x + b.w + 10 * k + 8, vw - fw - 8));
    this.aimTools.setAttribute("style", `left:${fx}px;top:${colTop}px;height:${colH}px;--w:${fw}px`);
    // the corners line up with those columns
    const btn = Math.round(clamp(top * 0.62, 40, 66));
    this.menuBtn.setAttribute("style", `left:${Math.round(px + pw / 2 - btn / 2)}px;--b:${btn}px`);
    this.corner.setAttribute("style", `left:${Math.round(fx + fw / 2 - btn / 2)}px;--b:${btn}px`);
    // the turn pill on the near rail, right of the middle pocket
    const pillY = Math.round(b.y + b.h - rail / 2);
    for (const el of [this.status, this.toast]) el.setAttribute("style", `top:${pillY}px;left:${Math.round(b.x + b.w * 0.7)}px`);
  }

  // ————— HUD —————

  private buildHud(): void {
    this.menuBtn.append(icon("menu"));
    this.menuBtn.addEventListener("click", () => this.showPause());
    this.cameraBtn.addEventListener("click", () => this.toggleCamera());
    this.paintCameraBtn();
    this.corner.append(this.cameraBtn);
    this.pot.append(this.stake, this.potBox);
    for (const seat of [0, 1] as Seat[]) {
      this.faces[seat].append(this.faceSlots[seat], this.bubbles[seat]);
      this.chatBtns[seat].addEventListener("click", () => this.chatButton(seat));
    }
    const board = h("div", { class: "scoreboard" }, this.chatBtns[0], this.sides[0], this.faces[0], this.pot, this.faces[1], this.sides[1], this.chatBtns[1]);

    // Power: pull the handle down, let go to shoot.
    // (marks at every quarter, and a nudging arrow at the bottom while it's waiting to be pulled)
    const ticks = h("div", { class: "power-ticks", "aria-hidden": "true" }, h("i"), h("i"), h("i"));
    const track = h("div", { class: "power-track" }, h("div", { class: "power-fill" }), ticks, this.powerCue, h("span", { class: "power-hint", "aria-hidden": "true" }));
    this.power.append(this.powerPct, track, h("span", { class: "power-label" }, "Pull"));
    let startY = 0, active = false;
    const setFromY = (y: number) => {
      const p = Math.max(0, Math.min(1, (y - startY) / (track.clientHeight * 0.92)));
      this.game.setPower(p);
      this.paintPower();
    };
    track.addEventListener("pointerdown", e => {
      if (this.game.phase !== "aim" || !this.game.humanTurn) return;
      active = true;
      startY = e.clientY;
      track.setPointerCapture(e.pointerId);
      this.power.classList.add("held");
    });
    track.addEventListener("pointermove", e => active && setFromY(e.clientY));
    const release = (shoot: boolean) => {
      if (!active) return;
      active = false;
      this.power.classList.remove("held");
      const p = this.game.power;
      if (shoot && p > 0.03) this.game.shoot(p);
      else this.game.setPower(0);
      this.paintPower();
    };
    // (let go while a menu or the spin picker came up over the game: no shot)
    track.addEventListener("pointerup", () => release(!this.menu.open && this.sheet.hidden === true));
    track.addEventListener("lostpointercapture", () => release(false));
    track.addEventListener("pointercancel", () => release(false));

    // Fine aim: a ridged roller.
    // (shaded at the ends so it reads as a wheel, with arrows to say which way it turns)
    this.fine.append(this.roller, h("span", { class: "fine-shade", "aria-hidden": "true" }));
    let fineY = 0, fineOn = false, turn = 0;
    const paintRoller = () => {
      const k = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));
      const w = Math.round((this.fine.clientWidth || 34) * k), hh = Math.round((this.fine.clientHeight || 220) * k);
      if (this.roller.width !== w || this.roller.height !== hh) { this.roller.width = w; this.roller.height = hh; }
      drawRoller(this.roller, turn);
    };
    requestAnimationFrame(paintRoller);
    window.addEventListener("resize", () => requestAnimationFrame(paintRoller));
    this.fine.addEventListener("pointerdown", e => {
      fineOn = true;
      fineY = e.clientY;
      this.fine.setPointerCapture(e.pointerId);
      this.fine.classList.add("held");
    });
    this.fine.addEventListener("pointermove", e => {
      if (!fineOn) return;
      const dy = e.clientY - fineY;
      fineY = e.clientY;
      // a finger's whole travel down the wheel is only a few degrees
      this.game.turnAim(dy * (e.shiftKey ? 0.00006 : 0.00025));
      // the roller turns with the finger (its surface moves as far as the finger does)
      turn -= dy / ((this.fine.clientHeight || 220) / 2);
      paintRoller();
    });
    const fineOff = () => { fineOn = false; this.fine.classList.remove("held"); };
    this.fine.addEventListener("pointerup", fineOff);
    this.fine.addEventListener("pointercancel", fineOff);

    this.spinBtn.addEventListener("click", () => this.showSpin());
    this.paintSpinBtn();
    this.aimTools.append(this.fine);
    this.corner.prepend(this.spinBtn);
    this.hud.append(board, this.menuBtn, this.corner, this.power, this.aimTools, this.status, this.chatPanel);
    // a tap anywhere else closes the chat panel
    window.addEventListener("pointerdown", e => {
      if (this.chatPanel.hidden) return;
      const t = e.target as Node;
      if (!this.chatPanel.contains(t) && !this.chatBtns.some(b => b.contains(t))) this.closeChat();
    }, { capture: true });
    // the roller is drawn to its size, which changes with the layout
    new ResizeObserver(() => paintRoller()).observe(this.fine);
  }

  private paintPower(): void {
    const p = this.game.power;
    this.power.style.setProperty("--p", String(p));
    const pct = `${Math.round(p * 100)}%`;
    if (this.powerPct.textContent !== pct) this.powerPct.textContent = pct;
    this.power.classList.toggle("pulled", p > 0.005);
  }

  private paintSpinBtn(): void {
    const s = this.game.spin;
    const key = `${s.x.toFixed(3)},${s.y.toFixed(3)}`;
    if (this.spinPic.dataset.key === key) return;
    this.spinPic.dataset.key = key;
    drawSpin(this.spinPic, s.x, s.y);
    if (this.spinPic.parentNode !== this.spinBtn) this.spinBtn.replaceChildren(this.spinPic);
  }

  /** A player's picture: your own character, or a 3D ball with a face for the computer and for a friend. */
  private avatarFor(seat: Seat): Node {
    const img = (src: string) => h("img", { src, alt: "", draggable: "false" });
    if (seat === 0) {
      const look = myLook();
      return look ? svg(playerAvatar(look)) : img(faceImage("friend"));
    }
    return img(this.mode.kind === "cpu" ? faceImage(this.mode.level) : faceImage("friend2"));
  }

  private updateHud(): void {
    const g = this.game;
    if (!g.match || this.hud.hidden) return;
    const rules = g.match.rules;
    for (const seat of [0, 1] as Seat[]) {
      const group = rules.groups[seat];
      const chips = h("div", { class: "rack" });
      if (group) {
        // each ball in its socket; a potted one leaves the socket empty
        for (const b of g.groupBalls(seat)) chips.append(this.chip(b.n, b.down));
        const all = g.groupBalls(seat).every(b => b.down);
        chips.append(this.chip(8, !g.ballLeft(8), !all));
      } else {
        chips.classList.add("open");
        chips.append(h("span", { class: "rack-note" }, rules.breakShot ? "Break" : "Open table"));
      }
      const active = rules.turn === seat && rules.winner === null;
      this.sides[seat].classList.toggle("active", active);
      this.faces[seat].classList.toggle("active", active);
      this.sides[seat].replaceChildren(h("div", { class: "pname" }, h("span", {}, this.names[seat])), chips);
      const key = `${seat}:${this.mode.kind === "cpu" ? this.mode.level : "local"}`;
      if (this.faces[seat].dataset.key !== key) {
        this.faces[seat].dataset.key = key;
        this.faceSlots[seat].replaceChildren(h("div", { class: "avatar" }, this.avatarFor(seat)));
      }
    }
    this.paintChatBtns();
    const name = this.names[rules.turn];
    const you = this.mode.kind === "cpu" && rules.turn === 0;
    let text = "";
    if (rules.winner !== null) text = "";
    else if (g.phase === "cpu") text = `${name} is thinking…`;
    else if (g.phase === "aim") {
      const who = you ? "Your" : `${name}'s`;
      if (rules.breakShot) text = `${who} break`;
      else if (rules.ballInHand !== "none") text = `${who} shot · ball in hand`;
      else if (g.onBlack) text = g.calledByHand ? `${who} shot · pocket called` : `${who} shot · tap a pocket to call it`;
      else text = `${who} shot`;
    }
    this.status.textContent = text;
    // the pill takes the colour of the player to shoot, and pulses while the computer thinks
    this.status.dataset.seat = String(rules.turn);
    this.status.classList.toggle("thinking", g.phase === "cpu");
    this.paintPotted();
    const mine = g.phase === "aim" && g.humanTurn;
    this.hud.classList.toggle("their-turn", !mine);
    this.paintPower();
    this.paintSpinBtn();
  }

  private chip(n: number, down: boolean, locked = false): HTMLElement {
    const socket = h("span", { class: `socket${down ? " empty" : ""}${locked ? " locked" : ""}`, title: down ? `${n}, potted` : String(n) });
    if (!down) socket.append(h("img", { class: "chip", src: ballImage(n), alt: String(n), draggable: "false" }));
    return socket;
  }

  /** The centre box: the balls this shot has potted, each one popping in as it drops. */
  private paintPotted(): void {
    const now = this.game.potted;
    const same = now.length >= this.potShown.length && this.potShown.every((n, i) => now[i] === n);
    if (!same) { this.potBox.replaceChildren(); this.potShown = []; }
    for (const n of now.slice(this.potShown.length)) {
      this.potBox.append(h("img", { class: `pot-ball${n === 0 ? " scratch" : ""}`, src: ballImage(n), alt: n === 0 ? "cue ball" : String(n), draggable: "false" }));
    }
    this.potShown = [...now];
    this.potBox.hidden = now.length === 0;
  }

  /** A message, for a moment, in the turn pill's place. */
  private say(text: string): void {
    this.toast.textContent = text;
    this.toast.classList.add("show");
    this.root.classList.add("toasting");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.remove("show");
    this.root.classList.remove("toasting");
      this.root.classList.remove("toasting");
    }, 2600);
  }

  // ————— Matches —————

  private seats(): Seats {
    return { names: this.names, cpu: this.mode.kind === "cpu" ? [null, this.mode.level] : [null, null] };
  }

  /**
   * Start a game (or carry on with `match`). For a new game against the computer, `bet` comes out
   * of the wallet here; a continued game keeps the bet it was started with.
   */
  private play(mode: Mode, names: [string, string], match?: Match, bet = 0): void {
    if (mode.kind !== "cpu") bet = 0;
    if (!match && bet > 0 && !spend(bet)) bet = 0;
    this.bet = bet;
    this.mode = mode;
    this.names = names;
    this.paintStake();
    const m = match ?? newMatch(this.firstBreak);
    this.menu.hide();
    this.closeSheet();
    this.closeChat();
    this.hideBubble(0);
    this.hideBubble(1);
    this.hideResults();
    this.hud.hidden = false;
    // the HUD comes in: the scoreboard drops down, the tools slide in from the sides
    this.hud.classList.remove("enter");
    void this.hud.offsetWidth;
    this.hud.classList.add("enter");
    this.game.start(m, this.seats());
    this.updateHud();
    this.clock.start(!match);
    this.note("Playing");
    if (!match) {
      const who = this.mode.kind === "cpu" && this.firstBreak === 0 ? "You break" : `${names[this.firstBreak]} breaks`;
      this.say(who);
    }
    this.store();
  }

  private resume(saved: SavedMatch): void {
    const match: Match = { balls: saved.balls, rules: saved.rules, shots: saved.shots };
    const names: [string, string] = saved.mode.kind === "cpu" ? [this.myName(), saved.names[1]] : saved.names;
    this.play(saved.mode, names, match, saved.bet ?? 0);
  }

  /** The pot between the pictures: the money on the game, or what kind of game it is. */
  private paintStake(): void {
    const bet = this.bet > 0;
    this.pot.classList.toggle("money", bet);
    if (bet) {
      this.stake.innerHTML = `<em>Prize</em>${moneyIcon(34)}<span>${money(this.bet * PAYOUT).slice(1)}</span>`;
      this.stake.title = `${money(this.bet)} bet: win to get ${money(this.bet * PAYOUT)}`;
    } else {
      this.stake.replaceChildren(h("img", { src: ballImage(8), alt: "", draggable: "false" }), h("span", {}, this.mode.kind === "cpu" ? "Friendly" : "VS"));
      this.stake.title = this.mode.kind === "cpu" ? "Just for fun: no bet" : "";
    }
  }

  /** The wallet, for a menu's header bar. */
  private purse(amount = balance(), sign = ""): Node {
    const f = document.createDocumentFragment();
    f.append(svg(moneyIcon(20)), `${sign}${money(amount).slice(1)}`);
    return f;
  }

  private title(): string {
    return this.mode.kind === "cpu" ? `vs ${CPU_NAMES[this.mode.level]} (${LEVEL_NAMES[this.mode.level]})` : `${this.names[0]} vs ${this.names[1]}`;
  }

  private note(detail: string): void {
    // A finished game can't be continued any more.
    if (detail !== "Playing") forgetActivity(GAME_ID, "?continue");
    recordActivity({ game: GAME_ID, title: this.title(), detail, resume: detail === "Playing" ? "?continue" : undefined });
  }

  private store(): void {
    const m = this.game.match;
    if (m.rules.winner !== null) return;
    saveMatch({ mode: this.mode, names: this.names, balls: m.balls, rules: m.rules, shots: m.shots, at: Date.now(), bet: this.bet });
  }

  private shotDone(out: Outcome): void {
    if (this.mode.kind === "cpu") {
      // the computer may say something about the shot
      const shooter: Seat = out.again ? out.state.turn : other(out.state.turn);
      const mine = out.state.groups[shooter];
      const potted = this.game.potted.filter(n => n !== 0 && n !== 8 && (!mine || groupOf(n) === mine)).length;
      let ev: ChatEvent | null = null;
      if (out.state.winner !== null) ev = out.state.winner === 1 ? "itWon" : "youWon";
      else if (out.foul) ev = shooter === 0 ? "youFouled" : "itFouled";
      else if (shooter === 0 && potted >= 2) ev = "youPottedLots";
      else if (shooter === 1 && potted >= 1) ev = "itPotted";
      if (ev) this.cpuChat(cpuSays(this.mode.level, ev), ev === "itWon" || ev === "youWon" ? 700 : 900);
    }
    if (out.state.winner === null) {
      this.store();
      if (this.mode.kind === "local" && !out.again) this.say(out.message || `${this.names[out.state.turn]}'s turn`);
      return;
    }
    clearMatch();
    this.clock.stop();
    const winner = out.state.winner;
    const won = this.mode.kind === "cpu" ? winner === 0 : true;
    if (this.mode.kind === "cpu") addResult(this.mode.level, winner === 0);
    // pay out straight away, so leaving during the fanfare can't lose it
    this.lastBet = this.bet;
    if (this.mode.kind === "cpu" && winner === 0 && this.bet > 0) {
      earn(this.bet * PAYOUT);
      window.setTimeout(() => sfxCoins(), 750);
    }
    // (the pot keeps showing what was played for until the next game)
    this.bet = 0;
    this.note(this.mode.kind === "cpu" ? (winner === 0 ? "You won" : `${this.names[1]} won`) : `${this.names[winner]} won`);
    sfxResult(won);
    this.firstBreak = other(this.firstBreak);
    const game = this.game.match;
    const title = this.mode.kind === "cpu" ? (winner === 0 ? "You win!" : `${this.names[1]} wins`) : `${this.names[winner]} wins!`;
    window.setTimeout(() => { if (this.game.match === game && !this.hud.hidden) this.showBanner(title, won && (this.mode.kind !== "cpu" || winner === 0)); }, 500);
    window.setTimeout(() => { if (this.game.match === game && !this.hud.hidden) this.showOver(out); }, 2300);
  }

  // ————— Menus —————

  private soundRow(): MenuItem {
    return {
      kind: "option", label: "Sound", value: this.settings.sound ? "on" : "off",
      options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
      desc: "The click of the balls, the cushions and the pockets.",
      change: v => this.save({ sound: v === "on" }),
    };
  }

  private graphicsRow(): MenuItem {
    return {
      kind: "option", label: "Graphics", value: this.settings.graphics,
      options: [{ value: "sharp", label: "Sharpest" }, { value: "smooth", label: "Battery saver" }],
      desc: "Sharpest draws every pixel your screen has. Battery saver draws fewer, for a cooler phone.",
      change: v => this.save({ graphics: v as Settings["graphics"] }),
    };
  }

  /** The table model's licence (CC BY 4.0) asks for this credit wherever it is shown. */
  private credit(): Node {
    const f = document.createDocumentFragment();
    f.append("Table: ", h("a", { href: "https://sketchfab.com/3d-models/pool-table-traditional-e0b938c0c2e74eb794a49ebde2543977", target: "_blank", rel: "noopener" }, "\u201cPool Table Traditional\u201d"),
      " by fizyman, ", h("a", { href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener" }, "CC BY 4.0"), ", modified.");
    return f;
  }

  /** The main menu; `focus`: the row to start on (the one you came back from). */
  showMenu(focus?: string): void {
    this.hideResults();
    this.closeChat();
    this.hud.hidden = true;
    this.toast.classList.remove("show");
    this.closeSheet();
    this.clock.stop();
    if (this.game.interactive) {
      this.game.stop();
      this.game.start(newMatch(0), { names: ["", ""], cpu: [null, null] }, false);
    }
    const saved = loadMatch();
    const items: MenuItem[] = [];
    if (saved) {
      const who = saved.mode.kind === "cpu" ? `vs ${saved.names[1]}` : `${saved.names[0]} vs ${saved.names[1]}`;
      const stake = saved.bet ? ` · ${money(saved.bet)} bet` : "";
      items.push({ label: "Continue", tag: `${who}${stake}`, desc: "Pick up your unfinished game where you left it.", run: () => { unlockAudio(); this.resume(saved); } });
    }
    items.push(
      { label: "Play the computer", desc: "Three opponents, from friendly Pip to sharp-shooting Orion.", run: () => this.showCpu() },
      { label: "Two players", desc: "Take turns on this device.", run: () => this.showLocal() },
      { label: "Table and cue", desc: "Pick a cloth colour and a cue.", run: () => this.showLook() },
      { label: "How to play", desc: "Aiming, power, spin and the rules of 8-ball.", run: () => this.showHelp(() => this.showMenu("How to play")) },
      this.soundRow(),
      this.graphicsRow(),
      { label: `Back to ${PLATFORM.name}`, desc: "All your games.", run: () => { location.href = launcherUrl(); } },
    );
    this.menu.show({ kicker: PLATFORM.name, kickerHref: launcherUrl(), title: TITLE, subtitle: "8-ball pool", head: "Main menu", badge: this.purse(), items, foot: this.credit(), selected: rowOf(items, focus) });
  }

  private showCpu(): void {
    const stats = loadStats();
    let level: Level = this.settings.level;
    const record = (l: Level) => {
      const r = stats[l];
      return r.played ? ` You've won ${r.won} of ${r.played}.` : "";
    };
    const have = balance();
    const choices = betChoices(have);
    // the last bet, or the biggest you can still afford under it
    let bet = [...choices].reverse().find(b => b <= this.settings.bet) ?? 0;
    const saved = loadMatch();
    const lose = saved?.bet ? ` Your unfinished game and its ${money(saved.bet)} bet will be lost.` : saved ? " Your unfinished game will be lost." : "";
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "8-ball pool", head: "Play the computer",
      badge: this.purse(have),
      back: () => this.showMenu("Play the computer"),
      items: [
        {
          kind: "option", label: "Opponent", value: level,
          options: LEVELS.map(l => ({ value: l, label: `${CPU_NAMES[l]} · ${LEVEL_NAMES[l]}` })),
          desc: v => LEVEL_TEXT[v as Level] + record(v as Level),
          change: v => { level = v as Level; this.save({ level }); },
        },
        {
          kind: "option", label: "Bet", value: String(bet),
          options: choices.map(b => ({ value: String(b), label: b ? money(b).slice(1) : "No bet" })),
          icon: v => (v !== "0" ? moneyIcon(18) : undefined),
          desc: v => (v === "0"
            ? (choices.length === 1 ? "You have no money left to bet. Play just for fun." : "Just for fun: nothing to win or lose.")
            : `Win and you get ${money(Number(v) * PAYOUT)}. Lose and the ${money(Number(v))} is gone.`),
          change: v => { bet = Number(v); this.save({ bet }); },
        },
        {
          label: "Start game", desc: `Good luck!${lose}`,
          run: () => { unlockAudio(); clearMatch(); this.play({ kind: "cpu", level }, [this.myName(), CPU_NAMES[level]], undefined, bet); },
        },
      ],
      selected: 2,
    });
  }

  private showLocal(): void {
    const names: [string, string] = [this.myName() === "You" ? "Player 1" : this.myName(), "Player 2"];
    const clean = (s: string, d: string) => s.trim().slice(0, 16) || d;
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "8-ball pool", head: "Two players",
      back: () => this.showMenu("Two players"),
      items: [
        { kind: "input", label: "Player 1", value: names[0], desc: "Breaks first.", change: v => { names[0] = v; } },
        { kind: "input", label: "Player 2", value: names[1], change: v => { names[1] = v; } },
        {
          label: "Start game", desc: "Take turns on this device.",
          run: () => { unlockAudio(); clearMatch(); this.play({ kind: "local" }, [clean(names[0], "Player 1"), clean(names[1], "Player 2")]); },
        },
      ],
      selected: 2,
    });
  }

  /** Cloth and cue: the table behind the menu changes as you flick through them. */
  private showLook(): void {
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "8-ball pool", head: "Table and cue",
      back: () => this.showMenu("Table and cue"),
      items: [
        {
          kind: "option", label: "Cloth", value: this.settings.cloth,
          options: CLOTHS.map(c => ({ value: c.id, label: c.name })),
          desc: "The colour of the table's cloth.",
          change: v => this.save({ cloth: v }),
        },
        {
          kind: "option", label: "Cue", value: this.settings.cue,
          options: CUES.map(c => ({ value: c.id, label: c.name })),
          desc: "Your cue, for every game.",
          change: v => this.save({ cue: v }),
        },
        { label: "Done", run: () => this.showMenu("Table and cue") },
      ],
    });
  }

  private showPause(focus?: string): void {
    if (this.game.phase === "over" || this.hud.hidden) return;
    if (!focus) sfxTap();
    this.closeSheet();
    this.closeChat();
    const resume = () => this.menu.hide();
    const items: MenuItem[] = [
        { label: "Resume", run: resume },
        this.soundRow(),
        {
          kind: "option", label: "Camera", value: this.settings.camera,
          options: [{ value: "top", label: "From above" }, { value: "player", label: "Player" }],
          desc: "Look down on the whole table, or along the cue. C switches during play.",
          change: v => this.save({ camera: v as Settings["camera"] }),
        },
        {
          kind: "option", label: "Aiming lines", value: this.settings.guide,
          options: [{ value: "long", label: "Long" }, { value: "short", label: "Short" }],
          desc: "How far the lines show where the balls will go.",
          change: v => this.save({ guide: v as Settings["guide"] }),
        },
        this.graphicsRow(),
        { label: "How to play", run: () => this.showHelp(() => this.showPause("How to play")) },
        {
          label: "New rack",
          desc: this.bet > 0
            ? `Throw this game away and start again from the break. Your ${money(this.bet)} bet is lost.`
            : "Throw this game away and start again from the break.",
          run: () => this.confirmNewRack(),
        },
        { label: "Quit to main menu", desc: "Your game is saved: you can continue it later.", run: () => { this.game.finishNow(); this.showMenu(); } },
    ];
    this.menu.show({
      kicker: TITLE, title: "Paused", head: "Pause menu", dim: true, back: resume,
      badge: this.mode.kind === "cpu" ? this.purse() : undefined,
      items, selected: rowOf(items, focus),
    });
  }

  /** New rack throws the game (and any bet on it) away, so it asks first. */
  private confirmNewRack(): void {
    const bet = this.bet;
    const again = bet > 0 && balance() >= bet ? bet : 0;
    const lose = this.mode.kind === "cpu"
      ? (bet > 0 ? `This game will be thrown away and your ${money(bet)} bet is gone.` : "This game will be thrown away.")
      : `${this.names[0]} and ${this.names[1]}'s game will be thrown away.`;
    const next = bet > 0 ? (again ? ` The new rack takes another ${money(again)} bet from your ${money(balance())}.` : " You can't cover the same bet again, so the new rack has no bet.") : "";
    const back = () => this.showPause("New rack");
    this.menu.show({
      kicker: TITLE, title: "New rack?", head: "Start again", dim: true, back,
      badge: this.mode.kind === "cpu" ? this.purse() : undefined,
      items: [
        { label: bet > 0 ? `Yes, lose ${money(bet)}` : "Yes, start again", desc: lose + next, run: () => { clearMatch(); this.play(this.mode, this.names, undefined, again); } },
        { label: "No, keep playing", desc: "Back to your game.", run: () => this.menu.hide() },
      ],
      selected: 1,
    });
  }

  private showHelp(back: () => void): void {
    this.menu.show({
      kicker: TITLE, title: "How to play", head: "Rules and controls", dim: !this.hud.hidden,
      back,
      items: [...HELP.map(([label, desc]) => ({ label, desc, run: () => undefined })), { label: "Done", run: back }],
    });
  }

  private closeSheet(): void {
    this.sheet.hidden = true;
    this.sheet.replaceChildren();
  }

  /** The spin picker: a big cue ball to touch where the cue should strike it. */
  private showSpin(): void {
    if (this.game.phase !== "aim" || !this.game.humanTurn || this.menu.open) return;
    this.game.cancelCharge();
    sfxTap();
    const size = 220;
    const k = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));
    const ball = h("canvas", { class: "spin-ball", width: Math.round(size * k), height: Math.round(size * k), style: `width:${size}px;height:${size}px` });
    const paint = () => {
      const s = this.game.spin;
      drawSpin(ball, s.x, s.y);
      this.paintSpinBtn();
    };
    const setFrom = (e: PointerEvent) => {
      const r = ball.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width - 0.5) / 0.4;
      const y = -((e.clientY - r.top) / r.height - 0.5) / 0.4;
      this.game.setSpin(x, y);
      paint();
    };
    let on = false;
    ball.addEventListener("pointerdown", e => { on = true; ball.setPointerCapture(e.pointerId); setFrom(e); });
    ball.addEventListener("pointermove", e => on && setFrom(e));
    ball.addEventListener("pointerup", () => (on = false));
    paint();
    const close = () => { sfxBack(); this.closeSheet(); };
    const btn = (label: string, run: () => void, cls = "ui-btn") => h("button", { class: cls, type: "button", onclick: run }, label);
    this.sheet.replaceChildren(
      h("div", { class: "spin-sheet" },
        h("div", { class: "ui-head" }, h("span", {}, "Spin")),
        h("div", { class: "spin-body" },
          h("p", {}, "Touch where the cue hits the cue ball: low to screw back, high to follow, left or right for side."),
          ball,
          h("div", { class: "spin-btns" },
            btn("Centre", () => { sfxTap(); this.game.setSpin(0, 0); paint(); }),
            btn("Done", close, "ui-btn ui-primary")))));
    this.sheet.hidden = false;
    this.sheet.onpointerdown = e => { if (e.target === this.sheet) close(); };
  }

  // ————— Quick chat —————

  private paintChatBtns(): void {
    const cpu = this.mode.kind === "cpu";
    for (const seat of [0, 1] as Seat[]) {
      const b = this.chatBtns[seat];
      // against the computer its button mutes it; otherwise each player chats from their own
      const mute = cpu && seat === 1;
      const muted = mute && this.settings.muteChat;
      const label = mute ? (muted ? `Show what ${this.names[1]} says` : `Mute ${this.names[1]}'s chat`) : `Chat as ${this.names[seat]}`;
      const key = `${mute}:${muted}`;
      b.setAttribute("aria-label", label);
      b.title = label;
      b.classList.toggle("muted", muted);
      if (b.dataset.key !== key) { b.dataset.key = key; b.replaceChildren(icon(muted ? "chatOff" : "chat", 20)); }
    }
  }

  private chatButton(seat: Seat): void {
    if (this.mode.kind === "cpu" && seat === 1) {
      this.save({ muteChat: !this.settings.muteChat });
      if (this.settings.muteChat) this.hideBubble(1);
      sfxTap();
      this.paintChatBtns();
      this.say(this.settings.muteChat ? `${this.names[1]}'s chat muted` : `${this.names[1]}'s chat on`);
      return;
    }
    if (!this.chatPanel.hidden && this.chatPanel.dataset.seat === String(seat)) { this.closeChat(); return; }
    this.openChat(seat);
  }

  /** The panel: two tabs, the faces in a grid and the lines in a list. */
  private openChat(seat: Seat): void {
    if (this.hud.hidden) return;
    sfxTap();
    this.game.cancelCharge();
    const p = this.chatPanel;
    p.dataset.seat = String(seat);
    const send = (m: ChatMessage) => { this.closeChat(); this.sendChat(seat, m); };
    const tab = (id: "emoji" | "text", name: string, label: string) => h("button", {
      class: `chat-tab${this.chatTab === id ? " on" : ""}`, type: "button", "aria-label": label, "aria-pressed": String(this.chatTab === id),
      onclick: () => { this.chatTab = id; sfxMove(); this.openChat(seat); },
    }, icon(name, 26));
    const body = this.chatTab === "emoji"
      ? h("div", { class: "chat-emojis" }, ...EMOJIS.map(e => h("button", { class: "chat-emoji", type: "button", "aria-label": e, onclick: () => send({ emoji: e }) }, e)))
      : h("div", { class: "chat-lines" }, ...PHRASES.map(t => h("button", { class: "chat-line", type: "button", onclick: () => send({ text: t }) }, t)));
    p.replaceChildren(h("div", { class: "chat-tabs" }, tab("emoji", "smile", "Faces"), tab("text", "chat", "Lines")), body);
    p.classList.toggle("right", seat === 1);
    // under the scoreboard, on the side of the player who is chatting
    const b = this.chatBtns[seat].getBoundingClientRect();
    const top = Math.round(Math.max(b.bottom, this.faces[seat].getBoundingClientRect().bottom) + 10);
    p.setAttribute("style", seat === 0
      ? `top:${top}px;left:${Math.max(8, Math.round(b.left))}px`
      : `top:${top}px;right:${Math.max(8, Math.round(window.innerWidth - b.right))}px`);
    p.hidden = false;
    // the arrows move between the faces (four to a row) or the lines
    const items = [...body.querySelectorAll<HTMLElement>("button")];
    const cols = this.chatTab === "emoji" ? 4 : 1;
    p.onkeydown = e => {
      const i = items.indexOf(document.activeElement as HTMLElement);
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
      if (step === undefined) {
        return;
      }
      e.preventDefault();
      items[Math.max(0, Math.min(items.length - 1, (i < 0 ? 0 : i + step)))]?.focus();
    };
    items[0]?.focus({ preventScroll: true });
  }

  private closeChat(): void {
    this.chatPanel.hidden = true;
    this.chatPanel.replaceChildren();
  }

  private sendChat(seat: Seat, m: ChatMessage): void {
    this.showBubble(seat, m);
    if (this.mode.kind === "cpu" && seat === 0) this.cpuChat(cpuReplies(this.mode.level, m), 1300);
  }

  /** The computer says something (a moment later, not too often, and not while muted). */
  private cpuChat(m: ChatMessage | null, delay: number): void {
    if (!m || this.mode.kind !== "cpu") return;
    const now = performance.now();
    if (now - this.cpuSpoke < 4000) return;
    this.cpuSpoke = now;
    const game = this.game.match;
    window.setTimeout(() => {
      if (this.game.match !== game || this.hud.hidden || this.settings.muteChat) return;
      this.showBubble(1, m);
    }, delay);
  }

  private showBubble(seat: Seat, m: ChatMessage): void {
    const b = this.bubbles[seat];
    b.className = `bubble${seat === 1 ? " right" : ""}${m.emoji ? " emoji" : ""}`;
    b.textContent = m.emoji ?? m.text ?? "";
    void b.offsetWidth; // restart the pop
    b.classList.add("show");
    sfxChat(seat === 0 || this.mode.kind === "local");
    clearTimeout(this.bubbleTimers[seat]);
    this.bubbleTimers[seat] = window.setTimeout(() => this.hideBubble(seat), m.emoji ? 2600 : 3200);
  }

  private hideBubble(seat: Seat): void {
    clearTimeout(this.bubbleTimers[seat]);
    this.bubbles[seat].classList.remove("show");
  }

  private showBanner(text: string, happy: boolean): void {
    this.banner.textContent = text;
    this.banner.classList.toggle("sad", !happy);
    this.banner.classList.remove("show");
    void this.banner.offsetWidth; // restart the animation
    this.banner.classList.add("show");
    window.setTimeout(() => this.banner.classList.remove("show"), 1900);
  }

  private hideResults(): void {
    this.results.hidden = true;
    this.results.replaceChildren();
    if (this.resultsKeys) window.removeEventListener("keydown", this.resultsKeys, { capture: true });
    this.resultsKeys = null;
  }

  /** The end of a game: the winner over their picture, both players face to face, what was won. */
  private showOver(out: Outcome): void {
    const winner = out.state.winner!;
    const cpu = this.mode.kind === "cpu";
    const reason = out.message.replace(/\s*\S+ wins?!?$/, "").replace(/\.$/, "");
    const stats = cpu ? loadStats()[(this.mode as { level: Level }).level] : null;
    const bet = this.lastBet;
    const won = cpu && winner === 0;
    const record = stats ? `You've won ${stats.won} of ${stats.played} against ${this.names[1]}` : "";
    const note = bet > 0 ? (won ? `You won ${money(bet * PAYOUT)}` : `You lost your ${money(bet)} bet`) : record;
    const again = bet > 0 && balance() >= bet ? bet : 0;
    this.hud.hidden = true;
    const card = (seat: Seat) => h("div", { class: `res-card${seat === winner ? " won" : ""}${seat === 1 ? " right" : ""}` },
      h("div", { class: "res-label" }, seat === winner ? "Winner" : ""),
      h("div", { class: "res-face" }, this.avatarFor(seat)),
      h("div", { class: "res-name" }, this.names[seat]));
    const potIn = bet > 0
      ? [svg(moneyIcon(44)), h("span", {}, money(won ? bet * PAYOUT : bet).slice(1))]
      : [h("img", { src: ballImage(8), alt: "", draggable: "false" }), h("span", {}, cpu ? "Friendly" : "VS")];
    const go = (f: () => void) => () => { sfxTap(); this.hideResults(); f(); };
    const playAgain = h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(() => this.play(this.mode, this.names, undefined, again)) },
      again ? `Play again · ${money(again)}` : "Play again");
    const buttons: HTMLElement[] = [
      h("button", { class: "ui-square res-back", type: "button", "aria-label": "Main menu", title: "Main menu (Esc)", onclick: go(() => this.showMenu()) }, icon("back", 26)),
      playAgain,
    ];
    if (cpu) buttons.push(h("button", { class: "ui-btn res-change", type: "button", onclick: go(() => this.showCpu()) }, "Change opponent"));
    this.results.replaceChildren(
      bet > 0 ? h("div", { class: "res-wallet" }, this.purse()) : "",
      h("div", { class: "res-stage" },
        card(0),
        h("div", { class: "res-mid" },
          h("div", { class: "res-vs" }, "VS"),
          h("div", { class: `res-pot${bet > 0 ? (won ? " money" : " lost") : ""}` }, ...potIn),
          note ? h("div", { class: "res-note" }, note) : "",
          reason ? h("div", { class: "res-reason" }, reason) : ""),
        card(1)),
      h("div", { class: "res-actions" }, ...buttons));
    this.results.hidden = false;
    playAgain.focus({ preventScroll: true });
    // Enter plays again, Escape goes to the main menu, the arrows move between the buttons
    this.resultsKeys = e => {
      if (this.results.hidden) return;
      const i = buttons.indexOf(document.activeElement as HTMLElement);
      if (e.key === "Escape" || e.key === "Backspace") (buttons[0] as HTMLButtonElement).click();
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const n = (Math.max(0, i) + (e.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length;
        buttons[n].focus();
        sfxMove();
      } else if (e.key === "Enter" || e.key === " ") (i >= 0 ? buttons[i] : playAgain).click();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", this.resultsKeys, { capture: true });
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (this.menu.open) return; // the menu handles its own keys
    if (down && e.key === "Escape") {
      if (!this.chatPanel.hidden) { this.closeChat(); return; }
      if (!this.sheet.hidden) { this.closeSheet(); return; }
      if (!this.hud.hidden) this.showPause();
      return;
    }
    if (!this.chatPanel.hidden) return; // the panel's buttons take the keys
    if (!this.sheet.hidden) return;
    if (down && (e.key === "t" || e.key === "T") && !this.hud.hidden) { this.openChat(this.mode.kind === "local" ? this.game.turn : 0); return; }
    if (down && (e.key === "s" || e.key === "S")) { this.showSpin(); return; }
    if (down && (e.key === "c" || e.key === "C") && !this.hud.hidden) { this.toggleCamera(); return; }
    if (this.game.key(e, down)) {
      e.preventDefault();
      this.paintPower();
      this.updateHud();
    }
  }
}
