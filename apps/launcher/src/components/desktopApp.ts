import { DESKTOP_APP } from "../catalog/desktopApp";
import { DESKTOP_APP_MAC } from "../catalog/desktopAppMac";
import { ANDROID_APP } from "../catalog/androidApp";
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
    /** set by the Android app (android/.../MainActivity.java) */
    TuckzedAndroid?: { version(): string; build(): number; checkForUpdate(): void; bars(colour: string): void };
  }
}

/** This page is inside tuckzed. for Android. */
export const inAndroidApp = (): boolean => typeof window !== "undefined" && !!window.TuckzedAndroid;

/** An Android phone or tablet, in its browser: where the Android app runs. */
export const onAndroid = (): boolean => /Android/i.test(navigator.userAgent) && !inAndroidApp();

/** The Android app, as the site has it now (null: not built yet). */
export const androidApp = ANDROID_APP && {
  ...ANDROID_APP,
  href: `${import.meta.env.BASE_URL}download/${ANDROID_APP.file}?v=${ANDROID_APP.versionCode}`,
  label: `${ANDROID_APP.sizeMb} MB · version ${ANDROID_APP.version} · Android 7 or later`,
};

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

/** Whether the app opens when you sign in to the computer. */
export async function appAutostart(): Promise<boolean> {
  return !!(await window.__TAURI_INTERNALS__!.invoke("autostart", {}));
}
/** Turn opening with the computer on or off; what it's now set to. */
export async function setAppAutostart(on: boolean): Promise<boolean> {
  return !!(await window.__TAURI_INTERNALS__!.invoke("autostart", { on }));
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

/** This computer, if it's one there's an app for. */
export const deviceOs = (): DesktopOs | null => (onWindowsPc() ? "windows" : onMac() ? "mac" : null);

/** Offer the app: not inside one, and on a computer, or an Android phone or tablet (not an iPhone or iPad). */
export const offerDesktopApp = (): boolean => !inDesktopApp() && !inAndroidApp() && (!matchMedia("(pointer: coarse)").matches || (onAndroid() && !!androidApp));

/** What the app is for, in words: "Android" on an Android phone, else "Windows and Mac". */
export const appSystems = (): string => (onAndroid() ? "Android" : "Windows and Mac");

/** How to install each one (Windows and macOS ask about apps they don't know yet). */
const STEPS: Record<DesktopOs, (b: DesktopBuild) => [string, string][]> = {
  windows: b => [
    ["Download", `the installer (${b.sizeMb} MB).`],
    ["Open it", "when it's done. If Windows says it protected your PC, choose More info, then Run anyway: the app is new, so Windows doesn't know it yet."],
    ["Play", "from the Start menu or your desktop. Sign in once and you're set."],
  ],
  mac: b => [
    ["Download", `the app (${b.sizeMb} MB), and open it from your Downloads.`],
    ["Drag", "tuckzed into Applications, then open it from there (or from Launchpad)."],
    ["The first time", "macOS says it can't check the app, because it's new: choose Done, then in System Settings, Privacy & Security, scroll down and choose Open Anyway. Only once."],
  ],
};

type AppPick = DesktopOs | "android";
const OS_NAMES: Record<AppPick, string> = { windows: "Windows", mac: "Mac", android: "Android" };

/** Installing it on an Android phone: Android asks about apps that aren't from Google Play. */
const ANDROID_STEPS = (sizeMb: string): [string, string][] => [
  ["Download", `the app (${sizeMb} MB).`],
  ["Open it", "from the download notification, or Files then Downloads. If Android asks, let your browser install apps, then choose Install. If Play Protect says it doesn't know the app, choose More details, then Install anyway: the app is new."],
  ["Play", "from your home screen. Sign in once and you're set. It updates itself."],
];

/** Get the app: this device's is picked for you (Windows, Mac or Android, from the browser), and the
 * others are one tap away; on a device that's none of them, it asks which. Then the download and
 * how to install it. */
export function openDesktopApp(): void {
  const detected: AppPick | null = onAndroid() ? "android" : deviceOs();
  let os: AppPick | null = detected;
  const d = new Dialog("Get the app", "app-dialog");
  const choices: AppPick[] = !androidApp ? ["windows", "mac"] : detected === "android" ? ["android", "windows", "mac"] : ["windows", "mac", "android"];
  const sub: Record<AppPick, string> = { windows: "Windows 10 and 11", mac: "macOS 11 or later", android: "Android 7 or later" };

  const draw = () => {
    const b = os === "android" ? null : os && desktopApps[os];
    const a = os === "android" ? androidApp : null;
    const pick = h("div", { class: `app-os${choices.length > 2 ? " three" : ""}`, role: "radiogroup", "aria-label": "Your device" },
      ...choices.map(o => h("button", {
        type: "button", class: "app-os-opt", role: "radio", "aria-checked": String(o === os), "data-sfx": "pick",
        onclick: () => { if (os !== o) { os = o; draw(); d.el.querySelector<HTMLElement>(`.app-os-opt[aria-checked="true"]`)?.focus(); } },
      },
        icon(o === "windows" ? "monitor" : o === "mac" ? "laptop" : "phone", 26),
        h("span", null, h("b", null, o === "windows" ? "Windows PC" : o === "mac" ? "Mac" : "Android"),
          h("small", null, o === detected ? (o === "android" ? "this phone" : "this computer") : sub[o])))));
    const thisOne = detected === "android" ? "phone" : "computer";
    d.set(
      h("header", { class: "app-head" },
        h("img", { class: "app-orb", src: `${import.meta.env.BASE_URL}icons/icon-192.png`, alt: "", width: 64, height: 64 }),
        h("span", null, h("b", null, os ? `tuckzed. for ${OS_NAMES[os]}` : "tuckzed. for your device"),
          h("small", null, os === "android"
            ? "Every game as an app on your phone, with your account, friends, parties and controller. It's always up to date with the site, and updates itself."
            : "Every game in a window of its own, with your account, friends, parties and controller. It's always up to date with the site, and updates itself."))),
      !detected && !os && h("p", { class: "app-ask" }, "Which device is it for?"),
      pick,
      os && os !== detected && detected && h("p", { class: "app-note" }, icon("info", 16), h("span", null, `This ${thisOne} is ${detected === "android" ? "an Android phone" : detected === "mac" ? "a Mac" : "a Windows PC"}: this one is for another device.`)),
      os && os !== "android" && !b && h("p", { class: "app-note" }, icon("clock", 16), h("span", null, `The ${OS_NAMES[os]} app is being built: check back in a few minutes.`)),
      b && h("ol", { class: "app-steps" }, ...STEPS[b.os](b).map(([t, text]) => h("li", null, h("b", null, t), h("span", null, text)))),
      a && h("ol", { class: "app-steps" }, ...ANDROID_STEPS(a.sizeMb).map(([t, text]) => h("li", null, h("b", null, t), h("span", null, text)))),
      (b || a) && h("div", { class: "app-actions" },
        h("a", {
          class: "btn btn-primary", href: (b ?? a)!.href, download: (b ?? a)!.file, "data-sfx": "yay",
          onclick: () => window.setTimeout(() => d.close(), 400),
        }, icon("download", 18), `Download for ${b ? b.name : "Android"}`),
        h("small", null, (b ?? a)!.label)),
    );
  };
  draw();
  d.open();
}
