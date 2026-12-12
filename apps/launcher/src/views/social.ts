import {
  MESSAGE_MAX, account, accountsEnabled, avatarImg, social, timeAgo,
  type Friend, type Message, type Player, type SocialState,
} from "@joanagame/shared";
import { gameById } from "../catalog/catalog";
import { link, navigate } from "../app/router";
import { openAuth } from "../components/authDialog";
import { Dialog } from "../components/dialog";
import { h, type Child } from "../components/dom";
import { focusAt, focusIndex } from "../components/gamepad";
import { icon } from "../components/icons";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { empty, type View } from "./parts";

/** A gamerpic with a light for online friends. */
function pic(n: number, px: number, online?: boolean): HTMLElement {
  return h("span", { class: `gpic${online ? " on" : ""}`, style: { "--px": `${px}px` }, "aria-hidden": "true" }, avatarImg(n, px), online !== undefined && h("i", { class: "gpic-dot" }));
}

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
async function act(btn: HTMLButtonElement | null, work: () => Promise<unknown>, done?: string): Promise<boolean> {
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

function confirmRemove(f: Friend): void {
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
      h("span", { class: "af-who" }, h("b", null, p.display_name), h("small", null, `@${p.username}`)),
      action);
  };
  const search = async () => {
    const q = input.value.trim();
    const n = ++asked;
    if (q.replace(/^@/, "").length < 2) {
      results.replaceChildren(h("p", { class: "af-hint" }, "Type at least two letters of their username."));
      return;
    }
    results.replaceChildren(h("p", { class: "af-hint" }, "Looking…"));
    try {
      const found = await social.search(q);
      if (n !== asked) return;
      results.replaceChildren(...(found.length ? found.map(row) : [h("p", { class: "af-hint" }, `Nobody called "${q}". Check the spelling with your friend.`)]));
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

/** The friends list: requests, friends (online first), and requests you've sent. */
function friendsBlade(s: SocialState, chosen: string | undefined): HTMLElement {
  const total = s.friends.length;
  const online = s.friends.filter(f => f.online).length;
  const body: Child[] = [];

  if (s.incoming.length) {
    body.push(h("h3", { class: "fl-head" }, "Friend requests", h("span", { class: "fl-count hot" }, String(s.incoming.length))));
    body.push(...s.incoming.map(f => h("div", { class: "fl-row fl-request", "data-pad-row": "" },
      pic(f.pic, 52),
      h("span", { class: "fl-who" }, h("b", null, f.display_name), h("small", null, `@${f.username}`)),
      h("span", { class: "fl-actions" },
        h("button", {
          class: "btn btn-sm btn-accent", type: "button", "aria-label": `Accept ${f.display_name}`,
          onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => social.accept(f.link), `You and ${f.display_name} are friends`).then(ok => ok && sfx("yay")),
        }, icon("check", 16), h("span", { class: "hide-narrow" }, "Accept")),
        h("button", {
          class: "btn btn-sm", type: "button", "aria-label": `Decline ${f.display_name}`, title: "Decline",
          onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => social.remove(f.link)),
        }, icon("x", 16))))));
  }

  if (total) body.push(h("h3", { class: "fl-head" }, "Friends", h("span", { class: "fl-count" }, `${online} of ${total} online`)));
  if (!total) {
    body.push(h("div", { class: "fl-empty" },
      icon("users", 30),
      h("b", null, "No friends yet"),
      h("p", null, "Add friends by their username to chat and see what they're playing.")));
  } else {
    body.push(...s.friends.map(f => {
      const unread = s.unread[f.id] ?? 0;
      return h("a", {
        class: `fl-row fl-friend${f.online ? " on" : ""}${unread ? " unread" : ""}`,
        href: link(`social/${encodeURIComponent(f.username)}`), "data-sfx": "nav",
        "aria-current": f.username === chosen ? "true" : null,
        "aria-label": `${f.display_name}, ${statusLine(f)}${unread ? `, ${unread} new message${unread === 1 ? "" : "s"}` : ""}`,
      },
      pic(f.pic, 52, f.online),
      h("span", { class: "fl-who" }, h("b", null, f.display_name), h("small", null, statusLine(f))),
      unread ? h("span", { class: "fl-badge" }, unread > 99 ? "99+" : String(unread)) : icon("chevronRight", 18));
    }));
  }

  if (s.outgoing.length) {
    body.push(h("h3", { class: "fl-head" }, "Waiting for an answer"));
    body.push(...s.outgoing.map(f => h("div", { class: "fl-row fl-sent", "data-pad-row": "" },
      pic(f.pic, 40),
      h("span", { class: "fl-who" }, h("b", null, f.display_name), h("small", null, `Asked ${timeAgo(Date.parse(f.since))}`)),
      h("button", {
        class: "btn btn-sm", type: "button", "aria-label": `Cancel the request to ${f.display_name}`, title: "Cancel request",
        onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => social.remove(f.link), "Request cancelled"),
      }, icon("x", 16)))));
  }

  return h("div", { class: "fl-body" }, body);
}

/** One conversation: its messages, and a box to write in. */
function chatBlade(f: Friend): { el: HTMLElement; status(f: Friend): void; stop(): void } {
  const el = h("section", { class: "chat-blade card", "aria-label": `Chat with ${f.display_name}` });
  const log = h("div", { class: "chat-log", tabindex: "0", "data-pad-scroll": "", "aria-label": `Messages with ${f.display_name}`, role: "log" });
  const status = h("small", { class: "chat-status" });
  const head = h("header", { class: "chat-head" });
  const input = h("input", { type: "text", class: "chat-input", placeholder: `Message ${f.display_name}`, "aria-label": `Message ${f.display_name}`, maxlength: String(MESSAGE_MAX), autocomplete: "off", enterkeyhint: "send" });
  const send = h("button", { class: "btn btn-accent chat-send", type: "submit", "aria-label": "Send" }, icon("send", 20), h("span", { class: "hide-narrow" }, "Send"));
  const me = account.state.userId;
  let msgs: Message[] = [];
  let more = false;
  let loading = false;

  const setHead = (fr: Friend) => {
    status.textContent = statusLine(fr);
    head.classList.toggle("on", fr.online);
  };
  head.append(
    h("a", { class: "icon-btn chat-back", href: link("social"), "aria-label": "Back to friends", "data-sfx": "back" }, icon("chevronLeft", 22)),
    pic(f.pic, 64, f.online),
    h("span", { class: "chat-who" }, h("b", null, f.display_name), h("span", { class: "chat-tag" }, `@${f.username}`), status),
    h("button", { class: "btn btn-sm btn-ghost chat-remove", type: "button", title: "Remove friend", "aria-label": `Remove ${f.display_name} as a friend`, onclick: () => confirmRemove(f) }, icon("trash", 16), h("span", { class: "hide-narrow" }, "Remove")));
  setHead(f);

  const draw = (stick: boolean) => {
    const nearEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    const keep = log.scrollHeight - log.scrollTop;
    const out: Child[] = [];
    if (more) out.push(h("button", { class: "btn btn-sm chat-more", type: "button", onclick: () => void older() }, "Earlier messages"));
    if (!msgs.length && !loading) {
      out.push(h("div", { class: "chat-hello" }, pic(f.pic, 96), h("b", null, `Say hi to ${f.display_name}!`), h("p", null, "Messages are only seen by the two of you.")));
    }
    let day = "";
    msgs.forEach((m, i) => {
      const at = new Date(m.created_at);
      const d = dayLabel(at);
      if (d !== day) {
        day = d;
        out.push(h("div", { class: "chat-day" }, h("span", null, d)));
      }
      const mine = m.sender === me;
      const next = msgs[i + 1];
      const prev = msgs[i - 1];
      const joinPrev = prev && prev.sender === m.sender && at.getTime() - Date.parse(prev.created_at) < 300_000 && dayLabel(new Date(prev.created_at)) === d;
      const last = !next || next.sender !== m.sender || Date.parse(next.created_at) - at.getTime() >= 300_000 || dayLabel(new Date(next.created_at)) !== d;
      out.push(h("div", { class: `bubble ${mine ? "mine" : "theirs"}${joinPrev ? " joined" : ""}${last ? " last" : ""}${m.id < 0 ? " sending" : ""}` },
        !mine && last ? pic(f.pic, 32) : !mine ? h("span", { class: "gpic-gap" }) : null,
        h("span", { class: "bubble-text" }, m.body),
        last && h("time", { datetime: m.created_at, title: at.toLocaleString() }, m.id < 0 ? "Sending…" : clock(at))));
    });
    log.replaceChildren(...(out.flat(Infinity as 1) as Node[]));
    if (stick || nearEnd) log.scrollTop = log.scrollHeight;
    else log.scrollTop = log.scrollHeight - keep;
  };

  const older = async () => {
    if (!msgs.length) return;
    const got = await social.conversation(f.id, msgs[0].created_at).catch(e => { toast((e as Error).message, "bad"); return null; });
    if (!got) return;
    more = got.length >= 50;
    msgs = [...got, ...msgs];
    draw(false);
  };

  loading = true;
  log.replaceChildren(h("div", { class: "chat-loading" }, h("i"), h("i"), h("i")));
  void social.conversation(f.id).then(got => {
    loading = false;
    msgs = got;
    more = got.length >= 50;
    draw(true);
    void social.markRead(f.id);
  }, e => {
    loading = false;
    log.replaceChildren(h("p", { class: "chat-error" }, (e as Error).message));
  });

  const stop = social.onMessage(m => {
    if (!el.isConnected && msgs.length) return stop(); // (this chat isn't shown any more)
    const about = (m.sender === f.id && m.recipient === me) || (m.sender === me && m.recipient === f.id);
    if (!about || msgs.some(x => x.id === m.id)) return;
    msgs = [...msgs, m];
    draw(false);
    if (m.sender === f.id) {
      sfx("pick");
      if (document.visibilityState === "visible") void social.markRead(f.id);
    }
  });

  const form = h("form", { class: "chat-compose" }, input, send);
  let pending = -1;
  form.addEventListener("submit", e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    // Shown straight away, then swapped for the real one.
    const temp: Message = { id: pending--, sender: me ?? "", recipient: f.id, body: text, created_at: new Date().toISOString(), read_at: null };
    msgs = [...msgs, temp];
    input.value = "";
    draw(true);
    sfx("press");
    social.send(f.id, text).then(real => {
      msgs = msgs.filter(x => x.id !== temp.id && x.id !== real.id).concat(real).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id);
      draw(false);
    }, err => {
      msgs = msgs.filter(x => x.id !== temp.id);
      draw(false);
      if (!input.value) input.value = text;
      sfx("error");
      toast((err as Error).message, "bad");
    });
  });

  el.append(head, log, form);
  return { el, status: setHead, stop };
}

function signedOut(): HTMLElement {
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

/** Social: your friends, friend requests, and a chat with each friend. */
export const SocialView: View = ctx => {
  const s0 = ctx.account;
  const signedIn = s0.status === "signed-in" || (s0.status === "loading" && !!s0.profile);
  const sub = h("p", null, signedIn ? "" : "Friends and chat");
  const add = h("button", { class: "btn btn-accent btn-lg social-add", type: "button", onclick: openAddFriend }, icon("userPlus", 22), h("span", null, "Add friend"));
  const page = h("div", { class: "page social-page" },
    h("header", { class: "page-head" }, h("div", null, h("h1", null, "Social"), sub), signedIn && add));
  if (!signedIn) {
    page.append(signedOut());
    return page;
  }

  const chosen = ctx.route.parts[1];
  const blade = h("section", { class: "card friends-blade", "aria-label": "Friends" },
    h("h2", { class: "card-title" }, icon("users", 20), "Friends"),
    h("div", { class: "fl-body" }, h("div", { class: "skeleton fl-skel" }), h("div", { class: "skeleton fl-skel" }), h("div", { class: "skeleton fl-skel" })));
  const side = h("div", { class: "chat-side" });
  const wrap = h("div", { class: `social${chosen ? " has-chat" : ""}` }, blade, side);
  page.append(wrap);

  let chat: ReturnType<typeof chatBlade> | null = null;
  let chatFor = "";
  let mounted = false;

  const drawSide = (s: SocialState) => {
    if (s.status === "missing") {
      side.replaceChildren(h("div", { class: "card chat-blade chat-empty" }, empty("chat", "Friends and chat are almost here", "The site is still being set up for them. Check back soon!")));
      return;
    }
    const f = chosen ? s.friends.find(x => x.username.toLowerCase() === chosen.toLowerCase()) : undefined;
    if (f) {
      if (chat && chatFor === f.id) return chat.status(f);
      chat?.stop();
      chat = chatBlade(f);
      chatFor = f.id;
      side.replaceChildren(chat.el);
      return;
    }
    chat?.stop();
    chat = null;
    chatFor = "";
    if (chosen && s.status === "ready") {
      side.replaceChildren(h("div", { class: "card chat-blade chat-empty" }, empty("users", `@${chosen} isn't on your friends list`, "You can only chat with friends.", h("a", { class: "btn btn-sm", href: link("social") }, "Back to friends"))));
    } else if (s.status === "ready") {
      const p = account.state.profile;
      side.replaceChildren(h("div", { class: "card chat-blade chat-empty" },
        h("div", { class: "chat-pick" },
          h("span", { class: "chat-pick-ic" }, icon("chat", 40)),
          h("b", null, s.friends.length ? "Choose a friend to chat with" : "Chat with your friends here"),
          h("p", null, s.friends.length ? "Your conversations stay between the two of you." : "Add a friend, and once they accept you can talk here."),
          !s.friends.length && h("button", { class: "btn btn-accent", type: "button", onclick: openAddFriend }, icon("userPlus", 18), "Add friend"),
          p && h("p", { class: "chat-mine" }, "Your username: ", h("b", null, `@${p.username}`),
            h("button", {
              class: "icon-btn chat-copy", type: "button", "aria-label": "Copy your username", title: "Copy",
              onclick: () => void navigator.clipboard?.writeText(p.username).then(() => toast("Username copied", "good"), () => {}),
            }, icon("copy", 16))))));
    } else if (s.status === "error") {
      side.replaceChildren(h("div", { class: "card chat-blade chat-empty" }, empty("offline", "Can't reach your friends", s.error ?? "Check your connection and try again.", h("button", { class: "btn btn-sm", type: "button", onclick: () => void social.refresh() }, "Try again"))));
    } else {
      side.replaceChildren(h("div", { class: "card chat-blade chat-empty" }, h("div", { class: "skeleton", style: { height: "100%", minHeight: "320px" } })));
    }
  };

  const draw = (s: SocialState) => {
    const online = s.friends.filter(f => f.online).length;
    sub.textContent = s.status !== "ready" ? (s.status === "missing" ? "Coming soon" : "Friends and chat")
      : [s.friends.length ? `${s.friends.length} friend${s.friends.length === 1 ? "" : "s"}` : "No friends yet", s.friends.length ? `${online} online` : "", s.incoming.length ? `${s.incoming.length} request${s.incoming.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
    add.hidden = s.status === "missing";
    if (s.status === "ready") {
      // Drawn again as things change: keep the controller's (or keyboard's) place in the list.
      const old = blade.querySelector(".fl-body")!;
      const at = old.contains(document.activeElement) ? focusIndex(old) : -1;
      const fresh = friendsBlade(s, chosen);
      old.replaceWith(fresh);
      if (at >= 0) focusAt(fresh, Math.min(at, fresh.querySelectorAll("a, button").length - 1));
      blade.querySelector(".card-title")!.replaceChildren(icon("users", 20), "Friends", ...(s.friends.length ? [h("span", { class: "fl-total" }, String(s.friends.length))] : []));
    } else if (s.status === "missing" || s.status === "error") {
      blade.querySelector(".fl-body")!.replaceChildren(h("div", { class: "fl-empty" }, icon("users", 30), h("b", null, s.status === "missing" ? "Not ready yet" : "Can't load friends")));
    }
    drawSide(s);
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
