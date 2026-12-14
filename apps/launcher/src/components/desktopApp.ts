import { DESKTOP_APP } from "../catalog/desktopApp";
import { DESKTOP_APP_MAC } from "../catalog/desktopAppMac";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";
import { toast } from "./toast";

/**
 * tuckzed. for Windows and Mac (desktop/ at the top of the repository): a window of its own that
 * shows this site. The downloads are served from here, at download/ (the Windows installer is built
 * by desktop/build-windows.sh, the Mac app by GitHub on a Mac); the app tells the page it's the app.
 */

declare global {
  interface Window {
    /** set by the app (desktop/src-tauri/src/main.rs): its version, and what it can do for the page */
    __TUCKZED_APP__?: { platform: string; version: string; can?: readonly string[] };
    __TAURI_INTERNALS__?: { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };
  }
}

export type DesktopOs = "windows" | "mac";

/** This page is inside the app (Windows or Mac). */
export const inDesktopApp = (): boolean => typeof window !== "undefined" && !!window.__TUCKZED_APP__;

/** Which app this page is inside. */
export const appOs = (): DesktopOs => (window.__TUCKZED_APP__?.platform === "macos" ? "mac" : "windows");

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

export interface DesktopBuild {
  os: DesktopOs;
  /** "Windows", "Mac" */
  name: string;
  version: string;
  file: string;
  sizeMb: string;
  href: string;
  /** size, version and the systems it runs on */
  label: string;
}

const build = (os: DesktopOs, b: { version: string; file: string; sizeMb: string } | null, name: string, systems: string): DesktopBuild | null =>
  b && { os, name, ...b, href: `${import.meta.env.BASE_URL}download/${b.file}`, label: `${b.sizeMb} MB · version ${b.version} · ${systems}` };

/** The app for each system, as the site has it now (null: the Mac app isn't built yet). */
export const desktopApps: Record<DesktopOs, DesktopBuild | null> = {
  windows: build("windows", DESKTOP_APP, "Windows", "Windows 10 and 11"),
  mac: build("mac", DESKTOP_APP_MAC, "Mac", "macOS 11 or later, Apple silicon and Intel"),
};

/** This is the app, and the site has a newer one for its system than it. */
export function appOutdated(): boolean {
  if (!inDesktopApp()) return false;
  const latest = desktopApps[appOs()];
  return !!latest && newerVersion(latest.version, window.__TUCKZED_APP__!.version);
}

/** Ask the app to install the newest version of itself: it closes, installs, and opens again. */
export async function updateApp(): Promise<void> {
  await window.__TAURI_INTERNALS__!.invoke("update_app");
}

/** Uninstall the app (Windows: its uninstaller, which asks first; Mac: to the Trash). The app closes. */
export async function uninstallApp(): Promise<void> {
  await window.__TAURI_INTERNALS__!.invoke("uninstall_app");
}

/** Are you sure? Then uninstall. */
export function confirmUninstall(): void {
  const mac = appOs() === "mac";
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
      h("span", null, h("b", null, `Uninstall tuckzed. for ${mac ? "Mac" : "Windows"}?`),
        h("small", null, mac
          ? "The app closes and goes to the Trash, with what it kept on this Mac. Your account, saves, friends and trophies stay on tuckzed.com: play in your browser any time, or get the app again."
          : "The app closes and Windows' uninstaller opens to finish. Your account, saves, friends and trophies stay on tuckzed.com: play in your browser any time, or install the app again."))),
    h("div", { class: "app-actions" }, go,
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Cancel")),
  );
  d.open();
}

/** A Windows computer (not a phone, not an Xbox): where the Windows app runs. */
export function onWindowsPc(): boolean {
  const ua = navigator.userAgent;
  return /Windows NT/.test(ua) && !/Xbox|Windows Phone/i.test(ua);
}

/** A Mac (an iPad says it's a Mac too, but has a touch screen). */
export function onMac(): boolean {
  return /Macintosh|Mac OS X/.test(navigator.userAgent) && (navigator.maxTouchPoints ?? 0) <= 1;
}

/** The app for this computer, if there's one for it on the site. */
export function appForDevice(): DesktopBuild | null {
  if (onWindowsPc()) return desktopApps.windows;
  if (onMac()) return desktopApps.mac;
  return null;
}

/** Offer the app: not inside it, and not on a phone or tablet (where it can't be had). */
export const offerDesktopApp = (): boolean => !inDesktopApp() && !matchMedia("(pointer: coarse)").matches;

/** The download, with how to install it (Windows and macOS ask about apps they don't know yet).
 * Shows this computer's app; on any other computer, every app there is. */
export function openDesktopApp(): void {
  const mine = appForDevice();
  const all = [desktopApps.windows, desktopApps.mac].filter((b): b is DesktopBuild => !!b);
  const shown = mine ?? all[0]!;
  const d = new Dialog(`tuckzed. for ${shown.name}`, "app-dialog");
  const steps = shown.os === "mac"
    ? [
      ["Download", `the app (${shown.sizeMb} MB), and open it from your Downloads.`],
      ["Drag", "tuckzed into Applications, then open it from there (or from Launchpad)."],
      ["The first time", "macOS says it can't check the app, because it's new: choose Done, then in System Settings, Privacy & Security, scroll down and choose Open Anyway. Only once."],
    ]
    : [
      ["Download", `the installer (${shown.sizeMb} MB).`],
      ["Open it", "when it's done. If Windows says it protected your PC, choose More info, then Run anyway: the app is new, so Windows doesn't know it yet."],
      ["Play", "from the Start menu or your desktop. Sign in once and you're set."],
    ];
  const button = (b: DesktopBuild, primary: boolean) => h("a", {
    class: primary ? "btn btn-primary" : "btn", href: b.href, download: b.file, "data-sfx": "yay",
    onclick: () => window.setTimeout(() => d.close(), 400),
  }, icon("download", 18), `Download for ${b.name}`);
  d.set(
    h("header", { class: "app-head" },
      h("img", { class: "app-orb", src: `${import.meta.env.BASE_URL}icons/icon-192.png`, alt: "", width: 64, height: 64 }),
      h("span", null, h("b", null, `tuckzed. for ${mine ? shown.name : all.map(b => b.name).join(" and ")}`),
        h("small", null, "Every game in a window of its own, with your account, friends, parties and controller. It's always up to date with the site, and updates itself."))),
    mine && h("ol", { class: "app-steps" }, ...steps.map(([b, t]) => h("li", null, h("b", null, b), h("span", null, t)))),
    !mine && h("p", { class: "app-note" }, icon("info", 16), h("span", null, `This one is for ${all.map(b => b === desktopApps.windows ? "Windows PCs" : "Macs").join(" and ")}. On this device, keep playing here in your browser.`)),
    h("div", { class: "app-actions" },
      ...(mine ? [button(mine, true)] : all.map((b, i) => button(b, i === 0))),
      h("small", null, (mine ? [mine] : all).map(b => (mine ? b.label : `${b.name}: ${b.label}`)).join(" — "))),
  );
  d.open();
}
