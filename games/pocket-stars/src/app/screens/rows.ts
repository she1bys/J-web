/** Menu rows shared by several screens: sound, vibration, the power bar, graphics, the game, the match length, the shot clock. */
import type { MenuItem } from "@joanagame/shared/menu";
import { STRAIGHT_GOAL } from "../../core/rules";
import { canBuzz } from "../../ui/haptics";
import { h } from "../../ui/dom";
import type { Rack, Settings } from "../store";
import type { App } from "../App";

/** How long each shot may take. */
export function clockRow(app: App): MenuItem {
  return {
    kind: "option", label: "Shot clock", value: String(app.settings.shotClock),
    options: [0, 30, 15].map(n => ({ value: String(n), label: n ? `${n} seconds` : "Off" })),
    desc: v => (v === "0" ? "Take as long as you like over each shot." : `${v} seconds a shot. Run out and it's a foul: ball in hand for the other player.`),
    change: v => app.save({ shotClock: Number(v) }),
  };
}

export function soundRow(app: App): MenuItem {
  return {
    kind: "option", label: "Sound", value: app.settings.sound ? "on" : "off",
    options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
    desc: v => (v === "on" ? "The click of the balls, the cushions and the pockets." : "No sound at all."),
    change: v => app.save({ sound: v === "on" }),
  };
}

/** Vibration, where the phone has it (nothing to show elsewhere). */
export function hapticsRows(app: App): MenuItem[] {
  if (!canBuzz()) return [];
  return [{
    kind: "option", label: "Vibration", value: app.settings.haptics ? "on" : "off",
    options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
    desc: "A buzz in your hand as you strike, as a ball drops, on a foul and on a win.",
    change: v => app.save({ haptics: v === "on" }),
  }];
}

export function handRow(app: App): MenuItem {
  return {
    kind: "option", label: "Power bar", value: app.settings.hand,
    options: [{ value: "right", label: "On the left" }, { value: "left", label: "On the right" }],
    desc: v => (v === "left" ? "The power bar by your right thumb, the fine-aim roller by your left." : "The power bar by your left thumb, the fine-aim roller by your right."),
    change: v => { app.save({ hand: v as Settings["hand"] }); app.layout(); },
  };
}

export function graphicsRow(app: App): MenuItem {
  return {
    kind: "option", label: "Graphics", value: app.settings.graphics,
    options: [{ value: "sharp", label: "Sharpest" }, { value: "smooth", label: "Battery saver" }],
    desc: "Sharpest draws every pixel your screen has. Battery saver draws fewer, for a cooler phone.",
    change: v => app.save({ graphics: v as Settings["graphics"] }),
  };
}

/** The table model's licence (CC BY 4.0) asks for this credit wherever it is shown. */
export function credit(): Node {
  const f = document.createDocumentFragment();
  f.append("Table: ", h("a", { href: "https://sketchfab.com/3d-models/pool-table-traditional-e0b938c0c2e74eb794a49ebde2543977", target: "_blank", rel: "noopener" }, "\u201cPool Table Traditional\u201d"),
    " by fizyman, ", h("a", { href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener" }, "CC BY 4.0"), ", modified.");
  return f;
}

/** Reduced motion: as the device asks, or always on or off. */
export function motionRow(app: App): MenuItem {
  return {
    kind: "option", label: "Motion", value: app.settings.motion,
    options: [{ value: "auto", label: "Like this device" }, { value: "full", label: "Full" }, { value: "reduced", label: "Reduced" }],
    desc: v => (v === "reduced"
      ? "Less movement: the camera cuts instead of gliding, markers on the table hold still, and words fade in place."
      : v === "full" ? "Every animation, whatever the device asks." : "Reduced if your device asks for less motion, full otherwise."),
    change: v => app.save({ motion: v as Settings["motion"] }),
  };
}

/** One game, or a race: first to win so many racks. */
export function raceRow(app: App): MenuItem {
  return {
    kind: "option", label: "Match", value: String(app.settings.race),
    options: [1, 2, 3, 5].map(n => ({ value: String(n), label: n === 1 ? "One game" : `Race to ${n}` })),
    desc: v => (v === "1" ? "A single rack decides it." : `First to win ${v} racks takes the match. The break goes back and forth; a bet is settled at the end.`),
    change: v => app.save({ race: Number(v) }),
  };
}

/** 8-ball or 9-ball, for a match. */
export function rackRow(app: App, change: (r: Rack) => void): MenuItem {
  return {
    kind: "option", label: "Game", value: app.settings.rack,
    options: [{ value: "eight", label: "8-ball" }, { value: "nine", label: "9-ball" }, { value: "ten", label: "10-ball" }, { value: "straight", label: "Straight pool" }],
    desc: v => (v === "nine"
      ? "Nine balls: always hit the lowest one first. Pot the 9 on a good shot and you win, even early."
      : v === "ten"
        ? "Ten balls, lowest first. The 10 only wins as the last ball, in the pocket you call: no lucky early wins."
      : v === "straight"
        ? `Any ball, but call the pocket every shot: a point a ball, first to ${STRAIGHT_GOAL}. One ball left and the other fourteen are racked again.`
        : "Solids and stripes: clear your group, then call a pocket for the black."),
    change: v => { app.save({ rack: v as Rack }); change(v as Rack); },
  };
}
