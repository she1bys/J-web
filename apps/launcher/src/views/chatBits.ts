import { avatarImg, forumShare, inviteGame, inviteJoin, partyInvite, timeAgo, type Friend, type Message } from "@joanagame/shared";
import { gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { h } from "../components/dom";
import { reducedMotion } from "../components/motion";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";

/** Bits the friends list, the chats and the group pages share. */

/** The box you write a message in. */
export type TextBox = HTMLInputElement | HTMLTextAreaElement;

/** A message in one line (an invite or a shared thread in words). */
export function messageLine(m: Message): string {
  if (m.deleted_at) return "Message deleted";
  const g = inviteGame(m.body);
  if (g) return inviteJoin(m.body) ? `♟️ Challenge to a game of ${gameById(g)?.title ?? "chess"}` : `🎮 Invite to play ${gameById(g)?.title ?? "a game"}`;
  if (partyInvite(m.body)) return "🎧 Invite to a voice party";
  const shared = forumShare(m.body);
  if (shared) return `📌 ${shared.title}`;
  return m.body.length > 90 ? `${m.body.slice(0, 90)}…` : m.body;
}

/** Things for "Friends now" that take a request to read, kept a minute so it doesn't ask on every redraw. */
const kept = new Map<string, { at: number; v: Promise<unknown> }>();
/** Read it again next time. */
export const forget = (key: string): void => void kept.delete(key);

export function keep<T>(key: string, read: () => Promise<T>): Promise<T> {
  const k = kept.get(key);
  if (k && Date.now() - k.at < 60_000) return k.v as Promise<T>;
  const v = read();
  kept.set(key, { at: Date.now(), v });
  v.catch(() => kept.delete(key));
  return v;
}

/** A gamerpic with a light for online friends. */
export function pic(n: number, px: number, online?: boolean): HTMLElement {
  return h("span", { class: `gpic${online ? " on" : ""}`, style: { "--px": `${px}px` }, "aria-hidden": "true" }, avatarImg(n, px), online !== undefined && h("i", { class: "gpic-dot" }));
}

/** Where a player's profile is. */
export const profileLink = (username: string): string => link(`players/${encodeURIComponent(username)}`);

/** "Online", "Playing Pocket Stars", "Last seen 3 hours ago". */
export function statusLine(f: Friend): string {
  if (f.online) {
    const g = f.playing ? gameById(f.playing) : undefined;
    return g ? `Playing ${g.title}` : "Online";
  }
  return f.lastSeen ? `Last seen ${timeAgo(Date.parse(f.lastSeen))}` : "Offline";
}

export const dayLabel = (d: Date): string => {
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: days < 7 ? "long" : undefined, month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};
export const clock = (d: Date): string => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** Do something with the server, with a sound, and say if it went wrong. */
export async function act(btn: HTMLButtonElement | null, work: () => Promise<unknown>, done?: string): Promise<boolean> {
  if (btn) btn.disabled = true;
  try {
    await work();
    if (done) toast(done, "good");
    return true;
  } catch (e) {
    sfx("error");
    toast((e as Error).message, "bad");
    return false;
  } finally {
    if (btn) btn.disabled = false;
  }
}

/** The emoji tray. */
export const EMOJI = ["😀", "😂", "😅", "😍", "😎", "🤔", "😮", "😢", "😡", "👍", "👎", "👏", "🙌", "🔥", "🎉", "💯", "❤️", "💚", "🎮", "🏆", "🎱", "⚽", "♟️", "⭐", "👋", "🙏", "😴", "🤝"];

export const wait = (ms: number) => new Promise(r => setTimeout(r, reducedMotion() ? 0 : ms));

/** Play a CSS animation class once on an element (again if asked again). */
export function once(el: Element | null | undefined, cls: string): void {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  el.addEventListener("animationend", function end(e) {
    if (e.target !== el) return;
    el.removeEventListener("animationend", end);
    el.classList.remove(cls);
  });
}

export const sameGroup = (a: Message | undefined, b: Message | undefined): boolean =>
  !!a && !!b && a.kind !== "event" && b.kind !== "event" && a.sender === b.sender && Math.abs(Date.parse(b.created_at) - Date.parse(a.created_at)) < 300_000 &&
  dayLabel(new Date(a.created_at)) === dayLabel(new Date(b.created_at));

/**
 * Typing on a phone. Tapping Send, an emoji or a tool keeps the keyboard up: the message box
 * keeps its focus, so the keyboard doesn't drop and jump back. (A tap that turns into a scroll
 * does nothing.)
 */
export function keepKeyboard(btn: HTMLElement, input: TextBox): HTMLElement {
  btn.addEventListener("mousedown", e => { if (document.activeElement === input) e.preventDefault(); });
  let x = 0, y = 0;
  btn.addEventListener("touchstart", e => { x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
  btn.addEventListener("touchend", e => {
    const t = e.changedTouches[0];
    if (document.activeElement !== input || Math.hypot(t.clientX - x, t.clientY - y) > 10) return;
    e.preventDefault(); // (no tap, so no blur: we press it ourselves)
    btn.click();
  });
  return btn;
}

/**
 * On a phone a conversation is a screen of its own: the tab bar and the page's heading step aside
 * (social.css) and the chat reaches down to the bottom of the screen, its box clear of the home
 * indicator. The height is measured, not guessed: what's left differs from phone to phone (a home
 * indicator, Safari's toolbar, an app on the home screen, bigger text). The bottom is found the
 * way the tab bar finds it, with an invisible line fixed to the foot of the screen.
 */
export function fitToScreen(el: HTMLElement): () => void {
  const phone = matchMedia("(max-width: 760px)");
  let foot = document.querySelector<HTMLElement>(".screen-foot");
  if (!foot) {
    foot = h("i", { class: "screen-foot", "aria-hidden": "true" });
    document.body.append(foot);
  }
  const line = foot;
  const fit = () => {
    if (!el.isConnected || !phone.matches) return void el.style.removeProperty("--chat-h");
    if (el.classList.contains("typing")) return;
    const top = el.getBoundingClientRect().top + scrollY;
    const bottom = line.getBoundingClientRect().bottom;
    el.style.setProperty("--chat-h", `${Math.max(280, Math.floor(bottom - top - 12))}px`);
  };
  const soon = () => requestAnimationFrame(fit);
  addEventListener("resize", soon);
  // (asked for again when the keyboard has gone: see fullWhileTyping)
  el.addEventListener("refit", soon);
  soon();
  // (again once the page has turned and the fonts are in)
  const later = window.setTimeout(fit, 450);
  void document.fonts?.ready.then(fit);
  return () => { removeEventListener("resize", soon); clearTimeout(later); };
}

/**
 * While you type on a phone the chat fills the screen above the keyboard, like a messaging app.
 * iPhones don't shrink the page for the keyboard, only the part you can see (visualViewport),
 * so the chat is sized and placed from that. Gives back a function that undoes it.
 */
export function fullWhileTyping(el: HTMLElement, input: TextBox, log: HTMLElement): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const phone = matchMedia("(max-width: 760px) and (pointer: coarse)");
  const root = document.documentElement;
  let on = false;
  let timer = 0;
  /** where the page was scrolled before the keyboard came (iPhones scroll it to show the box) */
  let scrollWas = -1;
  const settle: number[] = [];
  const set = (v: boolean) => {
    on = v;
    el.classList.toggle("typing", v);
    root.classList.toggle("chat-typing", v);
    if (v) return;
    // The keyboard has gone: put the page back where it was, or the chat is left scrolled up
    // (its title under the clock, a gap at the bottom). iPhones move it again while the keyboard
    // slides away, so once more as that ends. Then the chat is measured to the screen again.
    const back = () => {
      if (on || !el.isConnected) return;
      if (scrollWas >= 0 && Math.abs(scrollY - scrollWas) > 1) scrollTo(0, scrollWas);
      el.dispatchEvent(new Event("refit"));
    };
    settle.forEach(clearTimeout);
    settle.length = 0;
    back();
    for (const ms of [120, 350, 700]) settle.push(window.setTimeout(back, ms));
  };
  // (taken as you tap the box, before the phone scrolls the page for the keyboard)
  const remember = () => { if (!on) scrollWas = scrollY; };
  input.addEventListener("touchstart", remember, { passive: true });
  input.addEventListener("pointerdown", remember);
  const fit = () => {
    const want = phone.matches && el.isConnected && document.activeElement === input;
    if (!want && !on) return;
    if (want && !on && scrollWas < 0) scrollWas = scrollY;
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    if (want) {
      el.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
      el.style.setProperty("--vvt", `${Math.round(vv.offsetTop)}px`);
    }
    if (want !== on) set(want);
    if (atEnd) log.scrollTop = log.scrollHeight;
  };
  // (leaving waits a moment: a tap on Send or a tool keeps the focus, see keepKeyboard)
  const later = () => { clearTimeout(timer); timer = window.setTimeout(fit, 80); };
  input.addEventListener("focus", fit);
  input.addEventListener("blur", later);
  vv.addEventListener("resize", fit);
  vv.addEventListener("scroll", fit);
  return () => {
    clearTimeout(timer);
    settle.forEach(clearTimeout);
    vv.removeEventListener("resize", fit);
    vv.removeEventListener("scroll", fit);
    if (on) set(false);
  };
}


/** "Ruby", "Ruby and Leo", "Ruby, Leo and Ana". */
export function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]}]/gi;
/** A message's words with its web addresses as links (a link off the site opens in a new tab). */
export function linkified(text: string): (string | HTMLElement)[] {
  const out: (string | HTMLElement)[] = [];
  let at = 0;
  for (const m of text.matchAll(URL_IN_TEXT)) {
    const i = m.index ?? 0;
    const url = m[0];
    let here = false;
    try { here = new URL(url).origin === location.origin; } catch { continue; }
    if (i > at) out.push(text.slice(at, i));
    out.push(h("a", {
      class: "bubble-link", href: url, title: url, ...(here ? { "data-sfx": "nav" } : { target: "_blank", rel: "noopener noreferrer nofollow" }),
    }, url.length > 64 ? `${url.slice(0, 61)}…` : url));
    at = i + url.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** A group's picture: the one uploaded for it, or one from the avatar library. */
export function groupPic(g: { pic: number; image: string | null }, px: number): HTMLElement {
  const box = h("span", { class: "gpic group-pic", style: { "--px": `${px}px` }, "aria-hidden": "true" });
  if (g.image) {
    const img = h("img", { src: g.image, alt: "", width: String(px), height: String(px), decoding: "async" });
    // (it won't load: the library picture instead)
    img.addEventListener("error", () => img.replaceWith(avatarImg(g.pic, px)), { once: true });
    box.append(img);
  } else box.append(avatarImg(g.pic, px));
  return box;
}
