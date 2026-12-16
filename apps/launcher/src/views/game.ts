import { PLATFORM, accountStats, accountsEnabled, avatarImg, formatPlayTime, myAvatar, recentActivity, social, timeAgo, type GameStats, type SocialState } from "@joanagame/shared";
import { friendStats, friendTrophies, friendsReady } from "../components/friendData";
import { earnedTrophies, trophyProgress, trophySet } from "@joanagame/shared/trophies";
import { boardThreads, forumBoards, forumsEnabled } from "@joanagame/shared/forums";
import { ghostBlock, ghostRows } from "../components/ghost";
import { aimNext, gameTrophies } from "../components/trophyList";
import { CONTROL_LABELS, formatDate, gameById, playUrl, type Control, type Game } from "../catalog/catalog";
import { link } from "../app/router";
import { append, h } from "../components/dom";
import { icon } from "../components/icons";
import { openLightbox } from "../components/lightbox";
import { empty, hero, playLink, sectionHead, shortTime, tint, type View, type ViewContext } from "./parts";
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

type Who = { id: string; name: string; pic: number; online: boolean; username: string | null; st?: GameStats; got: number };
type Board = "lately" | "trophies" | "time";

/**
 * Friends and this game. At the top, those in it right now (each a way to their chat). Under them,
 * a leaderboard with three views: who played it lately, the most trophies, the most time played
 * (you're in the last two, so you can see where you stand). Hidden while no friend has played it.
 */
function friendsCard(game: Game, ctx: ViewContext): HTMLElement | null {
  if (!accountsEnabled() || ctx.account.status !== "signed-in") return null;
  const now = h("div", { class: "fh-list" });
  const list = h("div", { class: "fh-list lb-list", role: "list" });
  const total = trophySet(game.id)?.trophies.length ?? 0;
  let mode: Board = "lately";
  let rows: Who[] = [];
  const tabs = h("div", { class: "segmented lb-tabs", role: "group", "aria-label": "Leaderboard" });
  const box = h("section", { class: "card card-pad friends-here", hidden: true },
    h("h2", { class: "card-title" }, icon("users", 18), "Friends"), now, tabs, list);

  const drawBoard = () => {
    tabs.replaceChildren(...([["lately", "Lately"], ...(total ? [["trophies", "Trophies"]] : []), ["time", "Time"]] as [Board, string][]).map(([v, label]) =>
      h("button", { type: "button", "aria-pressed": String(v === mode), "data-sfx": "tab", onclick: () => { mode = v; drawBoard(); } }, label)));
    const friendsOnly = rows.filter(r => r.username);
    const shown = mode === "lately"
      ? friendsOnly.filter(r => r.st?.last_played).sort((a, b) => (b.st!.last_played ?? "").localeCompare(a.st!.last_played ?? ""))
      : mode === "trophies"
        ? rows.filter(r => r.got > 0 || r.st).sort((a, b) => b.got - a.got || (b.st?.play_seconds ?? 0) - (a.st?.play_seconds ?? 0))
        : rows.filter(r => r.st).sort((a, b) => (b.st?.play_seconds ?? 0) - (a.st?.play_seconds ?? 0));
    const value = (r: Who) => mode === "lately" ? (r.st?.last_played ? timeAgo(Date.parse(r.st.last_played)) : "")
      : mode === "trophies" ? `${r.got}/${total}` : shortTime(r.st?.play_seconds ?? 0);
    list.replaceChildren(...shown.slice(0, 6).map((r, i) => {
      const inner = [
        mode !== "lately" && h("span", { class: "lb-rank", "aria-hidden": "true" }, String(i + 1)),
        h("span", { class: `gpic${r.online ? " on" : ""}`, style: { "--px": "36px" }, "data-player": r.username ?? null }, avatarImg(r.pic, 36), r.online && h("i", { class: "gpic-dot" })),
        h("span", { class: "fh-name" }, r.username ? r.name : "You",
          h("small", null, mode === "lately" ? (r.st && r.st.play_seconds >= 60 ? `${formatPlayTime(r.st.play_seconds)} in all` : "has played it") : mode === "trophies" ? "trophies" : "played")),
        h("b", { class: "lb-value" }, value(r)),
      ];
      const label = `${mode === "lately" ? "" : `${i + 1}. `}${r.username ? r.name : "You"}: ${value(r)}`;
      return r.username
        ? h("a", { class: "fh-row lb-row", role: "listitem", href: link(`social/${encodeURIComponent(r.username)}`), "data-sfx": "nav", "aria-label": label }, inner)
        : h("div", { class: "fh-row lb-row lb-me", role: "listitem", "aria-label": label }, inner);
    }));
    const any = friendsOnly.some(r => r.st || r.got);
    tabs.hidden = list.hidden = !any;
    box.hidden = !any && !now.childElementCount;
  };

  let shown = "";
  let once = false;
  let off = () => {};
  const drawNow = (s: SocialState) => {
    if (once && !box.isConnected) return void off();
    if (box.isConnected) once = true;
    const here = s.friends.filter(f => f.status === "friend" && f.online && f.playing === game.id);
    const key = here.map(f => f.id + f.pic).join() || "-";
    if (key === shown) return;
    shown = key;
    now.replaceChildren(...here.map(f => h("a", { class: "fh-row", href: link(`social/${encodeURIComponent(f.username)}`), "data-sfx": "nav", "aria-label": `${f.display_name}, playing now: open your chat` },
      h("span", { class: "gpic on", style: { "--px": "36px" }, "data-player": f.username }, avatarImg(f.pic, 36), h("i", { class: "gpic-dot" })),
      h("span", { class: "fh-name" }, f.display_name, h("small", { class: "fh-now" }, "playing now")),
      icon("chat", 18))));
    now.hidden = !here.length;
    drawBoard();
  };
  off = social.subscribe(drawNow);

  void friendsReady(12).then(async friends => {
    const got = await Promise.all(friends.map(async f => {
      const [st, tr] = await Promise.all([friendStats(f.id), friendTrophies(f.id)]);
      return { id: f.id, name: f.display_name, pic: f.pic, online: f.online, username: f.username, st: st?.find(x => x.game === game.id), got: (tr ?? []).filter(t => t.game === game.id).length };
    }));
    const mine = (await accountStats())[game.id];
    rows = [...got, { id: "me", name: "You", pic: myAvatar(), online: false, username: null, st: mine?.last_played || mine?.play_seconds ? mine : undefined, got: earnedTrophies(game.id).length }];
    drawBoard();
  });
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
  // friends who have each one: their faces under it
  void friendsReady(12).then(friends => Promise.all(friends.map(async f => ({ f, list: (await friendTrophies(f.id)) ?? [] })))).then(all => {
    for (const li of list.querySelectorAll<HTMLElement>(".tg-t")) {
      const who = all.filter(x => x.list.some(t => t.game === game.id && t.id === li.dataset.id)).map(x => x.f);
      const slot = li.querySelector<HTMLElement>(".tg-who");
      if (!slot || !who.length) continue;
      slot.hidden = false;
      slot.setAttribute("aria-label", `Friends who have it: ${who.map(f => f.display_name).join(", ")}`);
      slot.title = who.map(f => f.display_name).join(", ");
      slot.replaceChildren(...who.slice(0, 4).map(f => avatarImg(f.pic, 22)),
        h("span", null, who.length === 1 ? `${who[0]!.display_name} has it` : `${who.length} friends have it`));
    }
  });
  return h("div", { id: "trophies" },
    h("div", { class: "card card-pad tg-card" },
      h("div", { class: "tg-head" },
        h("span", { class: "gs-bar", role: "progressbar", "aria-label": "Trophy progress", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(p.share * 100)) },
          h("i", { style: { width: `${Math.round(p.share * 100)}%` } })),
        h("b", null, `${Math.round(p.share * 100)}%`)),
      list));
}

/** The two or three trophies of this game closest to done (or most players have): what to go for. */
function aimCard(game: Game): HTMLElement | null {
  const list = trophySet(game.id) ? aimNext({ game: game.id, max: 3 }) : null;
  return list && h("section", { class: "card card-pad aim-card" },
    h("h2", { class: "card-title" }, icon("target", 18), "Aim for next"), list);
}

/** Your progress: trophies, time played, and older places to carry on from (the latest is the hero's). */
function progressCard(game: Game, ctx: ViewContext): HTMLElement {
  const body = h("div", null, ghostBlock(16, "gp-ghost"), ghostRows(2, { pic: false }));
  void accountStats().then(all => {
    const s = all[game.id];
    // the latest is the hero's Continue, so here only the ones before it
    const recent = recentActivity().filter(a => a.game === game.id).slice(1, 4);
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
        h("div", null, h("dt", null, icon("clock", 16), "Play time"), h("dd", null, formatPlayTime(s?.play_seconds ?? 0, !!s?.last_played))),
        h("div", null, h("dt", null, icon("calendar", 16), "Last played"), h("dd", null, s?.last_played ? timeAgo(new Date(s.last_played).getTime()) : "Never"))),
      recent.length > 0 && h("div", { class: "gp-resume" },
        h("b", null, "Or carry on from"),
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
  // Played it before: Continue (straight back into what you were doing) leads, and Play starts afresh.
  const last = recentActivity().find(a => a.game === game.id);
  if (last && actions) {
    const go = playLink(game, ctx.prefs, { label: `Continue: ${last.title}`, resume: last.resume });
    go.classList.add("hero-continue");
    go.title = `Continue ${last.title}`;
    actions.replaceChildren(go, playLink(game, ctx.prefs, { className: "btn btn-lg hero-fresh", label: "Play" }));
  }
  // With a controller, the page starts on Play (or Continue).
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
      h("aside", { class: "game-aside" }, progressCard(game, ctx), aimCard(game), friendsCard(game, ctx), forumCard(game), infoCard(game))),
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
