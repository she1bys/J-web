/**
 * The notification centre: a bell at the top right, with a count of what's waiting for you (friend
 * requests, chats with new messages, followed forum threads with new replies). Pressing it opens a
 * panel down the right side, like the 360 guide's, with each of those as a row to act on, and the
 * badges you've been given lately. Only there while you're signed in (styles: polish.css).
 */
import { account, accountsEnabled, avatarImg, isMuted, social, timeAgo, type SocialState } from "@joanagame/shared";
import { badgeInfo, badgesEnabled, playerBadges, type PlayerBadge } from "@joanagame/shared/badges";
import { reactionsEnabled, reactionsToMe, type ReactionToYou } from "@joanagame/shared/reactions";
import { trophyDef, trophySet } from "@joanagame/shared/trophies";
import { groups, type Group } from "@joanagame/shared/groups";
import { followedThreads, forumsEnabled, markThreadsRead, type Thread } from "@joanagame/shared/forums";
import { ROUTE_EVENT, link } from "../app/router";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";
import { insignia } from "./insignia";
import { sfx } from "./sound";
import { toast } from "./toast";
import { groupPicHtml } from "./groupPicSmall";

/** Badges given in the last fortnight count as news. */
const BADGE_NEWS_MS = 14 * 864e5;
const REFRESH_MS = 2 * 60e3;

let threads: Thread[] = [];
/** Threads cleared here ("mark all read"), with the last reply they had then: newer replies show again. */
const CLEARED_KEY = "joanagame.nc.cleared";
const cleared = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(CLEARED_KEY) ?? "{}") as Record<string, string>; } catch { return {}; } };
const notCleared = (t: Thread) => { const at = cleared()[t.id]; return !at || Date.parse(t.lastPostAt) > Date.parse(at); };
let badges: PlayerBadge[] = [];
/** Friends' "nice!" on your trophies, badges and posts in the last fortnight. */
let nices: ReactionToYou[] = [];
/** When you last opened the centre: a "nice!" after it is new (and counts on the bell). */
const NICE_SEEN_KEY = "joanagame.nc.niceSeen";
const niceSeen = (): number => Number(localStorage.getItem(NICE_SEEN_KEY) ?? 0) || 0;
const newNices = () => { const at = niceSeen(); return nices.filter(n => Date.parse(n.at) > at).length; };
let fetchedAt = 0;
let fetching: Promise<void> | null = null;

/** The forum threads you follow with new replies, and your recent badges (asked again now and then). */
function refresh(force = false): Promise<void> {
  if (fetching) return fetching;
  if (!force && Date.now() - fetchedAt < REFRESH_MS) return Promise.resolve();
  const id = account.state.status === "signed-in" ? account.state.userId : null;
  if (!id) { threads = []; badges = []; nices = []; return Promise.resolve(); }
  fetching = Promise.all([
    forumsEnabled() ? followedThreads(20).then(t => t.filter(x => x.unread && notCleared(x)), () => threads) : Promise.resolve([]),
    badgesEnabled() ? playerBadges(id).then(l => l.filter(b => Date.now() - Date.parse(b.givenAt) < BADGE_NEWS_MS), () => badges) : Promise.resolve([]),
    reactionsEnabled() ? reactionsToMe(Date.now() - BADGE_NEWS_MS, 30).catch(() => nices) : Promise.resolve([]),
  ]).then(([t, b, r]) => {
    threads = t;
    badges = b;
    nices = r;
    fetchedAt = Date.now();
  }).finally(() => { fetching = null; });
  return fetching;
}

const chatsWaiting = (s: SocialState) => s.friends.filter(f => (s.unread[f.id] ?? 0) > 0);
const groupsWaiting = (): Group[] => groups.state.groups.filter(g => g.unread > 0 && !isMutedGroup(g));
const isMutedGroup = (g: Group) => isMuted(`g:${g.id}`);
const countOf = (s: SocialState) => s.incoming.length + chatsWaiting(s).length + groups.state.invites.length + groupsWaiting().length + threads.length + newNices();

/** What a "nice!" was on, in words, and where it takes you. */
function niceOn(target: string): { what: string; href: string; ic: string } {
  const [kind, a = "", b = ""] = target.split(":");
  if (kind === "trophy") {
    const def = trophyDef(a, b);
    return { what: def ? `your ${def.name} trophy${trophySet(a) ? ` in ${trophySet(a)!.title}` : ""}` : "a trophy of yours", href: link(`games/${a}?tab=trophies`), ic: "trophy" };
  }
  if (kind === "badge") return { what: `your ${badgeInfo(a)?.name ?? "badge"} badge`, href: link("profile"), ic: "rank" };
  return { what: "your forum post", href: link("profile"), ic: "forum" };
}

let opener: (() => void) | null = null;

/** Open the panel (N on the keyboard). False when there's nothing to open: signed out. */
export function openNotifications(): boolean {
  if (!opener || !accountsEnabled() || account.state.status !== "signed-in") return false;
  opener();
  return true;
}

/** The bell for the top bar. */
export function notifyButton(): HTMLElement {
  const count = h("span", { class: "nc-count", hidden: true });
  const btn = h("button", { class: "qs-btn nc-btn", type: "button", "aria-label": "Notifications", title: "Notifications", "data-sfx": "", hidden: true },
    icon("bell", 20), count) as HTMLButtonElement;
  let last = -1;
  // (a soft chime for a new request or reply; a new message has its own, with its note)
  let quiet = -1;
  const draw = () => {
    const signedIn = accountsEnabled() && account.state.status === "signed-in";
    btn.hidden = !signedIn;
    const n = signedIn ? countOf(social.state) : 0;
    const q = signedIn ? social.state.incoming.length + groups.state.invites.length + threads.length + newNices() : 0;
    if (quiet >= 0 && q > quiet) sfx("notify");
    quiet = q;
    if (n === last) return;
    const more = n > last && last >= 0;
    last = n;
    count.hidden = !n;
    count.textContent = n > 9 ? "9+" : String(n);
    btn.setAttribute("aria-label", n ? `Notifications: ${n} new` : "Notifications");
    if (more) { btn.classList.remove("ring"); void btn.offsetWidth; btn.classList.add("ring"); }
  };
  social.subscribe(() => draw());
  groups.subscribe(() => draw());
  account.subscribe(s => {
    if (s.status === "signed-in") void refresh(true).then(draw);
    else { threads = []; badges = []; nices = []; draw(); }
  });
  window.addEventListener(ROUTE_EVENT, () => void refresh().then(draw));
  window.setInterval(() => { if (document.visibilityState === "visible") void refresh().then(draw); }, REFRESH_MS);
  opener = () => { if (!document.querySelector("dialog.nc[open]")) openCentre(() => draw()); };
  btn.addEventListener("click", () => opener?.());
  return btn;
}

/** The panel itself, drawn again as things change while it's open. */
function openCentre(after: () => void): void {
  const d = new Dialog("Notifications", "nc");
  const body = h("div", { class: "nc-body" });
  d.set(h("header", { class: "nc-head" }, icon("bell", 22), h("h2", null, "Notifications")), body);
  // (a link inside takes you there, and the panel closes behind you)
  d.el.addEventListener("click", e => { if ((e.target as Element).closest("a[href]")) d.close(); });

  const section = (ic: string, title: string, rows: HTMLElement[], action?: HTMLElement) =>
    h("section", { class: "nc-sec", "aria-label": title }, h("h3", null, icon(ic, 16), title, h("span", { class: "nc-n", "aria-label": `${rows.length}` }, String(rows.length)), action),
      h("div", { class: "nc-list" }, rows));
  const readAll = () => h("button", {
    class: "nc-clear", type: "button", "data-sfx": "pick",
    onclick: async (e: Event) => {
      const b = e.currentTarget as HTMLButtonElement;
      b.disabled = true;
      const list = threads;
      try {
        const all = cleared();
        for (const t of list) all[t.id] = t.lastPostAt;
        localStorage.setItem(CLEARED_KEY, JSON.stringify(all));
      } catch { /* private mode: they go when opened */ }
      threads = [];
      draw(social.state);
      after();
      try { await markThreadsRead(list.map(t => t.id)); } catch { /* cleared here all the same */ }
    },
  }, icon("check", 14), "mark all read");
  const act = async (btn: HTMLButtonElement, work: () => Promise<unknown>, done: string) => {
    btn.closest(".nc-row")?.classList.add("leaving");
    for (const b of btn.parentElement?.querySelectorAll("button") ?? []) (b as HTMLButtonElement).disabled = true;
    try {
      await work();
      toast(done, "good");
    } catch (e) {
      btn.closest(".nc-row")?.classList.remove("leaving");
      for (const b of btn.parentElement?.querySelectorAll("button") ?? []) (b as HTMLButtonElement).disabled = false;
      toast((e as Error).message, "bad");
    }
  };

  // (what was new when it opened stays marked while it's open; the bell forgets it at once)
  const seenThen = niceSeen();
  const markSeen = () => { try { localStorage.setItem(NICE_SEEN_KEY, String(Date.now())); } catch { /* private mode */ } };
  markSeen();
  const draw = (s: SocialState) => {
    const parts: HTMLElement[] = [];
    if (s.incoming.length) parts.push(section("userPlus", "Friend requests", s.incoming.map(f =>
      h("div", { class: "nc-row" },
        h("span", { class: "nc-pic" }, avatarImg(f.pic, 40)),
        h("a", { class: "nc-text", href: link(`social/${encodeURIComponent(f.username)}`) }, h("b", null, f.display_name), h("small", null, `@${f.username} · ${timeAgo(Date.parse(f.since))}`)),
        h("span", { class: "nc-acts" },
          h("button", { class: "btn btn-sm btn-accent", type: "button", "aria-label": `Accept ${f.display_name}`, onclick: (e: Event) => { sfx("yay"); void act(e.currentTarget as HTMLButtonElement, () => social.accept(f.link), `You and ${f.display_name} are friends`); } }, icon("check", 16)),
          h("button", { class: "btn btn-sm", type: "button", "aria-label": `Decline ${f.display_name}`, onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => social.remove(f.link), "Request declined") }, icon("x", 16)))))));
    const chats = chatsWaiting(s);
    if (chats.length) parts.push(section("chat", "Messages", chats.map(f => {
      const n = s.unread[f.id] ?? 0;
      return h("a", { class: "nc-row", href: link(`social/${encodeURIComponent(f.username)}`), "data-sfx": "nav" },
        h("span", { class: `nc-pic${f.online ? " on" : ""}` }, avatarImg(f.pic, 40)),
        h("span", { class: "nc-text" }, h("b", null, f.display_name), h("small", null, `${n} new ${n === 1 ? "message" : "messages"}`)),
        h("span", { class: "nc-badge" }, n > 99 ? "99+" : String(n)));
    })));
    const invites = groups.state.invites;
    if (invites.length) parts.push(section("users", "Group invites", invites.map(g => {
      const by = s.friends.find(f => f.id === g.invitedBy);
      return h("div", { class: "nc-row" },
        h("span", { class: "nc-pic" }, groupPicHtml(g, 40)),
        h("a", { class: "nc-text", href: link(`social/g/${g.id}`) }, h("b", null, g.name), h("small", null, `${by ? `${by.display_name} invited you` : "You're invited"} · ${g.members} ${g.members === 1 ? "member" : "members"}`)),
        h("span", { class: "nc-acts" },
          h("button", { class: "btn btn-sm btn-accent", type: "button", "aria-label": `Join ${g.name}`, onclick: (e: Event) => { sfx("yay"); void act(e.currentTarget as HTMLButtonElement, () => groups.answer(g.id, true), `You joined ${g.name}`); } }, icon("check", 16)),
          h("button", { class: "btn btn-sm", type: "button", "aria-label": `Decline the invite to ${g.name}`, onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => groups.answer(g.id, false), "Invite declined") }, icon("x", 16))));
    })));
    const gchats = groupsWaiting();
    if (gchats.length) parts.push(section("users", "Group messages", gchats.map(g =>
      h("a", { class: "nc-row", href: link(`social/g/${g.id}`), "data-sfx": "nav" },
        h("span", { class: "nc-pic" }, groupPicHtml(g, 40)),
        h("span", { class: "nc-text" }, h("b", null, g.name), h("small", null, `${g.unread} new ${g.unread === 1 ? "message" : "messages"}`)),
        h("span", { class: "nc-badge" }, g.unread > 99 ? "99+" : String(g.unread))))));
    if (threads.length) parts.push(section("forum", "Forum replies", threads.map(t =>
      h("a", { class: "nc-row", href: link(`forums/t/${t.id}`), "data-sfx": "nav" },
        h("span", { class: "nc-ic" }, icon("forum", 18)),
        h("span", { class: "nc-text" }, h("b", null, t.title), h("small", null, `${t.lastPostBy ? `${t.lastPostBy.display_name} replied` : "New replies"} · ${timeAgo(Date.parse(t.lastPostAt))}`)))), readAll()));
    // (only friends can say nice, so the friends list has their names; a stranger's is left out)
    const niceRows = nices.flatMap(n => {
      const f = s.friends.find(x => x.id === n.from);
      if (!f) return [];
      const on = niceOn(n.target);
      return [h("a", { class: `nc-row${Date.parse(n.at) > seenThen ? " nc-new" : ""}`, href: on.href, "data-sfx": "nav" },
        h("span", { class: "nc-pic" }, avatarImg(f.pic, 40)),
        h("span", { class: "nc-text" }, h("b", null, `${f.display_name} said nice`), h("small", null, `to ${on.what} · ${timeAgo(Date.parse(n.at))}`)),
        h("span", { class: "nc-ic nc-thumb", "aria-hidden": "true" }, icon("thumb", 18)))];
    });
    if (niceRows.length) parts.push(section("thumb", "Nice!", niceRows));
    if (badges.length) parts.push(section("rank", "Badges", badges.map(b =>
      h("a", { class: "nc-row", href: link("profile"), "data-sfx": "nav" },
        h("span", { class: "nc-ins" }, insignia(b.badge.id, 40, b.badge.name)),
        h("span", { class: "nc-text" }, h("b", null, b.badge.name), h("small", null, `given to you ${timeAgo(Date.parse(b.givenAt))}`))))));
    body.replaceChildren(...(parts.length ? parts : [h("div", { class: "nc-empty" }, icon("check", 30), h("b", null, "You're all caught up"), h("span", null, "Friend requests, messages, group invites, replies to threads you follow and your friends' nice! show up here."))]));
  };

  // The first thing to act on takes the focus, for a controller or the keyboard (not the close
  // button), as soon as there is one: the rows can arrive a moment after the centre opens. Once
  // the person has moved about in it themselves, it's left where they put it.
  let moved = false;
  const focusFirst = () => {
    if (moved || body.contains(document.activeElement)) return;
    (body.querySelector<HTMLElement>(".nc-row:is(a), .nc-row button") ?? body.querySelector<HTMLElement>(".nc-clear"))?.focus({ preventScroll: true });
  };
  const draw2 = (s: SocialState) => { draw(s); requestAnimationFrame(focusFirst); };
  d.el.addEventListener("pointerdown", () => { moved = true; });
  d.el.addEventListener("keydown", e => { if (e.key !== "n" && e.key !== "N") moved = true; });

  draw2(social.state);
  const off0 = social.subscribe(s => { if (d.el.isConnected) draw2(s); });
  const offGroups = groups.subscribe(() => { if (d.el.isConnected) draw2(social.state); });
  const off = () => { off0(); offGroups(); };
  void refresh(true).then(() => { if (d.el.isConnected) { markSeen(); draw2(social.state); after(); } });
  d.open(() => { queueMicrotask(off); after(); });
}
