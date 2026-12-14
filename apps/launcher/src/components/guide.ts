import { account, recentActivity, timeAgo } from "@joanagame/shared";
import { link } from "../app/router";
import { gameById, playUrl } from "../catalog/catalog";
import { playOnClick } from "./launch";
import { myAvatarFrame } from "./avatar";
import { buttonCap } from "./buttonHint";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { focusEl } from "./gamepad";
import { icon } from "./icons";
import { sfx } from "./sound";

export interface GuideHooks {
  soundOn(): boolean;
  toggleSound(): void;
  newTab(): boolean;
  /** Quick search (components/quickSearch.ts). */
  search?(): void;
}

let open: Dialog | null = null;

/**
 * The guide: a panel that comes up over any page with the controller's View button (or G), like
 * the console's. You at the top, then the pages, the games you played last and the sound; A picks,
 * B (or View again) closes it.
 */
export function toggleGuide(hooks: GuideHooks): void {
  if (open) return void open.close();
  const d = new Dialog("Guide", "guide");
  d.openSfx = "guide";
  d.closeSfx = "guideClose";
  open = d;
  const row = (ic: string, label: string, href: string, note = "", target: string | null = null) =>
    h("a", { class: "guide-row", href, target, "data-sfx": "nav", onclick: () => d.close() },
      icon(ic, 20), h("span", null, label), note && h("small", null, note));
  const sound = h("button", { type: "button", class: "guide-row", "data-sfx": "" },
    icon("soundOn", 20), h("span", null, "Sounds"), h("small", null, ""));
  const drawSound = () => {
    const on = hooks.soundOn();
    sound.replaceChildren(icon(on ? "soundOn" : "soundOff", 20), h("span", null, "Sounds"), h("small", null, on ? "on" : "off"));
    sound.setAttribute("aria-pressed", String(on));
  };
  sound.addEventListener("click", () => { hooks.toggleSound(); drawSound(); });
  drawSound();

  const recent = recentActivity().filter(a => gameById(a.game)).slice(0, 3);
  const name = account.state.status === "signed-in" ? account.displayName : "Guest";
  d.set(
    h("header", { class: "guide-top" }, myAvatarFrame("sm"), h("span", null, h("b", null, name), h("small", null, "tuckzed"))),
    h("nav", { class: "guide-list", "aria-label": "Guide" },
      hooks.search && h("button", { type: "button", class: "guide-row", "data-sfx": "nav", onclick: () => { d.close(); hooks.search?.(); } },
        icon("search", 20), h("span", null, "Search"), h("small", null, "games, friends, settings")),
      row("home", "Home", link("")),
      row("grid", "Games", link("games")),
      row("users", "Social", link("social")),
      row("user", "Me", link("profile")),
      recent.length > 0 && h("p", { class: "guide-label" }, "jump back in"),
      recent.map(a => {
        const g = gameById(a.game)!;
        return playOnClick(row("play", g.title, playUrl(g, a.resume ?? ""), timeAgo(a.at), hooks.newTab() ? "_blank" : null), g);
      }),
      h("p", { class: "guide-label" }, "this device"),
      sound,
      row("gear", "Settings", link("settings"))),
    h("footer", { class: "guide-prompts", "aria-hidden": "true" },
      buttonCap("a"), h("span", null, "select"), buttonCap("b"), h("span", null, "back")));
  // The arrow keys move up and down its rows (round from the last to the first), never the page behind.
  d.el.addEventListener("keydown", e => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const rows = [...d.el.querySelectorAll<HTMLElement>(".guide-row")];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const next = rows[at < 0 ? 0 : (at + step + rows.length) % rows.length];
    if (next) { focusEl(next); sfx("hover"); }
  });
  d.open(() => { open = null; });
  requestAnimationFrame(() => {
    const first = d.el.querySelector<HTMLElement>(".guide-row");
    if (first) focusEl(first);
  });
}
