import { PLATFORM, account, accountStats, accountsEnabled, recentActivity, timeAgo } from "@joanagame/shared";
import { GAMES, formatDate, gameById, playUrl } from "../catalog/catalog";
import { link } from "../app/router";
import { openAuth } from "../components/authDialog";
import { Buddy } from "../components/buddy";
import { h } from "../components/dom";
import { celebrateLink } from "../components/fx";
import { icon } from "../components/icons";
import { phaseOf, planetStage } from "../components/planet";
import { bg, gameTile, greetingWord, isNew, playLink, sectionHead, shortTime, soonTile, type View, type ViewContext } from "./parts";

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
    ? h("h1", null, `${greetingWord()},`, h("br"), `${name}!`)
    : h("h1", null, "Welcome to", h("br"), PLATFORM.name);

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
      const card = h("a", { class: "resume", href: playUrl(game, a.resume ?? "") },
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

/** The newest game gets a big card of its own for its first few weeks. */
function spotlight(ctx: ViewContext): HTMLElement | null {
  const game = [...GAMES].sort((a, b) => b.released.localeCompare(a.released))[0];
  if (!game || !isNew(game) || GAMES.length < 2) return null;
  const details = link(`games/${game.id}`);
  return h("section", { class: "section" },
    sectionHead("New game"),
    h("article", { class: "spot" },
      h("a", { class: "spot-cover", href: details, "aria-label": `${game.title}: details`, "data-sfx": "nav" },
        h("span", { class: "spot-img", style: bg(game.coverUrl) })),
      h("div", { class: "spot-body" },
        h("div", { class: "chips" }, h("span", { class: "sticker" }, "New"), game.genres.slice(0, 2).map(g => h("span", { class: "chip" }, g))),
        h("h3", null, game.title),
        h("p", null, game.tagline),
        h("ul", { class: "spot-features" }, game.features.slice(0, 3).map(f => h("li", null, icon(f.icon, 18), f.title))),
        h("div", { class: "spot-actions" },
          playLink(game, ctx.prefs, { label: `Play ${game.title}` }),
          h("a", { class: "btn btn-lg", href: details, "data-sfx": "nav" }, "Details")))));
}

function whatsNew(): HTMLElement | null {
  const items = GAMES.flatMap(g => g.news.map(n => ({ ...n, game: g }))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  if (!items.length) return null;
  return h("section", { class: "section" },
    sectionHead("What's new"),
    h("div", { class: "news" }, items.map(n =>
      h("a", { class: "news-card", href: link(`games/${n.game.id}`), "data-sfx": "nav" },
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
    spotlight(ctx),
    h("section", { class: "section" },
      sectionHead("Games", h("a", { class: "more", href: link("games"), "data-sfx": "nav" }, "See all")),
      h("div", { class: "tiles" }, GAMES.map(g => gameTile(g, ctx.prefs)), soonTile())),
    whatsNew(),
  );
};
