import {
  CHAT_PREFS_EVENT, MESSAGE_MAX, PARTY_MAX, REACTIONS, account, accountsEnabled, avatarImg, avatarInfo, clearChat, clearedAt, hiddenMessages, hideMessage,
  forumShare, forumShareBody, inviteBody, inviteGame, inviteJoin, isFavourite, isMuted, party, partyInvite, pinnedMessage, setFavourite, setMuted, setPinned, social, timeAgo,
  type Friend, type Message, type Player, type SocialState,
} from "@joanagame/shared";
import { followedThreads, forumsEnabled, latestThreads, type ForumAuthor, type Thread } from "@joanagame/shared/forums";
import { GAMES, gameById } from "../catalog/catalog";
import type { Prefs } from "../app/prefs";
import { link, navigate } from "../app/router";
import { openAuth } from "../components/authDialog";
import { Dialog } from "../components/dialog";
import { h, type Child } from "../components/dom";
import { focusAt, focusIndex } from "../components/gamepad";
import { icon } from "../components/icons";
import { holdParty } from "../components/partySlot";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { reducedMotion } from "../components/motion";
import { ghostRows } from "../components/ghost";
import { accountUnlocks, bg, empty, playLink, type RoutedPage, type View } from "./parts";
import { friendsOnForums } from "./forums";

/** A message in one line (an invite or a shared thread in words). */
function messageLine(m: Message): string {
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
function keep<T>(key: string, read: () => Promise<T>): Promise<T> {
  const k = kept.get(key);
  if (k && Date.now() - k.at < 60_000) return k.v as Promise<T>;
  const v = read();
  kept.set(key, { at: Date.now(), v });
  v.catch(() => kept.delete(key));
  return v;
}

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

  if (!total) {
    body.push(h("div", { class: `fl-empty${first ? " enter" : ""}` },
      icon("users", 30),
      h("b", null, "No friends yet"),
      h("p", null, "Add friends by their username to chat and see what they're playing.")));
  } else {
    const row = (f: Friend) => {
      const unread = s.unread[f.id] ?? 0;
      const a = arrive(`f:${f.id}`);
      const cameOnline = !first && f.online && mem.online.get(f.id) === false;
      const more = !first && unread > (mem.unread.get(f.id) ?? 0);
      const fav = isFavourite(f.id);
      return h("a", {
        class: `fl-row fl-friend${f.online ? " on" : ""}${unread ? " unread" : ""}${a.cls}`, style: a.style,
        href: link(`social/${encodeURIComponent(f.username)}`), "data-sfx": "nav", "data-user": f.username.toLowerCase(), "data-name": f.display_name.toLowerCase(),
        "data-player": f.username,
        "aria-current": f.username.toLowerCase() === chosen?.toLowerCase() ? "true" : null,
        "aria-label": `${f.display_name}${fav ? ", a favourite" : ""}, ${statusLine(f)}${unread ? `, ${unread} new message${unread === 1 ? "" : "s"}` : ""}`,
      },
      h("span", { class: cameOnline ? "came-online" : "" }, pic(f.pic, 52, f.online)),
      h("span", { class: "fl-who" }, h("b", null, f.display_name,
        fav && h("span", { class: "fl-fav", title: "Favourite" }, icon("star", 14)),
        isMuted(f.id) && h("span", { class: "fl-muted", title: "Muted" }, icon("bellOff", 14))), h("small", null, statusLine(f))),
      unread ? h("span", { class: `fl-badge${more ? " bump" : ""}` }, unread > 99 ? "99+" : String(unread)) : icon("chevronRight", 18));
    };
    // Favourites at the top (as they are), then everyone else by what they're doing: in a game,
    // online, and off (the most recently on first).
    const favs = s.friends.filter(f => isFavourite(f.id));
    const rest = s.friends.filter(f => !isFavourite(f.id));
    const seen = (f: Friend) => (f.lastSeen ? Date.parse(f.lastSeen) : 0);
    const groups: [string, Friend[], string?][] = [
      ["Favourites", [...favs].sort((a, b) => Number(b.online) - Number(a.online)), "star"],
      ["Playing", rest.filter(f => f.online && f.playing)],
      ["Online", rest.filter(f => f.online && !f.playing)],
      ["Offline", rest.filter(f => !f.online).sort((a, b) => seen(b) - seen(a))],
    ];
    // (with only a few friends, one list reads better than four short ones)
    if (total <= 3 && !favs.length) {
      body.push(h("h3", { class: "fl-head" }, "Friends", h("span", { class: "fl-count" }, `${online} of ${total} online`)));
      body.push(...[...groups[1]![1], ...groups[2]![1], ...groups[3]![1]].map(row));
    } else {
      for (const [title, list, ic] of groups) {
        if (!list.length) continue;
        body.push(h("h3", { class: `fl-head${ic ? " fl-head-fav" : ""}` }, ic && icon(ic, 14), title, h("span", { class: "fl-count" }, String(list.length))));
        body.push(...list.map(row));
      }
    }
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
  const maybe = mightKnow(s);
  if (maybe) body.push(maybe);
  return h("div", { class: "fl-body" }, body);
}

/** People seen in the forums lately (asked again after five minutes at most). */
let forumFolk: { at: number; list: Promise<ForumAuthor[]> } | null = null;
const forumPeople = (): Promise<ForumAuthor[]> => {
  if (!forumFolk || Date.now() - forumFolk.at > 5 * 60e3) {
    forumFolk = {
      at: Date.now(),
      list: latestThreads(30).then(ts => {
        const seen = new Map<string, ForumAuthor>();
        for (const t of ts) for (const p of [t.lastPostBy, t.author]) if (p && !seen.has(p.id)) seen.set(p.id, p);
        return [...seen.values()];
      }).catch(() => []),
    };
  }
  return forumFolk.list;
};

/**
 * Under the friends: a few people from the forums who aren't your friends yet, each with Add (hidden
 * while there's no one to suggest).
 */
function mightKnow(s: SocialState): HTMLElement | null {
  if (!forumsEnabled() || s.status !== "ready") return null;
  const box = h("div", { class: "fl-suggest", hidden: true });
  const skip = new Set([account.state.userId, ...s.friends.map(f => f.id), ...s.incoming.map(f => f.id), ...s.outgoing.map(f => f.id)]);
  void forumPeople().then(list => {
    const pick = list.filter(p => !skip.has(p.id)).slice(0, 4);
    if (!pick.length) return;
    box.hidden = false;
    box.replaceChildren(
      h("h3", { class: "fl-head" }, "People you might know", h("span", { class: "fl-count" }, "from the forums")),
      ...pick.map(p => h("div", { class: "fl-row fl-sent fl-maybe", "data-pad-row": "" },
        pic(p.pic, 40),
        h("a", { class: "fl-who fl-link", href: profileLink(p.username), "data-sfx": "nav", title: "See their profile" }, h("b", null, p.display_name), h("small", null, `@${p.username}`)),
        h("button", {
          class: "btn btn-sm btn-accent", type: "button", "aria-label": `Add ${p.display_name} as a friend`,
          onclick: (e: Event) => void rowAct(e, () => social.add(p.username), `Friend request sent to ${p.display_name}`).then(ok => ok && sfx("yay")),
        }, icon("userPlus", 16), h("span", { class: "hide-narrow" }, "Add")))));
  });
  return box;
}

/**
 * Beside the list, while no chat is open: who's on, like the Xbox 360's friends channel. The games
 * friends are in, each with their faces on it and Play too; then who's online, with Chat and a
 * party invite; when nobody is, who was on last.
 */
function friendsNow(s: SocialState, prefs: Prefs): HTMLElement {
  const on = s.friends.filter(f => f.online);
  const inParty = new Set(party.state.members.map(m => m.id));
  const canParty = party.state.status !== "off" && party.state.members.length < PARTY_MAX;
  const byGame = new Map<string, Friend[]>();
  for (const f of on) {
    const g = f.playing ? gameById(f.playing) : undefined;
    if (g) byGame.set(g.id, [...(byGame.get(g.id) ?? []), f]);
  }
  const names = (fs: Friend[]) => fs.length === 1 ? fs[0]!.display_name : fs.length === 2 ? `${fs[0]!.display_name} and ${fs[1]!.display_name}` : `${fs[0]!.display_name} and ${fs.length - 1} others`;
  let i = 0;
  const games = [...byGame].sort((a, b) => b[1].length - a[1].length).map(([id, fs]) => {
    const g = gameById(id)!;
    return h("li", { class: "fn-game", style: { "--i": String(i++) }, "data-pad-row": "" },
      h("span", { class: "fn-cover", style: bg(g.coverSmall), "aria-hidden": "true" }),
      h("span", { class: "fn-game-text" },
        h("b", null, g.title),
        h("span", { class: "fn-faces", "aria-hidden": "true" }, fs.slice(0, 4).map(f => pic(f.pic, 28))),
        h("small", null, `${names(fs)} ${fs.length === 1 ? "is" : "are"} playing`)),
      playLink(g, prefs, { className: "btn btn-sm btn-accent fn-play", label: "Play too" }));
  });
  const row = (f: Friend) => h("li", { class: `fn-row${f.online ? " on" : ""}`, style: { "--i": String(i++) }, "data-pad-row": "" },
    h("a", { class: "fn-who", href: profileLink(f.username), "data-sfx": "nav", title: "See their profile" },
      pic(f.pic, 44, f.online), h("span", null, h("b", null, f.display_name), h("small", null, statusLine(f)))),
    h("span", { class: "fn-acts" },
      f.online && canParty && !inParty.has(f.id) && h("button", {
        class: "btn btn-sm btn-ghost", type: "button", title: "Invite to a voice party", "aria-label": `Invite ${f.display_name} to a voice party`, "data-sfx": "",
        onclick: (e: Event) => {
          const b = e.currentTarget as HTMLButtonElement;
          b.setAttribute("aria-busy", "true");
          void party.invite(f.id).then(() => { sfx("pick"); toast(`Invited ${f.display_name} to your party`, "good"); }, err => { sfx("error"); toast((err as Error).message, "bad"); })
            .finally(() => b.removeAttribute("aria-busy"));
        },
      }, icon("headphones", 16)),
      h("a", { class: "btn btn-sm", href: link(`social/${encodeURIComponent(f.username)}`), "data-sfx": "nav", "aria-label": `Chat with ${f.display_name}` }, icon("chat", 16), h("span", { class: "hide-narrow" }, "Chat"))));
  const idle = on.filter(f => !byGame.has(f.playing ?? ""));
  const recent = on.length ? [] : s.friends.filter(f => f.lastSeen).sort((a, b) => Date.parse(b.lastSeen!) - Date.parse(a.lastSeen!)).slice(0, 4);
  const p = account.state.profile;
  // ——— your latest chats, and what friends have said on the forums (each read in a moment)
  const chatsBox = h("div", { class: "fn-later", hidden: true });
  const byId = new Map(s.friends.map(f => [f.id, f]));
  void keep("chats", () => social.recentChats(8)).then(ms => {
    const mine = account.state.status === "signed-in" ? account.state.userId : null;
    const rows = ms.flatMap(m => {
      const f = byId.get(m.sender === mine ? m.recipient : m.sender);
      return f ? [{ f, m }] : [];
    }).slice(0, 4);
    if (!rows.length) return;
    chatsBox.replaceChildren(h("h3", { class: "fl-head" }, "Recent chats"),
      h("ul", { class: "fn-list", role: "list" }, rows.map(({ f, m }) => {
        const unread = s.unread[f.id] ?? 0;
        return h("li", { class: `fn-row fn-chat${unread ? " unread" : ""}`, "data-pad-row": "" },
          h("a", { class: "fn-who", href: link(`social/${encodeURIComponent(f.username)}`), "data-sfx": "nav", "aria-label": `Chat with ${f.display_name}${unread ? `, ${unread} new` : ""}` },
            pic(f.pic, 44, f.online),
            h("span", null, h("b", null, f.display_name), h("small", null, m.sender === mine ? `You: ${messageLine(m)}` : messageLine(m)))),
          h("span", { class: "fn-when" }, h("small", null, timeAgo(Date.parse(m.created_at))), unread > 0 && h("span", { class: "fl-badge" }, unread > 99 ? "99+" : String(unread))));
      })));
    chatsBox.hidden = false;
  }, () => undefined);
  const forumBox = h("div", { class: "fn-later", hidden: true });
  friendsOnForums(s.friends.map(f => f.id), list => {
    if (!list) return;
    forumBox.replaceChildren(h("h3", { class: "fl-head" }, "On the forums", h("a", { class: "fn-head-link", href: link("forums"), "data-sfx": "nav" }, "see all")), list);
    forumBox.hidden = false;
  });
  return h("div", { class: "card chat-blade friends-now" },
    h("h2", { class: "card-title" }, icon("spark", 20), "Friends now", h("span", { class: "fl-total" }, on.length ? `${on.length} online` : "nobody on")),
    h("div", { class: "fn-body" },
      games.length > 0 && h("h3", { class: "fl-head" }, "Playing now"),
      games.length > 0 && h("ul", { class: "fn-games", role: "list" }, games),
      idle.length > 0 && h("h3", { class: "fl-head" }, games.length ? "Also online" : "Online"),
      idle.length > 0 && h("ul", { class: "fn-list", role: "list" }, idle.map(row)),
      !on.length && h("div", { class: "fn-quiet" }, h("span", { class: "chat-pick-ic" }, icon("users", 34)), h("b", null, "None of your friends are on right now"), h("p", null, "They'll show up here the moment they are, with what they're playing.")),
      recent.length > 0 && h("h3", { class: "fl-head" }, "On last"),
      recent.length > 0 && h("ul", { class: "fn-list", role: "list" }, recent.map(row)),
      chatsBox,
      forumBox,
      p && h("p", { class: "chat-mine fn-mine" }, "Your username: ", h("b", null, `@${p.username}`),
        h("button", {
          class: "icon-btn chat-copy", type: "button", "aria-label": "Copy your username", title: "Copy",
          onclick: () => void navigator.clipboard?.writeText(p.username).then(() => toast("Username copied", "good"), () => {}),
        }, icon("copy", 16)))));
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
  /** "Party": a voice call with them (it starts one if you're not in one, and sends them a card to join) */
  const partyBtn = h("button", {
    class: "btn btn-sm btn-ghost chat-party", type: "button", title: "Talk by voice: invite them to a party", "aria-label": `Invite ${f.display_name} to a voice party`, "data-sfx": "",
    hidden: party.state.status === "off",
    onclick: () => {
      partyBtn.setAttribute("aria-busy", "true");
      void party.invite(f.id).then(() => sfx("pick"), e => { sfx("error"); toast((e as Error).message, "bad"); })
        .finally(() => partyBtn.removeAttribute("aria-busy"));
    },
  }, icon("headphones", 16), h("span", { class: "hide-narrow" }, "Party"));
  /** "New messages ↓", when one arrives while you're reading further up */
  const jump = h("button", { class: "chat-jump", type: "button", hidden: true, "data-sfx": "nav" }, icon("chevronRight", 16), h("span", null, "New messages"));
  const me = account.state.userId;
  let msgs: Message[] = [];
  /** each message's bubble, by id */
  const bubbles = new Map<number, HTMLElement>();
  let more = false;
  let wasOnline = f.online;
  let shownStatus = "";

  const nameText = h("span", null, f.display_name);
  const muteMark = h("span", { class: "chat-muted", title: "Muted: their messages don't pop up", hidden: !isMuted(f.id) }, icon("bellOff", 16));
  const who = h("b", null, nameText, muteMark);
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
      nameText.textContent = fr.display_name;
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
    partyBtn,
    h("a", { class: "btn btn-sm btn-ghost chat-profile", href: profileLink(f.username), "data-sfx": "nav", title: "See their profile", "aria-label": `${f.display_name}'s profile` },
      icon("user", 16), h("span", { class: "hide-narrow" }, "Profile")),
    h("button", {
      class: "btn btn-sm btn-ghost chat-menu", type: "button", title: "Chat options", "aria-label": "Chat options", "aria-haspopup": "menu", "data-sfx": "",
      onclick: (e: MouseEvent) => openChatMenu(e.currentTarget as HTMLElement, e.detail === 0),
    }, icon("more", 18)));
  setHead(f);

  // ——— your own choices about this chat (kept with your settings: packages/shared/src/chatPrefs.ts) ———
  /** the chat options are in the site's database (edit, delete, reply, react: 0006_chat_options.sql) */
  const opts = () => social.chatOptions === true;
  const hiddenIds = hiddenMessages();
  let cleared = clearedAt(f.id);
  /** not removed for you, and not from before you cleared the chat */
  const visible = (m: Message) => !hiddenIds.has(m.id) && (!cleared || Date.parse(m.created_at) > Date.parse(cleared));
  let pinned = pinnedMessage(f.id);
  const nameOf = (m: Message) => (m.sender === me ? "You" : f.display_name);
  /** a message in a line: for quotes, the pinned bar and search */
  const snippet = messageLine;
  /** an invite card, not words: no copying, editing or searching it */
  const special = (body: string) => !!inviteGame(body) || !!partyInvite(body) || !!forumShare(body);

  // ——— party invites: a card that says whether you can still join ———
  /** each party's members (null: it has ended), asked once per chat */
  const parties = new Map<string, Promise<string[] | null>>();
  const partyCard = (id: string, mine: boolean): HTMLElement => {
    const note = h("small", { class: "bp-note" });
    const join = h("button", { type: "button", class: "btn btn-sm btn-accent bp-join", "data-sfx": "" }, icon("headphones", 16), h("span", null, "Join party"));
    const card = h("span", { class: "bubble-text bubble-party", dataset: { party: id } },
      h("span", { class: "bp-icon", "aria-hidden": "true" }, icon("headphones", 26)),
      h("span", { class: "bp-body" },
        h("small", null, mine ? "You invited them to your party" : `${f.display_name} invited you to a party`),
        h("b", null, "Come and talk!"),
        note, join));
    join.onclick = () => {
      join.setAttribute("aria-busy", "true");
      void party.join(id).then(() => { sfx("pick"); drawParty(card); }, e => {
        sfx("error");
        toast((e as Error).message, "bad");
        parties.delete(id); // (it may have ended: ask again)
        drawParty(card);
      }).finally(() => join.removeAttribute("aria-busy"));
    };
    drawParty(card);
    return card;
  };
  function drawParty(card: HTMLElement): void {
    const id = card.dataset.party!;
    const note = card.querySelector<HTMLElement>(".bp-note")!;
    const join = card.querySelector<HTMLButtonElement>(".bp-join")!;
    const s = party.state;
    if (s.id === id && s.status !== "none" && s.status !== "off") {
      card.classList.remove("ended");
      note.textContent = s.status === "elsewhere" ? "You're in it, on another page" : "You're in it";
      join.hidden = true;
      return;
    }
    if (!parties.has(id)) parties.set(id, party.peek(id).catch(() => [] as string[]));
    void parties.get(id)!.then(ids => {
      if (party.state.id === id && party.state.status !== "none") return;
      const ended = ids === null;
      card.classList.toggle("ended", ended);
      join.hidden = ended || (!!ids && ids.length >= PARTY_MAX);
      note.textContent = ended ? "This party has ended" : ids && ids.length >= PARTY_MAX ? "The party is full" : "";
    });
  }
  let partyNow = `${party.state.status}:${party.state.id}`;
  const stopParty = party.subscribe(s => {
    const now = `${s.status}:${s.id}`;
    partyBtn.hidden = s.status === "off";
    if (now === partyNow) return;
    partyNow = now;
    parties.clear();
    for (const card of el.querySelectorAll<HTMLElement>(".bubble-party")) drawParty(card);
  });

  const longTime = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const copy = (text: string, what = "Copied") => {
    void navigator.clipboard?.writeText(text).then(() => toast(what, "good"), () => toast("Couldn't copy that", "bad"));
  };

  const timeEl = (m: Message) => {
    const at = new Date(m.created_at);
    return h("time", { datetime: m.created_at, title: at.toLocaleString() }, m.id < 0 ? "Sending…" : clock(at));
  };
  /** The message a reply answers, quoted above it: pressing it goes to that message. */
  const quoteEl = (id: number): HTMLElement => {
    const q = msgs.find(x => x.id === id);
    return h("button", {
      type: "button", class: `bubble-quote${q?.sender === me ? " q-mine" : ""}`, "data-sfx": "nav", title: "Go to this message",
      onclick: (e: Event) => { e.stopPropagation(); void jumpTo(id); },
    }, h("b", null, q ? nameOf(q) : "Reply to"), h("span", null, q ? snippet(q) : "an earlier message"));
  };
  /** Reactions under a message: one chip per emoji (a count when you both chose it); yours is marked. */
  const reactsEl = (m: Message): HTMLElement | null => {
    if (m.deleted_at || !m.reactions) return null;
    const by = new Map<string, string[]>();
    for (const [who, e] of Object.entries(m.reactions)) by.set(e, [...(by.get(e) ?? []), who]);
    if (!by.size) return null;
    return h("div", { class: "bubble-reacts" }, [...by].map(([e, who]) => {
      const names = who.map(w => (w === me ? "You" : f.display_name)).join(" and ");
      const yours = !!me && who.includes(me);
      return h("button", {
        type: "button", class: `react-chip${yours ? " mine" : ""}`, title: names, "data-sfx": "",
        "aria-label": `${e} from ${names}${yours ? ": press to take yours away" : ""}`,
        onclick: () => toggleReact(m.id, e),
      }, h("span", null, e), who.length > 1 && h("b", null, String(who.length)));
    }));
  };
  const bubble = (m: Message, joined: boolean, last: boolean): HTMLElement => {
    const mine = m.sender === me;
    const gone = !!m.deleted_at;
    const invite = gone ? null : inviteGame(m.body);
    const game = invite ? gameById(invite) : undefined;
    const partyId = gone ? null : partyInvite(m.body);
    const shared = gone ? null : forumShare(m.body);
    // (a challenge to one game online: its link opens that game)
    const join = invite ? inviteJoin(m.body) : null;
    // A game invite is a little game card with Play on it; a party invite, one with Join on it.
    const content = gone
      ? h("span", { class: "bubble-text bubble-gone" }, icon("trash", 14), mine ? "You deleted this message" : "Message deleted")
      : partyId
      ? partyCard(partyId, mine)
      : shared
      // (a thread from the forums: what it's called, and a way there)
      ? h("span", { class: "bubble-text bubble-game bubble-forum" },
        h("span", { class: "bf-ic", "aria-hidden": "true" }, icon("forum", 22)),
        h("span", { class: "bg-body" },
          h("small", null, mine ? "You shared a thread" : `${f.display_name} shared a thread`),
          h("b", null, shared.title),
          h("a", { class: "btn btn-sm btn-accent bg-play", href: link(`forums/t/${shared.thread}`), "data-sfx": "nav" }, "Open thread")))
      : game
      ? h("span", { class: "bubble-text bubble-game", style: { "--tint": game.accent } },
        h("span", { class: "bg-cover", style: bg(game.coverSmall) }),
        h("span", { class: "bg-body" },
          h("small", null, join ? (mine ? "You sent a challenge" : `${f.display_name} challenged you`) : mine ? "You sent an invite" : `${f.display_name} invited you`),
          h("b", null, join ? `A game of ${game.title}, online` : `Let's play ${game.title}!`),
          playLink(game, prefs, join
            ? { className: "btn btn-sm btn-accent bg-play", label: mine ? "Open game" : "See challenge", resume: `?online=${encodeURIComponent(join)}` }
            : { className: "btn btn-sm btn-accent bg-play", label: mine ? "Play" : "Join in" })))
      : h("span", { class: "bubble-text" },
        m.reply_to ? quoteEl(m.reply_to) : null,
        h("span", { class: "bubble-body" }, invite ? "Let's play!" : m.body),
        m.edited_at ? h("small", { class: "bubble-edited", title: `Edited ${longTime(m.edited_at)}` }, "edited") : null);
    const b = h("div", { class: `bubble ${mine ? "mine" : "theirs"}${joined ? " joined" : ""}${last ? " last" : ""}${m.id < 0 ? " sending" : ""}${game || partyId || shared ? " invite" : ""}${gone ? " deleted" : ""}`, dataset: { id: String(m.id) } },
      !mine ? (last ? pic(f.pic, 32) : h("span", { class: "gpic-gap" })) : null,
      // (the bubble and its "…", which sits right beside it)
      h("span", { class: "bubble-main" },
        content,
        m.id > 0 && h("button", {
          type: "button", class: "bubble-more", title: "Message options", "aria-label": "Message options", "aria-haspopup": "menu", "data-sfx": "",
          onclick: (e: MouseEvent) => openMsgMenu(m.id, e.currentTarget as HTMLElement, e.detail === 0),
        }, icon("more", 16))),
      reactsEl(m),
      last && timeEl(m));
    bubbles.set(m.id, b);
    if (m.id > 0) wireBubble(b, m.id);
    return b;
  };

  /**
   * Touching a message: hold it for its options, tap it twice for a heart. With a mouse: the "…" by
   * it, a right click, or a double click for the heart.
   */
  const wireBubble = (b: HTMLElement, id: number) => {
    const text = b.querySelector<HTMLElement>(".bubble-text");
    if (!text) return;
    let timer = 0, sx = 0, sy = 0, lastTap = 0, held = false, kind = "";
    const cancel = () => window.clearTimeout(timer);
    text.addEventListener("pointerdown", e => {
      kind = e.pointerType;
      if (kind === "mouse") return;
      sx = e.clientX; sy = e.clientY; held = false;
      cancel();
      timer = window.setTimeout(() => {
        held = true;
        navigator.vibrate?.(8);
        openMsgMenu(id, text, false);
      }, 430);
    });
    text.addEventListener("pointermove", e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) cancel(); });
    text.addEventListener("pointercancel", cancel);
    text.addEventListener("pointerup", e => {
      cancel();
      if (e.pointerType === "mouse" || held) return;
      const now = Date.now();
      if (now - lastTap < 320) { lastTap = 0; quickHeart(id); } else lastTap = now;
    });
    // (after holding, the tap that ends it doesn't press a link in the message)
    text.addEventListener("click", e => { if (held) { e.preventDefault(); e.stopPropagation(); held = false; } }, true);
    text.addEventListener("dblclick", () => {
      if (kind !== "mouse") return;
      window.getSelection()?.removeAllRanges();
      quickHeart(id);
    });
    b.addEventListener("contextmenu", e => {
      if ((e.target as Element).closest?.("a")) return;
      e.preventDefault();
      openMsgMenu(id, text, false);
    });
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
    msgs = [...got.filter(visible), ...msgs];
    rebuild(false);
  };

  log.replaceChildren(h("div", { class: "chat-loading" }, h("i"), h("i"), h("i")));
  void social.conversation(f.id).then(got => {
    msgs = got.filter(visible);
    more = got.length >= 50;
    rebuild(true);
    void drawPin();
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
      if (!isMuted(f.id)) sfx("pick");
      if (document.visibilityState === "visible") void social.markRead(f.id);
    }
  });

  const outside = (e: PointerEvent) => {
    if (!tray.hidden && !tray.contains(e.target as Node) && !(e.target as Element).closest?.(".chat-tool")) closeTray();
  };
  document.addEventListener("pointerdown", outside);
  const stopTyping = fullWhileTyping(el, input, log);
  const stopFit = fitToScreen(el);
  let letGoParty = () => {};
  const stop = () => { letGoParty(); stopMsgs(); stopRead(); stopParty(); stopChange(); stopTyping(); stopFit(); closeMenu(); document.removeEventListener("pointerdown", outside); };

  // Emoji, and inviting them to a game: two small trays that open above the box.
  const tray = h("div", { class: "chat-tray", hidden: true, role: "dialog", "aria-label": "Add to your message" });
  let trayKind = "";
  const closeTray = () => {
    tray.hidden = true;
    trayKind = "";
    emojiBtn.setAttribute("aria-expanded", "false");
    gameBtn.setAttribute("aria-expanded", "false");
    forumBtn?.setAttribute("aria-expanded", "false");
  };
  const openTray = (kind: "emoji" | "game" | "forum") => {
    if (trayKind === kind) return closeTray();
    trayKind = kind;
    emojiBtn.setAttribute("aria-expanded", String(kind === "emoji"));
    gameBtn.setAttribute("aria-expanded", String(kind === "game"));
    forumBtn?.setAttribute("aria-expanded", String(kind === "forum"));
    if (kind === "forum") {
      const list = h("div", { class: "tray-threads", role: "list" }, ghostRows(2, { pic: false }));
      tray.replaceChildren(h("p", { class: "tray-label" }, `Share a forum thread with ${f.display_name}`), list);
      void keep("share-threads", async () => {
        const [mine, latest] = await Promise.all([followedThreads(4).catch(() => [] as Thread[]), latestThreads(6)]);
        return [...new Map([...mine, ...latest].map(t => [t.id, t])).values()].slice(0, 6);
      }).then(ts => {
        if (trayKind !== "forum") return;
        list.replaceChildren(...(ts.length ? ts.map(t => h("button", {
          type: "button", class: "tray-thread", role: "listitem", "data-sfx": "pick",
          onclick: () => { closeTray(); submit(forumShareBody(t.id, t.title)); },
        }, h("span", { class: "tt-ic", "aria-hidden": "true" }, icon("forum", 18)),
        h("span", { class: "tt-text" }, h("b", null, t.title), h("small", null, `${t.following ? "following · " : ""}${t.replies} ${t.replies === 1 ? "reply" : "replies"} · ${timeAgo(Date.parse(t.lastPostAt))}`))))
          : [h("p", { class: "tray-none" }, "Nothing on the forums yet.")]));
      }, () => { if (trayKind === "forum") list.replaceChildren(h("p", { class: "tray-none" }, "Can't reach the forums right now.")); });
      tray.hidden = false;
      once(tray, "pop-in");
      return;
    }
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
  el.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (menu) { e.stopPropagation(); closeMenu(); }
    else if (!tray.hidden) { e.stopPropagation(); closeTray(); }
    else if (!searchBar.hidden) { e.stopPropagation(); closeSearch(); }
    else if (mode) { e.stopPropagation(); setMode(null); }
  });

  const forumBtn = forumsEnabled() ? h("button", { type: "button", class: "icon-btn chat-tool", "aria-label": `Share a forum thread with ${f.display_name}`, title: "Share a forum thread", "aria-expanded": "false", "data-sfx": "", onclick: () => openTray("forum") }, icon("forum", 20)) : null;
  for (const b of [emojiBtn, gameBtn, forumBtn, send]) if (b) keepKeyboard(b, input);
  const form = h("form", { class: "chat-compose" }, emojiBtn, gameBtn, forumBtn, input, send);
  let tempId = -1;
  form.addEventListener("submit", e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    if (mode?.kind === "edit") {
      const id = mode.m.id;
      setMode(null); // (and what you were writing before comes back)
      saveEdit(id, text);
      return;
    }
    const replyTo = mode?.kind === "reply" ? mode.m.id : null;
    input.value = "";
    closeTray();
    setMode(null);
    submit(text, replyTo);
  });
  function submit(text: string, replyTo: number | null = null): void {
    // Shown straight away, then made real in place (no second animation).
    const temp: Message = { id: tempId--, sender: me ?? "", recipient: f.id, body: text, created_at: new Date().toISOString(), read_at: null, reply_to: replyTo };
    pending.set(temp.id, text);
    add(temp);
    once(send, "fly");
    sfx("press");
    social.send(f.id, text, replyTo).then(real => {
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
        // drawn again as the real thing (now with its options), without animating again
        bubbles.set(real.id, b);
        redraw(real);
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
      if (!input.value && !special(text)) input.value = text;
      sfx("error");
      toast((err as Error).message, "bad");
    });
  }

  // ——— changes to messages: edited, deleted, reacted to (here, or live from either of you) ———
  /** A message drawn again where it is (no animation), keeping its place in its group and "Seen". */
  function redraw(m: Message): void {
    const old = bubbles.get(m.id);
    if (!old) return;
    const nb = bubble(m, old.classList.contains("joined"), old.classList.contains("last"));
    const seen = old.querySelector(".bubble-seen");
    if (seen) nb.append(seen);
    if (old.classList.contains("menu-open")) nb.classList.add("menu-open");
    old.replaceWith(nb);
  }
  /** A message changed: in the list, its bubble, quotes of it, the pinned bar and the box. */
  function update(m: Message): void {
    if (!msgs.some(x => x.id === m.id)) return;
    msgs = msgs.map(x => (x.id === m.id ? m : x));
    redraw(m);
    for (const x of msgs) if (x.reply_to === m.id) bubbles.get(x.id)?.querySelector(".bubble-quote")?.replaceWith(quoteEl(m.id));
    if (pinned === m.id) void drawPin();
    if (mode?.m.id === m.id) {
      if (m.deleted_at) setMode(null);
      else if (mode.kind === "reply") mode = { kind: "reply", m };
    }
  }
  const stopChange = social.onChange(c => {
    const cur = msgs.find(x => x.id === c.id);
    if (!cur) {
      if (c.id === pinned) void drawPin();
      return;
    }
    const key = (m: Message) => JSON.stringify([m.body, m.edited_at ?? null, m.deleted_at ?? null, Object.entries(m.reactions ?? {}).sort()]);
    if (key(cur) === key(c)) return; // (only read: "Seen" deals with that)
    const reactedNow = JSON.stringify(Object.entries(cur.reactions ?? {}).sort()) !== JSON.stringify(Object.entries(c.reactions ?? {}).sort());
    update({ ...cur, ...c });
    if (reactedNow) once(bubbles.get(c.id)?.querySelector(".bubble-reacts"), "pop-in");
  });

  function toggleReact(id: number, emoji: string): void {
    const m = msgs.find(x => x.id === id);
    if (!m || !me || m.deleted_at || !opts()) return;
    const before = m.reactions ?? {};
    const next = before[me] === emoji ? "" : emoji;
    const after = { ...before };
    if (next) after[me] = next;
    else delete after[me];
    update({ ...m, reactions: after });
    if (next) once(bubbles.get(id)?.querySelector(".react-chip.mine"), "pop-in");
    sfx("pick");
    social.react(id, next).catch(err => {
      const now = msgs.find(x => x.id === id);
      if (now) update({ ...now, reactions: before });
      sfx("error");
      toast((err as Error).message, "bad");
    });
  }
  /** a heart, from a double tap or double click (again takes it away) */
  function quickHeart(id: number): void {
    const b = bubbles.get(id);
    if (!opts() || !b || b.classList.contains("deleted")) return;
    window.getSelection()?.removeAllRanges();
    const had = msgs.find(x => x.id === id)?.reactions?.[me ?? ""] === "❤️";
    toggleReact(id, "❤️");
    if (had) return;
    const burst = h("span", { class: "heart-pop", "aria-hidden": "true" }, "❤️");
    bubbles.get(id)?.querySelector(".bubble-text")?.append(burst);
    window.setTimeout(() => burst.remove(), 800);
  }

  function saveEdit(id: number, text: string): void {
    const cur = msgs.find(x => x.id === id);
    if (!cur || cur.body === text) return;
    update({ ...cur, body: text, edited_at: new Date().toISOString() });
    once(bubbles.get(id)?.querySelector(".bubble-text"), "edited-in");
    sfx("press");
    social.editMessage(id, text).catch(err => {
      const now = msgs.find(x => x.id === id);
      if (now) update({ ...now, body: cur.body, edited_at: cur.edited_at ?? null });
      sfx("error");
      toast((err as Error).message, "bad");
    });
  }

  function confirmDelete(id: number): void {
    const d = new Dialog("Delete this message?", "confirm");
    d.set(
      h("h2", null, "Delete this message?"),
      h("p", null, `It goes for you and for ${f.display_name}: you'll both see "Message deleted" in its place.`),
      h("div", { class: "dialog-actions" },
        h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Keep"),
        h("button", {
          class: "btn btn-danger", type: "button",
          onclick: async (e: Event) => {
            if (!(await act(e.currentTarget as HTMLButtonElement, () => social.deleteMessage(id)))) return;
            d.close();
            const cur = msgs.find(x => x.id === id);
            if (cur) update({ ...cur, body: "", deleted_at: new Date().toISOString(), edited_at: null, reactions: {} });
            once(bubbles.get(id), "pop-in");
          },
        }, icon("trash", 18), "Delete for everyone")),
    );
    d.open();
  }

  function removeForMe(id: number): void {
    hideMessage(id);
    hiddenIds.add(id);
    msgs = msgs.filter(x => x.id !== id);
    if (pinned === id) pin(null, true);
    if (mode?.m.id === id) setMode(null);
    const b = bubbles.get(id);
    b?.classList.add("leaving");
    void wait(220).then(() => rebuild(false));
    toast(`Removed for you. ${f.display_name} still has it.`);
  }

  // ——— replying, editing: a line above the box says which ———
  type Mode = { kind: "reply" | "edit"; m: Message } | null;
  let mode: Mode = null;
  /** what you were writing before you started editing a message */
  let draft = "";
  const banner = h("div", { class: "chat-banner", hidden: true });
  function setMode(next: Mode): void {
    const was = mode;
    if (next?.kind === "edit" && was?.kind !== "edit") draft = input.value;
    if (was?.kind === "edit" && next?.kind !== "edit") input.value = draft;
    mode = next;
    const editing = next?.kind === "edit";
    el.classList.toggle("editing", editing);
    send.replaceChildren(icon(editing ? "check" : "send", 20), h("span", { class: "hide-narrow" }, editing ? "Save" : "Send"));
    send.setAttribute("aria-label", editing ? "Save the change" : "Send");
    if (!next) {
      banner.hidden = true;
      banner.replaceChildren();
      return;
    }
    banner.replaceChildren(
      h("span", { class: "cb-ic" }, icon(editing ? "edit" : "reply", 18)),
      h("span", { class: "cb-text" },
        h("b", null, editing ? "Editing your message" : `Replying to ${next.m.sender === me ? "yourself" : f.display_name}`),
        h("span", null, snippet(next.m))),
      keepKeyboard(h("button", {
        type: "button", class: "icon-btn cb-close", "data-sfx": "back",
        "aria-label": editing ? "Stop editing" : "Don't reply", title: editing ? "Stop editing" : "Don't reply",
        onclick: () => setMode(null),
      }, icon("x", 18)), input));
    banner.hidden = false;
    once(banner, "pop-in");
    if (editing) input.value = next.m.body;
    closeTray();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  // ——— pinned: one message kept at the top of the chat (for you) ———
  const pinBar = h("div", { class: "chat-pin", hidden: true });
  function pin(id: number | null, quiet = false): void {
    setPinned(f.id, id);
    pinned = id;
    void drawPin();
    if (!quiet) toast(id ? "Pinned to the top of this chat" : "Unpinned");
  }
  let pinAsk = 0;
  async function drawPin(): Promise<void> {
    const n = ++pinAsk;
    const id = pinned;
    if (!id || !searchBar.hidden) {
      pinBar.hidden = true;
      return;
    }
    const m = msgs.find(x => x.id === id) ?? (await social.message(id).catch(() => undefined));
    if (n !== pinAsk) return;
    if (m === null || (m && !visible(m))) {
      // (it isn't there any more)
      setPinned(f.id, null);
      pinned = null;
      pinBar.hidden = true;
      return;
    }
    if (!m) return;
    const wasHidden = pinBar.hidden;
    pinBar.replaceChildren(
      h("button", { type: "button", class: "cp-go", "data-sfx": "nav", title: "Go to the pinned message", onclick: () => void jumpTo(id) },
        icon("pin", 16), h("span", { class: "cp-text" }, h("b", null, `Pinned · ${nameOf(m)}`), h("span", null, snippet(m)))),
      h("button", { type: "button", class: "icon-btn cp-x", "aria-label": "Unpin", title: "Unpin", "data-sfx": "", onclick: () => pin(null) }, icon("x", 16)));
    pinBar.hidden = false;
    if (wasHidden) once(pinBar, "pop-in");
  }

  /** Go to a message (loading earlier ones until it's there) and make it glow. */
  async function jumpTo(id: number): Promise<void> {
    for (let n = 0; !bubbles.has(id) && more && n < 20; n++) await older();
    const b = bubbles.get(id);
    if (!b) {
      toast("That message isn't in this chat any more");
      return;
    }
    b.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    once(b, "flash");
  }

  // ——— search this chat ———
  const sInput = h("input", { type: "search", class: "cs-input", placeholder: `Search your chat with ${f.display_name}`, "aria-label": "Search this chat", enterkeyhint: "search", autocomplete: "off", maxlength: "100" });
  const searchBar = h("div", { class: "chat-search", hidden: true },
    icon("search", 18), sInput,
    h("button", { type: "button", class: "icon-btn cs-close", "aria-label": "Close search", title: "Close search", "data-sfx": "back", onclick: () => closeSearch() }, icon("x", 18)));
  const sResults = h("div", { class: "chat-results", hidden: true, "aria-live": "polite" });
  let sTimer = 0, sAsk = 0;
  function openSearch(): void {
    setMode(null);
    searchBar.hidden = false;
    pinBar.hidden = true;
    once(searchBar, "pop-in");
    sInput.focus();
  }
  function closeSearch(): void {
    searchBar.hidden = true;
    sResults.hidden = true;
    sInput.value = "";
    sAsk++;
    void drawPin();
  }
  const marked = (body: string, q: string): Child[] => {
    const i = body.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return [body.slice(0, 120)];
    const from = Math.max(0, i - 40);
    return [from ? `…${body.slice(from, i)}` : body.slice(0, i), h("mark", null, body.slice(i, i + q.length)), body.slice(i + q.length, i + q.length + 80)];
  };
  async function runSearch(): Promise<void> {
    const q = sInput.value.trim();
    const n = ++sAsk;
    if (q.length < 2) {
      sResults.hidden = true;
      return;
    }
    sResults.style.top = `${searchBar.offsetTop + searchBar.offsetHeight}px`;
    sResults.hidden = false;
    if (!sResults.querySelector(".cr-row")) sResults.replaceChildren(h("p", { class: "cr-hint" }, "Looking…"));
    const got = await social.searchConversation(f.id, q).catch(e => { sResults.replaceChildren(h("p", { class: "cr-hint bad" }, (e as Error).message)); return null; });
    if (n !== sAsk || !got) return;
    const found = got.filter(m => visible(m) && !special(m.body));
    sResults.replaceChildren(...(found.length
      ? [h("p", { class: "cr-hint" }, `${found.length === 30 ? "The latest 30" : found.length} ${found.length === 1 ? "message" : "messages"}`),
        ...found.map(m => h("button", {
          type: "button", class: "cr-row", "data-sfx": "nav", "data-pad-row": "",
          onclick: () => { closeSearch(); void jumpTo(m.id); },
        }, h("span", { class: "cr-top" }, h("b", null, nameOf(m)), h("time", { datetime: m.created_at }, longTime(m.created_at))), h("span", { class: "cr-body" }, marked(m.body, q))))]
      : [h("p", { class: "cr-hint" }, `Nothing with "${q}" in it.`)]));
  }
  sInput.addEventListener("input", () => { window.clearTimeout(sTimer); sTimer = window.setTimeout(() => void runSearch(), 250); });
  sInput.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); window.clearTimeout(sTimer); void runSearch(); } });

  // ——— the little menus: a message's options, and the chat's ———
  let menu: { key: string; close(): void } | null = null;
  function closeMenu(): void {
    menu?.close();
  }
  function showMenu(key: string, parts: Child[], anchor: Element, side: "start" | "end", focus: boolean): void {
    if (menu?.key === key) return;
    closeMenu();
    const box = h("div", { class: "pop-menu", role: "menu" }, parts);
    el.append(box);
    const host = el.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    const w = box.offsetWidth, ht = box.offsetHeight;
    const x = Math.min(Math.max(8, side === "end" ? a.right - host.left - w : a.left - host.left), host.width - w - 8);
    let y = a.bottom - host.top + 6;
    if (y + ht > host.height - 8) y = Math.max(8, a.top - host.top - ht - 6);
    box.style.left = `${Math.max(8, x)}px`;
    box.style.top = `${y}px`;
    box.style.transformOrigin = `${side === "end" ? "100%" : "0"} ${y < a.top - host.top ? "100%" : "0"}`;
    once(box, "pop-in");
    const row = anchor.closest(".bubble");
    row?.classList.add("menu-open");
    const outside = (e: PointerEvent) => { if (!box.contains(e.target as Node) && !anchor.contains(e.target as Node)) close(); };
    const onScroll = () => close();
    const close = () => {
      box.remove();
      document.removeEventListener("pointerdown", outside, true);
      log.removeEventListener("scroll", onScroll);
      el.querySelector(".bubble.menu-open")?.classList.remove("menu-open");
      if (menu?.key === key) menu = null;
      if (focus && el.contains(anchor)) (anchor as HTMLElement).focus?.();
    };
    window.setTimeout(() => document.addEventListener("pointerdown", outside, true));
    log.addEventListener("scroll", onScroll, { passive: true });
    box.addEventListener("keydown", e => {
      const items = [...box.querySelectorAll<HTMLElement>("button")];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      items[(i + step + items.length) % items.length]?.focus();
    });
    menu = { key, close };
    if (focus) box.querySelector<HTMLElement>("button")?.focus();
  }
  const item = (ic: string, label: string, run: () => void, cls = "") =>
    h("button", { type: "button", class: `pm-item${cls}`, role: "menuitem", "data-sfx": "", onclick: () => { closeMenu(); run(); } }, icon(ic, 18), h("span", null, label));

  function openMsgMenu(id: number, anchor: HTMLElement, focus: boolean): void {
    const m = msgs.find(x => x.id === id);
    if (!m || id < 0) return;
    const mine = m.sender === me, gone = !!m.deleted_at, invite = !gone && special(m.body), can = opts();
    const yours = m.reactions?.[me ?? ""];
    const parts: Child[] = [];
    if (can && !gone) {
      parts.push(h("div", { class: "pm-reacts", role: "group", "aria-label": "React" }, REACTIONS.map(e => h("button", {
        type: "button", class: `pm-react${yours === e ? " on" : ""}`, "aria-label": yours === e ? `Take away your ${e}` : `React with ${e}`, "aria-pressed": String(yours === e), "data-sfx": "",
        onclick: () => { closeMenu(); toggleReact(id, e); },
      }, e))));
      parts.push(item("reply", "Reply", () => setMode({ kind: "reply", m })));
    }
    if (!gone && !invite) parts.push(item("copy", "Copy text", () => copy(m.body)));
    if (!gone) parts.push(item("pin", pinned === id ? "Unpin" : "Pin to the top", () => pin(pinned === id ? null : id)));
    if (can && mine && !gone && !invite) parts.push(item("edit", "Edit", () => setMode({ kind: "edit", m })));
    parts.push(item("eyeOff", "Remove for me", () => removeForMe(id)));
    if (can && mine && !gone) parts.push(item("trash", "Delete for everyone", () => confirmDelete(id), " danger"));
    parts.push(h("p", { class: "pm-info" },
      h("span", null, `Sent ${longTime(m.created_at)}`),
      mine && m.read_at && h("span", null, `Seen ${longTime(m.read_at)}`),
      m.edited_at && h("span", null, `Edited ${longTime(m.edited_at)}`),
      m.deleted_at && h("span", null, `Deleted ${longTime(m.deleted_at)}`)));
    showMenu(`m${id}`, parts, anchor, mine ? "end" : "start", focus);
  }

  function openChatMenu(anchor: HTMLElement, focus: boolean): void {
    const muted = isMuted(f.id);
    showMenu("chat", [
      item("search", "Search this chat", openSearch),
      item("user", "See their profile", () => navigate(`players/${encodeURIComponent(f.username)}`)),
      pinned && item("pin", "Go to the pinned message", () => void jumpTo(pinned!)),
      item("star", isFavourite(f.id) ? "Remove from favourites" : "Add to favourites", () => {
        const on = !isFavourite(f.id);
        setFavourite(f.id, on);
        toast(on ? `${f.display_name} is at the top of your friends now` : `${f.display_name} is back with everyone else`);
      }),
      item(muted ? "bell" : "bellOff", muted ? "Unmute" : "Mute notifications", () => {
        setMuted(f.id, !muted);
        muteMark.hidden = muted;
        if (!muted) once(muteMark, "pop-in");
        toast(muted ? `You'll hear from ${f.display_name} again` : `Muted: ${f.display_name}'s messages won't pop up or make a sound`);
      }),
      item("copy", `Copy @${f.username}`, () => copy(`@${f.username}`, `Copied @${f.username}`)),
      item("eraser", "Clear chat for me", confirmClear),
      item("trash", "Remove friend", () => confirmRemove(f), " danger"),
    ], anchor, "end", focus);
  }

  function confirmClear(): void {
    const d = new Dialog("Clear this chat?", "confirm");
    d.set(
      h("h2", null, "Clear this chat?"),
      h("p", null, `Every message so far goes from your chat, on all your devices. ${f.display_name} still has theirs, and new messages show as usual.`),
      h("div", { class: "dialog-actions" },
        h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Keep"),
        h("button", {
          class: "btn btn-danger", type: "button",
          onclick: () => {
            d.close();
            clearChat(f.id);
            cleared = clearedAt(f.id);
            msgs = [];
            more = false;
            pinned = null;
            setMode(null);
            void drawPin();
            rebuild(false);
            toast("Chat cleared for you", "good");
          },
        }, icon("eraser", 18), "Clear chat")),
    );
    d.open();
  }

  el.append(head, searchBar, pinBar, log, sResults, jump, tray, banner, form);
  // (on a phone the chat covers the tabs, the party's among them: it comes up here instead)
  const partyHere = h("span", { class: "chat-partyslot" });
  head.lastElementChild!.before(partyHere);
  letGoParty = holdParty(partyHere);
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
    canJoin && accountUnlocks(),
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
    h("div", { class: "fl-body" }, ghostRows(5, { className: "fl-ghost" })));
  // (with a lot of friends: a box to find one by name)
  const findIn = h("input", { class: "field fl-find-in", type: "search", placeholder: "Find a friend", "aria-label": "Find a friend", autocomplete: "off", spellcheck: "false" });
  const find = h("div", { class: "fl-find", hidden: true }, icon("search", 16), findIn);
  const applyFind = () => {
    const q = find.hidden ? "" : findIn.value.trim().toLowerCase().replace(/^@/, "");
    const body = blade.querySelector(".fl-body");
    if (!body) return;
    let shown = 0;
    for (const a of body.querySelectorAll<HTMLElement>(".fl-friend")) {
      const hit = !q || a.dataset.user!.includes(q) || (a.dataset.name ?? "").includes(q);
      a.hidden = !hit;
      if (hit) shown++;
    }
    body.querySelector(".fl-nomatch")?.remove();
    if (q && !shown) body.querySelector(".fl-friend")?.before(h("p", { class: "fl-nomatch" }, `No friend called “${findIn.value.trim()}”`));
  };
  findIn.addEventListener("input", applyFind);
  findIn.addEventListener("keydown", e => {
    if (e.key === "Escape" && findIn.value) { e.stopPropagation(); findIn.value = ""; applyFind(); }
    if (e.key === "Enter") { e.preventDefault(); blade.querySelector<HTMLElement>(".fl-friend:not([hidden])")?.click(); }
  });
  blade.querySelector(".card-title")!.after(find);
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
      if (!none) {
        // (drawn again only when who's on, or what they're in, changes)
        const key = JSON.stringify([s.friends.map(f => [f.id, f.display_name, f.pic, f.online, f.online ? f.playing : f.lastSeen]), party.state.status, party.state.members.length]);
        return showSide(`now:${key}`, () => friendsNow(s, ctx.prefs));
      }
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
      showSide("loading", () => h("div", { class: "card chat-blade chat-empty" }, ghostRows(6, { className: "chat-ghost" })));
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
      const key = JSON.stringify([s.friends.map(f => [f.link, f.display_name, f.pic, statusLine(f), s.unread[f.id] ?? 0, isFavourite(f.id), isMuted(f.id)]), s.incoming.map(f => f.link), s.outgoing.map(f => [f.link, timeAgo(Date.parse(f.since))])]);
      if (key !== lastList) {
        lastList = key;
        // Drawn again as things change: keep the controller's (or keyboard's) place in the list.
        const old = blade.querySelector(".fl-body")!;
        const at = old.contains(document.activeElement) ? focusIndex(old) : -1;
        const fresh = friendsBlade(s, chosen, mem);
        old.replaceWith(fresh);
        if (at >= 0) focusAt(fresh, Math.min(at, fresh.querySelectorAll("a, button").length - 1));
        find.hidden = s.friends.length < 7;
        applyFind();
        blade.querySelector(".card-title")!.replaceChildren(icon("users", 20), "Friends", ...(s.friends.length ? [h("span", { class: "fl-total" }, String(s.friends.length))] : []));
      }
    } else if (s.status === "missing" || s.status === "error") {
      lastList = "";
      blade.querySelector(".fl-body")!.replaceChildren(h("div", { class: "fl-empty" }, icon("users", 30), h("b", null, s.status === "missing" ? "Not ready yet" : "Can't load friends"),
        s.status === "error" && h("button", { class: "btn btn-sm", type: "button", "data-sfx": "pick", onclick: () => void social.refresh() }, icon("refresh", 16), "Try again")));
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

  // (a message in or out: "Recent chats" reads again next time)
  const stopKeep0 = social.onMessage(() => kept.delete("chats"));
  // (a friend made a favourite, or muted, here or on another device: the list again)
  const onPrefs = () => { if (page.isConnected && social.state.status === "ready") draw(social.state); };
  window.addEventListener(CHAT_PREFS_EVENT, onPrefs);
  const stopKeep = () => { stopKeep0(); window.removeEventListener(CHAT_PREFS_EVENT, onPrefs); };
  // Follow changes while this page is shown; stop once it's gone.
  const unsub = social.subscribe(s => {
    if (mounted && !page.isConnected) {
      unsub();
      stopKeep();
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
