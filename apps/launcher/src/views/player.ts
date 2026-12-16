import { accountStats, avatarImg, avatarInfo, social, type Friend, type GameStats, type PlayerCard } from "@joanagame/shared";
import { GAMES, formatDate, gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { empty, playLink, shortTime, type View } from "./parts";
import { ProfileView, levelBlock, recentPanel, statsCard, trophyBadges, trophyCase } from "./profile";
import { playerTrophies, trophyCounts, trophyProgress, trophySet, type EarnedTrophy } from "@joanagame/shared/trophies";
import { act, confirmRemove, signedOut, statusLine } from "./social";
import { forumActivityCard } from "./forums";
import { badgeCard, nameInsignia } from "./badges";
import { ghostBlock, ghostRows } from "../components/ghost";
import { aboutLine, tintCard } from "./cardBits";
import { cardOf, type CardInfo } from "@joanagame/shared/gamercard";

/**
 * Another player's profile (/players/<username>): their gamercard (big avatar on its lit stage,
 * name, when they joined, what they're doing if you're friends, and what you can do: message,
 * add, accept), their trophies, and their games with play time. Your own name shows your Me page.
 */
export const PlayerView: View = ctx => {
  const name = (ctx.route.parts[1] ?? "").replace(/^@/, "");
  const s = ctx.account;
  const signedIn = s.status === "signed-in" || (s.status === "loading" && !!s.profile);
  if (signedIn && s.profile && s.profile.username.toLowerCase() === name.toLowerCase()) return ProfileView(ctx);

  const back = h("a", { class: "back", href: link("social"), "data-sfx": "back" }, icon("chevronLeft", 18), "Friends");
  const page = h("div", { class: "page player-page", dataset: { section: "players" } }, back);
  document.title = `@${name}`;
  if (!signedIn) {
    page.append(signedOut());
    return page;
  }
  const body = h("div", null, ghostBlock(360, "card"));
  page.append(body);

  const load = (): void => void social.player(name).then(p => {
    if (!body.isConnected) return;
    if (!p) {
      body.replaceChildren(h("section", { class: "card card-pad" },
        empty("users", `Nobody called @${name}`, "Check the spelling, or find them with Add friend on the Social page.", h("a", { class: "btn btn-sm", href: link("social") }, "Back to friends"))));
      return;
    }
    document.title = `${p.display_name} (@${p.username})`;
    const stats: Promise<GameStats[] | null> = social.playerStats(p.id).catch(() => null);
    const trophies: Promise<EarnedTrophy[] | null> = playerTrophies(p.id).catch(() => null);
    const shelf = h("div", { class: "section" }, trophyCase([], p.display_name));
    void trophies.then(list => { if (list?.length && shelf.isConnected) shelf.replaceChildren(trophyCase(list, p.display_name)); });
    const card = gamercard(p, ctx.prefs, stats, trophies);
    // (the insignia beside their name follows a badge given or taken here)
    const redrawRank = () => card.querySelector(".name-insignia")?.replaceWith(nameInsignia(p.id, 30));
    const recent = recentPanel({ played: [], trophies, userId: p.id });
    void stats.then(list => {
      const played = (list ?? []).filter(g => gameById(g.game) && g.last_played).sort((a, b) => (b.last_played ?? "").localeCompare(a.last_played ?? "")).slice(0, 3);
      if (!played.length || !recent.isConnected) return;
      recent.replaceWith(recentPanel({ played: played.map(g => ({ game: g.game, detail: `${shortTime(g.play_seconds)} in all`, at: Date.parse(g.last_played!) })), trophies, userId: p.id }));
    });
    body.replaceChildren(
      card,
      recent,
      compareCard(p.display_name, stats, trophies),
      h("div", { class: "section" }, badgeCard(p, false, redrawRank)),
      shelf,
      h("div", { class: "section" }, statsCard(stats.then(list => Object.fromEntries((list ?? []).map(g => [g.game, g]))), `${p.display_name}'s games`, p.display_name)),
      h("div", { class: "section" }, forumActivityCard(p)));
  }).catch((e: Error) => {
    if (body.isConnected) body.replaceChildren(h("section", { class: "card card-pad" }, empty("offline", "Couldn't open this profile", e.message,
      h("button", { class: "btn btn-sm", type: "button", "data-sfx": "pick", onclick: () => { body.replaceChildren(ghostBlock(360, "card")); load(); } }, icon("refresh", 16), "Try again"))));
  });
  load();
  return page;
};

/** You and them: friends, asked one way or the other, or nothing yet. */
const relation = (id: string): Friend | undefined => {
  const st = social.state;
  return [...st.friends, ...st.incoming, ...st.outgoing].find(f => f.id === id);
};

function gamercard(p: PlayerCard, prefs: Parameters<View>[0]["prefs"], stats: Promise<GameStats[] | null>, trophies: Promise<EarnedTrophy[] | null>): HTMLElement {
  const card = h("div", { class: "me-avatar" });
  const stage = h("div", { class: "me-stage" });
  const title = h("h1", null, p.display_name);
  const status = h("p", { class: "pc-status", "aria-live": "polite" });
  const actions = h("div", { class: "pc-actions", "data-pad-row": "" });
  const numbers = h("div", { class: "pc-gamer" });
  const about = h("div", { class: "me-about" });
  let shownPic = -1;
  let theirCard: CardInfo | null = null;

  const showPic = (pic: number) => {
    if (pic === shownPic) return;
    const first = shownPic < 0;
    shownPic = pic;
    const a = avatarInfo(pic);
    card.replaceChildren(avatarImg(pic, 240, "avatar-pic"));
    stage.style.setProperty("--pic-a", a.colors[0]);
    stage.style.setProperty("--pic-b", a.colors[1]);
    if (theirCard) tintCard(stage, theirCard);
    if (!first) { card.classList.remove("flip"); void card.offsetWidth; card.classList.add("flip"); }
  };

  const btn = (label: string, ic: string, cls: string, run: (b: HTMLButtonElement) => void) =>
    h("button", { class: `btn ${cls}`, type: "button", onclick: (e: Event) => run(e.currentTarget as HTMLButtonElement) }, icon(ic, 18), label);

  let drawn = "";
  const draw = () => {
    const f = relation(p.id);
    if (f) showPic(f.pic);
    if (f && f.display_name !== title.textContent) title.textContent = f.display_name;
    // (only redraw when something you'd see changes, so a button isn't swapped under your finger)
    const key = `${f?.status ?? "none"}|${f?.status === "friend" ? statusLine(f) : ""}|${f?.online && f.playing ? f.playing : ""}`;
    if (key === drawn) return;
    drawn = key;

    if (f?.status === "friend") {
      status.className = `pc-status${f.online ? " on" : ""}`;
      status.replaceChildren(h("i", { class: "pc-dot", "aria-hidden": "true" }), statusLine(f));
    } else {
      status.className = "pc-status";
      status.replaceChildren(f?.status === "incoming" ? `${p.display_name} asked to be your friend` : f?.status === "outgoing" ? "Friend request sent" : "Not on your friends list");
    }

    const g = f?.status === "friend" && f.online && f.playing ? gameById(f.playing) : undefined;
    actions.replaceChildren(...[
      f?.status === "friend" && h("a", { class: "btn btn-accent", href: link(`social/${encodeURIComponent(p.username)}`), "data-sfx": "nav" }, icon("chat", 18), "Message"),
      g && playLink(g, prefs, { className: "btn", label: "Play too" }),
      f?.status === "incoming" && btn("Accept", "check", "btn-accent", b => void act(b, () => social.accept(f.link), `You and ${p.display_name} are friends`)),
      f?.status === "outgoing" && h("span", { class: "pc-state" }, icon("clock", 16), "Asked"),
      !f && btn("Add friend", "userPlus", "btn-accent", b => void act(b, async () => {
        const r = await social.add(p.username);
        toast(r === "accepted" ? `You and ${p.display_name} are friends` : `Friend request sent to ${p.display_name}`, "good");
        sfx("yay");
      })),
      f?.status === "friend" && btn("Remove", "trash", "btn-ghost", () => confirmRemove(f)),
    ].filter((x): x is HTMLElement => !!x));
  };

  showPic(p.pic);
  draw();
  // Live: becoming friends, coming online, starting a game, a new picture. (It's told at once,
  // before the card is on the page; once the card has gone, it stops listening.)
  let shown = false;
  const stop = social.subscribe(() => {
    if (stage.isConnected) shown = true;
    else if (shown) return void queueMicrotask(stop);
    draw();
  });

  // The gamercard's numbers, as on your own: trophies of each kind, level and score, then time and games.
  const fact = (ic: string, value: string, label: string) => h("li", null, icon(ic, 16), h("b", null, value), h("span", null, label));
  const facts = (list: GameStats[] | null) => {
    const games = (list ?? []).filter(g => gameById(g.game));
    return h("ul", { class: "me-facts", role: "list" },
      fact("clock", list ? shortTime(games.reduce((t, g) => t + g.play_seconds, 0)) : "–", "played"),
      fact("grid", list ? `${games.length}/${GAMES.length}` : "–", "games"));
  };
  const counts = (won: EarnedTrophy[] | null) => trophyCounts(won ?? []);
  numbers.replaceChildren(trophyBadges(counts(null)), h("div", { class: "me-gamer" }, levelBlock(counts(null)), facts(null)));
  void Promise.all([stats, trophies]).then(([list, won]) => {
    numbers.replaceChildren(trophyBadges(counts(won)), h("div", { class: "me-gamer" }, levelBlock(counts(won)), facts(list)));
  });

  // their motto, favourite game and card colour
  void cardOf(p.id).then(c => {
    theirCard = c;
    tintCard(stage, c);
    const line = aboutLine(c);
    if (line) about.replaceChildren(line);
  });
  stage.append(h("div", { class: "me-spot" }), h("div", { class: "me-avatar-wrap" }, h("div", { class: "me-avatar-frame" }, card), h("div", { class: "me-floor" })));
  return h("section", { class: "card me-card player-card", "aria-label": `${p.display_name}'s gamercard` },
    stage,
    h("div", { class: "me-side" },
      h("div", { class: "me-name" }, h("div", { class: "me-title-row" }, title, nameInsignia(p.id, 30)), h("p", { class: "muted" }, `@${p.username} · joined ${formatDate(p.joined)}`), status, about),
      numbers,
      actions));
}

/**
 * You and them, game by game: trophies won and time played side by side, the one ahead lit green
 * (each game a row; only games either of you has played).
 */
function compareCard(them: string, stats: Promise<GameStats[] | null>, trophies: Promise<EarnedTrophy[] | null>): HTMLElement {
  const body = h("div", { class: "cmp-body" }, ghostRows(3));
  const card = h("section", { class: "card card-pad cmp-card" },
    h("h2", { class: "card-title" }, icon("users", 18), `You and ${them}`), body);
  void Promise.all([stats, trophies, accountStats()]).then(([theirs, won, mine]) => {
    const rows = GAMES.map(g => {
      const total = trophySet(g.id)?.trophies.length ?? 0;
      const me = { got: trophyProgress(g.id).earned, secs: mine[g.id]?.play_seconds ?? 0, played: !!mine[g.id]?.last_played };
      const th = { got: (won ?? []).filter(t => t.game === g.id).length, secs: theirs?.find(x => x.game === g.id)?.play_seconds ?? 0, played: !!theirs?.find(x => x.game === g.id) };
      return { g, total, me, th };
    }).filter(r => r.me.played || r.th.played || r.me.got || r.th.got);
    if (!rows.length) { wrap.remove(); return; }
    const side = (who: string, got: number, total: number, secs: number, played: boolean, ahead: boolean, time = secs >= 60 ? shortTime(secs) : played ? "under a minute" : "not played") =>
      h("span", { class: `cmp-side${ahead ? " ahead" : ""}`, "aria-label": `${who}: ${total ? `${got} of ${total} trophies, ` : ""}${time}${secs >= 60 ? " played" : ""}` },
        total ? h("span", { class: "cmp-tro" }, icon("trophy", 13), h("b", null, `${got}/${total}`)) : null,
        total ? h("span", { class: "gs-bar", "aria-hidden": "true" }, h("i", { style: { width: `${Math.round((got / total) * 100)}%` } })) : null,
        h("small", null, time));
    body.replaceChildren(
      h("div", { class: "cmp-head", "aria-hidden": "true" }, h("span"), h("b", null, "You"), h("b", null, them)),
      ...rows.map(({ g, total, me, th }) => {
        const score = (x: typeof me) => x.got * 1e7 + x.secs;
        return h("a", { class: "cmp-row", href: link(`games/${g.id}`), "data-sfx": "nav" },
          h("span", { class: "cmp-game" }, h("span", { class: "thumb", style: { backgroundImage: `url("${g.coverSmall}")` } }), h("b", null, g.title)),
          side("You", me.got, total, me.secs, me.played, score(me) > score(th)),
          side(them, th.got, total, th.secs, th.played, score(th) > score(me)));
      }));
    // (come from "Compare" on a mini gamercard: straight to it)
    if (new URLSearchParams(location.search).has("compare")) requestAnimationFrame(() => card.scrollIntoView({ behavior: "smooth", block: "center" }));
  });
  const wrap = h("div", { class: "section" }, card);
  return wrap;
}
