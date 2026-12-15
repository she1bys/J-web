import { account } from "@joanagame/shared";
import {
  BADGES, BADGE_GROUPS, BADGE_NOTE_MAX, arrangeBadges, badgeOrder, badgesEnabled, badgesOf, giveBadge, markBadgesSeen, newBadges, onBadgeGiven,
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
 * A player's badges, in their order: each its picture and name, and its details when pressed.
 * Moderators can give more, and take one back from its details; the player (or a moderator) can
 * arrange them. `changed` is told after either (to redraw the name's insignia). Shown
 * only when they hold one, or to a moderator.
 */
export function badgeCard(user: { id: string; display_name: string }, mine = false, changed?: () => void): HTMLElement {
  const box = h("section", { class: "card card-pad bd-card", "aria-label": mine ? "Your badges" : `${user.display_name}'s badges` });
  const drop = () => (box.parentElement?.matches(".section") ? box.parentElement : box).remove();
  if (!badgesEnabled()) { queueMicrotask(drop); return box; }

  const draw = () => void Promise.all([playerBadges(user.id), amModerator()]).then(([list, mod]) => {
    if (!list.length && !mod) { drop(); return; }
    const after = () => { draw(); changed?.(); };
    const give = mod && h("button", { class: "btn btn-sm bd-give-btn", type: "button", title: "Give badges", "aria-label": "Give badges", onclick: () => giveBox(user, list, after) },
      icon("plus", 16), h("span", { class: "bd-btn-label" }, "Give badges"));
    const self = mine || (account.state.status === "signed-in" && account.state.userId === user.id);
    const arrange = (self || mod) && list.length > 1 && h("button", {
      class: "btn btn-sm bd-give-btn", type: "button", title: "Arrange badges", "aria-label": "Arrange badges", onclick: () => arrangeBox(user, list, self, after),
    }, icon("arrange", 16), h("span", { class: "bd-btn-label" }, "Arrange"));
    box.replaceChildren(
      h("h2", { class: "card-title" }, icon("rank", 20), "Badges",
        list.length ? h("small", null, list.length === 1 ? "1 badge" : `${list.length} badges`) : null, arrange, give),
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

// ——— arranging them (the player, or a moderator)

/** Put a player's badges in the order they're shown: drag them, or move them with the arrows. */
function arrangeBox(user: { id: string; display_name: string }, held: readonly PlayerBadge[], self: boolean, done: () => void): void {
  const d = new Dialog("Arrange badges", "bd-arrange");
  let order = [...held];
  const list = h("ol", { class: "bd-arr-list", "aria-label": "Badges, in order" });
  const save = h("button", { class: "btn btn-accent", type: "button" }, icon("check", 18), "Save");
  let dragging: PlayerBadge | null = null;

  const move = (b: PlayerBadge, to: number, focus?: "up" | "down") => {
    const from = order.indexOf(b);
    if (to < 0 || to >= order.length || to === from) return;
    order.splice(from, 1);
    order.splice(to, 0, b);
    sfx("pick");
    draw();
    if (focus) {
      // (keep the arrow pressed in focus; at the end of the list, the other one)
      const row = list.children[to] as HTMLElement | undefined;
      const btn = row?.querySelector<HTMLButtonElement>(`.bd-arr-${focus}:not(:disabled)`) ?? row?.querySelector<HTMLButtonElement>("button:not(:disabled)");
      btn?.focus();
    }
  };
  const draw = () => {
    list.replaceChildren(...order.map((b, i) => {
      const row = h("li", { class: "bd-arr-row", draggable: "true" },
        h("span", { class: "bd-arr-grip", "aria-hidden": "true" }, icon("grip", 18)),
        h("span", { class: "bd-arr-n", "aria-hidden": "true" }, String(i + 1)),
        insignia(b.badge.id, 40, ""),
        h("span", { class: "bd-arr-name" }, h("b", null, b.badge.name), h("small", null, b.badge.group === "honor" ? "Honor" : `${b.badge.short} · ${b.badge.grade}`)),
        h("button", {
          class: "icon-btn bd-arr-up", type: "button", disabled: i === 0, "aria-label": `Move ${b.badge.name} up`, title: "Move up", "data-sfx": "",
          onclick: () => move(b, i - 1, "up"),
        }, icon("up", 18)),
        h("button", {
          class: "icon-btn bd-arr-down", type: "button", disabled: i === order.length - 1, "aria-label": `Move ${b.badge.name} down`, title: "Move down", "data-sfx": "",
          onclick: () => move(b, i + 1, "down"),
        }, icon("down", 18)));
      row.addEventListener("dragstart", e => {
        dragging = b;
        row.classList.add("dragging");
        e.dataTransfer?.setData("text/plain", b.badge.id);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
      });
      row.addEventListener("dragend", () => { dragging = null; row.classList.remove("dragging"); });
      row.addEventListener("dragover", e => {
        if (!dragging || dragging === b) return;
        e.preventDefault();
        move(dragging, order.indexOf(b));
      });
      row.addEventListener("drop", e => e.preventDefault());
      return row;
    }));
  };
  draw();

  save.addEventListener("click", async () => {
    if (await act(save, () => arrangeBadges(user.id, order.map(b => b.badge.id)), "Badges arranged")) {
      d.close();
      done();
    }
  });
  d.set(h("h2", null, self ? "Arrange your badges" : `Arrange ${user.display_name}'s badges`),
    h("p", { class: "bd-arr-hint" }, "Drag them, or use the arrows. They're shown on the profile in this order."),
    list,
    h("div", { class: "dialog-actions" },
      h("button", {
        class: "btn bd-arr-reset", type: "button", title: "Put them back in rank order",
        onclick: () => { order = [...held].sort((a, b) => badgeOrder({ ...a, place: null }, { ...b, place: null })); sfx("pick"); draw(); },
      }, "Senior first"),
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Cancel"),
      save));
  d.open();
  list.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
}

// ——— giving them (moderators)

/**
 * Pick one badge or several (the next rank up from their senior one, to start with), add a note
 * (it goes with each), and give them.
 */
export function giveBox(user: { id: string; display_name: string }, held: readonly PlayerBadge[], done: () => void): void {
  const d = new Dialog("Give badges", "bd-give");
  const has = new Set(held.map(b => b.badge.id));
  const top = topBadge(held);
  const ranks = BADGES.filter(b => b.group !== "honor");
  const first = top ? ranks[ranks.findIndex(b => b.id === top.badge.id) + 1] : ranks[0];
  /** the choices in the order they're shown: honors highest first, ranks junior to senior */
  const order = BADGE_GROUPS.flatMap(g => {
    const list = BADGES.filter(b => b.group === g.id);
    return g.id === "honor" ? [...list].reverse() : list;
  });
  const chosen = new Set<string>(first ? [first.id] : []);
  let current = first?.id ?? order[0]!.id; // the one keys move from

  const chosenLine = h("div", { class: "bd-chosen", "aria-live": "polite" });
  const note = h("textarea", { class: "fm-area bd-note-in", rows: "2", maxlength: String(BADGE_NOTE_MAX), placeholder: "Why they've earned it (optional)" });
  const count = h("small", { class: "bd-count" });
  const giveBtn = h("button", { class: "btn btn-accent", type: "button" });
  const opts = new Map<string, HTMLButtonElement>();

  const picked = () => order.filter(b => chosen.has(b.id));
  const show = () => {
    for (const [id, el] of opts) {
      el.classList.toggle("on", chosen.has(id));
      el.setAttribute("aria-checked", String(chosen.has(id)));
      el.tabIndex = id === current ? 0 : -1;
    }
    const list = picked();
    giveBtn.disabled = !list.length;
    giveBtn.replaceChildren(icon("rank", 18), list.length > 1 ? `Give ${list.length} badges` : "Give badge");
    const again = list.filter(b => has.has(b.id));
    const heldNote = again.length ? (again.length === list.length && list.length === 1
      ? "already held: giving it again changes the note"
      : `${again.map(b => b.name).join(", ")} already held: giving again changes the note`) : "";
    if (!list.length) chosenLine.replaceChildren(h("span", null, "Choose one badge or more"));
    else if (list.length === 1) {
      const b = list[0]!;
      chosenLine.replaceChildren(insignia(b.id, 44), h("span", null, h("b", null, b.name), h("small", null, heldNote ? `${describe(b)} · ${heldNote}` : describe(b))));
    } else {
      chosenLine.replaceChildren(
        h("span", { class: "bd-chosen-many", "aria-hidden": "true" }, list.slice(0, 6).map(b => insignia(b.id, 36, "")), list.length > 6 && h("i", null, `+${list.length - 6}`)),
        h("span", null, h("b", null, `${list.length} badges`), h("small", null, list.map(b => b.name).join(", ") + (heldNote ? ` · ${heldNote}` : ""))));
    }
  };
  const toggle = (b: BadgeInfo) => {
    if (chosen.has(b.id)) chosen.delete(b.id); else chosen.add(b.id);
    current = b.id;
    sfx("pick");
    show();
  };
  const countNote = () => { count.textContent = `${note.value.length} / ${BADGE_NOTE_MAX}`; };
  note.addEventListener("input", countNote);
  countNote();

  // (one set of choices: arrow keys move along it; Space or Enter picks)
  const onKey = (e: KeyboardEvent, b: BadgeInfo) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    current = order[(order.indexOf(b) + step + order.length) % order.length]!.id;
    show();
    opts.get(current)?.focus();
  };

  const groups = BADGE_GROUPS.map(g => h("div", { class: "bd-group" },
    h("h3", null, g.title),
    h("div", { class: "bd-pick" }, order.filter(b => b.group === g.id).map(b => {
      const el = h("button", {
        class: `bd-opt${has.has(b.id) ? " held" : ""}`, type: "button", role: "checkbox", "aria-checked": "false",
        "aria-label": `${b.name}, ${b.group === "honor" ? "honor" : b.grade}${has.has(b.id) ? ", already held" : ""}`, title: b.name, "data-sfx": "",
        onclick: () => toggle(b), onkeydown: (e: KeyboardEvent) => onKey(e, b),
      }, insignia(b.id, 48, b.name), h("small", null, b.short), has.has(b.id) && h("i", { class: "bd-held", "aria-hidden": "true" }, icon("check", 12)));
      opts.set(b.id, el);
      return el;
    }))));

  giveBtn.addEventListener("click", async () => {
    const list = picked();
    if (!list.length) return;
    let given = 0;
    const ok = await act(giveBtn, async () => {
      for (const b of list) { await giveBadge(user.id, b.id, note.value); given++; }
    }, list.length === 1 ? `${user.display_name} now holds ${list[0]!.name}` : `${user.display_name} now holds ${list.length} more badges`);
    if (ok) {
      sfx("yay");
      d.close();
      done();
    } else if (given) {
      // (some went through before one failed: show them, and leave the rest picked)
      for (const b of list.slice(0, given)) chosen.delete(b.id);
      show();
      done();
    }
  });

  d.set(h("h2", null, `Give ${user.display_name} badges`),
    h("p", { class: "bd-arr-hint" }, "Pick one or more."),
    h("div", { class: "bd-groups", role: "group", "aria-label": "Badges" }, groups),
    chosenLine,
    h("label", { class: "fm-field bd-note-field" }, h("span", null, "Note", count), note),
    h("div", { class: "dialog-actions" },
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Cancel"),
      giveBtn));
  show();
  d.open();
  opts.get(current)?.focus({ preventScroll: true });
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

