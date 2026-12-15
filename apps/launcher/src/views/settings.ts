import { AVATAR_PACKS, PLATFORM, account, accountsEnabled, appCanDiscord, appCanNotify, discordStatus, setDiscordStatus, appNotify, setAppNotify, forgetActivity, passwordProblem, PASSWORD_MIN, recentActivity } from "@joanagame/shared";
import { canInstall, install, installed, isIOS } from "../app/install";
import { DEFAULT_PREFS, THEMES, type Prefs, type Theme } from "../app/prefs";
import { buttonCap } from "../components/buttonHint";
import { openAuth } from "../components/authDialog";
import { Dialog } from "../components/dialog";
import { openPadTest } from "../components/padTest";
import { h, type Child } from "../components/dom";
import { icon } from "../components/icons";
import { toast } from "../components/toast";
import { sfx } from "../components/sound";
import type { RoutedPage, View, ViewContext } from "./parts";
import { link } from "../app/router";
import { GAMES } from "../catalog/catalog";
import { appAutostart, appCan, appOs, appSystems, deviceOs, confirmUninstall, inAndroidApp, inDesktopApp, onAndroid, setAppAutostart, offerDesktopApp, openDesktopApp } from "../components/desktopApp";

function setting(title: string, text: Child, control: Child): HTMLElement {
  return h("div", { class: "setting" }, h("div", null, h("b", null, title), h("small", null, text)), control);
}

function segmented<T extends string>(label: string, value: T, options: [T, string][], onPick: (v: T) => void, disabled = false): HTMLElement {
  const box = h("div", { class: "segmented", role: "group", "aria-label": label, "aria-disabled": disabled ? "true" : null });
  const draw = (cur: T) => box.replaceChildren(...options.map(([v, text]) =>
    h("button", { type: "button", disabled, "aria-pressed": String(v === cur), "data-sfx": "pick", onclick: () => { onPick(v); draw(v); } }, text)));
  draw(value);
  return box;
}

/** The themes as little pictures of themselves, the chosen one framed in green. */
function themePicker(value: Theme, onPick: (v: Theme) => void): HTMLElement {
  const box = h("div", { class: "scene-pick", role: "radiogroup", "aria-label": "Theme" });
  const draw = (cur: Theme) => box.replaceChildren(...THEMES.map(([v, name]) =>
    h("button", { type: "button", class: "scene-opt", role: "radio", "aria-checked": String(v === cur), "data-sfx": "pick", onclick: () => { onPick(v); draw(v); } },
      h("span", { class: "scene-swatch", "data-scene": v, "aria-hidden": "true" }, h("i"), h("i")),
      h("span", { class: "scene-name" }, name))));
  draw(value);
  return box;
}

/** Every key and button the launcher answers to, in one place. */
function shortcuts(): void {
  const d = new Dialog("Shortcuts", "shortcuts-dialog");
  const key = (...k: string[]) => h("span", { class: "keys" }, k.map(x => h("kbd", null, x)));
  const pad = (...b: Parameters<typeof buttonCap>[0][]) => h("span", { class: "keys" }, b.map(x => buttonCap(x, "pad")));
  const table = (rows: [HTMLElement, string][]) =>
    h("table", { class: "howto" }, h("tbody", null, rows.map(([k, what]) => h("tr", null, h("th", { scope: "row" }, what), h("td", null, k)))));
  d.set(
    h("div", { class: "auth-head" }, icon("gamepad", 32), h("h2", null, "Shortcuts")),
    h("div", { class: "shortcut-cols" },
      h("section", null, h("h3", null, icon("keyboard", 18), "Keyboard"), table([
        [key("[", "]"), "Tab before, tab after"],
        [key("←", "↑", "→", "↓"), "Move on Home"],
        [key("Enter"), "Choose, play"],
        [key("I"), "The chosen game's page (Home)"],
        [key(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl", "K"), "Quick search: games, friends, settings"],
        [key("/"), "Search games"],
        [key("G"), "The guide: pages, recent games, sound"],
        [key("N"), "Notifications"],
        [key("Home"), "In a game: the guide over it"],
        [key("Esc"), "Close"],
      ])),
      h("section", null, h("h3", null, icon("gamepad", 18), "Controller"), table([
        [pad("lb", "rb"), "Tab before, tab after"],
        [pad("a"), "Choose, play"],
        [pad("b"), "Back, close"],
        [pad("x"), "Play the chosen game (Games)"],
        [pad("y"), "The chosen game's page (Home)"],
        [pad("rs"), "Scroll (or the triggers)"],
        [pad("start"), "Settings"],
        [h("span", { class: "keys" }, h("kbd", null, "View / Share")), "The guide, here and over any game"],
      ]))));
  d.open();
}

function changePassword(): void {
  const d = new Dialog("Change password");
  const input = h("input", { id: "new-pw", type: "password", autocomplete: "new-password", required: true });
  const note = h("p", { class: "field-note" }, `At least ${PASSWORD_MIN} characters, with letters and numbers.`);
  const submit = h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Save new password");
  const form = h("form", { class: "form" }, h("div", { class: "field" }, h("label", { for: "new-pw" }, "New password"), input, note), submit);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const bad = passwordProblem(input.value);
    if (bad) return void (note.textContent = bad);
    submit.disabled = true;
    try {
      await account.updatePassword(input.value);
      d.close();
      toast("Password changed", "good");
    } catch (err) {
      note.textContent = (err as Error).message;
      submit.disabled = false;
    }
  });
  d.set(h("div", { class: "auth-head" }, icon("lock", 32), h("h2", null, "Change password")), form);
  d.open();
  setTimeout(() => input.focus(), 50);
}

function deleteAccount(username: string): void {
  const d = new Dialog("Delete account");
  const input = h("input", { id: "confirm-name", autocomplete: "off", spellcheck: "false", autocapitalize: "off" });
  const submit = h("button", { class: "btn btn-danger btn-block", type: "submit", disabled: true }, icon("trash", 18), "Delete my account forever");
  input.addEventListener("input", () => (submit.disabled = input.value.trim().toLowerCase() !== username.toLowerCase()));
  const form = h("form", { class: "form" },
    h("p", null, "This deletes your profile, your cloud saves and your play time, for every game. It can't be undone. Worlds saved on this device stay here."),
    h("div", { class: "field" }, h("label", { for: "confirm-name" }, "Type your username, ", h("b", null, username), ", to confirm"), input),
    submit);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    submit.disabled = true;
    try {
      await account.deleteAccount();
      d.close();
      toast("Your account was deleted", "good");
    } catch (err) {
      toast((err as Error).message, "bad");
      submit.disabled = false;
    }
  });
  d.set(h("div", { class: "auth-head" }, icon("trash", 32), h("h2", null, "Delete account")), form);
  d.open();
}

function accountRows(ctx: ViewContext): Child[] {
  const s = ctx.account;
  if (s.status === "disabled") {
    return [h("p", { class: "note" }, icon("info", 16), "Accounts aren't switched on for this site yet. Everything you play is saved on this device.")];
  }
  if (s.status !== "signed-in") {
    return [setting("You're playing as a guest", "Sign in to keep your saves and trophies in the cloud, and use your name in every game.",
      h("div", { class: "setting-btns" },
        h("button", { class: "btn btn-sm btn-primary", type: "button", onclick: () => openAuth("signin") }, "Sign in"),
        h("button", { class: "btn btn-sm", type: "button", onclick: () => openAuth("signup") }, "Create account")))];
  }
  return [
    setting("Email", s.email ?? "", h("span", { class: "chip" }, icon("lock", 14), "Private")),
    setting("Username", s.profile ? `@${s.profile.username}. Usernames can't be changed.` : "", null),
    setting("Password", "Choose a new password for signing in.", h("button", { class: "btn btn-sm", type: "button", onclick: changePassword }, icon("lock", 16), "Change")),
    setting("Sign out", "Your saves and trophies stay in your account.",
      h("button", { class: "btn btn-sm", type: "button", onclick: async () => { await account.signOut(); toast("Signed out"); } }, icon("logout", 16), "Sign out")),
    s.profile && h("div", { class: "setting setting-danger" },
      h("div", null, h("b", null, "Delete your account"), h("small", null, "Removes your profile, cloud saves and play time for good.")),
      h("button", { class: "btn btn-sm btn-danger", type: "button", onclick: () => deleteAccount(s.profile!.username) }, icon("trash", 16), "Delete")),
  ];
}

/** Which controller is plugged in, kept up to date, and the way to the controller test. */
function padRow(): HTMLElement {
  const text = h("small");
  const draw = () => {
    if (!text.isConnected && drawn) return void (window.removeEventListener("gamepadconnected", draw), window.removeEventListener("gamepaddisconnected", draw));
    const pads = navigator.getGamepads?.().filter((p): p is Gamepad => !!p?.connected) ?? [];
    text.textContent = pads.length
      ? `Connected: ${pads.map(p => p.id.replace(/\s*\(.*?\)\s*/g, " ").trim() || "a controller").join(", ")}. Try every button and stick.`
      : "No controller connected. Plug one in or pair it over Bluetooth, then press a button.";
    drawn = true;
  };
  let drawn = false;
  draw();
  window.addEventListener("gamepadconnected", draw);
  window.addEventListener("gamepaddisconnected", draw);
  return h("div", { class: "setting" }, h("div", null, h("b", null, "Controller test"), text),
    h("button", { class: "btn btn-sm", type: "button", onclick: openPadTest }, icon("gamepad", 16), "Test"));
}

const mb = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(bytes < 100 * 1024 * 1024 ? 1 : 0)} MB`;

/** The console's System page: whether it plays offline, updates, and what it keeps on this device. */
function systemRows(ctx: ViewContext): Child[] {
  const offline = h("span", { class: "chip" }, "Checking");
  const storage = h("small", null, "Adding it up…");
  const sw = navigator.serviceWorker;
  const drawOffline = () => {
    const ready = !!sw?.controller;
    offline.replaceChildren(icon(ready ? "check" : "offline", 14), ready ? "Launcher ready" : sw ? "Getting ready" : "Not in this browser");
    offline.classList.toggle("chip-good", ready);
  };
  drawOffline();
  const onController = () => (offline.isConnected ? drawOffline() : sw?.removeEventListener("controllerchange", onController));
  sw?.addEventListener("controllerchange", onController);
  void navigator.storage?.estimate?.().then(e => {
    storage.textContent = `${mb(e.usage ?? 0)} kept on this device: the launcher, the games you've opened and their saves, so they start fast and play offline.`;
  }).catch(() => { storage.textContent = "Your browser doesn't say."; });

  const update = h("button", { class: "btn btn-sm", type: "button" }, icon("history", 16), h("span", null, "Check"));
  const label = (t: string) => { update.lastElementChild!.textContent = t; };
  let ready = false;
  update.addEventListener("click", async () => {
    if (ready) return location.reload();
    const reg = await sw?.getRegistration().catch(() => undefined);
    if (!reg) return void toast("Updates come by themselves here: reload the page to get the newest.");
    update.disabled = true;
    label("Checking");
    try {
      await reg.update();
    } catch {
      update.disabled = false;
      label("Check");
      return void toast(navigator.onLine ? "Couldn't check just now. Try again in a moment." : "You're offline: connect to check.", "bad");
    }
    const incoming = reg.installing ?? reg.waiting;
    if (!incoming) {
      // Said on the button itself, where you're looking, rather than in a toast over the page.
      update.replaceChildren(icon("check", 16), h("span", null, "Up to date"));
      update.classList.add("btn-done");
      window.setTimeout(() => {
        update.replaceChildren(icon("history", 16), h("span", null, "Check"));
        update.classList.remove("btn-done");
        update.disabled = false;
      }, 4000);
      return;
    }
    label("Downloading");
    await new Promise<void>(done => {
      const t = window.setTimeout(done, 30_000);
      const settle = () => { if (incoming.state === "activated" || incoming.state === "redundant") { clearTimeout(t); done(); } };
      incoming.addEventListener("statechange", settle);
      settle();
    });
    ready = true;
    update.disabled = false;
    update.classList.add("btn-accent");
    label("Restart");
    toast("Update ready: restart to use it", "good");
  });

  const activityCount = recentActivity().length;
  return [
    setting("Clock", "How the time in the top bar is written.",
      segmented<Prefs["clock"]>("Clock", ctx.prefs.clock, [["auto", "Auto"], ["12", "12-hour"], ["24", "24-hour"]], clock => ctx.setPrefs({ clock }))),
    setting("Offline play", "The launcher opens without the internet. Each game plays offline too, once you've opened it here.", offline),
    setting("Updates", "New versions arrive by themselves and load when they interrupt nothing. Check now if you like.", update),
    h("div", { class: "setting" }, h("div", null, h("b", null, "Storage"), storage)),
    setting("Recently played", `${activityCount} ${activityCount === 1 ? "entry" : "entries"} in "Continue playing". Your saves aren't touched.`,
      h("button", {
        class: "btn btn-sm", type: "button", disabled: !activityCount,
        onclick: (e: Event) => { for (const g of GAMES) forgetActivity(g.id); (e.currentTarget as HTMLButtonElement).disabled = true; toast("Cleared"); },
      }, icon("eraser", 16), "Clear")),
    setting("Reset settings", "Put sound, look and theme, controller and playing choices back as they came. Your games and saves aren't touched.",
      resetButton(ctx)),
  ];
}

/** Greys out a setting that can't apply right now (volume, with sounds off). */
function dimIf(off: boolean, row: HTMLElement): HTMLElement {
  row.classList.toggle("setting-off", off);
  return row;
}

/** The settings as they were before the last reset, and until when "Undo" is offered. */
let undo: { prefs: Prefs; until: number } | null = null;

/**
 * Reset asks once ("Reset all?") before it acts, then offers "Undo" for a few seconds.
 * The page redraws when settings change, so the undo lives outside the button.
 */
function resetButton(ctx: ViewContext): HTMLElement {
  if (undo && Date.now() < undo.until) {
    const saved = undo.prefs;
    const b = h("button", {
      class: "btn btn-sm", type: "button",
      onclick: () => { undo = null; ctx.setPrefs(saved); toast("Settings put back", "good"); },
    }, icon("history", 16), "Undo");
    window.setTimeout(() => { if (b.isConnected) b.replaceWith(resetButton(ctx)); }, undo.until - Date.now());
    return b;
  }
  undo = null;
  let armed = 0;
  const b = h("button", { class: "btn btn-sm", type: "button" }, "Reset");
  b.addEventListener("click", () => {
    if (!armed) {
      b.textContent = "Reset all?";
      b.classList.add("btn-danger");
      armed = window.setTimeout(() => { armed = 0; b.textContent = "Reset"; b.classList.remove("btn-danger"); }, 4000);
      return;
    }
    clearTimeout(armed);
    undo = { prefs: { ...ctx.prefs }, until: Date.now() + 8000 };
    ctx.setPrefs({ ...DEFAULT_PREFS });
    toast("Settings reset. Undo is beside it for a few seconds.");
  });
  return b;
}

/** On or off: asks the app what it's set to, then lets you change it. */
function autostartPicker(): HTMLElement {
  const box = h("span", { class: "autostart-pick" });
  const draw = (on: boolean) => box.replaceChildren(segmented<"on" | "off">("Open with your computer", on ? "on" : "off", [["on", "On"], ["off", "Off"]], async v => {
    try {
      draw(await setAppAutostart(v === "on"));
    } catch (e) {
      toast(`Couldn't change that: ${String((e as Error)?.message ?? e)}`, "bad", 6000);
      void appAutostart().then(draw, () => {});
    }
  }));
  draw(false);
  void appAutostart().then(draw, () => {});
  return box;
}

/** The settings, one category at a time, like the console's System blade. */
const CATEGORIES = [
  { id: "account", label: "Account", icon: "user" },
  { id: "sound", label: "Sound", icon: "soundOn" },
  { id: "look", label: "Look", icon: "palette" },
  { id: "controller", label: "Controller", icon: "gamepad" },
  { id: "playing", label: "Playing", icon: "play" },
  { id: "system", label: "System", icon: "monitor" },
  { id: "about", label: "About", icon: "info" },
] as const;
type Category = (typeof CATEGORIES)[number]["id"];

const isCategory = (v: string | undefined): v is Category => CATEGORIES.some(c => c.id === v);
const PHONE = "(max-width: 760px)";

/** One line under each category in the list: what it's set to now. */
function summary(id: Category, ctx: ViewContext): string {
  const p = ctx.prefs;
  const s = ctx.account;
  switch (id) {
    case "account": return s.status === "signed-in" && s.profile ? `@${s.profile.username}` : s.status === "disabled" ? "Saved on this device" : "Playing as a guest";
    case "sound": return p.sound ? `On · ${p.volume}` : "Off";
    case "look": return `${THEMES.find(t => t[0] === p.theme)?.[1] ?? "Ribbons"} · ${p.motion === "less" ? "less motion" : p.background}`;
    case "controller": return p.buttons === "auto" ? "Button icons to match" : p.buttons === "ps" ? "PlayStation buttons" : "Xbox buttons";
    case "playing": return inDesktopApp() ? "In the app" : p.openIn === "new" ? "Games open in a new tab" : "Games open in this tab";
    case "system": return "Clock, offline, updates, storage";
    case "about": return `${GAMES.length} games · credits`;
  }
}

function installRow(): HTMLElement {
  if (inAndroidApp()) {
    return setting("App", `You're playing in ${PLATFORM.name} for Android, version ${window.TuckzedAndroid!.version()}. It updates itself: it looks for a new version each time it opens.`,
      h("button", { class: "btn btn-sm", type: "button", "data-sfx": "open", onclick: () => window.TuckzedAndroid!.checkForUpdate() }, icon("download", 16), "Check for updates"));
  }
  if (inDesktopApp()) {
    const mac = appOs() === "mac";
    return setting("App", `You're playing in ${PLATFORM.name} for ${mac ? "Mac" : "Windows"}, version ${window.__TUCKZED_APP__!.version}. It updates itself, and ${mac ? "Control-Command-F" : "F11"} makes it full screen.`,
      h("span", { class: "chip chip-good" }, icon("check", 14), mac ? "Mac app" : "Windows app"));
  }
  if (installed()) return setting("App", `${PLATFORM.name} is installed on this device.`, h("span", { class: "chip" }, icon("check", 14), "Installed"));
  if (canInstall()) {
    return setting("Install the app", "Play full screen, straight from your home screen or dock.",
      h("button", { class: "btn btn-sm", type: "button", onclick: async () => { if (await install()) toast("Installed", "good"); } }, icon("download", 16), "Install"));
  }
  return setting("Install the app", isIOS()
    ? "Tap the Share button (in Safari it may be under ⋯), then \"Add to Home Screen\". It opens full screen, like an app."
    : "Use your browser's menu and choose \"Install\" or \"Add to Home Screen\".", null);
}

/** What each category holds. */
function rows(id: Category, ctx: ViewContext): Child[] {
  const s = ctx.account;
  switch (id) {
    case "account": return accountRows(ctx);
    case "sound": return [
      setting("Sounds", "Little clicks and chimes when you point at and press things.",
        segmented<"on" | "off">("Sounds", ctx.prefs.sound ? "on" : "off", [["on", "On"], ["off", "Off"]], v => {
          ctx.setPrefs({ sound: v === "on" });
          if (v === "on") sfx("on");
        })),
      dimIf(!ctx.prefs.sound, setting("Volume", ctx.prefs.sound ? "How loud those sounds are. Each game has its own volume." : "Turn sounds on to choose how loud they are. Each game has its own volume.",
        segmented<Prefs["volume"]>("Volume", ctx.prefs.volume, [["low", "Low"], ["medium", "Medium"], ["high", "High"]], volume => {
          ctx.setPrefs({ volume });
          sfx("pick");
        }, !ctx.prefs.sound))),
    ];
    case "look": return [
      h("div", { class: "setting setting-wide" },
        h("div", null, h("b", null, "Theme"), h("small", null, "The scene behind every page.")),
        themePicker(ctx.prefs.theme, theme => ctx.setPrefs({ theme }))),
      setting("Background", "Whether the theme's lights and ribbons drift slowly, or hold still.",
        segmented<Prefs["background"]>("Background", ctx.prefs.background, [["moving", "Moving"], ["still", "Still"]], background => ctx.setPrefs({ background }))),
      setting("Motion", "Less: pages swap without sliding, and nothing moves that doesn't have to.",
        segmented<Prefs["motion"]>("Motion", ctx.prefs.motion, [["auto", "Full"], ["less", "Less"]], motion => ctx.setPrefs({ motion }))),
    ];
    case "controller": return [
      setting("Button icons", "Which buttons the hints show: the controller you're holding, or always one kind.",
        segmented<Prefs["buttons"]>("Button icons", ctx.prefs.buttons, [["auto", "Auto"], ["xbox", "Xbox"], ["ps", "PlayStation"]], buttons => ctx.setPrefs({ buttons }))),
      setting("Button hints", "What each button does, along the foot of the page while you use a controller.",
        segmented<"on" | "off">("Button hints", ctx.prefs.hints ? "on" : "off", [["on", "Show"], ["off", "Hide"]], v => ctx.setPrefs({ hints: v === "on" }))),
      padRow(),
      setting("Shortcuts", "Every key and button, on one card.",
        h("button", { class: "btn btn-sm", type: "button", "data-sfx": "open", onclick: shortcuts }, icon("keyboard", 16), "Show")),
    ];
    case "playing": return [
      !inDesktopApp() && !inAndroidApp() && setting("Open games", "Play in this tab, or keep the launcher open in its own tab.",
        segmented<Prefs["openIn"]>("Open games", ctx.prefs.openIn, [["same", "This tab"], ["new", "New tab"]], openIn => ctx.setPrefs({ openIn }))),
      offerDesktopApp() && setting(`${PLATFORM.name} for ${appSystems()}`,
        onAndroid() ? "The whole platform as an app on your phone. It stays up to date with the site, and updates itself."
          : `The whole platform in a window of its own on your computer${deviceOs() ? ` (this one's a ${deviceOs() === "mac" ? "Mac" : "Windows PC"})` : ""}. It stays up to date with the site, and updates itself.`,
        h("button", { class: "btn btn-sm", type: "button", "data-sfx": "open", onclick: openDesktopApp }, icon("download", 16), "Download")),
      installRow(),
      accountsEnabled() && setting("Friend pop-ups", "A note at the foot of the page when a friend comes online, starts a game or wins a trophy. Friends you've muted never pop up.",
        segmented<"on" | "off">("Friend pop-ups", ctx.prefs.friendPops ? "on" : "off", [["on", "On"], ["off", "Off"]], v => ctx.setPrefs({ friendPops: v === "on" }))),
      appCanNotify() && setting("Notifications", "When the app isn't in front, a friend's message or invite shows as your computer's own notification.",
        segmented<"on" | "off">("Notifications", appNotify() ? "on" : "off", [["on", "On"], ["off", "Off"]], v => setAppNotify(v === "on"))),
      appCanDiscord() && setting("Show on Discord", "While the app's open, your Discord status shows the game you're playing, for how long, and your party.",
        segmented<"on" | "off">("Show on Discord", discordStatus() ? "on" : "off", [["on", "On"], ["off", "Off"]], v => setDiscordStatus(v === "on"))),
      appCan("autostart") && setting("Open with your computer", "Start the app when you sign in, waiting in the taskbar or Dock until you want it.", autostartPicker()),
      inDesktopApp() && (appCan("uninstall")
        ? setting("Uninstall the app", `Remove ${PLATFORM.name} for ${appOs() === "mac" ? "Mac from this Mac" : "Windows from this PC"}. Your account and saves stay on ${PLATFORM.domain}.`,
          h("button", { class: "btn btn-sm btn-danger", type: "button", "data-sfx": "open", onclick: confirmUninstall }, icon("trash", 16), "Uninstall"))
        : setting("Uninstall the app", appOs() === "mac" ? "Quit the app, then drag tuckzed from Applications to the Trash." : "In Windows Settings: Apps, then Installed apps, then tuckzed, then Uninstall.", null)),
    ];
    case "system": return systemRows(ctx);
    case "about": return [
      h("div", { class: "about-id" },
        h("img", { src: `${import.meta.env.BASE_URL}icons/icon-192.png`, alt: "", width: 56, height: 56 }),
        h("div", null, h("b", null, PLATFORM.name), h("small", null, PLATFORM.domain))),
      h("ul", { class: "about-games" }, GAMES.map(g => h("li", null, h("span", null, g.title), h("small", null, `version ${g.version}`)))),
      h("div", { class: "credits" },
        h("p", null, "Most games, music and sounds are made for this site. Some games and 3D models come from other creators and are used under their licences, credited on each game's page."),
        h("details", { class: "avatar-credits" },
          h("summary", null, `Avatars: ${AVATAR_PACKS.length} packs by ${new Set(AVATAR_PACKS.map(p => p.credit.by)).size} artists, put together with DiceBear`),
          h("ul", null, ...AVATAR_PACKS.map(p => h("li", null,
            h("b", null, p.name), ": ",
            h("a", { href: p.credit.url, target: "_blank", rel: "noopener" }, p.credit.work), ` by ${p.credit.by} (${p.credit.license})`))),
          h("p", null, "On coloured backgrounds made for this site.")),
        s.status === "disabled" && h("p", { class: "muted" }, "Accounts aren't set up on this copy of the site, so everything stays on this device.")),
    ];
  }
}

/**
 * Settings, the way the console laid out its System page: the categories in a list, and the one
 * you've chosen beside it. On a phone they're two screens: the list, then the category, with Back.
 */
export const SettingsView: View = ctx => {
  const wanted = ctx.route.parts[1];
  let chosen: Category | null = isCategory(wanted) ? wanted : null;
  // (with none chosen, a wide screen opens on the first; a phone shows the list)
  const shownId = () => chosen ?? (matchMedia(PHONE).matches ? null : "account");

  const list = h("nav", { class: "sys-list", "aria-label": "Settings" },
    CATEGORIES.map(c => h("a", { class: "sys-item", href: link(`settings/${c.id}`), "data-id": c.id, "data-sfx": "pick" },
      h("span", { class: "sys-ic", "aria-hidden": "true" }, icon(c.icon, 22)),
      h("span", { class: "sys-text" }, h("b", null, c.label), h("small", null, summary(c.id, ctx))),
      h("span", { class: "sys-go", "aria-hidden": "true" }, icon("chevronRight", 18)))));
  const panel = h("section", { class: "sys-panel card" });
  const wrap = h("div", { class: "sys" }, list, panel);

  const draw = (animate: boolean) => {
    const id = shownId();
    wrap.classList.toggle("has-panel", !!id);
    for (const a of list.querySelectorAll<HTMLElement>(".sys-item")) {
      if (a.dataset.id === id) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    if (!id) return void panel.replaceChildren();
    const c = CATEGORIES.find(x => x.id === id)!;
    panel.replaceChildren(
      h("header", { class: "sys-head" },
        h("a", { class: "sys-back", href: link("settings"), "aria-label": "All settings" }, icon("chevronLeft", 20)),
        icon(c.icon, 22), h("h2", null, c.label)),
      h("div", { class: "sys-body" }, rows(id, ctx)));
    if (animate) {
      panel.classList.remove("sys-in");
      void panel.offsetWidth;
      panel.classList.add("sys-in");
    }
  };
  draw(false);

  const page = h("div", { class: "page page-settings", "data-section": "settings" },
    h("header", { class: "page-head" }, h("div", null, h("h1", null, "Settings"), h("p", null, "Your account, and how tuckzed works on this device"))),
    wrap) as RoutedPage;
  // Another category: the list stays, only the panel changes.
  page.reroute = route => {
    if ((route.parts[0] ?? "") !== "settings") return false;
    const next = route.parts[1];
    chosen = isCategory(next) ? next : null;
    draw(true);
    if (matchMedia(PHONE).matches) window.scrollTo(0, 0);
    return true;
  };
  return page;
};
