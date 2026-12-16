import {
  CHAT_PREFS_EVENT, PARTY_MAX, account, accountsEnabled, isFavourite, isMuted, party, social, timeAgo,
  type Friend, type Player, type SocialState,
} from "@joanagame/shared";
import { forumsEnabled, latestThreads, type ForumAuthor } from "@joanagame/shared/forums";
import { gameById } from "../catalog/catalog";
import type { Prefs } from "../app/prefs";
import { link, navigate } from "../app/router";
import { openAuth } from "../components/authDialog";
import { Dialog } from "../components/dialog";
import { h, type Child } from "../components/dom";
import { focusAt, focusIndex } from "../components/gamepad";
import { icon } from "../components/icons";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { ghostRows } from "../components/ghost";
import { accountUnlocks, bg, empty, playLink, type RoutedPage, type View } from "./parts";
import { friendsOnForums } from "./forums";
import { act, forget, keep, messageLine, once, pic, profileLink, statusLine, wait } from "./chatBits";
import { chatBlade, friendTarget, groupTarget } from "./chat";
import { confirmLeave, groupsList, inviteCard, openGroupInfo, openNewGroup } from "./groupChat";
import { groups } from "@joanagame/shared/groups";
import { typing } from "@joanagame/shared/typing";

export { act, profileLink, statusLine };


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
        href: link(`social/${encodeURIComponent(f.username)}`), "data-sfx": "nav", "data-user": f.username.toLowerCase(), "data-name": f.display_name.toLowerCase(), "data-id": f.id,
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
  const newGroup = h("button", { class: "btn btn-lg social-add social-group", type: "button", onclick: () => openNewGroup(), hidden: true }, icon("users", 22), h("span", null, "New group"));
  const page: RoutedPage = h("div", { class: "page social-page", dataset: { section: "social" } },
    h("header", { class: "page-head" }, h("div", null, h("h1", null, "Social"), sub), signedIn && h("div", { class: "social-head-acts" }, newGroup, add)));
  if (!signedIn) {
    page.append(signedOut());
    return page;
  }

  /** what's open beside the list: a friend's username, or "g/<group id>" */
  const pick = (parts: string[]) => (parts[1] === "g" && parts[2] ? `g/${parts[2]}` : parts[1]);
  let chosen = pick(ctx.route.parts);
  const chosenGroup = () => (chosen?.startsWith("g/") ? chosen.slice(2) : null);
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
  // Groups at the top of the list (drawn on their own: they change apart from friends).
  // (at the top of the list, inside it: one scroll for both)
  const groupSlot = h("div", { class: "fl-groups-slot" });
  blade.querySelector(".fl-body")!.prepend(groupSlot);
  let lastGroups = "";
  const drawGroups = () => {
    const s = groups.state;
    newGroup.hidden = s.status === "missing" || s.status === "off";
    const key = JSON.stringify([s.status, chosenGroup(), s.groups.map(g => [g.id, g.name, g.pic, g.image, g.unread, g.lastAt, g.last?.body, isMuted(`g:${g.id}`)]), s.invites.map(g => g.id)]);
    if (key === lastGroups) return;
    lastGroups = key;
    const list = groupsList(chosenGroup());
    groupSlot.replaceChildren(...(list ? [list] : []));
  };
  /** "typing…" in place of a friend's status, on their row */
  const markTyping = () => {
    for (const a of blade.querySelectorAll<HTMLElement>(".fl-friend[data-id]")) {
      const on = typing.isTyping(a.dataset.id!);
      if (on === a.classList.contains("is-typing")) continue;
      const small = a.querySelector<HTMLElement>(".fl-who small");
      if (!small) continue;
      if (on) {
        a.dataset.status = small.textContent ?? "";
        small.replaceChildren(h("span", { class: "fl-typing-dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), "typing…");
      } else small.textContent = a.dataset.status ?? "";
      a.classList.toggle("is-typing", on);
    }
  };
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
    const gid = chosenGroup();
    if (gid) {
      const gs = groups.state;
      const g = gs.groups.find(x => x.id === gid);
      if (g) {
        if (chat && chatFor === `g:${g.id}`) return chat.group(g);
        chat?.stop();
        chat = chatBlade(groupTarget(g, { info: () => openGroupInfo(g.id), leave: () => confirmLeave(groups.group(g.id) ?? g) }), chats++ === 0 && !sideKey, ctx.prefs);
        chatFor = `g:${g.id}`;
        sideKey = `chat:g:${g.id}`;
        side.replaceChildren(chat.el);
        return;
      }
      chat?.stop();
      chat = null;
      chatFor = "";
      const inv = gs.invites.find(x => x.id === gid);
      if (inv) return showSide(`invite:${gid}`, () => inviteCard(inv));
      if (gs.status === "ready" || gs.status === "missing") {
        return showSide(`nogroup:${gid}`, () => h("div", { class: "card chat-blade chat-empty" }, empty("users", "This group isn't here", "You may have left it, or been taken out of it.", h("a", { class: "btn btn-sm", href: link("social") }, "Back to your chats"))));
      }
      return showSide("loading", () => h("div", { class: "card chat-blade chat-empty" }, ghostRows(6, { className: "chat-ghost" })));
    }
    const f = chosen ? s.friends.find(x => x.username.toLowerCase() === chosen!.toLowerCase()) : undefined;
    if (f) {
      if (chat && chatFor === f.id) return chat.status(f);
      chat?.stop();
      chat = chatBlade(friendTarget(f), chats++ === 0 && !sideKey, ctx.prefs);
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
        fresh.prepend(groupSlot);
        if (at >= 0) focusAt(fresh, Math.min(at, fresh.querySelectorAll("a, button").length - 1));
        find.hidden = s.friends.length < 7;
        applyFind();
        markTyping();
        blade.querySelector(".card-title")!.replaceChildren(icon("users", 20), "Friends", ...(s.friends.length ? [h("span", { class: "fl-total" }, String(s.friends.length))] : []));
      }
    } else if (s.status === "missing" || s.status === "error") {
      lastList = "";
      blade.querySelector(".fl-body")!.replaceChildren(h("div", { class: "fl-empty" }, icon("users", 30), h("b", null, s.status === "missing" ? "Not ready yet" : "Can't load friends"),
        s.status === "error" && h("button", { class: "btn btn-sm", type: "button", "data-sfx": "pick", onclick: () => void social.refresh() }, icon("refresh", 16), "Try again")));
      blade.querySelector(".fl-body")!.prepend(groupSlot);
    }
    drawSide(s);
  };

  // Another friend (or back to the list): the list stays, only the chat beside it changes.
  page.reroute = route => {
    if ((route.parts[0] ?? "") !== "social") return false;
    const next = pick(route.parts);
    if (next?.toLowerCase() === chosen?.toLowerCase()) return true;
    const phone = matchMedia("(max-width: 760px)").matches;
    chosen = next;
    wrap.classList.toggle("has-chat", !!chosen);
    for (const a of blade.querySelectorAll<HTMLElement>(".fl-friend")) {
      if (a.dataset.user === chosen?.toLowerCase()) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
    drawGroups();
    drawSide(social.state);
    if (phone) {
      // On a phone the list and the chat are two screens: slide between them.
      window.scrollTo(0, 0);
      once(chosen ? side : blade, chosen ? "slide-in" : "slide-back");
    }
    return true;
  };

  // (a message in or out: "Recent chats" reads again next time)
  const stopKeep0 = social.onMessage(() => forget("chats"));
  // (a friend made a favourite, or muted, here or on another device: the list again)
  const onPrefs = () => { if (page.isConnected && social.state.status === "ready") { draw(social.state); drawGroups(); } };
  window.addEventListener(CHAT_PREFS_EVENT, onPrefs);
  // Groups: the list at the top, and a group's chat beside it.
  const stopGroups = groups.subscribe(() => {
    if (!page.isConnected) return;
    drawGroups();
    if (chosenGroup()) drawSide(social.state);
  });
  const stopTyping = typing.subscribe(() => { if (page.isConnected) markTyping(); });
  const stopKeep = () => { stopKeep0(); stopGroups(); stopTyping(); window.removeEventListener(CHAT_PREFS_EVENT, onPrefs); };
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
  void groups.refresh();
  return page;
};
