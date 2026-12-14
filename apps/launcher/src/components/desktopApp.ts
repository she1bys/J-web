import { DESKTOP_APP } from "../catalog/desktopApp";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";
import { toast } from "./toast";

/**
 * tuckzed. for Windows (desktop/ at the top of the repository): a window of its own that shows
 * this site. The installer is served from here, at download/; the app tells the page it's the app.
 */

declare global {
  interface Window {
    /** set by the app (desktop/src-tauri/src/main.rs): its version, and what it can do for the page */
    __TUCKZED_APP__?: { platform: string; version: string; can?: readonly string[] };
    __TAURI_INTERNALS__?: { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };
  }
}

/** This page is inside the Windows app. */
export const inDesktopApp = (): boolean => typeof window !== "undefined" && !!window.__TUCKZED_APP__;

/** The app can do this for the page ("update", "uninstall": from 1.1.0). */
export const appCan = (what: string): boolean => !!window.__TUCKZED_APP__?.can?.includes(what);

/** "1.10.0" is newer than "1.9.2". */
export function newerVersion(a: string, b: string): boolean {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

/** This is the app, and the site has a newer one than it. */
export const appOutdated = (): boolean => inDesktopApp() && newerVersion(DESKTOP_APP.version, window.__TUCKZED_APP__!.version);

/** Ask the app to install the newest version of itself: it closes, installs, and opens again. */
export async function updateApp(): Promise<void> {
  await window.__TAURI_INTERNALS__!.invoke("update_app");
}

/** Windows' uninstaller for the app (it asks first). The app closes. */
export async function uninstallApp(): Promise<void> {
  await window.__TAURI_INTERNALS__!.invoke("uninstall_app");
}

/** Are you sure? Then Windows' uninstaller. */
export function confirmUninstall(): void {
  const d = new Dialog("Uninstall", "app-dialog");
  const go = h("button", { class: "btn btn-danger", type: "button", "data-sfx": "" }, icon("trash", 18), "Uninstall") as HTMLButtonElement;
  go.addEventListener("click", async () => {
    go.disabled = true;
    try {
      await uninstallApp();
    } catch (e) {
      go.disabled = false;
      toast(String((e as Error)?.message ?? e), "bad", 6000);
    }
  });
  d.set(
    h("header", { class: "app-head" },
      h("img", { class: "app-orb", src: `${import.meta.env.BASE_URL}icons/icon-192.png`, alt: "", width: 64, height: 64 }),
      h("span", null, h("b", null, "Uninstall tuckzed. for Windows?"), h("small", null, "The app closes and Windows' uninstaller opens to finish. Your account, saves, friends and trophies stay on tuckzed.com: play in your browser any time, or install the app again."))),
    h("div", { class: "app-actions" }, go,
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Cancel")),
  );
  d.open();
}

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
