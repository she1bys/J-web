import { PLATFORM, accountStats, accountsEnabled, avatarImg, formatPlayTime, recentActivity, social, timeAgo, type GameStats, type SocialState } from "@joanagame/shared";
import { earnedTrophies, trophyProgress, trophySet } from "@joanagame/shared/trophies";
import { boardThreads, forumBoards, forumsEnabled } from "@joanagame/shared/forums";
import { ghostBlock, ghostRows } from "../components/ghost";
import { gameTrophies } from "../components/trophyList";
import { CONTROL_LABELS, formatDate, gameById, playUrl, type Control, type Game } from "../catalog/catalog";
import { link } from "../app/router";
import { append, h } from "../components/dom";
import { icon } from "../components/icons";
import { openLightbox } from "../components/lightbox";
import { empty, hero, playLink, sectionHead, tint, type View, type ViewContext } from "./parts";
import { playOnClick } from "../components/launch";
import { NotFoundView } from "./notFound";
import { isIOS } from "../app/install";
import { toast } from "../components/toast";
import { pivot } from "../components/pivot";

/** Send the game's page to someone: the share sheet where there is one, else the link is copied. */
async function share(game: Game, btn: HTMLButtonElement): Promise<void> {
  const url = location.href;
  const data = { title: `${game.title} on ${PLATFORM.name}`, text: game.tagline, url };
  if (navigator.share && navigator.canShare?.(data) !== false) {
    try { await navigator.share(data); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    // Said on the button you pressed, then back to Share.
    btn.replaceChildren(icon("check", 18), "Link copied");
    btn.classList.add("btn-done");
    window.setTimeout(() => { btn.replaceChildren(icon("external", 18), "Share"); btn.classList.remove("btn-done"); }, 2500);
  } catch {
    toast("Couldn't copy the link", "bad");
  }
}

/** Each friend's games, asked once a visit (a few friends at a time is plenty for this panel). */
const statsOf = new Map<string, Promise<GameStats[] | null>>();
const friendStats = (id: string) => {
  let p = statsOf.get(id);
  if (!p) statsOf.set(id, p = social.playerStats(id).catch(() => null));
  return p;
};

/**
 * Friends and this game: those in it right now first, each a way to their chat, then friends who
 * have played it, the latest first (hidden while there are none).
 */
function friendsCard(game: Game): HTMLElement | null {
  if (!accountsEnabled()) return null;
  const list = h("div", { class: "fh-list" });
  const box = h("section", { class: "card card-pad friends-here", hidden: true },
    h("h2", { class: "card-title" }, icon("users", 18), "Friends"), list);
  let shown = "";
  let once = false;
  let off = () => {};
  const row = (f: SocialState["friends"][number], now: boolean, note: string) =>
    h("a", { class: "fh-row", href: link(`social/${f.username}`), "data-sfx": "nav", "aria-label": `${f.display_name}, ${note}: open your chat` },
      h("span", { class: `gpic${f.online ? " on" : ""}`, style: { "--px": "36px" } }, avatarImg(f.pic, 36), f.online && h("i", { class: "gpic-dot" })),
      h("span", { class: "fh-name" }, f.display_name, h("small", { class: now ? "fh-now" : "" }, note)),
      icon("chat", 18));
  const draw = (s: SocialState) => {
    if (once && !box.isConnected) return void off();
    if (box.isConnected) once = true;
    const friends = s.friends.filter(f => f.status === "friend");
    const here = friends.filter(f => f.online && f.playing === game.id);
    const key = friends.map(f => `${f.id}:${here.includes(f)}`).join() || "-";
    if (key === shown) return;
    shown = key;
    const draw2 = (played: { f: SocialState["friends"][number]; st: GameStats }[]) => {
      box.hidden = !here.length && !played.length;
      list.replaceChildren(
        ...here.map(f => row(f, true, "playing now")),
        ...played.slice(0, Math.max(0, 5 - here.length)).map(({ f, st }) =>
          row(f, false, [st.last_played ? `played ${timeAgo(Date.parse(st.last_played))}` : "has played it",
            st.play_seconds >= 60 && formatPlayTime(st.play_seconds)].filter(Boolean).join(" · "))));
    };
    draw2([]);
    const others = friends.filter(f => !here.includes(f)).slice(0, 12);
    void Promise.all(others.map(async f => ({ f, st: (await friendStats(f.id))?.find(x => x.game === game.id) }))).then(got => {
      if (shown !== key) return;
      draw2(got.filter((x): x is { f: typeof x.f; st: GameStats } => !!x.st)
        .sort((a, b) => (b.st.last_played ?? "").localeCompare(a.st.last_played ?? "")));
    });
  };
  off = social.subscribe(draw);
  return box;
}

/** The game's own forum board: its latest threads, and a way to start one (hidden without one). */
function forumCard(game: Game): HTMLElement | null {
  if (!forumsEnabled()) return null;
  const body = ghostRows(3, { pic: false });
  const box = h("section", { class: "card card-pad game-forum" },
    h("h2", { class: "card-title" }, icon("forum", 18), "From the forums"), body);
  void forumBoards().then(async boards => {
    const board = boards.find(b => b.game === game.id);
    if (!board) return void box.remove();
    const { threads } = await boardThreads(board.id, "active");
    const top = threads.slice(0, 3);
    body.replaceWith(h("div", { class: "gf-body" },
      top.length
        ? h("div", { class: "gf-list" }, top.map(t => h("a", { class: `gf-row${t.unread ? " unread" : ""}`, href: link(`forums/t/${t.id}`), "data-sfx": "nav" },
          h("b", null, t.title),
          h("small", null, `${t.replies} ${t.replies === 1 ? "reply" : "replies"} · ${timeAgo(Date.parse(t.lastPostAt))}`))))
        : h("p", { class: "gf-none" }, "No threads yet. Start the first one."),
      h("div", { class: "gf-foot" },
        h("a", { class: "btn btn-sm", href: link(`forums/${board.id}`), "data-sfx": "nav" }, icon("forum", 16), "All threads"),
        h("a", { class: "btn btn-sm", href: link(`forums/new?board=${encodeURIComponent(board.id)}`), "data-sfx": "nav" }, icon("plus", 16), "New thread"))));
  }).catch(() => box.remove());
  return box;
}

/** On a phone or tablet, a game you can't play by touch says what it needs before you tap Play. */
function touchNote(game: Game): HTMLElement | null {
  if (game.controls.includes("touch") || !matchMedia("(hover: none) and (pointer: coarse)").matches) return null;
  const needs = game.controls.includes("gamepad") && game.controls.includes("keyboard") ? "a controller or a keyboard"
    : game.controls.includes("gamepad") ? "a controller" : "a keyboard";
  const how = isIOS() ? " Connect one in your iPhone or iPad's Settings, under Bluetooth." : " Connect one over Bluetooth first.";
  return h("p", { class: "note touch-note" }, icon("gamepad", 16), h("span", null, `This game isn't made for touch screens: it needs ${needs}.${how}`));
}

/** Show key names like "WASD" or "Space" as keys; everything else as text. */
function keys(text: string): HTMLElement {
  const parts = text.split(/(\[[^\]]+\])/g).filter(Boolean);
  return h("span", null, parts.map(p => (p.startsWith("[") ? h("kbd", null, p.slice(1, -1)) : p)));
}

function howToPlay(game: Game): HTMLElement {
  const body = h("div");
  const controls = game.controls;
  const tabs = h("div", { class: "tabs", role: "tablist" });
  const show = (c: Control) => {
    tabs.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.c === c)));
    body.replaceChildren(h("table", { class: "howto" },
      h("tbody", null, game.howToPlay.filter(r => r[c]).map(r => h("tr", null, h("th", { scope: "row" }, r.action), h("td", null, keys(r[c])))))));
  };
  for (const c of controls) {
    tabs.append(h("button", { type: "button", role: "tab", class: "tab", dataset: { c, sfx: "pick" }, onclick: () => show(c) },
      icon(CONTROL_LABELS[c].icon, 18), CONTROL_LABELS[c].label));
  }
  // Start on the tab that fits this device.
  const touch = matchMedia("(pointer: coarse)").matches;
  const pad = navigator.getGamepads?.().some(Boolean);
  show(pad && controls.includes("gamepad") ? "gamepad" : touch && controls.includes("touch") ? "touch" : controls[0]);
  return h("div", { class: "card card-pad" }, tabs, body);
}

/** The game's trophies: how far along you are, then every one (earned first), with how to win it. */
function trophiesSection(game: Game): HTMLElement | false {
  const earned = earnedTrophies(game.id);
  const list = gameTrophies(game.id, earned);
  if (!list) return false;
  const p = trophyProgress(game.id, earned);
  return h("div", { id: "trophies" },
    h("div", { class: "card card-pad tg-card" },
      h("div", { class: "tg-head" },
        h("span", { class: "gs-bar", role: "progressbar", "aria-label": "Trophy progress", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(p.share * 100)) },
          h("i", { style: { width: `${Math.round(p.share * 100)}%` } })),
        h("b", null, `${Math.round(p.share * 100)}%`)),
      list));
}

/** Your progress: trophies, time played, and the places to carry on from. */
function progressCard(game: Game, ctx: ViewContext): HTMLElement {
  const body = h("div", null, ghostBlock(16, "gp-ghost"), ghostRows(2, { pic: false }));
  void accountStats().then(all => {
    const s = all[game.id];
    const recent = recentActivity().filter(a => a.game === game.id).slice(0, 3);
    const p = trophySet(game.id) ? trophyProgress(game.id) : null;
    body.replaceChildren();
    append(body, [
      p && h("a", { class: "gp-trophies", href: `${location.pathname}?tab=trophies`, "data-sfx": "nav", onclick: (e: MouseEvent) => {
        const tab = document.getElementById("pv-trophies");
        if (tab) { e.preventDefault(); tab.click(); tab.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
      } },
        h("span", { class: "gp-head" }, icon("trophy", 16), h("b", null, `${p.earned} of ${p.total} trophies`), h("small", null, `${Math.round(p.share * 100)}%`)),
        h("span", { class: "gs-bar", role: "progressbar", "aria-label": "Trophy progress", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(p.share * 100)) },
          h("i", { style: { width: `${Math.round(p.share * 100)}%` } }))),
      h("dl", { class: "facts" },
        h("div", null, h("dt", null, icon("clock", 16), "Play time"), h("dd", null, formatPlayTime(s?.play_seconds ?? 0))),
        h("div", null, h("dt", null, icon("calendar", 16), "Last played"), h("dd", null, s?.last_played ? timeAgo(new Date(s.last_played).getTime()) : "Never"))),
      recent.length > 0 && h("div", { class: "gp-resume" },
        h("b", null, "Continue"),
        recent.map(a => {
          const el = playOnClick(h("a", { class: "btn btn-sm", href: playUrl(game, a.resume ?? "") },
            icon("play", 14), h("span", null, a.title), h("small", null, timeAgo(a.at))), game);
          if (ctx.prefs.openIn === "new") el.target = "_blank";
          return el;
        })),
    ]);
  });
  const signedIn = ctx.account.status === "signed-in";
  return h("section", { class: "card card-pad game-progress" },
    h("h2", { class: "card-title" }, icon("trophy", 18), "Your progress"),
    body,
    !signedIn && ctx.account.status !== "disabled" &&
      h("p", { class: "note", style: { marginTop: "14px" } }, icon("cloud", 16), "Sign in to keep your progress in the cloud and play on any device."));
}

function infoCard(game: Game): HTMLElement {
  const row = (ic: string, label: string, value: string) => h("div", null, h("dt", null, icon(ic, 16), label), h("dd", null, value));
  return h("section", { class: "card card-pad" },
    h("h2", { class: "card-title" }, icon("info", 18), "Information"),
    h("dl", { class: "facts" },
      row("user", "Developer", game.developer),
      row("tag", "Version", game.version),
      row("calendar", "Released", formatDate(game.released)),
      row("history", "Updated", formatDate(game.updated)),
      row("users", "Players", game.players.label),
      row("grid", "Modes", game.modes.join(", ")),
      row("offline", "Works offline", game.offline ? "Yes" : "No"),
      row("cloud", "Saves", game.saves)),
    h("div", { style: { marginTop: "14px" } },
      h("b", { style: { fontSize: "13px", color: "var(--muted)", display: "block", marginBottom: "8px" } }, "Play with"),
      h("div", { class: "controls-list" }, game.controls.map(c =>
        h("span", { title: CONTROL_LABELS[c].label, "aria-label": CONTROL_LABELS[c].label }, icon(CONTROL_LABELS[c].icon, 18))))),
  );
}

export const GameView: View = ctx => {
  const game = gameById(ctx.route.parts[1] ?? "");
  if (!game) return NotFoundView(ctx);
  document.title = `${game.title} · ${PLATFORM.name}`;

  const top = hero(game, ctx.prefs, { className: "game-hero" });
  const actions = top.querySelector(".hero-actions");
  // With a controller, the page starts on Play.
  actions?.querySelector("a")?.setAttribute("data-pad-first", "");
  actions?.append(h("button", { class: "btn btn-lg hero-share", type: "button", "data-sfx": "pick", onclick: (e: Event) => void share(game, e.currentTarget as HTMLButtonElement) }, icon("external", 18), "Share"));

  return h("div", { class: "page game-page", style: tint(game) },
    h("a", { class: "back", href: link("games"), "data-sfx": "back" }, icon("chevronLeft", 18), "All games"),
    top,
    touchNote(game),
    h("div", { class: "game-layout" },
      // The game's page in pivots, as the console's Marketplace had them: one part at a time.
      pivot([
        { id: "overview", label: "Overview", icon: "info", build: () => [
          h("section", { class: "about" }, game.description.map(p => h("p", null, p))),
          h("section", { class: "section" },
            sectionHead("Screenshots", h("span", { class: "count" }, String(game.shots.length)), "image"),
            game.shots.length
              ? h("div", { class: "gallery" }, game.shots.map((s, i) =>
                h("button", { type: "button", class: "shot", "aria-label": `View screenshot: ${s.caption}`, "data-sfx": "open", onclick: () => openLightbox(game.shots, i) },
                  h("img", { src: s.small, srcset: `${s.small} 640w, ${s.url} 1280w`, sizes: "(min-width: 900px) 50vw, 100vw", alt: s.caption, loading: "lazy", decoding: "async" }), h("span", null, s.caption))))
              : empty("eye", "No screenshots yet", "Screenshots will appear here.")),
          h("section", { class: "section" }, sectionHead("Features", undefined, "spark"),
            h("div", { class: "features" }, game.features.map(f =>
              h("div", { class: "feature" }, h("span", { class: "ic" }, icon(f.icon, 22)), h("div", null, h("b", null, f.title), h("p", null, f.text)))))),
        ] },
        ...(trophySet(game.id) ? [{ id: "trophies", label: "Trophies", icon: "trophy", count: (p => `${p.earned}/${p.total}`)(trophyProgress(game.id)), build: () => trophiesSection(game) }] : []),
        { id: "howto", label: "How to play", icon: "gamepad", build: () => howToPlay(game) },
        { id: "updates", label: "Updates", icon: "history", count: String(game.news.length), build: () => updates(game) },
      ], ctx.route.query.get("tab") ?? (location.hash === "#trophies" ? "trophies" : null), { label: game.title, className: "game-pivot" }),
      h("aside", { class: "game-aside" }, progressCard(game, ctx), friendsCard(game), forumCard(game), infoCard(game))),
    playDock(game, ctx, [actions]),
  );
};

/** The game's updates, newest first. On a phone only the latest few show until you ask for all. */
function updates(game: Game): HTMLElement {
  const SHOWN = 3;
  const list = h("div", { class: "card card-pad news" }, game.news.map((n, i) =>
    h("article", { class: "news-item", hidden: i >= SHOWN || null, "data-later": i >= SHOWN || null }, h("time", { datetime: n.date }, formatDate(n.date)),
      h("div", null, h("h3", null, n.title), h("p", null, n.text)))));
  const more = game.news.length > SHOWN && h("button", { class: "btn news-more", type: "button", "data-sfx": "" },
    `Show all ${game.news.length} updates`);
  if (more) more.addEventListener("click", () => {
    list.querySelectorAll<HTMLElement>("[data-later]").forEach(a => { a.hidden = false; });
    more.remove();
  });
  return h("div", null, list, more);
}

/**
 * On a phone the page is long and Play is at the top: once Play is out of sight a
 * strip docks above the tab bar with the game and its Play button (styles: pages.css).
 */
function playDock(game: Game, ctx: ViewContext, watch: (Element | null)[]): HTMLElement {
  const dock = h("div", { class: "play-dock", inert: true },
    h("span", { class: "play-dock-art", style: { backgroundImage: `url("${game.coverSmall}")` }, "aria-hidden": "true" }),
    h("span", { class: "play-dock-name" }, game.title.toLowerCase(), h("small", null, game.players.label.toLowerCase())),
    playLink(game, ctx.prefs, { className: "btn btn-accent play-dock-btn" }));
  if (!("IntersectionObserver" in window)) return dock;
  const seen = new Map<Element, boolean>();
  const io = new IntersectionObserver(entries => {
    if (!dock.isConnected && seen.size) return io.disconnect();
    // (the top Play counts as in sight while it's still below the screen's top)
    for (const e of entries) seen.set(e.target, e.isIntersecting || (e.target === watch[0] && e.boundingClientRect.top > 0));
    const show = [...seen.values()].every(v => !v);
    dock.classList.toggle("on", show);
    dock.inert = !show;
  });
  for (const el of watch) if (el) io.observe(el);
  return dock;
}
