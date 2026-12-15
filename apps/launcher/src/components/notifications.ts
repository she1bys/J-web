/**
 * The notification centre: a bell at the top right, with a count of what's waiting for you (friend
 * requests, chats with new messages, followed forum threads with new replies). Pressing it opens a
 * panel down the right side, like the 360 guide's, with each of those as a row to act on, and the
 * badges you've been given lately. Only there while you're signed in (styles: polish.css).
 */
import { account, accountsEnabled, avatarImg, social, timeAgo, type SocialState } from "@joanagame/shared";
import { badgesEnabled, playerBadges, type PlayerBadge } from "@joanagame/shared/badges";
import { followedThreads, forumsEnabled, type Thread } from "@joanagame/shared/forums";
import { ROUTE_EVENT, link } from "../app/router";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";
import { insignia } from "./insignia";
import { sfx } from "./sound";
import { toast } from "./toast";

/** Badges given in the last fortnight count as news. */
const BADGE_NEWS_MS = 14 * 864e5;
const REFRESH_MS = 2 * 60e3;

let threads: Thread[] = [];
let badges: PlayerBadge[] = [];
let fetchedAt = 0;
let fetching: Promise<void> | null = null;

/** The forum threads you follow with new replies, and your recent badges (asked again now and then). */
function refresh(force = false): Promise<void> {
  if (fetching) return fetching;
  if (!force && Date.now() - fetchedAt < REFRESH_MS) return Promise.resolve();
  const id = account.state.status === "signed-in" ? account.state.userId : null;
  if (!id) { threads = []; badges = []; return Promise.resolve(); }
  fetching = Promise.all([
    forumsEnabled() ? followedThreads(20).then(t => t.filter(x => x.unread), () => threads) : Promise.resolve([]),
    badgesEnabled() ? playerBadges(id).then(l => l.filter(b => Date.now() - Date.parse(b.givenAt) < BADGE_NEWS_MS), () => badges) : Promise.resolve([]),
  ]).then(([t, b]) => {
    threads = t;
    badges = b;
    fetchedAt = Date.now();
  }).finally(() => { fetching = null; });
  return fetching;
}

const chatsWaiting = (s: SocialState) => s.friends.filter(f => (s.unread[f.id] ?? 0) > 0);
const countOf = (s: SocialState) => s.incoming.length + chatsWaiting(s).length + threads.length;

/** The bell for the top bar. */
export function notifyButton(): HTMLElement {
  const count = h("span", { class: "nc-count", hidden: true });
  const btn = h("button", { class: "qs-btn nc-btn", type: "button", "aria-label": "Notifications", title: "Notifications", "data-sfx": "", hidden: true },
    icon("bell", 20), count) as HTMLButtonElement;
  let last = -1;
  const draw = () => {
    const signedIn = accountsEnabled() && account.state.status === "signed-in";
    btn.hidden = !signedIn;
    const n = signedIn ? countOf(social.state) : 0;
    if (n === last) return;
    const more = n > last && last >= 0;
    last = n;
    count.hidden = !n;
    count.textContent = n > 9 ? "9+" : String(n);
    btn.setAttribute("aria-label", n ? `Notifications: ${n} new` : "Notifications");
    if (more) { btn.classList.remove("ring"); void btn.offsetWidth; btn.classList.add("ring"); }
  };
  social.subscribe(() => draw());
  account.subscribe(s => {
    if (s.status === "signed-in") void refresh(true).then(draw);
    else { threads = []; badges = []; draw(); }
  });
  window.addEventListener(ROUTE_EVENT, () => void refresh().then(draw));
  window.setInterval(() => { if (document.visibilityState === "visible") void refresh().then(draw); }, REFRESH_MS);
  btn.addEventListener("click", () => openCentre(() => draw()));
  return btn;
}

/** The panel itself, drawn again as things change while it's open. */
function openCentre(after: () => void): void {
  const d = new Dialog("Notifications", "nc");
  const body = h("div", { class: "nc-body" });
  d.set(h("header", { class: "nc-head" }, icon("bell", 22), h("h2", null, "Notifications")), body);
  // (a link inside takes you there, and the panel closes behind you)
  d.el.addEventListener("click", e => { if ((e.target as Element).closest("a[href]")) d.close(); });

  const section = (ic: string, title: string, rows: HTMLElement[]) =>
    h("section", { class: "nc-sec" }, h("h3", null, icon(ic, 16), title, h("span", null, String(rows.length))), h("div", { class: "nc-list" }, rows));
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
    if (threads.length) parts.push(section("forum", "Forum replies", threads.map(t =>
      h("a", { class: "nc-row", href: link(`forums/t/${t.id}`), "data-sfx": "nav" },
        h("span", { class: "nc-ic" }, icon("forum", 18)),
        h("span", { class: "nc-text" }, h("b", null, t.title), h("small", null, `${t.lastPostBy ? `${t.lastPostBy.display_name} replied` : "New replies"} · ${timeAgo(Date.parse(t.lastPostAt))}`))))));
    if (badges.length) parts.push(section("rank", "Badges", badges.map(b =>
      h("a", { class: "nc-row", href: link("profile"), "data-sfx": "nav" },
        h("span", { class: "nc-ins" }, insignia(b.badge.id, 40, b.badge.name)),
        h("span", { class: "nc-text" }, h("b", null, b.badge.name), h("small", null, `given to you ${timeAgo(Date.parse(b.givenAt))}`))))));
    body.replaceChildren(...(parts.length ? parts : [h("div", { class: "nc-empty" }, icon("check", 30), h("b", null, "You're all caught up"), h("span", null, "Friend requests, messages and replies to threads you follow show up here."))]));
  };

  draw(social.state);
  const off = social.subscribe(s => { if (d.el.isConnected) draw(s); });
  void refresh(true).then(() => { if (d.el.isConnected) { draw(social.state); after(); } });
  d.open(() => { queueMicrotask(off); after(); });
}
