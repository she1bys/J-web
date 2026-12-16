import { AVATAR_EVENT, CLOUD_DATA_EVENT, PLATFORM, account, accountsEnabled, forumShare, inviteGame, inviteJoin, isMuted, linkError, partyInvite, showPartyBar, social, startDesktopNotifications, startPresence, type AccountState } from "@joanagame/shared";
import { openAuth } from "../components/authDialog";
import { myAvatarFrame } from "../components/avatar";
import { currentInput, focusAt, focusIndex, moveFocus, onInputChange, padStart, setPadStyle, startGamepad, type Dir } from "../components/gamepad";
import { buttonCap } from "../components/buttonHint";
import { toggleGuide } from "../components/guide";
import { h } from "../components/dom";
import { reveal } from "../components/fx";
import { reducedMotion as reduced } from "../components/motion";
import { placeTabBar, turnPage } from "../components/pageTurn";
import { homeParty, partySlot } from "../components/partySlot";
import { icon, logoWord } from "../components/icons";
import { VOLUMES, setSoundEnabled, setSoundVolume, sfx, wireSounds } from "../components/sound";
import { toast } from "../components/toast";
import { welcomeBack } from "../components/welcomeBack";
import { TROPHY_EVENT, startTrophySync, trophyCounts } from "@joanagame/shared/trophies";
import { groups } from "@joanagame/shared/groups";
import { trophyScore } from "../components/trophy";
import { notifyButton, openNotifications } from "../components/notifications";
import { openShortcuts } from "../components/shortcuts";
import { connectionStrip } from "../components/connection";
import { startFriendPops } from "../components/friendPops";
import { startPlayerCards } from "../components/playerCard";
import { searchButton, openQuickSearch, wireQuickSearch, type SearchHooks } from "../components/quickSearch";
import { gameById } from "../catalog/catalog";
import { watchBadges } from "../views/badges";
import { GameView } from "../views/game";
import { GamesView } from "../views/games";
import { HomeView } from "../views/home";
import { NotFoundView } from "../views/notFound";
import type { RoutedPage, View, ViewContext } from "../views/parts";
import { PlayerView } from "../views/player";
import { ProfileView } from "../views/profile";
import { SettingsView } from "../views/settings";
import { SocialView } from "../views/social";
import { ForumsView } from "../views/forums";
import { isWinter, loadPrefs, savePrefs, type Prefs } from "./prefs";
import { ROUTE_EVENT, currentRoute, link, navigate, routeKey } from "./router";

const NAV = [
  { path: "", label: "Home", icon: "home" },
  { path: "games", label: "Games", icon: "grid" },
  { path: "forums", label: "Forums", icon: "forum" },
  { path: "social", label: "Social", icon: "users" },
  { path: "profile", label: "Me", icon: "user" },
  { path: "settings", label: "Settings", icon: "gear" },
] as const;

function viewFor(section: string): View {
  switch (section) {
    case "": return HomeView;
    case "games": return currentRoute().parts[1] ? GameView : GamesView;
    case "forums": return ForumsView;
    case "social": return SocialView;
    case "players": return PlayerView;
    case "profile": return ProfileView;
    case "settings": return SettingsView;
    default: return NotFoundView;
  }
}

/** The launcher: the frame around every page, and the router that swaps pages in it. */
export class Launcher {
  private main = h("main", { class: "main", id: "main", tabindex: "-1" });
  private pills = h("nav", { class: "pills", "aria-label": "Main" });
  private navLinks: HTMLAnchorElement[] = [];
  private chipSlot = h("div", { class: "chip-slot" });
  private topbar = h("header", { class: "topbar" });
  private cornerBrand!: HTMLAnchorElement;
  /** (computers: the voice party you're in, in the bottom-left corner) */
  private partyDock = h("div", { class: "party-dock" });
  private prefs: Prefs = loadPrefs();
  private acct: AccountState = account.state;
  private lastKey = "";
  private askedRecovery = false;
  private drawn = false;
  private visited: string[] = [routeKey()];
  /** Behind the tab that's on: a soft glow that glides along to the next one. */
  private tabBar = h("span", { class: "tab-bar", "aria-hidden": "true" });
  /** The tabs along the bottom on a phone, and the glowing green line that slides to the one that's on. */
  private bottomTabs = h("nav", { class: "tabbar", "aria-label": "Main" }, h("span", { class: "tab-glow", "aria-hidden": "true" }));
  /** Where the page shown sits in the strip of pages (the tabs' order; a game's page just after Games). */
  private place = -1;
  /** Where the controller's choice was on each page, to come back to it. */
  private spots = new Map<string, number>();
  private shownHash = routeKey();
  /** What the controller's buttons do, at the foot of every page but Home (which has its own). */
  private padHints = h("div", { class: "pad-hints", "aria-hidden": "true" });

  constructor(root: HTMLElement) {
    this.applyPrefs();
    // the whole launcher is a light dashboard (index.html paints the first frame the same)
    document.documentElement.classList.add("dash");
    // a pale room with soft white ribbons behind every page
    root.replaceChildren(h("div", { class: "space", "aria-hidden": "true" }, h("i", { class: "glow glow-a" }), h("i", { class: "glow glow-b" }), h("i", { class: "glow glow-c" }), h("i", { class: "wave wave-a" }), h("i", { class: "wave wave-b" }), h("i", { class: "wave wave-c" }), h("i", { class: "snow snow-a" }), h("i", { class: "snow snow-b" }), h("i", { class: "frost" })), this.frame());
    wireSounds(document.body);
    // G opens the guide too (not while typing, and not over another window).
    window.addEventListener("keydown", e => {
      if ((e.key ?? "").toLowerCase() !== "g" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable]")) return;
      const top = document.querySelector("dialog[open]");
      if (top && !top.classList.contains("guide")) return;
      e.preventDefault();
      this.guide();
    });
    // Your account's settings and history arrived after the launcher started (or you just signed in).
    // Live from another device too: the scene, sounds and the rest change here at once. The page
    // is only drawn again where it shows what changed (Settings, Home's "Continue playing", Play
    // links), and never under your fingers while you're typing.
    let activity = localStorage.getItem(`${PLATFORM.storagePrefix}.activity`);
    window.addEventListener(CLOUD_DATA_EVENT, () => {
      const was = this.prefs;
      this.prefs = loadPrefs();
      this.applyPrefs();
      const nowActivity = localStorage.getItem(`${PLATFORM.storagePrefix}.activity`);
      const section = currentRoute().parts[0] ?? "";
      const redraw = section === "settings" ? JSON.stringify(was) !== JSON.stringify(this.prefs)
        : was.openIn !== this.prefs.openIn || (section === "" && nowActivity !== activity);
      activity = nowActivity;
      const typing = (document.activeElement as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
      if (redraw && !typing) this.render(false);
    });
    // Trophies: the account's arriving after you sign in, or a game in another tab earning one.
    // Only the pages that show them are drawn again (and not under your fingers).
    startTrophySync();
    let trophyTimer = 0;
    const trophiesChanged = () => {
      this.drawChip();
      window.clearTimeout(trophyTimer);
      trophyTimer = window.setTimeout(() => {
        const [section, sub] = currentRoute().parts;
        const typing = (document.activeElement as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable], .tc-detail.open");
        if (!typing && (section === "profile" || (section === "games" && sub))) this.render(false);
      }, 300);
    };
    window.addEventListener(TROPHY_EVENT, trophiesChanged);
    window.addEventListener("storage", e => { if (e.key?.startsWith(`${PLATFORM.storagePrefix}.trophies.`)) trophiesChanged(); });
    window.addEventListener("pageshow", e => { if (e.persisted) trophiesChanged(); });
    startGamepad({
      page: step => this.step(step),
      settings: () => { sfx("nav"); navigate("settings"); },
      guide: () => this.guide(),
      back: () => {
        // Back to the page you came from in the launcher; from the first page, back to Home.
        if (this.visited.length > 1) history.back();
        else if ((currentRoute().parts[0] ?? "") !== "") navigate("");
        else return;
        sfx("back");
      },
    });

    window.addEventListener(ROUTE_EVENT, () => {
      // Remember the way here, so a controller's B button can go back along it.
      if (this.visited.at(-2) === routeKey()) this.visited.pop();
      else this.visited.push(routeKey());
      this.render(true);
    });
    // The top bar gets a solid backing once the page scrolls under it.
    const onScroll = () => this.topbar.classList.toggle("scrolled", window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    // (and after a page change, which can land part-way down without a scroll of its own)
    window.addEventListener(ROUTE_EVENT, () => requestAnimationFrame(onScroll));
    onScroll();
    // (offline and back: the connection strip under the top bar says so)
    document.addEventListener("keydown", e => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
      // [ and ] (like a controller's shoulder buttons): the tab before or after this one
      if ((e.key === "[" || e.key === "]") && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        this.step(e.key === "]" ? 1 : -1);
      }
      const dialog = !!document.querySelector("dialog[open]");
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.defaultPrevented;
      const [section, sub] = currentRoute().parts;
      // Esc on a game's page (or a player's): back to where you came from, like B on a controller
      // (and on a phone, from a settings category back to the list)
      const phoneSettings = section === "settings" && !!sub && matchMedia("(max-width: 760px)").matches;
      if (e.key === "Escape" && plain && !typing && !dialog && ((section === "games" && sub) || (section === "forums" && sub) || section === "players" || phoneSettings)) {
        e.preventDefault();
        if (phoneSettings) navigate("settings");
        else if (this.visited.length > 1) history.back(); else navigate(section === "games" ? "games" : section === "forums" ? "forums" : "social");
        sfx("back");
        return;
      }
      // The arrow keys move from thing to thing, as a controller's stick does (Home has its own
      // turns: views/home.ts). Not in a field, a slider or a group that takes the arrows itself.
      const dir = ({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" } as Record<string, Dir>)[e.key];
      // (a one-line search box has no use for up and down: they leave it)
      const leaves = !!typing && (e.target as HTMLElement).matches('input[type="search"]') && (dir === "up" || dir === "down");
      if (dir && plain && (!typing || leaves) && !dialog && (section ?? "") !== "") {
        const active = document.activeElement as HTMLElement | null;
        const own = active?.closest('[role="radiogroup"], [role="slider"], [role="listbox"], [role="menu"], [role="tablist"], input[type="range"], [data-own-keys]');
        if (!own && moveFocus(dir)) { e.preventDefault(); sfx("hover"); return; }
      }
      if ((e.key === "n" || e.key === "N") && plain && !typing && !dialog && openNotifications()) {
        e.preventDefault();
        return;
      }
      // ? (Shift and /): the shortcut sheet, with this page's own at the top
      if (e.key === "?" && !typing && !dialog && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        openShortcuts();
        return;
      }
      if (e.key === "/" && !typing && !dialog) {
        e.preventDefault();
        if (currentRoute().parts[0] !== "games" || currentRoute().parts[1]) navigate("games");
        requestAnimationFrame(() => document.getElementById("game-search")?.focus());
      }
    });

    // Quick search: Ctrl+K (⌘K) anywhere, the button in the top bar, or Search in the guide.
    wireQuickSearch(this.search);

    // Back from a game: a word about it (and once the intro, if any, has made way).
    const back = () => welcomeBack(this.prefs.openIn === "new");
    window.setTimeout(back, document.documentElement.classList.contains("intro") ? 2900 : 500);
    // Badges a moderator gave you: a pop-up for each new one (after the intro and the welcome back).
    watchBadges(document.documentElement.classList.contains("intro") ? 4200 : 1500);
    window.addEventListener("pageshow", e => { if (e.persisted) back(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") back(); });

    window.addEventListener(AVATAR_EVENT, () => this.drawChip());
    account.subscribe(s => {
      this.acct = s;
      this.drawChip();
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

    // Friends: the count of unread messages on the Social tab, and a note when one arrives
    // while you're somewhere else. Friends also see you're around.
    social.start();
    // Group chats (and "is typing…", which comes with them).
    groups.start();
    // In the desktop app: the computer's own notifications for them while it isn't in front.
    startDesktopNotifications({ gameTitle: id => gameById(id)?.title });
    startPresence(null);
    // Friends coming online, starting a game, winning a trophy: a pop-up at the foot of the page.
    startFriendPops(() => this.prefs.friendPops);
    startPlayerCards();
    // The voice party you're in, on every page (packages/shared/src/party.ts).
    // It sits in the bottom-left corner, with room kept for it at the foot of every page (on
    // phones, a tab along the bottom), so it never covers anything on the page.
    homeParty(this.partyDock, this.bottomTabs);
    showPartyBar({
      gameTitle: id => gameById(id)?.title,
      mount: partySlot,
      // (a chat with them that's open has the invite's card in it already)
      skipInvite: friend => {
        const route = currentRoute();
        const f = social.state.friends.find(x => x.id === friend);
        return !!f && route.parts[0] === "social" && route.parts[1]?.toLowerCase() === f.username.toLowerCase();
      },
      onInvite: () => sfx("pick"),
    });
    const socialBadge = () => {
      const s = social.state;
      const n = Object.values(s.unread).reduce((a, b) => a + b, 0) + s.incoming.length + groups.unreadTotal + groups.state.invites.length;
      for (const a of this.navLinks) {
        if (a.dataset.path !== "social") continue;
        let badge = a.querySelector<HTMLElement>(".nav-badge");
        if (!n) { badge?.remove(); continue; }
        const was = Number(badge?.dataset.n ?? 0);
        badge ??= a.appendChild(h("span", { class: "nav-badge", "aria-hidden": "true" }));
        badge.textContent = n > 99 ? "99+" : String(n);
        badge.dataset.n = String(n);
        // (a bump when the number goes up, not every time it's drawn)
        if (was && n > was) {
          badge.classList.remove("bump");
          void badge.offsetWidth;
          badge.classList.add("bump");
        }
      }
      for (const a of this.navLinks) if (a.dataset.path === "social") a.setAttribute("aria-label", n ? `Social, ${n} new` : "Social");
    };
    social.subscribe(socialBadge);
    groups.subscribe(socialBadge);
    // A message in a group, while you're somewhere else: a note (not for a muted group).
    groups.onMessage(m => {
      if (m.kind === "event" || m.sender === this.acct.userId || isMuted(`g:${m.recipient}`)) return;
      const route = currentRoute();
      if (route.parts[0] === "social" && route.parts[1] === "g" && route.parts[2] === m.recipient) return;
      const g = groups.group(m.recipient);
      if (!g) return;
      sfx("pick");
      const who = social.state.friends.find(x => x.id === m.sender)?.display_name ?? "Someone";
      const game = inviteGame(m.body);
      const text = partyInvite(m.body) ? "invited everyone to a party" : forumShare(m.body) ? `shared a thread: ${forumShare(m.body)!.title}`
        : game ? `invited everyone to play ${gameById(game)?.title ?? "a game"}` : m.body.length > 70 ? `${m.body.slice(0, 70)}…` : m.body;
      toast(`${g.name} · ${who}: ${text}`);
    });
    social.onMessage(m => {
      if (m.sender === this.acct.userId || isMuted(m.sender)) return;
      const f = social.state.friends.find(x => x.id === m.sender);
      const route = currentRoute();
      if (!f || (route.parts[0] === "social" && route.parts[1]?.toLowerCase() === f.username.toLowerCase())) return;
      sfx("pick");
      const g = inviteGame(m.body);
      if (partyInvite(m.body)) return; // (it pops up along the bottom: packages/shared/src/partyPopup.ts)
      const shared = forumShare(m.body);
      if (shared) { toast(`${f.display_name} shared a thread: ${shared.title}`); return; }
      toast(g ? inviteJoin(m.body) ? `${f.display_name} challenged you to ${gameById(g)?.title ?? "a game"} online` : `${f.display_name} invited you to play ${gameById(g)?.title ?? "a game"}` : `${f.display_name}: ${m.body.length > 80 ? `${m.body.slice(0, 80)}…` : m.body}`);
    });
  }

  private frame(): HTMLElement {
    // the wordmark, in the window's top-left corner (outside the bar): it fades out of the way as
    // you scroll down the page, and back as soon as you scroll up
    // (it rises in letter by letter once a visit; after that it's simply there, whole, when a page opens)
    let seen = false;
    try { seen = sessionStorage.getItem("jweb.wordmark") === "1"; sessionStorage.setItem("jweb.wordmark", "1"); } catch { /* private mode */ }
    const word = logoWord(30, false, seen);
    const brand = h("a", { class: "brand corner-brand", href: link(""), "aria-label": `${PLATFORM.name} home`, title: PLATFORM.name, "data-sfx": "nav" }, word);
    let lastY = window.scrollY;
    const follow = () => {
      const y = window.scrollY;
      const away = y > 40 && y > lastY + 2 ? true : y < lastY - 2 || y <= 40 ? false : brand.classList.contains("away");
      lastY = y;
      if (away === brand.classList.contains("away")) return;
      brand.classList.toggle("away", away);
      brand.inert = away;
    };
    window.addEventListener("scroll", follow, { passive: true });
    // (a new page starts at the top, with it showing)
    window.addEventListener(ROUTE_EVENT, () => requestAnimationFrame(follow));
    this.cornerBrand = brand;
    this.topbar.append(
      this.pills,
      h("div", { class: "top-right" },
        // The guide, where it can be seen: it's also the controller's View button, and G.
        h("button", { class: "qs-btn guide-btn", type: "button", "aria-label": "Guide (G)", title: "Guide (G)", "data-sfx": "", onclick: () => this.guide() }, icon("gamepad", 20)),
        notifyButton(), searchButton(this.search), this.clock(), this.chipSlot));
    this.pills.append(...NAV.map(n => this.navLink(n.path, n.label, n.icon, "pill")), this.tabBar);
    window.addEventListener("resize", () => placeTabBar(this.pills, this.tabBar));
    void document.fonts?.ready.then(() => placeTabBar(this.pills, this.tabBar));
    const tabbar = this.bottomTabs;
    tabbar.append(...NAV.map(n => this.navLink(n.path, n.label, n.icon, "tab-link")));

    const drawHints = () => {
      const hint = (caps: HTMLElement[], text: string) => h("span", { class: "hint" }, ...caps, h("span", null, text));
      this.padHints.replaceChildren(...[
        hint([buttonCap("lb"), buttonCap("rb")], "tabs"),
        hint([buttonCap("a")], "select"),
        // on the list of games, X plays the chosen one
        (currentRoute().parts[0] === "games" && !currentRoute().parts[1]) ? hint([buttonCap("x")], "play") : null,
        hint([buttonCap("b")], "back"),
        hint([buttonCap("rs")], "scroll"),
      ].filter((x): x is HTMLElement => !!x));
      this.padHints.hidden = currentInput() !== "pad" || (currentRoute().parts[0] ?? "") === "";
    };
    onInputChange(drawHints);
    drawHints();
    window.addEventListener(ROUTE_EVENT, drawHints);

    return h("div", { class: "shell" },
      h("a", { class: "skip-link", href: "#main", onclick: (e: Event) => { e.preventDefault(); this.main.focus(); } }, "Skip to content"),
      this.cornerBrand,
      this.topbar,
      connectionStrip(),
      this.main,
      tabbar,
      this.padHints,
      this.partyDock,
    );
  }

  /** The time, in the top bar's corner as on the console (wide screens only: styles/x360.css). */
  /** Writes the top bar's clock again (a new 12/24-hour choice shows at once). */
  private drawClock: (() => void) | null = null;

  private clock(): HTMLElement {
    const el = h("time", { class: "top-clock", "aria-hidden": "true" });
    const draw = () => {
      const now = new Date();
      const c = this.prefs.clock;
      el.textContent = now.toLocaleTimeString([], { hour: c === "24" ? "2-digit" : "numeric", minute: "2-digit", ...(c === "auto" ? {} : { hour12: c === "12" }) }).toLowerCase();
      el.dateTime = now.toISOString();
    };
    this.drawClock = draw;
    const tick = () => {
      const now = new Date();
      draw();
      // (again just after the next minute turns)
      window.setTimeout(tick, 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
    };
    tick();
    return el;
  }

  private navLink(path: string, label: string, ic: string, cls: string): HTMLAnchorElement {
    // (a tab along the bottom has its icon in a box of its own, so it can grow when the tab is on)
    const pic = cls === "tab-link" ? h("span", { class: "tab-ic" }, icon(ic, 22)) : icon(ic, 22);
    const a = h("a", { class: cls, href: link(path), dataset: { path, sfx: "tab" } }, pic, h("span", null, label));
    // The tab of the page you're on takes you back to its top (from a page inside it, such as a
    // friend's chat under Social, it goes to the tab's own page as well, and starts at the top).
    a.addEventListener("click", e => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const parts = currentRoute().parts;
      if ((parts[0] ?? "") !== path && !(path === "social" && parts[0] === "players")) return;
      if (parts.length <= 1 && (parts[0] ?? "") === path) e.preventDefault();
      if (document.documentElement.classList.contains("chat-typing")) return;
      window.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
    });
    this.navLinks.push(a);
    return a;
  }

  /** Your name with your trophy score under it, like the gamer card in the corner of an old console. */
  private who(name: string): HTMLElement {
    const { score } = trophyScore(trophyCounts());
    return h("span", { class: "who hide-phone" }, h("b", null, name), h("small", null, icon("trophy", 12), String(score)));
  }

  private drawChip(): void {
    const s = this.acct;
    if (s.status === "signed-in" || (s.status === "loading" && s.profile)) {
      this.chipSlot.replaceChildren(h("a", { class: "account-chip", href: link("profile"), "aria-label": "Your profile", "data-sfx": "nav" },
        myAvatarFrame("sm"), this.who(account.displayName)));
    } else if (s.status === "loading") {
      this.chipSlot.replaceChildren(h("span", { class: "skeleton", style: { width: "110px", height: "44px" } }));
    } else if (accountsEnabled()) {
      this.chipSlot.replaceChildren(
        h("button", { class: "btn btn-sm btn-ghost hide-phone", type: "button", onclick: () => openAuth("signin") }, "Sign in"),
        h("button", { class: "btn btn-sm btn-accent", type: "button", onclick: () => openAuth("signup") }, "Join"));
    } else {
      this.chipSlot.replaceChildren(h("a", { class: "account-chip", href: link("profile"), "aria-label": "Playing as a guest", "data-sfx": "nav" },
        myAvatarFrame("sm"), this.who("Guest")));
    }
  }

  /** The guide over any page (the controller's View button, or G). */
  private guide(): void {
    toggleGuide({
      soundOn: () => this.prefs.sound,
      toggleSound: () => { this.setPrefs({ sound: !this.prefs.sound }); if (this.prefs.sound) sfx("on"); },
      newTab: () => this.prefs.openIn === "new",
      search: () => openQuickSearch(this.search),
    });
  }

  /** Put the preferences into effect: sound, how much moves, the background, the controller's buttons. */
  private applyPrefs(): void {
    const p = this.prefs;
    const root = document.documentElement;
    setSoundEnabled(p.sound);
    this.drawClock?.();
    setSoundVolume(VOLUMES[p.volume]);
    root.dataset.motion = p.motion;
    root.dataset.bg = p.background;
    root.dataset.scene = p.theme;
    root.dataset.hints = p.hints ? "on" : "off";
    if (p.seasonal && isWinter()) root.dataset.season = "winter"; else delete root.dataset.season;
    setPadStyle(p.buttons === "auto" ? null : p.buttons);
  }

  private readonly search: SearchHooks = {
    prefs: () => this.prefs,
    setPrefs: patch => this.setPrefs(patch),
    signIn: () => openAuth("signin"),
  };

  private setPrefs = (patch: Partial<Prefs>): void => {
    this.prefs = { ...this.prefs, ...patch };
    savePrefs(this.prefs);
    this.applyPrefs();
    // Only the Settings page shows these choices (and Play links read openIn).
    if (patch.openIn || currentRoute().parts[0] === "settings") this.render(false);
  };

  private render(navigated: boolean): void {
    const route = currentRoute();
    const section = route.parts[0] ?? "";
    // (a player's profile belongs with Social: its tab stays lit)
    const tab = section === "players" ? "social" : section;
    // (on phones the top bar is only on the home page: styles/layout.css)
    document.documentElement.dataset.section = section || "home";
    for (const a of this.navLinks) {
      const p = a.dataset.path ?? "";
      if (p === tab) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    const at = NAV.findIndex(n => n.path === tab);
    const was = this.bottomTabs.style.getPropertyValue("--i");
    this.bottomTabs.style.setProperty("--i", String(Math.max(0, at)));
    // (the line stretches as it glides to another tab, and settles when it gets there)
    if (was && was !== String(at) && at >= 0) {
      this.bottomTabs.classList.add("moving");
      window.setTimeout(() => this.bottomTabs.classList.remove("moving"), 180);
    }
    this.bottomTabs.toggleAttribute("data-none", at < 0);
    // Each page its own name in the browser's tab and history (a game's or player's page sets its own).
    const pageName = section && NAV.find(n => n.path === tab)?.label;
    document.title = pageName ? `${pageName} · ${PLATFORM.name}` : PLATFORM.name;
    placeTabBar(this.pills, this.tabBar);
    const ctx: ViewContext = { route, account: this.acct, prefs: this.prefs, setPrefs: this.setPrefs };
    // A page that follows the change itself (another friend on Social) isn't drawn again.
    const shown = this.main.lastElementChild as RoutedPage | null;
    if (navigated && shown && !shown.classList.contains("turning-out") && shown.dataset.section === section && shown.reroute?.(route)) {
      this.shownHash = routeKey();
      this.place = Math.max(0, NAV.findIndex(n => n.path === tab)) + (route.parts[1] ? 0.5 : 0);
      if (currentInput() === "pad" && !shown.contains(document.activeElement)) requestAnimationFrame(() => padStart(shown));
      return;
    }
    const scroll = window.scrollY;
    // Remember where the controller's choice was on the page being left.
    const leaving = this.main.lastElementChild as HTMLElement | null;
    if (navigated && leaving) this.spots.set(this.shownHash, focusIndex(leaving));
    this.shownHash = routeKey();
    const page = viewFor(section)(ctx);
    // Arrive with motion on a new page; redraws of the same page (sign-in, settings) stay still.
    const animate = navigated || !this.drawn;
    this.drawn = true;
    // Pages sit side by side in the order of the tabs, a game's page just after Games: going to
    // one further along slides the strip left, going back slides it right.
    const place = Math.max(0, NAV.findIndex(n => n.path === tab)) + (route.parts[1] ? 0.5 : 0);
    const dir = this.place < 0 || place === this.place ? 1 : Math.sign(place - this.place);
    this.place = place;
    if (!animate) {
      // Drawn again in place (a setting changed): keep the choice where it was.
      const at = leaving && leaving.contains(document.activeElement) ? focusIndex(leaving) : -1;
      page.classList.add("still");
      this.main.replaceChildren(page);
      window.scrollTo(0, scroll);
      if (at >= 0) focusAt(page, at);
      return;
    }
    // (the page shown now: the last in main, past any still sliding away)
    const last = this.main.lastElementChild as HTMLElement | null;
    const old = last && !last.classList.contains("turning-out") ? last : null;
    if (navigated) window.scrollTo(0, 0);
    turnPage(this.main, old, page, dir, navigated ? scroll : 0);
    reveal(page);
    if (navigated) this.main.focus({ preventScroll: true });
    // With a controller, choose something on the new page straight away.
    requestAnimationFrame(() => padStart(page, this.spots.get(routeKey()) ?? -1));
  }

  /** The tab before or after the one that's on, round in a loop. */
  private step(by: -1 | 1): void {
    const section = currentRoute().parts[0] ?? "";
    const i = Math.max(0, NAV.findIndex(n => n.path === section));
    sfx("tab");
    navigate(NAV[(i + by + NAV.length) % NAV.length].path);
  }
}
