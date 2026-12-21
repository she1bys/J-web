import { COACH_TIPS, CoachCard, coachStep, tipText, type CoachSeen } from "./coach";
import { Menu, type MenuItem } from "@joanagame/shared/menu";
import { PLATFORM, account, forgetActivity, recordActivity } from "@joanagame/shared";
import { decodeLayout, encodeLayout } from "../core/layout";
import { PARTY_ROUNDS } from "../core/party";
import { MISSION_BONUS, countMissions, loadMissions, missionsFor, progressOf, type MissionEvent } from "./missions";
import { keepBalls, keepHighlight } from "./highlights";
import { newMatch, type Match } from "../core/match";
import { cloneBalls, type Ball } from "../core/physics";
import { STRAIGHT_GOAL, groupOf, lowest, newRules, other, solo, timeOut, type Outcome, type RulesState, type Seat } from "../core/rules";
import { Game, type Seats } from "../game/Game";
import { ballImage, cueImage, drawRoller, drawSpin, faceImage } from "../game/three/hud3d";
import { callout, type Callout } from "../core/callouts";
import { countShot, newStats, statsOf, type MatchStats } from "../core/matchStats";
import { clockText, newTimeAttack, type TimeAttack } from "../core/timeAttack";
import { LEVEL_PRIZE, XP, addXp, levelOf, loadXp, titleOf } from "./xp";
import { buzzFoul, buzzWin, setHaptics } from "../ui/haptics";
import { ACHIEVEMENTS, award } from "./achievements";
import { TIER_NAME, TROPHY_POINTS, setCount, startTrophySync } from "@joanagame/shared/trophies";
import { setSound, sfxCallout, sfxBack, sfxCoins, sfxMove, sfxResult, sfxTap, unlockAudio } from "../ui/audio";
import { cpuSays, type ChatEvent } from "./chat";
import { CPU_NAMES, playerAvatar } from "../ui/avatars";
import { H, W, type Vec } from "../core/table";
import { RAIL } from "../game/render";
import { h, icon, svg } from "../ui/dom";
import { PlayClock, launcherUrl } from "./platform";
import { addForm } from "./form";
import { LEVEL_RATING, faceFor, rate, tuneFor } from "../core/rating";
import { CUT_SHOTS, blankCuts, cutSession, type CutLayout, type CutRecord } from "../core/cuts";
import { BANK_SHOTS, type BankLayout } from "../core/banks";
import { Gamepads } from "../ui/gamepad";
import { KILLER_LIVES, alive, type Killer } from "../core/killer";
import { rackThree, strokesOf, type ThreeBall } from "../core/threeBall";
import { CHALLENGES, challengeMatch, dailyChallenge, starsFor, type Challenge } from "../core/challenges";
import { PAYOUT, balance, earn, money, moneyIcon, spend } from "./wallet";
import {
  roomOf, addResult, challengeOpen, clearMatch, clothOf, cueOf, loadMatch, loadSettings, loadStars,
  loadStats, saveMatch, saveSettings, saveStars, loadCareer, updateCareer, dailyStreak, loadDaily, saveDaily,
  type Mode, type SavedMatch, rackName, type Settings,
} from "./store";
import { GAME_ID, LEVEL_NAMES, TITLE, roundsOf, cupName, STAR_PRIZE, rowOf } from "./common";
import { credit } from "./screens/rows";
import { showSettings } from "./screens/settings";
import { showChallenges, starTag } from "./screens/challenges";
import { showStats } from "./screens/stats";
import { stopReel } from "./screens/reels";
import { cupTag, leagueResult, showTournament } from "./screens/tournament";
import { cutMatch, cutShot, missTip, bankMatch, bankShot } from "./screens/trainers";
import { killerTurn, threeDone } from "./screens/party";
import { showLook } from "./screens/look";
import { paintChatBtns, chatButton, openChat, closeChat, cpuChat, hideBubble } from "./screens/chatBar";
import { showOver, showSoloOver, hideResults } from "./screens/results";
import { taTick, taShot } from "./screens/timeAttack";
import { showMissions } from "./screens/dailyMissions";
import { showCpu, showLocal, showPractice, showPause } from "./screens/menus";

/**
 * The whole game screen: the table canvas, the HUD around it, and the menus over it. The menus and
 * the screens of each mode live in `./screens/`, as functions of the App; the members they use
 * aren't private, the rest are.
 */
export class App {
  readonly game: Game;
  settings: Settings = loadSettings();
  mode: Mode = { kind: "cpu", level: "normal" };
  names: [string, string] = ["You", "Nova"];
  firstBreak: Seat = 0;
  /** What the cup round just won paid. */
  cupPrize = 0;
  /** Money on this game (already out of the wallet). */
  bet = 0;
  /** The bet on the game that just finished. */
  lastBet = 0;
  private readonly stake = h("div", { class: "stake" });
  readonly clock = new PlayClock(GAME_ID);

  readonly hud = h("div", { class: "hud", hidden: true });
  /** Each player's name bar and ball rack, beside their picture. */
  private readonly sides: [HTMLElement, HTMLElement] = [h("div", { class: "pside" }), h("div", { class: "pside right" })];
  /** Each player's picture, framed; the one to play is lit. */
  readonly faces: [HTMLElement, HTMLElement] = [h("div", { class: "face" }), h("div", { class: "face right" })];
  /** The pot between the two pictures: the bet, or a friendly game. */
  private readonly pot = h("div", { class: "pot" });
  /** Whose turn and what to do, in a pill on the near rail. */
  private readonly status = h("div", { class: "status", "aria-live": "polite" });
  private readonly cameraBtn = h("button", { class: "ui-square corner-btn", type: "button" });
  /** Watch the last shot again. */
  private readonly replayBtn = h("button", { class: "ui-square corner-btn replay-btn", type: "button", "aria-label": "Watch the last shot again (R)", title: "Replay (R)", hidden: true });
  /** Practice and challenges: ask the computer for the shot. */
  private readonly hintBtn = h("button", { class: "ui-square corner-btn hint-btn", type: "button", "aria-label": "Show me a shot (H)", title: "Hint (H)", hidden: true });
  /** On the near rail, left of the middle pocket: hint, replay and take back. */
  private readonly actions = h("div", { class: "hud-actions" });
  /** Practice: take the last shot back. */
  private readonly undoBtn = h("button", { class: "ui-square corner-btn undo-btn", type: "button", "aria-label": "Take the shot back (Z)", title: "Take the shot back (Z)", hidden: true });
  /** Watching: double speed. */
  private readonly speedBtn = h("button", { class: "ui-square corner-btn speed-btn", type: "button", "aria-label": "Double speed (F)", title: "Double speed (F)", hidden: true }, "1×");
  /** Practice: free table, any ball moved by hand. */
  private readonly moveBtn = h("button", { class: "ui-square corner-btn move-btn", type: "button", "aria-label": "Move the balls (M)", title: "Free table: move the balls (M)", hidden: true });
  /** While the table's free: the balls potted (tap one to put it back) and Done. */
  private readonly arrangeBar = h("div", { class: "arrange-bar", hidden: true });
  private readonly menuBtn = h("button", { class: "ui-square menu-btn", type: "button", "aria-label": "Pause", title: "Pause (Esc)" });
  /** Each player's chat button, at the outer end of their name bar (the computer's mutes it). */
  readonly chatBtns: [HTMLButtonElement, HTMLButtonElement] = [
    h("button", { class: "chat-btn", type: "button" }), h("button", { class: "chat-btn right", type: "button" }),
  ];
  /** What each player last said, in a bubble under their picture. */
  readonly bubbles: [HTMLElement, HTMLElement] = [
    h("div", { class: "bubble", "aria-live": "polite" }), h("div", { class: "bubble right", "aria-live": "polite" }),
  ];
  private readonly faceSlots: [HTMLElement, HTMLElement] = [h("div", { class: "face-slot" }), h("div", { class: "face-slot" })];
  /** The shot clock: a bar draining under the picture of the player to shoot. */
  private readonly clockBars: [HTMLElement, HTMLElement] = [h("div", { class: "clock-bar", hidden: true }, h("i")), h("div", { class: "clock-bar", hidden: true }, h("i"))];
  private clockLeft = 0;
  private clockKey = "";
  private clockLast = 0;
  private clockTicked = 0;
  /** Practice, time attack: the clock and the count. */
  ta: TimeAttack | null = null;
  taLast = 0;
  taTicked = 0;
  bubbleTimers: [number, number] = [0, 0];
  /** The quick chat panel: faces and lines to send. */
  readonly chatPanel = h("div", { class: "chat-panel", hidden: true, role: "dialog", "aria-label": "Quick chat" });
  chatTab: "emoji" | "text" = "emoji";
  /** When the computer last said something (it doesn't chatter). */
  cpuSpoke = 0;
  /** Top right: the spin ball, and the camera under it. */
  private readonly corner = h("div", { class: "hud-corner" });
  /** The balls the shot in play has potted, popping in as they drop. */
  private readonly potBox = h("div", { class: "pot-box", hidden: true, "aria-label": "Potted this shot" });
  private potShown: number[] = [];
  private readonly toast = h("div", { class: "toast", role: "status" });
  readonly menu = new Menu({ move: () => sfxMove(), select: () => sfxTap(), back: () => sfxBack() });
  /** The spin picker sits here, over the table. */
  private readonly sheet = h("div", { class: "sheet-layer", hidden: true });
  private readonly power = h("div", { class: "power", role: "group", "aria-label": "Power: pull down and let go to shoot, or hold Space" });
  /** The cue in the power bar: a picture of the 3D cue that slides down as you pull. */
  private readonly powerCue = h("img", { class: "power-cue", alt: "", draggable: "false" });
  /** How hard the shot will be, in per cent, over the power bar. */
  private readonly powerPct = h("span", { class: "power-pct", "aria-live": "off" }, "0%");
  private readonly fine = h("div", { class: "fine", role: "group", "aria-label": "Fine aim: drag up or down, or the up and down arrow keys" });
  private readonly roller = h("canvas", { class: "fine-roller" });
  private readonly aimTools = h("div", { class: "aim-tools" });
  private readonly spinBtn = h("button", { class: "spin-btn", type: "button", "aria-label": "Cue ball spin" });
  private readonly spinPic = h("canvas", { class: "spin-pic", width: 92, height: 92 });
  private toastTimer = 0;
  /** A badge just won, sliding in at the top; more wait their turn. */
  private readonly awardEl = h("div", { class: "award", role: "status" });
  private awardQueue: { kicker: string; name: string }[] = [];
  /** XP won in this game (a whole race), for the results. */
  xpGame = 0;
  private awardTimer = 0;
  /** A great shot called across the table: "Bank shot!" */
  private readonly shout = h("div", { class: "callout", "aria-live": "polite" });
  /** "You win!" across the table, as the game ends. */
  private readonly banner = h("div", { class: "win-banner", "aria-live": "assertive" });
  /** Over a highlight playing: what it is, and the way back. */
  readonly showEl = h("div", { class: "showcase", hidden: true });
  /** The end of a game: the winner, the two players face to face, what was won. */
  readonly results = h("div", { class: "results", hidden: true, role: "dialog", "aria-label": "Game over" });
  resultsKeys: ((e: KeyboardEvent) => void) | null = null;
  /** The first-game tips, and what the player has done since they began (null: no tips). */
  private readonly coach = new CoachCard(() => this.endCoach());
  private coachSeen: CoachSeen | null = null;
  private coachAim = 0;
  private coachPhase = "";

  constructor(readonly root: HTMLElement) {
    startTrophySync(); // (and badges won before they were trophies count as trophies)
    // someone who has played before needs no first-game tips
    if (!this.settings.coached && (loadCareer().shots > 0 || Object.values(loadStats()).some(r => r.played > 0))) {
      this.settings.coached = true;
      saveSettings(this.settings);
    }
    setSound(this.settings.sound);
    setHaptics(this.settings.haptics);
    this.game = new Game({
      update: () => this.updateHud(),
      say: text => this.say(text),
      shotDone: out => this.shotDone(out),
    });
    this.game.guideLong = this.settings.guide === "long";
    this.game.guideBasic = this.settings.guide === "basic";
    this.game.cameraMode = this.settings.camera;
    this.game.graphics = this.settings.graphics;
    this.applyLook();
    this.applyMotion();
    window.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener?.("change", () => this.applyMotion());
    this.buildHud();
    // A new page of the menu: its rows come in one after another (the same page shown again, an
    // option changed, stays still)
    const show = this.menu.show.bind(this.menu);
    let shown = "";
    this.menu.show = page => {
      const fresh = page.head !== shown || !this.menu.open;
      shown = page.head;
      show(page);
      this.glide();
      if (!fresh) return;
      this.menu.el.classList.add("cascade");
      this.menu.el.querySelectorAll<HTMLElement>(".ui-row").forEach((r, i) => r.style.setProperty("--i", String(Math.min(i, 9))));
    };
    root.append(h("div", { class: "stage" }, this.game.canvas, h("div", { class: "vignette", "aria-hidden": "true" }), this.hud, this.toast, this.shout, this.banner, this.showEl, this.awardEl, this.coach.el, this.results, this.sheet, this.menu.el));
    this.layout();
    window.addEventListener("resize", () => this.layout());
    // The power bar follows the computer's cue and the Space key too.
    const tick = () => {
      // a menu over a game (pause, its submenus, a confirmation) stops the game, the computer too
      this.game.paused = (this.menu.open || !!this.introEl) && !this.hud.hidden;
      // the main menu, with no game in front of it: the table turns slowly behind it
      this.game.circling = this.menu.open && this.hud.hidden && this.menu.el.getAttribute("aria-label") === "Main menu";
      this.clockTick();
      taTick(this);
      if (!this.hud.hidden) { this.paintPower(); this.coachTick(); }
      else if (this.coachSeen) this.coach.hide();
      this.root.classList.toggle("slowmo", this.game.slowing);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.addEventListener("keydown", e => this.onKey(e, true));
    window.addEventListener("keyup", e => this.onKey(e, false));
    window.addEventListener("pointerdown", () => unlockAudio(), { capture: true });
    // a game controller: its buttons come in as keys; the stick and the trigger here
    new Gamepads({
      aiming: () => {
        const g = this.game;
        return !this.hud.hidden && !this.menu.open && this.sheet.hidden && this.results.hidden && this.chatPanel.hidden &&
          g.phase === "aim" && g.humanTurn && g.interactive && !g.arranging;
      },
      turn: by => this.game.turnAim(by),
      power: p => { this.game.setPower(p ?? 0); this.power.classList.toggle("held", p !== null); this.paintPower(); },
      shoot: p => { this.power.classList.remove("held"); unlockAudio(); this.game.shoot(p); this.paintPower(); this.updateHud(); },
      connected: () => { if (!this.hud.hidden) this.say("Controller ready"); this.root.classList.add("pad"); },
    });
    // closing the page mid-shot: the shot still counts, as it would have
    window.addEventListener("pagehide", () => { if (!this.hud.hidden) this.game.finishNow(); });
    account.subscribe(() => {
      if (this.mode.kind === "cpu" && !this.hud.hidden) this.names[0] = this.myName();
    });

    // A demo rack sits behind the menu.
    this.game.start(newMatch(0), { names: ["", ""], cpu: [null, null] }, false);
    const params = new URLSearchParams(location.search);
    const saved = loadMatch();
    const shared = params.has("table") ? decodeLayout(params.get("table")!) : null;
    if (params.has("table")) {
      // the link's done its job: a reload shouldn't set the table again
      params.delete("table");
      const q = params.toString();
      history.replaceState(history.state, "", location.pathname + (q ? `?${q}` : "") + location.hash);
    }
    if (shared) this.offerTable(shared);
    else if (params.has("continue") && saved) this.resume(saved);
    else this.showMenu();
  }

  myName(): string {
    const n = account.state.status === "signed-in" ? account.displayName : "";
    return n && n !== "Guest" ? n : "You";
  }

  /** Dress the table: your cloth and cue, or ones being tried on in the shop. */
  applyLook(cloth = this.settings.cloth, cue = this.settings.cue, room = this.settings.room): void {
    const c = clothOf(cloth);
    this.game.setLook({ cloth: c.cloth, dark: c.dark }, cueOf(cue));
    this.game.setRoom(roomOf(room).look);
    // (the power bar's cue is a 3D render read back from the graphics card: while only the menu
    // is up, it's drawn once the page is quiet, so it never holds up the menu appearing)
    const look = cueOf(cue);
    this.whenHud(() => { this.powerCue.src = cueImage(look, 24, 300); });
  }

  /**
   * Draw something only the HUD shows: now if the HUD's up, else when the browser's next idle (and
   * at the latest as the HUD comes up), so the first thing on screen, the menu, comes sooner.
   */
  private whenHud(draw: () => void): void {
    if (!this.hud.hidden) { draw(); return; }
    this.hudJobs.push(draw);
    if (this.hudJobs.length > 1) return;
    const run = () => { const jobs = this.hudJobs.splice(0); for (const job of jobs) job(); };
    // (a few seconds in, so the start's own work, the table's first frames, is done first)
    window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 3000 });
      else run();
    }, 3000);
  }
  private readonly hudJobs: (() => void)[] = [];
  private spinWaiting = false;

  save(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    setSound(this.settings.sound);
    setHaptics(this.settings.haptics);
    this.game.guideLong = this.settings.guide === "long";
    this.game.guideBasic = this.settings.guide === "basic";
    this.game.cameraMode = this.settings.camera;
    this.game.graphics = this.settings.graphics;
    this.paintCameraBtn();
    this.applyLook();
    this.applyMotion();
  }

  /** Reduced motion, from the setting or (on Auto) the device: still markers, camera cuts, plain fades. */
  applyMotion(): void {
    const m = this.settings.motion;
    const calm = m === "reduced" || (m === "auto" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    document.documentElement.classList.toggle("calm", calm);
    this.game.calm = calm;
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
  layout(): void {
    const vw = window.innerWidth, vh = window.innerHeight;
    const narrow = vw < 560;
    const short = vh < 460;
    const rails = narrow && vh > vw * 1.35;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    this.root.classList.toggle("narrow", narrow);
    this.root.classList.toggle("short", short);
    this.root.classList.toggle("rails", rails);
    for (const el of [this.power, this.aimTools, this.menuBtn, this.corner, this.status, this.toast, this.actions, this.arrangeBar]) el.removeAttribute("style");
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
      const [pl, al] = this.settings.hand === "left" ? [b.x + b.w - rail * 0.4, b.x + rail * 0.4] : [b.x + rail * 0.4, b.x + b.w - rail * 0.4];
      put(this.power, pl);
      put(this.aimTools, al);
      // the turn pill over the head rail, at the bottom
      const pillY = Math.round(b.y + b.h - rail / 2);
      for (const el of [this.status, this.toast]) el.setAttribute("style", `top:${pillY}px`);
      // the free table's bar over the status pill (which it stands in for)
      this.arrangeBar.setAttribute("style", `top:${pillY}px;left:50%;--b:${Math.round(clamp(rail - 8, 24, 34))}px`);
      // the action buttons on the far (top) rail
      this.actions.setAttribute("style", `top:${Math.round(b.y + rail / 2)}px;left:50%;--b:${Math.round(clamp(rail - 6, 28, 40))}px`);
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
    // (left-handed, the two columns change sides; the buttons above them stay put)
    const lefty = this.settings.hand === "left";
    const pw = Math.round(clamp(k * 13, 38, 58));
    const fw = Math.round(clamp(k * 9, 28, 46));
    const leftCol = Math.round(b.x * 0.58);
    // the right one starts just past the return rail (which runs about 10 cm out from the wood)
    const rightCol = Math.round(Math.min(b.x + b.w + 10 * k + 8 + fw / 2, vw - (lefty ? pw : fw) / 2 - 8));
    const px = Math.round((lefty ? rightCol : leftCol) - pw / 2);
    this.power.setAttribute("style", `left:${px}px;top:${colTop}px;height:${colH}px;--w:${pw}px`);
    const fx = Math.round((lefty ? leftCol : rightCol) - fw / 2);
    this.aimTools.setAttribute("style", `left:${fx}px;top:${colTop}px;height:${colH}px;--w:${fw}px`);
    // the corners line up with those columns
    const btn = Math.round(clamp(top * 0.62, 40, 66));
    this.menuBtn.setAttribute("style", `left:${Math.round(leftCol - btn / 2)}px;--b:${btn}px`);
    this.corner.setAttribute("style", `left:${Math.round(rightCol - btn / 2)}px;--b:${btn}px`);
    if (lefty) {
      // the power bar's reading sits over its top: keep it clear of the buttons in that corner
      const clear = Math.round(this.corner.getBoundingClientRect().bottom + 30);
      if (clear > colTop) this.power.setAttribute("style", `left:${px}px;top:${clear}px;height:${colH - (clear - colTop)}px;--w:${pw}px`);
    }
    // the turn pill on the near rail, right of the middle pocket
    const pillY = Math.round(b.y + b.h - rail / 2);
    for (const el of [this.status, this.toast]) el.setAttribute("style", `top:${pillY}px;left:${Math.round(b.x + b.w * 0.7)}px`);
    // the free table's bar along the far rail
    this.arrangeBar.setAttribute("style", `top:${Math.round(b.y + rail / 2)}px;left:${Math.round(b.x + b.w / 2)}px;--b:${Math.round(clamp(rail - 8, 24, 36))}px`);
    // the action buttons on the same rail, left of the middle pocket
    this.actions.setAttribute("style", `top:${pillY}px;left:${Math.round(b.x + b.w * 0.3)}px;--b:${Math.round(clamp(rail * 1.05, 28, 44))}px`);
  }

  // ————— HUD —————

  private buildHud(): void {
    this.menuBtn.append(icon("menu"));
    this.menuBtn.addEventListener("click", () => showPause(this));
    // the console's guide came up over a game: pause it underneath
    window.addEventListener("tuckzed:guide", e => { if ((e as CustomEvent<{ open: boolean }>).detail.open && !this.hud.hidden && !this.menu.open) showPause(this); });
    this.cameraBtn.addEventListener("click", () => this.toggleCamera());
    this.paintCameraBtn();
    this.corner.append(this.cameraBtn);
    this.actions.append(this.hintBtn, this.replayBtn, this.speedBtn, this.moveBtn, this.undoBtn);
    this.speedBtn.addEventListener("click", () => this.toggleSpeed());
    this.moveBtn.append(icon("move"));
    this.moveBtn.addEventListener("click", () => this.arrange());
    this.hintBtn.append(icon("help"));
    this.hintBtn.addEventListener("click", () => this.hint());
    this.replayBtn.append(icon("replay"));
    this.replayBtn.addEventListener("click", () => this.replay());
    this.undoBtn.append(icon("undo"));
    this.undoBtn.addEventListener("click", () => this.undo());
    this.pot.append(this.stake, this.potBox);
    for (const seat of [0, 1] as Seat[]) {
      this.faces[seat].append(this.faceSlots[seat], this.clockBars[seat], this.bubbles[seat]);
      this.chatBtns[seat].addEventListener("click", () => chatButton(this, seat));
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
    let rollerWaiting = false;
    const paintRoller = () => {
      // (a 3D render: while only the menu's up, at a quiet moment)
      if (this.hud.hidden) {
        if (!rollerWaiting) { rollerWaiting = true; this.whenHud(() => { rollerWaiting = false; paintRoller(); }); }
        return;
      }
      const k = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));
      const w = Math.round((this.fine.clientWidth || 34) * k), hh = Math.round((this.fine.clientHeight || 220) * k);
      if (this.roller.width !== w || this.roller.height !== hh) { this.roller.width = w; this.roller.height = hh; }
      drawRoller(this.roller, turn);
    };
    paintRoller();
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
    this.hud.append(board, this.menuBtn, this.corner, this.power, this.aimTools, this.actions, this.arrangeBar, this.status, this.chatPanel);
    // a tap anywhere else closes the chat panel
    window.addEventListener("pointerdown", e => {
      if (this.chatPanel.hidden) return;
      const t = e.target as Node;
      if (!this.chatPanel.contains(t) && !this.chatBtns.some(b => b.contains(t))) closeChat(this);
    }, { capture: true });
    // the roller is drawn to its size, which changes with the layout
    new ResizeObserver(() => paintRoller()).observe(this.fine);
  }

  /** What the power bar shows, and (after a shot) when it began to drain back to empty. */
  private powerShown = 0;
  private drainFrom = 0;
  private drainAt = -1;

  private paintPower(): void {
    const p = this.game.power;
    const hp = this.game.hintPower;
    this.power.classList.toggle("has-hint", hp !== null);
    if (hp !== null) this.power.style.setProperty("--hint", String(hp));
    // the bar follows the pull exactly; let go (a shot) and it drains back over 0.4 s, eased
    // here, frame by frame (not a CSS transition: phones didn't always redraw one)
    let shown = p;
    if (p <= 0.005 && this.powerShown > 0.005 && !document.documentElement.classList.contains("calm")) {
      const now = performance.now();
      if (this.drainAt < 0) { this.drainAt = now; this.drainFrom = this.powerShown; }
      const k = Math.min(1, (now - this.drainAt) / 400);
      shown = k < 1 ? this.drainFrom * (1 - k) ** 3 : 0;
    }
    if (shown <= 0.005 || p > 0.005) this.drainAt = -1;
    this.powerShown = shown;
    this.power.style.setProperty("--p", shown.toFixed(4));
    const pct = `${Math.round(p * 100)}%`;
    if (this.powerPct.textContent !== pct) this.powerPct.textContent = pct;
    this.power.classList.toggle("pulled", p > 0.005);
  }

  /** The groups each player's rack last showed, and when they were decided (ms; for the deal). */
  private readonly groupShown: [unknown, unknown] = [null, null];
  private readonly dealtAt: [number, number] = [-1e9, -1e9];
  /** The ball to hit (9-ball, 10-ball) the rack last lit, and when it changed. */
  private nextShown: number | undefined = undefined;
  private nextAt = -1e9;

  private paintSpinBtn(): void {
    // (a 3D render too: while only the menu's up, at a quiet moment)
    if (this.hud.hidden) {
      if (!this.spinWaiting) { this.spinWaiting = true; this.whenHud(() => { this.spinWaiting = false; this.paintSpinBtn(); }); }
      return;
    }
    const s = this.game.spin;
    const key = `${s.x.toFixed(3)},${s.y.toFixed(3)}`;
    if (this.spinPic.dataset.key === key) return;
    // spin set: the button gives a small pulse (not the first time it's drawn)
    if (this.spinPic.dataset.key !== undefined) {
      this.spinBtn.classList.remove("pulse");
      void this.spinBtn.offsetWidth;
      this.spinBtn.classList.add("pulse");
    }
    this.spinPic.dataset.key = key;
    drawSpin(this.spinPic, s.x, s.y);
    if (this.spinPic.parentNode !== this.spinBtn) this.spinBtn.replaceChildren(this.spinPic);
  }

  /** A player's picture: your avatar, or a 3D ball with a face for the computer and for a friend. */
  avatarFor(seat: Seat): Node {
    const img = (src: string) => h("img", { src, alt: "", draggable: "false" });
    if (this.mode.kind === "local" && this.mode.watch) return img(faceImage(this.mode.watch[seat]));
    if (seat === 0) return playerAvatar();
    return img(this.mode.kind === "cpu" ? faceImage(this.mode.level) : faceImage("friend2"));
  }

  updateHud(): void {
    const g = this.game;
    if (!g.match || this.hud.hidden) return;
    const rules = g.match.rules;
    const game = rules.game ?? "eight";
    for (const seat of [0, 1] as Seat[]) {
      const group = rules.groups[seat];
      if (group !== this.groupShown[seat]) { this.groupShown[seat] = group; this.dealtAt[seat] = group ? performance.now() : -1e9; }
      const chips = h("div", { class: "rack" });
      if (game === "straight") {
        // the points, against the goal
        chips.classList.add("open");
        const pts = rules.points?.[seat] ?? 0;
        chips.append(h("span", { class: "rack-note" }, rules.breakShot ? "Break" : `${pts} of ${rules.goal ?? STRAIGHT_GOAL} points`));
      } else if (game === "nine" || game === "ten") {
        // the balls still up, lowest first: the one to hit lit
        chips.classList.add("nine");
        const up = g.match.balls.filter(b => b.n !== 0 && b.pocket === null).map(b => b.n).sort((a, b) => a - b);
        up.forEach((n, i) => chips.append(this.chip(n, false, false, i === 0)));
        // the ball to hit changed: it gives a little pop (carried on across the HUD's redraws)
        if (up[0] !== this.nextShown) { this.nextShown = up[0]; this.nextAt = performance.now(); }
        const since = performance.now() - this.nextAt;
        if (since < 600) chips.querySelector(".socket.next")?.setAttribute("style", `--t0:${-Math.round(since)}ms`);
      } else if (game === "challenge") {
        // the balls to clear, each in its socket; the ones to leave up dimmed at the end
        const avoid = rules.avoid ?? [];
        const all = g.match.balls.filter(b => b.n !== 0).map(b => b.n).sort((a, b) => a - b);
        const low = lowest(g.match.balls, avoid);
        for (const n of all.filter(n => !avoid.includes(n))) chips.append(this.chip(n, !g.ballLeft(n), false, !!rules.ordered && n === low));
        for (const n of avoid) chips.append(this.chip(n, !g.ballLeft(n), true));
      } else if (game === "practice") {
        chips.classList.add("open");
        const up = g.match.balls.filter(b => b.n !== 0 && b.pocket === null).length;
        const k = this.killer;
        chips.append(h("span", { class: "rack-note" }, k
          ? `${"♥".repeat(k.lives[k.turn])}${"♡".repeat(Math.max(0, KILLER_LIVES - k.lives[k.turn]))} · ${up} ball${up === 1 ? "" : "s"} up`
          : rules.breakShot ? "Break" : `${up} left · ${g.match.shots} shot${g.match.shots === 1 ? "" : "s"}`));
      } else if (group) {
        // each ball in its socket; a potted one leaves the socket empty
        for (const b of g.groupBalls(seat)) chips.append(this.chip(b.n, b.down));
        const all = g.groupBalls(seat).every(b => b.down);
        chips.append(this.chip(8, !g.ballLeft(8), !all));
        // the groups just decided: the balls deal into the rack one after another (each redraw of
        // the HUD carries on where the last left off)
        const since = performance.now() - this.dealtAt[seat];
        if (since < 1200) {
          chips.classList.add("deal");
          chips.style.setProperty("--t0", `${-Math.round(since)}ms`);
          [...chips.children].forEach((c, i) => (c as HTMLElement).style.setProperty("--i", String(i)));
        }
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
    // the turn passing: a light runs across to the new player's name bar
    if (rules.winner === null && this.shownTurn !== rules.turn) {
      if (this.shownTurn !== null && g.match.shots > 0) this.sweepTurn(rules.turn);
      this.shownTurn = rules.turn;
    }
    paintChatBtns(this);
    this.paintStake();
    this.undoBtn.hidden = this.mode.kind !== "practice" || this.scored;
    this.hintBtn.hidden = !solo(rules) || this.noHint;
    this.hintBtn.disabled = g.phase !== "aim" || g.hinting;
    this.replayBtn.hidden = !g.canReplay && !g.replayOn;
    this.replayBtn.classList.toggle("on", g.replayOn);
    this.undoBtn.disabled = !g.canUndo;
    this.moveBtn.hidden = this.mode.kind !== "practice" || this.scored;
    this.moveBtn.disabled = !g.arranging && !g.canArrange;
    this.moveBtn.classList.toggle("on", g.arranging);
    this.paintArrange();
    const name = this.names[rules.turn];
    const you = (this.mode.kind === "cpu" || solo(rules)) && rules.turn === 0 && (this.three?.players.length ?? 1) === 1 && !this.killer;
    let text = "";
    if (rules.winner !== null) text = "";
    else if (g.phase === "replay") text = "Replay";
    else if (g.phase === "cpu") text = `${name} is thinking…`;
    else if (g.phase === "aim") {
      const who = you ? "Your" : `${name}'s`;
      if (g.arranging) text = "";
      else if (rules.breakShot) text = `${who} break`;
      else if (g.hinting) text = "Finding a shot…";
      else if (g.hintPower !== null) text = `Hint · ${Math.round(g.hintPower * 100)}% power`;
      else if (this.cuts?.layout) text = `A ${this.cuts.layout.cut}° cut · the 1 in the lit pocket`;
      else if (this.banks?.layout) text = "Bank the 1 · off the far cushion, into the lit pocket";
      else if (rules.ballInHand !== "none") text = `${who} shot · ball in hand`;
      else if (game === "nine" || (game === "ten" && !g.onBlack) || rules.ordered) text = `${who} shot · hit the ${lowest(g.match.balls, rules.avoid)} first`;
      else if (g.onBlack) text = g.calledByHand ? `${who} shot · pocket called` : `${who} shot · tap a pocket to call it`;
      else text = `${who} shot`;
    }
    if (this.status.textContent !== text) {
      // a new message slides up into the pill
      const fresh = this.status.textContent !== "";
      this.status.textContent = text;
      if (fresh) { this.status.classList.remove("swap"); void this.status.offsetWidth; this.status.classList.add("swap"); }
    }
    this.paintPotted();
    const mine = g.phase === "aim" && g.humanTurn;
    this.hud.classList.toggle("their-turn", !mine);
    this.paintPower();
    this.paintSpinBtn();
  }

  /**
   * A player's picture reacting to their shot: a hop for a pot, a shake for a foul (or a game
   * lost), a droop for a miss; a computer player's face smiles or frowns for a moment too (CSS;
   * none with reduced motion).
   */
  private react(seat: Seat, how: "pot" | "foul" | "miss"): void {
    if (document.documentElement.classList.contains("calm")) return;
    const face = this.faces[seat];
    face.classList.remove("react-pot", "react-foul", "react-miss");
    void face.offsetWidth;
    face.classList.add(`react-${how}`);
    const who = this.mode.kind === "cpu" && seat === 1 ? this.mode.level : this.mode.kind === "local" && this.mode.watch ? this.mode.watch[seat] : null;
    const img = face.querySelector<HTMLImageElement>(".avatar img");
    if (!who || !img || how === "miss") return;
    const was = faceImage(who);
    img.src = faceImage(who, how === "pot" ? "smile" : "frown");
    window.clearTimeout(this.moodTimers[seat]);
    this.moodTimers[seat] = window.setTimeout(() => { if (img.isConnected) img.src = was; }, 1800);
  }
  private readonly moodTimers: [number, number] = [0, 0];

  /**
   * Draw ahead the HUD pictures this game may want later (every ball, and the computer players'
   * smiling and frowning faces), one at a time while the game starts. Each is a render read back
   * from the graphics card, which mid-shot could hold up the page (a slow card, software
   * graphics); kept once made, they're then there at once.
   */
  private warmPictures(mode: Mode): void {
    const who = mode.kind === "cpu" ? [mode.level] : mode.kind === "local" && mode.watch ? [...mode.watch] : [];
    const jobs: (() => unknown)[] = [];
    for (let n = 0; n <= 15; n++) jobs.push(() => ballImage(n));
    for (const w of who) for (const mood of ["smile", "frown"] as const) jobs.push(() => faceImage(w, mood));
    const next = () => { const job = jobs.shift(); if (!job) return; job(); window.setTimeout(next, 30); };
    window.setTimeout(next, 60);
  }

  /**
   * A new game between two: the players square up across the table. Their pictures and names
   * sweep in from the sides, VS lands between them with a flash and what's played for under it,
   * then they part and the HUD comes in. The game waits; a tap or a key skips it.
   */
  private versus(mode: Mode): void {
    this.introEl?.remove();
    const game = mode.kind === "cpu" || mode.kind === "local" ? mode.game : undefined;
    const what = mode.kind === "cpu" && mode.cup !== undefined ? `${cupName(mode.masters)} · ${roundsOf(mode.masters)[mode.cup].name}`
      : mode.kind === "cpu" && mode.league !== undefined ? `League · round ${mode.league + 1}`
      : mode.kind === "local" && mode.party ? `Party cup · ${PARTY_ROUNDS[mode.party.match]}`
      : `${game ? rackName(game) : "8-ball"}${this.raceOf() > 1 ? ` · race to ${this.raceOf()}` : ""}`;
    const prize = this.bet > 0 ? `Prize ${money(this.bet * PAYOUT)}` : "";
    const side = (seat: Seat) => h("div", { class: `vs-side vs-${seat === 0 ? "l" : "r"}` },
      h("div", { class: "vs-face" }, this.avatarFor(seat)),
      h("div", { class: "vs-name" }, this.names[seat]));
    const el = h("div", { class: "vs-intro", "aria-hidden": "true" },
      h("div", { class: "vs-band" }),
      side(0), side(1),
      h("div", { class: "vs-mid" }, h("div", { class: "vs-vs" }, "VS"), h("div", { class: "vs-what" }, what), prize ? h("div", { class: "vs-prize" }, prize) : ""));
    this.introEl = el;
    this.hud.before(el);
    sfxMove();
    window.setTimeout(() => { if (this.introEl === el) sfxCallout(1); }, 380);
    const end = () => {
      if (this.introEl !== el) return;
      this.introEl = null;
      el.classList.add("out");
      // (now the HUD comes in)
      this.hud.classList.remove("late", "enter");
      void this.hud.offsetWidth;
      this.hud.classList.add("enter");
      window.setTimeout(() => el.remove(), 450);
    };
    el.addEventListener("pointerdown", end);
    this.introEnd = end;
    window.setTimeout(end, 1750);
  }
  private introEl: HTMLElement | null = null;
  private introEnd: () => void = () => {};

  /** The seat whose turn the HUD last showed (null: a new game). */
  private shownTurn: Seat | null = null;

  /**
   * It's `seat`'s turn now: a band of light sweeps out along their name bar from their picture,
   * which gives a little pop (CSS; none with reduced motion).
   */
  private sweepTurn(seat: Seat): void {
    for (const el of [this.sides[seat], this.faces[seat]]) {
      el.classList.remove("turn-in");
      void el.offsetWidth; // (so the animation starts again)
      el.classList.add("turn-in");
    }
    this.sides[other(seat)].classList.remove("turn-in");
    this.faces[other(seat)].classList.remove("turn-in");
  }

  private chip(n: number, down: boolean, locked = false, next = false): HTMLElement {
    const socket = h("span", { class: `socket${down ? " empty" : ""}${locked ? " locked" : ""}${next ? " next" : ""}`, title: down ? `${n}, potted` : String(n) });
    if (!down) socket.append(h("img", { class: "chip", src: ballImage(n), alt: String(n), draggable: "false" }));
    return socket;
  }

  /** The centre box: the balls this shot has potted, each one popping in as it drops. */
  private paintPotted(): void {
    const now = this.game.potted;
    const same = now.length >= this.potShown.length && this.potShown.every((n, i) => now[i] === n);
    if (!same) { this.potBox.replaceChildren(); this.potShown = []; }
    const fly: [HTMLImageElement, Vec][] = [];
    for (const n of now.slice(this.potShown.length)) {
      const img = h("img", { class: `pot-ball${n === 0 ? " scratch" : ""}`, src: ballImage(n), alt: n === 0 ? "cue ball" : String(n), draggable: "false" }) as HTMLImageElement;
      this.potBox.append(img);
      const from = this.game.potFrom.get(n);
      this.game.potFrom.delete(n);
      if (from) fly.push([img, from]);
    }
    this.potShown = [...now];
    this.potBox.hidden = now.length === 0;
    if (!document.documentElement.classList.contains("calm")) for (const [img, from] of fly) this.flyUp(img, from);
  }

  /**
   * A ball just potted rises out of its pocket and arcs up into its place in the centre box,
   * landing there with a little bounce (`img`: its picture in the box, held back till it lands).
   */
  private flyUp(img: HTMLImageElement, at: Vec): void {
    const to = img.getBoundingClientRect();
    if (!to.width || !img.animate) return;
    const c = this.game.canvas.getBoundingClientRect();
    const p = this.game.seenAt(at);
    const x0 = c.left + p.x - to.width / 2, y0 = c.top + p.y - to.height / 2;
    const dx = to.left - x0, dy = to.top - y0;
    const ball = img.cloneNode() as HTMLImageElement;
    ball.className = "pot-fly";
    ball.alt = "";
    Object.assign(ball.style, { left: `${x0}px`, top: `${y0}px`, width: `${to.width}px`, height: `${to.height}px` });
    document.body.append(ball);
    const lift = Math.min(90, 30 + Math.hypot(dx, dy) * 0.18);
    const DELAY = 180, FLY = 620;
    ball.animate([
      { transform: "translate(0, 0) scale(0.5)", opacity: 0 },
      { transform: "translate(0, -6px) scale(0.9)", opacity: 1, offset: 0.12 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - lift}px) scale(1.35)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1 },
    ], { duration: FLY, delay: DELAY, easing: "cubic-bezier(.35,.1,.35,1)", fill: "both" }).finished.then(() => ball.remove(), () => ball.remove());
    img.style.animation = `pot-land .3s var(--ui-ease) ${(DELAY + FLY) / 1000}s both`;
  }

  // ————— The shot clock —————

  /** Seconds a shot in this game (0: no clock). */
  private clockOf(m: Mode = this.mode): number {
    return m.kind === "cpu" || m.kind === "local" ? m.clock ?? 0 : 0;
  }

  /**
   * Each frame: while a person is to shoot, their seconds run down (not while the game is paused);
   * the last five tick; at nought the turn goes, as a foul.
   */
  private clockTick(): void {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - this.clockLast) / 1000));
    this.clockLast = now;
    const limit = this.clockOf();
    const g = this.game;
    const live = limit > 0 && !this.hud.hidden && g.interactive && g.phase === "aim" && g.humanTurn && g.match.rules.winner === null;
    if (!live) {
      for (const b of this.clockBars) b.hidden = true;
      if (g.phase !== "aim") this.clockKey = "";
      return;
    }
    const key = `${g.match.shots}|${g.turn}`;
    if (key !== this.clockKey) {
      this.clockKey = key;
      this.clockLeft = limit;
      this.clockTicked = Math.ceil(limit);
    }
    if (!g.paused) this.clockLeft -= dt;
    const left = Math.max(0, this.clockLeft);
    const seat = g.turn;
    this.clockBars[other(seat)].hidden = true;
    const bar = this.clockBars[seat];
    bar.hidden = false;
    bar.style.setProperty("--k", (left / limit).toFixed(4));
    bar.classList.toggle("low", left <= 5);
    bar.title = `${Math.ceil(left)} s to shoot`;
    if (left <= 5 && Math.ceil(left) < this.clockTicked) {
      this.clockTicked = Math.ceil(left);
      if (left > 0) sfxMove();
    }
    if (left > 0) return;
    // out of time: a foul, and the table goes over
    this.clockKey = "";
    bar.hidden = true;
    this.closeSheet();
    const out = timeOut(g.match.rules, this.names);
    this.stats[seat].fouls++;
    this.stats[seat].run = 0;
    if (seat === 0 && this.mode.kind === "cpu") this.run = 0;
    buzzFoul();
    sfxBack();
    g.forfeitTurn(out);
    this.store();
  }

  // ————— First-game tips —————

  /** A new game: the tips, if this player hasn't had them (or has asked for them again). */
  startCoach(fresh: boolean): void {
    this.coach.hide();
    this.coachSeen = fresh && !this.settings.coached && !this.watching ? { turned: 0, shots: 0, spun: false } : null;
    this.coachAim = this.game.aim;
    this.coachPhase = this.game.phase;
  }

  private endCoach(): void {
    if (!this.coachSeen) return;
    this.coachSeen = null;
    this.coach.hide();
    this.save({ coached: true });
  }

  /** Each frame of a game: watch what the player does, and show the tip for what's next. */
  private coachTick(): void {
    const seen = this.coachSeen;
    if (!seen) return;
    const g = this.game;
    const ready = g.phase === "aim" && g.humanTurn && g.interactive && !this.menu.open && this.sheet.hidden && this.results.hidden;
    if (ready) {
      const d = Math.abs(((g.aim - this.coachAim + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (d < 1) seen.turned += d;
    }
    this.coachAim = g.aim;
    if (this.coachPhase === "aim" && g.phase !== "aim" && g.phase !== "idle") seen.shots++;
    this.coachPhase = g.phase;
    const tip = coachStep(seen);
    if (tip === "spin" && (!this.sheet.hidden || g.spin.x !== 0 || g.spin.y !== 0)) seen.spun = true;
    const now = coachStep(seen);
    if (!now) { this.endCoach(); return; }
    if (!ready || g.phase === "over") { this.coach.hide(); return; }
    const touch = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    const target = now === "power" ? this.power : now === "spin" ? this.spinBtn : null;
    this.coach.show(COACH_TIPS.indexOf(now), COACH_TIPS.length, tipText(now, touch), target, this.game.tableBox());
  }

  say(text: string): void {
    this.toast.textContent = text;
    // (a longer line, like a miss tip, wraps instead of being cut short on a phone)
    this.toast.classList.toggle("long", text.length > 34);
    this.toast.classList.add("show");
    this.root.classList.add("toasting");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.remove("show");
      this.root.classList.remove("toasting");
    }, 2600);
  }

  // ————— Matches —————

  seats(): Seats {
    const m = this.mode;
    return { names: this.names, cpu: m.kind === "cpu" ? [null, m.rated ? tuneFor(m.rated) : m.level] : m.kind === "local" && m.watch ? [m.watch[0], m.watch[1]] : [null, null] };
  }

  /**
   * Start a game (or carry on with `match`). For a new game against the computer, `bet` comes out
   * of the wallet here; a continued game keeps the bet it was started with.
   */
  play(mode: Mode, names: [string, string], match?: Match, bet = 0, more: { stats?: MatchStats; frames?: [number, number]; nextRack?: boolean } = {}): void {
    if (mode.kind !== "cpu") bet = 0;
    if (!match && bet > 0 && !spend(bet)) bet = 0;
    this.bet = bet;
    this.shownTurn = null;
    this.mode = mode;
    this.names = names;
    this.run = 0;
    this.stats = more.stats ?? newStats();
    this.ta = mode.kind === "practice" && mode.timed && !match ? newTimeAttack() : null;
    this.cuts = mode.kind === "practice" && mode.cuts ? { bands: cutSession(), i: 0, rec: blankCuts(), layout: null } : null;
    this.banks = mode.kind === "practice" && mode.banks ? { i: 0, made: 0, layout: null } : null;
    this.game.fixedPocket = null;
    if (!(mode.kind === "practice" && mode.killer)) this.killer = null;
    this.reel = [];
    this.theyShot = !!match && match.shots > 0;
    this.game.preview = this.previewOn(mode);
    // watching: the aiming tools aren't yours to use, and it starts at normal speed
    const watch = mode.kind === "local" && !!mode.watch;
    this.root.classList.toggle("watching", watch);
    this.speedBtn.hidden = !watch;
    this.game.pace = 1;
    this.speedBtn.textContent = "1×";
    this.speedBtn.classList.remove("on");
    this.taTicked = 0;
    this.root.classList.remove("hurry");
    if (!more.nextRack) this.xpGame = 0;
    this.frames = more.frames ? [more.frames[0], more.frames[1]] : [0, 0];
    this.paintStake();
    const m = match ?? this.freshMatch(mode);
    this.root.classList.toggle("solo", mode.kind === "practice" || mode.kind === "challenge");
    this.menu.hide();
    this.closeSheet();
    closeChat(this);
    hideBubble(this, 0);
    hideBubble(this, 1);
    hideResults(this);
    this.hud.hidden = false;
    // (whatever the HUD shows that was waiting for a quiet moment: now)
    for (const job of this.hudJobs.splice(0)) job();
    // (measured now it's showing: the left-handed power bar keeps clear of the corner buttons)
    if (this.settings.hand === "left") this.layout();
    // the HUD comes in: the scoreboard drops down, the tools slide in from the sides (after the
    // two players have squared up, for a new game between two)
    const intro = !match && !more.nextRack && (mode.kind === "cpu" || mode.kind === "local") && !document.documentElement.classList.contains("calm");
    this.hud.classList.remove("enter", "late");
    void this.hud.offsetWidth;
    this.hud.classList.add("enter");
    this.hud.classList.toggle("late", intro);
    this.game.start(m, this.seats());
    if (this.cuts?.layout) this.game.fixedPocket = this.cuts.layout.pocket;
    if (this.banks?.layout) this.game.fixedPocket = this.banks.layout.pocket;
    this.updateHud();
    this.startCoach(!match);
    this.clock.start(!match);
    if (intro) this.versus(mode);
    this.warmPictures(mode);
    this.note("Playing");
    if (!match) {
      if (this.cuts) this.say("Pot the 1 in the lit pocket");
      else if (this.banks) this.say("Bank the 1 off the far cushion into the lit pocket");
      else if (mode.kind === "practice" && mode.killer) this.say(`${names[0]} breaks: pot one or lose a life`);
      else if (mode.kind === "practice" && mode.three) this.say(mode.three.players.length > 1 ? `${names[0]} breaks` : "Break when you're ready");
      else if (mode.kind === "practice") this.say(this.ta ? "The clock starts with your break" : "Break when you're ready");
      else if (mode.kind === "cpu" || mode.kind === "local") {
        this.say(this.mode.kind === "cpu" && this.firstBreak === 0 ? "You break" : `${names[this.firstBreak]} breaks`);
      }
    }
    this.store();
  }

  /** A new rack for a kind of game. */
  freshMatch(mode: Mode): Match {
    if (mode.kind === "practice" && mode.three) return { balls: rackThree(), rules: newRules(0, "practice"), shots: 0 };
    if (mode.kind === "practice" && mode.cuts) return cutMatch(this);
    if (mode.kind === "practice" && mode.banks) return bankMatch(this);
    if (mode.kind === "practice") {
      const m = newMatch(0, Math.random, "practice");
      if (mode.freeCue && !mode.timed) m.rules.freeCue = true;
      return m;
    }
    if (mode.kind === "challenge") return challengeMatch(this.challengeOf(mode));
    return newMatch(this.firstBreak, Math.random, mode.game ?? "eight");
  }

  /** Practice and challenges: the computer lines up its best shot for you. */
  private hint(): void {
    if (this.menu.open || !solo(this.game.match.rules) || this.noHint) return;
    if (this.game.hint()) sfxTap();
  }

  /** Watch the last shot again; pressed again during it, stop. */
  private replay(): void {
    if (this.menu.open) return;
    if (this.game.replayOn) { this.game.endReplay(); return; }
    if (this.game.replay()) sfxTap();
  }

  /** The layout a challenge mode plays: one of the set ones, or the day's. */
  private challengeOf(mode: { id: number; daily?: string }): Challenge {
    return mode.daily ? dailyChallenge(mode.daily) : CHALLENGES[mode.id];
  }

  /** Practice: the free table on or off. */
  private arrange(on = !this.game.arranging): void {
    if (this.mode.kind !== "practice" || this.menu.open || this.scored) return;
    if (!this.game.setArranging(on)) return;
    sfxTap();
    // (upright, the bar stands where that would show, and says as much)
    if (on && !this.root.classList.contains("rails")) this.say("Drag any ball where you want it");
  }

  /** The free table's bar: what's been potted, to put back, and Done. */
  private paintArrange(): void {
    const g = this.game;
    const bar = this.arrangeBar;
    bar.hidden = !g.arranging;
    if (!g.arranging) { delete bar.dataset.key; return; }
    const down = g.match.balls.filter(b => b.n !== 0 && b.pocket !== null).map(b => b.n).sort((a, b) => a - b);
    const key = down.join(",");
    if (bar.dataset.key === key) return;
    bar.dataset.key = key;
    const chips = down.map(n => {
      const b = h("button", { class: "arrange-ball", type: "button", "aria-label": `Put the ${n} back`, title: `Put the ${n} back` },
        h("img", { src: ballImage(n), alt: "", draggable: "false" }));
      b.addEventListener("click", () => { if (this.game.returnBall(n)) sfxTap(); });
      return b;
    });
    const share = h("button", { class: "ui-square arrange-share", type: "button", "aria-label": "Share this table", title: "Share this table: a link that sets it up just so" }, icon("share", 18));
    share.addEventListener("click", () => this.shareTable());
    const done = h("button", { class: "ui-btn arrange-done", type: "button" }, "Done");
    done.addEventListener("click", () => this.arrange(false));
    bar.replaceChildren(
      h("span", { class: "arrange-label" }, down.length ? "Tap a ball to put it back" : "Drag any ball"),
      ...(down.length ? [h("div", { class: "arrange-balls" }, ...chips)] : []),
      share, done,
    );
  }

  /** A link to the table as it stands, to send: the share sheet, or copied. */
  shareTable(): void {
    const url = `${location.origin}${location.pathname}?table=${encodeLayout(this.game.match.balls)}`;
    sfxTap();
    if (typeof navigator.share === "function") {
      navigator.share({ text: "A pool table set up for you in Pocket Stars. Can you clear it?", url }).catch(() => undefined);
      return;
    }
    navigator.clipboard?.writeText(url).then(() => this.say("Link copied: send it to a friend"), () => this.say("Couldn't copy the link"));
  }

  /** A table from a link: play it in practice (asking first if it would throw away a game). */
  private offerTable(balls: Ball[]): void {
    const go = () => {
      unlockAudio();
      clearMatch();
      const rules = { ...newRules(0, "practice"), breakShot: false, ballInHand: "none" as const, arranged: true };
      this.play({ kind: "practice" }, [this.myName(), ""], { balls, rules, shots: 0 });
      this.say("A table set up for you: your shot");
    };
    const saved = loadMatch();
    if (!saved) { go(); return; }
    const lose = saved.bet ? `Your unfinished game and its ${money(saved.bet)} bet will be lost.` : "Your unfinished game will be lost.";
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "A shared table", back: () => this.showMenu(),
      items: [
        { label: "Play it", desc: `Someone set the balls up for you: try it in practice. ${lose}`, run: go },
        { label: "Not now", desc: "Back to the menu, and your game.", run: () => this.showMenu() },
      ],
    });
  }

  /** Practice: take the last shot back. */
  undo(): void {
    if (this.mode.kind !== "practice" || this.menu.open || this.ta) return;
    if (this.game.undo()) { sfxBack(); this.say("Shot taken back"); this.store(); }
  }

  private resume(saved: SavedMatch): void {
    const match: Match = { balls: saved.balls, rules: saved.rules, shots: saved.shots };
    const names: [string, string] = saved.mode.kind === "cpu" || saved.mode.kind === "practice" ? [this.myName(), saved.names[1]] : saved.names;
    const f = saved.frames;
    const frames: [number, number] | undefined = Array.isArray(f) && f.length === 2 && f.every(n => Number.isInteger(n) && n >= 0) ? [f[0], f[1]] : undefined;
    this.play(saved.mode, names, match, saved.bet ?? 0, { stats: statsOf(saved.stats), frames });
  }

  /** The pot between the pictures: the money on the game, or what kind of game it is. */
  private framesShown = 0;

  paintStake(): void {
    const m = this.mode;
    if (m.kind === "practice" || m.kind === "challenge") {
      this.pot.classList.remove("money");
      const left = this.game.match?.rules.shotsLeft ?? 0;
      const ta = this.ta;
      const time = ta ? clockText(ta.left) : "";
      const strokes = strokesOf(this.stats[0].shots, this.stats[0].fouls);
      const cuts = this.cuts;
      const kl = this.killer;
      const bk = this.banks;
      const key = ta ? `ta:${time}:${ta.potted}` : cuts ? `cuts:${cuts.i}` : bk ? `banks:${bk.i}` : kl ? `killer:${alive(kl).length}` : m.kind === "practice" ? (m.three ? `three:${strokes}` : "practice") : `c${m.id}:${left}`;
      if (this.stake.dataset.key === key) return;
      this.stake.dataset.key = key;
      if (ta) {
        this.stake.replaceChildren(h("strong", { class: "shots-left ta-clock" }, time), h("span", {}, `${ta.potted} potted`));
        this.stake.title = "Time attack: pot all you can before the clock runs out";
      } else if (bk) {
        this.stake.replaceChildren(h("strong", { class: "shots-left" }, `${Math.min(bk.i + 1, BANK_SHOTS)}`), h("span", {}, `of ${BANK_SHOTS}`));
        this.stake.title = "Bank trainer: ten one-cushion banks";
      } else if (kl) {
        const n = alive(kl).length;
        this.stake.replaceChildren(h("strong", { class: "shots-left" }, String(n)), h("span", {}, "Still in"));
        this.stake.title = "Killer: miss or foul and you lose a life";
      } else if (cuts) {
        this.stake.replaceChildren(h("strong", { class: "shots-left" }, `${Math.min(cuts.i + 1, CUT_SHOTS)}`), h("span", {}, `of ${CUT_SHOTS}`));
        this.stake.title = "Cut trainer: twenty cuts, from dead straight to thin";
      } else if (m.kind === "practice" && m.three) {
        this.stake.replaceChildren(h("strong", { class: "shots-left" }, String(strokes)), h("span", {}, strokes === 1 ? "Stroke" : "Strokes"));
        this.stake.title = "3-ball: every shot is a stroke, and a foul costs one more";
      } else if (m.kind === "practice") {
        this.stake.replaceChildren(h("img", { src: ballImage(0), alt: "", draggable: "false" }), h("span", {}, "Practice"));
        this.stake.title = "Practice on your own";
      } else {
        this.stake.replaceChildren(h("strong", { class: "shots-left" }, String(left)), h("span", {}, left === 1 ? "Shot left" : "Shots left"));
        this.stake.title = this.title();
      }
      return;
    }
    delete this.stake.dataset.key;
    const bet = this.bet > 0;
    this.pot.classList.toggle("money", bet);
    const race = this.raceOf();
    this.pot.classList.toggle("race", race > 1);
    if (race > 1) {
      // the racks won, first to `race`, and what it's for
      const [a, b] = this.frames;
      // a rack won: the score gives a little pop
      const won = a + b > this.framesShown;
      this.framesShown = a + b;
      this.stake.replaceChildren(h("em", {}, `Race to ${race}`), h("strong", { class: won ? "frames pop" : "frames" }, `${a}–${b}`),
        h("span", {}, bet ? money(this.bet * PAYOUT) : this.mode.kind === "cpu" ? "Friendly" : "VS"));
      this.stake.title = `First to ${race} racks wins${bet ? `: ${money(this.bet * PAYOUT)}` : ""}`;
      return;
    }
    if (bet) {
      this.stake.innerHTML = `<em>Prize</em>${moneyIcon(34)}<span>${money(this.bet * PAYOUT).slice(1)}</span>`;
      this.stake.title = `${money(this.bet)} bet: win to get ${money(this.bet * PAYOUT)}`;
    } else {
      const cup = m.kind === "cpu" && m.cup !== undefined ? roundsOf(m.masters)[m.cup].name : m.kind === "cpu" && m.league !== undefined ? `Round ${m.league + 1}` : null;
      const party = m.kind === "local" && m.party ? PARTY_ROUNDS[m.party.match] : null;
      this.stake.replaceChildren(h("img", { src: ballImage(m.game === "nine" ? 9 : m.game === "ten" ? 10 : m.game === "straight" ? 14 : 8), alt: "", draggable: "false" }), h("span", {}, cup ?? party ?? (this.mode.kind === "cpu" ? "Friendly" : "VS")));
      this.stake.title = this.mode.kind === "cpu" ? "Just for fun: no bet" : "";
    }
  }

  /** The wallet, for a menu's header bar. */
  purse(amount = balance(), sign = ""): Node {
    const f = document.createDocumentFragment();
    f.append(svg(moneyIcon(20)), `${sign}${money(amount).slice(1)}`);
    return f;
  }

  private title(): string {
    const m = this.mode;
    if (m.kind === "practice" && m.cuts) return "Cut trainer";
    if (m.kind === "practice" && m.banks) return "Bank trainer";
    if (m.kind === "practice" && m.killer) return "Killer";
    if (m.kind === "practice") return m.three ? `3-ball: ${m.three.players[m.three.player]}` : "Practice";
    if (m.kind === "challenge") return m.daily ? `Daily challenge: ${this.challengeOf(m).name}` : `Challenge ${m.id + 1}: ${CHALLENGES[m.id].name}`;
    const game = m.game === "nine" || m.game === "ten" || m.game === "straight" ? `${rackName(m.game)} ` : "";
    if (m.kind === "cpu" && m.league !== undefined) return `League round ${m.league + 1} vs ${CPU_NAMES[m.level]}`;
    if (m.kind === "cpu" && m.cup !== undefined) return `${cupName(m.masters)} ${roundsOf(m.masters)[m.cup].name.toLowerCase()} vs ${CPU_NAMES[m.level]}`;
    if (m.kind === "local" && m.party) return `Party cup ${PARTY_ROUNDS[m.party.match].toLowerCase()}: ${this.names[0]} vs ${this.names[1]}`;
    if (m.kind === "cpu" && m.rated) return `${game}vs ${CPU_NAMES[m.level]} (matched, ${m.rated})`;
    return m.kind === "cpu" ? `${game}vs ${CPU_NAMES[m.level]} (${LEVEL_NAMES[m.level]})` : `${game}${this.names[0]} vs ${this.names[1]}`;
  }

  note(detail: string): void {
    // A finished game can't be continued any more.
    if (detail !== "Playing") forgetActivity(GAME_ID, "?continue");
    recordActivity({ game: GAME_ID, title: this.title(), detail, resume: detail === "Playing" ? "?continue" : undefined });
  }

  private store(): void {
    const m = this.game.match;
    // (a time attack isn't kept: it's over in three minutes)
    if (m.rules.winner !== null || this.mode.kind === "challenge" || this.scored) return;
    saveMatch({ mode: this.mode, names: this.names, balls: m.balls, rules: m.rules, shots: m.shots, at: Date.now(), bet: this.bet, stats: this.stats, frames: this.frames });
  }

  /** Balls you've potted in a row this visit to the table. */
  private run = 0;
  /** This game's numbers for each player, for the results. */
  stats: MatchStats = newStats();
  /** A race: racks won so far by each player. */
  frames: [number, number] = [0, 0];

  /** Racks to win this match (1: a single game; the cup's rounds are single games). */
  raceOf(m: Mode = this.mode): number {
    return (m.kind === "cpu" && m.cup === undefined) || m.kind === "local" ? Math.max(1, m.race ?? 1) : 1;
  }

  /** Keep your career record up to date: your shots, pots, runs and fouls. */
  private track(out: Outcome, shout: Callout | null): void {
    const m = this.mode;
    if (m.kind === "local" || this.game.shooter !== 0) { this.run = 0; return; }
    const potted = out.foul ? [] : this.game.potted.filter(n => n !== 0);
    const longest = Math.max(0, ...potted.map(n => this.game.potDistance.get(n) ?? 0));
    this.gainXp(potted.length * XP.pot);
    const kept = out.again || out.state.winner === 0;
    this.run = kept && potted.length ? this.run + potted.length : 0;
    const run = this.run;
    if (!kept) this.run = 0;
    updateCareer(c => {
      c.shots++;
      if (out.foul) c.fouls++;
      if (potted.length) { c.potted += potted.length; c.potShots++; }
      c.bestRun = Math.max(c.bestRun, run);
      c.longest = Math.max(c.longest, Math.round(longest));
      if (out.state.winner !== null && m.kind === "cpu") {
        const r = m.game === "nine" ? c.nine : m.game === "ten" ? c.ten : m.game === "straight" ? c.straight : c.eight;
        r.played++;
        if (out.state.winner === 0) r.won++;
      }
      if (out.state.winner === 0 && m.kind === "practice" && !out.state.arranged && !m.three && !m.cuts && !m.killer && !m.banks) {
        c.cleared++;
        c.fewest = c.fewest ? Math.min(c.fewest, this.game.match.shots) : this.game.match.shots;
      }
    });
    // badges
    const won: string[] = [];
    this.mission([
      ...(potted.length ? [{ kind: "pot" as const, n: potted.length }, { kind: "run" as const, n: run }] : []),
      ...(longest >= 150 ? [{ kind: "long" as const }] : []),
      ...(shout ? [{ kind: "shout" as const, text: shout.text }] : []),
    ]);
    if (potted.length) won.push("first-pot");
    if (potted.length >= 2) won.push("double");
    if (shout?.text === "Bank shot!") won.push("bank");
    if (shout?.text === "Combination!") won.push("combo");
    if (shout?.text === "Kick shot!") won.push("kick");
    if (longest >= 150) won.push("long");
    if (run >= 5) won.push("run5");
    if (run >= 8) won.push("run8");
    if (out.state.winner === 0 && m.kind === "cpu") {
      // (a matched opponent only counts as its character once it plays as well)
      if (!m.rated || m.rated >= LEVEL_RATING[m.level]) won.push(`beat-${m.level}`);
      if (out.message.startsWith("The 9 on the break")) won.push("golden");
      if (m.game === "ten") won.push("ten");
      if (!this.theyShot) won.push("break-run");
    }
    if (m.kind === "cpu" && m.game === "straight" && run >= 14) won.push("run14");
    if (out.state.winner === 0 && m.kind === "practice" && !out.state.arranged && !m.three && !m.cuts && !m.killer && !m.banks) {
      won.push("cleared");
      if (this.game.match.shots <= 20) won.push("fast");
    }
    this.awards(won);
  }

  /** Win any of these badges not won yet, and show each in turn. */
  awards(ids: string[]): void {
    for (const id of ids) {
      if (!award(id)) continue;
      const a = ACHIEVEMENTS.find(x => x.id === id)!;
      this.awardQueue.push({ kicker: `${TIER_NAME[a.tier]} trophy · +${TROPHY_POINTS[a.tier]}`, name: a.name });
      this.gainXp(XP.badge);
    }
    if (!this.awardTimer) this.nextAward();
  }

  /** Count something towards today's missions; pay for the ones it finishes (and the bonus for all three). */
  mission(events: MissionEvent[]): void {
    if (!events.length) return;
    const r = countMissions(events);
    for (const m of r.done) {
      earn(m.reward);
      this.awardQueue.push({ kicker: `Mission done · +${money(m.reward)}`, name: m.text });
    }
    if (r.all) {
      earn(MISSION_BONUS);
      this.awardQueue.push({ kicker: `All three · +${money(MISSION_BONUS)}`, name: "Today's missions done" });
      this.awards(["missions"]);
    }
    if (r.done.length) {
      window.setTimeout(() => sfxCoins(), 300);
      if (balance() >= 500) this.awards(["rich"]);
      if (!this.awardTimer) this.nextAward();
    }
  }

  /** XP for something done; a new level pops up like a badge and pays into the wallet. */
  gainXp(n: number): void {
    if (n <= 0) return;
    this.xpGame += n;
    const { from, to } = addXp(n);
    if (to <= from) return;
    for (let l = from + 1; l <= to; l++) this.awardQueue.push({ kicker: `Level up · +${money(LEVEL_PRIZE)}`, name: `Level ${l} · ${titleOf(l)}` });
    earn(LEVEL_PRIZE * (to - from));
    if (!this.awardTimer) this.nextAward();
  }

  private nextAward(): void {
    const a = this.awardQueue.shift();
    this.awardEl.classList.remove("show");
    if (!a) { this.awardTimer = 0; return; }
    this.awardEl.replaceChildren(
      h("span", { class: "award-star" }, icon("star", 30)),
      h("span", { class: "award-text" }, h("em", {}, a.kicker), h("strong", {}, a.name)));
    void this.awardEl.offsetWidth;
    this.awardEl.classList.add("show");
    sfxCallout(1);
    this.awardTimer = window.setTimeout(() => this.nextAward(), 3200);
  }

  private shotDone(out: Outcome): void {
    const c = out.foul ? null : callout(this.game.shotEvents, this.game.potDistance);
    const shooter = this.game.shooter;
    // a buzz for your own foul, and for a game won (by you, or by either player at a shared table)
    const human = this.mode.kind === "local" ? !this.mode.watch : shooter === 0;
    const w = out.state.winner;
    if (w !== null ? (this.mode.kind === "local" && !this.mode.watch) || w === 0 : false) buzzWin();
    else if (out.foul && human) buzzFoul();
    // a foul: the edges of the screen pulse red
    if (out.foul && w === null) {
      const v = this.hud.parentElement?.querySelector(".vignette");
      if (v) { v.classList.remove("foul"); void (v as HTMLElement).offsetWidth; v.classList.add("foul"); }
    }
    countShot(this.stats, shooter, this.game.potted.filter(n => n !== 0).length, !!out.foul, out.again && out.state.turn === shooter);
    // every shot of the rack, to watch it all back from the results
    const shot = this.game.lastStrike;
    if (shot) this.reel.push({ balls: cloneBalls(shot.balls), aim: shot.aim, power: shot.power, spin: { ...shot.spin }, who: this.names[shooter], rules: { ...this.game.match.rules } });
    // a shot worth a shout, played here (not the computer's): one to keep
    const struck = c && human ? this.game.lastStrike : null;
    if (c && struck) {
      keepHighlight({
        text: c.text, level: c.level, at: Date.now(), who: this.names[shooter], where: this.title(),
        balls: keepBalls(struck.balls), aim: struck.aim, power: struck.power, spin: [struck.spin.x, struck.spin.y],
      });
    }
    if (shooter !== 0) this.theyShot = true;
    if (!solo(out.state)) {
      const potted = this.game.potted.some(n => n !== 0);
      this.react(shooter, out.state.winner !== null ? (out.state.winner === shooter ? "pot" : "foul") : out.foul ? "foul" : potted && out.again ? "pot" : "miss");
    }
    this.track(out, c);
    // a great shot gets a shout (not one that ends the game: the win has its own)
    if (c && out.state.winner === null) this.showCallout(c.text, c.level);
    if (this.ta) { taShot(this, out); return; }
    if (this.cuts) { cutShot(this); return; }
    if (this.banks) { bankShot(this); return; }
    if (this.killer) { killerTurn(this, out); return; }
    if (this.mode.kind === "practice" || this.mode.kind === "challenge") {
      // plain practice: a pot missed, and why
      const m = this.mode;
      if (m.kind === "practice" && !m.three && !m.killer && !this.ta && !out.foul && !this.game.potted.some(n => n !== 0) && out.state.winner === null) {
        const tip = missTip(this, null);
        if (tip) this.say(tip);
      }
      this.soloDone(out);
      return;
    }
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
      if (ev) cpuChat(this, cpuSays(this.mode.level, ev), ev === "itWon" || ev === "youWon" ? 700 : 900);
    }
    if (out.state.winner === null) {
      this.store();
      if (this.mode.kind === "local" && !out.again) this.say(out.message || `${this.names[out.state.turn]}'s turn`);
      return;
    }
    const winner = out.state.winner;
    const race = this.raceOf();
    if (race > 1) {
      this.frames[winner]++;
      if (this.frames[winner] < race) { this.frameOver(winner); return; }
    }
    clearMatch();
    this.clock.stop();
    const won = this.mode.kind === "cpu" ? winner === 0 : true;
    if (this.mode.kind === "cpu") {
      // the ladder counts only the real thing; every game moves your rating
      if (!this.mode.rated) addResult(this.mode.level, winner === 0);
      this.rateGame(this.mode.rated ?? LEVEL_RATING[this.mode.level], winner === 0);
      if (winner === 0) this.mission([{ kind: "win", game: this.mode.game ?? "eight", matched: !!this.mode.rated, clean: this.stats[0].fouls === 0 }]);
      const me = this.stats[0];
      addForm({ at: Date.now(), won: winner === 0, level: this.mode.level, game: this.mode.game ?? "eight", shots: me.shots, scoring: me.scoring, potted: me.potted });
      this.gainXp(XP.played + (winner === 0 ? XP.win[this.mode.level] * race : 0));
    }
    // pay out straight away, so leaving during the fanfare can't lose it
    this.lastBet = this.bet;
    if (this.mode.kind === "cpu" && winner === 0 && this.bet > 0) {
      earn(this.bet * PAYOUT);
      window.setTimeout(() => sfxCoins(), 750);
      if (balance() >= 500) this.awards(["rich"]);
    }
    // the cup: prize money for the round, the trophy for the final
    const m = this.mode;
    this.cupPrize = 0;
    if (m.kind === "cpu" && m.cup !== undefined) {
      const round = m.cup;
      const masters = !!m.masters;
      updateCareer(c => {
        if (masters) { c.mastersBest = Math.max(c.mastersBest, round + 1); if (winner === 0 && round === 2) c.masters++; }
        else { c.cupBest = Math.max(c.cupBest, round + 1); if (winner === 0 && round === 2) c.cups++; }
      });
      if (winner === 0) {
        this.cupPrize = roundsOf(masters)[round].prize;
        earn(this.cupPrize);
        window.setTimeout(() => sfxCoins(), 750);
        if (round === 2) this.awards([masters ? "masters" : "cup"]);
        if (balance() >= 500) this.awards(["rich"]);
      }
    }
    this.leagueNews = m.kind === "cpu" && m.league !== undefined ? leagueResult(this, m.league, winner === 0) : null;
    // (the pot keeps showing what was played for until the next game)
    this.bet = 0;
    this.note(this.mode.kind === "cpu" ? (winner === 0 ? "You won" : `${this.names[1]} won`) : `${this.names[winner]} won`);
    sfxResult(won);
    this.firstBreak = other(this.firstBreak);
    const game = this.game.match;
    const champ = (m.kind === "cpu" && m.cup === 2 && winner === 0) || (m.kind === "local" && m.party?.match === 2);
    const title = champ ? "Champion!" : this.mode.kind === "cpu" ? (winner === 0 ? "You win!" : `${this.names[1]} wins`) : `${this.names[winner]} wins!`;
    window.setTimeout(() => { if (this.game.match === game && !this.hud.hidden) this.showBanner(title, won && (this.mode.kind !== "cpu" || winner === 0)); }, 500);
    window.setTimeout(() => { if (this.game.match === game && !this.hud.hidden) showOver(this, out); }, 2300);
  }

  /**
   * A race: a rack won, the match not over. The next rack is set up (the other player breaks) and
   * saved straight away, so leaving now loses nothing; then, after the cheer, it's played.
   */
  private frameOver(winner: Seat): void {
    const mode = this.mode, names = this.names, game = this.game.match;
    const [a, b] = this.frames;
    const mine = mode.kind === "cpu" ? winner === 0 : true;
    this.firstBreak = other(this.firstBreak);
    const next = this.freshMatch(mode);
    // a new visit to the table for everyone
    for (const s of this.stats) s.run = 0;
    this.run = 0;
    saveMatch({ mode, names, balls: next.balls, rules: next.rules, shots: 0, at: Date.now(), bet: this.bet, stats: this.stats, frames: this.frames });
    this.paintStake();
    sfxResult(mine);
    this.note(`${a}–${b}`);
    const who = mode.kind === "cpu" && winner === 0 ? "You win" : `${names[winner]} wins`;
    const later = (ms: number, f: () => void) => window.setTimeout(() => { if (this.game.match === game && !this.hud.hidden) f(); }, ms);
    later(500, () => this.showBanner(`${who} the rack`, mine));
    later(2600, () => {
      this.play(mode, names, next, this.bet, { stats: this.stats, frames: this.frames, nextRack: true });
      this.say(`${a}–${b} · ${mode.kind === "cpu" && this.firstBreak === 0 ? "You break" : `${names[this.firstBreak]} breaks`}`);
    });
  }

  /** Practice and challenges: a shot on your own; the end of the rack or the challenge. */
  private soloDone(out: Outcome): void {
    const mode = this.mode;
    if (out.state.winner === null) { this.store(); return; }
    clearMatch();
    this.clock.stop();
    const game = this.game.match;
    const shots = game.shots;
    const later = (ms: number, f: () => void) => window.setTimeout(() => { if (this.game.match === game && !this.hud.hidden) f(); }, ms);
    if (mode.kind === "practice" && mode.three) { threeDone(this, mode.three); return; }
    if (mode.kind === "practice") {
      // (balls moved by hand: well played, but it's not a clearance to put in the book)
      const free = !!out.state.arranged;
      this.note(`Cleared the table in ${shots} shots${free ? " (free table)" : ""}`);
      sfxResult(true);
      if (!free) { this.gainXp(XP.cleared); this.mission([{ kind: "cleared" }]); }
      later(500, () => this.showBanner("Table cleared!", true));
      later(2300, () => showSoloOver(this, {
        kicker: free ? "Practice · free table" : "Practice", title: "Table cleared!",
        note: free ? `In ${shots} shot${shots === 1 ? "" : "s"} · balls moved by hand, so no record` : `In ${shots} shot${shots === 1 ? "" : "s"}`,
        again: { label: "Rack again", run: () => this.play(mode, this.names) },
      }));
      return;
    }
    if (mode.kind !== "challenge") return;
    const c = this.challengeOf(mode);
    const daily = mode.daily;
    const cleared = out.state.winner === 0;
    const stars = starsFor(c, cleared, shots);
    if (cleared && stars) this.mission([{ kind: "stars", n: stars }]);
    const was = daily ? (loadDaily()[daily] ?? 0) : (loadStars()[mode.id] ?? 0);
    const best = !cleared ? was : daily ? saveDaily(daily, stars) : saveStars(mode.id, stars);
    if (!daily) {
      const total = loadStars().reduce((a, b) => a + b, 0);
      const all = loadStars();
      const drills = CHALLENGES.flatMap((ch, i) => ch.target ? [all[i] ?? 0] : []);
      this.awards([
        ...(total >= 15 ? ["stars15"] : []), ...(total >= 45 ? ["stars45"] : []), ...(total >= CHALLENGES.length * 3 ? ["stars-all"] : []),
        ...(drills.every(n => n > 0) ? ["drills"] : []), ...(drills.every(n => n >= 3) ? ["drills3"] : []),
      ]);
    } else if (cleared) {
      // (the launcher shows how far along "Every day" you are)
      setCount("pocket-stars", "daily-streak", dailyStreak());
      if (dailyStreak() >= 7) this.awards(["week"]);
    }
    // every new star pays $10 into the wallet
    const prize = Math.max(0, best - was) * STAR_PRIZE;
    if (prize) { earn(prize); window.setTimeout(() => sfxCoins(), 2600); }
    this.gainXp(Math.max(0, best - was) * XP.star + (daily && cleared && was === 0 ? XP.daily : 0));
    const kicker = daily ? "Daily challenge" : `Challenge ${mode.id + 1}`;
    this.note(cleared ? `${kicker}: ${"★".repeat(stars)}` : `${kicker}: not yet`);
    sfxResult(cleared);
    const next = !daily && mode.id + 1 < CHALLENGES.length && challengeOpen(loadStars(), mode.id + 1) ? mode.id + 1 : null;
    const streak = daily && cleared ? dailyStreak() : 0;
    later(500, () => this.showBanner(cleared ? (stars === 3 ? "Perfect!" : "Cleared!") : out.message.replace(/!$/, "") || "Try again", cleared));
    later(2300, () => showSoloOver(this, {
      kicker, title: c.name, stars,
      note: cleared
        ? `Cleared in ${shots} shot${shots === 1 ? "" : "s"}${stars < 3 ? ` · ${c.par} for three stars` : ""}`
        : out.message.replace(/!$/, ""),
      reason: [
        prize ? `+${money(prize)} for new stars` : "", best > stars ? `Your best: ${"★".repeat(best)}` : "",
        streak > 1 ? `${streak} days in a row` : "",
      ].filter(Boolean).join(" · "),
      again: next !== null && cleared
        ? { label: "Next challenge", run: () => this.play({ kind: "challenge", id: next }, this.names) }
        : { label: "Try again", run: () => this.play(mode, this.names) },
      other: next !== null && cleared ? { label: "Try again", run: () => this.play(mode, this.names) } : undefined,
      back: () => showChallenges(this, daily ? -1 : mode.id),
      share: cleared
        ? `Pocket Stars · ${daily ? `daily challenge, ${c.name}` : `challenge ${mode.id + 1}, ${c.name}`}: ${"★".repeat(stars)}${"☆".repeat(3 - stars)} in ${shots} shot${shots === 1 ? "" : "s"}${streak > 1 ? ` · ${streak} days in a row` : ""}`
        : undefined,
    }));
  }

  // ————— Menus —————

  /** The main menu; `focus`: the row to start on (the one you came back from). */
  showMenu(focus?: string): void {
    hideResults(this);
    closeChat(this);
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
      const nine = (saved.mode.kind === "cpu" || saved.mode.kind === "local") && saved.mode.game && saved.mode.game !== "eight" ? `${rackName(saved.mode.game)} ` : "";
      const cup = saved.mode.kind === "cpu" && saved.mode.cup !== undefined ? `${cupName(saved.mode.masters)} ${roundsOf(saved.mode.masters)[saved.mode.cup].name.toLowerCase()} ` : "";
      const who = saved.mode.kind === "practice" ? "Practice" : saved.mode.kind === "cpu" ? `${cup || nine}vs ${saved.names[1]}` : `${nine}${saved.names[0]} vs ${saved.names[1]}`;
      const stake = (saved.frames && this.raceOf(saved.mode) > 1 ? ` · ${saved.frames[0]}–${saved.frames[1]}` : "") + (saved.bet ? ` · ${money(saved.bet)} bet` : "");
      items.push({ label: "Continue", tag: `${who}${stake}`, desc: "Pick up your unfinished game where you left it.", run: () => { unlockAudio(); this.resume(saved); } });
    }
    items.push(
      { label: "Play the computer", desc: "Five opponents, from friendly Pip to Vega, the best of them all.", run: () => showCpu(this) },
      { label: "Tournament", tag: cupTag(), desc: "The Pocket Stars Cup, and for its winners the Masters. Three games in a row, prize money every round.", run: () => showTournament(this) },
      { label: "Two players", desc: "Take turns on this device.", run: () => showLocal(this) },
      { label: "Challenges", tag: starTag(), desc: "Set shots to clear in as few goes as you can, for up to three stars each.", run: () => showChallenges(this) },
      { label: "Practice", desc: "A full rack on your own: no opponent, no pressure, and you can take shots back.", run: () => showPractice(this) },
      (() => {
        const s = loadMissions(), todays = missionsFor(s.day), n = todays.filter(m => progressOf(s, m) >= m.target).length;
        return { label: "Daily missions", tag: `${n}/${todays.length}`, desc: `Today: ${todays.map(m => m.text.toLowerCase()).join("; ")}. Each pays into your wallet.`, run: () => showMissions(this) };
      })(),
      { label: "Your stats", tag: `Level ${levelOf(loadXp()).level}`, desc: "Your level, games, pots, best run and longest pot, all kept on this device.", run: () => showStats(this) },
      { label: "Table and cue", desc: "Pick a cloth colour, a cue and a room for the table, and buy new ones with your winnings.", run: () => showLook(this) },
      { label: "Settings and help", desc: "Sound, vibration, the power bar, graphics, motion, and how to play.", run: () => showSettings(this, () => this.showMenu("Settings and help")) },
      { label: `Back to ${PLATFORM.name}`, desc: "All your games.", run: () => { location.href = launcherUrl(); } },
    );
    this.menu.show({ kicker: PLATFORM.name, kickerHref: launcherUrl(), title: TITLE, subtitle: "Pool", head: "Main menu", badge: this.purse(), items, foot: credit(), selected: rowOf(items, focus) });
  }

  /** The league game just finished: where it left you, the other results, any prize. */
  /** The same again; a matched opponent comes back at your new rating. */
  playAgain(bet: number): void {
    const m = this.mode;
    if (m.kind === "cpu" && m.rated) {
      const rating = loadCareer().rating, face = faceFor(rating);
      this.play({ ...m, level: face, rated: rating }, [this.names[0], CPU_NAMES[face]], undefined, bet);
    } else this.play(m, this.names, undefined, bet);
  }

  /** The computer has had a shot this rack (so it can't be a break and run). */
  private theyShot = false;

  /** The last game's rating change (null: the game wasn't rated). */
  ratingMove: { from: number; to: number } | null = null;

  /** Move your rating for a game against a player rated `opp`. */
  private rateGame(opp: number, won: boolean): void {
    const c = loadCareer();
    const to = rate(c.rating, opp, won, c.rated);
    this.ratingMove = { from: c.rating, to };
    updateCareer(k => { k.rating = to; k.rated++; k.ratingBest = Math.max(k.ratingBest, to); });
    setCount("pocket-stars", "rating", to);
    if (to >= 1400) this.awards(["rated1400"]);
    if (won && opp - c.rating >= 300) this.awards(["giant"]);
  }

  leagueNews: { note: string; reason: string; done: boolean; place: number; prize: number } | null = null;

  /** The rack just played, shot by shot (the table as each was struck, and the stroke). */
  reel: { balls: Ball[]; aim: number; power: number; spin: { x: number; y: number }; who: string; rules: RulesState }[] = [];
  /** Watching the rack back: on, and stopped early. */
  reelOn = false;
  reelStopped = false;

  /** Esc from a finished highlight's clip panel. */
  clipBack: (() => void) | null = null;

  /** The cut trainer: the session's bands, the shot it's on, the pots so far, and the layout up. */
  cuts: { bands: number[]; i: number; rec: CutRecord; layout: CutLayout | null } | null = null;

  /** The bank trainer: the shot it's on, how many went in, the layout up. */
  banks: { i: number; made: number; layout: BankLayout | null } | null = null;

  /** Killer in progress: the players, their lives, whose shot; and the order they went out. */
  killer: Killer | null = null;
  killerOut: number[] = [];
  killerNames: string[] = ["Player 1", "Player 2", "Player 3"];

  /** 3-ball: the game in progress (null in anything else). */
  private get three(): (ThreeBall & { player: number }) | null {
    return this.mode.kind === "practice" ? this.mode.three ?? null : null;
  }

  /** A game played for a score (time attack, 3-ball): no shots back, no moving balls, not kept. */
  get scored(): boolean {
    return !!this.ta || this.noHint;
  }

  /** Games where the computer doesn't line up shots for you. */
  get noHint(): boolean {
    return !!this.three || !!this.cuts || !!this.killer || !!this.banks;
  }

  /** The names last used for 3-ball (just you, to begin with). */
  threeNames: string[] = [];

  /** Is the shot preview drawn in this game? (Plain practice only, when it's switched on.) */
  private previewOn(mode: Mode = this.mode): boolean {
    return this.settings.preview && mode.kind === "practice" && !this.scored;
  }

  /** The shot preview on or off (practice). */
  togglePreview(): void {
    if (this.mode.kind !== "practice" || this.scored) return;
    this.save({ preview: !this.settings.preview });
    this.game.preview = this.previewOn();
    this.say(this.settings.preview ? "Shot preview on: the real paths, spin and all" : "Shot preview off");
  }

  /** Watching the computer play itself. */
  private get watching(): boolean {
    return this.mode.kind === "local" && !!this.mode.watch;
  }

  /** Watching: normal speed or double. */
  private toggleSpeed(): void {
    if (!this.watching) return;
    this.game.pace = this.game.pace === 1 ? 2 : 1;
    this.speedBtn.textContent = this.game.pace === 1 ? "1×" : "2×";
    this.speedBtn.classList.toggle("on", this.game.pace > 1);
    this.speedBtn.classList.remove("pop");
    void this.speedBtn.offsetWidth; // (so the pop starts again)
    this.speedBtn.classList.add("pop");
    sfxTap();
  }

  closeSheet(): void {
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

  // ————— Over the table, and the keys —————

  private showCallout(text: string, level: number): void {
    // the words drop in letter by letter and a shine runs across them (read out whole: the
    // letters are hidden from screen readers)
    let i = 0;
    const words = text.split(" ").map(w => h("span", { class: "co-word" }, ...[...w].map(ch => {
      const s = h("span", { class: "co-ch" }, ch);
      s.style.setProperty("--i", String(i++));
      return s;
    })));
    this.shout.replaceChildren(h("span", { class: "sr" }, text),
      h("span", { "aria-hidden": "true" }, ...words.flatMap((w, k) => k ? [" ", w] : [w])));
    this.shout.className = `callout l${level}`;
    if (!document.documentElement.classList.contains("calm")) {
      this.shout.parentElement?.querySelector(".co-flare")?.remove();
      const flare = h("div", { class: `co-flare l${level}`, "aria-hidden": "true" });
      this.shout.before(flare);
      window.setTimeout(() => flare.remove(), 1300);
    }
    void this.shout.offsetWidth; // restart the animation
    this.shout.classList.add("show");
    sfxCallout(level);
  }

  showBanner(text: string, happy: boolean): void {
    this.banner.textContent = text;
    this.banner.classList.toggle("sad", !happy);
    this.banner.classList.remove("show");
    void this.banner.offsetWidth; // restart the animation
    this.banner.classList.add("show");
    window.setTimeout(() => this.banner.classList.remove("show"), 1900);
    if (happy && !document.documentElement.classList.contains("calm")) this.celebrate();
  }

  /**
   * The menu's chosen row is lit by one highlight that glides from row to row as the choice moves,
   * rather than jumping (on a new page it starts where the choice is, unmoving).
   */
  private glide(): void {
    const list = this.menu.el.querySelector<HTMLElement>(".ui-list");
    if (!list) return;
    const bar = h("div", { class: "sel-glide still", "aria-hidden": "true" });
    list.prepend(bar);
    const place = () => {
      const row = list.querySelector<HTMLElement>('.ui-row[aria-selected="true"]');
      bar.hidden = !row;
      if (!row) return;
      bar.style.transform = `translateY(${row.offsetTop}px)`;
      bar.style.height = `${row.offsetHeight}px`;
      bar.classList.toggle("off", row.getAttribute("aria-disabled") === "true");
    };
    place();
    requestAnimationFrame(() => bar.classList.remove("still"));
    new MutationObserver(place).observe(list, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
  }

  /** Behind a happy banner: slow rays of light turning, and gold sparks bursting out from it. */
  private celebrate(): void {
    this.banner.parentElement?.querySelector(".win-burst")?.remove();
    const sparks = Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2 + Math.random() * 0.3;
      const d = 160 + Math.random() * 260;
      const s = h("i", { class: i % 3 === 2 ? "spark dot" : "spark" });
      s.style.cssText = `--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d * 0.7).toFixed(0)}px;--d:${(Math.random() * 180).toFixed(0)}ms;--s:${(0.6 + Math.random() * 0.8).toFixed(2)}`;
      return s;
    });
    const el = h("div", { class: "win-burst", "aria-hidden": "true" }, h("div", { class: "rays" }), ...sparks);
    this.banner.before(el);
    window.setTimeout(() => el.remove(), 2200);
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (this.menu.open) return; // the menu handles its own keys
    if (this.introEl) { if (down) this.introEnd(); return; }
    if (down && !this.showEl.hidden && (e.key === "Escape" || e.key === "Backspace")) { if (this.clipBack) this.clipBack(); else if (this.showEl.querySelector(".showcase-back")) this.showEl.querySelector<HTMLButtonElement>(".showcase-back")!.click(); else if (this.reelOn) stopReel(this); else this.game.endShowcase(); return; }
    if (down && e.key === "Escape") {
      if (!this.chatPanel.hidden) { closeChat(this); return; }
      if (!this.sheet.hidden) { this.closeSheet(); return; }
      if (!this.hud.hidden) showPause(this);
      return;
    }
    if (!this.chatPanel.hidden) return; // the panel's buttons take the keys
    if (!this.sheet.hidden) return;
    if (down && (e.key === "t" || e.key === "T") && !this.hud.hidden) { openChat(this, this.mode.kind === "local" ? this.game.turn : 0); return; }
    if (down && (e.key === "s" || e.key === "S")) { this.showSpin(); return; }
    if (down && (e.key === "z" || e.key === "Z") && !this.hud.hidden) { this.undo(); return; }
    if (down && (e.key === "m" || e.key === "M") && !this.hud.hidden) { this.arrange(); return; }
    if (down && (e.key === "f" || e.key === "F") && !this.hud.hidden) { this.toggleSpeed(); return; }
    if (down && (e.key === "h" || e.key === "H") && !this.hud.hidden) { this.hint(); return; }
    if (down && (e.key === "r" || e.key === "R") && !this.hud.hidden && !e.ctrlKey && !e.metaKey) { this.replay(); return; }
    if (down && (e.key === "c" || e.key === "C") && !this.hud.hidden) { this.toggleCamera(); return; }
    if (down && (e.key === "p" || e.key === "P") && !this.hud.hidden) { this.togglePreview(); return; }
    if (this.game.key(e, down)) {
      e.preventDefault();
      this.paintPower();
      this.updateHud();
    }
  }
}
