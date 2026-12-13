import { account } from "./account";
import { recentActivity, timeAgo } from "./activity";
import { accountsEnabled } from "./config";
import { myAvatarImg } from "./look";
import { party } from "./party";
import { social } from "./social";

/**
 * The guide, inside every game: the console's own panel over whatever you're playing, like the
 * Xbox 360's. It comes up with the Home key, by holding the controller's View button (the two
 * squares; Share on a PlayStation pad), or with the Xbox / PS button where the browser reports it.
 * You and the time at the top, then: back to the game, home to the dashboard, your friends online,
 * messages, the party, the other games you played last and the settings. A picks, B (or Esc)
 * closes it, and the game sits paused underneath.
 *
 * While it's open, <html data-tz-guide> is set: the games skip their own controller reading
 * then (and until every button is let go after it closes, so the B that closed it doesn't also
 * reach the game). The page hears "tuckzed:guide" with { open } each time it opens or closes.
 */
export interface GuideOptions {
  /** This game's id ("pocket-stars"). */
  game: string;
  /** Its name, as shown ("Pocket Stars"): known for tuckzed's own games. */
  title?: string;
  /** The tuckzed launcher's address. */
  launcherUrl: string;
}

export const GUIDE_EVENT = "tuckzed:guide";
/** The games' names, for the "jump back in" rows (the launcher's catalog has the rest). */
const TITLES: Record<string, string> = { kickoff: "Kickoff", "pocket-stars": "Pocket Stars", chess: "Midnight Chess", gracia: "Gracia" };
const titleOf = (id: string): string => TITLES[id] ?? id.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

const HOLD_MS = 450;

let opts: GuideOptions | null = null;
let panel: HTMLElement | null = null;
let clockTimer = 0;
let lastFocus: Element | null = null;

/** Is the guide up (or just closed, with a button still held)? Games skip their pad then. */
export const guideBusy = (): boolean => typeof document !== "undefined" && !!document.documentElement.dataset.tzGuide;
export const guideOpen = (): boolean => !!panel;

export function startSystemGuide(o: GuideOptions): void {
  if (opts || typeof window === "undefined") return;
  opts = { ...o, title: o.title ?? titleOf(o.game) };
  // first in line for every key, so the game never hears one meant for the guide
  for (const type of ["keydown", "keyup", "keypress"] as const) window.addEventListener(type, onKey, true);
  window.addEventListener("gamepadconnected", () => watchPads());
  watchPads();
  if (accountsEnabled()) social.start({ poll: false });
}

export function toggleSystemGuide(): void {
  if (panel) closeGuide();
  else openGuide();
}

// ——— keys ———

function onKey(e: KeyboardEvent): void {
  if (!panel) {
    if (e.type === "keydown" && e.key === "Home" && !e.repeat && !isTyping(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openGuide();
    }
    return;
  }
  e.stopImmediatePropagation();
  if (e.type !== "keydown") return;
  const k = e.key;
  if (k === "Escape" || k === "Home" || k === "Backspace") { e.preventDefault(); closeGuide(); }
  else if (k === "ArrowDown" || k === "s" || k === "S") { e.preventDefault(); move(1); }
  else if (k === "ArrowUp" || k === "w" || k === "W") { e.preventDefault(); move(-1); }
  else if (k === "Enter" || k === " ") { e.preventDefault(); (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(".tzg-row")?.click(); }
  else if (k !== "Tab") e.preventDefault();
}
const isTyping = (e: KeyboardEvent): boolean => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
};

// ——— the controller ———

let raf = 0;
let viewSince = 0;
let viewUsed = false;
const was: boolean[] = [];
let repeatAt = 0;

function watchPads(): void {
  if (raf || typeof navigator.getGamepads !== "function") return;
  const tick = (t: number) => {
    raf = 0;
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p): p is Gamepad => !!p && p.connected);
    if (!pads.length) { was.length = 0; return; } // asleep until a controller comes back (gamepadconnected)
    const down = (i: number) => pads.some(p => !!p.buttons[i]?.pressed);
    const axisY = pads.reduce((a, p) => (Math.abs(p.axes[1] ?? 0) > Math.abs(a) ? p.axes[1] ?? 0 : a), 0);
    const pressed = (i: number) => down(i) && !was[i];
    if (document.hasFocus()) {
      // the Xbox / PS button, where the browser hands it over
      if (pressed(16)) toggleSystemGuide();
      // View held: open; a tap of View while open: close
      if (down(8)) {
        if (!viewSince) { viewSince = t; viewUsed = false; if (panel) { closeGuide(); viewUsed = true; } }
        else if (!viewUsed && !panel && t - viewSince >= HOLD_MS) { viewUsed = true; openGuide(); }
      } else viewSince = 0;
      if (panel) {
        if (pressed(1)) closeGuide();
        else if (pressed(0)) (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(".tzg-row")?.click();
        const dir = down(13) || axisY > 0.55 ? 1 : down(12) || axisY < -0.55 ? -1 : 0;
        if (!dir) repeatAt = 0;
        else if (!repeatAt || t >= repeatAt) { move(dir); repeatAt = t + (repeatAt ? 110 : 320); }
      } else if (document.documentElement.dataset.tzGuide === "closing" && !pads.some(p => p.buttons.some(b => b.pressed))) {
        // every button let go after the guide closed: the game has the controller back
        delete document.documentElement.dataset.tzGuide;
      }
    }
    for (let i = 0; i < 17; i++) was[i] = down(i);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

// ——— the panel ———

function move(d: number): void {
  if (!panel) return;
  const rows = [...panel.querySelectorAll<HTMLElement>(".tzg-row")];
  if (!rows.length) return;
  const at = rows.indexOf(document.activeElement as HTMLElement);
  const next = rows[at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + d))];
  next.focus({ preventScroll: false, focusVisible: true } as FocusOptions);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

const ICONS: Record<string, string> = {
  play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  home: '<path d="M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.6 3.2-5.5 6.5-5.5s6 1.9 6.5 5.5M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  party: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  gamepad: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r=".9" fill="currentColor"/><circle cx="18" cy="13.5" r=".9" fill="currentColor"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>',
};
const svg = (name: string): string =>
  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

function row(icon: string, label: string, note: string, run: () => void, attrs: Record<string, string> = {}): HTMLElement {
  const b = el("button", "tzg-row");
  b.type = "button";
  b.innerHTML = svg(icon);
  b.append(el("span", "", label));
  if (note) b.append(el("small", "", note));
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  b.addEventListener("click", e => { e.stopPropagation(); run(); });
  return b;
}

const launcher = (path = ""): string => new URL(path ? `#/${path}` : "", opts!.launcherUrl).href;
/** Somewhere in the launcher, in a new tab, so the game carries on here. */
const visit = (path: string) => () => { window.open(launcher(path), "_blank", "noopener"); closeGuide(); };

function openGuide(): void {
  if (panel || !opts) return;
  const o = opts as Required<GuideOptions>;
  lastFocus = document.activeElement;
  injectStyle();
  document.documentElement.dataset.tzGuide = "open";

  const scrim = el("div", "tzg-scrim");
  scrim.addEventListener("pointerdown", e => { if (e.target === scrim) closeGuide(); });
  const box = el("div", "tzg");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "Guide");

  // you, and the time
  const signedIn = account.state.status === "signed-in";
  const top = el("header", "tzg-top");
  const pic = el("span", "tzg-pic");
  pic.append(myAvatarImg(40));
  const who = el("span", "tzg-who");
  who.append(el("b", "", signedIn ? account.displayName : "Guest"), el("small", "", `playing ${o.title}`));
  const clock = el("time", "tzg-clock");
  const tick = () => { clock.textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };
  tick();
  clockTimer = window.setInterval(tick, 10_000);
  top.append(pic, who, clock);

  const list = el("nav", "tzg-list");
  list.setAttribute("aria-label", "Guide");
  list.append(
    row("play", `Back to ${o.title}`, "", () => closeGuide()),
    row("home", "tuckzed home", "", () => { location.assign(launcher()); }),
  );

  // friends, messages and the party: on with an account
  const s = social.state;
  const ready = signedIn && s.status === "ready";
  list.append(el("p", "tzg-label", "friends"));
  if (!accountsEnabled() || !signedIn) {
    list.append(row("users", "Friends and party", accountsEnabled() ? "sign in on tuckzed" : "coming soon", visit("social")));
  } else {
    const online = s.friends.filter(f => f.online);
    list.append(row("users", "Friends", ready ? `${online.length} online` : "", visit("social")));
    for (const f of online.slice(0, 3)) {
      const where = f.playing ? `in ${titleOf(f.playing)}` : "online";
      list.append(row("chat", f.display_name, where, visit(`social/${encodeURIComponent(f.username)}`), { "data-sub": "" }));
    }
    const unread = Object.values(s.unread).reduce((a, n) => a + n, 0);
    list.append(row("chat", "Messages", unread ? `${unread} new` : "", visit("social")));
    const p = party.state;
    const inParty = p.status === "in" || p.status === "joining";
    if (p.status !== "off") {
      list.append(row("party", inParty ? "Party" : "Start a party", inParty ? `${p.members.length} in it` : "talk while you play", () => {
        closeGuide();
        const openBar = () => document.querySelector<HTMLButtonElement>(".tzp:not([hidden]) .tzp-pill")?.click();
        if (inParty) requestAnimationFrame(openBar);
        else void party.create().then(() => setTimeout(openBar, 250), () => {});
      }));
    }
  }

  // the games played last, to switch to
  const recent = recentActivity().filter(a => a.game !== o.game).filter((a, i, all) => all.findIndex(b => b.game === a.game) === i).slice(0, 3);
  if (recent.length) {
    list.append(el("p", "tzg-label", "jump back in"));
    for (const a of recent) list.append(row("gamepad", titleOf(a.game), timeAgo(a.at), () => location.assign(new URL(`games/${a.game}/`, o.launcherUrl).href)));
  }

  list.append(el("p", "tzg-label", "tuckzed"));
  list.append(
    row("trophy", "Trophies", "", visit("profile")),
    row("gear", "Settings", "", visit("settings")),
  );

  const foot = el("footer", "tzg-foot");
  foot.innerHTML = `<i class="tzg-cap a">A</i><span>select</span><i class="tzg-cap b">B</i><span>back</span><span class="tzg-keys">Home or Esc to close</span>`;
  box.append(top, list, foot);
  scrim.append(box);
  (document.fullscreenElement ?? document.body).append(scrim);
  panel = scrim;
  window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: { open: true } }));
  requestAnimationFrame(() => list.querySelector<HTMLElement>(".tzg-row")?.focus({ focusVisible: true } as FocusOptions));
}

function closeGuide(): void {
  const p = panel;
  if (!p) return;
  panel = null;
  clearInterval(clockTimer);
  // the game gets the controller back once every button is let go (see watchPads)
  const pads = typeof navigator.getGamepads === "function" ? [...navigator.getGamepads()].filter(Boolean) : [];
  if (pads.length) document.documentElement.dataset.tzGuide = "closing";
  else delete document.documentElement.dataset.tzGuide;
  p.classList.add("tzg-out");
  setTimeout(() => p.remove(), 160);
  if (lastFocus instanceof HTMLElement && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: { open: false } }));
}

let styled = false;
function injectStyle(): void {
  if (styled) return;
  styled = true;
  const st = document.createElement("style");
  st.textContent = `
.tzg-scrim { position: fixed; inset: 0; z-index: 2147483000; display: grid; place-items: center; padding: 16px;
  background: rgb(20 24 27 / 0.5); backdrop-filter: blur(2px); animation: tzg-fade .18s ease-out; font-family: "Barlow", system-ui, sans-serif; }
.tzg-scrim.tzg-out { animation: tzg-fade .16s ease-in reverse both; }
@keyframes tzg-fade { from { opacity: 0; } }
.tzg { width: min(380px, 100%); max-height: calc(100dvh - 32px); display: flex; flex-direction: column; overflow: hidden;
  border: 3px solid #6c7880; background: linear-gradient(#e8ecef, #b8c2c8); box-shadow: 0 14px 34px rgb(0 0 0 / .55);
  animation: tzg-in .26s cubic-bezier(.22,1,.36,1); color: #222; text-align: left; }
@keyframes tzg-in { from { opacity: 0; transform: scale(.96); } }
.tzg-top { display: flex; align-items: center; gap: 12px; padding: 12px 16px; background: #2c3539; color: #fff; }
.tzg-pic img { display: block; width: 40px; height: 40px; object-fit: cover; box-shadow: 0 0 0 2px rgb(255 255 255 / .85); }
.tzg-who { flex: 1; min-width: 0; display: grid; gap: 3px; }
.tzg-who b { font: 600 17px/1.1 "Barlow", system-ui, sans-serif; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tzg-who small, .tzg-clock { font: 500 12px/1 "Barlow", system-ui, sans-serif; color: #aab4ba; text-transform: lowercase; letter-spacing: .03em; }
.tzg-clock { font-size: 15px; color: #fff; text-transform: none; }
.tzg-list { display: grid; gap: 4px; padding: 8px; overflow-y: auto; scrollbar-width: thin; }
.tzg-label { margin: 8px 6px 2px; font: 600 12px/1 "Barlow", system-ui, sans-serif; color: #56636b; text-transform: lowercase; letter-spacing: .05em; }
.tzg-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 42px; padding: 9px 14px; border: 0; border-radius: 0;
  background: rgb(255 255 255 / .6); color: #222; font: 500 16px/1.1 "Barlow", system-ui, sans-serif; text-align: left; cursor: pointer; }
.tzg-row[data-sub] { padding-left: 30px; min-height: 36px; font-size: 15px; }
.tzg-row svg { flex: none; color: #56636b; }
.tzg-row span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-transform: lowercase; }
.tzg-row small { flex: none; color: #56636b; font: 500 12px/1 "Barlow", system-ui, sans-serif; }
.tzg-row:hover, .tzg-row:focus-visible, .tzg-row:focus { outline: 0; background: linear-gradient(#8ce038, #57a616); color: #fff; font-weight: 600;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / .6); text-shadow: 0 1px 1px rgb(0 0 0 / .25); }
.tzg-row:hover svg, .tzg-row:focus svg, .tzg-row:hover small, .tzg-row:focus small { color: #fff; }
.tzg-row:active { transform: scale(.98); }
.tzg-foot { display: flex; align-items: center; gap: 8px; padding: 9px 16px; background: #2c3539; color: #ddd; font: 500 13px/1 "Barlow", system-ui, sans-serif; text-transform: lowercase; }
.tzg-cap { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; font: 700 11px/1 "Barlow", system-ui, sans-serif; font-style: normal; text-transform: uppercase; color: #fff;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / .5), 0 1px 2px rgb(0 0 0 / .4); }
.tzg-cap.a { background: radial-gradient(circle at 50% 30%, #8fe05a, #3f8f12); }
.tzg-cap.b { margin-left: 10px; background: radial-gradient(circle at 50% 30%, #ff6b6b, #b3191f); }
.tzg-keys { margin-left: auto; color: #8c979d; font-size: 12px; }
@media (hover: none) and (pointer: coarse) { .tzg-keys { display: none; } }
@media (prefers-reduced-motion: reduce) { .tzg-scrim, .tzg { animation: none; } }
`;
  document.head.append(st);
}
