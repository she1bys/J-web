import { account, accountStats, recentActivity, timeAgo, type GameStats } from "@joanagame/shared";
import { CONTROL_LABELS, GAMES, formatDate, gameById, playUrl, type Game } from "../catalog/catalog";
import { link, navigate } from "../app/router";
import { h } from "../components/dom";
import { celebrateLink } from "../components/fx";
import { currentInput, focusEl, onInputChange, onPadButton, onPadMove } from "../components/gamepad";
import { icon } from "../components/icons";
import { sfx } from "../components/sound";
import { buttonCap } from "../components/buttonHint";
import { bg, genreChip, greetingWord, isNew, playLink, sectionHead, shortTime, tint, type View, type ViewContext } from "./parts";


const SELECTED_KEY = "jg.home.selected";

/**
 * The home screen, laid out like a games console: a row of game cards, and above it everything about
 * the one you're on (pointed at, tapped, or moved to with the keys or a controller), over a dimmed
 * picture of it. Pressing a card plays it.
 */
function consoleHome(ctx: ViewContext): HTMLElement {
  const games = [...GAMES].sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title));
  // Most recently played first, then the rest.
  const recent = recentActivity().map(a => a.game);
  games.sort((a, b) => {
    const ra = recent.indexOf(a.id), rb = recent.indexOf(b.id);
    return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
  });
  let stats: Record<string, GameStats> = {};
  let at = 0;
  try {
    const saved = sessionStorage.getItem(SELECTED_KEY);
    const i = games.findIndex(g => g.id === saved);
    if (i >= 0) at = i;
  } catch { /* private mode: start at the first */ }

  const s = ctx.account;
  const signedIn = s.status === "signed-in" || (s.status === "loading" && !!s.profile);
  const greeting = h("p", { class: "cx-hello" }, signedIn ? `${greetingWord()}, ${account.displayName}!` : `${greetingWord()}! Pick a game.`);

  // Two picture layers, so one can fade into the next.
  const layers = [h("div", { class: "cx-bg on" }), h("div", { class: "cx-bg" })];
  let front = 0;
  const backdrop = h("div", { class: "cx-backdrop", "aria-hidden": "true" }, layers, h("div", { class: "cx-shade" }));
  const info = h("div", { class: "cx-info", "aria-live": "polite" });

  const cards: HTMLElement[] = games.map((game, i) => {
    const a = celebrateLink(h("a", {
      class: "cx-card", href: playUrl(game), style: tint(game), "aria-label": `Play ${game.title}`, tabindex: i === at ? "0" : "-1",
      target: ctx.prefs.openIn === "new" ? "_blank" : null,
    },
    h("span", { class: "cx-art", style: bg(game.coverUrl) }),
    isNew(game) && h("span", { class: "sticker" }, "New"),
    h("span", { class: "cx-name" }, game.title)));
    a.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") select(i); });
    a.addEventListener("focus", () => select(i, false));
    // On a touch screen the first tap picks the game and shows it; the next one plays it.
    a.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") a.dataset.wasOn = String(at === i); });
    a.addEventListener("click", e => {
      if (a.dataset.wasOn === "false") {
        e.preventDefault();
        e.stopImmediatePropagation();
        select(i);
      }
      delete a.dataset.wasOn;
    }, { capture: true });
    return a;
  });
  const more = h("a", { class: "cx-card cx-more", href: link("games"), tabindex: "-1", "data-sfx": "nav", "aria-label": "All games" },
    h("span", { class: "cx-more-q", "aria-hidden": "true" }, icon("grid", 34)), h("span", { class: "cx-name" }, "All games"));
  more.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") select(games.length); });
  more.addEventListener("focus", () => select(games.length, false));
  cards.push(more);
  const shelf = h("div", { class: "cx-shelf", role: "list", "aria-label": "Your games" }, cards.map(c => h("div", { class: "cx-slot", role: "listitem" }, c)));

  const legend = h("div", { class: "cx-legend", "aria-hidden": "true" });
  const drawLegend = () => {
    const pad = currentInput() === "pad";
    const hint = (cap: HTMLElement | HTMLElement[], text: string) => h("span", { class: "hint" }, cap, h("span", null, text));
    const arrows = [h("span", { class: "cap cap-key" }, icon("chevronLeft", 14)), h("span", { class: "cap cap-key" }, icon("chevronRight", 14))];
    legend.replaceChildren(...[
      pad ? hint([buttonCap("lb"), buttonCap("rb")], "Pages") : hint(arrows, "Choose"),
      hint(buttonCap("a"), at < games.length ? "Play" : "Open"),
      at < games.length ? hint(buttonCap("y"), "Details") : null,
      pad ? hint(buttonCap("b"), "Back") : null,
      pad ? hint(buttonCap("start"), "Settings") : null,
    ].filter((x): x is HTMLElement => !!x));
  };

  const drawInfo = () => {
    const game: Game | undefined = games[at];
    if (!game) {
      info.style.removeProperty("--tint");
      info.replaceChildren(
        h("h1", { class: "cx-title" }, "All games"),
        h("p", { class: "cx-tag" }, "Every game here, with search and filters. More are on the way."),
        h("div", { class: "cx-actions" }, h("a", { class: "btn btn-lg btn-primary", href: link("games"), "data-sfx": "nav" }, icon("grid", 20), "See all games")));
      return;
    }
    info.style.setProperty("--tint", game.accent);
    const st = stats[game.id];
    const last = recentActivity().find(r => r.game === game.id);
    const played = st && st.play_seconds >= 60 ? `${shortTime(st.play_seconds)} played` : last ? "Played" : "Not played yet";
    const resume = last?.resume ?? "";
    info.replaceChildren(
      h("div", { class: "chips" }, isNew(game) && h("span", { class: "sticker" }, "New"), game.genres.slice(0, 3).map(genreChip)),
      h("h1", { class: "cx-title" }, game.title),
      h("div", { class: "cx-meta" },
        h("span", null, icon("clock", 16), played),
        last && h("span", null, icon("history", 16), timeAgo(last.at)),
        h("span", null, icon("calendar", 16), game.released.slice(0, 4)),
        h("span", null, icon("users", 16), game.players.label),
        game.offline && h("span", null, icon("offline", 16), "Offline"),
        h("span", { class: "cx-controls", "aria-label": game.controls.map(c => CONTROL_LABELS[c].label).join(", ") }, game.controls.map(c => icon(CONTROL_LABELS[c].icon, 16)))),
      h("p", { class: "cx-tag" }, game.tagline),
      h("ul", { class: "cx-features" }, game.features.slice(0, 4).map(f => h("li", null, h("span", { class: "cx-ic" }, icon(f.icon, 16)), f.title))),
      h("div", { class: "cx-actions" },
        playLink(game, ctx.prefs, { resume, label: resume && last ? `Continue ${last.title}`.slice(0, 32) : `Play` }),
        h("a", { class: "btn btn-lg", href: link(`games/${game.id}`), "data-sfx": "nav" }, icon("info", 20), "Details")));
  };

  const select = (i: number, withFocus = true) => {
    i = Math.max(0, Math.min(cards.length - 1, i));
    const changed = i !== at;
    at = i;
    cards.forEach((c, k) => {
      c.classList.toggle("on", k === i);
      c.tabIndex = k === i ? 0 : -1;
    });
    if (withFocus && document.activeElement && shelf.contains(document.activeElement) && document.activeElement !== cards[i]) focusEl(cards[i]);
    if (!changed && info.childElementCount) return;
    if (info.childElementCount) sfx("hover");
    try { sessionStorage.setItem(SELECTED_KEY, games[i]?.id ?? ""); } catch { /* fine */ }
    // Keep the chosen card in view inside the row.
    const slot = cards[i].parentElement!;
    const r = slot.getBoundingClientRect(), sr = shelf.getBoundingClientRect();
    if (r.left < sr.left + 8 || r.right > sr.right - 8) shelf.scrollBy({ left: r.left < sr.left + 8 ? r.left - sr.left - 24 : r.right - sr.right + 24, behavior: "smooth" });
    // The picture behind.
    const url = games[i]?.coverUrl ?? "";
    const next = layers[1 - front];
    next.style.backgroundImage = url ? `url("${url}")` : "none";
    next.classList.add("on");
    layers[front].classList.remove("on");
    front = 1 - front;
    drawInfo();
    drawLegend();
  };

  // Keys: left and right along the row.
  shelf.addEventListener("keydown", e => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      select(e.key === "Home" ? 0 : cards.length - 1);
      focusEl(cards[at]);
    } else if (step) {
      e.preventDefault();
      select(at + step);
      focusEl(cards[at]);
    } else if (e.key.toLowerCase() === "i" && games[at]) {
      navigate(`games/${games[at].id}`);
    }
  });

  const el = h("section", { class: "cx", "aria-label": "Your games" },
    backdrop,
    h("div", { class: "cx-top" }, greeting, info),
    shelf,
    legend);

  // Controller: left and right along the row, up to the buttons, down to the row again.
  const offMove = onPadMove(dir => {
    if (!el.isConnected) { offMove(); return false; }
    const active = document.activeElement as HTMLElement | null;
    const inShelf = !!active && shelf.contains(active);
    const inInfo = !!active && info.contains(active);
    if (!active || active === document.body || active.tagName === "MAIN") {
      focusEl(cards[at]);
      return true;
    }
    if (inShelf && (dir === "left" || dir === "right")) {
      select(at + (dir === "right" ? 1 : -1));
      focusEl(cards[at]);
      return true;
    }
    if (inShelf && dir === "up") {
      const btn = info.querySelector<HTMLElement>(".btn");
      if (btn) { focusEl(btn); window.scrollTo({ top: 0, behavior: "smooth" }); sfx("hover"); return true; }
    }
    if (inInfo && dir === "down") {
      focusEl(cards[at]);
      sfx("hover");
      return true;
    }
    return false;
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
    // A controller just woke up: start on the chosen game.
    const active = document.activeElement;
    if (currentInput() === "pad" && (!active || active === document.body || active.tagName === "MAIN")) focusEl(cards[at]);
  });

  select(at, false);
  cards[at].classList.add("on");
  if (currentInput() === "pad") requestAnimationFrame(() => focusEl(cards[at]));
  void accountStats().then(all => {
    stats = all;
    if (el.isConnected) drawInfo();
  });
  return el;
}

function continuePlaying(ctx: ViewContext): HTMLElement | null {
  const items = recentActivity().filter(a => gameById(a.game)).slice(0, 6);
  if (!items.length) return null;
  return h("section", { class: "section" },
    sectionHead("Jump back in"),
    h("div", { class: "rail" }, items.map(a => {
      const game = gameById(a.game)!;
      const card = h("a", { class: "resume", href: playUrl(game, a.resume ?? ""), style: tint(game) },
        h("span", { class: "resume-thumb", style: bg(game.coverUrl) }, h("span", { class: "resume-play" }, icon("play", 20))),
        h("span", { class: "resume-text" },
          h("b", null, a.title),
          h("small", null, a.detail),
          h("small", { class: "muted" }, `${game.title} · ${timeAgo(a.at)}`)));
      if (ctx.prefs.openIn === "new") card.target = "_blank";
      return celebrateLink(card);
    })),
  );
}

function whatsNew(): HTMLElement | null {
  const items = GAMES.flatMap(g => g.news.map(n => ({ ...n, game: g }))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  if (!items.length) return null;
  return h("section", { class: "section" },
    sectionHead("What's new"),
    h("div", { class: "news" }, items.map(n =>
      h("a", { class: "news-card", href: link(`games/${n.game.id}`), "data-sfx": "nav", style: tint(n.game) },
        h("time", { datetime: n.date }, formatDate(n.date)),
        h("b", null, n.title),
        h("p", null, n.text),
        h("small", null, n.game.title)))),
  );
}

export const HomeView: View = ctx => {
  return h("div", { class: "page home" },
    consoleHome(ctx),
    continuePlaying(ctx),
    whatsNew(),
  );
};
