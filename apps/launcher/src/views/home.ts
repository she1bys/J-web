import {
  PLATFORM, account, accountStats, recentActivity, timeAgo, type GameStats,
} from "@joanagame/shared";
import { GAMES, formatDate, gameById, playUrl } from "../catalog/catalog";
import { link } from "../app/router";
import { openAuth } from "../components/authDialog";
import { avatar } from "../components/avatar";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { bg, empty, gameCard, greetingWord, hero, sectionHead, shortTime, soonCard, type View, type ViewContext } from "./parts";

function continuePlaying(ctx: ViewContext): HTMLElement | null {
  const items = recentActivity().filter(a => gameById(a.game)).slice(0, 8);
  if (!items.length) return null;
  return h("section", { class: "section" },
    sectionHead("Continue playing"),
    h("div", { class: "rail" }, items.map(a => {
      const game = gameById(a.game)!;
      const card = h("a", { class: "card resume-card", href: playUrl(game, a.resume ?? "") },
        h("span", { class: "resume-thumb", style: bg(game.coverUrl) }, icon("play", 26)),
        h("span", { style: { minWidth: "0" } },
          h("b", null, a.title),
          h("small", null, `${game.title} · ${a.detail}`),
          h("small", null, timeAgo(a.at))));
      if (ctx.prefs.openIn === "new") card.target = "_blank";
      return card;
    })),
  );
}

function whatsNew(): HTMLElement {
  const items = GAMES.flatMap(g => g.news.map(n => ({ ...n, game: g })))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
  return h("section", { class: "section" },
    sectionHead("What's new"),
    items.length
      ? h("div", { class: "card card-pad news" }, items.map(n =>
        h("article", { class: "news-item" },
          h("time", { datetime: n.date }, formatDate(n.date)),
          h("div", null,
            h("h3", null, h("a", { href: link(`games/${n.game.id}`), class: "badge badge-ink", style: { textDecoration: "none" } }, n.game.title), n.title),
            h("p", null, n.text)))))
      : empty("info", "No news yet", "Updates to games will show up here."),
  );
}

function totals(stats: Record<string, GameStats>) {
  const list = Object.values(stats);
  return {
    seconds: list.reduce((s, x) => s + (x.play_seconds || 0), 0),
    sessions: list.reduce((s, x) => s + (x.sessions || 0), 0),
    games: list.filter(x => x.play_seconds > 0 || x.sessions > 0).length,
  };
}

function statTiles(): HTMLElement {
  const box = h("div", { class: "stats" },
    [0, 1, 2].map(() => h("div", { class: "stat skeleton", style: { height: "72px" } })));
  void accountStats().then(s => {
    const t = totals(s);
    box.replaceChildren(
      h("div", { class: "stat" }, h("b", null, shortTime(t.seconds)), h("span", null, "Play time")),
      h("div", { class: "stat" }, h("b", null, String(t.sessions)), h("span", null, "Sessions")),
      h("div", { class: "stat" }, h("b", null, String(t.games)), h("span", null, t.games === 1 ? "Game played" : "Games played")),
    );
  });
  return box;
}

function accountCard(ctx: ViewContext): HTMLElement {
  const s = ctx.account;
  if (s.status === "signed-in" || (s.status === "loading" && s.profile)) {
    const p = s.profile;
    return h("section", { class: "card card-pad me-card", "aria-label": "Your account" },
      h("div", { class: "me" }, avatar(p?.avatar, "md"),
        h("div", { style: { minWidth: "0" } },
          h("b", null, account.displayName),
          h("small", null, p ? `@${p.username}` : s.email ?? ""))),
      statTiles(),
      h("div", { class: "actions" },
        h("a", { class: "btn btn-sm", href: link("profile") }, icon("user", 16), "Profile"),
        h("a", { class: "btn btn-sm", href: link("settings") }, icon("gear", 16), "Settings")),
    );
  }
  const off = s.status === "disabled";
  return h("section", { class: "card card-pad guest-card", "aria-label": "Account" },
    h("h2", null, off ? "Playing as a guest" : "Make it yours"),
    h("p", null, off
      ? "Your progress is saved on this device. Accounts are coming soon."
      : `One free ${PLATFORM.name} account for every game.`),
    h("ul", { class: "perks" },
      h("li", null, icon("cloud", 18), "Worlds saved in the cloud"),
      h("li", null, icon("user", 18), "Your name and avatar everywhere"),
      h("li", null, icon("clock", 18), "Play time on your profile")),
    !off && h("div", { class: "actions", style: { display: "flex", gap: "10px", flexWrap: "wrap" } },
      h("button", { class: "btn", type: "button", onclick: () => openAuth("signup") }, "Create account"),
      h("button", { class: "btn btn-ghost", type: "button", onclick: () => openAuth("signin") }, "Sign in")),
  );
}

function tipsCard(): HTMLElement {
  return h("section", { class: "card card-pad", "aria-label": "Good to know" },
    h("h2", { class: "card-title" }, icon("info", 18), "Good to know"),
    h("ul", { class: "tips" },
      h("li", null, icon("offline", 18), h("span", null, "Games keep working without internet once you've opened them.")),
      h("li", null, icon("download", 18), h("span", null, "Add ", PLATFORM.name, " to your home screen to play full screen like an app.")),
      h("li", null, icon("gamepad", 18), h("span", null, "Plug in a controller or play with touch: every game supports both.")),
      h("li", null, icon("shield", 18), h("span", null, "Your email is never shown to other players."))),
  );
}

export const HomeView: View = ctx => {
  const featured = GAMES[0];
  const signedIn = ctx.account.status === "signed-in" || (ctx.account.status === "loading" && !!ctx.account.profile);
  const name = signedIn ? account.displayName : null;
  return h("div", { class: "page" },
    h("header", { class: "greeting" },
      h("div", null,
        h("h1", null, name ? `${greetingWord()}, ${name}` : `Welcome to ${PLATFORM.name}`),
        h("p", null, name ? "Pick up where you left off, or try something new." : `${PLATFORM.tagline}. ${GAMES.length} ${GAMES.length === 1 ? "game" : "games"} ready to play.`))),
    h("div", { class: "home-grid" },
      h("div", null,
        featured ? hero(featured, ctx.prefs, { kicker: "Featured", details: true }) : empty("grid", "No games yet", "Games appear here once they're added."),
        continuePlaying(ctx),
        h("section", { class: "section" },
          sectionHead("Games", h("a", { class: "more", href: link("games") }, "See all")),
          h("div", { class: "game-grid" }, GAMES.map(gameCard), soonCard())),
        whatsNew()),
      h("aside", { class: "home-side" }, accountCard(ctx), tipsCard())),
  );
};
