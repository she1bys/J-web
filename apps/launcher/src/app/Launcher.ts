import { PLATFORM, account, accountsEnabled, linkError, type AccountState } from "@joanagame/shared";
import { openAuth } from "../components/authDialog";
import { avatar } from "../components/avatar";
import { startGamepad } from "../components/gamepad";
import { h } from "../components/dom";
import { reveal } from "../components/fx";
import { icon, logoMark } from "../components/icons";
import { space } from "../components/space";
import { setSoundEnabled, sfx, wireSounds } from "../components/sound";
import { toast } from "../components/toast";
import { GameView } from "../views/game";
import { GamesView } from "../views/games";
import { HomeView } from "../views/home";
import { NotFoundView } from "../views/notFound";
import type { View, ViewContext } from "../views/parts";
import { ProfileView } from "../views/profile";
import { SettingsView } from "../views/settings";
import { loadPrefs, savePrefs, type Prefs } from "./prefs";
import { currentRoute, link, navigate } from "./router";

const NAV = [
  { path: "", label: "Home", icon: "home" },
  { path: "games", label: "Games", icon: "grid" },
  { path: "profile", label: "Me", icon: "user" },
  { path: "settings", label: "Settings", icon: "gear" },
] as const;

function viewFor(section: string): View {
  switch (section) {
    case "": return HomeView;
    case "games": return currentRoute().parts[1] ? GameView : GamesView;
    case "profile": return ProfileView;
    case "settings": return SettingsView;
    default: return NotFoundView;
  }
}

/** The launcher: the frame around every page, and the router that swaps pages in it. */
export class Launcher {
  private main = h("main", { class: "main", id: "main", tabindex: "-1" });
  private pills = h("nav", { class: "pills", "aria-label": "Main" });
  private pillMark = h("span", { class: "pill-mark", "aria-hidden": "true" });
  private navLinks: HTMLAnchorElement[] = [];
  private chipSlot = h("div", { class: "chip-slot" });
  private topbar = h("header", { class: "topbar" });
  private soundBtn = h("button", { type: "button", class: "icon-btn sound-btn", "data-sfx": "" });
  private statusEl = h("span", { class: "status" }, h("i"), h("span"));
  private prefs: Prefs = loadPrefs();
  private acct: AccountState = account.state;
  private lastKey = "";
  private askedRecovery = false;
  private drawn = false;
  private visited: string[] = [location.hash];

  constructor(root: HTMLElement) {
    setSoundEnabled(this.prefs.sound);
    root.replaceChildren(space(), this.frame());
    wireSounds(document.body);
    this.drawSound();
    startGamepad({
      page: step => {
        const section = currentRoute().parts[0] ?? "";
        const i = Math.max(0, NAV.findIndex(n => n.path === section));
        sfx("nav");
        navigate(NAV[(i + step + NAV.length) % NAV.length].path);
      },
      settings: () => { sfx("nav"); navigate("settings"); },
      back: () => {
        // Back to the page you came from in the launcher; from the first page, back to Home.
        if (this.visited.length > 1) history.back();
        else if ((currentRoute().parts[0] ?? "") !== "") navigate("");
        else return;
        sfx("nav");
      },
    });

    window.addEventListener("hashchange", () => {
      // Remember the way here, so a controller's B button can go back along it.
      if (this.visited.at(-2) === location.hash) this.visited.pop();
      else this.visited.push(location.hash);
      this.render(true);
    });
    window.addEventListener("resize", () => this.movePill());
    // The top bar turns to frosted glass once the page scrolls under it.
    const onScroll = () => this.topbar.classList.toggle("scrolled", window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    window.addEventListener("online", () => this.drawStatus());
    window.addEventListener("offline", () => this.drawStatus());
    document.addEventListener("keydown", e => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
      if (e.key === "/" && !typing && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        if (currentRoute().parts[0] !== "games" || currentRoute().parts[1]) navigate("games");
        requestAnimationFrame(() => document.getElementById("game-search")?.focus());
      }
    });

    account.subscribe(s => {
      this.acct = s;
      this.drawChip();
      this.drawStatus();
      if (s.recovering && !this.askedRecovery) {
        this.askedRecovery = true;
        openAuth("recover");
      }
      // Redraw the page only when something it shows has changed.
      // (Not the avatar: the Me page changes it live, and the top bar redraws on its own.)
      const key = `${s.status}|${s.userId}|${s.profile?.display_name}`;
      if (key !== this.lastKey) {
        this.lastKey = key;
        this.render(false);
      }
    });
    void account.init().then(() => {
      if (linkError) toast(linkError, "bad", 6000);
    });
  }

  private frame(): HTMLElement {
    this.topbar.append(
      h("a", { class: "brand", href: link(""), "aria-label": `${PLATFORM.name} home`, "data-sfx": "nav" }, logoMark(40),
        h("span", { class: "brand-name" }, "Joana's ", h("b", null, "Games"))),
      this.pills,
      h("div", { class: "top-right" }, this.soundBtn, this.chipSlot));
    this.pills.append(this.pillMark, ...NAV.map(n => this.navLink(n.path, n.label, n.icon, "pill")));
    const tabbar = h("nav", { class: "tabbar", "aria-label": "Main" }, NAV.map(n => this.navLink(n.path, n.label, n.icon, "tab-link")));
    this.soundBtn.addEventListener("click", () => {
      this.setPrefs({ sound: !this.prefs.sound });
      if (this.prefs.sound) sfx("on");
    });

    return h("div", { class: "shell" },
      h("a", { class: "skip-link", href: "#main", onclick: (e: Event) => { e.preventDefault(); this.main.focus(); } }, "Skip to content"),
      this.topbar,
      this.main,
      h("footer", { class: "foot" },
        h("span", null, `${PLATFORM.name} ${PLATFORM.version}`),
        this.statusEl),
      tabbar,
    );
  }

  private navLink(path: string, label: string, ic: string, cls: string): HTMLAnchorElement {
    const a = h("a", { class: cls, href: link(path), dataset: { path, sfx: "nav" } }, icon(ic, 22), h("span", null, label));
    this.navLinks.push(a);
    return a;
  }

  /** Slide the highlight under the current page's pill. */
  private movePill(): void {
    const on = this.pills.querySelector<HTMLElement>('[aria-current="page"]');
    if (!on) {
      this.pillMark.style.opacity = "0";
      return;
    }
    this.pillMark.style.opacity = "1";
    this.pillMark.style.width = `${on.offsetWidth}px`;
    this.pillMark.style.transform = `translateX(${on.offsetLeft}px)`;
  }

  private drawSound(): void {
    this.soundBtn.replaceChildren(icon(this.prefs.sound ? "soundOn" : "soundOff", 22));
    this.soundBtn.setAttribute("aria-label", this.prefs.sound ? "Sounds on: click to mute" : "Sounds off: click to turn on");
    this.soundBtn.setAttribute("aria-pressed", String(this.prefs.sound));
    this.soundBtn.title = this.prefs.sound ? "Sounds on" : "Sounds off";
  }

  private drawChip(): void {
    const s = this.acct;
    if (s.status === "signed-in" || (s.status === "loading" && s.profile)) {
      this.chipSlot.replaceChildren(h("a", { class: "account-chip", href: link("profile"), "aria-label": "Your profile", "data-sfx": "nav" },
        avatar(s.profile?.avatar, "sm"),
        h("span", { class: "who hide-phone" }, account.displayName)));
    } else if (s.status === "loading") {
      this.chipSlot.replaceChildren(h("span", { class: "skeleton", style: { width: "110px", height: "44px" } }));
    } else if (accountsEnabled()) {
      this.chipSlot.replaceChildren(
        h("button", { class: "btn btn-sm btn-ghost hide-phone", type: "button", onclick: () => openAuth("signin") }, "Sign in"),
        h("button", { class: "btn btn-sm btn-accent", type: "button", onclick: () => openAuth("signup") }, "Join"));
    } else {
      this.chipSlot.replaceChildren(h("a", { class: "account-chip", href: link("profile"), "aria-label": "Playing as a guest", "data-sfx": "nav" },
        avatar(null, "sm"), h("span", { class: "who hide-phone" }, "Guest")));
    }
  }

  private drawStatus(): void {
    const online = navigator.onLine;
    this.statusEl.dataset.state = online ? "online" : "offline";
    this.statusEl.lastElementChild!.textContent = !online ? "Offline: games still work" : this.acct.status === "disabled" ? "Online · guest mode" : "Online";
  }

  private setPrefs = (patch: Partial<Prefs>): void => {
    this.prefs = { ...this.prefs, ...patch };
    savePrefs(this.prefs);
    if (patch.sound !== undefined) {
      setSoundEnabled(this.prefs.sound);
      this.drawSound();
    }
    // Only the Settings page shows these choices (and Play links read openIn).
    if (patch.openIn || (patch.sound !== undefined && currentRoute().parts[0] === "settings")) this.render(false);
  };

  private render(navigated: boolean): void {
    const route = currentRoute();
    const section = route.parts[0] ?? "";
    for (const a of this.navLinks) {
      const p = a.dataset.path ?? "";
      if (p === section) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    this.movePill();
    document.title = PLATFORM.name;
    const ctx: ViewContext = { route, account: this.acct, prefs: this.prefs, setPrefs: this.setPrefs };
    const scroll = window.scrollY;
    const page = viewFor(section)(ctx);
    // Arrive with motion on a new page; redraws of the same page (sign-in, settings) stay still.
    const animate = navigated || !this.drawn;
    this.drawn = true;
    if (!animate) page.classList.add("still");
    this.main.replaceChildren(page);
    if (animate) reveal(this.main);
    if (navigated) {
      window.scrollTo(0, 0);
      this.main.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, scroll);
    }
  }
}
