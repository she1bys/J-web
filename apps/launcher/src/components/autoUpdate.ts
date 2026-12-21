import { party } from "@joanagame/shared";
import { ROUTE_EVENT } from "../app/router";
import { appCan, appOutdated, updateApp } from "./desktopApp";
import { toast } from "./toast";

/**
 * New versions of the site arrive by themselves, in the browser and in the Windows app alike (the
 * app shows the site). Every few minutes, and whenever the window comes back to the front or the
 * connection comes back, the launcher asks for its service worker again (sw.js changes with every
 * release). A new one gets the new version ready; the page then loads it at the first safe moment:
 *
 * - going to another page (it loads fresh, already new);
 * - a while with no input at all: nothing open over the page, nothing being typed or left unsent,
 *   and no voice party going (it would cut out for a second);
 * - the window put away (minimised, or another tab), with nothing typed and no call.
 *
 * Never in a game: a game is its own page, and it's new each time it's opened. After the reload a
 * small note says the launcher is up to date. A part of the page that can't be fetched any more
 * (it was swapped for a new one by a release) loads the new version at once.
 */

const CHECK_MS = 5 * 60_000;
const IDLE_MS = 45_000;
const FLAG = "jg.updated";
const MISSING = "jg.missingAt";

let ready = false;
let reloading = false;
let lastInput = Date.now();

function reload(): void {
  if (reloading) return;
  reloading = true;
  try { sessionStorage.setItem(FLAG, "1"); } catch { /* private mode: no note afterwards */ }
  location.reload();
}

/** Something that a reload would lose, or that it would interrupt. */
function busy(o: { call: boolean }): boolean {
  if (document.querySelector("dialog[open]")) return true;
  const active = document.activeElement as HTMLElement | null;
  if (active?.closest("input, textarea, select, [contenteditable]")) return true;
  // (words typed and not sent, in a chat or anywhere else)
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input[type=text], input:not([type]), input[type=search], input[type=email], textarea")) {
    if (el.value.trim()) return true;
  }
  if (o.call && (party.state.status === "in" || party.state.status === "joining")) return true;
  return false;
}

/** A controller being held or pressed counts as someone there. */
function padInUse(): boolean {
  for (const p of navigator.getGamepads?.() ?? []) {
    if (!p) continue;
    if (p.buttons.some(b => b.pressed) || p.axes.some(a => Math.abs(a) > 0.3)) return true;
  }
  return false;
}

export function startAutoUpdate(): void {
  // Just updated: say so, once the page is up.
  try {
    if (sessionStorage.getItem(FLAG)) {
      sessionStorage.removeItem(FLAG);
      window.setTimeout(() => toast("Updated: you have the newest version", "good"), 1400);
    }
  } catch { /* private mode */ }

  // A piece of the page that's gone from the server (a release replaced it): load the new version now.
  // (once a minute at most, so a file that can't be had at all doesn't reload the page over and over;
  // and not over something a reload would lose: then at the next safe moment)
  window.addEventListener("vite:preloadError", e => {
    e.preventDefault();
    let last = 0;
    try { last = Number(sessionStorage.getItem(MISSING)) || 0; } catch { /* private mode */ }
    if (Date.now() - last < 60_000) return;
    if (busy({ call: true })) { ready = true; return; }
    try { sessionStorage.setItem(MISSING, String(Date.now())); } catch { /* private mode */ }
    reload();
  });

  // The Windows app, older than the one this site offers: it installs the new one itself
  // (it closes, installs, and opens again in a few seconds), at the same kind of safe moment.
  let appDue = appOutdated() && appCan("update");
  const updateTheApp = () => {
    appDue = false; // (once a visit: if it fails, the next visit tries again)
    toast("Updating the tuckzed app: it opens again in a moment", "good", 8000);
    window.setTimeout(() => {
      updateApp().catch((e: unknown) => toast(`The app couldn't update itself: ${String((e as Error)?.message ?? e)}`, "bad", 8000));
    }, 1200);
  };
  /** Something to load: the app's new version first (it brings the page's too), else the page's. */
  const act = () => (appDue ? updateTheApp() : reload());
  const due = () => appDue || ready;
  if (appDue) window.setTimeout(() => { if (appDue && !busy({ call: true })) updateTheApp(); }, 6000);

  const sw = navigator.serviceWorker;
  if (!import.meta.env.PROD || !sw) {
    if (!appDue) return;
  } else {
    // (the first worker taking charge of a first visit isn't an update; one after it is)
    let looked = !!sw.controller;
    sw.addEventListener("controllerchange", () => {
      if (looked) ready = true;
      looked = true;
    });
    const check = () => {
      if (!navigator.onLine) return;
      void sw.getRegistration().then(r => r?.update()).catch(() => { /* try again next time */ });
    };
    window.setInterval(check, CHECK_MS);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
  }

  document.addEventListener("visibilitychange", () => {
    // (the page only: the app opening itself again would jump in front of whatever you went to)
    if (document.visibilityState === "hidden" && ready && !appDue && !busy({ call: true })) reload();
  });

  for (const type of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"]) {
    window.addEventListener(type, () => { lastInput = Date.now(); }, { passive: true, capture: true });
  }

  // To another page: it loads fresh. (A party rejoins by itself in a moment, as when opening a game.)
  window.addEventListener(ROUTE_EVENT, () => {
    if (due() && !busy({ call: false })) act();
  });

  // Nobody's doing anything: now's the time.
  window.setInterval(() => {
    if (!due()) return;
    if (padInUse()) lastInput = Date.now();
    if (Date.now() - lastInput >= IDLE_MS && !busy({ call: true })) act();
  }, 5000);
}
