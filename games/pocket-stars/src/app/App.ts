import { COACH_TIPS, CoachCard, coachStep, tipText, type CoachSeen } from "./coach";
import { Menu, type MenuItem } from "@joanagame/shared/menu";
import { PLATFORM, account, forgetActivity, myAvatar, recordActivity } from "@joanagame/shared";
import type { Level } from "../core/ai";
import { decodeLayout, encodeLayout } from "../core/layout";
import { PARTY_ROUNDS, champion, decide, newParty, nextMatch, pairing, type Party } from "../core/party";
import { clipName, recordClip, saveClip } from "../ui/clip";
import { missNote } from "../core/missCoach";
import { MISSION_BONUS, countMissions, loadMissions, missionsFor, progressOf, type MissionEvent } from "./missions";
import { ballsOf, keepBalls, keepHighlight, loadHighlights, type Highlight } from "./highlights";
import { newMatch, type Match } from "../core/match";
import { cloneBalls, newBall, type Ball } from "../core/physics";
import { STRAIGHT_GOAL, groupOf, lowest, newRules, other, solo, timeOut, type Outcome, type RulesState, type Seat } from "../core/rules";
import { Game, type Seats } from "../game/Game";
import { ballImage, cueImage, drawRoller, drawSpin, faceImage } from "../game/three/hud3d";
import { callout, type Callout } from "../core/callouts";
import { countShot, newStats, potRate, statsOf, type MatchStats } from "../core/matchStats";
import { clockText, countTimedShot, newTimeAttack, runClock, type TimeAttack } from "../core/timeAttack";
import { LEVEL_PRIZE, XP, addXp, levelOf, loadXp, titleOf } from "./xp";
import { buzzFoul, buzzWin, canBuzz, setHaptics } from "../ui/haptics";
import { ACHIEVEMENTS, award, loadAwards } from "./achievements";
import { setSound, sfxCallout, sfxBack, sfxChat, sfxCoins, sfxMove, sfxResult, sfxTap, unlockAudio } from "../ui/audio";
import { EMOJIS, PHRASES, cpuReplies, cpuSays, type ChatEvent, type ChatMessage } from "./chat";
import { CPU_NAMES, playerAvatar } from "../ui/avatars";
import { H, W } from "../core/table";
import { RAIL } from "../game/render";
import { h, icon, svg } from "../ui/dom";
import { PlayClock, launcherUrl } from "./platform";
import { FORM_KEEP, addForm, loadForm, rateOf, streakText } from "./form";
import { LEAGUE_PRIZES, LEAGUE_ROUNDS, levelOf as leagueLevel, newLeague, opponentOf, playRound, table as leagueTable, type League } from "../core/league";
import { LEVEL_RATING, START_RATING, faceFor, rate, ratingBand, tuneFor } from "../core/rating";
import { CUT_SHOTS, bandName, addCuts, blankCuts, countCut, cutLayout, cutSession, type CutLayout, type CutRecord } from "../core/cuts";
import { cutChart } from "../ui/cutChart";
import { BANK_SHOTS, bankLayout, type BankLayout } from "../core/banks";
import { Gamepads } from "../ui/gamepad";
import { KILLER_LIVES, KILLER_MAX, KILLER_MIN, alive, killerShot, newKiller, winnerOf, type Killer } from "../core/killer";
import { THREE_PLAYERS, leaders, newThreeBall, rackThree, score, standings, strokesOf, upNext, type ThreeBall } from "../core/threeBall";
import { formChart } from "../ui/formChart";
import { CHALLENGES, CHAPTERS, DRILLS, challengeMatch, dailyChallenge, dayKey, starsFor, type Challenge } from "../core/challenges";
import { PAYOUT, balance, betChoices, earn, money, moneyIcon, spend } from "./wallet";
import {
  CLOTHS, CUES, ROOMS, roomOf, addOwned, addResult, owns, challengeOpen, clearMatch, clothOf, cueOf, loadMatch, loadSettings, loadStars, loadStats, saveMatch, saveSettings, saveStars, loadCareer, updateCareer, dailyStreak, loadDaily, saveDaily,
  type Cloth, type Cue, type RoomItem, type Mode, type Rack, type SavedMatch, rackName, loadCutRecord, saveCutRecord, loadLeague, saveLeague, type Settings,
} from "./store";

const GAME_ID = "pocket-stars";
/** The computer players, weakest first: each after Nova opens once you've beaten the one before. */
const LEVELS: Level[] = ["easy", "normal", "wild", "hard", "expert"];
const LEVEL_NAMES: Record<Level, string> = { easy: "Easy", normal: "Normal", wild: "Wild", hard: "Hard", expert: "Expert" };
const LEVEL_TEXT: Record<Level, string> = {
  easy: "Pip is learning: plenty of misses, and the odd lucky pot.",
  normal: "Nova pots the easy ones and plays safe when it can't.",
  wild: "Blaze sees the pots, then hits everything far too hard. Expect chaos.",
  hard: "Orion sees every angle and rarely leaves you a shot.",
  expert: "Vega weighs every shot, misses almost nothing and always plays for the next one.",
};
/** Who you must beat before meeting each player (none: open from the start). */
const UNLOCK: Partial<Record<Level, Level>> = { wild: "normal", expert: "hard" };
const TITLE = "Pocket Stars";
/** The cup: who you meet in each round, what each round is called, what winning it pays. */
const CUP: { level: Level; name: string; prize: number }[] = [
  { level: "easy", name: "Round one", prize: 20 },
  { level: "normal", name: "Semifinal", prize: 40 },
  { level: "hard", name: "Final", prize: 150 },
];
/** The Masters, open to Cup winners: the three hardest, for more. */
const MASTERS: typeof CUP = [
  { level: "wild", name: "Round one", prize: 60 },
  { level: "hard", name: "Semifinal", prize: 120 },
  { level: "expert", name: "Final", prize: 400 },
];
const roundsOf = (masters?: boolean) => (masters ? MASTERS : CUP);
const cupName = (masters?: boolean) => (masters ? "Masters" : "Cup");
/** What each new challenge star pays into the wallet. */
const STAR_PRIZE = 10;
/** The index of the row with this label (for coming back to the row you left from). */
const rowOf = (items: MenuItem[], label?: string): number | undefined => {
  const i = label ? items.findIndex(it => it.label === label) : -1;
  return i >= 0 ? i : undefined;
};
const HELP: [string, string][] = [
  ["Aim", "Drag on the table to turn the cue, or tap a ball or a spot to point straight at it. Arrow keys and the mouse wheel work too."],
  ["Fine aim", "Drag the ridged wheel on the right for tiny turns. Hold Shift with the arrows or the wheel for finer still."],
  ["Shoot", "Pull the power bar down and let go. Or hold Space and let go."],
  ["Controller", "Plug in a game pad: the left stick turns the cue (the bumpers for tiny turns), squeeze the right trigger for power and let go to shoot, or hold A. X is spin, Y the camera, View the replay, Start pauses. In menus, the d-pad moves, A picks and B goes back."],
  ["Spin", "Tap the white ball at the top right (or press S) and pick where the cue hits it: low to screw back, high to follow, left or right to bend off cushions."],
  ["Chat", "Tap the speech bubble by your name (or press T) to send a face or a quick line. Against the computer, its bubble button mutes what it says."],
  ["Ball in hand", "After a foul, drag the cue ball anywhere. For the break it goes behind the line."],
  ["Groups", "Pot a ball after the break to take that group: solids (1–7) or stripes (9–15)."],
  ["The black", "Clear your group, then tap a pocket to call it (it lights up gold) and sink the black there. The black early, or in the wrong pocket, loses."],
  ["Fouls", "Scratching, missing everything, hitting the other group first, or no ball reaching a cushion after the hit gives your opponent ball in hand."],
  ["9-ball", "Nine balls. Always hit the lowest one on the table first (it's lit up at the top). Pot the 9 on a good shot to win, even straight off the break or in a combination."],
  ["10-ball", "Ten balls, lowest first, as in 9-ball. But the 10 only wins as the last ball, in the pocket you call for it. Down any earlier, it comes back to the spot."],
  ["Straight pool", "Any ball, but call the pocket on every shot after the break (it follows your aim; tap a pocket to choose another). Each ball potted on a good call is a point; first to 25 wins. A foul costs a point. With one ball left, the other fourteen are racked again and you keep going."],
  ["Challenges", "A set shot to clear in a few goes. Pot every ball (but any shown dimmed, which must stay up) before your shots run out. Fewer shots, more stars; a scratch ends the try."],
  ["Practice", "A full rack on your own. Clear the table at your own pace, and press Z (or the arrow button) to take a shot back. P shows where the cue ball and the first ball hit will roll."],
];

/** The whole game screen: the table canvas, the HUD around it, and the menus over it. */
export class App {
  readonly game: Game;
  private settings: Settings = loadSettings();
  private mode: Mode = { kind: "cpu", level: "normal" };
  private names: [string, string] = ["You", "Nova"];
  private firstBreak: Seat = 0;
  /** What the cup round just won paid. */
  private cupPrize = 0;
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
  private readonly chatBtns: [HTMLButtonElement, HTMLButtonElement] = [
    h("button", { class: "chat-btn", type: "button" }), h("button", { class: "chat-btn right", type: "button" }),
  ];
  /** What each player last said, in a bubble under their picture. */
  private readonly bubbles: [HTMLElement, HTMLElement] = [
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
  private ta: TimeAttack | null = null;
  private taLast = 0;
  private taTicked = 0;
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
  /** A badge just won, sliding in at the top; more wait their turn. */
  private readonly awardEl = h("div", { class: "award", role: "status" });
  private awardQueue: { kicker: string; name: string }[] = [];
  /** XP won in this game (a whole race), for the results. */
  private xpGame = 0;
  private awardTimer = 0;
  /** A great shot called across the table: "Bank shot!" */
  private readonly shout = h("div", { class: "callout", "aria-live": "polite" });
  /** "You win!" across the table, as the game ends. */
  private readonly banner = h("div", { class: "win-banner", "aria-live": "assertive" });
  /** Over a highlight playing: what it is, and the way back. */
  private readonly showEl = h("div", { class: "showcase", hidden: true });
  /** The end of a game: the winner, the two players face to face, what was won. */
  private readonly results = h("div", { class: "results", hidden: true, role: "dialog", "aria-label": "Game over" });
  private resultsKeys: ((e: KeyboardEvent) => void) | null = null;
  /** The first-game tips, and what the player has done since they began (null: no tips). */
  private readonly coach = new CoachCard(() => this.endCoach());
  private coachSeen: CoachSeen | null = null;
  private coachAim = 0;
  private coachPhase = "";

  constructor(private readonly root: HTMLElement) {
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
    this.buildHud();
    root.append(h("div", { class: "stage" }, this.game.canvas, h("div", { class: "vignette", "aria-hidden": "true" }), this.hud, this.toast, this.shout, this.banner, this.showEl, this.awardEl, this.coach.el, this.results, this.sheet, this.menu.el));
    this.layout();
    window.addEventListener("resize", () => this.layout());
    // The power bar follows the computer's cue and the Space key too.
    const tick = () => {
      // a menu over a game (pause, its submenus, a confirmation) stops the game, the computer too
      this.game.paused = this.menu.open && !this.hud.hidden;
      this.clockTick();
      this.taTick();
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

  private myName(): string {
    const n = account.state.status === "signed-in" ? account.displayName : "";
    return n && n !== "Guest" ? n : "You";
  }

  /** Dress the table: your cloth and cue, or ones being tried on in the shop. */
  private applyLook(cloth = this.settings.cloth, cue = this.settings.cue, room = this.settings.room): void {
    const c = clothOf(cloth);
    this.game.setLook({ cloth: c.cloth, dark: c.dark }, cueOf(cue));
    this.game.setRoom(roomOf(room).look);
    this.powerCue.src = cueImage(cueOf(cue), 24, 300);
  }

  private save(patch: Partial<Settings>): void {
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
    this.menuBtn.addEventListener("click", () => this.showPause());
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
    this.hud.append(board, this.menuBtn, this.corner, this.power, this.aimTools, this.actions, this.arrangeBar, this.status, this.chatPanel);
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
    const hp = this.game.hintPower;
    this.power.classList.toggle("has-hint", hp !== null);
    if (hp !== null) this.power.style.setProperty("--hint", String(hp));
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

  /** A player's picture: your avatar, or a 3D ball with a face for the computer and for a friend. */
  private avatarFor(seat: Seat): Node {
    const img = (src: string) => h("img", { src, alt: "", draggable: "false" });
    if (this.mode.kind === "local" && this.mode.watch) return img(faceImage(this.mode.watch[seat]));
    if (seat === 0) return playerAvatar(myAvatar());
    return img(this.mode.kind === "cpu" ? faceImage(this.mode.level) : faceImage("friend2"));
  }

  private updateHud(): void {
    const g = this.game;
    if (!g.match || this.hud.hidden) return;
    const rules = g.match.rules;
    const game = rules.game ?? "eight";
    for (const seat of [0, 1] as Seat[]) {
      const group = rules.groups[seat];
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
    this.status.textContent = text;
    this.paintPotted();
    const mine = g.phase === "aim" && g.humanTurn;
    this.hud.classList.toggle("their-turn", !mine);
    this.paintPower();
    this.paintSpinBtn();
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
    for (const n of now.slice(this.potShown.length)) {
      this.potBox.append(h("img", { class: `pot-ball${n === 0 ? " scratch" : ""}`, src: ballImage(n), alt: n === 0 ? "cue ball" : String(n), draggable: "false" }));
    }
    this.potShown = [...now];
    this.potBox.hidden = now.length === 0;
  }

  /** A message, for a moment, in the turn pill's place. */
  // ————— Time attack —————

  /** Run the clock (from the break, not while paused); the last seconds tick; at zero, the result. */
  private taTick(): void {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - this.taLast) / 1000));
    this.taLast = now;
    const t = this.ta, g = this.game;
    if (!t || t.over || this.hud.hidden || g.paused) return;
    if (!t.started && (g.phase === "stroke" || g.phase === "shooting")) t.started = true;
    if (runClock(t, dt)) {
      sfxResult(false);
      if (g.phase !== "aim") this.say("Time! This shot still counts");
    }
    if (t.left <= 5 && t.left > 0 && Math.ceil(t.left) !== this.taTicked) {
      this.taTicked = Math.ceil(t.left);
      sfxMove();
    }
    this.root.classList.toggle("hurry", t.started && t.left <= 10);
    this.paintStake();
    // time's up with the balls still: that's it
    if (t.left <= 0 && g.phase === "aim") this.taOver();
  }

  /** A time attack shot played: count it; a scratch costs time; a cleared table is racked again. */
  private taShot(out: Outcome): void {
    const t = this.ta!;
    const scratched = out.foul === "Scratch";
    const cleared = out.state.winner === 0;
    const cost = countTimedShot(t, this.game.potted.filter(n => n !== 0).length, scratched, cleared);
    this.paintStake();
    if (t.left <= 0) { if (cleared || this.game.phase === "aim") this.taOver(); return; }
    if (cost) this.say(`Scratch: −${cost} seconds`);
    if (!cleared) return;
    sfxCoins();
    this.gainXp(XP.cleared);
    this.showBanner("Rack cleared!", true);
    const game = this.game.match;
    window.setTimeout(() => {
      if (this.game.match !== game || this.hud.hidden || !this.ta || this.ta.over) return;
      this.game.start(this.freshMatch(this.mode), this.seats());
      this.updateHud();
      this.say("New rack: break!");
    }, 1400);
  }

  /** The clock's run out: the count, the best, and again. */
  private taOver(): void {
    const t = this.ta!;
    t.over = true;
    this.root.classList.remove("hurry");
    this.game.interactive = false;
    this.clock.stop();
    const mode = this.mode;
    const was = loadCareer().timeBest;
    updateCareer(c => { c.timeBest = Math.max(c.timeBest, t.potted); });
    const best = t.potted > was && t.potted > 0;
    if (t.potted >= 20) this.awards(["time20"]);
    this.note(`Time attack: ${t.potted} potted`);
    sfxResult(best);
    const balls = `${t.potted} ball${t.potted === 1 ? "" : "s"}`;
    const extra = [t.racks ? `${t.racks} rack${t.racks === 1 ? "" : "s"} cleared` : "", t.scratches ? `${t.scratches} scratch${t.scratches === 1 ? "" : "es"}` : ""].filter(Boolean).join(" · ");
    window.setTimeout(() => this.showBanner(best ? "New best!" : "Time!", best), 300);
    window.setTimeout(() => {
      if (this.ta !== t) return;
      this.showSoloOver({
        kicker: "Time attack", title: balls,
        note: best ? (was ? `New best: up from ${was}` : "Your first score to beat") : `Your best: ${was}`,
        reason: extra || undefined,
        again: { label: "Go again", run: () => this.play(mode, this.names) },
        share: t.potted > 0 ? `I potted ${balls} in three minutes in Pocket Stars. Beat that!` : undefined,
      });
    }, 2100);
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

  /** How long each shot may take. */
  private clockRow(): MenuItem {
    return {
      kind: "option", label: "Shot clock", value: String(this.settings.shotClock),
      options: [0, 30, 15].map(n => ({ value: String(n), label: n ? `${n} seconds` : "Off" })),
      desc: v => (v === "0" ? "Take as long as you like over each shot." : `${v} seconds a shot. Run out and it's a foul: ball in hand for the other player.`),
      change: v => this.save({ shotClock: Number(v) }),
    };
  }

  // ————— First-game tips —————

  /** A new game: the tips, if this player hasn't had them (or has asked for them again). */
  private startCoach(fresh: boolean): void {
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

  private say(text: string): void {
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

  private seats(): Seats {
    const m = this.mode;
    return { names: this.names, cpu: m.kind === "cpu" ? [null, m.rated ? tuneFor(m.rated) : m.level] : m.kind === "local" && m.watch ? [m.watch[0], m.watch[1]] : [null, null] };
  }

  /**
   * Start a game (or carry on with `match`). For a new game against the computer, `bet` comes out
   * of the wallet here; a continued game keeps the bet it was started with.
   */
  private play(mode: Mode, names: [string, string], match?: Match, bet = 0, more: { stats?: MatchStats; frames?: [number, number]; nextRack?: boolean } = {}): void {
    if (mode.kind !== "cpu") bet = 0;
    if (!match && bet > 0 && !spend(bet)) bet = 0;
    this.bet = bet;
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
    this.closeChat();
    this.hideBubble(0);
    this.hideBubble(1);
    this.hideResults();
    this.hud.hidden = false;
    // (measured now it's showing: the left-handed power bar keeps clear of the corner buttons)
    if (this.settings.hand === "left") this.layout();
    // the HUD comes in: the scoreboard drops down, the tools slide in from the sides
    this.hud.classList.remove("enter");
    void this.hud.offsetWidth;
    this.hud.classList.add("enter");
    this.game.start(m, this.seats());
    if (this.cuts?.layout) this.game.fixedPocket = this.cuts.layout.pocket;
    if (this.banks?.layout) this.game.fixedPocket = this.banks.layout.pocket;
    this.updateHud();
    this.startCoach(!match);
    this.clock.start(!match);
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
  private freshMatch(mode: Mode): Match {
    if (mode.kind === "practice" && mode.three) return { balls: rackThree(), rules: newRules(0, "practice"), shots: 0 };
    if (mode.kind === "practice" && mode.cuts) return this.cutMatch();
    if (mode.kind === "practice" && mode.banks) return this.bankMatch();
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
  private shareTable(): void {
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
  private undo(): void {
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
  private paintStake(): void {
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
      this.stake.replaceChildren(h("em", {}, `Race to ${race}`), h("strong", { class: "frames" }, `${a}–${b}`),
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
  private purse(amount = balance(), sign = ""): Node {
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

  private note(detail: string): void {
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
  private stats: MatchStats = newStats();
  /** A race: racks won so far by each player. */
  private frames: [number, number] = [0, 0];

  /** Racks to win this match (1: a single game; the cup's rounds are single games). */
  private raceOf(m: Mode = this.mode): number {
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
  private awards(ids: string[]): void {
    for (const id of ids) {
      if (!award(id)) continue;
      this.awardQueue.push({ kicker: "Achievement", name: ACHIEVEMENTS.find(x => x.id === id)!.name });
      this.gainXp(XP.badge);
    }
    if (!this.awardTimer) this.nextAward();
  }

  /** Count something towards today's missions; pay for the ones it finishes (and the bonus for all three). */
  private mission(events: MissionEvent[]): void {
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

  /** Off to where a mission can be done. */
  private goDo(id: string): void {
    const rack: Record<string, Rack> = { win9: "nine", win10: "ten", win14: "straight" };
    if (rack[id]) { this.save({ rack: rack[id], matched: false }); this.showCpu(); }
    else if (id === "matched") { this.save({ matched: true }); this.showCpu(); }
    else if (id.startsWith("win") || id === "clean") this.showCpu();
    else if (id === "stars3") this.showChallenges();
    else this.showPractice();
  }

  /** Today's three missions, how far along each is, and what they pay. */
  private showMissions(): void {
    const s = loadMissions(), todays = missionsFor(s.day);
    const done = todays.filter(m => progressOf(s, m) >= m.target).length;
    const back = () => this.showMenu("Daily missions");
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Daily missions", back, badge: this.purse(),
      items: [
        ...todays.map(m => {
          const p = progressOf(s, m), fin = p >= m.target;
          return {
            label: m.text, tag: fin ? "✓ Done" : `${m.target > 1 ? `${p}/${m.target} · ` : ""}${money(m.reward)}`,
            desc: fin ? `Done: ${money(m.reward)} paid into your wallet.` : `Pays ${money(m.reward)}. ${m.target > 1 ? `${p} of ${m.target} so far. ` : ""}Select to go and do it.`,
            run: () => (fin ? undefined : this.goDo(m.id)),
          };
        }),
        {
          label: "All three", tag: s.bonus ? "✓ Done" : `${done}/${todays.length}`,
          desc: s.bonus ? `Done: the ${money(MISSION_BONUS)} bonus is yours. New missions tomorrow.` : `Finish all three today for a ${money(MISSION_BONUS)} bonus. New missions every day.`,
          run: () => undefined,
        },
        { label: "Done", run: back },
      ],
    });
  }

  /** XP for something done; a new level pops up like a badge and pays into the wallet. */
  private gainXp(n: number): void {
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
    this.track(out, c);
    // a great shot gets a shout (not one that ends the game: the win has its own)
    if (c && out.state.winner === null) this.showCallout(c.text, c.level);
    if (this.ta) { this.taShot(out); return; }
    if (this.cuts) { this.cutShot(); return; }
    if (this.banks) { this.bankShot(); return; }
    if (this.killer) { this.killerTurn(out); return; }
    if (this.mode.kind === "practice" || this.mode.kind === "challenge") {
      // plain practice: a pot missed, and why
      const m = this.mode;
      if (m.kind === "practice" && !m.three && !m.killer && !this.ta && !out.foul && !this.game.potted.some(n => n !== 0) && out.state.winner === null) {
        const tip = this.missTip(null);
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
      if (ev) this.cpuChat(cpuSays(this.mode.level, ev), ev === "itWon" || ev === "youWon" ? 700 : 900);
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
    this.leagueNews = m.kind === "cpu" && m.league !== undefined ? this.leagueResult(m.league, winner === 0) : null;
    // (the pot keeps showing what was played for until the next game)
    this.bet = 0;
    this.note(this.mode.kind === "cpu" ? (winner === 0 ? "You won" : `${this.names[1]} won`) : `${this.names[winner]} won`);
    sfxResult(won);
    this.firstBreak = other(this.firstBreak);
    const game = this.game.match;
    const champ = (m.kind === "cpu" && m.cup === 2 && winner === 0) || (m.kind === "local" && m.party?.match === 2);
    const title = champ ? "Champion!" : this.mode.kind === "cpu" ? (winner === 0 ? "You win!" : `${this.names[1]} wins`) : `${this.names[winner]} wins!`;
    window.setTimeout(() => { if (this.game.match === game && !this.hud.hidden) this.showBanner(title, won && (this.mode.kind !== "cpu" || winner === 0)); }, 500);
    window.setTimeout(() => { if (this.game.match === game && !this.hud.hidden) this.showOver(out); }, 2300);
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
    if (mode.kind === "practice" && mode.three) { this.threeDone(mode.three); return; }
    if (mode.kind === "practice") {
      // (balls moved by hand: well played, but it's not a clearance to put in the book)
      const free = !!out.state.arranged;
      this.note(`Cleared the table in ${shots} shots${free ? " (free table)" : ""}`);
      sfxResult(true);
      if (!free) { this.gainXp(XP.cleared); this.mission([{ kind: "cleared" }]); }
      later(500, () => this.showBanner("Table cleared!", true));
      later(2300, () => this.showSoloOver({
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
    } else if (cleared && dailyStreak() >= 7) this.awards(["week"]);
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
    later(2300, () => this.showSoloOver({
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
      back: () => this.showChallenges(daily ? -1 : mode.id),
      share: cleared
        ? `Pocket Stars · ${daily ? `daily challenge, ${c.name}` : `challenge ${mode.id + 1}, ${c.name}`}: ${"★".repeat(stars)}${"☆".repeat(3 - stars)} in ${shots} shot${shots === 1 ? "" : "s"}${streak > 1 ? ` · ${streak} days in a row` : ""}`
        : undefined,
    }));
  }

  // ————— Menus —————

  private soundRow(): MenuItem {
    return {
      kind: "option", label: "Sound", value: this.settings.sound ? "on" : "off",
      options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
      desc: v => (v === "on" ? "The click of the balls, the cushions and the pockets." : "No sound at all."),
      change: v => this.save({ sound: v === "on" }),
    };
  }

  /** Vibration, where the phone has it (nothing to show elsewhere). */
  private hapticsRows(): MenuItem[] {
    if (!canBuzz()) return [];
    return [{
      kind: "option", label: "Vibration", value: this.settings.haptics ? "on" : "off",
      options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
      desc: "A buzz in your hand as you strike, as a ball drops, on a foul and on a win.",
      change: v => this.save({ haptics: v === "on" }),
    }];
  }

  private handRow(): MenuItem {
    return {
      kind: "option", label: "Power bar", value: this.settings.hand,
      options: [{ value: "right", label: "On the left" }, { value: "left", label: "On the right" }],
      desc: v => (v === "left" ? "The power bar by your right thumb, the fine-aim roller by your left." : "The power bar by your left thumb, the fine-aim roller by your right."),
      change: v => { this.save({ hand: v as Settings["hand"] }); this.layout(); },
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
      const nine = (saved.mode.kind === "cpu" || saved.mode.kind === "local") && saved.mode.game && saved.mode.game !== "eight" ? `${rackName(saved.mode.game)} ` : "";
      const cup = saved.mode.kind === "cpu" && saved.mode.cup !== undefined ? `${cupName(saved.mode.masters)} ${roundsOf(saved.mode.masters)[saved.mode.cup].name.toLowerCase()} ` : "";
      const who = saved.mode.kind === "practice" ? "Practice" : saved.mode.kind === "cpu" ? `${cup || nine}vs ${saved.names[1]}` : `${nine}${saved.names[0]} vs ${saved.names[1]}`;
      const stake = (saved.frames && this.raceOf(saved.mode) > 1 ? ` · ${saved.frames[0]}–${saved.frames[1]}` : "") + (saved.bet ? ` · ${money(saved.bet)} bet` : "");
      items.push({ label: "Continue", tag: `${who}${stake}`, desc: "Pick up your unfinished game where you left it.", run: () => { unlockAudio(); this.resume(saved); } });
    }
    items.push(
      { label: "Play the computer", desc: "Five opponents, from friendly Pip to Vega, the best of them all.", run: () => this.showCpu() },
      { label: "Tournament", tag: this.cupTag(), desc: "The Pocket Stars Cup, and for its winners the Masters. Three games in a row, prize money every round.", run: () => this.showTournament() },
      { label: "Two players", desc: "Take turns on this device.", run: () => this.showLocal() },
      { label: "Challenges", tag: this.starTag(), desc: "Set shots to clear in as few goes as you can, for up to three stars each.", run: () => this.showChallenges() },
      { label: "Practice", desc: "A full rack on your own: no opponent, no pressure, and you can take shots back.", run: () => this.showPractice() },
      (() => {
        const s = loadMissions(), todays = missionsFor(s.day), n = todays.filter(m => progressOf(s, m) >= m.target).length;
        return { label: "Daily missions", tag: `${n}/${todays.length}`, desc: `Today: ${todays.map(m => m.text.toLowerCase()).join("; ")}. Each pays into your wallet.`, run: () => this.showMissions() };
      })(),
      { label: "Your stats", tag: `Level ${levelOf(loadXp()).level}`, desc: "Your level, games, pots, best run and longest pot, all kept on this device.", run: () => this.showStats() },
      { label: "Table and cue", desc: "Pick a cloth colour, a cue and a room for the table, and buy new ones with your winnings.", run: () => this.showLook() },
      { label: "Settings and help", desc: "Sound, vibration, the power bar, graphics, and how to play.", run: () => this.showSettings(() => this.showMenu("Settings and help")) },
      { label: `Back to ${PLATFORM.name}`, desc: "All your games.", run: () => { location.href = launcherUrl(); } },
    );
    this.menu.show({ kicker: PLATFORM.name, kickerHref: launcherUrl(), title: TITLE, subtitle: "Pool", head: "Main menu", badge: this.purse(), items, foot: this.credit(), selected: rowOf(items, focus) });
  }

  /** Sound, vibration, the power bar and graphics, and the rules: from the main menu or the pause menu (`back`). */
  private showSettings(back: () => void, focus?: string): void {
    const paused = !this.hud.hidden;
    const items: MenuItem[] = [
      this.soundRow(),
      ...this.hapticsRows(),
      this.handRow(),
      this.graphicsRow(),
      { label: "How to play", desc: "Aiming, power, spin, and the rules of every game.", run: () => this.showHelp(() => this.showSettings(back, "How to play")) },
      { label: "Back", desc: paused ? "To the pause menu." : "To the main menu.", run: back },
    ];
    this.menu.show(paused
      ? { kicker: TITLE, title: "Settings", head: "Settings and help", dim: true, back, items, selected: rowOf(items, focus) }
      : { kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Settings and help", back, items, selected: rowOf(items, focus) });
  }

  /** One game, or a race: first to win so many racks. */
  private raceRow(): MenuItem {
    return {
      kind: "option", label: "Match", value: String(this.settings.race),
      options: [1, 2, 3, 5].map(n => ({ value: String(n), label: n === 1 ? "One game" : `Race to ${n}` })),
      desc: v => (v === "1" ? "A single rack decides it." : `First to win ${v} racks takes the match. The break goes back and forth; a bet is settled at the end.`),
      change: v => this.save({ race: Number(v) }),
    };
  }

  /** 8-ball or 9-ball, for a match. */
  private rackRow(change: (r: Rack) => void): MenuItem {
    return {
      kind: "option", label: "Game", value: this.settings.rack,
      options: [{ value: "eight", label: "8-ball" }, { value: "nine", label: "9-ball" }, { value: "ten", label: "10-ball" }, { value: "straight", label: "Straight pool" }],
      desc: v => (v === "nine"
        ? "Nine balls: always hit the lowest one first. Pot the 9 on a good shot and you win, even early."
        : v === "ten"
          ? "Ten balls, lowest first. The 10 only wins as the last ball, in the pocket you call: no lucky early wins."
        : v === "straight"
          ? `Any ball, but call the pocket every shot: a point a ball, first to ${STRAIGHT_GOAL}. One ball left and the other fourteen are racked again.`
          : "Solids and stripes: clear your group, then call a pocket for the black."),
      change: v => { this.save({ rack: v as Rack }); change(v as Rack); },
    };
  }

  /** Cups won, for the menu. */
  private cupTag(): string {
    const c = loadCareer();
    const n = c.cups + c.masters;
    return n ? `🏆 ${n}` : "";
  }

  /** The league game just finished: where it left you, the other results, any prize. */
  /** The same again; a matched opponent comes back at your new rating. */
  private playAgain(bet: number): void {
    const m = this.mode;
    if (m.kind === "cpu" && m.rated) {
      const rating = loadCareer().rating, face = faceFor(rating);
      this.play({ ...m, level: face, rated: rating }, [this.names[0], CPU_NAMES[face]], undefined, bet);
    } else this.play(m, this.names, undefined, bet);
  }

  /** The computer has had a shot this rack (so it can't be a break and run). */
  private theyShot = false;

  /** The last game's rating change (null: the game wasn't rated). */
  private ratingMove: { from: number; to: number } | null = null;

  /** Move your rating for a game against a player rated `opp`. */
  private rateGame(opp: number, won: boolean): void {
    const c = loadCareer();
    const to = rate(c.rating, opp, won, c.rated);
    this.ratingMove = { from: c.rating, to };
    updateCareer(k => { k.rating = to; k.rated++; k.ratingBest = Math.max(k.ratingBest, to); });
    if (to >= 1400) this.awards(["rated1400"]);
    if (won && opp - c.rating >= 300) this.awards(["giant"]);
  }

  private leagueNews: { note: string; reason: string; done: boolean; place: number; prize: number } | null = null;

  /** A league game's result into the season (unless it's from a season since replaced). */
  private leagueResult(round: number, won: boolean): typeof this.leagueNews {
    const was = loadLeague();
    if (!was || was.round !== round) return null;
    const l = playRound(was, won);
    saveLeague(l);
    const t = leagueTable(l);
    const me = t.find(r => r.id === 0)!;
    const nth = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
    const others = l.rounds[round].slice(1).map(g => `${this.leagueName(g.winner!)} beat ${this.leagueName(g.winner === g.a ? g.b : g.a)}`).join(" · ");
    const done = l.round >= LEAGUE_ROUNDS;
    let prize = 0;
    if (done) {
      prize = LEAGUE_PRIZES[me.place - 1];
      if (prize) { earn(prize); window.setTimeout(() => sfxCoins(), 750); }
      updateCareer(c => { c.leagueBest = c.leagueBest ? Math.min(c.leagueBest, me.place) : me.place; if (me.place === 1) c.leagues++; });
      if (me.place === 1) this.awards(["league"]);
      if (balance() >= 500) this.awards(["rich"]);
    }
    const pts = `${me.points} point${me.points === 1 ? "" : "s"}`;
    const note = done
      ? (me.place === 1 ? `League champions! Top on ${pts}${prize ? `, and ${money(prize)}` : ""}` : `The season's over: you finished ${nth(me.place)} on ${pts}${prize ? ` · +${money(prize)}` : ""}`)
      : `You're ${nth(me.place)} on ${pts} after round ${round + 1}`;
    return { note, reason: `Elsewhere: ${others}`, done, place: me.place, prize };
  }

  /** A name in the league: you, or a computer player. */
  private leagueName(id: number): string {
    return id === 0 ? (this.myName() === "You" ? "You" : this.myName()) : CPU_NAMES[leagueLevel(id)];
  }

  /** The league: the table, your next game, and a new season when this one's done. */
  private showLeague(): void {
    this.hideResults();
    this.hud.hidden = true;
    let l = loadLeague();
    const saved = loadMatch();
    const back = () => this.showTournament("League");
    const start = (fresh: League) => { saveLeague(fresh); this.showLeague(); };
    if (!l) { l = newLeague(); saveLeague(l); }
    const league = l;
    const t = leagueTable(league);
    const done = league.round >= LEAGUE_ROUNDS;
    const opp = opponentOf(league);
    const lose = saved?.bet ? ` Your unfinished game and its ${money(saved.bet)} bet will be lost.` : saved ? " Your unfinished game will be lost." : "";
    const resultsOf = (id: number) => league.rounds.flat().filter(g => g.winner !== null && (g.a === id || g.b === id))
      .map(g => `${g.winner === id ? "beat" : "lost to"} ${this.leagueName(g.a === id ? g.b : g.a)}`);
    const items: MenuItem[] = [
      ...t.map(r => ({
        label: `${r.place}. ${this.leagueName(r.id)}`,
        tag: `${r.won}–${r.played - r.won} · ${r.points} pt${r.points === 1 ? "" : "s"}`,
        desc: r.played ? `${r.id === 0 ? "You" : this.leagueName(r.id)}: ${resultsOf(r.id).join(", ")}.` : "No games yet.",
        run: () => undefined,
      })),
      done
        ? { label: "Start a new season", desc: `The table's final. A new season starts everyone on nought. First pays ${money(LEAGUE_PRIZES[0])}, second ${money(LEAGUE_PRIZES[1])}, third ${money(LEAGUE_PRIZES[2])}.`, run: () => start(newLeague()) }
        : {
          label: `Round ${league.round + 1}: vs ${this.leagueName(opp!)}`,
          desc: `One game of ${rackName(this.settings.rack)}, free to play. The others play their games as you play yours.${lose}`,
          run: () => {
            unlockAudio(); clearMatch();
            this.play({ kind: "cpu", level: leagueLevel(opp!), game: this.settings.rack, league: league.round }, [this.myName(), CPU_NAMES[leagueLevel(opp!)]]);
          },
        },
      ...(!done && league.round > 0 ? [{ label: "Start the season again", desc: "Throw this season away and start from round 1.", run: () => start(newLeague()) }] : []),
    ];
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: done ? "League · final table" : `League · round ${league.round + 1} of ${LEAGUE_ROUNDS}`,
      badge: this.purse(), back, items, selected: 6,
    });
  }

  /** The two cups: the Pocket Stars Cup, and the Masters for those who've won it. */
  private showTournament(focus?: string): void {
    const c = loadCareer();
    const open = c.cups > 0;
    const items: MenuItem[] = [
      {
        label: "Pocket Stars Cup", tag: c.cups ? `🏆 ${c.cups}` : "",
        desc: `Pip, then Nova, then Orion in the final: ${money(CUP.reduce((a, r) => a + r.prize, 0))} for all three.`, run: () => this.showCup(false),
      },
      {
        label: "The Masters", tag: open ? (c.masters ? `🏆 ${c.masters}` : "") : "Locked",
        desc: open ? `Blaze, then Orion, then Vega in the final: ${money(MASTERS.reduce((a, r) => a + r.prize, 0))} for all three.` : "Win the Pocket Stars Cup to be invited.",
        run: () => { if (open) this.showCup(true); else sfxBack(); },
      },
      {
        label: "League", tag: (() => { const l = loadLeague(); return l && l.round < LEAGUE_ROUNDS ? `Round ${l.round + 1}` : c.leagues ? `🏆 ${c.leagues}` : ""; })(),
        desc: "A season against all five: play each once, while they play each other. Top the table for the title and the big prize.",
        run: () => this.showLeague(),
      },
    ];
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Tournament", badge: this.purse(),
      back: () => this.showMenu("Tournament"), items, selected: rowOf(items, focus) ?? (open ? 1 : 0),
    });
  }

  /** A cup: three games in a row, each harder; lose one and you're out. */
  private showCup(masters: boolean): void {
    const saved = loadMatch();
    const lose = saved?.bet ? ` Your unfinished game and its ${money(saved.bet)} bet will be lost.` : saved ? " Your unfinished game will be lost." : "";
    const c = loadCareer();
    const rounds = roundsOf(masters);
    const total = rounds.reduce((a, r) => a + r.prize, 0);
    const [won, reached] = masters ? [c.masters, c.mastersBest] : [c.cups, c.cupBest];
    const best = reached ? ` Your best: ${won ? `won ${won} time${won === 1 ? "" : "s"}` : `reached the ${rounds[Math.min(2, reached - 1)].name.toLowerCase()}`}.` : "";
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: masters ? "The Masters" : "Pocket Stars Cup",
      badge: this.purse(),
      back: () => this.showTournament(masters ? "The Masters" : "Pocket Stars Cup"),
      items: [
        this.rackRow(() => undefined),
        ...rounds.map((r, i) => ({
          label: `${r.name}: ${CPU_NAMES[r.level]}`, tag: `+${money(r.prize)}`,
          desc: `${LEVEL_TEXT[r.level]} Win to ${i < 2 ? "go through and " : ""}take ${money(r.prize)}.`, run: () => undefined,
        })),
        {
          label: masters ? "Start the Masters" : "Start the cup", desc: `Free to enter. Win all three for ${money(total)} and the trophy.${best}${lose}`,
          run: () => { unlockAudio(); clearMatch(); this.playCup(0, masters); },
        },
      ],
      selected: 4,
    });
  }

  private playCup(round: number, masters = false): void {
    const r = roundsOf(masters)[round];
    this.play({ kind: "cpu", level: r.level, game: this.settings.rack, cup: round, ...(masters ? { masters } : {}) }, [this.myName(), CPU_NAMES[r.level]]);
  }

  /** Your challenge stars so far, for the menu. */
  private starTag(): string {
    const got = loadStars().reduce((a, b) => a + b, 0);
    return `★ ${got}/${CHALLENGES.length * 3}`;
  }

  /** Your career: games won, balls potted, best run, longest pot, practice and challenges. */
  private showStats(): void {
    const c = loadCareer();
    const levels = loadStats();
    const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
    const won = c.eight.won + c.nine.won + c.ten.won + c.straight.won, played = c.eight.played + c.nine.played + c.ten.played + c.straight.played;
    const per = LEVELS.map(l => `${CPU_NAMES[l]} ${levels[l].won}/${levels[l].played}`).join(" · ");
    const stars = loadStars();
    const got = stars.reduce((a, b) => a + b, 0);
    const done = stars.filter(n => n > 0).length;
    const back = () => this.showMenu("Your stats");
    const row = (label: string, tag: string, desc: string): MenuItem => ({ label, tag, desc, run: () => undefined });
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Your stats", back,
      items: [
        (() => {
          const xp = loadXp(), l = levelOf(xp);
          return row("Level", `${l.level} · ${titleOf(l.level)}`, `${l.need - l.into} XP to level ${l.level + 1} (${xp} in all). XP comes from pots, wins, cleared racks, challenge stars and badges; each new level pays ${money(LEVEL_PRIZE)}.`);
        })(),
        row("Rating", c.rated ? `${c.rating} · ${ratingBand(c.rating)}` : "–", c.rated
          ? `From ${c.rated} game${c.rated === 1 ? "" : "s"} against the computer; your best was ${c.ratingBest}. Pip plays at ${LEVEL_RATING.easy}, Nova ${LEVEL_RATING.normal}, Blaze ${LEVEL_RATING.wild}, Orion ${LEVEL_RATING.hard}, Vega ${LEVEL_RATING.expert}.`
          : `Every game against the computer moves it, from ${START_RATING}: beat someone rated above you and it climbs fast. The Matched opponent plays at it.`),
        row("Games won", played ? `${won} of ${played}` : "None yet", played ? `Against the computer: ${pct(won, played)} won. ${per}. 8-ball ${c.eight.won}/${c.eight.played}, 9-ball ${c.nine.won}/${c.nine.played}, 10-ball ${c.ten.won}/${c.ten.played}, straight pool ${c.straight.won}/${c.straight.played}.` : "Play the computer to start your record."),
        row("Balls potted", String(c.potted), c.shots ? `Over ${c.shots} shot${c.shots === 1 ? "" : "s"}: ${pct(c.potShots, c.shots)} of your shots put a ball down.` : "Every ball you pot counts, in games, practice and challenges."),
        row("Best run", c.bestRun ? `${c.bestRun} ball${c.bestRun === 1 ? "" : "s"}` : "–", "The most balls you've potted in one visit to the table, without missing."),
        row("Longest pot", c.longest ? `${(c.longest / 100).toFixed(2)} m` : "–", "How far a ball you potted rolled to its pocket. The table is 2.24 m long."),
        row("Fouls", String(c.fouls), c.shots ? `${pct(c.fouls, c.shots)} of your shots. Scratches, misses and wrong balls first.` : "Scratches, misses and hitting the wrong ball first."),
        row("Time attack", c.timeBest ? `${c.timeBest} balls` : "–", c.timeBest ? `The most you've potted in three minutes.` : "Pot all you can in three minutes, from Practice."),
        (() => {
          const r = loadCutRecord(), tries = r.reduce((a, x) => a + x.tries, 0), made = r.reduce((a, x) => a + x.made, 0);
          const by = r.map((x, i) => (x.tries ? `${bandName(i)} ${Math.round((x.made / x.tries) * 100)}%` : "")).filter(Boolean).join(", ");
          return row("Cut trainer", tries ? `${Math.round((made / tries) * 100)}%` : "–", tries ? `${made} of ${tries} cuts potted: ${by}.` : "Twenty set cuts, from Practice: see which angles you make.");
        })(),
        row("Bank trainer", c.bankBest ? `${c.bankBest} of ${BANK_SHOTS}` : "–", c.bankBest ? "Your best run of ten banks off the far cushion." : "Ten one-cushion banks, from Practice."),
        row("3-ball", c.threeBest ? `Best ${c.threeBest}` : "–", c.threeBest ? "Your fewest strokes to clear three balls on your own." : "Clear three balls in as few strokes as you can, from Practice."),
        row("Practice", c.cleared ? `${c.cleared} cleared` : "–", c.cleared ? `Your fastest clearance: ${c.fewest} shots from the break.` : "Clear a whole rack in practice to set a time to beat."),
        row("Challenges", `★ ${got}/${CHALLENGES.length * 3}`, `${done} of ${CHALLENGES.length} cleared.`),
        row("Daily challenge", dailyStreak() ? `${dailyStreak()} in a row` : `${Object.values(loadDaily()).filter(n => n > 0).length} cleared`,
          `${Object.values(loadDaily()).filter(n => n > 0).length} days cleared in all. Clear it today to keep your streak going.`),
        row("Cups won", String(c.cups), c.cupBest ? (c.cups ? "Pip, Nova and Orion, all beaten in a row." : `Your best run: the ${CUP[c.cupBest - 1].name.toLowerCase()}.`) : "Enter the tournament from the main menu."),
        row("League titles", String(c.leagues), c.leagueBest ? `Your best finish: ${["1st", "2nd", "3rd", "4th", "5th", "6th"][c.leagueBest - 1]} of six.` : "A season against all five computer players, from Tournament."),
        ...(c.cups ? [row("Masters won", String(c.masters), c.mastersBest ? (c.masters ? "Blaze, Orion and Vega, all beaten in a row." : `Your best run: the ${MASTERS[c.mastersBest - 1].name.toLowerCase()}.`) : "You're invited: it's in Tournament.")] : []),
        (() => {
          const form = loadForm();
          return {
            label: "Recent form", tag: form.length ? streakText(form) : "–",
            desc: form.length ? `Your last ${form.length === 1 ? "game" : `${form.length} games`} against the computer, charted: who won, and how you potted.` : "Play the computer and your last games are charted here.",
            run: () => this.showForm(),
          };
        })(),
        {
          label: "Highlights", tag: String(loadHighlights().length),
          desc: "Your best shots, to watch again: doubles, combinations, banks, kicks and long pots.", run: () => this.showHighlights(),
        },
        {
          label: "Achievements", tag: `${Object.keys(loadAwards()).length} of ${ACHIEVEMENTS.length}`,
          desc: "Badges for great shots, runs and wins. See them all.", run: () => this.showAwards(),
        },
        { label: "Done", run: back },
      ],
    });
  }

  /** Your last games against the computer as a chart, with how your potting is going. */
  private showForm(): void {
    const form = loadForm();
    const back = () => this.showStats();
    const won = form.filter(g => g.won).length;
    const recent = rateOf(form.slice(-5)), before = rateOf(form.slice(0, -5));
    const trend = recent === null ? "" : before === null ? ` ${recent}% of your shots potted a ball.`
      : ` ${recent}% of your shots potted a ball in the last five, ${before}% in the games before${recent > before + 2 ? ": you're on the up" : ""}.`;
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Recent form", back,
      badge: document.createTextNode(`${won}/${form.length}`),
      foot: form.length ? formChart(form) : undefined,
      items: [{
        label: "Done", run: back,
        desc: form.length ? `Won ${won} of your last ${form.length === 1 ? "game" : `${form.length} games`} ${form.length < FORM_KEEP ? ` (the last ${FORM_KEEP} are kept)` : ""}.${trend}` : "Play the computer and your last games are charted here.",
      }],
    });
  }

  /** The shots kept: pick one to watch it again on the table. */
  private showHighlights(selected?: number): void {
    const list = loadHighlights();
    const back = () => {
      // the demo rack back behind the menus
      this.game.start(newMatch(0), { names: ["", ""], cpu: [null, null] }, false);
      this.showStats();
    };
    const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Highlights", back, selected,
      badge: document.createTextNode(String(list.length)),
      items: [
        ...(list.length ? list.map((hl, i) => ({
          label: hl.text.replace(/!$/, ""), tag: "★".repeat(Math.max(1, Math.min(3, hl.level))),
          desc: `${hl.who}, ${hl.where.replace(/^vs /, "against ")}, ${day(hl.at)}. Select to watch it again.`,
          run: () => this.watch(hl, i),
        })) : [{ label: "None yet", desc: "Pot a double, a combination, a bank, a kick or a long pot and it's kept here to watch again.", run: () => undefined }]),
        { label: "Done", run: back },
      ],
    });
  }

  /** The rack just played, shot by shot (the table as each was struck, and the stroke). */
  private reel: { balls: Ball[]; aim: number; power: number; spin: { x: number; y: number }; who: string; rules: RulesState }[] = [];
  /** Watching the rack back: on, and stopped early. */
  private reelOn = false;
  private reelStopped = false;

  /** Watch the whole rack again from the results, at double speed, then back to them. */
  private watchReel(i: number): void {
    const shot = this.reel[i];
    if (!shot || this.reelStopped) { this.reelDone(); return; }
    this.reelOn = true;
    this.results.hidden = true;
    this.game.pace = 2;
    const back = h("button", { class: "ui-btn showcase-back", type: "button" }, "Back");
    back.addEventListener("click", () => this.stopReel());
    this.showEl.replaceChildren(h("em", {}, "The game again"), h("strong", {}, `Shot ${i + 1} of ${this.reel.length}`), h("span", {}, shot.who), back);
    this.showEl.hidden = false;
    // (the rules as the shot found them, without the break's fanfare: it's a replay)
    this.game.showcase(shot.balls, shot.aim, shot.power, shot.spin, { ...shot.rules, winner: null }, () => this.watchReel(i + 1));
  }

  private stopReel(): void {
    this.reelStopped = true;
    this.game.endShowcase();
    if (this.reelOn) this.reelDone();
  }

  /** The reel's over: back to the results as they were. */
  private reelDone(): void {
    if (!this.reelOn) { this.reelStopped = false; return; }
    this.reelOn = false;
    this.reelStopped = false;
    this.game.pace = 1;
    this.showEl.hidden = true;
    this.results.hidden = false;
    this.results.querySelector<HTMLElement>(".res-again")?.focus({ preventScroll: true });
  }

  /** Play a highlight on the table (recording it where the browser can), then back to the list. */
  private watch(hl: Highlight, i: number): void {
    this.menu.hide();
    const clip = recordClip(this.game.canvas);
    let left = false;
    const toList = () => { this.clipBack = null; this.showEl.hidden = true; this.showHighlights(i); };
    const back = h("button", { class: "ui-btn showcase-back", type: "button" }, "Back");
    back.addEventListener("click", () => { left = true; this.game.endShowcase(); });
    this.showEl.replaceChildren(h("em", {}, "Highlight"), h("strong", {}, hl.text), h("span", {}, `${hl.who} · ${hl.where}`), back);
    this.showEl.hidden = false;
    const rules = { ...newRules(0, "practice"), breakShot: false };
    this.game.showcase(ballsOf(hl), hl.aim, hl.power, { x: hl.spin[0], y: hl.spin[1] }, rules, () => {
      if (left || !clip) { clip?.cancel(); toList(); return; }
      void clip.stop().then(blob => (blob ? this.clipReady(hl, blob, toList) : toList()));
    });
  }

  /** Esc from a finished highlight's clip panel. */
  private clipBack: (() => void) | null = null;

  /** The highlight's over and recorded: keep the video, or back to the list. */
  private clipReady(hl: Highlight, blob: Blob, toList: () => void): void {
    const save = h("button", { class: "ui-btn ui-primary", type: "button" }, "Save video");
    save.addEventListener("click", () => {
      sfxTap();
      void saveClip(blob, clipName(hl.text, blob)).then(r => { save.textContent = r === "shared" ? "Sent" : "Saved"; });
    });
    const back = h("button", { class: "ui-btn", type: "button" }, "Back");
    back.addEventListener("click", () => { sfxTap(); toList(); });
    this.clipBack = toList;
    this.showEl.replaceChildren(h("em", {}, "Highlight"), h("strong", {}, hl.text),
      h("span", {}, `A ${Math.max(0.1, Math.round(blob.size / 1024 / 102.4) / 10)} MB video of the shot`),
      h("div", { class: "showcase-acts" }, back, save));
    save.focus({ preventScroll: true });
  }

  /** Every badge: the ones won with the day, the rest with how to win them. */
  private showAwards(): void {
    const got = loadAwards();
    const back = () => this.showStats();
    const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Achievements", back,
      badge: document.createTextNode(`${Object.keys(got).length}/${ACHIEVEMENTS.length}`),
      items: [
        ...ACHIEVEMENTS.map(a => ({
          label: a.name, tag: got[a.id] ? "★" : "",
          desc: got[a.id] ? `${a.text} Won ${day(got[a.id])}.` : a.text, run: () => undefined,
        })),
        { label: "Done", run: back },
      ],
    });
  }

  private showPractice(): void {
    const saved = loadMatch();
    const lose = saved?.bet ? ` Your unfinished game and its ${money(saved.bet)} bet will be lost.` : saved ? " Your unfinished game will be lost." : "";
    const best = loadCareer().timeBest;
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Practice",
      back: () => this.showMenu("Practice"),
      items: [
        {
          kind: "option", label: "Cue ball", value: this.settings.freeCue ? "free" : "lies",
          options: [{ value: "lies", label: "Where it stops" }, { value: "free", label: "Move it any time" }],
          desc: v => (v === "free" ? "Put the cue ball where you like before every shot: good for drilling one shot." : "Play it where it stops, like a real game. Scratch and it's in your hand."),
          change: v => this.save({ freeCue: v === "free" }),
        },
        {
          label: "Start practice", desc: `Break and clear the table. Z takes a shot back.${lose}`,
          run: () => { unlockAudio(); clearMatch(); this.play({ kind: "practice", freeCue: this.settings.freeCue }, [this.myName(), ""]); },
        },
        {
          label: "Cut trainer", tag: (() => { const r = loadCutRecord(), t = r.reduce((a, x) => a + x.tries, 0); return t ? `${Math.round((r.reduce((a, x) => a + x.made, 0) / t) * 100)}%` : ""; })(),
          desc: "Twenty set cuts, from dead straight to thin, each into a lit pocket. See which angles you make, and which you miss.",
          run: () => { unlockAudio(); clearMatch(); this.play({ kind: "practice", cuts: true }, [this.myName(), ""]); },
        },
        {
          label: "Bank trainer", tag: loadCareer().bankBest ? `Best ${loadCareer().bankBest}/${BANK_SHOTS}` : "",
          desc: "Ten one-cushion banks: send the 1 off the far cushion into the lit pocket. Every one can be made.",
          run: () => { unlockAudio(); clearMatch(); this.play({ kind: "practice", banks: true }, [this.myName(), ""]); },
        },
        {
          label: "3-ball", tag: loadCareer().threeBest ? `Best ${loadCareer().threeBest}` : "",
          desc: "Three balls, scored like golf: clear them in as few strokes as you can. On your own or with up to four.",
          run: () => this.showThree(),
        },
        {
          label: "Time attack", tag: best ? `Best ${best}` : "",
          desc: `Three minutes to pot all you can, from your break. Clear the table and it's racked again; a scratch costs ten seconds.${lose}`,
          run: () => { unlockAudio(); clearMatch(); this.play({ kind: "practice", timed: true }, [this.myName(), ""]); },
        },
      ],
      selected: 1,
    });
  }

  /**
   * The challenges: today's table on top, then the chapters, each with its stars.
   * `focus`: -1 for today's, or a challenge's index to open its chapter on it.
   */
  private showChallenges(focus?: number, chapter?: number): void {
    if (focus !== undefined && focus >= 0) { this.showChapter(CHAPTERS.findIndex(c => focus >= c.from && focus < c.to), focus); return; }
    this.hideResults();
    this.hud.hidden = true;
    this.root.classList.remove("solo");
    const stars = loadStars();
    const day = dayKey();
    const today = dailyChallenge(day);
    const got = loadDaily()[day] ?? 0;
    const streak = dailyStreak();
    const items: MenuItem[] = [{
      label: `Today: ${today.name}`, tag: "★".repeat(got) + "☆".repeat(3 - got),
      desc: `A new layout every day, the same for everyone. ${today.text.replace("Today's layout: p", "P")} ${today.shots} shots.${streak ? ` You're on ${streak} day${streak === 1 ? "" : "s"} in a row.` : ""}`,
      run: () => { unlockAudio(); this.play({ kind: "challenge", id: -1, daily: day }, [this.myName(), ""]); },
    }];
    CHAPTERS.forEach((c, k) => {
      const open = challengeOpen(stars, c.from);
      let won = 0;
      for (let i = c.from; i < c.to; i++) won += stars[i] ?? 0;
      items.push({
        label: `${k + 1}. ${c.name}`,
        tag: open ? `★ ${won}/${(c.to - c.from) * 3}` : "Locked",
        desc: open ? `${c.text} ${c.to - c.from} challenges.` : `Clear challenge ${c.from === DRILLS ? 1 : c.from} to open this chapter.`,
        run: () => { if (!open) { sfxBack(); return; } this.showChapter(k); },
      });
    });
    // the chapter you're on: the first with an open challenge you haven't starred
    const first = stars.findIndex((n, i) => n === 0 && challengeOpen(stars, i));
    const on = chapter ?? Math.max(0, CHAPTERS.findIndex(c => first >= c.from && first < c.to));
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Challenges",
      badge: document.createTextNode(this.starTag()),
      back: () => this.showMenu("Challenges"),
      items, selected: focus === -1 || (chapter === undefined && got === 0) ? 0 : on + 1,
    });
  }

  /** One chapter's challenges, each with the stars you've won; the next one opens when you clear the last. */
  private showChapter(k: number, focus?: number): void {
    this.hideResults();
    this.hud.hidden = true;
    this.root.classList.remove("solo");
    const stars = loadStars();
    const c = CHAPTERS[k]!;
    const items: MenuItem[] = [];
    for (let i = c.from; i < c.to; i++) {
      const ch = CHALLENGES[i]!;
      const open = challengeOpen(stars, i);
      const got = stars[i] ?? 0;
      items.push({
        label: `${i + 1}. ${ch.name}`,
        tag: open ? "★".repeat(got) + "☆".repeat(3 - got) : "Locked",
        desc: open
          ? `${ch.target ? "Position drill. " : ""}${ch.text} ${ch.shots} shots; ${ch.par === 1 ? "one" : ch.par} for three stars. Each new star pays ${money(STAR_PRIZE)}.`
          : i === DRILLS ? "The position drills: clear challenge 1 to open them." : "Clear the challenge before this one to open it.",
        run: () => {
          if (!open) { sfxBack(); return; }
          unlockAudio();
          this.play({ kind: "challenge", id: i }, [this.myName(), ""]);
        },
      });
    }
    const first = items.findIndex((_, j) => (stars[c.from + j] ?? 0) === 0 && challengeOpen(stars, c.from + j));
    const at = focus !== undefined ? focus - c.from : first >= 0 ? first : 0;
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Challenges", head: `${k + 1}. ${c.name}`,
      badge: document.createTextNode(this.starTag()),
      back: () => this.showChallenges(undefined, k),
      items, selected: Math.max(0, at),
    });
  }

  private showCpu(focus = 5): void {
    const stats = loadStats();
    let level: Level = this.settings.level;
    const matched = this.settings.matched;
    const rating = loadCareer().rating;
    const lockedBy = (l: Level) => { const by = UNLOCK[l]; return by && stats[by].won === 0 ? by : null; };
    const locked = matched ? null : lockedBy(level);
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
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Play the computer",
      badge: this.purse(have),
      back: () => this.showMenu("Play the computer"),
      items: [
        this.rackRow(() => undefined),
        {
          kind: "option", label: "Opponent", value: matched ? "matched" : level,
          options: [
            ...LEVELS.map(l => ({ value: l, label: `${CPU_NAMES[l]} · ${lockedBy(l) ? "Locked" : LEVEL_NAMES[l]}` })),
            { value: "matched", label: `Matched · ${rating}` },
          ],
          desc: v => {
            if (v === "matched") return `Plays at your rating, ${rating} (${ratingBand(rating)}): beat it and it gets better, lose and it eases off. ${CPU_NAMES[faceFor(rating)]} takes the chair.`;
            const by = lockedBy(v as Level);
            return by ? `Beat ${CPU_NAMES[by]} to meet ${CPU_NAMES[v as Level]}. ${LEVEL_TEXT[v as Level]}` : LEVEL_TEXT[v as Level] + record(v as Level);
          },
          change: v => { if (v === "matched") this.save({ matched: true }); else { level = v as Level; this.save({ level, matched: false }); } this.showCpu(1); },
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
        this.raceRow(),
        this.clockRow(),
        {
          label: "Start game", desc: locked ? `Beat ${CPU_NAMES[locked]} first to play ${CPU_NAMES[level]}.` : `Good luck!${lose}`, disabled: !!locked,
          run: () => {
            if (locked) return;
            unlockAudio();
            clearMatch();
            const face = matched ? faceFor(rating) : level;
            this.play({ kind: "cpu", level: face, game: this.settings.rack, race: this.settings.race, clock: this.settings.shotClock, ...(matched ? { rated: rating } : {}) }, [this.myName(), CPU_NAMES[face]], undefined, bet);
          },
        },
        { label: "Watch two play", desc: "Pick two of the computer players and watch them play each other.", run: () => this.showWatch() },
      ],
      selected: focus,
    });
  }

  /** Watching: two computer players, one against the other. */
  private showWatch(): void {
    const pick: [Level, Level] = ["hard", "expert"];
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Watch two play",
      back: () => this.showCpu(6),
      items: [
        this.rackRow(() => undefined),
        ...([0, 1] as const).map(seat => ({
          kind: "option" as const, label: seat === 0 ? "Breaking" : "Against", value: pick[seat],
          options: LEVELS.map(l => ({ value: l, label: `${CPU_NAMES[l]} · ${LEVEL_NAMES[l]}` })),
          desc: (v: string) => LEVEL_TEXT[v as Level],
          change: (v: string) => { pick[seat] = v as Level; },
        })),
        {
          label: "Start watching", desc: "Sit back: F runs it at double speed, Esc to stop.",
          run: () => {
            unlockAudio();
            clearMatch();
            this.firstBreak = 0;
            const names: [string, string] = pick[0] === pick[1] ? [CPU_NAMES[pick[0]], `${CPU_NAMES[pick[1]]} 2`] : [CPU_NAMES[pick[0]], CPU_NAMES[pick[1]]];
            this.play({ kind: "local", game: this.settings.rack, watch: [...pick] }, names);
          },
        },
      ],
      selected: 3,
    });
  }

  /** The cut trainer: the session's bands, the shot it's on, the pots so far, and the layout up. */
  private cuts: { bands: number[]; i: number; rec: CutRecord; layout: CutLayout | null } | null = null;

  /** The cut trainer's next layout, as a match: the cue ball and the 1, nothing to break. */
  private cutMatch(): Match {
    const c = this.cuts!;
    const l = cutLayout(c.bands[c.i]);
    c.layout = l;
    const balls = [newBall(0, l.cue.x, l.cue.y), newBall(1, l.obj.x, l.obj.y)];
    return { balls, rules: { ...newRules(0, "practice"), breakShot: false, ballInHand: "none" }, shots: 0 };
  }

  /** A cut played: in the lit pocket or not, then the next one, or the results after twenty. */
  private cutShot(): void {
    const c = this.cuts!, l = c.layout!;
    const where = this.game.match.balls.find(b => b.n === 1)?.pocket ?? null;
    const made = where === l.pocket;
    c.rec = countCut(c.rec, l.band, made);
    c.i++;
    this.game.fixedPocket = null;
    if (made) { sfxCoins(); this.mission([{ kind: "cut" }]); }
    const tip = !made && where === null ? this.missTip(l.pocket) : null;
    this.say(made ? "In!" : where !== null ? "In, but not the pocket lit" : tip ? `Missed. ${tip}` : "Missed");
    const game = this.game.match;
    window.setTimeout(() => {
      if (this.game.match !== game || this.hud.hidden || this.cuts !== c) return;
      if (c.i >= CUT_SHOTS) { this.cutsOver(); return; }
      this.game.start(this.cutMatch(), this.seats());
      this.game.fixedPocket = c.layout!.pocket;
      this.updateHud();
    }, tip ? 2200 : 1100);
  }

  /** Why the last shot's pot missed (`missNote`), or null when there's nothing useful to say. */
  private missTip(pocket: number | null): string | null {
    const s = this.game.lastStrike;
    return s ? missNote(s.balls, s.aim, s.power, s.spin.x, s.spin.y, pocket)?.text ?? null : null;
  }

  /** The bank trainer: the shot it's on, how many went in, the layout up. */
  private banks: { i: number; made: number; layout: BankLayout | null } | null = null;

  private bankMatch(): Match {
    const l = bankLayout();
    this.banks!.layout = l;
    return { balls: [newBall(0, l.cue.x, l.cue.y), newBall(1, l.obj.x, l.obj.y)], rules: { ...newRules(0, "practice"), breakShot: false, ballInHand: "none" }, shots: 0 };
  }

  /** A bank played: in the lit pocket off a cushion, or not; then the next, or the score after ten. */
  private bankShot(): void {
    const k = this.banks!, l = k.layout!;
    const where = this.game.match.balls.find(b => b.n === 1)?.pocket ?? null;
    const made = where === l.pocket;
    if (made) { k.made++; sfxCoins(); }
    k.i++;
    this.game.fixedPocket = null;
    this.say(made ? `In! ${k.made} of ${k.i}` : where !== null ? "In, but not the pocket lit" : "Missed");
    const game = this.game.match;
    window.setTimeout(() => {
      if (this.game.match !== game || this.hud.hidden || this.banks !== k) return;
      if (k.i >= BANK_SHOTS) { this.banksOver(); return; }
      this.game.start(this.bankMatch(), this.seats());
      this.game.fixedPocket = k.layout!.pocket;
      this.updateHud();
    }, 1100);
  }

  private banksOver(): void {
    const k = this.banks!;
    const was = loadCareer().bankBest;
    const best = k.made > was;
    if (best) updateCareer(c => { c.bankBest = k.made; });
    this.game.interactive = false;
    this.clock.stop();
    this.note(`Bank trainer: ${k.made} of ${BANK_SHOTS}`);
    sfxResult(best);
    const mode = this.mode;
    this.showSoloOver({
      kicker: "Bank trainer", title: `${k.made} of ${BANK_SHOTS}`,
      note: best ? (was ? `New best: up from ${was}` : "Your first score to beat") : `Your best: ${was} of ${BANK_SHOTS}`,
      reason: "The trick: send the 1 at the pocket's reflection in the far cushion, as if the table went on through it.",
      again: { label: "Go again", run: () => this.play(mode, this.names) },
      back: () => this.showPractice(),
    });
  }

  /** Twenty cuts: how they went by angle, this time and over every session. */
  private cutsOver(): void {
    const c = this.cuts!;
    const all = addCuts(loadCutRecord(), c.rec);
    saveCutRecord(all);
    const made = c.rec.reduce((a, r) => a + r.made, 0);
    const allTries = all.reduce((a, r) => a + r.tries, 0), allMade = all.reduce((a, r) => a + r.made, 0);
    this.game.interactive = false;
    this.clock.stop();
    this.note(`Cut trainer: ${made} of ${CUT_SHOTS}`);
    if (made >= 18) this.awards(["cuts18"]);
    sfxResult(made >= CUT_SHOTS / 2);
    const mode = this.mode;
    this.showSoloOver({
      kicker: "Cut trainer", title: `${made} of ${CUT_SHOTS}`,
      note: `Every session: ${allMade} of ${allTries} (${Math.round((allMade / allTries) * 100)}%)`,
      extra: cutChart(c.rec, all),
      again: { label: "Go again", run: () => this.play(mode, this.names) },
      back: () => this.showPractice(),
    });
  }

  /** Killer in progress: the players, their lives, whose shot; and the order they went out. */
  private killer: Killer | null = null;
  private killerOut: number[] = [];
  private killerNames: string[] = ["Player 1", "Player 2", "Player 3"];

  /** Killer: how many, and who. */
  private showKiller(count = this.killerNames.length): void {
    const names = this.killerNames;
    while (names.length < count) names.push(`Player ${names.length + 1}`);
    names.length = count;
    const clean = (s: string, i: number) => s.trim().slice(0, 16) || `Player ${i + 1}`;
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Killer", back: () => this.showLocal("Killer"),
      items: [
        {
          kind: "option", label: "Players", value: String(count),
          options: Array.from({ length: KILLER_MAX - KILLER_MIN + 1 }, (_, i) => ({ value: String(i + KILLER_MIN), label: String(i + KILLER_MIN) })),
          desc: `Everyone starts with ${KILLER_LIVES} lives. Pass the device round after every shot.`,
          change: v => this.showKiller(Number(v)),
        },
        ...names.map((n, i) => ({
          kind: "input" as const, label: `Player ${i + 1}`, value: n,
          desc: i === 0 ? "Breaks first." : "", change: (v: string) => { names[i] = v; },
        })),
        {
          label: "Start killer",
          desc: "One shot each, in turn. Pot a ball and you're safe; miss or foul and you lose a life. The table's racked again when it's cleared.",
          run: () => { unlockAudio(); clearMatch(); this.playKiller(names.map(clean)); },
        },
      ],
      selected: count + 1,
    });
  }

  private playKiller(players: string[]): void {
    this.killerNames = [...players];
    this.killer = newKiller(players);
    this.killerOut = [];
    this.play({ kind: "practice", killer: true }, [players[0], ""]);
  }

  /** A killer shot: a life or not, the next player up, the table again if it's cleared. */
  private killerTurn(out: Outcome): void {
    const k = this.killer!;
    const name = k.players[k.turn];
    const potted = this.game.potted.some(n => n !== 0);
    const r = killerShot(k, potted, !!out.foul);
    this.killer = r.next;
    if (r.out) this.killerOut.push(k.turn);
    const lives = r.next.lives[k.turn];
    const won = winnerOf(r.next);
    if (won !== null) { this.killerOver(won); return; }
    const next = r.next.players[r.next.turn];
    this.names = [next, ""];
    this.say(r.out ? `${name} is out! ${next}'s shot` : r.lost ? `${out.foul ? `${out.foul}: ` : ""}${name} loses a life (${lives} left) · ${next}'s shot` : `Safe! ${next}'s shot`);
    if (r.lost) buzzFoul();
    // a cleared table goes back in the rack for the next player's break
    if (out.state.winner === 0) {
      const game = this.game.match;
      window.setTimeout(() => {
        if (this.game.match !== game || this.hud.hidden || !this.killer) return;
        this.game.start(newMatch(0, Math.random, "practice"), this.seats());
        this.updateHud();
        this.say(`Racked again: ${this.names[0]} breaks`);
      }, 1300);
    }
    this.updateHud();
    this.paintStake();
  }

  /** The last one standing. */
  private killerOver(winner: number): void {
    const k = this.killer!;
    this.game.interactive = false;
    this.clock.stop();
    sfxResult(true);
    const order = [winner, ...[...this.killerOut].reverse()];
    const nth = ["1st", "2nd", "3rd", "4th", "5th", "6th"];
    const name = k.players[winner];
    this.note(`Killer: ${name} wins`);
    const players = k.players;
    window.setTimeout(() => this.showBanner(`${name} wins!`, true), 400);
    window.setTimeout(() => {
      if (this.killer !== k) return;
      this.showSoloOver({
        kicker: "Killer", title: `${name} wins!`,
        note: `${"♥".repeat(k.lives[winner])} left`,
        reason: order.map((p, i) => `${nth[i]} ${players[p]}`).join(" · "),
        again: { label: "Play again", run: () => this.playKiller(players) },
        back: () => this.showKiller(players.length),
      });
    }, 2200);
  }

  /** 3-ball: the game in progress (null in anything else). */
  private get three(): (ThreeBall & { player: number }) | null {
    return this.mode.kind === "practice" ? this.mode.three ?? null : null;
  }

  /** A game played for a score (time attack, 3-ball): no shots back, no moving balls, not kept. */
  private get scored(): boolean {
    return !!this.ta || this.noHint;
  }

  /** Games where the computer doesn't line up shots for you. */
  private get noHint(): boolean {
    return !!this.three || !!this.cuts || !!this.killer || !!this.banks;
  }

  /** 3-ball: how many play and who, then the first rack. */
  private showThree(count = Math.max(1, this.threeNames.length), back: () => void = () => this.showPractice()): void {
    const names = this.threeNames;
    while (names.length < count) names.push(`Player ${names.length + 1}`);
    names.length = count;
    // on your own it's you; with others, "You" would be anyone
    const me = this.myName();
    if (count === 1) names[0] = me;
    else if (names[0] === "You") names[0] = "Player 1";
    const best = loadCareer().threeBest;
    const clean = (s: string, i: number) => s.trim().slice(0, 16) || (count === 1 ? this.myName() : `Player ${i + 1}`);
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "3-ball", back,
      badge: best ? document.createTextNode(`Best ${best}`) : undefined,
      items: [
        {
          kind: "option", label: "Players", value: String(count),
          options: Array.from({ length: THREE_PLAYERS }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "Just me" : String(i + 1) })),
          desc: v => (v === "1" ? "On your own: a score to beat." : "Pass the device round: each breaks a rack of their own, in turn."),
          change: v => this.showThree(Number(v), back),
        },
        ...(count > 1 ? names.map((n, i) => ({
          kind: "input" as const, label: `Player ${i + 1}`, value: n,
          desc: i === 0 ? "Breaks first." : "", change: (v: string) => { names[i] = v; },
        })) : []),
        {
          label: "Start 3-ball",
          desc: "Three balls to clear, scored like golf: every shot is a stroke, a foul (a scratch, or missing everything) costs one more, and the fewest strokes wins.",
          run: () => { unlockAudio(); clearMatch(); this.playThree(newThreeBall(names.map(clean))); },
        },
      ],
      selected: count > 1 ? count + 1 : 1,
    });
  }

  /** The names last used for 3-ball (just you, to begin with). */
  private threeNames: string[] = [];

  /** The next player's rack. */
  private playThree(t: ThreeBall): void {
    const i = upNext(t);
    if (i === null) return;
    this.play({ kind: "practice", three: { ...t, player: i } }, [t.players[i], ""]);
  }

  /** A 3-ball rack cleared: the score in, then the next player or the final table. */
  private threeDone(t: ThreeBall & { player: number }): void {
    const strokes = strokesOf(this.stats[0].shots, this.stats[0].fouls);
    const plain: ThreeBall = score({ players: t.players, scores: t.scores }, t.player, strokes);
    const game = this.game.match;
    const later = (ms: number, f: () => void) => window.setTimeout(() => { if (this.game.match === game && !this.hud.hidden) f(); }, ms);
    const name = t.players[t.player];
    const s = (n: number) => `${n} stroke${n === 1 ? "" : "s"}`;
    const table = standings(plain).map(e => `${e.place}. ${e.name} ${e.strokes}`).join(" · ");
    const back = () => this.showThree(t.players.length);
    const again = { label: "Play again", run: () => this.playThree(newThreeBall(t.players)) };
    this.note(`3-ball: ${name} in ${s(strokes)}`);
    if (strokes <= 2 && t.players.length === 1) this.awards(["hole-in-one"]);
    later(500, () => this.showBanner("Cleared!", true));
    const next = upNext(plain);
    // on your own: a score to beat
    if (t.players.length === 1) {
      const was = loadCareer().threeBest;
      const best = !was || strokes < was;
      if (best) updateCareer(c => { c.threeBest = strokes; });
      sfxResult(best);
      later(2300, () => this.showSoloOver({
        kicker: "3-ball", title: s(strokes),
        note: best ? (was ? `New best: down from ${was}` : "Your first score to beat") : `Your best: ${was}`,
        reason: strokes === 2 ? "A hole in one: all three off the break and the next shot!" : undefined,
        again, back,
        share: best ? `I cleared 3-ball in ${s(strokes)} in Pocket Stars. Beat that!` : undefined,
      }));
      return;
    }
    sfxResult(true);
    if (next !== null) {
      later(2300, () => this.showSoloOver({
        kicker: `3-ball · ${name}`, title: s(strokes), note: table,
        reason: `${t.players[next]} is next: pass the device.`,
        again: { label: `${t.players[next]}'s rack`, run: () => this.playThree(plain) }, back,
      }));
      return;
    }
    const top = leaders(plain);
    later(2300, () => this.showSoloOver({
      kicker: "3-ball · the final table",
      title: top.length === 1 ? `${top[0]} wins!` : `A tie: ${top.join(" and ")}`,
      note: table, again, back,
    }));
  }

  /** Is the shot preview drawn in this game? (Plain practice only, when it's switched on.) */
  private previewOn(mode: Mode = this.mode): boolean {
    return this.settings.preview && mode.kind === "practice" && !this.scored;
  }

  /** The shot preview on or off (practice). */
  private togglePreview(): void {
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
    sfxTap();
  }

  private showLocal(focus?: string): void {
    const names: [string, string] = [this.myName() === "You" ? "Player 1" : this.myName(), "Player 2"];
    const clean = (s: string, d: string) => s.trim().slice(0, 16) || d;
    const items: MenuItem[] = [
        this.rackRow(() => undefined),
        { kind: "input", label: "Player 1", value: names[0], desc: "Breaks first.", change: v => { names[0] = v; } },
        { kind: "input", label: "Player 2", value: names[1], change: v => { names[1] = v; } },
        this.raceRow(),
        this.clockRow(),
        {
          label: "Start game", desc: "Take turns on this device.",
          run: () => { unlockAudio(); clearMatch(); this.play({ kind: "local", game: this.settings.rack, race: this.settings.race, clock: this.settings.shotClock }, [clean(names[0], "Player 1"), clean(names[1], "Player 2")]); },
        },
        { label: "Party cup", desc: "Four players, knocked out two at a time: two semifinals, then the final.", run: () => this.showParty() },
        { label: "Killer", desc: "Two to six players, three lives each, one shot a turn: pot a ball or lose a life. The last one left wins.", run: () => this.showKiller() },
        { label: "3-ball", desc: "Up to four players, each clearing three balls in as few strokes as they can: the fewest wins.", run: () => this.showThree(Math.max(2, this.threeNames.length), () => this.showLocal("3-ball")) },
    ];
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Two players",
      back: () => this.showMenu("Two players"),
      items,
      selected: rowOf(items, focus) ?? 5,
    });
  }

  /** The party cup: four names, the game and the match length, then the first semifinal. */
  private showParty(): void {
    const names = ["Player 1", "Player 2", "Player 3", "Player 4"];
    const clean = (s: string, i: number) => s.trim().slice(0, 16) || `Player ${i + 1}`;
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Party cup",
      back: () => this.showLocal("Party cup"),
      items: [
        ...names.map((n, i) => ({
          kind: "input" as const, label: `Player ${i + 1}`, value: n,
          desc: i < 2 ? "Players 1 and 2 meet in the first semifinal." : "Players 3 and 4 meet in the second; the winners play the final.",
          change: (v: string) => { names[i] = v; },
        })),
        this.rackRow(() => undefined),
        this.raceRow(),
        {
          label: "Start the party cup", desc: "Pass the device round: each match is two players taking turns.",
          run: () => { unlockAudio(); clearMatch(); this.playParty(newParty(names.map(clean))); },
        },
      ],
      selected: 6,
    });
  }

  /** The party cup's next match. */
  private playParty(p: Party): void {
    const i = nextMatch(p);
    const pair = i === null ? null : pairing(p, i);
    if (i === null || !pair) return;
    this.play({ kind: "local", game: this.settings.rack, race: this.settings.race, clock: this.settings.shotClock, party: { ...p, match: i } },
      [p.players[pair[0]], p.players[pair[1]]]);
  }

  /**
   * Cloth and cue: the table behind the menu changes as you flick through them, ones you don't
   * have yet too (with their price, or the stars they need). A third row buys what you're trying.
   */
  private showLook(pick = { cloth: this.settings.cloth, cue: this.settings.cue, room: this.settings.room }, row = 0): void {
    const stars = loadStars().reduce((a, b) => a + b, 0);
    const have = balance();
    const cloth = clothOf(pick.cloth), cue = cueOf(pick.cue), room = roomOf(pick.room);
    const label = (it: Cloth | Cue | RoomItem, kind: "cloth" | "cue" | "room") => (owns(kind, it, stars) ? it.name : it.stars !== undefined ? `${it.name} · ★${it.stars}` : `${it.name} · ${money(it.price!)}`);
    const about = (it: Cloth | Cue | RoomItem, kind: "cloth" | "cue" | "room", what: string) => {
      if (owns(kind, it, stars)) return what;
      if (it.stars !== undefined) return `Won with ${it.stars} challenge stars: you have ${stars}.`;
      return have >= it.price! ? `${money(it.price!)} from your ${money(have)}. Buy it with the row below.` : `${money(it.price!)}: you have ${money(have)}. Win games against the computer to earn more.`;
    };
    this.applyLook(pick.cloth, pick.cue, pick.room);
    // the first thing being tried on that isn't yours, to buy
    const want = !owns("cloth", cloth, stars) ? { kind: "cloth" as const, it: cloth as Cloth | Cue | RoomItem }
      : !owns("cue", cue, stars) ? { kind: "cue" as const, it: cue as Cloth | Cue | RoomItem }
      : !owns("room", room, stars) ? { kind: "room" as const, it: room as Cloth | Cue | RoomItem } : null;
    const leave = () => { this.applyLook(); this.showMenu("Table and cue"); };
    const keep = () => {
      // only what's yours is kept
      const patch: Partial<Settings> = {};
      if (owns("cloth", cloth, stars)) patch.cloth = cloth.id;
      if (owns("cue", cue, stars)) patch.cue = cue.id;
      if (owns("room", room, stars)) patch.room = room.id;
      this.save(patch);
      leave();
    };
    const items: MenuItem[] = [
      {
        kind: "option", label: "Cloth", value: cloth.id,
        options: CLOTHS.map(c => ({ value: c.id, label: label(c, "cloth") })),
        desc: v => about(clothOf(v), "cloth", "The colour of the table's cloth."),
        change: v => this.showLook({ ...pick, cloth: v }, 0),
      },
      {
        kind: "option", label: "Cue", value: cue.id,
        options: CUES.map(c => ({ value: c.id, label: label(c, "cue") })),
        desc: v => about(cueOf(v), "cue", "Your cue, for every game."),
        change: v => this.showLook({ ...pick, cue: v }, 1),
      },
      {
        kind: "option", label: "Room", value: room.id,
        options: ROOMS.map(r => ({ value: r.id, label: label(r, "room") })),
        desc: v => about(roomOf(v), "room", roomOf(v).text),
        change: v => this.showLook({ ...pick, room: v }, 2),
      },
    ];
    if (want && want.it.price !== undefined) {
      const price = want.it.price;
      items.push({
        label: `Buy ${want.it.name} · ${money(price)}`, disabled: have < price,
        desc: have < price ? `You need ${money(price - have)} more.` : `${money(price)} from your ${money(have)}. It's yours for good.`,
        run: () => {
          if (!spend(price)) return;
          addOwned(want.kind, want.it.id);
          sfxCoins();
          this.save({ [want.kind]: want.it.id });
          this.showLook(pick, 3);
        },
      });
    }
    items.push({ label: "Done", desc: want ? "Keeps what's yours; the rest goes back." : undefined, run: keep });
    this.menu.show({
      kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Table and cue",
      badge: this.purse(have),
      back: keep,
      items, selected: Math.min(row, items.length - 1),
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
        {
          kind: "option", label: "Camera", value: this.settings.camera,
          options: [{ value: "top", label: "From above" }, { value: "player", label: "Player" }],
          desc: "Look down on the whole table, or along the cue. C switches during play.",
          change: v => this.save({ camera: v as Settings["camera"] }),
        },
        {
          kind: "option", label: "Aiming lines", value: this.settings.guide,
          options: [{ value: "long", label: "Long" }, { value: "short", label: "Short" }, { value: "basic", label: "Basic" }],
          desc: v => (v === "basic" ? "Only the line to the ball you'll hit: where it goes after is up to you." : "How far the lines show where the balls will go."),
          change: v => this.save({ guide: v as Settings["guide"] }),
        },
        { label: "Settings and help", desc: "Sound, vibration, the power bar, graphics, and how to play.", run: () => this.showSettings(() => this.showPause("Settings and help")) },
        ...(this.mode.kind === "practice" && !this.scored ? [{
          label: `Shot preview: ${this.settings.preview ? "on" : "off"}`,
          desc: "Draw where the shot will really go, the spin and the power as they're set, off cushions and all (P). Practice only.",
          run: () => { this.togglePreview(); this.showPause(`Shot preview: ${this.settings.preview ? "on" : "off"}`); },
        }, {
          label: "Take a shot back", desc: this.game.canUndo ? "Put the table back as it was before your last shot (Z)." : "No shot to take back yet.",
          run: () => { if (this.game.canUndo) { this.menu.hide(); this.undo(); } },
        }, {
          label: "Share this table", desc: "A link that sets these balls up just so, for a friend to try (or you, later). Move them first with M.",
          run: () => { this.menu.hide(); this.shareTable(); },
        }] : []),
        ...(this.noHint ? [] : this.mode.kind === "challenge" ? [{
          label: "Restart challenge", desc: "Set the balls up again and start over.",
          run: () => { const m = this.mode; this.play(m, this.names); },
        }] : [{
          label: this.ta ? "Start again" : this.mode.kind === "practice" ? "Rack again" : "New rack",
          desc: this.bet > 0
            ? `Throw this game away and start again from the break. Your ${money(this.bet)} bet is lost.`
            : "Throw this game away and start again from the break.",
          run: () => this.confirmNewRack(),
        }]),
        this.mode.kind === "challenge"
          ? { label: "Back to challenges", desc: "Leave this try.", run: () => { const m = this.mode as { id: number; daily?: string }; this.game.stop(); this.showChallenges(m.daily ? -1 : m.id); } }
          : { label: "Quit to main menu", desc: this.scored ? "Leave this game: it isn't kept." : "Your game is saved: you can continue it later.", run: () => { this.game.finishNow(); this.showMenu(); } },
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
      : this.mode.kind === "practice" ? "The balls go back in the rack for a fresh break."
      : `${this.names[0]} and ${this.names[1]}'s game will be thrown away.`;
    const next = bet > 0 ? (again ? ` The new rack takes another ${money(again)} bet from your ${money(balance())}.` : " You can't cover the same bet again, so the new rack has no bet.") : "";
    const back = () => this.showPause("New rack");
    this.menu.show({
      kicker: TITLE, title: this.mode.kind === "practice" ? "Rack again?" : "New rack?", head: "Start again", dim: true, back,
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
      items: [
        ...HELP.map(([label, desc]) => ({ label, desc, run: () => undefined })),
        {
          kind: "option", label: "First-game tips", value: this.settings.coached ? "off" : "on",
          options: [{ value: "on", label: "Next game" }, { value: "off", label: "Off" }],
          desc: "Three short tips, beside the controls, on aiming, power and spin.",
          change: v => { this.save({ coached: v === "off" }); if (v === "on" && !this.hud.hidden) this.startCoach(true); },
        },
        { label: "Done", run: back },
      ],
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

  private showCallout(text: string, level: number): void {
    this.shout.textContent = text;
    this.shout.className = `callout l${level}`;
    void this.shout.offsetWidth; // restart the animation
    this.shout.classList.add("show");
    sfxCallout(level);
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
    // (the message ends with who won, which the screen shows anyway)
    const name = this.names[winner].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const reason = out.message.replace(new RegExp(`\\s*(${name}|You) wins?!?$`), "").replace(/\.$/, "");
    const stats = cpu ? loadStats()[(this.mode as { level: Level }).level] : null;
    const bet = this.lastBet;
    const won = cpu && winner === 0;
    const record = stats ? `You've won ${stats.won} of ${stats.played} against ${this.names[1]}` : "";
    const m = this.mode;
    const cup = m.kind === "cpu" && m.cup !== undefined ? m.cup : null;
    const masters = m.kind === "cpu" && !!m.masters;
    const rounds = roundsOf(masters);
    const cupNote = cup === null ? "" : won
      ? (cup === 2 ? `Champion! You won ${masters ? "the Masters" : "the cup"} and ${money(this.cupPrize)}` : `Through to the ${rounds[cup + 1].name.toLowerCase()} · +${money(this.cupPrize)}`)
      : `Out in the ${rounds[cup].name.toLowerCase()}`;
    // the party cup: who goes through, and the next match (or the champion)
    const pt = m.kind === "local" && m.party ? m.party : null;
    const after = pt ? decide(pt, pt.match, winner) : null;
    const nextUp = after ? nextMatch(after) : null;
    const pairUp = after && nextUp !== null ? pairing(after, nextUp) : null;
    const partyNote = !after ? "" : champion(after) !== null ? `${this.names[winner]} wins the party cup!`
      : `${this.names[winner]} goes through to the final`;
    const news = this.leagueNews;
    const mv = this.ratingMove;
    const rated = m.kind === "cpu" && m.rated && mv ? `Your rating: ${mv.to} (${mv.to >= mv.from ? "+" : "−"}${Math.abs(mv.to - mv.from)})` : "";
    const note = news?.note || cupNote || partyNote || (bet > 0 ? (won ? `You won ${money(bet * PAYOUT)}` : `You lost your ${money(bet)} bet`) : rated || record);
    const again = bet > 0 && balance() >= bet ? bet : 0;
    this.hud.hidden = true;
    const card = (seat: Seat) => h("div", { class: `res-card${seat === winner ? " won" : ""}${seat === 1 ? " right" : ""}` },
      h("div", { class: "res-label" }, seat === winner ? "Winner" : ""),
      h("div", { class: "res-face" }, this.avatarFor(seat)),
      h("div", { class: "res-name" }, this.names[seat]),
      this.statsRow(seat));
    const potIn = bet > 0
      ? [svg(moneyIcon(44)), h("span", {}, money(won ? bet * PAYOUT : bet).slice(1))]
      : cup !== null && won ? [h("span", { class: "res-trophy" }, cup === 2 ? "🏆" : ""), h("span", {}, `+${money(this.cupPrize)}`)]
      : pt && champion(after!) !== null ? [h("span", { class: "res-trophy" }, "🏆"), h("span", {}, "Party cup")]
      : news?.prize ? [h("span", { class: "res-trophy" }, news.place === 1 ? "🏆" : ""), h("span", {}, `+${money(news.prize)}`)]
      : [h("img", { src: ballImage(8), alt: "", draggable: "false" }), h("span", {}, cup !== null ? rounds[cup].name : news ? "League" : pt ? PARTY_ROUNDS[pt.match] : cpu ? (m.kind === "cpu" && m.rated ? "Matched" : "Friendly") : "VS")];
    const go = (f: () => void) => () => { sfxTap(); this.hideResults(); f(); };
    const next = cup === null ? null : won && cup < 2 ? cup + 1 : 0;
    const playAgain = news
      ? h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(() => this.showLeague()) }, news.done ? "The final table" : "The league table")
      : after
      ? h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(() => this.playParty(pairUp ? after : newParty(after.players))) },
        pairUp ? `${PARTY_ROUNDS[nextUp!]} · ${after.players[pairUp[0]]} vs ${after.players[pairUp[1]]}` : "New party cup")
      : next !== null
      ? h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(() => this.playCup(next, masters)) },
        won && cup! < 2 ? `${rounds[next].name} · vs ${CPU_NAMES[rounds[next].level]}` : masters ? "Play the Masters again" : "Play the cup again")
      : h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(() => this.playAgain(again)) },
        again ? `Play again · ${money(again)}` : "Play again");
    const buttons: HTMLElement[] = [
      h("button", { class: "ui-square res-back", type: "button", "aria-label": "Main menu", title: "Main menu (Esc)", onclick: go(() => this.showMenu()) }, icon("back", 26)),
      playAgain,
    ];
    if (this.reel.length > 1) buttons.push(h("button", { class: "ui-square res-reel", type: "button", "aria-label": "Watch the game again", title: "Watch the game again", onclick: () => { sfxTap(); this.watchReel(0); } }, icon("replay", 24)));
    if (cpu && cup === null && !news) buttons.push(h("button", { class: "ui-btn res-change", type: "button", onclick: go(() => this.showCpu()) }, "Change opponent"));
    this.results.replaceChildren(
      bet > 0 ? h("div", { class: "res-wallet" }, this.purse()) : "",
      h("div", { class: "res-stage" },
        card(0),
        h("div", { class: "res-mid" },
          this.raceOf() > 1 ? h("div", { class: "res-vs res-frames" }, `${this.frames[0]}–${this.frames[1]}`) : h("div", { class: "res-vs" }, "VS"),
          h("div", { class: `res-pot${bet > 0 || (cup !== null && won) ? (won ? " money" : " lost") : ""}` }, ...potIn),
          note ? h("div", { class: "res-note" }, note) : "",
          news ? h("div", { class: "res-reason" }, news.reason) : reason ? h("div", { class: "res-reason" }, reason) : "",
          cpu ? this.xpRow() : ""),
        card(1)),
      h("div", { class: "res-actions" }, ...buttons));
    this.results.hidden = false;
    this.resultKeys(buttons, playAgain);
  }

  /** Your level, how far through it, and the XP this game brought. */
  private xpRow(): HTMLElement {
    const l = levelOf(loadXp());
    return h("div", { class: "res-xp", title: `${l.into} of ${l.need} XP to level ${l.level + 1}` },
      h("span", {}, `Level ${l.level}`),
      h("em", {}, this.xpGame ? `+${this.xpGame} XP` : titleOf(l.level)),
      h("div", { class: "res-bar" }, h("i", { style: `--k:${(l.into / l.need).toFixed(3)}` })));
  }

  /** A player's numbers for the game just played, under their name on the results. */
  private statsRow(seat: Seat): HTMLElement {
    const s = this.stats[seat];
    const cell = (value: string, label: string) => h("div", {}, h("strong", {}, value), h("span", {}, label));
    return h("div", { class: "res-stats", title: `${s.shots} shot${s.shots === 1 ? "" : "s"}, ${s.fouls} foul${s.fouls === 1 ? "" : "s"}` },
      cell(String(s.potted), "Potted"), cell(String(s.best), "Best run"), cell(`${potRate(s)}%`, "Pot rate"));
  }

  /** Enter takes the main button, Escape the first (back), the arrows move between them. */
  private resultKeys(buttons: HTMLElement[], main: HTMLElement): void {
    main.focus({ preventScroll: true });
    this.resultsKeys = e => {
      if (this.results.hidden) return;
      const i = buttons.indexOf(document.activeElement as HTMLElement);
      if (e.key === "Escape" || e.key === "Backspace") (buttons[0] as HTMLButtonElement).click();
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const n = (Math.max(0, i) + (e.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length;
        buttons[n].focus();
        sfxMove();
      } else if (e.key === "Enter" || e.key === " ") (i >= 0 ? buttons[i] : main).click();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", this.resultsKeys, { capture: true });
  }

  /** The end of practice or a challenge: what you did, the stars, what next. */
  private showSoloOver(o: {
    kicker: string; title: string; stars?: number; note: string; reason?: string; /** A chart or the like, under the note. */ extra?: HTMLElement;
    again: { label: string; run: () => void }; other?: { label: string; run: () => void }; back?: () => void;
    /** A line to share (the share sheet, or copied), for a result worth showing off. */
    share?: string;
  }): void {
    this.hud.hidden = true;
    const go = (f: () => void) => () => { sfxTap(); this.hideResults(); f(); };
    const main = h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(o.again.run) }, o.again.label);
    const buttons: HTMLElement[] = [
      h("button", { class: "ui-square res-back", type: "button", "aria-label": "Back", title: "Back (Esc)", onclick: go(o.back ?? (() => this.showMenu())) }, icon("back", 26)),
      main,
    ];
    if (o.other) buttons.push(h("button", { class: "ui-btn res-change", type: "button", onclick: go(o.other.run) }, o.other.label));
    if (o.share) {
      const text = o.share;
      const btn: HTMLButtonElement = h("button", { class: "ui-square res-share", type: "button", "aria-label": "Share", title: "Share" }, icon("share", 24));
      btn.onclick = () => {
        sfxTap();
        const done = () => { btn.replaceChildren(icon("check", 24)); btn.title = "Copied: paste it anywhere"; btn.setAttribute("aria-label", btn.title); };
        const url = location.origin + location.pathname;
        if (typeof navigator.share === "function") navigator.share({ text, url }).catch(() => undefined);
        else navigator.clipboard?.writeText(`${text}\n${url}`).then(done, () => undefined);
      };
      buttons.push(btn);
    }
    const stars = o.stars === undefined ? "" : h("div", { class: "res-stars", "aria-label": `${o.stars} of 3 stars` },
      ...[0, 1, 2].map(i => h("span", { class: `res-star${i < o.stars! ? " on" : ""}`, style: `--i:${i}` }, icon("star", 64))));
    this.results.replaceChildren(
      h("div", { class: "res-solo" },
        h("div", { class: "res-kicker" }, o.kicker),
        h("div", { class: "res-title" }, o.title),
        stars,
        h("div", { class: "res-note" }, o.note),
        o.extra ?? "",
        o.reason ? h("div", { class: "res-reason" }, o.reason) : "",
        this.xpRow()),
      h("div", { class: "res-actions" }, ...buttons));
    this.results.hidden = false;
    this.resultKeys(buttons, main);
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (this.menu.open) return; // the menu handles its own keys
    if (down && !this.showEl.hidden && (e.key === "Escape" || e.key === "Backspace")) { if (this.clipBack) this.clipBack(); else if (this.showEl.querySelector(".showcase-back")) this.showEl.querySelector<HTMLButtonElement>(".showcase-back")!.click(); else if (this.reelOn) this.stopReel(); else this.game.endShowcase(); return; }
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
