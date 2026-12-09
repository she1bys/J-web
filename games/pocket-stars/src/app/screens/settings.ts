/** Settings and help, and How to play. */
import type { MenuItem } from "@joanagame/shared/menu";
import { PLATFORM } from "@joanagame/shared";
import type { App } from "../App";
import { TITLE, rowOf, HELP } from "../common";
import { soundRow, hapticsRows, handRow, graphicsRow, motionRow } from "./rows";

/** Sound, vibration, the power bar and graphics, and the rules: from the main menu or the pause menu (`back`). */
export function showSettings(app: App, back: () => void, focus?: string): void {
  const paused = !app.hud.hidden;
  const items: MenuItem[] = [
    soundRow(app),
    ...hapticsRows(app),
    handRow(app),
    graphicsRow(app),
    motionRow(app),
    { label: "How to play", desc: "Aiming, power, spin, and the rules of every game.", run: () => showHelp(app, () => showSettings(app, back, "How to play")) },
    { label: "Back", desc: paused ? "To the pause menu." : "To the main menu.", run: back },
  ];
  app.menu.show(paused
    ? { kicker: TITLE, title: "Settings", head: "Settings and help", dim: true, back, items, selected: rowOf(items, focus) }
    : { kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Settings and help", back, items, selected: rowOf(items, focus) });
}

export function showHelp(app: App, back: () => void): void {
  app.menu.show({
    kicker: TITLE, title: "How to play", head: "Rules and controls", dim: !app.hud.hidden,
    back,
    items: [
      ...HELP.map(([label, desc]) => ({ label, desc, run: () => undefined })),
      {
        kind: "option", label: "First-game tips", value: app.settings.coached ? "off" : "on",
        options: [{ value: "on", label: "Next game" }, { value: "off", label: "Off" }],
        desc: "Three short tips, beside the controls, on aiming, power and spin.",
        change: v => { app.save({ coached: v === "off" }); if (v === "on" && !app.hud.hidden) app.startCoach(true); },
      },
      { label: "Done", run: back },
    ],
  });
}
