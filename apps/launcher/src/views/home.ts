import { PLATFORM, account, accountStats, accountsEnabled, recentActivity, timeAgo } from "@joanagame/shared";
import { GAMES, formatDate, gameById, playUrl } from "../catalog/catalog";
import { link } from "../app/router";
import { openAuth } from "../components/authDialog";
import { Buddy } from "../components/buddy";
import { h } from "../components/dom";
import { celebrateLink } from "../components/fx";
import { icon } from "../components/icons";
import { phaseOf, planetStage } from "../components/planet";
import { bg, gameTile, genreChip, greetingWord, isNew, playLink, sectionHead, shortTime, soonTile, tint, type View, type ViewContext } from "./parts";

const PHASE_LINES = {
  dawn: "The sun's coming up. Early game?",
  day: "What a nice day to play!",
  dusk: "Ooh, the first stars are out.",
  night: "It's late... just one more game?",
};

function welcome(ctx: ViewContext): HTMLElement {
  const s = ctx.account;
  const signedIn = s.status === "signed-in" || (s.status === "loading" && !!s.profile);
  const name = signedIn ? account.displayName : "";
  const last = recentActivity().find(a => gameById(a.game));
  const lastGame = last ? gameById(last.game)! : GAMES[0];

  const buddy = new Buddy(signedIn ? s.profile?.avatar : null, {
    size: "lg",
    label: "Your character: poke to say hi",
    lines: () => [
      name ? `Hi, ${name}!` : "Hi there!",
      "Boop!",
      "Hehe, that tickles!",
      "Let's build something!",
      "Fancy a game of pool?",
      "Pick a game, any game!",
      PHASE_LINES[phaseOf()],
      ...(signedIn ? ["Looking good today!"] : ["Psst... you can change my colours on the Me page."]),
    ],
  });
  setTimeout(() => buddy.say(name ? `Hi, ${name}!` : "Hi! Poke me!", 3200), 700);

  const stage = planetStage({
    character: buddy.el,
    onPop: n => {
      if (n === 1) buddy.say("Pop! They come back, you know.");
      else if (n === 5) { buddy.react("spin"); buddy.say("Five blocks! You're a natural."); }
      else if (n === 15) buddy.say("Okay okay, you're the block-popping champion!");
    },
  });

  const resume = last && lastGame.id === last.game ? last.resume ?? "" : "";
  const play = lastGame
    ? celebrateLink(h("a", { class: "btn btn-accent btn-lg btn-play", href: playUrl(lastGame, resume), target: ctx.prefs.openIn === "new" ? "_blank" : null },
      icon("play", 22), h("span", null, last ? `Continue ${last.title}` : `Play ${lastGame.title}`)))
    : null;

  const stats = h("div", { class: "welcome-stats" });
  void accountStats().then(all => {
    const list = Object.values(all);
    const secs = list.reduce((t, x) => t + x.play_seconds, 0);
    if (!secs && !list.length) return;
    stats.replaceChildren(
      h("span", { class: "chip" }, icon("clock", 16), `${shortTime(secs)} played`),
      h("span", { class: "chip" }, icon("history", 16), `${list.reduce((t, x) => t + x.sessions, 0)} sessions`));
  });

  const second = signedIn
    ? h("a", { class: "btn btn-lg", href: link("profile"), "data-sfx": "nav" }, icon("palette", 20), "Dress me up")
    : accountsEnabled()
      ? h("button", { class: "btn btn-lg", type: "button", onclick: () => openAuth("signup") }, icon("heart", 20), "Make an account")
      : h("a", { class: "btn btn-lg", href: link("profile"), "data-sfx": "nav" }, icon("palette", 20), "Dress me up");

  const title = name
    ? h("h1", null, `${greetingWord()},`, h("br"), h("span", { class: "hi" }, `${name}!`))
    : h("h1", null, "Welcome to", h("br"), h("span", { class: "hi" }, PLATFORM.name));

  return h("section", { class: "welcome", "aria-label": "Welcome" },
    h("div", { class: "welcome-text" },
      title,
      h("p", null, name ? "Ready when you are." : `${PLATFORM.tagline}.`),
      h("div", { class: "welcome-actions" }, play, second),
      stats),
    h("div", { class: "welcome-stage" }, stage),
  );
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

/** One big card per game, newest first, turning over on its own every few seconds. */
function showcase(ctx: ViewContext): HTMLElement | null {
  const games = [...GAMES].sort((a, b) => b.released.localeCompare(a.released));
  if (!games.length) return null;
  const slides = games.map(game => {
    const details = link(`games/${game.id}`);
    return h("article", { class: "spot", style: tint(game), "aria-roledescription": "slide", "aria-label": game.title },
      h("a", { class: "spot-cover", href: details, "aria-label": `${game.title}: details`, "data-sfx": "nav", tabindex: "-1" },
        h("span", { class: "spot-img", style: bg(game.coverUrl) })),
      h("div", { class: "spot-body" },
        h("div", { class: "chips" }, isNew(game) && h("span", { class: "sticker" }, "New"), game.genres.slice(0, 2).map(genreChip)),
        h("h3", null, game.title),
        h("p", null, game.tagline),
        h("ul", { class: "spot-features" }, game.features.slice(0, 3).map(f => h("li", null, h("span", { class: "spot-ic" }, icon(f.icon, 18)), f.title))),
        h("div", { class: "spot-actions" },
          playLink(game, ctx.prefs, { label: `Play ${game.title}` }),
          h("a", { class: "btn btn-lg", href: details, "data-sfx": "nav" }, "Details"))));
  });

  let at = 0;
  let wait = 0;
  let paused = false;
  const dots = games.map((g, i) => h("button", { type: "button", class: "show-dot", style: tint(g), "aria-label": `Show ${g.title}`, "data-sfx": "pick", onclick: () => go(i, true) }));
  const stage = h("div", { class: "show-stage", "aria-live": "polite" }, slides[0]);
  const go = (i: number, byHand = false) => {
    const n = (i + games.length) % games.length;
    if (n === at) return;
    const dir = n > at || (at === games.length - 1 && n === 0 && !byHand) ? "next" : "prev";
    at = n;
    slides[n].classList.remove("in-next", "in-prev");
    void slides[n].offsetWidth;
    slides[n].classList.add(`in-${dir}`);
    stage.replaceChildren(slides[n]);
    dots.forEach((d, k) => d.setAttribute("aria-current", String(k === n)));
    if (byHand) wait = Date.now() + 15000;
  };
  dots[0].setAttribute("aria-current", "true");

  const many = games.length > 1;
  const el = h("section", { class: "section show", "aria-roledescription": "carousel", "aria-label": "Featured games" },
    sectionHead("Featured", many && h("div", { class: "show-nav" },
      h("button", { type: "button", class: "icon-btn sound-btn", "aria-label": "Previous game", "data-sfx": "pick", onclick: () => go(at - 1, true) }, icon("chevronLeft", 20)),
      h("button", { type: "button", class: "icon-btn sound-btn", "aria-label": "Next game", "data-sfx": "pick", onclick: () => go(at + 1, true) }, icon("chevronRight", 20)))),
    stage,
    many && h("div", { class: "show-dots" }, dots));

  // Swipe sideways to turn it over by hand.
  let sx = 0, sy = 0;
  stage.addEventListener("touchstart", e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener("touchend", e => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (many && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(at + (dx < 0 ? 1 : -1), true);
  }, { passive: true });

  // Turn over on its own, but not while someone is reading or pointing at it.
  el.addEventListener("pointerenter", () => (paused = true));
  el.addEventListener("pointerleave", () => (paused = false));
  el.addEventListener("focusin", () => (paused = true));
  el.addEventListener("focusout", () => (paused = false));
  if (many && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const timer = setInterval(() => {
      if (!el.isConnected) return void clearInterval(timer);
      if (paused || document.hidden || Date.now() < wait) return;
      go(at + 1);
    }, 7000);
  }
  return el;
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
    welcome(ctx),
    continuePlaying(ctx),
    showcase(ctx),
    h("section", { class: "section" },
      sectionHead("Games", h("a", { class: "more", href: link("games"), "data-sfx": "nav" }, "See all")),
      h("div", { class: "tiles" }, GAMES.map(g => gameTile(g, ctx.prefs)), soonTile())),
    whatsNew(),
  );
};
