import {
  MESSAGE_MAX, PARTY_MAX, REACTIONS, account, avatarInfo, clearChat, clearedAt, hiddenMessages, hideMessage,
  forumShare, forumShareBody, inviteBody, inviteGame, inviteJoin, isFavourite, isMuted, myAvatar, party, partyInvite, pinnedMessage, setFavourite, setMuted, setPinned, social, timeAgo,
  type Friend, type Message, type Player,
} from "@joanagame/shared";
import { groupEvent, groupEventPeople, groups, type Group, type GroupMember } from "@joanagame/shared/groups";
import { typing, typingText, type GroupTyping } from "@joanagame/shared/typing";
import { followedThreads, forumsEnabled, latestThreads, type Thread } from "@joanagame/shared/forums";
import { GAMES, gameById } from "../catalog/catalog";
import type { Prefs } from "../app/prefs";
import { link, navigate } from "../app/router";
import { Dialog } from "../components/dialog";
import { h, type Child } from "../components/dom";
import { icon } from "../components/icons";
import { holdParty } from "../components/partySlot";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { reducedMotion } from "../components/motion";
import { ghostRows } from "../components/ghost";
import { bg, playLink } from "./parts";
import {
  EMOJI, act, clock, dayLabel, fitToScreen, fullWhileTyping, groupPic, keep, keepKeyboard, linkified, listNames, messageLine, once, pic, profileLink,
  sameGroup, statusLine, wait,
} from "./chatBits";
import { confirmRemove } from "./social";

/**
 * A chat: with a friend, or in a group. The blade below draws either; what differs (where the
 * messages come from, whose names and pictures are whose, who has read what) comes from its target.
 */
export interface ChatTarget {
  kind: "friend" | "group";
  /** the friend's id, or the group's */
  id: string;
  /** where your own choices about the chat are kept (muted, cleared, pinned) */
  key: string;
  friend: Friend | null;
  group: Group | null;
  /** a player's name ("You" for you) */
  nameOf(id: string): string;
  /** a player's avatar picture */
  picOf(id: string): number;
  load(before?: string): Promise<Message[]>;
  message(id: number): Promise<Message | null>;
  search(q: string): Promise<Message[]>;
  send(text: string, replyTo: number | null): Promise<Message>;
  edit(id: number, text: string): Promise<void>;
  del(id: number): Promise<void>;
  react(id: number, emoji: string): Promise<void>;
  /** you've read everything */
  markRead(): void;
  /** replying, editing, deleting and reacting are there */
  options(): boolean;
  /** a message is in this chat */
  about(m: Message): boolean;
  /** a message you hadn't read when the chat opened */
  isNew(m: Message): boolean;
  onMessage(fn: (m: Message) => void): () => void;
  onChange(fn: (m: Message) => void): () => void;
  /** someone read the chat (who, and up to when) */
  onRead(fn: (who: string, at: string | null) => void): () => void;
  // groups:
  members?(): Promise<GroupMember[]>;
  /** learn the names of these players (for lines about people who've left) */
  know?(ids: string[]): Promise<unknown>;
  /** hear when the group's name or picture changes */
  watch?(fn: (g: Group) => void): () => void;
  /** open the group's info */
  info?(): void;
  /** leave the group (after asking) */
  leave?(): void;
}

export interface ChatBlade {
  el: HTMLElement;
  /** the friend changed (picture, name, online, playing) */
  status(f: Friend): void;
  /** the group changed (name, picture) */
  group(g: Group): void;
  stop(): void;
}

const meNow = () => (account.state.status === "signed-in" ? account.state.userId : null);

/** A chat with a friend. */
export function friendTarget(f: Friend): ChatTarget {
  const me = meNow();
  const now = () => social.state.friends.find(x => x.id === f.id) ?? f;
  const about = (m: Message) => (m.sender === f.id && m.recipient === me) || (m.sender === me && m.recipient === f.id);
  return {
    kind: "friend", id: f.id, key: f.id, friend: f, group: null,
    nameOf: id => (id === me ? "You" : now().display_name),
    picOf: id => (id === me ? myAvatar() : now().pic),
    load: before => social.conversation(f.id, before),
    message: id => social.message(id),
    search: q => social.searchConversation(f.id, q),
    send: (text, replyTo) => social.send(f.id, text, replyTo),
    edit: (id, text) => social.editMessage(id, text),
    del: id => social.deleteMessage(id),
    react: (id, e) => social.react(id, e),
    markRead: () => void social.markRead(f.id),
    options: () => social.chatOptions === true,
    about,
    isNew: m => m.sender === f.id && !m.read_at,
    onMessage: fn => social.onMessage(fn),
    onChange: fn => social.onChange(m => { if (about(m)) fn(m); }),
    onRead: fn => social.onRead(m => { if (m.recipient === f.id) fn(f.id, m.read_at); }),
  };
}

/** A group's chat. `hooks`: its info, and leaving it (the page around the chat does both). */
export function groupTarget(g: Group, hooks: { info(): void; leave(): void }): ChatTarget {
  const me = meNow();
  const people = new Map<string, Player>();
  const who = (id: string): Player | undefined => people.get(id) ?? social.state.friends.find(f => f.id === id);
  /** when you'd last read it, as it opened (the "New" line goes there) */
  let readAt: string | null | undefined;
  let last = g;
  return {
    kind: "group", id: g.id, key: `g:${g.id}`, friend: null, group: g,
    nameOf: id => (id === me ? "You" : who(id)?.display_name ?? "Someone"),
    picOf: id => (id === me ? myAvatar() : who(id)?.pic ?? 1),
    load: before => groups.conversation(g.id, before),
    message: id => groups.message(id),
    search: q => groups.search(g.id, q),
    send: (text, replyTo) => groups.send(g.id, text, replyTo),
    edit: (id, text) => groups.editMessage(id, text),
    del: id => groups.deleteMessage(id),
    react: (id, e) => groups.react(id, e),
    markRead: () => void groups.markRead(g.id),
    options: () => true,
    about: m => m.recipient === g.id,
    isNew: m => m.kind !== "event" && m.sender !== me && !!readAt && Date.parse(m.created_at) > Date.parse(readAt),
    onMessage: fn => groups.onMessage(m => { if (m.recipient === g.id) fn(m); }),
    onChange: fn => groups.onChange(m => { if (m.recipient === g.id) fn(m); }),
    onRead: fn => groups.onMember((id, row) => { if (id === g.id) fn(row.user_id, row.read_at); }),
    members: async () => {
      const list = await groups.members(g.id);
      for (const p of list) people.set(p.id, p);
      if (readAt === undefined) readAt = list.find(p => p.id === me)?.readAt ?? null;
      return list;
    },
    know: async ids => {
      const got = await groups.people(ids.filter(id => id && !people.has(id)));
      for (const [id, p] of got) people.set(id, p);
    },
    watch: fn => groups.subscribe(s => {
      const now = s.groups.find(x => x.id === g.id);
      if (now && now !== last) {
        last = now;
        fn(now);
      }
    }),
    info: hooks.info,
    leave: hooks.leave,
  };
}

/**
 * One conversation: its messages, and a box to write in. Messages are added one at a time, so
 * only the new one animates (yours rises from the box you wrote it in, theirs pops in beside their
 * picture); nothing already there moves or plays again. `cascade`: the latest messages come in
 * one after another as it opens (only the first chat on arriving at the page).
 */
export function chatBlade(t: ChatTarget, cascade: boolean, prefs: Prefs): ChatBlade {
  let f = t.friend;
  let grp = t.group;
  /** the friend's name, or the group's */
  const title = () => (grp ? grp.name : f!.display_name);
  /** who an invite goes to: the friend, or "the group" */
  const them = () => (grp ? "the group" : f!.display_name);
  const el = h("section", { class: `chat-blade card${cascade ? "" : " swap"}${grp ? " group-chat" : ""}`, "aria-label": grp ? `Group chat: ${grp.name}` : `Chat with ${title()}` });
  const log = h("div", { class: "chat-log", tabindex: "0", "data-pad-scroll": "", "aria-label": `Messages in ${grp ? grp.name : `your chat with ${title()}`}`, role: "log" });
  const status = h("small", { class: "chat-status" });
  const head = h("header", { class: "chat-head" });
  const input = h("textarea", { class: "chat-input", rows: "1", placeholder: `Message ${title()}`, "aria-label": `Message ${title()}`, maxlength: String(MESSAGE_MAX), autocomplete: "off", autocapitalize: "sentences", enterkeyhint: "send", spellcheck: "true" });
  const send = h("button", { class: "btn btn-accent chat-send", type: "submit", "aria-label": "Send" }, icon("send", 20), h("span", { class: "hide-narrow" }, "Send"));
  /** The box grows with what you write, up to five lines or so (then it scrolls). */
  const grow = () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight + 2, 132)}px`;
  };
  const setText = (v: string) => {
    input.value = v;
    grow();
  };
  /** "…is typing", under the last message (always the log's last child) */
  const typingRow = h("div", { class: "chat-typing", hidden: true, role: "status" });
  /** Something new at the end of the log (before "…is typing"). */
  const put = (node: Node) => {
    if (typingRow.parentNode === log) log.insertBefore(node, typingRow);
    else log.append(node);
  };
  /** the picture by the name: a friend's links to their profile; a group's opens its info */
  const headPic = grp
    ? h("button", { type: "button", class: "chat-pic", "data-sfx": "", "aria-label": `About ${grp.name}`, title: "Group info", onclick: () => t.info?.() }, groupPic(grp, 64))
    : h("a", { class: "chat-pic", href: profileLink(f!.username), "data-sfx": "nav", "aria-label": `${f!.display_name}'s profile`, title: "See their profile" }, pic(f!.pic, 64, f!.online));
  /** "Play too", while they're in a game */
  const joinSlot = h("span", { class: "chat-join" });
  let joinFor = "";
  /** "Party": a voice call with them (it starts one if you're not in one, and sends them a card to join) */
  const partyBtn = h("button", {
    class: "btn btn-sm btn-ghost chat-party", type: "button", title: "Talk by voice: invite them to a party", "aria-label": `Invite ${title()} to a voice party`, "data-sfx": "",
    hidden: !!grp || party.state.status === "off",
    onclick: () => {
      if (!f) return;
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
  let wasOnline = !!f?.online;
  let shownStatus = "";
  /** who's typing to you here (their ids) */
  let typers: string[] = [];

  const nameText = h("span", null, title());
  const muteMark = h("span", { class: "chat-muted", title: grp ? "Muted: messages here don't pop up" : "Muted: their messages don't pop up", hidden: !isMuted(t.key) }, icon("bellOff", 16));
  const who = h("b", null, nameText, muteMark);
  const tag = h("span", { class: "chat-tag" }, f ? `@${f.username}` : "");
  /** The line under the name: what they're doing (a group: who's in it), or who's typing. */
  const drawStatus = () => {
    const typingNow = typers.length > 0;
    const text = typingNow
      ? (grp ? `${typingText(typers.map(id => t.nameOf(id)))}…` : "typing…")
      : grp ? membersLine() : statusLine(f!);
    status.classList.toggle("typing-now", typingNow);
    if (text === shownStatus) return;
    if (shownStatus && !typingNow && !status.classList.contains("was-typing")) once(status, "changed");
    status.classList.toggle("was-typing", typingNow);
    status.textContent = shownStatus = text;
  };
  /** "You, Ruby, Leo and 2 others" (a group's members) */
  const membersLine = () => {
    const joined = members.filter(m => m.joined);
    if (!joined.length) return grp ? `${grp.members} ${grp.members === 1 ? "member" : "members"}` : "";
    const names = [...joined.filter(m => m.id === me).map(() => "You"), ...joined.filter(m => m.id !== me).map(m => m.display_name)];
    return names.length <= 4 ? listNames(names) : `${names.slice(0, 3).join(", ")} and ${names.length - 3} others`;
  };
  /** A friend's new picture, name or status (live). */
  const setHead = (fr: Friend) => {
    if (!f) return;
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
    drawStatus();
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
  /** A group's new name or picture (live). */
  const setGroup = (g: Group) => {
    if (!grp) return;
    const was = grp;
    grp = g;
    if (g.name !== was.name) {
      nameText.textContent = g.name;
      input.placeholder = `Message ${g.name}`;
      el.setAttribute("aria-label", `Group chat: ${g.name}`);
      once(nameText, "pop-in");
    }
    if (g.pic !== was.pic || g.image !== was.image) {
      headPic.replaceChildren(groupPic(g, 64));
      once(headPic, "came-online");
    }
    drawStatus();
  };
  /** the group's members (read as the chat opens, and again when someone comes or goes) */
  let members: GroupMember[] = [];
  head.append(
    h("a", { class: "icon-btn chat-back", href: link("social"), "aria-label": grp ? "Back to your chats" : "Back to friends", "data-sfx": "back" }, icon("chevronLeft", 22)),
    headPic,
    h("span", { class: "chat-who" }, who, tag, status),
    joinSlot,
    partyBtn,
    grp
      ? h("button", { class: "btn btn-sm btn-ghost chat-profile", type: "button", "data-sfx": "", title: "Group info", "aria-label": "Group info", onclick: () => t.info?.() },
        icon("users", 16), h("span", { class: "hide-narrow" }, "Info"))
      : h("a", { class: "btn btn-sm btn-ghost chat-profile", href: profileLink(f!.username), "data-sfx": "nav", title: "See their profile", "aria-label": `${f!.display_name}'s profile` },
        icon("user", 16), h("span", { class: "hide-narrow" }, "Profile")),
    h("button", {
      class: "btn btn-sm btn-ghost chat-menu", type: "button", title: "Chat options", "aria-label": "Chat options", "aria-haspopup": "menu", "data-sfx": "",
      onclick: (e: MouseEvent) => openChatMenu(e.currentTarget as HTMLElement, e.detail === 0),
    }, icon("more", 18)));
  if (f) setHead(f);
  else drawStatus();

  // ——— your own choices about this chat (kept with your settings: packages/shared/src/chatPrefs.ts) ———
  /** the chat options are in the site's database (edit, delete, reply, react: 0006_chat_options.sql) */
  const opts = () => t.options();
  const hiddenIds = hiddenMessages();
  /** (a group's messages are kept apart from friends' in "removed for me": they're numbered on their own) */
  const hideId = (id: number) => (grp ? -id : id);
  let cleared = clearedAt(t.key);
  /** not removed for you, and not from before you cleared the chat */
  const visible = (m: Message) => !hiddenIds.has(hideId(m.id)) && (!cleared || Date.parse(m.created_at) > Date.parse(cleared));
  let pinned = pinnedMessage(t.key);
  const nameOf = (m: Message) => (m.sender === me ? "You" : t.nameOf(m.sender));
  /** a message in a line: for quotes, the pinned bar and search */
  const snippet = messageLine;
  /** an invite card, not words: no copying, editing or searching it */
  const special = (body: string) => !!inviteGame(body) || !!partyInvite(body) || !!forumShare(body);

  // ——— party invites: a card that says whether you can still join ———
  /** each party's members (null: it has ended), asked once per chat */
  const parties = new Map<string, Promise<string[] | null>>();
  const partyCard = (id: string, mine: boolean, from: string): HTMLElement => {
    const note = h("small", { class: "bp-note" });
    const join = h("button", { type: "button", class: "btn btn-sm btn-accent bp-join", "data-sfx": "" }, icon("headphones", 16), h("span", null, "Join party"));
    const card = h("span", { class: "bubble-text bubble-party", dataset: { party: id } },
      h("span", { class: "bp-icon", "aria-hidden": "true" }, icon("headphones", 26)),
      h("span", { class: "bp-body" },
        h("small", null, mine ? `You invited ${grp ? "the group" : "them"} to your party` : `${t.nameOf(from)} invited you to a party`),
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
    partyBtn.hidden = !!grp || s.status === "off";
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
      const names = listNames(who.map(w => (w === me ? "You" : t.nameOf(w))));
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
      ? partyCard(partyId, mine, m.sender)
      : shared
      // (a thread from the forums: what it's called, and a way there)
      ? h("span", { class: "bubble-text bubble-game bubble-forum" },
        h("span", { class: "bf-ic", "aria-hidden": "true" }, icon("forum", 22)),
        h("span", { class: "bg-body" },
          h("small", null, mine ? "You shared a thread" : `${t.nameOf(m.sender)} shared a thread`),
          h("b", null, shared.title),
          h("a", { class: "btn btn-sm btn-accent bg-play", href: link(`forums/t/${shared.thread}`), "data-sfx": "nav" }, "Open thread")))
      : game
      ? h("span", { class: "bubble-text bubble-game", style: { "--tint": game.accent } },
        h("span", { class: "bg-cover", style: bg(game.coverSmall) }),
        h("span", { class: "bg-body" },
          h("small", null, join ? (mine ? "You sent a challenge" : `${t.nameOf(m.sender)} challenged you`) : mine ? "You sent an invite" : `${t.nameOf(m.sender)} invited you`),
          h("b", null, join ? `A game of ${game.title}, online` : `Let's play ${game.title}!`),
          playLink(game, prefs, join
            ? { className: "btn btn-sm btn-accent bg-play", label: mine ? "Open game" : "See challenge", resume: `?online=${encodeURIComponent(join)}` }
            : { className: "btn btn-sm btn-accent bg-play", label: mine ? "Play" : "Join in" })))
      : h("span", { class: "bubble-text" },
        m.reply_to ? quoteEl(m.reply_to) : null,
        h("span", { class: "bubble-body" }, invite ? "Let's play!" : linkified(m.body)),
        m.edited_at ? h("small", { class: "bubble-edited", title: `Edited ${longTime(m.edited_at)}` }, "edited") : null);
    const b = h("div", { class: `bubble ${mine ? "mine" : "theirs"}${joined ? " joined" : ""}${grp && !mine && !joined ? " named" : ""}${last ? " last" : ""}${m.id < 0 ? " sending" : ""}${game || partyId || shared ? " invite" : ""}${gone ? " deleted" : ""}`, dataset: { id: String(m.id) } },
      // (in a group: who said it, above the first of a run)
      grp && !mine && !joined ? h("span", { class: "bubble-name" }, t.nameOf(m.sender)) : null,
      !mine ? (last ? senderPic(m.sender) : h("span", { class: "gpic-gap" })) : null,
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
  const hello = () => grp
    ? h("div", { class: "chat-hello" }, h("span", { class: "chat-hello-pic" }, groupPic(grp, 96)), h("b", null, `Say hi to ${grp.name}!`), h("p", null, "Only the people in this group see what's said here."))
    : h("div", { class: "chat-hello" }, h("span", { class: "chat-hello-pic" }, pic(f!.pic, 96)), h("b", null, `Say hi to ${f!.display_name}!`), h("p", null, "Messages are only seen by the two of you."));
  /** A line about something that happened in a group ("Ruby added Leo"). */
  const eventEl = (m: Message) => h("div", { class: "chat-event", dataset: { id: String(m.id) } },
    h("span", null, groupEvent(m.body, m.sender, (id, start) => (id === me ? (start ? "You" : "you") : t.nameOf(id))), h("time", { datetime: m.created_at, title: new Date(m.created_at).toLocaleString() }, clock(new Date(m.created_at)))));
  /** Their picture beside their message (in a group, each sender's own). */
  const senderPic = (id: string) => pic(t.picOf(id), 32);
  const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const toEnd = (smooth: boolean) => log.scrollTo({ top: log.scrollHeight, behavior: smooth && !reducedMotion() ? "smooth" : "auto" });

  /**
   * "Seen" under the last thing you sent, once they've read it (in a group: "Seen by Ruby and
   * Leo", or "Seen by everyone").
   */
  let seenOn = 0, seenText = "";
  const seenBy = (m: Message): string => {
    if (!grp) return m.read_at ? "Seen" : "";
    const others = members.filter(x => x.joined && x.id !== me);
    const saw = others.filter(x => x.readAt && Date.parse(x.readAt) >= Date.parse(m.created_at));
    if (!saw.length) return "";
    if (saw.length === others.length && others.length > 1) return "Seen by everyone";
    return `Seen by ${saw.length <= 3 ? listNames(saw.map(x => x.display_name)) : `${saw.slice(0, 2).map(x => x.display_name).join(", ")} and ${saw.length - 2} others`}`;
  };
  const updateSeen = () => {
    const said = msgs.filter(m => m.kind !== "event");
    const lastMine = said.filter(m => m.sender === me && m.id > 0).at(-1);
    const text = lastMine && said.at(-1)?.sender === me ? seenBy(lastMine) : "";
    const target = text ? lastMine!.id : 0;
    if (target === seenOn && text === seenText) return;
    log.querySelector(".bubble-seen")?.remove();
    seenOn = target;
    seenText = text;
    const b = target ? bubbles.get(target) : undefined;
    if (!b) return;
    const tag = h("span", { class: "bubble-seen" }, icon("check", 13), text);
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
    if (!msgs.some(m => m.kind !== "event")) out.push(hello());
    // Where the messages you haven't read yet start (only as the chat opens).
    const firstNew = opening ? msgs.findIndex(m => t.isNew(m)) : -1;
    let divider: HTMLElement | null = null;
    msgs.forEach((m, i) => {
      if (!sameDay(msgs[i - 1], m)) out.push(dayEl(m));
      if (i === firstNew) out.push(divider = h("div", { class: "chat-new" }, h("span", null, "New")));
      out.push(m.kind === "event" ? eventEl(m) : bubble(m, sameGroup(msgs[i - 1], m) && i !== firstNew, !sameGroup(m, msgs[i + 1]) || i + 1 === firstNew));
    });
    log.replaceChildren(...out, typingRow);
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
    if (m.kind === "event") {
      if (!sameDay(prev, m)) put(dayEl(m));
      const line = eventEl(m);
      put(line);
      once(line, "pop-in");
      if (stick) toEnd(true);
      return;
    }
    log.querySelector(".chat-hello")?.remove();
    if (!sameDay(prev, m)) {
      const d = dayEl(m);
      put(d);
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
    put(b);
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
  const stopRead = t.onRead((reader, at) => {
    if (grp) {
      // someone in the group read it
      const x = members.find(p => p.id === reader);
      if (!x || x.readAt === at) return;
      members = members.map(p => (p.id === reader ? { ...p, readAt: at } : p));
    } else {
      msgs = msgs.map(m => (m.sender === me && m.recipient === t.id && !m.read_at && at && Date.parse(m.created_at) <= Date.parse(at) ? { ...m, read_at: at } : m));
    }
    updateSeen();
  });

  const older = async () => {
    if (!msgs.length) return;
    const got = await t.load(msgs[0].created_at).catch(e => { toast((e as Error).message, "bad"); return null; });
    if (!got) return;
    more = got.length >= 50;
    msgs = [...got.filter(visible), ...msgs];
    rebuild(false);
  };

  log.replaceChildren(h("div", { class: "chat-loading" }, h("i"), h("i"), h("i")));
  void Promise.all([t.load(), grp ? loadMembers() : null]).then(async ([got]) => {
    msgs = got.filter(visible);
    more = got.length >= 50;
    // (names for lines about people who've left)
    if (grp) await t.know?.(msgs.flatMap(m => (m.kind === "event" ? groupEventPeople(m) : [m.sender]))).catch(() => {});
    rebuild(true);
    void drawPin();
    t.markRead();
  }, e => {
    log.replaceChildren(h("p", { class: "chat-error" }, (e as Error).message));
  });

  /** Messages you've sent that the server hasn't confirmed yet. */
  const pending = new Map<number, string>();
  const stopMsgs = t.onMessage(async m => {
    if (!el.isConnected && msgs.length) return stop(); // (this chat isn't shown any more)
    if (!t.about(m) || msgs.some(x => x.id === m.id)) return;
    // Yours, coming back live before the send finished: the send will put it in place.
    if (m.sender === me && m.kind !== "event" && [...pending.values()].includes(m.body)) return;
    if (m.kind === "event") {
      // someone came, went, or changed something: who's in the group, again
      await Promise.all([loadMembers(), t.know?.(groupEventPeople(m))]).catch(() => {});
      if (msgs.some(x => x.id === m.id)) return;
    }
    // (they sent it: they've stopped typing)
    if (typers.includes(m.sender)) {
      typers = typers.filter(x => x !== m.sender);
      drawTyping();
    }
    add(m);
    if (m.sender !== me && m.kind !== "event") {
      if (!isMuted(t.key)) sfx("pick");
      if (document.visibilityState === "visible") t.markRead();
    }
  });

  const outside = (e: PointerEvent) => {
    if (!tray.hidden && !tray.contains(e.target as Node) && !(e.target as Element).closest?.(".chat-tool")) closeTray();
  };
  document.addEventListener("pointerdown", outside);
  const stopKeyboard = fullWhileTyping(el, input, log);
  const stopFit = fitToScreen(el);
  let letGoParty = () => {};
  const stop = () => {
    tellTyping(false);
    letGoParty(); stopMsgs(); stopRead(); stopParty(); stopChange(); stopKeyboard(); stopFit(); stopTypers(); stopGroup(); closeMenu();
    document.removeEventListener("pointerdown", outside);
  };

  // ——— "is typing…": theirs under the last message and in the head; yours, sent as you type ———
  function drawTyping(): void {
    const show = typers.length > 0;
    const stick = atEnd();
    if (show) {
      const names = typers.map(id => t.nameOf(id));
      typingRow.setAttribute("aria-label", typingText(names));
      typingRow.replaceChildren(
        h("span", { class: "ct-pics", "aria-hidden": "true" }, typers.slice(0, 3).map(id => pic(t.picOf(id), 28))),
        h("span", { class: "ct-bubble", "aria-hidden": "true" }, h("i"), h("i"), h("i")),
        ...(grp ? [h("small", { class: "ct-who", "aria-hidden": "true" }, typingText(names))] : []));
    }
    if (show === typingRow.hidden) {
      typingRow.hidden = !show;
      if (show) once(typingRow, "pop-in");
    }
    drawStatus();
    if (show && stick) toEnd(true);
  }
  let groupTyping: GroupTyping | null = null;
  const stopTypers = grp
    ? (() => {
      groupTyping = typing.group(grp.id);
      const off = groupTyping.onChange(ids => {
        typers = ids.filter(id => id !== me);
        drawTyping();
      });
      return () => { off(); groupTyping?.leave(); };
    })()
    : typing.subscribe(() => {
      const on = typing.isTyping(f!.id);
      if (on === typers.length > 0) return;
      typers = on ? [f!.id] : [];
      drawTyping();
    });
  if (f && typing.isTyping(f.id)) {
    typers = [f.id];
    drawTyping();
  }
  /** Tell them you're typing (or stopped). Not while you edit a message. */
  function tellTyping(on: boolean): void {
    if (grp) groupTyping?.tell(on);
    else if (f) typing.tell(f.id, on);
  }

  // ——— in a group: who's in it (names, pictures, "Seen by"), read again when someone comes or goes ———
  async function loadMembers(): Promise<void> {
    if (!grp) return;
    const got = await t.members?.().catch(() => null);
    if (!got || !el.isConnected) return;
    members = got;
    drawStatus();
    updateSeen();
  }
  const stopGroup = grp ? t.watch?.(g => setGroup(g)) ?? (() => {}) : () => {};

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
      tray.replaceChildren(h("p", { class: "tray-label" }, `Share a forum thread with ${them()}`), list);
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
          setText(input.value.slice(0, at) + e + input.value.slice(end));
          input.setSelectionRange(at + e.length, at + e.length);
          once(input, "nudge");
        },
      }, e), input))));
    } else {
      tray.replaceChildren(
        h("p", { class: "tray-label" }, `Invite ${them()} to play`),
        h("div", { class: "tray-games" }, GAMES.map(g => h("button", {
          type: "button", class: "tray-game", style: { "--tint": g.accent }, "data-sfx": "pick",
          onclick: () => { closeTray(); submit(inviteBody(g.id)); },
        }, h("span", { class: "tg-cover", style: bg(g.coverSmall) }), h("span", null, g.title)))));
    }
    tray.hidden = false;
    once(tray, "pop-in");
  };
  const emojiBtn = h("button", { type: "button", class: "icon-btn chat-tool", "aria-label": "Emoji", title: "Emoji", "aria-expanded": "false", "data-sfx": "", onclick: () => openTray("emoji") }, h("span", { class: "chat-tool-emoji", "aria-hidden": "true" }, "☺"));
  const gameBtn = h("button", { type: "button", class: "icon-btn chat-tool", "aria-label": `Invite ${them()} to play`, title: "Invite to play", "aria-expanded": "false", "data-sfx": "", onclick: () => openTray("game") }, icon("gamepad", 20));
  el.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (menu) { e.stopPropagation(); closeMenu(); }
    else if (!tray.hidden) { e.stopPropagation(); closeTray(); }
    else if (!searchBar.hidden) { e.stopPropagation(); closeSearch(); }
    else if (mode) { e.stopPropagation(); setMode(null); }
  });

  const forumBtn = forumsEnabled() ? h("button", { type: "button", class: "icon-btn chat-tool", "aria-label": `Share a forum thread with ${them()}`, title: "Share a forum thread", "aria-expanded": "false", "data-sfx": "", onclick: () => openTray("forum") }, icon("forum", 20)) : null;
  for (const b of [emojiBtn, gameBtn, forumBtn, send]) if (b) keepKeyboard(b, input);
  const form = h("form", { class: "chat-compose" }, emojiBtn, gameBtn, forumBtn, input, send);
  let tempId = -1;
  // Enter sends; Shift+Enter starts a new line. Up in an empty box edits the last thing you said.
  input.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    } else if (e.key === "ArrowUp" && !input.value && !mode && opts()) {
      const last = [...msgs].reverse().find(m => m.sender === me && m.id > 0 && m.kind !== "event" && !m.deleted_at && !special(m.body));
      if (!last) return;
      e.preventDefault();
      setMode({ kind: "edit", m: last });
    }
  });
  input.addEventListener("input", () => {
    grow();
    tellTyping(!!input.value.trim() && mode?.kind !== "edit");
  });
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
    setText("");
    tellTyping(false);
    closeTray();
    setMode(null);
    submit(text, replyTo);
  });
  function submit(text: string, replyTo: number | null = null): void {
    // Shown straight away, then made real in place (no second animation).
    const temp: Message = { id: tempId--, sender: me ?? "", recipient: t.id, body: text, created_at: new Date().toISOString(), read_at: null, reply_to: replyTo };
    pending.set(temp.id, text);
    add(temp);
    once(send, "fly");
    sfx("press");
    t.send(text, replyTo).then(real => {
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
            pb.querySelector(".gpic-gap")?.replaceWith(senderPic(prev.sender));
          }
        });
      }
      if (!input.value && !special(text)) setText(text);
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
  const stopChange = t.onChange(c => {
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
    t.react(id, next).catch(err => {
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
    t.edit(id, text).catch(err => {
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
      h("p", null, grp ? `It goes for everyone in ${grp.name}: they'll see "Message deleted" in its place.` : `It goes for you and for ${title()}: you'll both see "Message deleted" in its place.`),
      h("div", { class: "dialog-actions" },
        h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Keep"),
        h("button", {
          class: "btn btn-danger", type: "button",
          onclick: async (e: Event) => {
            if (!(await act(e.currentTarget as HTMLButtonElement, () => t.del(id)))) return;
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
    hideMessage(hideId(id));
    hiddenIds.add(hideId(id));
    msgs = msgs.filter(x => x.id !== id);
    if (pinned === id) pin(null, true);
    if (mode?.m.id === id) setMode(null);
    const b = bubbles.get(id);
    b?.classList.add("leaving");
    void wait(220).then(() => rebuild(false));
    toast(grp ? "Removed for you. Everyone else still has it." : `Removed for you. ${title()} still has it.`);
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
    if (was?.kind === "edit" && next?.kind !== "edit") setText(draft);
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
        h("b", null, editing ? "Editing your message" : `Replying to ${next.m.sender === me ? "yourself" : t.nameOf(next.m.sender)}`),
        h("span", null, snippet(next.m))),
      keepKeyboard(h("button", {
        type: "button", class: "icon-btn cb-close", "data-sfx": "back",
        "aria-label": editing ? "Stop editing" : "Don't reply", title: editing ? "Stop editing" : "Don't reply",
        onclick: () => setMode(null),
      }, icon("x", 18)), input));
    banner.hidden = false;
    once(banner, "pop-in");
    if (editing) setText(next.m.body);
    closeTray();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  // ——— pinned: one message kept at the top of the chat (for you) ———
  const pinBar = h("div", { class: "chat-pin", hidden: true });
  function pin(id: number | null, quiet = false): void {
    setPinned(t.key, id);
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
    const m = msgs.find(x => x.id === id) ?? (await t.message(id).catch(() => undefined));
    if (n !== pinAsk) return;
    if (m === null || (m && !visible(m))) {
      // (it isn't there any more)
      setPinned(t.key, null);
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
  const sInput = h("input", { type: "search", class: "cs-input", placeholder: grp ? `Search ${grp.name}` : `Search your chat with ${title()}`, "aria-label": "Search this chat", enterkeyhint: "search", autocomplete: "off", maxlength: "100" });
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
    const got = await t.search(q).catch(e => { sResults.replaceChildren(h("p", { class: "cr-hint bad" }, (e as Error).message)); return null; });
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
    const muted = isMuted(t.key);
    const mute = item(muted ? "bell" : "bellOff", muted ? "Unmute" : "Mute notifications", () => {
      setMuted(t.key, !muted);
      muteMark.hidden = muted;
      if (!muted) once(muteMark, "pop-in");
      toast(muted ? `You'll hear from ${title()} again` : grp ? `Muted: messages in ${grp.name} won't pop up or make a sound` : `Muted: ${title()}'s messages won't pop up or make a sound`);
    });
    if (grp) {
      showMenu("chat", [
        item("search", "Search this chat", openSearch),
        item("users", "Group info", () => t.info?.()),
        pinned && item("pin", "Go to the pinned message", () => void jumpTo(pinned!)),
        mute,
        item("eraser", "Clear chat for me", confirmClear),
        item("logout", "Leave group", () => t.leave?.(), " danger"),
      ], anchor, "end", focus);
      return;
    }
    const fr = f!;
    showMenu("chat", [
      item("search", "Search this chat", openSearch),
      item("user", "See their profile", () => navigate(`players/${encodeURIComponent(fr.username)}`)),
      pinned && item("pin", "Go to the pinned message", () => void jumpTo(pinned!)),
      item("star", isFavourite(fr.id) ? "Remove from favourites" : "Add to favourites", () => {
        const on = !isFavourite(fr.id);
        setFavourite(fr.id, on);
        toast(on ? `${fr.display_name} is at the top of your friends now` : `${fr.display_name} is back with everyone else`);
      }),
      mute,
      item("copy", `Copy @${fr.username}`, () => copy(`@${fr.username}`, `Copied @${fr.username}`)),
      item("eraser", "Clear chat for me", confirmClear),
      item("trash", "Remove friend", () => confirmRemove(fr), " danger"),
    ], anchor, "end", focus);
  }

  function confirmClear(): void {
    const d = new Dialog("Clear this chat?", "confirm");
    d.set(
      h("h2", null, "Clear this chat?"),
      h("p", null, `Every message so far goes from your chat, on all your devices. ${grp ? "Everyone else still has theirs" : `${title()} still has theirs`}, and new messages show as usual.`),
      h("div", { class: "dialog-actions" },
        h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Keep"),
        h("button", {
          class: "btn btn-danger", type: "button",
          onclick: () => {
            d.close();
            clearChat(t.key);
            cleared = clearedAt(t.key);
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
  return { el, status: setHead, group: setGroup, stop };
}
