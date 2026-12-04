import { PLATFORM, account, accountsEnabled, linkError, type AccountState } from "@joanagame/shared";
import { GAMES } from "../catalog/catalog";
import { openAuth } from "../components/authDialog";
import { avatar } from "../components/avatar";
import { h } from "../components/dom";
import { icon, logoMark } from "../components/icons";
import { toast } from "../components/toast";
import { GameView } from "../views/game";
import { GamesView } from "../views/games";
import { HomeView } from "../views/home";
import { NotFoundView } from "../views/notFound";
import type { View, ViewContext } from "../views/parts";
import { ProfileView } from "../views/profile";
import { SettingsView } from "../views/settings";
import { applyTheme, loadPrefs, savePrefs, type Prefs } from "./prefs";
import { currentRoute, link, navigate } from "./router";

const NAV = [
  { path: "", label: "Home", icon: "home" },
  { path: "games", label: "Games", icon: "grid" },
  { path: "profile", label: "Profile", icon: "user" },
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
  private navLinks: HTMLAnchorElement[] = [];
  private chipSlot = h("div", { class: "top-actions" });
  private statusEl = h("div", { class: "status" }, h("i"), h("span"));
  private searchInput = h("input", { type: "search", placeholder: "Search games", "aria-label": "Search games", autocomplete: "off", enterkeyhint: "search" });
  private searchFns: ((q: string) => void)[] = [];
  private prefs: Prefs = loadPrefs();
  private acct: AccountState = account.state;
  private lastKey = "";
  private askedRecovery = false;

  constructor(root: HTMLElement) {
    applyTheme(this.prefs.theme);
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(this.prefs.theme));
    root.replaceChildren(this.frame());

    window.addEventListener("hashchange", () => this.render(true));
    window.addEventListener("online", () => this.drawStatus());
    window.addEventListener("offline", () => this.drawStatus());
    document.addEventListener("keydown", e => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
      if (e.key === "/" && !typing && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        this.searchInput.focus();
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
      const key = `${s.status}|${s.userId}|${s.profile?.display_name}|${JSON.stringify(s.profile?.avatar ?? null)}`;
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
    const search = h("form", { class: "search", role: "search" }, icon("search", 18), this.searchInput, h("span", { class: "kbd", "aria-hidden": "true" }, "/"));
    search.addEventListener("submit", e => {
      e.preventDefault();
      this.searchInput.blur();
    });
    this.searchInput.addEventListener("input", () => {
      const q = this.searchInput.value.trim();
      const route = currentRoute();
      if (route.parts[0] !== "games" || route.parts[1]) navigate("games");
      else for (const fn of this.searchFns) fn(q);
    });

    const sidenav = h("nav", { class: "sidenav", "aria-label": "Main" },
      NAV.map(n => this.navLink(n.path, n.label, n.icon, "nav-link")),
      GAMES.length > 0 && h("p", { class: "nav-label" }, "Your games"),
      GAMES.map(g => h("a", { class: "nav-link nav-game", href: link(`games/${g.id}`), dataset: { path: `games/${g.id}` } },
        h("i", { class: "dot", style: { background: g.accent } }), h("span", null, g.title))),
      h("div", { class: "nav-foot" }, this.statusEl, h("span", null, `${PLATFORM.name} ${PLATFORM.version}`)),
    );
    const tabbar = h("nav", { class: "tabbar", "aria-label": "Main" }, NAV.map(n => this.navLink(n.path, n.label, n.icon, "tab-link")));

    return h("div", { class: "shell" },
      h("a", { class: "skip-link", href: "#main", onclick: (e: Event) => { e.preventDefault(); this.main.focus(); } }, "Skip to content"),
      h("header", { class: "topbar" },
        h("a", { class: "brand", href: link(""), "aria-label": `${PLATFORM.name} home` }, logoMark(34),
          h("span", { class: "brand-name" }, "Joana", h("b", null, "game"))),
        search,
        this.chipSlot),
      sidenav,
      this.main,
      tabbar,
    );
  }

  private navLink(path: string, label: string, ic: string, cls: string): HTMLAnchorElement {
    const a = h("a", { class: cls, href: link(path), dataset: { path } }, icon(ic, 22), h("span", null, label));
    this.navLinks.push(a);
    return a;
  }

  private drawChip(): void {
    const s = this.acct;
    if (s.status === "signed-in" || (s.status === "loading" && s.profile)) {
      this.chipSlot.replaceChildren(h("a", { class: "account-chip", href: link("profile"), "aria-label": "Your profile" },
        avatar(s.profile?.avatar, "sm"),
        h("span", { class: "who" }, h("b", null, account.displayName), h("small", null, s.profile ? `@${s.profile.username}` : "Signed in"))));
    } else if (s.status === "loading") {
      this.chipSlot.replaceChildren(h("span", { class: "skeleton", style: { width: "120px", height: "40px" } }));
    } else if (accountsEnabled()) {
      this.chipSlot.replaceChildren(
        h("button", { class: "btn btn-ghost btn-sm hide-phone", type: "button", onclick: () => openAuth("signin") }, "Sign in"),
        h("button", { class: "btn btn-primary btn-sm", type: "button", onclick: () => openAuth("signup") }, h("span", { class: "hide-phone" }, "Create account"), h("span", { class: "show-phone" }, "Join")));
    } else {
      this.chipSlot.replaceChildren(h("a", { class: "account-chip", href: link("profile"), "aria-label": "Playing as a guest" },
        avatar(null, "sm"), h("span", { class: "who" }, h("b", null, "Guest"), h("small", null, "Saved on this device"))));
    }
  }

  private drawStatus(): void {
    const online = navigator.onLine;
    this.statusEl.dataset.state = online ? "online" : "offline";
    this.statusEl.lastElementChild!.textContent = !online
      ? "Offline: games still work"
      : this.acct.status === "disabled" ? "Online · guest mode" : "Online";
  }

  private setPrefs = (patch: Partial<Prefs>): void => {
    this.prefs = { ...this.prefs, ...patch };
    savePrefs(this.prefs);
    if (patch.theme) applyTheme(this.prefs.theme);
    if (patch.openIn) this.render(false);
  };

  private render(navigated: boolean): void {
    const route = currentRoute();
    const section = route.parts[0] ?? "";
    const path = route.parts.join("/");
    for (const a of this.navLinks.concat([...document.querySelectorAll<HTMLAnchorElement>(".nav-game")])) {
      const p = a.dataset.path ?? "";
      const on = p === "" ? path === "" : p.includes("/") ? path === p : section === p && !(p === "games" && route.parts[1]);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    if (section !== "games" || route.parts[1]) this.searchInput.value = "";
    document.title = PLATFORM.name;
    this.searchFns = [];
    const ctx: ViewContext = {
      route,
      account: this.acct,
      prefs: this.prefs,
      setPrefs: this.setPrefs,
      onSearch: fn => this.searchFns.push(fn),
      search: this.searchInput.value.trim(),
    };
    const scroll = window.scrollY;
    this.main.replaceChildren(viewFor(section)(ctx));
    if (navigated) {
      window.scrollTo(0, 0);
      this.main.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, scroll);
    }
  }
}
