/**
 * A player's mini gamercard: rest the pointer on a name or picture anywhere (the forums, the
 * activity, leaderboards, notifications, the friends list), or press and hold it on a phone, and a
 * small card opens beside it: their picture, name and badges, level, what they're doing, their
 * motto and favourite game, and a way to message them, add them, compare with them or see their
 * page. Anything marked `data-player="<username>"` has one. Only while you're signed in.
 */
import { account, accountsEnabled, avatarImg, social, timeAgo, type Friend } from "@joanagame/shared";
import { cardColor, cardOf, type CardInfo } from "@joanagame/shared/gamercard";
import { earnedTrophies, playerTrophies, trophyCounts, trophyScore } from "@joanagame/shared/trophies";
import { gameById } from "../catalog/catalog";
import { ROUTE_EVENT, link } from "../app/router";
import { nameInsignia } from "../views/badges";
import { h } from "./dom";
import { icon } from "./icons";
import { sfx } from "./sound";
import { toast } from "./toast";

interface Who {
  id: string;
  username: string;
  display_name: string;
  pic: number;
  joined?: string;
  level: number;
  card: CardInfo;
}

const OPEN_MS = 450;
const HOLD_MS = 520;
const CLOSE_MS = 220;
const KEEP_MS = 3 * 60e3;

const known = new Map<string, { at: number; who: Promise<Who | null> }>();

function lookUp(username: string): Promise<Who | null> {
  const key = username.toLowerCase();
  const k = known.get(key);
  if (k && Date.now() - k.at < KEEP_MS) return k.who;
  const who = (async (): Promise<Who | null> => {
    const me = account.state.profile;
    const p = me && me.username.toLowerCase() === key
      ? { id: me.id, username: me.username, display_name: me.display_name || me.username, pic: me.avatar.pic, joined: me.created_at }
      : await social.player(username);
    if (!p) return null;
    const mine = p.id === account.state.userId;
    const [won, card] = await Promise.all([
      mine ? Promise.resolve(earnedTrophies()) : playerTrophies(p.id).catch(() => null),
      cardOf(p.id).catch(() => ({ motto: null, favGame: null, color: null })),
    ]);
    return { ...p, level: trophyScore(trophyCounts(won ?? [])).level, card };
  })().catch(() => null);
  known.set(key, { at: Date.now(), who });
  return who;
}

let card: HTMLElement | null = null;
let anchor: HTMLElement | null = null;
let openTimer = 0;
let closeTimer = 0;
let shownFor = "";

function place(el: HTMLElement, at: HTMLElement): void {
  const r = at.getBoundingClientRect();
  const w = el.offsetWidth;
  const hgt = el.offsetHeight;
  const gap = 8;
  const below = r.bottom + gap + hgt <= window.innerHeight - 8 || r.top - gap - hgt < 8;
  const top = below ? Math.min(r.bottom + gap, window.innerHeight - hgt - 8) : r.top - gap - hgt;
  const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
  el.style.top = `${Math.max(8, Math.round(top))}px`;
  el.style.left = `${Math.round(left)}px`;
  el.classList.toggle("above", !below);
}

function statusOf(f: Friend | undefined): { text: string; on: boolean } | null {
  if (!f || f.status !== "friend") return null;
  if (f.online) {
    const g = f.playing ? gameById(f.playing) : undefined;
    return { text: g ? `Playing ${g.title}` : "Online", on: true };
  }
  return { text: f.lastSeen ? `Last seen ${timeAgo(Date.parse(f.lastSeen))}` : "Offline", on: false };
}

function draw(el: HTMLElement, who: Who): void {
  const me = who.id === account.state.userId;
  const f = social.state.friends.find(x => x.id === who.id);
  const friend = f?.status === "friend";
  const status = statusOf(f);
  const fav = who.card.favGame ? gameById(who.card.favGame) : undefined;
  const c = cardColor(who.card.color);
  if (c) { el.style.setProperty("--card-a", c.from); el.style.setProperty("--card-b", c.to); }
  else { el.style.removeProperty("--card-a"); el.style.removeProperty("--card-b"); }
  const profile = link(`players/${encodeURIComponent(who.username)}`);
  const add = h("button", {
    class: "btn btn-sm btn-accent", type: "button", "data-sfx": "pick",
    onclick: async () => {
      add.setAttribute("disabled", "");
      try {
        const r = await social.add(who.username);
        toast(r === "accepted" ? `You and ${who.display_name} are friends` : `Asked ${who.display_name} to be friends`, "good");
        if (r === "accepted") sfx("yay");
        add.replaceChildren(icon("check", 16), h("span", null, r === "accepted" ? "Friends" : "Asked"));
      } catch (e) {
        add.removeAttribute("disabled");
        toast((e as Error).message, "bad");
      }
    },
  }, icon("userPlus", 16), h("span", null, f?.status === "incoming" ? "Accept" : "Add friend"));
  el.setAttribute("aria-label", `${who.display_name}'s gamercard`);
  el.replaceChildren(
    h("div", { class: "pcard-top" },
      h("span", { class: `pcard-pic${status?.on ? " on" : ""}` }, avatarImg(who.pic, 64)),
      h("div", { class: "pcard-id" },
        h("b", { class: "pcard-name" }, h("span", null, who.display_name), nameInsignia(who.id, 18)),
        h("small", null, `@${who.username} · level ${who.level}`),
        status && h("small", { class: `pcard-status${status.on ? " on" : ""}` }, status.text))),
    (who.card.motto || fav) ? h("div", { class: "pcard-about" },
      who.card.motto && h("q", { class: "pcard-motto" }, who.card.motto),
      fav && h("span", { class: "pcard-fav" }, h("span", { class: "pcard-thumb", style: { backgroundImage: `url("${fav.coverSmall}")` }, "aria-hidden": "true" }), "Favourite: ", h("b", null, fav.title))) : "",
    h("div", { class: "pcard-acts" },
      !me && friend && h("a", { class: "btn btn-sm btn-accent", href: link(`social/${encodeURIComponent(who.username)}`), "data-sfx": "nav" }, icon("chat", 16), h("span", null, "Message")),
      !me && !friend && f?.status !== "outgoing" && add,
      !me && f?.status === "outgoing" && h("span", { class: "pcard-note" }, icon("clock", 14), "Asked to be friends"),
      !me && h("a", { class: "btn btn-sm", href: `${profile}?compare=1`, "data-sfx": "nav" }, icon("arrange", 16), h("span", null, "Compare")),
      h("a", { class: "btn btn-sm", href: profile, "data-sfx": "nav" }, icon("user", 16), h("span", null, me ? "Your page" : "Profile"))));
}

function close(now = false): void {
  window.clearTimeout(openTimer);
  window.clearTimeout(closeTimer);
  const go = () => {
    const el = card;
    card = null;
    anchor = null;
    shownFor = "";
    if (!el) return;
    el.classList.add("out");
    window.setTimeout(() => el.remove(), 140);
  };
  if (now) go();
  else closeTimer = window.setTimeout(go, CLOSE_MS);
}

function open(at: HTMLElement): void {
  const username = at.dataset.player;
  if (!username || !accountsEnabled() || account.state.status !== "signed-in") return;
  window.clearTimeout(closeTimer);
  if (card && shownFor === username.toLowerCase() && anchor === at) return;
  close(true);
  anchor = at;
  shownFor = username.toLowerCase();
  const el = h("div", { class: "pcard", role: "dialog", "aria-label": "Gamercard" },
    h("div", { class: "pcard-top" }, h("span", { class: "pcard-pic ghost" }), h("div", { class: "pcard-id" }, h("i", { class: "pcard-line" }), h("i", { class: "pcard-line short" }))));
  el.addEventListener("pointerenter", () => window.clearTimeout(closeTimer));
  el.addEventListener("pointerleave", e => { if ((e as PointerEvent).pointerType === "mouse") close(); });
  el.addEventListener("click", e => { if ((e.target as Element).closest("a[href]")) close(true); });
  document.body.append(el);
  card = el;
  place(el, at);
  void lookUp(username).then(who => {
    if (card !== el) return;
    if (!who) return close(true);
    draw(el, who);
    place(el, at);
  });
}

/** Start: one listener for the whole page. */
export function startPlayerCards(): void {
  const target = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>("[data-player]") ?? null;
  document.addEventListener("pointerover", e => {
    if (e.pointerType !== "mouse") return;
    const at = target(e);
    if (!at) return;
    window.clearTimeout(openTimer);
    if (card && anchor === at) { window.clearTimeout(closeTimer); return; }
    openTimer = window.setTimeout(() => { if (at.matches(":hover")) open(at); }, card ? 120 : OPEN_MS);
  });
  document.addEventListener("pointerout", e => {
    if (e.pointerType !== "mouse") return;
    const at = target(e);
    if (!at) return;
    const to = e.relatedTarget as Node | null;
    if (to && (at.contains(to) || card?.contains(to))) return;
    window.clearTimeout(openTimer);
    if (anchor === at) close();
  });
  // a phone: press and hold
  let held = false;
  let holdTimer = 0;
  document.addEventListener("pointerdown", e => {
    if (card && !card.contains(e.target as Node) && !target(e)) close(true);
    if (e.pointerType === "mouse") return;
    const at = target(e);
    if (!at) return;
    held = false;
    window.clearTimeout(holdTimer);
    holdTimer = window.setTimeout(() => { held = true; open(at); navigator.vibrate?.(8); }, HOLD_MS);
  }, { passive: true });
  const cancelHold = () => window.clearTimeout(holdTimer);
  document.addEventListener("pointerup", cancelHold, { passive: true });
  document.addEventListener("pointercancel", cancelHold, { passive: true });
  document.addEventListener("pointermove", e => { if (e.pointerType !== "mouse" && Math.abs(e.movementX) + Math.abs(e.movementY) > 6) cancelHold(); }, { passive: true });
  // (the press that opened it doesn't also follow the link, or open the phone's own menu)
  document.addEventListener("click", e => { if (held && target(e)) { e.preventDefault(); e.stopPropagation(); held = false; } }, true);
  document.addEventListener("contextmenu", e => { if (target(e) && (held || card)) e.preventDefault(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && card) close(true); });
  window.addEventListener("scroll", () => { if (card) close(true); }, { passive: true, capture: true });
  window.addEventListener("resize", () => { if (card) close(true); });
  window.addEventListener(ROUTE_EVENT, () => close(true));
}
