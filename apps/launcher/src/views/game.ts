import { PLATFORM, accountStats, accountsEnabled, avatarImg, formatPlayTime, recentActivity, social, timeAgo, type SocialState } from "@joanagame/shared";
import { earnedTrophies, trophyProgress, trophySet } from "@joanagame/shared/trophies";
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
    btn.replaceChildren(icon("check", 16), "Link copied");
    btn.classList.add("btn-done");
    window.setTimeout(() => { btn.replaceChildren(icon("external", 16), "Share"); btn.classList.remove("btn-done"); }, 2500);
  } catch {
    toast("Couldn't copy the link", "bad");
  }
}

/** Friends in this game right now, each a way to their chat (hidden while there are none). */
function friendsHere(game: Game): HTMLElement | null {
  if (!accountsEnabled()) return null;
  const list = h("div", { class: "fh-list" });
  const box = h("section", { class: "card card-pad friends-here", hidden: true },
    h("h2", { class: "card-title" }, icon("users", 18), "Friends playing now"), list);
  let shown = "";
  let off = () => {};
  const draw = (s: SocialState) => {
    if (shown && !box.isConnected) return void off();
    const here = s.friends.filter(f => f.status === "friend" && f.online && f.playing === game.id);
    const key = here.map(f => f.id).join() || "-";
    if (key === shown) return;
    shown = key;
    box.hidden = !here.length;
    list.replaceChildren(...here.map(f => h("a", { class: "fh-row", href: link(`social/${f.username}`), "data-sfx": "nav", "aria-label": `${f.display_name}, playing now: open your chat` },
      h("span", { class: "gpic on" }, avatarImg(f.pic, 36), h("i", { class: "gpic-dot" })),
      h("span", { class: "fh-name" }, f.display_name, h("small", null, "playing now")),
      icon("chat", 18))));
  };
  off = social.subscribe(draw);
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

function progressCard(game: Game, ctx: ViewContext): HTMLElement {
  const body = h("div", { class: "skeleton", style: { height: "110px" } });
  void accountStats().then(all => {
    const s = all[game.id];
    const recent = recentActivity().filter(a => a.game === game.id).slice(0, 4);
    // (the placeholder's height goes with it, or the rows would spill over the note below)
    body.className = "";
    body.removeAttribute("style");
    body.replaceChildren();
    append(body, [
      h("dl", { class: "facts" },
        h("div", null, h("dt", null, icon("clock", 16), "Play time"), h("dd", null, formatPlayTime(s?.play_seconds ?? 0))),
        h("div", null, h("dt", null, icon("history", 16), "Sessions"), h("dd", null, String(s?.sessions ?? 0))),
        h("div", null, h("dt", null, icon("calendar", 16), "Last played"), h("dd", null, s?.last_played ? timeAgo(new Date(s.last_played).getTime()) : "Never")),
        trophySet(game.id) && h("div", null, h("dt", null, icon("trophy", 16), "Trophies"), h("dd", null, (p => `${p.earned} of ${p.total}`)(trophyProgress(game.id))))),
      recent.length > 0 && h("div", { style: { marginTop: "14px", display: "grid", gap: "8px" } },
        h("b", { style: { fontSize: "13px", color: "var(--muted)" } }, "Jump back in"),
        recent.map(a => {
          const el = playOnClick(h("a", { class: "btn btn-sm", href: playUrl(game, a.resume ?? ""), style: { justifyContent: "flex-start" } },
            icon("play", 14), h("span", { style: { overflow: "hidden", textOverflow: "ellipsis" } }, a.title)), game);
          if (ctx.prefs.openIn === "new") el.target = "_blank";
          return el;
        })),
    ]);
  });
  const signedIn = ctx.account.status === "signed-in";
  return h("section", { class: "card card-pad" },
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

  const playCard = h("section", { class: "card card-pad play-card" },
    playLink(game, ctx.prefs, { label: `Play ${game.title}` }),
    h("div", { class: "sub" }, h("span", null, icon("check", 14), " Free"), h("span", null, "·"), h("span", null, icon("offline", 14), game.offline ? " Works offline" : " Online")),
    h("button", { class: "btn btn-sm play-share", type: "button", "data-sfx": "pick", onclick: (e: Event) => void share(game, e.currentTarget as HTMLButtonElement) }, icon("external", 16), "Share"));

  const top = hero(game, ctx.prefs, { className: "game-hero" });
  // With a controller, the page starts on Play.
  top.querySelector(".hero-actions a")?.setAttribute("data-pad-first", "");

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
      h("aside", { class: "game-aside" }, playCard, friendsHere(game), progressCard(game, ctx), infoCard(game))),
    playDock(game, ctx, [top.querySelector(".hero-actions"), playCard]),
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
 * On a phone the page is long and Play is at the top: once both Play buttons are out of sight a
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
