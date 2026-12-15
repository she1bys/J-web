import { PLATFORM, account, accountStats, recentActivity, timeAgo, type GameStats } from "@joanagame/shared";
import { CONTROL_LABELS, GAMES, formatDate, gameById, playUrl } from "../catalog/catalog";
import { link, navigate } from "../app/router";
import { myAvatarFrame } from "../components/avatar";
import { h } from "../components/dom";
import { launchGame, playOnClick } from "../components/launch";
import { currentInput, focusEl, moveFocus, onInputChange, onPadButton, onPadMove, topDialog, type Dir } from "../components/gamepad";
import { discordMark, icon } from "../components/icons";
import { openDiscord } from "../components/discord";
import { sfx } from "../components/sound";
import { trophyScore } from "../components/trophy";
import { trophyCounts } from "@joanagame/shared/trophies";
import { buttonCap } from "../components/buttonHint";
import { bg, greetingWord, isNew, shortTime, tint, type View, type ViewContext } from "./parts";
import { appSystems, offerDesktopApp, openDesktopApp } from "../components/desktopApp";

const SELECTED_KEY = "jg.home.selected";

/**
 * The home screen, a dashboard of tiles: the chosen game big in the middle (press it to play), your
 * games in a row under it (point at one, tap it or move to it to choose it), and around them you,
 * the game you played last, every game, settings and what's new. The tabs along the top
 * (home, games, me, settings) are the launcher's own, drawn to match on this page.
 */
function dashboard(ctx: ViewContext): HTMLElement {
  const games = [...GAMES].sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title));
  // Most recently played first, then the rest.
  const recent = recentActivity().filter(a => gameById(a.game));
  const played = recent.map(a => a.game);
  games.sort((a, b) => {
    const ra = played.indexOf(a.id), rb = played.indexOf(b.id);
    return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
  });
  let stats: Record<string, GameStats> = {};
  let at = 0;
  try {
    const i = games.findIndex(g => g.id === sessionStorage.getItem(SELECTED_KEY));
    if (i >= 0) at = i;
  } catch { /* private mode: start at the first */ }
  const newTab = ctx.prefs.openIn === "new";

  // ——— The big tile: the chosen game. Two pictures, so one can fade into the next.
  const layers = [h("span", { class: "df-art on" }), h("span", { class: "df-art" })];
  let front = 0;
  const info = h("span", { class: "df-info", "aria-live": "polite" });
  const feature = playOnClick(h("a", { class: "dt dt-feature", href: "#", target: newTab ? "_blank" : null },
    layers, h("span", { class: "df-shade" }), info), () => games[at]);
  const details = h("a", { class: "df-details", href: "#", "data-sfx": "nav", "data-pad-skip": "" }, icon("info", 18), h("span", null, "details"));
  // A click or a tap on the picture opens the game's page: only its green play button starts it.
  // (Enter, or A on a controller, on the tile itself still plays, as on a console.)
  feature.addEventListener("click", e => {
    if (e.detail === 0 || (e.target as Element).closest(".df-play")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (games[at]) navigate(`games/${games[at].id}`);
  }, { capture: true });
  const featureBox = h("div", { class: "dash-feature" }, feature, details);

  const drawFeature = () => {
    const game = games[at];
    if (!game) return;
    const st = stats[game.id];
    const last = recent.find(r => r.game === game.id);
    const time = st && st.play_seconds >= 60 ? `${shortTime(st.play_seconds)} played` : last ? `played ${timeAgo(last.at)}` : "not played yet";
    const resume = last?.resume ?? "";
    feature.href = playUrl(game, resume);
    feature.setAttribute("aria-label", `Play ${game.title}`);
    feature.style.setProperty("--tint", game.accent);
    details.href = link(`games/${game.id}`);
    details.setAttribute("aria-label", `${game.title}: details`);
    info.replaceChildren(
      h("span", { class: "df-kicker" }, isNew(game) ? "new · " : "", game.genres.slice(0, 2).join(" · ").toLowerCase()),
      h("span", { class: "df-title" }, game.title.toLowerCase()),
      h("span", { class: "df-tag" }, game.tagline),
      h("span", { class: "df-meta" },
        h("span", null, icon("clock", 15), time),
        h("span", null, icon("users", 15), game.players.label.toLowerCase()),
        h("span", { "aria-label": game.controls.map(c => CONTROL_LABELS[c].label).join(", ") }, game.controls.map(c => icon(CONTROL_LABELS[c].icon, 15)))),
      h("span", { class: "df-play" }, icon("play", 18), resume && last ? `continue ${last.title}`.toLowerCase().slice(0, 34) : "play"));
  };

  // ——— Your games, in a row under the big tile.
  const cards: HTMLAnchorElement[] = games.map((game, i) => {
    const a = playOnClick(h("a", {
      class: "dt dt-game", href: playUrl(game), style: tint(game), "aria-label": `Play ${game.title}`, target: newTab ? "_blank" : null,
    },
    h("span", { class: "dt-art", style: bg(game.coverSmall) }),
    isNew(game) && h("span", { class: "dt-new" }, "new"),
    h("span", { class: "dt-label" }, game.title.toLowerCase())), game);
    a.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") select(i); });
    a.addEventListener("focus", () => select(i));
    // A click or a tap picks the game and shows it big; on the one already picked, it opens the
    // game's page. Nothing starts from a stray click: that's the big tile's play button (or Enter,
    // or A on a controller, on a tile you've moved to).
    a.addEventListener("pointerdown", e => { a.dataset.wasOn = String(e.pointerType === "mouse" ? at === i && a.matches(":hover") : at === i); });
    a.addEventListener("click", e => {
      if (e.detail === 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (a.dataset.wasOn === "false") select(i);
      else navigate(`games/${game.id}`);
      delete a.dataset.wasOn;
    }, { capture: true });
    return a;
  });
  const row = h("div", { class: "dash-row", role: "list", "aria-label": "Your games" }, cards.map(c => h("div", { class: "dash-slot", role: "listitem" }, c)));

  const select = (i: number) => {
    i = Math.max(0, Math.min(games.length - 1, i));
    const changed = i !== at;
    at = i;
    cards.forEach((c, k) => c.classList.toggle("on", k === i));
    if (!changed && info.childElementCount) return;
    if (info.childElementCount) sfx("hover");
    try { sessionStorage.setItem(SELECTED_KEY, games[i].id); } catch { /* fine */ }
    const next = layers[1 - front];
    next.style.backgroundImage = games[i].coverUrl ? `url("${games[i].coverUrl}")` : "none";
    next.classList.add("on");
    layers[front].classList.remove("on");
    front = 1 - front;
    drawFeature();
    drawLegend();
  };

  // ——— Around them.
  const s = ctx.account;
  const signedIn = s.status === "signed-in" || (s.status === "loading" && !!s.profile);
  const myScore = trophyScore(trophyCounts());
  const me = h("a", { class: "dt dt-me", href: link("profile"), "data-sfx": "nav" },
    h("span", { class: "dt-kicker" }, greetingWord().toLowerCase()),
    myAvatarFrame("md"),
    h("span", { class: "dt-label" }, signedIn ? account.displayName.toLowerCase() : "guest",
      // (like a gamer card: your score and level under your name)
      h("small", { class: "dt-card" }, icon("trophy", 12), `${myScore.score}`, h("i", null, "·"), `level ${myScore.level}`)));

  const last = recent[0];
  let back: HTMLElement;
  if (last) {
    const game = gameById(last.game)!;
    back = playOnClick(h("a", { class: "dt dt-back", href: playUrl(game, last.resume ?? ""), style: tint(game), target: newTab ? "_blank" : null, "aria-label": `Jump back in: ${last.title}, ${game.title}` },
      h("span", { class: "dt-art", style: bg(game.coverSmall) }),
      h("span", { class: "dt-kicker" }, "jump back in"),
      h("span", { class: "dt-label" }, last.title.toLowerCase(), h("small", null, `${game.title.toLowerCase()} · ${timeAgo(last.at)}`))), game);
  } else {
    // nothing played yet: a game picked for you
    back = h("button", { class: "dt dt-dice", type: "button", "aria-label": "Surprise me: play a game picked for you" },
      h("span", { class: "dt-icon" }, icon("dice", 40)),
      h("span", { class: "dt-label" }, "surprise me"));
    back.addEventListener("click", () => {
      const game = games[Math.floor(Math.random() * games.length)];
      launchGame(game, playUrl(game), newTab);
    });
  }

  const all = h("a", { class: "dt dt-all", href: link("games"), "data-sfx": "nav" },
    h("span", { class: "dt-icon" }, icon("grid", 40)),
    h("span", { class: "dt-label" }, "all games", h("small", null, `${GAMES.length} to play`)));
  const settings = h("a", { class: "dt dt-settings", href: link("settings"), "data-sfx": "nav" },
    h("span", { class: "dt-icon" }, icon("gear", 36)),
    h("span", { class: "dt-label" }, "settings"));

  const news = GAMES.flatMap(g => g.news.map(item => ({ ...item, game: g }))).sort((a, b) => b.date.localeCompare(a.date))[0];
  const whatsNew = news
    ? h("a", { class: "dt dt-news", href: link(`games/${news.game.id}`), "data-sfx": "nav", style: tint(news.game) },
      h("span", { class: "dt-kicker" }, "what's new"),
      h("span", { class: "dt-news-title" }, news.title),
      h("span", { class: "dt-news-text" }, news.text),
      h("span", { class: "dt-news-art", style: bg(news.game.coverSmall) }),
      h("span", { class: "dt-label" }, news.game.title.toLowerCase(), h("small", null, formatDate(news.date))))
    : h("a", { class: "dt dt-news", href: link("games"), "data-sfx": "nav" }, h("span", { class: "dt-kicker" }, "what's new"), h("span", { class: "dt-label" }, "all games"));

  // ——— What the buttons do.
  const legend = h("div", { class: "dash-legend", "aria-hidden": "true" });
  function drawLegend(): void {
    const pad = currentInput() === "pad";
    const hint = (cap: HTMLElement | HTMLElement[], text: string) => h("span", { class: "hint" }, cap, h("span", null, text));
    legend.replaceChildren(...[
      pad ? hint([buttonCap("lb"), buttonCap("rb")], "tabs") : hint([h("span", { class: "cap cap-key" }, "["), h("span", { class: "cap cap-key" }, "]")], "tabs"),
      pad ? null : hint([h("span", { class: "cap cap-key" }, icon("chevronLeft", 14)), h("span", { class: "cap cap-key" }, icon("chevronRight", 14))], "move"),
      hint(buttonCap("a"), "select"),
      hint(buttonCap("y"), "details"),
      pad ? hint(buttonCap("b"), "back") : null,
    ].filter((x): x is HTMLElement => !!x));
  }

  const grid = h("div", { class: "dash-grid" },
    me, back, featureBox, all, settings, whatsNew, row);
  // ——— The bar along the foot: the platform's tagline, the app (Windows or Mac) and the community on Discord.
  const foot = h("footer", { class: "dash-foot" },
    h("span", { class: "dash-foot-brand" }, h("span", null, PLATFORM.tagline)),
    offerDesktopApp() && h("button", { type: "button", class: "foot-btn foot-app", "aria-label": `Get the ${PLATFORM.name} app for ${appSystems().replace(" and ", " or ")}`, "data-sfx": "open", onclick: openDesktopApp },
      h("span", { class: "foot-orb foot-orb-app", "aria-hidden": "true" }, icon("download", 18)), h("span", null, "get the app")),
    h("button", { type: "button", class: "foot-btn foot-discord", "aria-label": "Discord: chat with other players", "data-sfx": "", onclick: openDiscord },
      h("span", { class: "foot-orb", "aria-hidden": "true" }, discordMark(20)), h("span", null, "discord")));
  const el = h("section", { class: "dash-home", "aria-label": "Home" }, grid, legend, foot);

  // Moving with the arrow keys or a controller: the general nearest-in-that-direction, with a few
  // turns of the dashboard's own. Up from the big tile is the tabs (not the tile beside its top),
  // right from it is all games, down from it the chosen game in the row, and down from the tabs is the big tile again; along the tabs,
  // left and right. (The details button on the big tile is for the pointer, Tab and Y: arrows go
  // from the tile itself.)
  const turn = (dir: Dir): boolean => {
    const active = document.activeElement as HTMLElement | null;
    const tab = active?.closest<HTMLElement>(".pills .pill");
    if (tab) {
      const tabs = [...document.querySelectorAll<HTMLElement>(".pills .pill")];
      const next = dir === "down" ? feature : dir === "up" ? null : tabs[tabs.indexOf(tab) + (dir === "right" ? 1 : -1)];
      if (!next) return false;
      focusEl(next);
      return true;
    }
    // the bar at the foot: up goes back to the game you were on; left and right, along its buttons
    if (active?.closest(".dash-foot")) {
      if (dir === "up" && cards[at] && active.getBoundingClientRect().top - cards[at].getBoundingClientRect().bottom < 120) { focusEl(cards[at]); return true; }
      if (dir === "left" || dir === "right") {
        const btns = [...el.querySelectorAll<HTMLElement>(".dash-foot .foot-btn")];
        const next = btns[btns.indexOf(active) + (dir === "right" ? 1 : -1)];
        if (next) focusEl(next); else sfx("bump");
        return true;
      }
      return false;
    }
    // along the row of games: left and right go from game to game (and stop at the ends); up goes
    // to the tile straight above
    const card = cards.indexOf(active as HTMLAnchorElement);
    if (card >= 0) {
      if (dir === "left" || dir === "right") {
        const next = cards[card + (dir === "right" ? 1 : -1)];
        if (next) focusEl(next); else sfx("bump");
        return true;
      }
      if (dir === "up") {
        const r = active!.getBoundingClientRect(), mid = r.left + r.width / 2;
        let best: HTMLElement | null = null, bestD = Infinity;
        for (const t of grid.querySelectorAll<HTMLElement>(":scope > .dt, :scope > .dash-feature > .dt")) {
          const b = t.getBoundingClientRect();
          if (b.bottom > r.top + 4 || !b.width) continue;
          const d = (r.top - b.bottom) * 3 + (mid < b.left ? b.left - mid : mid > b.right ? mid - b.right : 0);
          if (d < bestD) { bestD = d; best = t; }
        }
        if (best) { focusEl(best); return true; }
      }
    }
    // up from any tile along the top goes to the tabs, as it does from the big tile
    const current = document.querySelector<HTMLElement>('.pills .pill[aria-current="page"]');
    if (dir === "up" && current?.offsetParent && active?.matches(".dash-grid .dt") && active.getBoundingClientRect().top - grid.getBoundingClientRect().top < 12) {
      focusEl(current);
      return true;
    }
    if (active === details) feature.focus({ preventScroll: true, focusVisible: true });
    if (document.activeElement === feature) {
      // (only where the layout puts them there: on narrower screens the tiles sit differently)
      const f = feature.getBoundingClientRect();
      if (dir === "right" && all.getBoundingClientRect().left < f.right - 4) return false;
      if (dir === "down" && cards[at] && cards[at].getBoundingClientRect().top - f.bottom > 48) return false;
      if (dir === "right") { focusEl(all); return true; }
      if (dir === "down" && cards[at]) { focusEl(cards[at]); return true; }
    }
    return false;
  };
  const keys = (e: KeyboardEvent) => {
    if (!el.isConnected) return void window.removeEventListener("keydown", keys);
    const active = document.activeElement as HTMLElement | null;
    const dir = ({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" } as Record<string, Dir>)[e.key];
    // Nothing chosen yet (the page has just opened): the arrows start on the chosen game's big tile.
    const nothing = !active || active === document.body || active.tagName === "MAIN";
    if (nothing && dir && !e.altKey && !e.ctrlKey && !e.metaKey && !topDialog()) {
      e.preventDefault();
      focusEl(feature);
      sfx("hover");
      return;
    }
    const here = nothing || (!!active && (el.contains(active) || !!active.closest(".pills")));
    if (dir && here) {
      if (turn(dir) || (el.contains(active) && moveFocus(dir))) { e.preventDefault(); sfx("hover"); }
    } else if ((e.key ?? "").toLowerCase() === "i" && here && games[at] && !active?.closest("input, textarea")) {
      navigate(`games/${games[at].id}`);
    }
  };
  window.addEventListener("keydown", keys);
  const offMove = onPadMove(dir => {
    if (!el.isConnected) { offMove(); return false; }
    if (!turn(dir)) return false;
    sfx("hover");
    return true;
  });
  const offButton = onPadButton(b => {
    if (!el.isConnected) { offButton(); return false; }
    if (b === "y" && games[at]) {
      navigate(`games/${games[at].id}`);
      return true;
    }
    return false;
  });
  const offInput = onInputChange(() => {
    if (!el.isConnected) return void offInput();
    drawLegend();
    // A controller just woke up: start on the big tile.
    const active = document.activeElement;
    if (currentInput() === "pad" && (!active || active === document.body || active.tagName === "MAIN")) focusEl(feature);
  });

  layers[0].style.backgroundImage = games[at]?.coverUrl ? `url("${games[at].coverUrl}")` : "none";
  // The big picture is the first thing you look at: ask for it now, ahead of everything else, and
  // the other games' big pictures once the page is idle, so moving along the row shows them at once.
  warm(games[at]?.coverUrl, "high");
  const later = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1200));
  if (!slowLink()) later(() => games.forEach(g => warm(g.coverUrl, "low")));
  cards[at]?.classList.add("on");
  drawFeature();
  drawLegend();
  if (currentInput() === "pad") requestAnimationFrame(() => focusEl(feature));
  void accountStats().then(got => {
    stats = got;
    if (el.isConnected) drawFeature();
  });
  return el;
}

export const HomeView: View = ctx => h("div", { class: "page home" }, dashboard(ctx));

/** The browser says data is precious (Data Saver on, or a 2G/3G link): fetch only what's shown. */
function slowLink(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c && (!!c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType ?? ""));
}

/** Start fetching a picture (kept in the browser's cache for when it's shown). */
const warmed = new Set<string>();
function warm(url: string | undefined, priority: "high" | "low"): void {
  if (!url || warmed.has(url)) return;
  warmed.add(url);
  const img = new Image();
  img.fetchPriority = priority;
  img.decoding = "async";
  img.src = url;
}
