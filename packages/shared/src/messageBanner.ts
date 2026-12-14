import { account } from "./account";
import { avatarImg } from "./avatar";
import { isMuted } from "./chatPrefs";
import { startDesktopNotifications } from "./desktopNotify";
import { forumShare, inviteGame, inviteJoin, partyInvite, social, type Friend, type Message } from "./social";

export interface BannerOptions {
  /** The launcher's address (the chat opens there, in a new tab, so the game carries on). */
  launcherUrl?: string;
  /** A game's name from its id, for invites ("Invited you to play Midnight Chess"). */
  gameTitle?: (id: string) => string | undefined;
}

const SHOW_MS = 6500;
/** A little speech bubble, on their picture. */
const BUBBLE = '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M4 4h16v12H9l-5 4z"/></svg>';
const MAX = 3;
let started = false;

/**
 * While you're in a game, a friend's message slides in as a banner at the top of the screen, like
 * a console's notification: their picture, their name and what they wrote. It goes away by
 * itself after a few seconds (not while you point at it); pressing it opens the chat in a new
 * tab, so the game carries on. Several messages from one friend share a banner.
 */
export function showMessageBanners(o: BannerOptions = {}): void {
  if (started || typeof document === "undefined") return;
  started = true;
  social.start({ poll: false });
  // (and in the desktop app, the computer's own notifications while it isn't in front)
  startDesktopNotifications({ gameTitle: o.gameTitle });
  social.onMessage(m => {
    // (a party invite pops up along the bottom instead: partyPopup.ts)
    if (m.sender === account.state.userId || isMuted(m.sender) || partyInvite(m.body)) return;
    void show(m, o);
  });
}

const open = new Map<string, { el: HTMLElement; text: HTMLElement; count: HTMLElement; n: number; timer: number }>();

async function friendOf(id: string): Promise<Friend | undefined> {
  const find = () => social.state.friends.find(f => f.id === id);
  if (!find()) await social.refresh();
  return find();
}

function textOf(m: Message, o: BannerOptions): string {
  const shared = forumShare(m.body);
  if (shared) return `📌 Shared a thread: ${shared.title}`;
  const g = inviteGame(m.body);
  if (!g) return m.body;
  // (a game's id, as words, when the page doesn't know its name: "pocket-stars" is "Pocket Stars")
  const title = o.gameTitle?.(g) ?? g.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  return inviteJoin(m.body) ? `♟️ Challenged you to ${title} online` : `🎮 Invited you to play ${title}`;
}

async function show(m: Message, o: BannerOptions): Promise<void> {
  const f = await friendOf(m.sender);
  const name = f?.display_name ?? "A friend";
  const text = textOf(m, o);
  injectStyle();
  const host = (document.fullscreenElement as HTMLElement | null) ?? document.body;
  let stack = host.querySelector<HTMLElement>(":scope > .tzm-stack");
  if (!stack) {
    stack = el("div", "tzm-stack");
    stack.setAttribute("role", "status");
    stack.setAttribute("aria-live", "polite");
    host.append(stack);
  }

  const same = open.get(m.sender);
  if (same && same.el.isConnected) {
    // Another from the same friend: the banner shows the latest, with how many.
    same.n++;
    same.text.textContent = text;
    same.count.textContent = `${same.n} new`;
    same.count.hidden = false;
    same.el.classList.remove("tzm-bump");
    void same.el.offsetWidth;
    same.el.classList.add("tzm-bump");
    arm(m.sender);
    return;
  }

  const banner = el("div", "tzm");
  const launcher = o.launcherUrl ?? new URL("../../", location.href).href;
  const chat = new URL(`social/${encodeURIComponent(f?.username ?? "")}`, launcher).href;
  banner.tabIndex = 0;
  banner.setAttribute("role", "button");
  banner.setAttribute("aria-label", `Message from ${name}: ${text}. Open the chat in a new tab`);
  const openChat = () => {
    window.open(chat, "_blank", "noopener");
    hide(m.sender);
  };
  let swiped = false;
  banner.addEventListener("pointerdown", () => (swiped = false));
  banner.addEventListener("click", () => { if (!swiped) openChat(); });
  banner.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openChat();
    }
  });
  const pic = el("span", "tzm-pic");
  const badge = el("span", "tzm-badge");
  badge.innerHTML = BUBBLE;
  pic.append(avatarImg(f?.pic ?? 1, 48, "tzm-img"), badge);
  const body = el("span", "tzm-body");
  const top = el("span", "tzm-top");
  const label = el("span", "tzm-label");
  label.textContent = "Message";
  const count = el("span", "tzm-count");
  count.hidden = true;
  top.append(label, count);
  const who = el("b", "tzm-name");
  who.textContent = name;
  const said = el("span", "tzm-text");
  said.textContent = text;
  body.append(top, who, said);
  const close = el("button", "tzm-close");
  close.setAttribute("aria-label", "Dismiss");
  close.textContent = "×";
  close.addEventListener("click", e => {
    e.preventDefault();
    e.stopPropagation();
    hide(m.sender);
  });
  const bar = el("i", "tzm-time");
  bar.style.animationDuration = `${SHOW_MS}ms`;
  banner.append(pic, body, close, bar);
  // Pointing at it keeps it up.
  banner.addEventListener("pointerenter", () => {
    const b = open.get(m.sender);
    if (b) clearTimeout(b.timer);
    banner.classList.add("tzm-hold");
  });
  banner.addEventListener("pointerleave", () => {
    banner.classList.remove("tzm-hold");
    arm(m.sender);
  });

  swipeAway(banner, close, () => (swiped = true), () => hide(m.sender, true));

  stack.prepend(banner);
  open.set(m.sender, { el: banner, text: said, count, n: 1, timer: 0 });
  // Too many: the oldest goes.
  const all = [...stack.querySelectorAll<HTMLElement>(".tzm:not(.tzm-out)")];
  for (const extra of all.slice(MAX)) {
    const id = [...open.entries()].find(([, v]) => v.el === extra)?.[0];
    if (id) hide(id);
  }
  arm(m.sender);
}

function arm(id: string): void {
  const b = open.get(id);
  if (!b) return;
  clearTimeout(b.timer);
  const bar = b.el.querySelector<HTMLElement>(".tzm-time");
  if (bar) {
    bar.style.animation = "none";
    void bar.offsetWidth;
    bar.style.animation = "";
    bar.style.animationDuration = `${SHOW_MS}ms`;
  }
  b.timer = window.setTimeout(() => hide(id), SHOW_MS);
}

/**
 * Phones: like the iPhone's own notifications, a banner flicked up or sideways goes away. It
 * follows the finger; let go early and it settles back.
 */
function swipeAway(banner: HTMLElement, close: HTMLElement, moved: () => void, away: () => void): void {
  let x = 0, y = 0, id = -1;
  const at = (e: PointerEvent) => ({ dx: e.clientX - x, dy: Math.min(0, e.clientY - y) });
  banner.addEventListener("pointerdown", e => {
    if (e.pointerType !== "touch" || e.target === close) return;
    id = e.pointerId; x = e.clientX; y = e.clientY;
    banner.setPointerCapture(id);
    banner.style.transition = "none";
  });
  banner.addEventListener("pointermove", e => {
    if (e.pointerId !== id) return;
    const { dx, dy } = at(e);
    if (Math.abs(dx) > 8 || dy < -8) moved();
    banner.style.transform = `translate(${dx}px, ${dy}px)`;
    banner.style.opacity = String(1 - Math.min(0.7, (Math.abs(dx) - dy) / 260));
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    const { dx, dy } = at(e);
    banner.style.transition = "transform 0.22s ease-out, opacity 0.22s ease-out";
    if (e.type === "pointerup" && (dy < -36 || Math.abs(dx) > 70)) {
      banner.style.transform = Math.abs(dx) > -dy ? `translateX(${Math.sign(dx) * 120}%)` : "translateY(-140%)";
      banner.style.opacity = "0";
      away();
    } else {
      banner.style.transform = "";
      banner.style.opacity = "";
    }
  };
  banner.addEventListener("pointerup", end);
  banner.addEventListener("pointercancel", end);
}

function hide(id: string, swiped = false): void {
  const b = open.get(id);
  if (!b) return;
  open.delete(id);
  clearTimeout(b.timer);
  if (swiped) {
    b.el.style.pointerEvents = "none";
    setTimeout(() => b.el.remove(), 240);
    return;
  }
  b.el.classList.add("tzm-out");
  const gone = () => b.el.remove();
  b.el.addEventListener("animationend", gone, { once: true });
  setTimeout(gone, 600);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

/** Its look, put in the page once (the games each have their own styles; this is the same in all). */
function injectStyle(): void {
  if (document.getElementById("tzm-style")) return;
  const s = document.createElement("style");
  s.id = "tzm-style";
  s.textContent = CSS;
  document.head.append(s);
}

const CSS = `
.tzm-stack {
  position: fixed; z-index: 2147483000; top: max(14px, env(safe-area-inset-top)); right: max(14px, env(safe-area-inset-right));
  display: grid; gap: 8px; width: min(380px, calc(100vw - 28px)); pointer-events: none;
}
.tzm {
  position: relative; display: flex; align-items: center; gap: 12px; padding: 10px 12px 12px 10px; overflow: hidden;
  pointer-events: auto; text-decoration: none; color: #26292d; cursor: pointer;
  font-family: Barlow, "Segoe UI", system-ui, sans-serif; -webkit-tap-highlight-color: transparent;
  touch-action: none; -webkit-user-select: none; user-select: none;
  background: linear-gradient(180deg, #f7f7f7 0%, #ececec 45%, #dedede 92%);
  box-shadow: inset 4px 0 0 #6fbf2f, 0 0 0 1px rgb(0 0 0 / 0.08), 0 14px 34px -10px rgb(0 0 0 / 0.55);
  animation: tzm-in 0.5s cubic-bezier(0.2, 1.25, 0.4, 1) both;
}
.tzm:focus-visible { outline: none; box-shadow: inset 4px 0 0 #6fbf2f, 0 0 0 2px #8edb46, 0 0 18px 2px rgb(142 219 70 / 0.5), 0 14px 34px -10px rgb(0 0 0 / 0.55); }
.tzm-pic { position: relative; flex: none; width: 48px; height: 48px; }
.tzm-img { width: 48px; height: 48px; display: block; border-radius: 4px; background: #fff; box-shadow: 0 0 0 2px #fff, 0 2px 6px rgb(0 0 0 / 0.3); }
.tzm-badge {
  position: absolute; right: -6px; bottom: -6px; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%;
  background: linear-gradient(0deg, #738f32, #8edb46); box-shadow: 0 0 0 2px #fff, 0 2px 4px rgb(0 0 0 / 0.3);
  animation: tzm-badge 0.5s cubic-bezier(0.2, 1.6, 0.4, 1) 0.25s both;
}
.tzm-badge svg { width: 13px; height: 13px; }
@keyframes tzm-badge { from { transform: scale(0); } }
.tzm-body { display: grid; gap: 2px; min-width: 0; flex: 1; }
.tzm-top { display: flex; align-items: center; gap: 6px; }
.tzm-label { color: #3a8a12; font-size: 11.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: lowercase; line-height: 1.2; }
.tzm-count { padding: 2px 6px; border-radius: 8px; background: #3f9a1f; color: #fff; font-size: 11px; font-weight: 700; line-height: 1; }
.tzm-count[hidden] { display: none; }
.tzm-name { font-size: 16.5px; font-weight: 600; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tzm-text {
  font-size: 14.5px; line-height: 1.35; color: #41464d; overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.tzm-close {
  align-self: flex-start; flex: none; width: 28px; height: 28px; margin: -2px -4px 0 0; border: 0; border-radius: 4px;
  background: none; color: #6b6b6b; font: 400 22px/1 system-ui, sans-serif; cursor: pointer;
}
.tzm-close:focus-visible { background: rgb(0 0 0 / 0.08); color: #26292d; outline: none; }
.tzm-time { position: absolute; left: 0; bottom: 0; height: 3px; width: 100%; background: linear-gradient(90deg, #738f32, #8edb46); transform-origin: 0 50%; animation: tzm-time linear both; }
.tzm-hold .tzm-time { animation-play-state: paused; }
.tzm-bump { animation: tzm-bump 0.4s cubic-bezier(0.2, 1.5, 0.4, 1); }
.tzm-out { animation: tzm-out 0.35s ease-in both; pointer-events: none; }
@keyframes tzm-in { from { opacity: 0; transform: translateX(60px) scale(0.92); } }
@keyframes tzm-out { to { opacity: 0; transform: translateX(70px); } }
@keyframes tzm-bump { 40% { transform: scale(1.04); } }
@keyframes tzm-time { from { transform: scaleX(1); } to { transform: scaleX(0); } }
/* (pointing only: on a phone a tap would leave these lit) */
@media (hover: hover) {
  .tzm:hover { outline: none; box-shadow: inset 4px 0 0 #6fbf2f, 0 0 0 2px #8edb46, 0 0 18px 2px rgb(142 219 70 / 0.5), 0 14px 34px -10px rgb(0 0 0 / 0.55); }
  .tzm-close:hover { background: rgb(0 0 0 / 0.08); color: #26292d; }
}
@media (pointer: coarse) {
  .tzm-close { width: 40px; height: 40px; margin: -8px -8px 0 0; }
}
@media (max-width: 560px) {
  .tzm-stack { left: 50%; right: auto; translate: -50% 0; }
  @keyframes tzm-in { from { opacity: 0; transform: translateY(-40px) scale(0.95); } }
  @keyframes tzm-out { to { opacity: 0; transform: translateY(-40px); } }
}
@media (prefers-reduced-motion: reduce) {
  .tzm, .tzm-out, .tzm-bump { animation-duration: 0.01ms; }
}
`;
