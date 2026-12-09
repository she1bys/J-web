/** Time attack, in Practice: the clock, the count and the result. */
import type { Outcome } from "../../core/rules";
import { countTimedShot, runClock } from "../../core/timeAttack";
import { XP } from "../xp";
import { sfxCoins, sfxMove, sfxResult } from "../../ui/audio";
import { loadCareer, updateCareer } from "../store";
import type { App } from "../App";
import { showSoloOver } from "./results";

/** Run the clock (from the break, not while paused); the last seconds tick; at zero, the result. */
export function taTick(app: App): void {
  const now = performance.now();
  const dt = Math.min(0.1, Math.max(0, (now - app.taLast) / 1000));
  app.taLast = now;
  const t = app.ta, g = app.game;
  if (!t || t.over || app.hud.hidden || g.paused) return;
  if (!t.started && (g.phase === "stroke" || g.phase === "shooting")) t.started = true;
  if (runClock(t, dt)) {
    sfxResult(false);
    if (g.phase !== "aim") app.say("Time! This shot still counts");
  }
  if (t.left <= 5 && t.left > 0 && Math.ceil(t.left) !== app.taTicked) {
    app.taTicked = Math.ceil(t.left);
    sfxMove();
  }
  app.root.classList.toggle("hurry", t.started && t.left <= 10);
  app.paintStake();
  // time's up with the balls still: that's it
  if (t.left <= 0 && g.phase === "aim") taOver(app);
}

/** A time attack shot played: count it; a scratch costs time; a cleared table is racked again. */
export function taShot(app: App, out: Outcome): void {
  const t = app.ta!;
  const scratched = out.foul === "Scratch";
  const cleared = out.state.winner === 0;
  const cost = countTimedShot(t, app.game.potted.filter(n => n !== 0).length, scratched, cleared);
  app.paintStake();
  if (t.left <= 0) { if (cleared || app.game.phase === "aim") taOver(app); return; }
  if (cost) app.say(`Scratch: −${cost} seconds`);
  if (!cleared) return;
  sfxCoins();
  app.gainXp(XP.cleared);
  app.showBanner("Rack cleared!", true);
  const game = app.game.match;
  window.setTimeout(() => {
    if (app.game.match !== game || app.hud.hidden || !app.ta || app.ta.over) return;
    app.game.start(app.freshMatch(app.mode), app.seats());
    app.updateHud();
    app.say("New rack: break!");
  }, 1400);
}

/** The clock's run out: the count, the best, and again. */
export function taOver(app: App): void {
  const t = app.ta!;
  t.over = true;
  app.root.classList.remove("hurry");
  app.game.interactive = false;
  app.clock.stop();
  const mode = app.mode;
  const was = loadCareer().timeBest;
  updateCareer(c => { c.timeBest = Math.max(c.timeBest, t.potted); });
  const best = t.potted > was && t.potted > 0;
  if (t.potted >= 20) app.awards(["time20"]);
  app.note(`Time attack: ${t.potted} potted`);
  sfxResult(best);
  const balls = `${t.potted} ball${t.potted === 1 ? "" : "s"}`;
  const extra = [t.racks ? `${t.racks} rack${t.racks === 1 ? "" : "s"} cleared` : "", t.scratches ? `${t.scratches} scratch${t.scratches === 1 ? "" : "es"}` : ""].filter(Boolean).join(" · ");
  window.setTimeout(() => app.showBanner(best ? "New best!" : "Time!", best), 300);
  window.setTimeout(() => {
    if (app.ta !== t) return;
    showSoloOver(app, {
      kicker: "Time attack", title: balls,
      note: best ? (was ? `New best: up from ${was}` : "Your first score to beat") : `Your best: ${was}`,
      reason: extra || undefined,
      again: { label: "Go again", run: () => app.play(mode, app.names) },
      share: t.potted > 0 ? `I potted ${balls} in three minutes in Pocket Stars. Beat that!` : undefined,
    });
  }, 2100);
}
