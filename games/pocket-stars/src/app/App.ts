import { PLATFORM, account, forgetActivity, myLook, recordActivity } from "@joanagame/shared";
import type { Level } from "../core/ai";
import { newMatch, type Match } from "../core/match";
import { other, type Outcome, type Seat } from "../core/rules";
import { Game, type Seats } from "../game/Game";
import { ballImage, clothSwatch, cueImage, cueSwatch, drawRoller, drawSpin, faceImage } from "../game/three/hud3d";
import { setSound, sfxResult, sfxTap, unlockAudio } from "../ui/audio";
import { CPU_NAMES, playerAvatar } from "../ui/avatars";
import { h, icon, svg } from "../ui/dom";
import { PlayClock, launcherUrl } from "./platform";
import {
  CLOTHS, CUES, addResult, clearMatch, clothOf, cueOf, loadMatch, loadSettings, loadStats, saveMatch, saveSettings,
  type Mode, type SavedMatch, type Settings,
} from "./store";

const GAME_ID = "pocket-stars";
const LEVELS: Level[] = ["easy", "normal", "hard"];
const LEVEL_NAMES: Record<Level, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };

/** The whole game screen: the table canvas, the HUD around it, and the menus over it. */
export class App {
  readonly game: Game;
  private settings: Settings = loadSettings();
  private mode: Mode = { kind: "cpu", level: "normal" };
  private names: [string, string] = ["You", "Nova"];
  private firstBreak: Seat = 0;
  private readonly clock = new PlayClock(GAME_ID);

  private readonly hud = h("div", { class: "hud", hidden: true });
  private readonly cards: [HTMLElement, HTMLElement] = [h("div", { class: "player" }), h("div", { class: "player right" })];
  private readonly status = h("div", { class: "status", "aria-live": "polite" });
  private readonly cameraBtn = h("button", { class: "icon-btn", type: "button" });
  /** The balls the shot in play has potted, popping in as they drop. */
  private readonly potBox = h("div", { class: "pot-box", hidden: true, "aria-label": "Potted this shot" });
  private potShown: number[] = [];
  private readonly toast = h("div", { class: "toast", role: "status" });
  private readonly overlay = h("div", { class: "overlay", hidden: true });
  private readonly power = h("div", { class: "power", "aria-label": "Power: pull down and let go to shoot" });
  /** The cue in the power bar: a picture of the 3D cue that slides down as you pull. */
  private readonly powerCue = h("img", { class: "power-cue", alt: "", draggable: "false" });
  private readonly fine = h("div", { class: "fine", "aria-label": "Fine aim: drag up or down" });
  private readonly roller = h("canvas", { class: "fine-roller" });
  private readonly spinBtn = h("button", { class: "spin-btn", type: "button", "aria-label": "Cue ball spin" });
  private readonly spinPic = h("canvas", { class: "spin-pic", width: 92, height: 92 });
  private toastTimer = 0;

  constructor(private readonly root: HTMLElement) {
    setSound(this.settings.sound);
    this.game = new Game({
      update: () => this.updateHud(),
      say: text => this.say(text),
      shotDone: out => this.shotDone(out),
    });
    this.game.guideLong = this.settings.guide === "long";
    this.game.cameraMode = this.settings.camera;
    this.applyLook();
    this.buildHud();
    root.append(h("div", { class: "stage" }, this.game.canvas, h("div", { class: "vignette", "aria-hidden": "true" }), this.hud, this.toast, this.overlay));
    this.layout();
    window.addEventListener("resize", () => this.layout());
    // The power bar follows the computer's cue and the Space key too.
    const tick = () => {
      if (!this.hud.hidden) this.paintPower();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.addEventListener("keydown", e => this.onKey(e, true));
    window.addEventListener("keyup", e => this.onKey(e, false));
    window.addEventListener("pointerdown", () => unlockAudio(), { capture: true });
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

  /** Room for the HUD: the table fits in what's left. */
  private layout(): void {
    const narrow = window.innerWidth < 560;
    const short = window.innerHeight < 460;
    this.root.classList.toggle("narrow", narrow);
    this.root.classList.toggle("short", short);
    const side = narrow ? 58 : 84;
    this.game.setInset({ top: short ? 58 : 76, right: narrow ? 52 : 70, bottom: short ? 8 : 16, left: side });
  }

  // ————— HUD —————

  private buildHud(): void {
    const pause = h("button", { class: "icon-btn pause-btn", type: "button", "aria-label": "Pause", onclick: () => this.showPause() }, icon("menu"));
    this.cameraBtn.addEventListener("click", () => this.toggleCamera());
    this.paintCameraBtn();
    const top = h("div", { class: "hud-top" }, h("div", { class: "hud-btns" }, pause, this.cameraBtn), this.cards[0], h("div", { class: "centre" }, this.potBox, this.status), this.cards[1]);

    // Power: pull the handle down, let go to shoot.
    const track = h("div", { class: "power-track" }, this.powerCue);
    this.power.append(track, h("span", { class: "power-label" }, "Pull"));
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
    track.addEventListener("pointerup", () => release(true));
    track.addEventListener("pointercancel", () => release(false));

    // Fine aim: a ridged roller.
    this.fine.append(this.roller);
    let fineY = 0, fineOn = false, turn = 0;
    const paintRoller = () => {
      const k = Math.min(2, window.devicePixelRatio || 1);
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
    });
    this.fine.addEventListener("pointermove", e => {
      if (!fineOn) return;
      const dy = e.clientY - fineY;
      fineY = e.clientY;
      this.game.turnAim(dy * 0.0011);
      // the roller turns with the finger (its surface moves as far as the finger does)
      turn -= dy / ((this.fine.clientHeight || 220) / 2);
      paintRoller();
    });
    this.fine.addEventListener("pointerup", () => (fineOn = false));
    this.fine.addEventListener("pointercancel", () => (fineOn = false));

    this.spinBtn.addEventListener("click", () => this.showSpin());
    this.paintSpinBtn();
    this.hud.append(top, this.power, h("div", { class: "aim-tools" }, this.spinBtn, this.fine));
  }

  private paintPower(): void {
    const p = this.game.power;
    this.power.style.setProperty("--p", String(p));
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
    return img(this.mode.kind === "cpu" ? faceImage(this.mode.level) : faceImage("friend"));
  }

  private updateHud(): void {
    const g = this.game;
    if (!g.match || this.hud.hidden) return;
    const rules = g.match.rules;
    for (const seat of [0, 1] as Seat[]) {
      const card = this.cards[seat];
      const group = rules.groups[seat];
      const chips = h("div", { class: "rack" });
      if (group) {
        // each ball in its socket; a potted one leaves the socket empty
        for (const b of g.groupBalls(seat)) chips.append(this.chip(b.n, b.down));
        const all = g.groupBalls(seat).every(b => b.down);
        chips.append(this.chip(8, !g.ballLeft(8), !all));
      } else {
        chips.append(h("span", { class: "rack-note" }, rules.breakShot ? "Break" : "Open table"));
      }
      card.classList.toggle("active", rules.turn === seat && rules.winner === null);
      card.replaceChildren(
        h("div", { class: "avatar" }, this.avatarFor(seat)),
        h("div", { class: "pinfo" }, h("div", { class: "pname" }, this.names[seat]), chips),
      );
    }
    const name = this.names[rules.turn];
    const you = this.mode.kind === "cpu" && rules.turn === 0;
    let text = "";
    if (rules.winner !== null) text = "";
    else if (g.phase === "cpu") text = `${name} is thinking…`;
    else if (g.phase === "aim") {
      const who = you ? "Your" : `${name}'s`;
      if (rules.breakShot) text = `${who} break`;
      else if (rules.ballInHand !== "none") text = `${who} shot · ball in hand`;
      else if (g.onBlack) text = `${who} shot · on the black`;
      else text = `${who} shot`;
    }
    this.status.textContent = text;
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

  private say(text: string): void {
    this.toast.textContent = text;
    this.toast.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove("show"), 2600);
  }

  // ————— Matches —————

  private seats(): Seats {
    return { names: this.names, cpu: this.mode.kind === "cpu" ? [null, this.mode.level] : [null, null] };
  }

  private play(mode: Mode, names: [string, string], match?: Match): void {
    this.mode = mode;
    this.names = names;
    const m = match ?? newMatch(this.firstBreak);
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
    this.hud.hidden = false;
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
    this.play(saved.mode, names, match);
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
    saveMatch({ mode: this.mode, names: this.names, balls: m.balls, rules: m.rules, shots: m.shots, at: Date.now() });
  }

  private shotDone(out: Outcome): void {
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
    this.note(this.mode.kind === "cpu" ? (winner === 0 ? "You won" : `${this.names[1]} won`) : `${this.names[winner]} won`);
    sfxResult(won);
    this.firstBreak = other(this.firstBreak);
    window.setTimeout(() => this.showOver(out), 900);
  }

  // ————— Overlays —————

  private open(cls: string, ...children: (Node | string)[]): void {
    this.overlay.className = `overlay ${cls}`;
    this.overlay.replaceChildren(...children);
    this.overlay.hidden = false;
  }

  private btn(label: string, onclick: () => void, cls = "btn"): HTMLButtonElement {
    return h("button", { class: cls, type: "button", onclick: () => { sfxTap(); onclick(); } }, label);
  }

  /** A row of choices where one is picked. */
  private segmented<T extends string>(label: string, options: { value: T; label: string }[], value: T, onPick: (v: T) => void): HTMLElement {
    const group = h("div", { class: "seg", role: "radiogroup", "aria-label": label });
    const paint = (v: T) => group.querySelectorAll("button").forEach(b => b.setAttribute("aria-checked", String(b.dataset.v === v)));
    for (const o of options) {
      const b = h("button", { type: "button", role: "radio", "data-v": o.value, onclick: () => { sfxTap(); paint(o.value); onPick(o.value); } }, o.label);
      group.append(b);
    }
    paint(value);
    return group;
  }

  private swatches(label: string, items: readonly { id: string; name: string; pic: string }[], value: string, onPick: (id: string) => void): HTMLElement {
    const row = h("div", { class: "swatches", role: "radiogroup", "aria-label": label });
    const paint = (v: string) => row.querySelectorAll("button").forEach(b => b.setAttribute("aria-checked", String(b.dataset.v === v)));
    for (const it of items) {
      row.append(h("button", { type: "button", role: "radio", class: "swatch", "data-v": it.id, title: it.name, "aria-label": it.name, style: `background-image:url(${it.pic})`, onclick: () => { sfxTap(); paint(it.id); onPick(it.id); } }));
    }
    paint(value);
    return row;
  }

  showMenu(): void {
    this.hud.hidden = true;
    this.clock.stop();
    if (this.game.interactive) {
      this.game.stop();
      this.game.start(newMatch(0), { names: ["", ""], cpu: [null, null] }, false);
    }
    const saved = loadMatch();
    const stats = loadStats();
    let tab: "cpu" | "local" = this.mode.kind;
    let level: Level = this.settings.level;

    const cpuPanel = h("div", { class: "panel" },
      h("div", { class: "field-label" }, "Opponent"),
      this.segmented("Opponent", LEVELS.map(l => ({ value: l, label: `${CPU_NAMES[l]} · ${LEVEL_NAMES[l]}` })), level, v => {
        level = v;
        this.save({ level: v });
        record.textContent = recordText();
      }),
    );
    const recordText = () => {
      const r = stats[level];
      return r.played ? `You've won ${r.won} of ${r.played} against ${CPU_NAMES[level]}` : `${CPU_NAMES[level]} hasn't played you yet`;
    };
    const record = h("p", { class: "muted small" }, recordText());
    cpuPanel.append(record);

    const p1 = h("input", { class: "input", maxlength: 16, value: this.myName() === "You" ? "Player 1" : this.myName(), "aria-label": "Player 1 name" });
    const p2 = h("input", { class: "input", maxlength: 16, value: "Player 2", "aria-label": "Player 2 name" });
    const localPanel = h("div", { class: "panel", hidden: true },
      h("div", { class: "field-label" }, "Names"),
      h("div", { class: "names" }, p1, p2),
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
      if (saved) clearMatch();
      if (tab === "cpu") this.play({ kind: "cpu", level }, [this.myName(), CPU_NAMES[level]]);
      else {
        const clean = (s: string, d: string) => s.trim().slice(0, 16) || d;
        this.play({ kind: "local" }, [clean(p1.value, "Player 1"), clean(p2.value, "Player 2")]);
      }
    }, "btn btn-accent btn-big");

    const cont = saved
      ? h("div", { class: "continue" },
        h("div", {},
          h("div", { class: "continue-title" }, "Unfinished game"),
          h("div", { class: "muted small" }, saved.mode.kind === "cpu" ? `vs ${saved.names[1]} · ${saved.shots} shots in` : `${saved.names[0]} vs ${saved.names[1]} · ${saved.shots} shots in`)),
        this.btn("Continue", () => { unlockAudio(); this.resume(saved); }, "btn"))
      : null;

    const look = h("div", { class: "look" },
      h("div", { class: "look-row" }, h("span", { class: "field-label" }, "Cloth"),
        this.swatches("Cloth", CLOTHS.map(c => ({ id: c.id, name: c.name, pic: clothSwatch(c.cloth) })), this.settings.cloth, id => this.save({ cloth: id }))),
      h("div", { class: "look-row" }, h("span", { class: "field-label" }, "Cue"),
        this.swatches("Cue", CUES.map(c => ({ id: c.id, name: c.name, pic: cueSwatch(c) })), this.settings.cue, id => this.save({ cue: id }))),
    );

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
        h("h1", { class: "title" }, "Pocket Stars"),
        h("p", { class: "subtitle" }, "8-ball pool"),
        cont ?? "",
        tabs, cpuPanel, localPanel, play, look),
      // the table model's licence (CC BY 4.0) asks for this credit wherever it is shown
      h("p", { class: "credit" },
        "Table: ", h("a", { href: "https://sketchfab.com/3d-models/pool-table-traditional-e0b938c0c2e74eb794a49ebde2543977", target: "_blank", rel: "noopener" }, "\u201cPool Table Traditional\u201d"),
        " by fizyman, ", h("a", { href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener" }, "CC BY 4.0"), ", modified."),
    );
  }

  private showPause(): void {
    if (this.game.phase === "over") return;
    sfxTap();
    const resume = () => { this.overlay.hidden = true; this.overlay.replaceChildren(); };
    this.open("dim",
      h("div", { class: "sheet" },
        h("h2", {}, "Paused"),
        this.btn("Resume", resume, "btn btn-accent btn-big"),
        h("div", { class: "opt" }, h("span", {}, "Sound"),
          this.segmented("Sound", [{ value: "on", label: "On" }, { value: "off", label: "Off" }], this.settings.sound ? "on" : "off", v => this.save({ sound: v === "on" }))),
        h("div", { class: "opt" }, h("span", {}, "Camera"),
          this.segmented("Camera", [{ value: "top", label: "From above" }, { value: "player", label: "Player" }], this.settings.camera, v => this.save({ camera: v }))),
        h("div", { class: "opt" }, h("span", {}, "Aiming lines"),
          this.segmented("Aiming lines", [{ value: "long", label: "Long" }, { value: "short", label: "Short" }], this.settings.guide, v => this.save({ guide: v }))),
        h("div", { class: "row" },
          this.btn("How to play", () => this.showHelp(() => this.showPause())),
          this.btn("New rack", () => { clearMatch(); this.play(this.mode, this.names); })),
        this.btn("Quit to menu", () => this.showMenu(), "btn btn-ghost"),
      ));
  }

  private showHelp(back?: () => void): void {
    const close = back ?? (() => this.showMenu());
    const rows: [string, string][] = [
      ["Aim", "Drag on the table to turn the cue, or tap where you want it to point. Arrow keys and the mouse wheel work too."],
      ["Fine aim", "Drag the ridged wheel on the right for tiny turns."],
      ["Shoot", "Pull the power bar down and let go. Or hold Space and let go."],
      ["Spin", "Tap the white ball at the top right and pick where the cue hits it: low to screw back, high to follow, left or right to bend off cushions."],
      ["Ball in hand", "After a foul, drag the cue ball anywhere. For the break it goes behind the line."],
      ["The rules", "Pot one ball after the break to take that group: solids (1–7) or stripes (9–15). Clear yours, then call a pocket and sink the black. Scratching, missing, or hitting the other group first gives your opponent ball in hand. The black early, or in the wrong pocket, loses."],
    ];
    this.open(this.hud.hidden ? "menu" : "dim",
      h("div", { class: "sheet help" },
        h("h2", {}, "How to play"),
        h("dl", {}, ...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
        this.btn("Got it", close, "btn btn-accent btn-big")));
  }

  private showSpin(): void {
    if (this.game.phase !== "aim" || !this.game.humanTurn) return;
    sfxTap();
    const size = 220;
    // the cue ball in 3D, big, with the red dot where the cue will hit it
    const k = Math.min(2, window.devicePixelRatio || 1);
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
    const close = () => { this.overlay.hidden = true; this.overlay.replaceChildren(); };
    this.open("dim",
      h("div", { class: "sheet spin-sheet" },
        h("h2", {}, "Spin"),
        h("p", { class: "muted small" }, "Where the cue hits the cue ball"),
        ball,
        h("div", { class: "row" },
          this.btn("Centre", () => { this.game.setSpin(0, 0); paint(); }),
          this.btn("Done", close, "btn btn-primary"))));
    this.overlay.addEventListener("pointerdown", e => { if (e.target === this.overlay) close(); }, { once: true });
  }

  private showOver(out: Outcome): void {
    const winner = out.state.winner!;
    const cpu = this.mode.kind === "cpu";
    const title = cpu ? (winner === 0 ? "You win!" : `${this.names[1]} wins`) : `${this.names[winner]} wins!`;
    const reason = out.message.replace(/\s*\S+ wins?!?$/, "").replace(/\.$/, "");
    const stats = cpu ? loadStats()[(this.mode as { level: Level }).level] : null;
    this.open("dim",
      h("div", { class: "sheet over" },
        h("div", { class: "over-avatar" }, this.avatarFor(winner)),
        h("h2", {}, title),
        reason ? h("p", { class: "muted" }, reason) : "",
        stats ? h("p", { class: "muted small" }, `You've won ${stats.won} of ${stats.played} against ${this.names[1]}`) : "",
        this.btn("Play again", () => this.play(this.mode, this.names), "btn btn-accent btn-big"),
        this.btn("Menu", () => this.showMenu(), "btn")));
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (down && e.key === "Escape") {
      if (!this.overlay.hidden && !this.hud.hidden && this.game.phase !== "over") { this.overlay.hidden = true; return; }
      if (!this.hud.hidden) this.showPause();
      return;
    }
    if (!this.overlay.hidden) return;
    if (down && (e.key === "s" || e.key === "S")) { this.showSpin(); return; }
    if (down && (e.key === "c" || e.key === "C") && !this.hud.hidden) { this.toggleCamera(); return; }
    if (this.game.key(e, down)) {
      e.preventDefault();
      this.paintPower();
      this.updateHud();
    }
  }
}
