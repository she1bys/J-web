import { DESKTOP_APP } from "../catalog/desktopApp";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";

/**
 * tuckzed. for Windows (desktop/ at the top of the repository): a window of its own that shows
 * this site. The installer is served from here, at download/; the app tells the page it's the app.
 */

declare global {
  interface Window { __TUCKZED_APP__?: { platform: string; version: string } }
}

/** This page is inside the Windows app. */
export const inDesktopApp = (): boolean => typeof window !== "undefined" && !!window.__TUCKZED_APP__;

/** A Windows computer (not a phone, not an Xbox): where the app runs. */
export function onWindowsPc(): boolean {
  const ua = navigator.userAgent;
  return /Windows NT/.test(ua) && !/Xbox|Windows Phone/i.test(ua);
}

/** Offer the app: not inside it, and not on a phone or tablet (where it can't be had). */
export const offerDesktopApp = (): boolean => !inDesktopApp() && !matchMedia("(pointer: coarse)").matches;

export const desktopApp = {
  ...DESKTOP_APP,
  href: `${import.meta.env.BASE_URL}download/${DESKTOP_APP.file}`,
  label: `${DESKTOP_APP.sizeMb} MB · version ${DESKTOP_APP.version} · Windows 10 and 11`,
};

/** The download, with how to install it (Windows asks about apps it doesn't know yet). */
export function openDesktopApp(): void {
  const d = new Dialog("tuckzed. for Windows", "app-dialog");
  const windows = onWindowsPc();
  d.set(
    h("header", { class: "app-head" },
      h("img", { class: "app-orb", src: `${import.meta.env.BASE_URL}icons/icon-192.png`, alt: "", width: 64, height: 64 }),
      h("span", null, h("b", null, "tuckzed. for Windows"), h("small", null, "Every game in a window of its own, with your account, friends, parties and controller. It's always up to date with the site."))),
    h("ol", { class: "app-steps" },
      h("li", null, h("b", null, "Download"), h("span", null, `the installer (${desktopApp.sizeMb} MB).`)),
      h("li", null, h("b", null, "Open it"), h("span", null, "when it's done. If Windows says it protected your PC, choose More info, then Run anyway: the app is new, so Windows doesn't know it yet.")),
      h("li", null, h("b", null, "Play"), h("span", null, "from the Start menu or your desktop. Sign in once and you're set."))),
    !windows && h("p", { class: "app-note" }, icon("info", 16), h("span", null, "This one is for Windows PCs. On this device, keep playing here in your browser.")),
    h("div", { class: "app-actions" },
      h("a", {
        class: "btn btn-primary", href: desktopApp.href, download: desktopApp.file, "data-sfx": "yay",
        onclick: () => window.setTimeout(() => d.close(), 400),
      }, icon("download", 18), "Download for Windows"),
      h("small", null, desktopApp.label)),
  );
  d.open();
}
