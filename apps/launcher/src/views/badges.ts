import { account } from "@joanagame/shared";
import {
  BADGES, BADGE_GROUPS, BADGE_NOTE_MAX, badgesEnabled, badgesOf, giveBadge, markBadgesSeen, newBadges, onBadgeGiven,
  playerBadges, takeBadge, topBadge, topHonor, type BadgeInfo, type PlayerBadge,
} from "@joanagame/shared/badges";
import { amModerator } from "@joanagame/shared/forums";
import { formatDate } from "../catalog/catalog";
import { link } from "../app/router";
import { Dialog } from "../components/dialog";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { insignia } from "../components/insignia";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";

/**
 * Badges in the launcher: the insignia a player holds (on their profile), the one beside their name
 * (the senior one), giving and taking them (moderators), and the "promoted" pop-up when you're
 * given one. The insignia themselves are pictures (components/insignia.ts).
 */

/** "SSG · E-6", or what an honor is for. */
const describe = (b: BadgeInfo): string => (b.group === "honor" ? b.about : `${b.short} · ${b.grade}`);

/** Something that may fail: a message on the toast, and false. */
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

// ——— beside a name

/** The player's senior rank and highest honor, small, to sit beside their name (empty until known, or if none). */
export function nameInsignia(userId: string, px = 22): HTMLElement {
  const slot = h("span", { class: "name-insignia", hidden: true });
  if (!badgesEnabled() || !userId) return slot;
  void playerBadges(userId).then(list => fillInsignia(slot, list, px), () => undefined);
  return slot;
}

function fillInsignia(slot: HTMLElement, list: PlayerBadge[], px: number): void {
  const shown = [topBadge(list), topHonor(list)].filter((x): x is PlayerBadge => !!x);
  slot.hidden = !shown.length;
  slot.replaceChildren(...shown.map(x => insignia(x.badge.id, px, x.badge.name)));
  if (shown.length) slot.title = shown.map(x => x.badge.name).join(" · ");
  else slot.removeAttribute("title");
}

/** Fill in every `[data-insignia="<user id>"]` slot inside `root`, in one read. */
export function fillNameInsignia(root: ParentNode, px = 22): void {
  if (!badgesEnabled()) return;
  const slots = [...root.querySelectorAll<HTMLElement>("[data-insignia]")];
  if (!slots.length) return;
  void badgesOf(slots.map(s => s.dataset.insignia ?? "")).then(all => {
    for (const s of slots) fillInsignia(s, all.get(s.dataset.insignia ?? "") ?? [], px);
  }, () => undefined);
}

/** An empty slot for fillNameInsignia. */
export const insigniaSlot = (userId: string): HTMLElement => h("span", { class: "name-insignia", hidden: true, dataset: { insignia: userId } });

// ——— on a profile

/**
 * A player's badges, senior first: each its picture and name, and its details when pressed.
 * Moderators can give another, and take one back from its details. `changed` is told after either (to redraw the name's insignia). Shown
 * only when they hold one, or to a moderator.
 */
export function badgeCard(user: { id: string; display_name: string }, mine = false, changed?: () => void): HTMLElement {
  const box = h("section", { class: "card card-pad bd-card", "aria-label": mine ? "Your badges" : `${user.display_name}'s badges` });
  const drop = () => (box.parentElement?.matches(".section") ? box.parentElement : box).remove();
  if (!badgesEnabled()) { queueMicrotask(drop); return box; }

  const draw = () => void Promise.all([playerBadges(user.id), amModerator()]).then(([list, mod]) => {
    if (!list.length && !mod) { drop(); return; }
    const give = mod && h("button", { class: "btn btn-sm bd-give-btn", type: "button", onclick: () => giveBox(user, list, () => { draw(); changed?.(); }) },
      icon("plus", 16), "Give a badge");
    box.replaceChildren(
      h("h2", { class: "card-title" }, icon("rank", 20), "Badges",
        list.length ? h("small", null, list.length === 1 ? "1 badge" : `${list.length} badges`) : null, give),
      list.length
        ? h("div", { class: "bd-list", role: "list" }, list.map(b => badgeTile(user, b, mod, () => { draw(); changed?.(); })))
        : h("p", { class: "bd-none" }, `${user.display_name} hasn't been given a badge yet.`));
  }, drop);
  draw();
  return box;
}

/** A badge on a profile: its picture and its name. Pressed, its details. */
function badgeTile(user: { id: string; display_name: string }, b: PlayerBadge, mod: boolean, done: () => void): HTMLElement {
  return h("button", {
    class: `bd-tile bd-${b.badge.group}`, type: "button", role: "listitem", "aria-label": `${b.badge.name}: details`,
    onclick: () => badgeDetails(user, b, mod, done),
  }, insignia(b.badge.id, 76, ""), h("span", { class: "bd-tile-name" }, b.badge.name));
}

/** A badge's details: what it is, the note it came with, when; a moderator can take it back here. */
function badgeDetails(user: { id: string; display_name: string }, b: PlayerBadge, mod: boolean, done: () => void): void {
  const honored = b.badge.group === "honor";
  const d = new Dialog(b.badge.name, "bd-promo bd-detail");
  d.set(
    h("div", { class: "bd-promo-stage" }, insignia(b.badge.id, 132)),
    h("p", { class: "bd-promo-kicker" }, honored ? "Honor" : BADGE_GROUPS.find(g => g.id === b.badge.group)?.title ?? "Rank"),
    h("h2", null, b.badge.name),
    h("p", { class: `bd-promo-grade${honored ? " bd-about" : ""}` }, describe(b.badge)),
    b.note && h("q", { class: "bd-note" }, b.note),
    h("p", { class: "bd-promo-by" }, `Given ${formatDate(b.givenAt)}`),
    h("div", { class: "dialog-actions" },
      mod && h("button", {
        class: "btn btn-danger", type: "button",
        onclick: () => { d.close(); takeBox(user, b, done); },
      }, icon("trash", 18), "Take it back"),
      h("button", { class: "btn btn-accent", type: "button", onclick: () => d.close() }, "Close")));
  d.open();
}

function takeBox(user: { id: string; display_name: string }, b: PlayerBadge, done: () => void): void {
  const d = new Dialog("Take this badge back?", "confirm");
  d.set(h("h2", null, "Take this badge back?"),
    h("p", null, `${user.display_name} won't hold ${b.badge.name} any more.`),
    h("div", { class: "dialog-actions" },
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Keep it"),
      h("button", {
        class: "btn btn-danger", type: "button",
        onclick: async (e: Event) => {
          if (await act(e.currentTarget as HTMLButtonElement, () => takeBadge(user.id, b.badge.id), "Badge taken back")) { d.close(); done(); }
        },
      }, icon("trash", 18), "Take it back")));
  d.open();
}

// ——— giving one (moderators)

/** Pick a badge (the next one up from their senior badge, to start with), add a note, and give it. */
export function giveBox(user: { id: string; display_name: string }, held: readonly PlayerBadge[], done: () => void): void {
  const d = new Dialog("Give a badge", "bd-give");
  const has = new Set(held.map(b => b.badge.id));
  const top = topBadge(held);
  const ranks = BADGES.filter(b => b.group !== "honor");
  let chosen: BadgeInfo | null = top ? ranks[ranks.findIndex(b => b.id === top.badge.id) + 1] ?? null : ranks[0] ?? null;
  /** the choices in the order they're shown: honors highest first, ranks junior to senior */
  const order = BADGE_GROUPS.flatMap(g => {
    const list = BADGES.filter(b => b.group === g.id);
    return g.id === "honor" ? [...list].reverse() : list;
  });

  const chosenLine = h("div", { class: "bd-chosen", "aria-live": "polite" });
  const note = h("textarea", { class: "fm-area bd-note-in", rows: "2", maxlength: String(BADGE_NOTE_MAX), placeholder: "Why they've earned it (optional)" });
  const count = h("small", { class: "bd-count" });
  const giveBtn = h("button", { class: "btn btn-accent", type: "button" }, icon("rank", 18), "Give badge");
  const opts = new Map<string, HTMLButtonElement>();

  const show = () => {
    for (const [id, el] of opts) {
      el.classList.toggle("on", id === chosen?.id);
      el.setAttribute("aria-checked", String(id === chosen?.id));
      el.tabIndex = id === (chosen?.id ?? order[0]!.id) ? 0 : -1;
    }
    giveBtn.disabled = !chosen;
    chosenLine.replaceChildren(...(chosen
      ? [insignia(chosen.id, 44), h("span", null, h("b", null, chosen.name), h("small", null,
          has.has(chosen.id) ? `${describe(chosen)} · already held: giving it again changes the note` : describe(chosen)))]
      : [h("span", null, "Choose a badge")]));
  };
  const pick = (b: BadgeInfo, focus = false) => {
    chosen = b;
    sfx("pick");
    show();
    if (focus) opts.get(b.id)?.focus();
  };
  const countNote = () => { count.textContent = `${note.value.length} / ${BADGE_NOTE_MAX}`; };
  note.addEventListener("input", countNote);
  countNote();

  // (one set of choices: arrow keys move along it, as in any radio group)
  const onKey = (e: KeyboardEvent, b: BadgeInfo) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = order[(order.indexOf(b) + step + order.length) % order.length]!;
    pick(next, true);
  };

  const groups = BADGE_GROUPS.map(g => h("div", { class: "bd-group" },
    h("h3", null, g.title),
    h("div", { class: "bd-pick" }, order.filter(b => b.group === g.id).map(b => {
      const el = h("button", {
        class: `bd-opt${has.has(b.id) ? " held" : ""}`, type: "button", role: "radio", "aria-checked": "false",
        "aria-label": `${b.name}, ${b.group === "honor" ? "honor" : b.grade}${has.has(b.id) ? ", already held" : ""}`, title: b.name, "data-sfx": "",
        onclick: () => pick(b), onkeydown: (e: KeyboardEvent) => onKey(e, b),
      }, insignia(b.id, 48, b.name), h("small", null, b.short), has.has(b.id) && h("i", { class: "bd-held", "aria-hidden": "true" }, icon("check", 12)));
      opts.set(b.id, el);
      return el;
    }))));

  giveBtn.addEventListener("click", async () => {
    const b = chosen;
    if (!b) return;
    if (await act(giveBtn, () => giveBadge(user.id, b.id, note.value), `${user.display_name} now holds ${b.name}`)) {
      sfx("yay");
      d.close();
      done();
    }
  });

  d.set(h("h2", null, `Give ${user.display_name} a badge`),
    h("div", { class: "bd-groups", role: "radiogroup", "aria-label": "Badge" }, groups),
    chosenLine,
    h("label", { class: "fm-field bd-note-field" }, h("span", null, "Note", count), note),
    h("div", { class: "dialog-actions" },
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Cancel"),
      giveBtn));
  show();
  d.open();
  opts.get(chosen?.id ?? "")?.focus({ preventScroll: true });
}

// ——— "You've been promoted"

let showing = false;

/** The pop-up for badges you've just been given: the best one large (an honor before a rank), with its note. */
function promoted(user: string, fresh: PlayerBadge[], all: PlayerBadge[]): void {
  const best = topHonor(fresh) ?? topBadge(fresh)!;
  const honored = best.badge.group === "honor";
  showing = true;
  const d = new Dialog("You've been given a badge", "bd-promo");
  d.openSfx = "yay";
  d.set(
    h("div", { class: "bd-promo-stage" }, h("span", { class: "bd-promo-rays", "aria-hidden": "true" }), insignia(best.badge.id, 132)),
    h("p", { class: "bd-promo-kicker" }, honored ? "You've been awarded" : best.badge.rank > 1 ? "You've been promoted" : "You've been given a badge"),
    h("h2", null, best.badge.name),
    h("p", { class: `bd-promo-grade${honored ? " bd-about" : ""}` }, describe(best.badge)),
    best.note && h("q", { class: "bd-note" }, best.note),
    h("p", { class: "bd-promo-by" }, best.givenBy ? `From ${best.givenBy}` : "From the moderators"),
    fresh.length > 1 && h("p", { class: "bd-promo-more" }, `And ${fresh.length - 1} more: see them on your profile.`),
    h("div", { class: "dialog-actions" },
      h("a", { class: "btn", href: link("profile"), "data-sfx": "nav", onclick: () => d.close() }, "See your badges"),
      h("button", { class: "btn btn-accent", type: "button", onclick: () => d.close() }, "Thanks!")));
  d.open(() => { showing = false; markBadgesSeen(user, all); });
}

/**
 * Watch for badges you're given: any since this device last looked (once the intro's out of the
 * way), and any given while the site is open. Follows sign-in and sign-out.
 */
export function watchBadges(delay: number): void {
  if (!badgesEnabled()) return;
  let user: string | null = null;
  let stop = () => {};
  const check = async () => {
    const id = user;
    if (!id || showing) return;
    try {
      const fresh = await newBadges();
      if (!fresh.length || id !== user || showing) return;
      promoted(id, fresh, await playerBadges(id));
    } catch { /* (no badges table yet, or offline: nothing to show) */ }
  };
  account.subscribe(s => {
    const id = s.status === "signed-in" ? s.userId : null;
    if (id === user) return;
    user = id;
    stop();
    stop = () => {};
    if (!id) return;
    window.setTimeout(() => void check(), delay);
    stop = onBadgeGiven(() => void check());
  });
}

