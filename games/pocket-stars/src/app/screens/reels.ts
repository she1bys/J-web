/** Highlights: the list, watching them back, and saving one as a clip. */
import { PLATFORM } from "@joanagame/shared";
import { clipName, recordClip, saveClip } from "../../ui/clip";
import { ballsOf, loadHighlights, type Highlight } from "../highlights";
import { newMatch } from "../../core/match";
import { newRules } from "../../core/rules";
import { sfxTap } from "../../ui/audio";
import { h } from "../../ui/dom";
import type { App } from "../App";
import { TITLE } from "../common";
import { showStats } from "./stats";

/** The shots kept: pick one to watch it again on the table. */
export function showHighlights(app: App, selected?: number): void {
  const list = loadHighlights();
  const back = () => {
    // the demo rack back behind the menus
    app.game.start(newMatch(0), { names: ["", ""], cpu: [null, null] }, false);
    showStats(app);
  };
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Highlights", back, selected,
    badge: document.createTextNode(String(list.length)),
    items: [
      ...(list.length ? list.map((hl, i) => ({
        label: hl.text.replace(/!$/, ""), tag: "★".repeat(Math.max(1, Math.min(3, hl.level))),
        desc: `${hl.who}, ${hl.where.replace(/^vs /, "against ")}, ${day(hl.at)}. Select to watch it again.`,
        run: () => watch(app, hl, i),
      })) : [{ label: "None yet", desc: "Pot a double, a combination, a bank, a kick or a long pot and it's kept here to watch again.", run: () => undefined }]),
      { label: "Done", run: back },
    ],
  });
}

/** Watch the whole rack again from the results, at double speed, then back to them. */
export function watchReel(app: App, i: number): void {
  const shot = app.reel[i];
  if (!shot || app.reelStopped) { reelDone(app); return; }
  app.reelOn = true;
  app.results.hidden = true;
  app.game.pace = 2;
  const back = h("button", { class: "ui-btn showcase-back", type: "button" }, "Back");
  back.addEventListener("click", () => stopReel(app));
  app.showEl.replaceChildren(h("em", {}, "The game again"), h("strong", {}, `Shot ${i + 1} of ${app.reel.length}`), h("span", {}, shot.who), back);
  app.showEl.hidden = false;
  // (the rules as the shot found them, without the break's fanfare: it's a replay)
  app.game.showcase(shot.balls, shot.aim, shot.power, shot.spin, { ...shot.rules, winner: null }, () => watchReel(app, i + 1));
}

export function stopReel(app: App): void {
  app.reelStopped = true;
  app.game.endShowcase();
  if (app.reelOn) reelDone(app);
}

/** The reel's over: back to the results as they were. */
export function reelDone(app: App): void {
  if (!app.reelOn) { app.reelStopped = false; return; }
  app.reelOn = false;
  app.reelStopped = false;
  app.game.pace = 1;
  app.showEl.hidden = true;
  app.results.hidden = false;
  app.results.querySelector<HTMLElement>(".res-again")?.focus({ preventScroll: true });
}

/** Play a highlight on the table (recording it where the browser can), then back to the list. */
export function watch(app: App, hl: Highlight, i: number): void {
  app.menu.hide();
  const clip = recordClip(app.game.canvas);
  let left = false;
  const toList = () => { app.clipBack = null; app.showEl.hidden = true; showHighlights(app, i); };
  const back = h("button", { class: "ui-btn showcase-back", type: "button" }, "Back");
  back.addEventListener("click", () => { left = true; app.game.endShowcase(); });
  app.showEl.replaceChildren(h("em", {}, "Highlight"), h("strong", {}, hl.text), h("span", {}, `${hl.who} · ${hl.where}`), back);
  app.showEl.hidden = false;
  const rules = { ...newRules(0, "practice"), breakShot: false };
  app.game.showcase(ballsOf(hl), hl.aim, hl.power, { x: hl.spin[0], y: hl.spin[1] }, rules, () => {
    if (left || !clip) { clip?.cancel(); toList(); return; }
    void clip.stop().then(blob => (blob ? clipReady(app, hl, blob, toList) : toList()));
  });
}

/** The highlight's over and recorded: keep the video, or back to the list. */
export function clipReady(app: App, hl: Highlight, blob: Blob, toList: () => void): void {
  const save = h("button", { class: "ui-btn ui-primary", type: "button" }, "Save video");
  save.addEventListener("click", () => {
    sfxTap();
    void saveClip(blob, clipName(hl.text, blob)).then(r => { save.textContent = r === "shared" ? "Sent" : "Saved"; });
  });
  const back = h("button", { class: "ui-btn", type: "button" }, "Back");
  back.addEventListener("click", () => { sfxTap(); toList(); });
  app.clipBack = toList;
  app.showEl.replaceChildren(h("em", {}, "Highlight"), h("strong", {}, hl.text),
    h("span", {}, `A ${Math.max(0.1, Math.round(blob.size / 1024 / 102.4) / 10)} MB video of the shot`),
    h("div", { class: "showcase-acts" }, back, save));
  save.focus({ preventScroll: true });
}
