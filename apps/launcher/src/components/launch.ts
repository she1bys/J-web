import type { Game } from "../catalog/catalog";
import { h } from "./dom";
import { reducedMotion as reduced } from "./motion";
import { sfx } from "./sound";
import { noteLeaving } from "./welcomeBack";

/** How long the loading card shows before the game's page is asked for (it stays up until that
 *  page paints, so on a slow line it simply keeps spinning). */
const BEAT = 700;

let showing: { el: HTMLDialogElement; timer: number } | null = null;

function close(): void {
  if (!showing) return;
  const { el, timer } = showing;
  showing = null;
  clearTimeout(timer);
  if (el.open) el.close();
  el.remove();
}

let watching = false;

/** The four-part ring around the game's cover: dim quarters with one lit, going round. */
const RING = `<svg class="gl-ring" viewBox="0 0 100 100" aria-hidden="true">
  <circle class="gl-ring-base" cx="50" cy="50" r="46" pathLength="100"/>
  <circle class="gl-ring-lit" cx="50" cy="50" r="46" pathLength="100"/>
</svg>`;

/**
 * Start a game: a loading card in the Xbox 360 dashboard's look (silver panel, the game's cover
 * in a ring of green light, a glossy bar filling), then the game's page. A new tab opens at once
 * (browsers only allow that straight from the tap) and the card goes away again shortly after.
 * Esc, the B button or "cancel" stop it while it's still waiting.
 */
export function launchGame(game: Game | undefined, url: string, newTab = false): void {
  close();
  // Coming back with the Back button (the page restored from the browser's cache): no card left over.
  if (!watching) {
    watching = true;
    window.addEventListener("pageshow", e => { if (e.persisted) close(); });
  }
  sfx("play");
  if (game) noteLeaving(game.id, newTab);
  if (newTab) window.open(url, "_blank", "noopener");

  const ring = h("span", { class: "gl-orb" });
  ring.innerHTML = RING;
  ring.append(h("span", { class: "gl-cover", style: game?.coverSmall ? { backgroundImage: `url("${game.coverSmall}")` } : null }));

  const cancel = h("button", { class: "gl-cancel", type: "button" }, "cancel");
  const el = h("dialog", { class: "gl", "aria-label": `Loading ${game?.title ?? "game"}`, style: game ? { "--tint": game.accent } : null },
    h("div", { class: "gl-card" },
      h("div", { class: "gl-head" }, h("span", null, newTab ? "opening in a new tab" : "starting game")),
      ring,
      h("p", { class: "gl-title" }, (game?.title ?? "game").toLowerCase()),
      h("p", { class: "gl-status", role: "status" }, "loading", h("span", { class: "gl-dots", "aria-hidden": "true" }, h("i"), h("i"), h("i"))),
      h("span", { class: "gl-bar", "aria-hidden": "true" }, h("span")),
      newTab ? null : cancel));

  const stop = () => {
    window.stop();
    close();
    sfx("close");
  };
  cancel.addEventListener("click", stop);
  el.addEventListener("cancel", e => { e.preventDefault(); stop(); });
  document.body.append(el);
  el.showModal();
  cancel.blur();

  const timer = window.setTimeout(() => {
    if (newTab) close();
    else location.assign(url);
  }, newTab ? 1400 : reduced() ? 0 : BEAT);
  showing = { el, timer };
}

/**
 * Turn a link into a Play link: a real link (so middle and Ctrl clicks work as usual), whose page
 * is fetched ahead as soon as it's pointed at, and which shows the loading card when chosen.
 * `game` can be a function when the link changes game (the big tile on Home).
 */
export function playOnClick(a: HTMLAnchorElement, game?: Game | (() => Game | undefined)): HTMLAnchorElement {
  a.dataset.sfx = "";
  const ahead = () => prefetch(a.href);
  a.addEventListener("pointerenter", ahead);
  a.addEventListener("focus", ahead);
  a.addEventListener("click", e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    launchGame(typeof game === "function" ? game() : game, a.href, a.target === "_blank");
  });
  return a;
}

/** Ask the browser to fetch a page ahead, in idle time, so it opens quicker when it's picked. */
const fetched = new Set<string>();
export function prefetch(url: string): void {
  if (fetched.has(url) || new URL(url, location.href).pathname === location.pathname) return;
  fetched.add(url);
  const l = document.createElement("link");
  l.rel = "prefetch";
  l.href = url;
  document.head.append(l);
}
