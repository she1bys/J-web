import { account, avatarImg, recentActivity, social } from "@joanagame/shared";
import { THEMES, type Prefs } from "../app/prefs";
import { navigate } from "../app/router";
import { GAMES, gameById, playUrl, type Game } from "../catalog/catalog";
import { offerDesktopApp, openDesktopApp } from "./desktopApp";
import { openDiscord } from "./discord";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";
import { launchGame, prefetch } from "./launch";
import { sfx } from "./sound";
import { toast } from "./toast";

/**
 * Quick search, from anywhere in the launcher: Ctrl+K (⌘K on a Mac), the search button in the top
 * bar, or Search in the guide. One box finds games (to open or to play), friends, the launcher's
 * pages, settings and themes, and a few things to do (surprise me, the app, Discord). The arrow
 * keys move through what it found, Enter opens it, Esc closes it. Moving over a theme shows it
 * behind the window at once; Esc puts yours back.
 */

export interface SearchHooks {
  prefs(): Prefs;
  setPrefs(patch: Partial<Prefs>): void;
  signIn?(): void;
}

type Kind = "game" | "play" | "friend" | "page" | "setting" | "theme" | "action";

interface Item {
  kind: Kind;
  label: string;
  note?: string;
  /** more words it's found by */
  words?: string;
  icon?: string;
  cover?: string;
  pic?: number;
  /** a theme to show while it's chosen */
  preview?: string;
  run(): void;
}

const KIND_LABEL: Record<Kind, string> = { game: "game", play: "play", friend: "friend", page: "page", setting: "setting", theme: "theme", action: "" };
/** Which comes first when two match as well. */
const KIND_ORDER: Kind[] = ["play", "game", "friend", "page", "action", "setting", "theme"];

let open: Dialog | null = null;

/** Where a setting lives on the Settings page (its card's title). */
function goToSetting(card: string): void {
  navigate("settings");
  // (once the page is drawn: to its card, lit up for a moment)
  let tries = 0;
  const find = () => {
    const title = [...document.querySelectorAll<HTMLElement>(".card-title")].find(t => t.textContent?.trim().toLowerCase() === card.toLowerCase());
    const el = title?.closest<HTMLElement>(".card");
    if (!el) return void (tries++ < 30 && requestAnimationFrame(find));
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.remove("qs-found");
    void el.offsetWidth;
    el.classList.add("qs-found");
    el.querySelector<HTMLElement>("button, a, input")?.focus({ preventScroll: true });
  };
  requestAnimationFrame(find);
}

function items(hooks: SearchHooks): Item[] {
  const p = hooks.prefs();
  const newTab = p.openIn === "new";
  const play = (game: Game, resume = "") => () => launchGame(game, playUrl(game, resume), newTab);
  const list: Item[] = [];

  for (const g of GAMES) {
    const words = `${g.genres.join(" ")} ${g.modes.join(" ")} ${g.tagline}`;
    list.push({ kind: "play", label: `Play ${g.title}`, note: g.players.label, words, cover: g.coverSmall, run: play(g) });
    list.push({ kind: "game", label: g.title, note: g.tagline, words, cover: g.coverSmall, run: () => navigate(`games/${g.id}`) });
  }
  for (const f of social.state.friends.filter(f => f.status === "friend")) {
    const where = f.playing ? `playing ${gameById(f.playing)?.title ?? "a game"}` : f.online ? "online" : `@${f.username}`;
    list.push({ kind: "friend", label: f.display_name, note: where, words: f.username, pic: f.pic, run: () => navigate(`social/${encodeURIComponent(f.username)}`) });
  }
  const pages: [string, string, string, string][] = [
    ["Home", "", "home", "dashboard start"],
    ["Games", "games", "grid", "library all games store"],
    ["Forums", "forums", "forum", "forum boards threads posts questions help community"],
    ["Social", "social", "users", "friends chat messages party"],
    ["Me", "profile", "user", "profile avatar trophies stats account"],
    ["Settings", "settings", "gear", "options preferences"],
  ];
  for (const [label, path, ic, words] of pages) list.push({ kind: "page", label, icon: ic, words, run: () => navigate(path) });

  const settings: [string, string, string][] = [
    ["Sound", "soundOn", "volume sounds music audio"],
    ["Look and motion", "eye", "theme motion animation background scene reduce"],
    ["Controller", "gamepad", "gamepad buttons xbox playstation hints test"],
    ["Playing", "play", "new tab app notifications discord windows mac"],
    ["Account", "user", "sign in sign out password email username"],
    ["Data on this device", "history", "clear reset forget"],
  ];
  for (const [card, ic, words] of settings) list.push({ kind: "setting", label: card, icon: ic, words, run: () => goToSetting(card) });

  list.push({ kind: "setting", label: p.sound ? "Turn sounds off" : "Turn sounds on", icon: p.sound ? "soundOff" : "soundOn", words: "mute audio volume", run: () => { hooks.setPrefs({ sound: !p.sound }); toast(p.sound ? "Sounds off" : "Sounds on", "good"); } });
  list.push({ kind: "setting", label: p.motion === "less" ? "Full motion" : "Less motion", icon: "eye", words: "animation reduce", run: () => { hooks.setPrefs({ motion: p.motion === "less" ? "auto" : "less" }); toast(p.motion === "less" ? "Full motion" : "Less motion", "good"); } });
  list.push({ kind: "setting", label: p.background === "still" ? "Moving background" : "Still background", icon: "eye", words: "scene animation", run: () => { hooks.setPrefs({ background: p.background === "still" ? "moving" : "still" }); toast(p.background === "still" ? "The background moves" : "The background holds still", "good"); } });
  for (const [id, name] of THEMES)
    list.push({ kind: "theme", label: `${name} theme`, note: id === p.theme ? "yours now" : "", icon: "palette", words: "theme scene colour color look", preview: id, run: () => { hooks.setPrefs({ theme: id }); toast(`Theme: ${name}`, "good"); } });

  list.push({ kind: "action", label: "Surprise me", note: "a game picked for you", icon: "dice", words: "random any", run: () => { const g = GAMES[Math.floor(Math.random() * GAMES.length)]; if (g) play(g)(); } });
  list.push({ kind: "action", label: "Join the Discord", icon: "chat", words: "community server", run: () => openDiscord() });
  if (offerDesktopApp()) list.push({ kind: "action", label: "Get the app", note: "tuckzed for Windows, Mac and Android", icon: "download", words: "desktop windows mac android phone apk install download", run: () => openDesktopApp() });
  if (hooks.signIn && account.state.status === "guest") list.push({ kind: "action", label: "Sign in or join", note: "friends, chat and your saves everywhere", icon: "user", words: "account login register", run: () => hooks.signIn?.() });
  return list;
}

/** What to show before you type: carry on with what you played last, then the pages. */
function suggestions(all: Item[], hooks: SearchHooks): Item[] {
  const newTab = hooks.prefs().openIn === "new";
  const recent: Item[] = [];
  const seen = new Set<string>();
  for (const a of recentActivity()) {
    const g = gameById(a.game);
    if (!g || seen.has(g.id) || recent.length >= 3) continue;
    seen.add(g.id);
    recent.push({ kind: "play", label: a.resume ? `Continue ${a.title}` : `Play ${g.title}`, note: a.resume ? g.title : a.title, cover: g.coverSmall, run: () => launchGame(g, playUrl(g, a.resume ?? ""), newTab) });
  }
  return [...recent, ...all.filter(i => i.kind === "page"), ...all.filter(i => i.kind === "action").slice(0, 2)];
}

/** How well an item matches (0: not at all): every word typed must start a word it has. */
function score(item: Item, words: string[]): number {
  const label = item.label.toLowerCase();
  const labelWords = label.split(/[\s·\-–]+/);
  const extra = (item.words ?? "").toLowerCase().split(/\s+/);
  const note = (item.note ?? "").toLowerCase().split(/\s+/);
  let total = 0;
  for (const w of words) {
    if (label.startsWith(w)) total += 6;
    else if (labelWords.some(x => x.startsWith(w))) total += 4;
    else if (label.includes(w)) total += 2;
    else if (extra.some(x => x.startsWith(w)) || note.some(x => x.startsWith(w))) total += 1;
    else return 0;
  }
  // "play" only when asked for, or when the game itself is what's found
  if (item.kind === "play" && !words.some(w => "play".startsWith(w))) total -= 0.5;
  return total;
}

export function openQuickSearch(hooks: SearchHooks): void {
  if (open) return void open.close();
  const d = new Dialog("Search", "qs");
  open = d;
  const all = items(hooks);
  const root = document.documentElement;
  let shown: Item[] = [];
  let at = 0;
  let chosen = false;

  const input = h("input", {
    class: "qs-input", type: "search", placeholder: "Search games, friends, settings…", autocomplete: "off", spellcheck: "false",
    enterkeyhint: "go", role: "combobox", "aria-expanded": "true", "aria-controls": "qs-list", "aria-autocomplete": "list", "aria-label": "Search",
  });
  const list = h("div", { class: "qs-list", id: "qs-list", role: "listbox", "aria-label": "Results" });
  const empty = h("p", { class: "qs-empty", hidden: true });

  const preview = () => {
    const t = shown[at]?.preview;
    root.dataset.scene = t ?? hooks.prefs().theme;
    // (and the room behind the window clears, to see it)
    d.el.classList.toggle("previewing", !!t);
  };
  const mark = (i: number, scroll = true) => {
    at = Math.max(0, Math.min(shown.length - 1, i));
    list.querySelectorAll(".qs-item").forEach((el, k) => {
      el.classList.toggle("on", k === at);
      el.setAttribute("aria-selected", String(k === at));
      if (k === at && scroll) el.scrollIntoView({ block: "nearest" });
    });
    input.setAttribute("aria-activedescendant", shown.length ? `qs-${at}` : "");
    preview();
  };
  const choose = (i: number) => {
    const item = shown[i];
    if (!item) return;
    chosen = true;
    d.close();
    if (item.kind !== "play") sfx("nav");
    item.run();
  };
  const draw = () => {
    const words = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    shown = words.length
      ? all.map(item => ({ item, s: score(item, words) })).filter(x => x.s > 0)
        .sort((a, b) => b.s - a.s || KIND_ORDER.indexOf(a.item.kind) - KIND_ORDER.indexOf(b.item.kind)).map(x => x.item).slice(0, 12)
      : suggestions(all, hooks);
    list.replaceChildren(...shown.map((item, i) => {
      const pic = item.cover ? h("span", { class: "qs-cover", style: { backgroundImage: `url("${item.cover}")` } })
        : item.pic ? h("span", { class: "qs-face" }, avatarImg(item.pic, 34))
        : item.preview ? h("span", { class: "qs-swatch scene-swatch", "data-scene": item.preview }, h("i"), h("i"))
        : h("span", { class: "qs-icon" }, icon(item.icon ?? "search", 20));
      const row = h("button", { class: "qs-item", id: `qs-${i}`, type: "button", role: "option", tabindex: "-1", "data-sfx": "" },
        pic,
        h("span", { class: "qs-text" }, h("b", null, item.label), item.note ? h("small", null, item.note) : null),
        KIND_LABEL[item.kind] ? h("span", { class: `qs-kind qs-${item.kind}` }, KIND_LABEL[item.kind]) : null);
      row.addEventListener("pointermove", () => { if (at !== i) mark(i, false); });
      row.addEventListener("click", () => choose(i));
      // (a controller moves the focus itself: the light follows it)
      row.addEventListener("focus", () => mark(i, false));
      // (a game's page is fetched ahead while it's pointed at)
      if (item.kind === "play") row.addEventListener("pointerenter", () => { const g = GAMES.find(x => item.label.endsWith(x.title)); if (g) prefetch(playUrl(g)); });
      return row;
    }));
    empty.hidden = shown.length > 0;
    empty.textContent = shown.length ? "" : `Nothing found for “${input.value.trim()}”`;
    list.hidden = !shown.length;
    mark(0);
  };

  input.addEventListener("input", draw);
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey && shown.length > 1)) { e.preventDefault(); mark(at + 1 >= shown.length ? 0 : at + 1); sfx("hover"); }
    else if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) { e.preventDefault(); mark(at - 1 < 0 ? shown.length - 1 : at - 1); sfx("hover"); }
    else if (e.key === "Enter") { e.preventDefault(); choose(at); }
    // (a search box would only clear itself: Esc closes the window straight away)
    else if (e.key === "Escape") { e.preventDefault(); d.close(); }
  });

  const hint = (keys: string[], text: string) => h("span", null, ...keys.map(k => h("kbd", null, k)), text);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  d.set(
    h("div", { class: "qs-box" }, icon("search", 22), input),
    list,
    empty,
    h("div", { class: "qs-foot", "aria-hidden": "true" }, hint(["↑", "↓"], "move"), hint(["enter"], "open"), hint(["esc"], "close"), h("span", { class: "qs-open-with" }, hint([mac ? "⌘" : "ctrl", "K"], "search from anywhere"))),
  );
  draw();
  d.open(() => {
    open = null;
    // only looking: your theme back
    if (!chosen || root.dataset.scene !== hooks.prefs().theme) root.dataset.scene = hooks.prefs().theme;
  });
  input.focus();
}

/** For the top bar: the search button. */
export function searchButton(hooks: SearchHooks): HTMLButtonElement {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  return h("button", { class: "qs-btn", type: "button", "aria-label": `Search (${mac ? "⌘" : "Ctrl+"}K)`, title: `Search (${mac ? "⌘" : "Ctrl+"}K)`, "data-sfx": "", onclick: () => openQuickSearch(hooks) }, icon("search", 20));
}

/** Ctrl+K / ⌘K anywhere. */
export function wireQuickSearch(hooks: SearchHooks): void {
  window.addEventListener("keydown", e => {
    if ((e.key ?? "").toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const top = document.querySelector("dialog[open]");
    if (top && !top.classList.contains("qs") && !top.classList.contains("guide")) return;
    e.preventDefault();
    (top as HTMLDialogElement | null)?.classList.contains("guide") && (top as HTMLDialogElement).close();
    openQuickSearch(hooks);
  });
}

