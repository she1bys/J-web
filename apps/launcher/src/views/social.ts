import {
  MESSAGE_MAX, account, accountsEnabled, avatarImg, avatarInfo, inviteBody, inviteGame, social, timeAgo,
  type Friend, type Message, type Player, type SocialState,
} from "@joanagame/shared";
import { GAMES, gameById } from "../catalog/catalog";
import type { Prefs } from "../app/prefs";
import { link, navigate } from "../app/router";
import { openAuth } from "../components/authDialog";
import { Dialog } from "../components/dialog";
import { h, type Child } from "../components/dom";
import { focusAt, focusIndex } from "../components/gamepad";
import { icon } from "../components/icons";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { reducedMotion } from "../components/motion";
import { bg, empty, playLink, type RoutedPage, type View } from "./parts";

/** A gamerpic with a light for online friends. */
function pic(n: number, px: number, online?: boolean): HTMLElement {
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

const dayLabel = (d: Date): string => {
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: days < 7 ? "long" : undefined, month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};
const clock = (d: Date): string => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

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

export function confirmRemove(f: Friend): void {
  const d = new Dialog(`Remove ${f.display_name}?`, "confirm");
  d.set(
    h("h2", null, `Remove ${f.display_name}?`),
    h("p", null, "You won't be friends any more, and you can't message each other until one of you adds the other again."),
    h("div", { class: "dialog-actions" },
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Keep"),
      h("button", {
        class: "btn btn-danger", type: "button",
        onclick: async (e: Event) => {
          if (await act(e.currentTarget as HTMLButtonElement, () => social.remove(f.link), `${f.display_name} is no longer a friend`)) {
            d.close();
            navigate("social");
          }
        },
      }, icon("trash", 18), "Remove friend")),
  );
  d.open();
}

/** Find a player by name and send them a friend request. */
export function openAddFriend(): void {
  const d = new Dialog("Add a friend", "add-friend");
  const input = h("input", { type: "search", class: "af-input", placeholder: "Their username", "aria-label": "Username", autocomplete: "off", spellcheck: "false", maxlength: "30" });
  const results = h("div", { class: "af-results", "aria-live": "polite" });
  const me = account.state.profile?.username;
  let timer = 0;
  let asked = 0;
  let listed = new Set<string>();

  const known = (id: string): Friend | undefined => {
    const s = social.state;
    return [...s.friends, ...s.incoming, ...s.outgoing].find(f => f.id === id);
  };
  const row = (p: Player) => {
    const f = known(p.id);
    const btn = (label: string, ic: string, cls: string, run: (b: HTMLButtonElement) => void) =>
      h("button", { class: `btn btn-sm ${cls}`, type: "button", onclick: (e: Event) => run(e.currentTarget as HTMLButtonElement) }, icon(ic, 16), label);
    const action = f?.status === "friend" ? h("span", { class: "af-state" }, icon("check", 16), "Friends")
      : f?.status === "outgoing" ? h("span", { class: "af-state" }, icon("clock", 16), "Asked")
      : f?.status === "incoming" ? btn("Accept", "check", "btn-accent", b => void act(b, () => social.accept(f.link), `You and ${p.display_name} are friends`).then(ok => { if (ok) void search(); }))
      : btn("Add", "userPlus", "btn-accent", b => void act(b, async () => {
        const r = await social.add(p.username);
        toast(r === "accepted" ? `You and ${p.display_name} are friends` : `Friend request sent to ${p.display_name}`, "good");
        sfx("yay");
      }).then(ok => { if (ok) void search(); }));
    return h("div", { class: "af-row", "data-pad-row": "" },
      pic(p.pic, 48),
      h("a", { class: "af-who af-link", href: profileLink(p.username), "data-sfx": "nav", title: "See their profile", onclick: () => d.close() },
        h("b", null, p.display_name), h("small", null, `@${p.username}`)),
      action);
  };
  const search = async () => {
    const q = input.value.trim();
    const n = ++asked;
    if (q.replace(/^@/, "").length < 2) {
      results.replaceChildren(h("p", { class: "af-hint" }, "Type at least two letters of their username."));
      return;
    }
    if (!results.querySelector(".af-row")) results.replaceChildren(h("p", { class: "af-hint" }, "Looking…"));
    try {
      const found = await social.search(q);
      if (n !== asked) return;
      // Only players who weren't already in the list come in (one after another).
      let k = 0;
      const rows = found.map(p => {
        const r = row(p);
        if (!listed.has(p.id)) {
          r.style.setProperty("--i", String(k++));
          r.classList.add("in");
        }
        return r;
      });
      listed = new Set(found.map(p => p.id));
      results.replaceChildren(...(rows.length ? rows : [h("p", { class: "af-hint" }, `Nobody called "${q}". Check the spelling with your friend.`)]));
    } catch (e) {
      if (n === asked) results.replaceChildren(h("p", { class: "af-hint bad" }, (e as Error).message));
    }
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void search(), 250);
  });
  input.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      clearTimeout(timer);
      void search();
    }
  });

  d.set(
    h("h2", null, icon("userPlus", 26), "Add a friend"),
    h("p", { class: "af-lead" }, "Search for their username. They'll get a friend request, and once they accept you can chat and see what each other is playing."),
    h("label", { class: "big-search af-search" }, icon("search", 22), input),
    results,
    me && h("p", { class: "af-mine" }, "Your username is ", h("b", null, `@${me}`), ": share it so friends can find you."),
  );
  results.replaceChildren(h("p", { class: "af-hint" }, "Type at least two letters of their username."));
  d.open();
  requestAnimationFrame(() => input.focus());
}

/** The emoji tray. */
const EMOJI = ["😀", "😂", "😅", "😍", "😎", "🤔", "😮", "😢", "😡", "👍", "👎", "👏", "🙌", "🔥", "🎉", "💯", "❤️", "💚", "🎮", "🏆", "🎱", "⚽", "♟️", "⭐", "👋", "🙏", "😴", "🤝"];

const wait = (ms: number) => new Promise(r => setTimeout(r, reducedMotion() ? 0 : ms));

/** Play a CSS animation class once on an element (again if asked again). */
function once(el: Element | null | undefined, cls: string): void {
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

/** A button on a row that takes the row away (accept, decline, cancel): it slides out first. */
async function rowAct(e: Event, work: () => Promise<unknown>, done?: string): Promise<boolean> {
  const btn = e.currentTarget as HTMLButtonElement;
  const row = btn.closest<HTMLElement>(".fl-row");
  row?.classList.add("leaving");
  await wait(240);
  const ok = await act(btn, work, done);
  if (!ok) row?.classList.remove("leaving");
  return ok;
}

/**
 * What the friends list looked like last time, so a redraw only animates what changed: a new
 * friend or request slides in, a friend coming online gets a ping, a new message bumps the count.
 * The first time, the rows come in one after another.
 */
interface ListMemory {
  rows: Set<string> | null;
  online: Map<string, boolean>;
  unread: Map<string, number>;
}

/** The friends list: requests, friends (online first), and requests you've sent. */
function friendsBlade(s: SocialState, chosen: string | undefined, mem: ListMemory): HTMLElement {
  const total = s.friends.length;
  const online = s.friends.filter(f => f.online).length;
  const body: Child[] = [];
  const first = mem.rows === null;
  const rows = new Set<string>();
  let n = 0;
  // How a row arrives: in the first cascade, or as something new, or not at all.
  const arrive = (key: string): { cls: string; style?: Record<string, string> } => {
    rows.add(key);
    if (first) return { cls: " enter", style: { "--i": String(Math.min(n++, 10)) } };
    return mem.rows!.has(key) ? { cls: "" } : { cls: " fresh" };
  };

  if (s.incoming.length) {
    body.push(h("h3", { class: "fl-head" }, "Friend requests", h("span", { class: "fl-count hot" }, String(s.incoming.length))));
    body.push(...s.incoming.map(f => {
      const a = arrive(`in:${f.id}`);
      return h("div", { class: `fl-row fl-request${a.cls}`, style: a.style, "data-pad-row": "" },
        pic(f.pic, 52),
        h("a", { class: "fl-who fl-link", href: profileLink(f.username), "data-sfx": "nav", title: "See their profile" }, h("b", null, f.display_name), h("small", null, `@${f.username}`)),
        h("span", { class: "fl-actions" },
          h("button", {
            class: "btn btn-sm btn-accent", type: "button", "aria-label": `Accept ${f.display_name}`,
            onclick: (e: Event) => void rowAct(e, () => social.accept(f.link), `You and ${f.display_name} are friends`).then(ok => ok && sfx("yay")),
          }, icon("check", 16), h("span", { class: "hide-narrow" }, "Accept")),
          h("button", {
            class: "btn btn-sm", type: "button", "aria-label": `Decline ${f.display_name}`, title: "Decline",
            onclick: (e: Event) => void rowAct(e, () => social.remove(f.link)),
          }, icon("x", 16))));
    }));
  }

  if (total) body.push(h("h3", { class: "fl-head" }, "Friends", h("span", { class: "fl-count" }, `${online} of ${total} online`)));
  if (!total) {
    body.push(h("div", { class: `fl-empty${first ? " enter" : ""}` },
      icon("users", 30),
      h("b", null, "No friends yet"),
      h("p", null, "Add friends by their username to chat and see what they're playing.")));
  } else {
    body.push(...s.friends.map(f => {
      const unread = s.unread[f.id] ?? 0;
      const a = arrive(`f:${f.id}`);
      const cameOnline = !first && f.online && mem.online.get(f.id) === false;
      const more = !first && unread > (mem.unread.get(f.id) ?? 0);
      return h("a", {
        class: `fl-row fl-friend${f.online ? " on" : ""}${unread ? " unread" : ""}${a.cls}`, style: a.style,
        href: link(`social/${encodeURIComponent(f.username)}`), "data-sfx": "nav", "data-user": f.username.toLowerCase(),
        "aria-current": f.username.toLowerCase() === chosen?.toLowerCase() ? "true" : null,
        "aria-label": `${f.display_name}, ${statusLine(f)}${unread ? `, ${unread} new message${unread === 1 ? "" : "s"}` : ""}`,
      },
      h("span", { class: cameOnline ? "came-online" : "" }, pic(f.pic, 52, f.online)),
      h("span", { class: "fl-who" }, h("b", null, f.display_name), h("small", null, statusLine(f))),
      unread ? h("span", { class: `fl-badge${more ? " bump" : ""}` }, unread > 99 ? "99+" : String(unread)) : icon("chevronRight", 18));
    }));
  }

  if (s.outgoing.length) {
    body.push(h("h3", { class: "fl-head" }, "Waiting for an answer"));
    body.push(...s.outgoing.map(f => {
      const a = arrive(`out:${f.id}`);
      return h("div", { class: `fl-row fl-sent${a.cls}`, style: a.style, "data-pad-row": "" },
        pic(f.pic, 40),
        h("a", { class: "fl-who fl-link", href: profileLink(f.username), "data-sfx": "nav", title: "See their profile" }, h("b", null, f.display_name), h("small", null, `Asked ${timeAgo(Date.parse(f.since))}`)),
        h("button", {
          class: "btn btn-sm", type: "button", "aria-label": `Cancel the request to ${f.display_name}`, title: "Cancel request",
          onclick: (e: Event) => void rowAct(e, () => social.remove(f.link), "Request cancelled"),
        }, icon("x", 16)));
    }));
  }

  mem.rows = rows;
  mem.online = new Map(s.friends.map(f => [f.id, f.online]));
  mem.unread = new Map(s.friends.map(f => [f.id, s.unread[f.id] ?? 0]));
  return h("div", { class: "fl-body" }, body);
}

const sameGroup = (a: Message | undefined, b: Message | undefined): boolean =>
  !!a && !!b && a.sender === b.sender && Math.abs(Date.parse(b.created_at) - Date.parse(a.created_at)) < 300_000 &&
  dayLabel(new Date(a.created_at)) === dayLabel(new Date(b.created_at));

/**
 * Typing on a phone. Tapping Send, an emoji or a tool keeps the keyboard up: the message box
 * keeps its focus, so the keyboard doesn't drop and jump back. (A tap that turns into a scroll
 * does nothing.)
 */
function keepKeyboard(btn: HTMLElement, input: HTMLInputElement): HTMLElement {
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
function fitToScreen(el: HTMLElement): () => void {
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
function fullWhileTyping(el: HTMLElement, input: HTMLInputElement, log: HTMLElement): () => void {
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

/**
 * One conversation: its messages, and a box to write in. Messages are added one at a time, so
 * only the new one animates (yours rises from the box you wrote it in, theirs pops in beside their
 * picture); nothing already there moves or plays again. `cascade`: the latest messages come in
 * one after another as it opens (only the first chat on arriving at the page).
 */
function chatBlade(f: Friend, cascade: boolean, prefs: Prefs): { el: HTMLElement; status(f: Friend): void; stop(): void } {
  const el = h("section", { class: `chat-blade card${cascade ? "" : " swap"}`, "aria-label": `Chat with ${f.display_name}` });
  const log = h("div", { class: "chat-log", tabindex: "0", "data-pad-scroll": "", "aria-label": `Messages with ${f.display_name}`, role: "log" });
  const status = h("small", { class: "chat-status" });
  const head = h("header", { class: "chat-head" });
  const input = h("input", { type: "text", class: "chat-input", placeholder: `Message ${f.display_name}`, "aria-label": `Message ${f.display_name}`, maxlength: String(MESSAGE_MAX), autocomplete: "off", autocapitalize: "sentences", enterkeyhint: "send" });
  const send = h("button", { class: "btn btn-accent chat-send", type: "submit", "aria-label": "Send" }, icon("send", 20), h("span", { class: "hide-narrow" }, "Send"));
  const headPic = h("a", { class: "chat-pic", href: profileLink(f.username), "data-sfx": "nav", "aria-label": `${f.display_name}'s profile`, title: "See their profile" }, pic(f.pic, 64, f.online));
  /** "Play too", while they're in a game */
  const joinSlot = h("span", { class: "chat-join" });
  let joinFor = "";
  /** "New messages ↓", when one arrives while you're reading further up */
  const jump = h("button", { class: "chat-jump", type: "button", hidden: true, "data-sfx": "nav" }, icon("chevronRight", 16), h("span", null, "New messages"));
  const me = account.state.userId;
  let msgs: Message[] = [];
  /** each message's bubble, by id */
  const bubbles = new Map<number, HTMLElement>();
  let more = false;
  let wasOnline = f.online;
  let shownStatus = "";

  const who = h("b", null, f.display_name);
  const setHead = (fr: Friend) => {
    // A new picture or name (changed on their profile, live): everywhere in this chat at once.
    if (fr.pic !== f.pic) {
      const url = avatarInfo(fr.pic).url;
      for (const img of el.querySelectorAll<HTMLImageElement>(`img[data-pic="${f.pic}"]`)) {
        if (img.closest(".bubble.mine")) continue;
        img.src = url;
        img.dataset.pic = String(fr.pic);
      }
      once(headPic, "came-online");
    }
    if (fr.display_name !== f.display_name) {
      who.textContent = fr.display_name;
      input.placeholder = `Message ${fr.display_name}`;
    }
    f = fr;
    const text = statusLine(fr);
    if (text !== shownStatus) {
      if (shownStatus) once(status, "changed");
      status.textContent = shownStatus = text;
    }
    head.classList.toggle("on", fr.online);
    const g = fr.online && fr.playing ? gameById(fr.playing) : undefined;
    if ((g?.id ?? "") !== joinFor) {
      joinFor = g?.id ?? "";
      joinSlot.replaceChildren(...(g ? [playLink(g, prefs, { className: "btn btn-sm btn-accent chat-join-btn", label: "Play too" })] : []));
      if (g && shownStatus) once(joinSlot, "pop-in");
    }
    headPic.querySelector(".gpic")?.classList.toggle("on", fr.online);
    if (fr.online && !wasOnline) once(headPic, "came-online");
    wasOnline = fr.online;
  };
  head.append(
    h("a", { class: "icon-btn chat-back", href: link("social"), "aria-label": "Back to friends", "data-sfx": "back" }, icon("chevronLeft", 22)),
    headPic,
    h("span", { class: "chat-who" }, who, h("span", { class: "chat-tag" }, `@${f.username}`), status),
    joinSlot,
    h("a", { class: "btn btn-sm btn-ghost chat-profile", href: profileLink(f.username), "data-sfx": "nav", title: "See their profile", "aria-label": `${f.display_name}'s profile` },
      icon("user", 16), h("span", { class: "hide-narrow" }, "Profile")),
    h("button", { class: "btn btn-sm btn-ghost chat-remove", type: "button", title: "Remove friend", "aria-label": `Remove ${f.display_name} as a friend`, onclick: () => confirmRemove(f) }, icon("trash", 16), h("span", { class: "hide-narrow" }, "Remove")));
  setHead(f);

  const timeEl = (m: Message) => {
    const at = new Date(m.created_at);
    return h("time", { datetime: m.created_at, title: at.toLocaleString() }, m.id < 0 ? "Sending…" : clock(at));
  };
  const bubble = (m: Message, joined: boolean, last: boolean): HTMLElement => {
    const mine = m.sender === me;
    const invite = inviteGame(m.body);
    const game = invite ? gameById(invite) : undefined;
    // A game invite is a little game card with Play on it.
    const content = game
      ? h("span", { class: "bubble-text bubble-game", style: { "--tint": game.accent } },
        h("span", { class: "bg-cover", style: bg(game.coverSmall) }),
        h("span", { class: "bg-body" },
          h("small", null, mine ? "You sent an invite" : `${f.display_name} invited you`),
          h("b", null, `Let's play ${game.title}!`),
          playLink(game, prefs, { className: "btn btn-sm btn-accent bg-play", label: mine ? "Play" : "Join in" })))
      : h("span", { class: "bubble-text" }, invite ? "Let's play!" : m.body);
    const b = h("div", { class: `bubble ${mine ? "mine" : "theirs"}${joined ? " joined" : ""}${last ? " last" : ""}${m.id < 0 ? " sending" : ""}${game ? " invite" : ""}` },
      !mine ? (last ? pic(f.pic, 32) : h("span", { class: "gpic-gap" })) : null,
      content,
      last && timeEl(m));
    bubbles.set(m.id, b);
    return b;
  };
  const dayEl = (m: Message) => h("div", { class: "chat-day" }, h("span", null, dayLabel(new Date(m.created_at))));
  const hello = () => h("div", { class: "chat-hello" }, h("span", { class: "chat-hello-pic" }, pic(f.pic, 96)), h("b", null, `Say hi to ${f.display_name}!`), h("p", null, "Messages are only seen by the two of you."));
  const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const toEnd = (smooth: boolean) => log.scrollTo({ top: log.scrollHeight, behavior: smooth && !reducedMotion() ? "smooth" : "auto" });

  /** "Seen" under the last thing you sent, once they've read it. */
  let seenOn = 0;
  const updateSeen = () => {
    const mine = msgs.filter(m => m.sender === me && m.id > 0);
    const lastMine = mine.at(-1);
    const target = lastMine?.read_at && msgs.at(-1)?.sender === me ? lastMine.id : 0;
    if (target === seenOn) return;
    log.querySelector(".bubble-seen")?.remove();
    seenOn = target;
    const b = target ? bubbles.get(target) : undefined;
    if (!b) return;
    const tag = h("span", { class: "bubble-seen" }, icon("check", 13), "Seen");
    b.append(tag);
    once(tag, "pop-in");
  };

  /** Everything again, still (opening, or after loading earlier messages). */
  const rebuild = (opening: boolean) => {
    const keep = log.scrollHeight - log.scrollTop;
    bubbles.clear();
    seenOn = 0;
    const out: Node[] = [];
    if (more) out.push(h("button", { class: "btn btn-sm chat-more", type: "button", onclick: () => void older() }, "Earlier messages"));
    if (!msgs.length) out.push(hello());
    // Where the messages you haven't read yet start (only as the chat opens).
    const firstNew = opening ? msgs.findIndex(m => m.sender === f.id && !m.read_at) : -1;
    let divider: HTMLElement | null = null;
    msgs.forEach((m, i) => {
      if (!sameDay(msgs[i - 1], m)) out.push(dayEl(m));
      if (i === firstNew) out.push(divider = h("div", { class: "chat-new" }, h("span", null, "New")));
      out.push(bubble(m, sameGroup(msgs[i - 1], m) && i !== firstNew, !sameGroup(m, msgs[i + 1]) || i + 1 === firstNew));
    });
    log.replaceChildren(...out);
    updateSeen();
    if (opening && divider) {
      // Start at the first new message if they're more than a screen.
      requestAnimationFrame(() => {
        if (divider!.offsetTop < log.scrollHeight - log.clientHeight) log.scrollTop = Math.max(0, divider!.offsetTop - 24);
      });
    }
    if (opening && cascade) {
      // the latest few come in one after another, from the top of them down
      const last = [...log.querySelectorAll<HTMLElement>(".bubble")].slice(-7);
      last.forEach((b, i) => { b.style.setProperty("--d", `${i * 45}ms`); once(b, "in-load"); });
      once(log.querySelector(".chat-hello"), "in-load");
    }
    if (opening) toEnd(false);
    else log.scrollTop = log.scrollHeight - keep;
  };
  const sameDay = (a: Message | undefined, b: Message) => !!a && dayLabel(new Date(a.created_at)) === dayLabel(new Date(b.created_at));

  /** One more message at the end: only it animates. */
  const add = (m: Message) => {
    const stick = atEnd() || m.sender === me;
    const prev = msgs.at(-1);
    msgs = [...msgs, m];
    log.querySelector(".chat-hello")?.remove();
    if (!sameDay(prev, m)) {
      const d = dayEl(m);
      log.append(d);
      once(d, "pop-in");
    }
    const joined = sameGroup(prev, m);
    if (joined && prev) {
      // the one before isn't the last of its group any more: its time and picture move down
      const pb = bubbles.get(prev.id);
      if (pb) {
        pb.classList.remove("last");
        pb.querySelector("time")?.remove();
        pb.querySelector(".gpic")?.replaceWith(h("span", { class: "gpic-gap" }));
      }
    }
    const b = bubble(m, joined, true);
    log.append(b);
    once(b, m.sender === me ? "send-in" : "pop-in");
    log.querySelector(".chat-new")?.remove(); // (you're here now: nothing's "new" any more)
    updateSeen();
    if (stick) toEnd(true);
    else if (jump.hidden) {
      jump.hidden = false;
      once(jump, "pop-in");
    }
  };
  jump.addEventListener("click", () => {
    toEnd(true);
    jump.hidden = true;
  });
  log.addEventListener("scroll", () => { if (!jump.hidden && atEnd()) jump.hidden = true; }, { passive: true });
  const stopRead = social.onRead(r => {
    const i = msgs.findIndex(m => m.id === r.id);
    if (i < 0) return;
    msgs = msgs.map(m => (m.sender === me && m.recipient === f.id && !m.read_at && Date.parse(m.created_at) <= Date.parse(r.created_at) ? { ...m, read_at: r.read_at } : m));
    updateSeen();
  });

  const older = async () => {
    if (!msgs.length) return;
    const got = await social.conversation(f.id, msgs[0].created_at).catch(e => { toast((e as Error).message, "bad"); return null; });
    if (!got) return;
    more = got.length >= 50;
    msgs = [...got, ...msgs];
    rebuild(false);
  };

  log.replaceChildren(h("div", { class: "chat-loading" }, h("i"), h("i"), h("i")));
  void social.conversation(f.id).then(got => {
    msgs = got;
    more = got.length >= 50;
    rebuild(true);
    void social.markRead(f.id);
  }, e => {
    log.replaceChildren(h("p", { class: "chat-error" }, (e as Error).message));
  });

  /** Messages you've sent that the server hasn't confirmed yet. */
  const pending = new Map<number, string>();
  const stopMsgs = social.onMessage(m => {
    if (!el.isConnected && msgs.length) return stop(); // (this chat isn't shown any more)
    const about = (m.sender === f.id && m.recipient === me) || (m.sender === me && m.recipient === f.id);
    if (!about || msgs.some(x => x.id === m.id)) return;
    // Yours, coming back live before the send finished: the send will put it in place.
    if (m.sender === me && [...pending.values()].includes(m.body)) return;
    add(m);
    if (m.sender === f.id) {
      sfx("pick");
      if (document.visibilityState === "visible") void social.markRead(f.id);
    }
  });

  const outside = (e: PointerEvent) => {
    if (!tray.hidden && !tray.contains(e.target as Node) && !(e.target as Element).closest?.(".chat-tool")) closeTray();
  };
  document.addEventListener("pointerdown", outside);
  const stopTyping = fullWhileTyping(el, input, log);
  const stopFit = fitToScreen(el);
  const stop = () => { stopMsgs(); stopRead(); stopTyping(); stopFit(); document.removeEventListener("pointerdown", outside); };

  // Emoji, and inviting them to a game: two small trays that open above the box.
  const tray = h("div", { class: "chat-tray", hidden: true, role: "dialog", "aria-label": "Add to your message" });
  let trayKind = "";
  const closeTray = () => {
    tray.hidden = true;
    trayKind = "";
    emojiBtn.setAttribute("aria-expanded", "false");
    gameBtn.setAttribute("aria-expanded", "false");
  };
  const openTray = (kind: "emoji" | "game") => {
    if (trayKind === kind) return closeTray();
    trayKind = kind;
    emojiBtn.setAttribute("aria-expanded", String(kind === "emoji"));
    gameBtn.setAttribute("aria-expanded", String(kind === "game"));
    if (kind === "emoji") {
      tray.replaceChildren(h("div", { class: "tray-emoji", "data-pad-row": "" }, EMOJI.map(e => keepKeyboard(h("button", {
        type: "button", class: "tray-key", "data-sfx": "pick", "aria-label": e,
        onclick: () => {
          const at = input.selectionStart ?? input.value.length;
          const end = input.selectionEnd ?? at;
          if (input.value.length + e.length > MESSAGE_MAX) return;
          input.value = input.value.slice(0, at) + e + input.value.slice(end);
          input.setSelectionRange(at + e.length, at + e.length);
          once(input, "nudge");
        },
      }, e), input))));
    } else {
      tray.replaceChildren(
        h("p", { class: "tray-label" }, `Invite ${f.display_name} to play`),
        h("div", { class: "tray-games" }, GAMES.map(g => h("button", {
          type: "button", class: "tray-game", style: { "--tint": g.accent }, "data-sfx": "pick",
          onclick: () => { closeTray(); submit(inviteBody(g.id)); },
        }, h("span", { class: "tg-cover", style: bg(g.coverSmall) }), h("span", null, g.title)))));
    }
    tray.hidden = false;
    once(tray, "pop-in");
  };
  const emojiBtn = h("button", { type: "button", class: "icon-btn chat-tool", "aria-label": "Emoji", title: "Emoji", "aria-expanded": "false", "data-sfx": "", onclick: () => openTray("emoji") }, h("span", { class: "chat-tool-emoji", "aria-hidden": "true" }, "☺"));
  const gameBtn = h("button", { type: "button", class: "icon-btn chat-tool", "aria-label": `Invite ${f.display_name} to play`, title: "Invite to play", "aria-expanded": "false", "data-sfx": "", onclick: () => openTray("game") }, icon("gamepad", 20));
  el.addEventListener("keydown", e => { if (e.key === "Escape" && !tray.hidden) { e.stopPropagation(); closeTray(); } });

  for (const b of [emojiBtn, gameBtn, send]) keepKeyboard(b, input);
  const form = h("form", { class: "chat-compose" }, emojiBtn, gameBtn, input, send);
  let tempId = -1;
  form.addEventListener("submit", e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    closeTray();
    submit(text);
  });
  function submit(text: string): void {
    // Shown straight away, then made real in place (no second animation).
    const temp: Message = { id: tempId--, sender: me ?? "", recipient: f.id, body: text, created_at: new Date().toISOString(), read_at: null };
    pending.set(temp.id, text);
    add(temp);
    once(send, "fly");
    sfx("press");
    social.send(f.id, text).then(real => {
      pending.delete(temp.id);
      const b = bubbles.get(temp.id);
      bubbles.delete(temp.id);
      if (msgs.some(x => x.id === real.id)) {
        // (it arrived some other way meanwhile)
        msgs = msgs.filter(x => x.id !== temp.id);
        b?.remove();
        return;
      }
      msgs = msgs.map(x => (x.id === temp.id ? real : x));
      if (b) {
        bubbles.set(real.id, b);
        b.classList.remove("sending");
        const t = b.querySelector("time");
        if (t) t.replaceWith(timeEl(real));
      }
      updateSeen();
    }, err => {
      pending.delete(temp.id);
      const i = msgs.findIndex(x => x.id === temp.id);
      msgs = msgs.filter(x => x.id !== temp.id);
      const b = bubbles.get(temp.id);
      bubbles.delete(temp.id);
      if (b) {
        b.classList.add("failed");
        void wait(450).then(() => {
          b.remove();
          // the one before it is the last of its group again
          const prev = msgs[i - 1];
          const pb = prev && bubbles.get(prev.id);
          if (pb && i === msgs.length && !pb.classList.contains("last")) {
            pb.classList.add("last");
            pb.append(timeEl(prev));
            pb.querySelector(".gpic-gap")?.replaceWith(pic(f.pic, 32));
          }
        });
      }
      if (!input.value && !inviteGame(text)) input.value = text;
      sfx("error");
      toast((err as Error).message, "bad");
    });
  }

  el.append(head, log, jump, tray, form);
  return { el, status: setHead, stop };
}

export function signedOut(): HTMLElement {
  const canJoin = accountsEnabled();
  return h("section", { class: "social-gate" },
    h("div", { class: "sg-pics", "aria-hidden": "true" }, [4, 17, 26].map((n, i) => h("span", { style: { "--i": String(i) } }, pic(n, 92)))),
    h("h2", null, canJoin ? "Play with friends" : "Friends are coming"),
    h("p", null, canJoin
      ? "Make an account (it's free) to add friends, chat with them and see what they're playing."
      : "Friends and chat need accounts, and accounts aren't switched on for this site yet."),
    canJoin && h("div", { class: "sg-actions" },
      h("button", { class: "btn btn-accent btn-lg", type: "button", onclick: () => openAuth("signup") }, icon("heart", 18), "Make an account"),
      h("button", { class: "btn btn-lg", type: "button", onclick: () => openAuth("signin") }, "Sign in")));
}

/**
 * Social: your friends, friend requests, and a chat with each friend. Moving between friends
 * doesn't draw the page again: only the chat beside the list changes (see `reroute`).
 */
export const SocialView: View = ctx => {
  const s0 = ctx.account;
  const signedIn = s0.status === "signed-in" || (s0.status === "loading" && !!s0.profile);
  const sub = h("p", null, signedIn ? "" : "Friends and chat");
  const add = h("button", { class: "btn btn-accent btn-lg social-add", type: "button", onclick: openAddFriend }, icon("userPlus", 22), h("span", null, "Add friend"));
  const page: RoutedPage = h("div", { class: "page social-page", dataset: { section: "social" } },
    h("header", { class: "page-head" }, h("div", null, h("h1", null, "Social"), sub), signedIn && add));
  if (!signedIn) {
    page.append(signedOut());
    return page;
  }

  let chosen = ctx.route.parts[1];
  const blade = h("section", { class: "card friends-blade", "aria-label": "Friends" },
    h("h2", { class: "card-title" }, icon("users", 20), "Friends"),
    h("div", { class: "fl-body" }, h("div", { class: "skeleton fl-skel" }), h("div", { class: "skeleton fl-skel" }), h("div", { class: "skeleton fl-skel" })));
  const side = h("div", { class: "chat-side" });
  const wrap = h("div", { class: `social${chosen ? " has-chat" : ""}` }, blade, side);
  page.append(wrap);

  const mem: ListMemory = { rows: null, online: new Map(), unread: new Map() };
  let chat: ReturnType<typeof chatBlade> | null = null;
  let chatFor = "";
  /** what the side shows when it isn't a chat, so it isn't drawn (and animated) again for nothing */
  let sideKey = "";
  let chats = 0;
  let mounted = false;

  const showSide = (key: string, make: () => HTMLElement) => {
    if (key === sideKey) return;
    const first = !sideKey;
    sideKey = key;
    const el = make();
    if (!first) el.classList.add("swap");
    side.replaceChildren(el);
  };

  const drawSide = (s: SocialState) => {
    if (s.status === "missing") {
      return showSide("missing", () => h("div", { class: "card chat-blade chat-empty" }, empty("chat", "Friends and chat are almost here", "The site is still being set up for them. Check back soon!")));
    }
    const f = chosen ? s.friends.find(x => x.username.toLowerCase() === chosen!.toLowerCase()) : undefined;
    if (f) {
      if (chat && chatFor === f.id) return chat.status(f);
      chat?.stop();
      chat = chatBlade(f, chats++ === 0 && !sideKey, ctx.prefs);
      chatFor = f.id;
      sideKey = `chat:${f.id}`;
      side.replaceChildren(chat.el);
      return;
    }
    chat?.stop();
    chat = null;
    chatFor = "";
    if (chosen && s.status === "ready") {
      showSide(`stranger:${chosen}`, () => h("div", { class: "card chat-blade chat-empty" }, empty("users", `@${chosen} isn't on your friends list`, "You can only chat with friends.", h("a", { class: "btn btn-sm", href: link("social") }, "Back to friends"))));
    } else if (s.status === "ready") {
      const p = account.state.profile;
      const none = !s.friends.length;
      showSide(`pick:${none}`, () => h("div", { class: "card chat-blade chat-empty" },
        h("div", { class: "chat-pick" },
          h("span", { class: "chat-pick-ic" }, icon("chat", 40)),
          h("b", null, none ? "Chat with your friends here" : "Choose a friend to chat with"),
          h("p", null, none ? "Add a friend, and once they accept you can talk here." : "Your conversations stay between the two of you."),
          none && h("button", { class: "btn btn-accent", type: "button", onclick: openAddFriend }, icon("userPlus", 18), "Add friend"),
          p && h("p", { class: "chat-mine" }, "Your username: ", h("b", null, `@${p.username}`),
            h("button", {
              class: "icon-btn chat-copy", type: "button", "aria-label": "Copy your username", title: "Copy",
              onclick: () => void navigator.clipboard?.writeText(p.username).then(() => toast("Username copied", "good"), () => {}),
            }, icon("copy", 16))))));
    } else if (s.status === "error") {
      showSide("error", () => h("div", { class: "card chat-blade chat-empty" }, empty("offline", "Can't reach your friends", s.error ?? "Check your connection and try again.", h("button", { class: "btn btn-sm", type: "button", onclick: () => void social.refresh() }, "Try again"))));
    } else {
      showSide("loading", () => h("div", { class: "card chat-blade chat-empty" }, h("div", { class: "skeleton", style: { height: "100%", minHeight: "320px" } })));
    }
  };

  let lastList = "";
  const draw = (s: SocialState) => {
    const online = s.friends.filter(f => f.online).length;
    sub.textContent = s.status !== "ready" ? (s.status === "missing" ? "Coming soon" : "Friends and chat")
      : [s.friends.length ? `${s.friends.length} friend${s.friends.length === 1 ? "" : "s"}` : "No friends yet", s.friends.length ? `${online} online` : "", s.incoming.length ? `${s.incoming.length} request${s.incoming.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
    add.hidden = s.status === "missing";
    if (s.status === "ready") {
      // Only when something in it changed (the list is read again every minute).
      const key = JSON.stringify([s.friends.map(f => [f.link, f.display_name, f.pic, statusLine(f), s.unread[f.id] ?? 0]), s.incoming.map(f => f.link), s.outgoing.map(f => [f.link, timeAgo(Date.parse(f.since))])]);
      if (key !== lastList) {
        lastList = key;
        // Drawn again as things change: keep the controller's (or keyboard's) place in the list.
        const old = blade.querySelector(".fl-body")!;
        const at = old.contains(document.activeElement) ? focusIndex(old) : -1;
        const fresh = friendsBlade(s, chosen, mem);
        old.replaceWith(fresh);
        if (at >= 0) focusAt(fresh, Math.min(at, fresh.querySelectorAll("a, button").length - 1));
        blade.querySelector(".card-title")!.replaceChildren(icon("users", 20), "Friends", ...(s.friends.length ? [h("span", { class: "fl-total" }, String(s.friends.length))] : []));
      }
    } else if (s.status === "missing" || s.status === "error") {
      lastList = "";
      blade.querySelector(".fl-body")!.replaceChildren(h("div", { class: "fl-empty" }, icon("users", 30), h("b", null, s.status === "missing" ? "Not ready yet" : "Can't load friends")));
    }
    drawSide(s);
  };

  // Another friend (or back to the list): the list stays, only the chat beside it changes.
  page.reroute = route => {
    if ((route.parts[0] ?? "") !== "social") return false;
    const next = route.parts[1];
    if (next?.toLowerCase() === chosen?.toLowerCase()) return true;
    const phone = matchMedia("(max-width: 760px)").matches;
    chosen = next;
    wrap.classList.toggle("has-chat", !!chosen);
    for (const a of blade.querySelectorAll<HTMLElement>(".fl-friend")) {
      if (a.dataset.user === chosen?.toLowerCase()) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
    drawSide(social.state);
    if (phone) {
      // On a phone the list and the chat are two screens: slide between them.
      window.scrollTo(0, 0);
      once(chosen ? side : blade, chosen ? "slide-in" : "slide-back");
    }
    return true;
  };

  // Follow changes while this page is shown; stop once it's gone.
  const unsub = social.subscribe(s => {
    if (mounted && !page.isConnected) {
      unsub();
      chat?.stop();
      return;
    }
    if (page.isConnected) mounted = true;
    draw(s);
  });
  requestAnimationFrame(() => { mounted = page.isConnected; });
  void social.refresh();
  return page;
};
