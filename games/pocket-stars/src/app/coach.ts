/**
 * The first-game coach: three short tips, each pinned beside the control it is about (the table
 * for aiming, the power bar, the spin ball), each gone as soon as the player has done what it says.
 *
 * `coachStep` is the step logic on its own (so it can be tested); `CoachCard` is the card.
 */
import { h } from "../ui/dom";

export type CoachTip = "aim" | "power" | "spin";
export const COACH_TIPS: readonly CoachTip[] = ["aim", "power", "spin"];

/** What the player has done since the tips began. */
export interface CoachSeen {
  /** How far the aim has been turned, in radians, all told. */
  turned: number;
  /** Shots played. */
  shots: number;
  /** Opened the spin picker or changed the spin. */
  spun: boolean;
}

/** Aiming counts once the cue has been turned this far (about seven degrees). */
export const AIM_TURN = 0.12;

/**
 * Which tip to show now, or null once all three are done. A shot taken straight away (no
 * aiming first) counts for aiming too; the spin tip waits for the second shot's aim.
 */
export function coachStep(seen: CoachSeen): CoachTip | null {
  if (seen.shots === 0) return seen.turned < AIM_TURN ? "aim" : "power";
  if (seen.spun || seen.shots >= 2) return null;
  return "spin";
}

export function tipText(tip: CoachTip, touch: boolean): string {
  switch (tip) {
    case "aim":
      return touch
        ? "Drag on the table to aim. The line shows where the cue ball goes, and where it sends the ball it hits. The wheel at the side turns it a hair at a time."
        : "Drag on the table, or press ← and →, to aim. The line shows where the cue ball goes, and where it sends the ball it hits. The wheel at the side turns it a hair at a time.";
    case "power":
      return touch
        ? "Now pull the cue down this bar and let go to shoot. The further you pull, the harder you hit."
        : "Now pull the cue down this bar and let go to shoot: the further, the harder. Or hold Space and let go.";
    case "spin":
      return "Tap this ball to hit the cue ball off centre. Low makes it stop or come back after the hit; high makes it run on.";
  }
}

interface Box { x: number; y: number; w: number; h: number }

/** The card: a tip, which one of how many, and a way to stop the tips. */
export class CoachCard {
  readonly el = h("div", { class: "coach", hidden: true, role: "status", "aria-live": "polite" });
  private readonly count = h("em");
  private readonly text = h("p");
  private target: HTMLElement | null = null;
  private shown = "";

  constructor(skip: () => void) {
    const btn = h("button", { type: "button", class: "coach-skip" }, "Skip tips");
    btn.addEventListener("click", skip);
    this.el.append(this.count, this.text, btn);
  }

  /**
   * Show tip `i` of `n` beside `target`, or over the near part of the table (`table`, in the
   * stage's pixels) when there is no control to point at.
   */
  show(i: number, n: number, text: string, target: HTMLElement | null, table: Box): void {
    const key = `${i}|${text}`;
    if (this.shown !== key) {
      this.shown = key;
      this.count.textContent = `Tip ${i + 1} of ${n}`;
      this.text.textContent = text;
      this.el.classList.remove("pop");
      void this.el.offsetWidth;
      this.el.classList.add("pop");
    }
    if (this.target !== target) {
      this.target?.classList.remove("coach-on");
      target?.classList.add("coach-on");
      this.target = target;
    }
    this.el.hidden = false;
    this.place(target, table);
  }

  hide(): void {
    this.el.hidden = true;
    this.target?.classList.remove("coach-on");
    this.target = null;
    this.shown = "";
  }

  private place(target: HTMLElement | null, table: Box): void {
    const stage = this.el.parentElement?.getBoundingClientRect() ?? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const s = this.el.style;
    const cw = this.el.offsetWidth, ch = this.el.offsetHeight;
    const pad = 10;
    if (!target) {
      // lying down, the balls sit on the long line across the middle: over the far half, clear
      // of them and of the buttons on the near rail; held upright, between the rack and the cue ball
      const x = table.x + table.w / 2 - cw / 2;
      const y = table.h > table.w ? table.y + table.h * 0.52 - ch / 2 : table.y + table.h * 0.1;
      s.left = `${Math.round(Math.max(pad, Math.min(stage.width - cw - pad, x)))}px`;
      s.top = `${Math.round(Math.max(pad, y))}px`;
      this.el.dataset.side = "none";
      return;
    }
    const r = target.getBoundingClientRect();
    const cx = r.left - stage.left + r.width / 2, cy = r.top - stage.top + r.height / 2;
    if (cy < stage.height * 0.22 && r.height < stage.height * 0.3) {
      // a button up in a corner: underneath it, so the scoreboard stays in sight
      const x = Math.max(pad, Math.min(stage.width - cw - pad, cx - cw / 2));
      s.left = `${Math.round(x)}px`;
      s.top = `${Math.round(r.bottom - stage.top + 14)}px`;
      this.el.dataset.side = "below";
      s.setProperty("--ax", `${Math.round(Math.max(14, Math.min(cw - 14, cx - x)))}px`);
      return;
    }
    // beside it, on the side with more room, and level with its middle where the screen allows
    const right = cx < stage.width / 2;
    const gap = 16;
    let x = right ? r.right - stage.left + gap : r.left - stage.left - gap - cw;
    x = Math.max(pad, Math.min(stage.width - cw - pad, x));
    const y = Math.max(pad, Math.min(stage.height - ch - pad, cy - ch / 2));
    s.left = `${Math.round(x)}px`;
    s.top = `${Math.round(y)}px`;
    this.el.dataset.side = right ? "left" : "right";
    // the little arrow points at the control's middle
    s.setProperty("--ay", `${Math.round(Math.max(14, Math.min(ch - 14, cy - y)))}px`);
  }
}
