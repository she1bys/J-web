import { currentRoute } from "../app/router";
import { buttonCap } from "./buttonHint";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";

/*
 * The shortcut sheet: every key and controller button the launcher answers to, with the ones for
 * the page you're on at the top. ? opens it from anywhere (or Shortcuts in Settings or the guide).
 */

type Pad = Parameters<typeof buttonCap>[0];
const key = (...k: string[]) => h("span", { class: "keys" }, k.map(x => h("kbd", null, x)));
const pad = (...b: Pad[]) => h("span", { class: "keys" }, b.map(x => buttonCap(x, "pad")));
const stick = () => h("span", { class: "keys" }, h("kbd", null, "Left stick"));
const both = (k: HTMLElement, p: HTMLElement) => h("span", { class: "keys keys-both" }, k, h("i", { "aria-hidden": "true" }, "/"), p);
const table = (rows: [HTMLElement, string][]) =>
  h("table", { class: "howto" }, h("tbody", null, rows.map(([k, what]) => h("tr", null, h("th", { scope: "row" }, what), h("td", null, k)))));

/** What this page has of its own: [what it's called, its rows]. */
function thisPage(): [string, [HTMLElement, string][]] | null {
  const [section = "", sub] = currentRoute().parts;
  switch (section) {
    case "": return ["Home", [
      [both(key("←", "↑", "→", "↓"), stick()), "Move between the tiles"],
      [both(key("Enter"), pad("a")), "Play the big tile's game"],
      [both(key("I"), pad("y")), "The chosen game's page"],
    ]];
    case "games": return sub
      ? ["This game", [[both(key("Enter"), pad("a")), "Play (on the green button)"], [both(key("Esc"), pad("b")), "Back to where you were"]]]
      : ["Games", [[key("/"), "Search the games"], [pad("x"), "Play the chosen game"], [both(key("Enter"), pad("a")), "Open a game's page"]]];
    case "forums": return ["Forums", sub
      ? [[both(key("Esc"), pad("b")), "Back to the boards"], [both(key("Enter"), pad("a")), "Open, reply, post"]]
      : [[both(key("Enter"), pad("a")), "Open a board or thread"]]];
    case "social": return ["Social", [[both(key("Enter"), pad("a")), "Open a chat"], [both(key("Esc"), pad("b")), "Close a menu"], [key("Enter"), "Send (in a chat)"]]];
    case "players": return ["A player's page", [[both(key("Esc"), pad("b")), "Back"]]];
    case "settings": return ["Settings", [[both(key("↑", "↓"), stick()), "Move between the settings"], [both(key("Enter"), pad("a")), "Change one"]]];
    default: return null;
  }
}

let open: Dialog | null = null;

/** Show the sheet (or close it, when it's already open). */
export function openShortcuts(): void {
  if (open) return void open.close();
  const d = new Dialog("Shortcuts", "shortcuts-dialog");
  open = d;
  const here = thisPage();
  d.set(
    h("div", { class: "auth-head" }, icon("gamepad", 32), h("h2", null, "Shortcuts")),
    here && h("section", { class: "shortcut-here" }, h("h3", null, icon("info", 18), `on this page: ${here[0].toLowerCase()}`), table(here[1])),
    h("div", { class: "shortcut-cols" },
      h("section", null, h("h3", null, icon("keyboard", 18), "Keyboard"), table([
        [key("[", "]"), "Tab before, tab after"],
        [key("←", "↑", "→", "↓"), "Move from thing to thing"],
        [key("Enter"), "Choose, play"],
        [key(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl", "K"), "Quick search: games, friends, settings"],
        [key("/"), "Search games"],
        [key("G"), "The guide: pages, recent games, sound"],
        [key("N"), "Notifications"],
        [key("?"), "This sheet"],
        [key("Home"), "In a game: the guide over it"],
        [key("Esc"), "Close, back"],
      ])),
      h("section", null, h("h3", null, icon("gamepad", 18), "Controller"), table([
        [pad("lb", "rb"), "Tab before, tab after"],
        [stick(), "Move from thing to thing"],
        [pad("a"), "Choose, play"],
        [pad("b"), "Back, close"],
        [pad("x"), "Play the chosen game (Games)"],
        [pad("y"), "The chosen game's page (Home)"],
        [pad("rs"), "Scroll (or the triggers)"],
        [pad("start"), "Settings"],
        [h("span", { class: "keys" }, h("kbd", null, "View / Share")), "The guide (this sheet is in it), here and over any game"],
      ]))));
  d.open(() => { open = null; });
}
