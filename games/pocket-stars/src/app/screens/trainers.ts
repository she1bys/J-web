/** The cut trainer and the bank trainer, in Practice. */
import { missNote } from "../../core/missCoach";
import type { Match } from "../../core/match";
import { newBall } from "../../core/physics";
import { newRules } from "../../core/rules";
import { sfxCoins, sfxResult } from "../../ui/audio";
import { CUT_SHOTS, addCuts, countCut, cutLayout } from "../../core/cuts";
import { cutChart } from "../../ui/cutChart";
import { BANK_SHOTS, bankLayout } from "../../core/banks";
import { loadCareer, updateCareer, loadCutRecord, saveCutRecord } from "../store";
import type { App } from "../App";
import { showSoloOver } from "./results";
import { showPractice } from "./menus";

/** The cut trainer's next layout, as a match: the cue ball and the 1, nothing to break. */
export function cutMatch(app: App): Match {
  const c = app.cuts!;
  const l = cutLayout(c.bands[c.i]);
  c.layout = l;
  const balls = [newBall(0, l.cue.x, l.cue.y), newBall(1, l.obj.x, l.obj.y)];
  return { balls, rules: { ...newRules(0, "practice"), breakShot: false, ballInHand: "none" }, shots: 0 };
}

/** A cut played: in the lit pocket or not, then the next one, or the results after twenty. */
export function cutShot(app: App): void {
  const c = app.cuts!, l = c.layout!;
  const where = app.game.match.balls.find(b => b.n === 1)?.pocket ?? null;
  const made = where === l.pocket;
  c.rec = countCut(c.rec, l.band, made);
  c.i++;
  app.game.fixedPocket = null;
  if (made) { sfxCoins(); app.mission([{ kind: "cut" }]); }
  const tip = !made && where === null ? missTip(app, l.pocket) : null;
  app.say(made ? "In!" : where !== null ? "In, but not the pocket lit" : tip ? `Missed. ${tip}` : "Missed");
  const game = app.game.match;
  window.setTimeout(() => {
    if (app.game.match !== game || app.hud.hidden || app.cuts !== c) return;
    if (c.i >= CUT_SHOTS) { cutsOver(app); return; }
    app.game.start(cutMatch(app), app.seats());
    app.game.fixedPocket = c.layout!.pocket;
    app.updateHud();
  }, tip ? 2200 : 1100);
}

/** Why the last shot's pot missed (`missNote`), or null when there's nothing useful to say. */
export function missTip(app: App, pocket: number | null): string | null {
  const s = app.game.lastStrike;
  return s ? missNote(s.balls, s.aim, s.power, s.spin.x, s.spin.y, pocket)?.text ?? null : null;
}

export function bankMatch(app: App): Match {
  const l = bankLayout();
  app.banks!.layout = l;
  return { balls: [newBall(0, l.cue.x, l.cue.y), newBall(1, l.obj.x, l.obj.y)], rules: { ...newRules(0, "practice"), breakShot: false, ballInHand: "none" }, shots: 0 };
}

/** A bank played: in the lit pocket off a cushion, or not; then the next, or the score after ten. */
export function bankShot(app: App): void {
  const k = app.banks!, l = k.layout!;
  const where = app.game.match.balls.find(b => b.n === 1)?.pocket ?? null;
  const made = where === l.pocket;
  if (made) { k.made++; sfxCoins(); }
  k.i++;
  app.game.fixedPocket = null;
  app.say(made ? `In! ${k.made} of ${k.i}` : where !== null ? "In, but not the pocket lit" : "Missed");
  const game = app.game.match;
  window.setTimeout(() => {
    if (app.game.match !== game || app.hud.hidden || app.banks !== k) return;
    if (k.i >= BANK_SHOTS) { banksOver(app); return; }
    app.game.start(bankMatch(app), app.seats());
    app.game.fixedPocket = k.layout!.pocket;
    app.updateHud();
  }, 1100);
}

export function banksOver(app: App): void {
  const k = app.banks!;
  const was = loadCareer().bankBest;
  const best = k.made > was;
  if (best) updateCareer(c => { c.bankBest = k.made; });
  app.game.interactive = false;
  app.clock.stop();
  app.note(`Bank trainer: ${k.made} of ${BANK_SHOTS}`);
  sfxResult(best);
  const mode = app.mode;
  showSoloOver(app, {
    kicker: "Bank trainer", title: `${k.made} of ${BANK_SHOTS}`,
    note: best ? (was ? `New best: up from ${was}` : "Your first score to beat") : `Your best: ${was} of ${BANK_SHOTS}`,
    reason: "The trick: send the 1 at the pocket's reflection in the far cushion, as if the table went on through it.",
    again: { label: "Go again", run: () => app.play(mode, app.names) },
    back: () => showPractice(app),
  });
}

/** Twenty cuts: how they went by angle, this time and over every session. */
export function cutsOver(app: App): void {
  const c = app.cuts!;
  const all = addCuts(loadCutRecord(), c.rec);
  saveCutRecord(all);
  const made = c.rec.reduce((a, r) => a + r.made, 0);
  const allTries = all.reduce((a, r) => a + r.tries, 0), allMade = all.reduce((a, r) => a + r.made, 0);
  app.game.interactive = false;
  app.clock.stop();
  app.note(`Cut trainer: ${made} of ${CUT_SHOTS}`);
  if (made >= 18) app.awards(["cuts18"]);
  sfxResult(made >= CUT_SHOTS / 2);
  const mode = app.mode;
  showSoloOver(app, {
    kicker: "Cut trainer", title: `${made} of ${CUT_SHOTS}`,
    note: `Every session: ${allMade} of ${allTries} (${Math.round((allMade / allTries) * 100)}%)`,
    extra: cutChart(c.rec, all),
    again: { label: "Go again", run: () => app.play(mode, app.names) },
    back: () => showPractice(app),
  });
}
