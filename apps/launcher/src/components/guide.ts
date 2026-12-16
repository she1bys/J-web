import { account, recentActivity, timeAgo } from "@joanagame/shared";
import { link } from "../app/router";
import { gameById, playUrl } from "../catalog/catalog";
import { playOnClick } from "./launch";
import { myAvatarFrame } from "./avatar";
import { buttonCap } from "./buttonHint";
import { Dialog } from "./dialog";
import { openShortcuts } from "./shortcuts";
import { h } from "./dom";
import { focusEl } from "./gamepad";
import { icon } from "./icons";
import { sfx } from "./sound";
import { trophyScore } from "./trophy";
import { trophyCounts } from "@joanagame/shared/trophies";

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
 * the console's. Your gamercard and the time across the top, Search, then two columns: the pages
 * on the left, the games you played last (with their covers) and the sound on the right. A picks,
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
  const signedIn = account.state.status === "signed-in";
  const name = signedIn ? account.displayName : "Guest";
  const { score, level } = trophyScore(trophyCounts());
  const now = new Date();
  const game = (a: (typeof recent)[number]) => {
    const g = gameById(a.game)!;
    const el = h("a", { class: "guide-row guide-game", href: playUrl(g, a.resume ?? ""), target: hooks.newTab() ? "_blank" : null, "data-sfx": "nav", onclick: () => d.close() },
      h("i", { class: "guide-cover", style: { backgroundImage: `url("${g.coverSmall}")` }, "aria-hidden": "true" }),
      h("span", null, g.title, h("small", null, `played ${timeAgo(a.at)}`)),
      icon("play", 16));
    return playOnClick(el, g);
  };
  d.set(
    h("header", { class: "guide-top" },
      myAvatarFrame("md"),
      h("span", { class: "guide-who" }, h("b", null, name),
        h("small", null, icon("trophy", 13), `${score}`, h("i", null, "·"), `level ${level}`, h("i", null, "·"), signedIn ? "signed in" : "on this device")),
      h("time", { class: "guide-time", datetime: now.toISOString() },
        // (written as the top bar's clock is, 12- or 24-hour)
        document.querySelector(".top-clock")?.textContent || now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase(),
        h("small", null, now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }).toLowerCase()))),
    hooks.search && h("button", { type: "button", class: "guide-row guide-search", "data-sfx": "nav", onclick: () => { d.close(); hooks.search?.(); } },
      icon("search", 20), h("span", null, "Search"), h("small", null, "games, friends, settings")),
    h("div", { class: "guide-cols" },
      h("nav", { class: "guide-list", "aria-label": "Go to" },
        h("p", { class: "guide-label" }, "go to"),
        row("home", "Home", link("")),
        row("grid", "Games", link("games")),
        row("forum", "Forums", link("forums")),
        row("users", "Social", link("social")),
        row("user", "Me", link("profile")),
        row("gear", "Settings", link("settings"))),
      h("div", { class: "guide-list" },
        h("p", { class: "guide-label" }, "jump back in"),
        recent.length
          ? recent.map(game)
          : row("grid", "Find a game", link("games"), "nothing played yet"),
        h("p", { class: "guide-label" }, "this device"),
        sound,
        h("button", { type: "button", class: "guide-row", "data-sfx": "open", onclick: () => { d.close(); openShortcuts(); } },
          icon("keyboard", 20), h("span", null, "Shortcuts"), h("small", null, "keys and buttons")))),
    h("footer", { class: "guide-prompts", "aria-hidden": "true" },
      buttonCap("a"), h("span", null, "select"), buttonCap("b"), h("span", null, "back"),
      h("span", { class: "guide-brand" }, "tuckzed")));
  // The arrow keys move through its rows, never the page behind: up and down along a column
  // (round from the last to the first), left and right across to the row beside.
  d.el.addEventListener("keydown", e => {
    const across = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!across) return;
    e.preventDefault();
    const at = document.activeElement as HTMLElement;
    const r = at.getBoundingClientRect();
    const side = [...d.el.querySelectorAll<HTMLElement>(".guide-cols .guide-row")]
      .filter(x => { const b = x.getBoundingClientRect(); return across > 0 ? b.left > r.right - 4 : b.right < r.left + 4; })
      .sort((a, b) => Math.abs(a.getBoundingClientRect().top - r.top) - Math.abs(b.getBoundingClientRect().top - r.top));
    if (side[0]) { focusEl(side[0]); sfx("hover"); } else sfx("bump");
  });
  // The arrow keys move up and down its rows (round from the last to the first), never the page behind.
  d.el.addEventListener("keydown", e => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    // (the rows in the same column as the one you're on, Search across the top counting for both)
    const cur = (document.activeElement as HTMLElement).getBoundingClientRect();
    const rows = [...d.el.querySelectorAll<HTMLElement>(".guide-row")].filter(x => {
      const r = x.getBoundingClientRect();
      return !d.el.contains(document.activeElement) || (r.left < cur.right - 4 && r.right > cur.left + 4);
    });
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
