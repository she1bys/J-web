import {
  AVATARS, AVATAR_GROUPS, DISPLAY_NAME_MAX, account, accountStats, accountsEnabled, avatarImg, avatarInfo, cleanDisplayName, formatPlayTime,
  AVATAR_EVENT, localStats, myAvatar, recentActivity, saveMyAvatar, social, timeAgo, type AvatarPic, type GameStats,
} from "@joanagame/shared";
import { forumActivity, forumsEnabled } from "@joanagame/shared/forums";
import { GAMES, formatDate, gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { openAuth } from "../components/authDialog";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { reducedMotion } from "../components/motion";
import { onPadButton } from "../components/gamepad";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { TROPHY_POINTS, TROPHY_TIERS, trophyScore, trophySvg, type TrophyTier } from "../components/trophy";
import { TROPHY_SETS, earnedTrophies, trophyCounts, trophyDef, type EarnedTrophy } from "@joanagame/shared/trophies";
import { gameProgressList, latestShelf } from "../components/trophyList";
import { accountUnlocks, bg, empty, shortTime, type View } from "./parts";
import { pivot } from "../components/pivot";
import { ghostBlock, ghostRows } from "../components/ghost";
import { badgeCard, nameInsignia } from "./badges";
import { aboutLine, cardEditor, tintCard } from "./cardBits";
import { cardOf, cardsReady, type CardInfo } from "@joanagame/shared/gamercard";


function gameStatsList(stats: Record<string, GameStats>, other?: string): HTMLElement {
  const rows = Object.values(stats).filter(s => gameById(s.game)).sort((a, b) => b.play_seconds - a.play_seconds);
  const most = Math.max(1, rows[0]?.play_seconds ?? 0);
  if (!rows.length) return other
    ? empty("grid", "Nothing played yet", `${other}'s games and play time will show up here.`)
    : empty("grid", "Nothing played yet", "Your games and play time will show up here.", h("a", { class: "btn btn-sm", href: link("games") }, "Find a game"));
  return h("div", null, rows.map(s => {
    const g = gameById(s.game)!;
    return h("a", { class: "game-stat", href: link(`games/${g.id}`), "data-sfx": "nav" },
      h("span", { class: "thumb", style: bg(g.coverSmall) }),
      h("span", null, h("b", null, g.title),
        h("small", null, `${s.sessions} ${s.sessions === 1 ? "session" : "sessions"}${s.last_played ? ` · ${timeAgo(new Date(s.last_played).getTime())}` : ""}`),
        // (how its play time measures up to your most played game's)
        h("span", { class: "gs-bar", "aria-hidden": "true" }, h("i", { style: { width: `${Math.max(4, Math.round((s.play_seconds / most) * 100))}%` } }))),
      h("b", { class: "stat-time" }, formatPlayTime(s.play_seconds, !!s.last_played)));
  }));
}

/** Play time, sessions and games tried, then each game. `other`: whose they are, when not yours. */
export function statsCard(load: Promise<Record<string, GameStats>>, title: string, other?: string): HTMLElement {
  const tiles = h("div", { class: "stats" });
  const list = h("div", null, ghostRows(3));
  void load.then(s => {
    const all = Object.values(s);
    tiles.replaceChildren(
      h("div", { class: "stat" }, h("b", null, shortTime(all.reduce((t, x) => t + x.play_seconds, 0))), h("span", null, "Play time")),
      h("div", { class: "stat" }, h("b", null, String(all.reduce((t, x) => t + x.sessions, 0))), h("span", null, "Sessions")),
      h("div", { class: "stat" }, h("b", null, `${all.filter(x => gameById(x.game)).length}/${GAMES.length}`), h("span", null, "Games tried")));
    list.replaceChildren(gameStatsList(s, other));
  });
  return h("section", { class: "card card-pad" }, h("h2", { class: "card-title" }, icon("clock", 20), title), tiles, list);
}

/**
 * Your trophies, in the Xbox 360 dashboard's way. Across the top, your trophy score (each trophy
 * adds its points, like a gamerscore), the level it makes with a bar to the next, and how many you
 * have. Under it a silver tile for each kind, platinum to bronze: the trophy in a glossy black orb
 * lit in its metal's colour, a light sweeping its glass when you point at it, and a grey caption bar
 * with how many you have (green and glowing on the one you're on). Pressing a tile slides open its
 * card: the trophy big, what it's worth and how rare it is. Under them the shelf your latest trophies
 * go on, like the achievements list (until you have some, it holds the shapes of locked ones), and
 * each game's progress. The games award them (@joanagame/shared/trophies).
 */
const TIER_NOTES: Record<TrophyTier, string> = {
  platinum: "The rarest of all, and the top of every collection.",
  gold: "Hard won. Few players have many.",
  silver: "Takes some doing.",
  bronze: "The first steps, and the most common.",
};
export function trophyCase(earned: EarnedTrophy[] = [], other?: string, o: { summary?: boolean } = {}): HTMLElement {
  const counts = trophyCounts(earned);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const ofTier = (tier: TrophyTier) => TROPHY_SETS.reduce((n, s) => n + s.trophies.filter(t => t.tier === tier).length, 0);
  const { score, level, along, toNext } = trophyScore(counts);
  const orbOf = (tier: TrophyTier, size: number, cls = "tt-orb") => {
    const orb = h("span", { class: cls, "aria-hidden": "true" });
    orb.innerHTML = trophySvg(tier, size);
    return orb;
  };

  // the strip across the top: score, level, count
  const summary = h("div", { class: "tc-summary" },
    h("div", { class: "tc-score" }, h("span", { class: "tc-score-mark", "aria-hidden": "true" }, icon("trophy", 20)),
      h("b", null, score.toLocaleString()), h("span", null, "trophy score")),
    h("div", { class: "tc-level" },
      h("div", { class: "tc-level-top" }, h("b", null, `level ${level}`), h("span", null, `${toNext} pts to level ${level + 1}`)),
      h("div", { class: "tc-meter", role: "progressbar", "aria-label": `Level ${level}`, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(along * 100)) },
        h("span", { style: { "--along": String(along) } }))),
    h("div", { class: "tc-count" }, h("b", null, String(total)), h("span", null, total === 1 ? "trophy" : "trophies")));

  // a kind's own card, opened by pressing its tile
  // (the card sits in a box of its own that folds to nothing: the card's padding can't)
  const fold = h("div", { class: "tc-fold" });
  const detail = h("div", { class: "tc-detail", inert: true }, fold);
  let openTier: TrophyTier | null = null;
  let emptyAt = 0;
  const close = (focusTile = true) => {
    if (!openTier) return false;
    const was = buttons[TROPHY_TIERS.findIndex(t => t.tier === openTier)];
    openTier = null;
    for (const b of buttons) b.setAttribute("aria-expanded", "false");
    detail.classList.remove("open");
    detail.inert = true;
    sfx("close");
    // (emptied once it has folded away, so nothing of it is left to read or reach)
    window.clearTimeout(emptyAt);
    emptyAt = window.setTimeout(() => { if (!openTier) fold.replaceChildren(); }, reducedMotion() ? 0 : 420);
    if (focusTile && detail.contains(document.activeElement)) was?.focus({ preventScroll: true });
    return true;
  };
  const show = (tier: TrophyTier, btn: HTMLButtonElement) => {
    if (openTier === tier) { close(); return; }
    const switching = openTier !== null;
    openTier = tier;
    window.clearTimeout(emptyAt);
    for (const b of buttons) b.setAttribute("aria-expanded", String(b === btn));
    detail.classList.add("open");
    detail.inert = false;
    const { name } = TROPHY_TIERS.find(t => t.tier === tier)!;
    detail.dataset.tier = tier;
    // (on a phone it opens below the screen: bring it up, clear of the tabs)
    window.setTimeout(() => {
      const r = detail.getBoundingClientRect(), room = window.innerHeight - 96;
      if (r.bottom > room) window.scrollBy({ top: Math.min(r.bottom - room, r.top - 70), behavior: reducedMotion() ? "auto" : "smooth" });
    }, 420);
    const share = total ? Math.round((counts[tier] / total) * 100) : 0;
    fold.replaceChildren(h("div", { class: `tc-detail-in tt-${tier}${switching ? " switched" : ""}` },
      h("button", { class: "tc-close", type: "button", "aria-label": "Close", title: "Close (Esc)", "data-sfx": "", onclick: () => close() }, icon("x", 18)),
      h("div", { class: "tc-detail-stage" }, orbOf(tier, 150, "tt-orb tt-orb-big")),
      h("div", { class: "tc-detail-text" },
        h("h3", null, `${name} trophy`),
        h("p", null, TIER_NOTES[tier]),
        h("ul", { class: "tc-facts", role: "list" },
          h("li", null, h("b", null, `${TROPHY_POINTS[tier]}`), h("span", null, "points each")),
          h("li", null, h("b", null, String(counts[tier])), h("span", null, other ? `${other} has` : "you have")),
          h("li", null, h("b", null, String(counts[tier] * TROPHY_POINTS[tier])), h("span", null, "points from these")),
          h("li", null, h("b", null, `${share}%`), h("span", null, "of the collection"))),
        h("p", { class: "tc-how" }, icon("info", 16), h("span", null, `${counts[tier]} of the ${ofTier(tier)} there are across the games. Each game's page lists them, and how to win them.`)))));
  };

  const buttons: HTMLButtonElement[] = [];
  const tiles = TROPHY_TIERS.map(({ tier, name }, i) => {
    const btn = h("button", {
      class: `tt tt-${tier}`, type: "button", "aria-expanded": "false", "data-sfx": "pick", style: { "--i": String(i) },
      "aria-label": `${name} trophies: ${counts[tier]}, ${TROPHY_POINTS[tier]} points each`,
    },
      h("span", { class: "tt-stage" }, orbOf(tier, 80), h("span", { class: "tt-pts" }, `${TROPHY_POINTS[tier]} pts`)),
      h("span", { class: "tt-bar", "aria-hidden": "true" }, h("span", null, name.toLowerCase()), h("b", null, String(counts[tier])))) as HTMLButtonElement;
    btn.addEventListener("click", () => show(tier, btn));
    buttons.push(btn);
    return h("li", null, btn);
  });

  // the shelf: locked shapes until there are trophies to put on it
  const ghosts: TrophyTier[] = ["bronze", "silver", "bronze", "gold", "silver", "platinum"];
  const shelf = h("ul", { class: "tl-shelf", role: "list", "aria-hidden": "true" }, ghosts.map((tier, i) =>
    h("li", { class: "tl-ghost", style: { "--i": String(i) } }, orbOf(tier, 46, "tl-ghost-pic"), h("span", { class: "tl-lock" }, icon("lock", 14)))));

  // Esc, or B on a controller, folds the card away (and the choice goes back to its tile)
  const keys = (e: KeyboardEvent) => {
    if (!card.isConnected) return void window.removeEventListener("keydown", keys);
    if (e.key === "Escape" && !document.querySelector("dialog[open]") && close()) e.preventDefault();
  };
  window.addEventListener("keydown", keys);
  const offB = onPadButton(b => {
    if (!card.isConnected) { offB(); return false; }
    return b === "b" && close();
  });

  const card = h("section", { class: "card card-pad trophy-card" },
    h("h2", { class: "card-title" }, icon("trophy", 20), "Trophies", h("span", { class: "tc-total" }, `${total} earned`)),
    o.summary !== false && summary,
    h("ul", { class: "tt-row", role: "list", "data-pad-row": "" }, tiles),
    detail,
    h("p", { class: "tl-head" }, "latest trophies"),
    total === 0
      ? h("div", { class: "tl-empty" }, shelf,
        h("p", { class: "tl-text" }, h("b", null, "No trophies yet"), h("small", null, other ? `${other} hasn't earned any yet. Their latest ones will show here.` : "Play games to earn them. Your latest ones will show up on this shelf.")))
      : latestShelf(earned),
    h("p", { class: "tl-head" }, "by game"),
    gameProgressList(earned));
  return card;
}

/**
 * Your gamercard: your avatar, big, on a stage lit in its own colour, with your name, @username
 * and trophy badges beside it. That's all it shows until you want to change something: "Change
 * avatar" opens the pictures to choose from under your name (a choice saves by itself and flips
 * the card over to the new one), and "Edit name" opens a field for your display name.
 *
 * There are hundreds, so they come in groups (People, Faces, Robots & fun, Patterns), each a tab;
 * a group shows its packs one under another in a box of its own that scrolls, with a chip per pack
 * to jump to it. A group's tiles are only made when it's first opened, and each picture only
 * downloads as it scrolls into sight.
 */
function meCard(title: string, subtitle: HTMLElement, name?: string, extra?: HTMLElement, cardOwner?: string): HTMLElement {
  let pic = myAvatar();
  /** your gamercard's motto, favourite and colour (signed in, once read) */
  let cardNow: CardInfo | null = null;
  const about = h("div", { class: "me-about" });
  const card = h("div", { class: "me-avatar" });
  const caption = h("span", { class: "me-avatar-name" });
  const packLabel = h("span", { class: "me-avatar-pack" });
  const stage = h("div", { class: "me-stage" });
  const saved = h("span", { class: "saved", "aria-live": "polite" });
  const scroller = h("div", { class: "avatar-scroll", role: "radiogroup", "aria-label": "Your avatar" });
  const packNav = h("div", { class: "chips avatar-packnav", "aria-label": "Packs", "data-pad-row": "" });
  let timer = 0, fade = 0;
  /** a choice made here that isn't saved yet (so a change from elsewhere doesn't undo it) */
  let busy = false;
  const groupOf = (id: number) => Math.max(0, AVATAR_GROUPS.findIndex(g => g.packs.some(p => p.avatars.some(a => a.id === id))));
  const mark = () => {
    for (const b of scroller.querySelectorAll<HTMLElement>(".avatar-option")) {
      const on = b.dataset.pic === String(pic);
      b.setAttribute("aria-checked", String(on));
      b.toggleAttribute("data-pad-first", on); // (with a controller, the page starts on yours)
    }
  };
  const show = () => {
    const a = avatarInfo(pic);
    card.replaceChildren(avatarImg(pic, 240, "avatar-pic"));
    caption.textContent = a.name;
    packLabel.textContent = `${a.pack} pack`;
    stage.style.setProperty("--pic-a", a.colors[0]);
    stage.style.setProperty("--pic-b", a.colors[1]);
    delete stage.dataset.cardColor;
    if (cardNow) tintCard(stage, cardNow);
    mark();
  };
  const say = (text: string, cls = "") => {
    clearTimeout(fade);
    saved.className = `saved ${cls}`.trim();
    saved.replaceChildren(...(cls === "done" ? [icon("check", 16)] : []), text);
    if (cls === "done") fade = window.setTimeout(() => saved.classList.add("gone"), 2600);
  };
  /** Scroll the box (not the page) so `el` is in sight. (On a phone the box doesn't scroll on its own: the page does.) */
  const reveal = (el: HTMLElement, smooth: boolean, top = false) => {
    if (scroller.scrollHeight <= scroller.clientHeight + 1) {
      if (smooth) el.scrollIntoView({ block: top ? "start" : "nearest", behavior: "smooth" });
      return;
    }
    const box = scroller.getBoundingClientRect(), r = el.getBoundingClientRect();
    const at = r.top - box.top + scroller.scrollTop;
    const to = top ? at - 8 : r.top < box.top + 8 ? at - 8 : r.bottom > box.bottom - 8 ? at - scroller.clientHeight + r.height + 8 : null;
    if (to !== null) scroller.scrollTo({ top: Math.max(0, to), behavior: smooth ? "smooth" : "auto" });
  };
  const choose = (next: number, jump = false) => {
    if (next === pic) return;
    pic = next;
    openGroup(groupOf(next), false);
    show();
    if (jump) {
      const tile = scroller.querySelector<HTMLElement>(`.avatar-option[data-pic="${next}"]`);
      if (tile) reveal(tile, true);
    }
    card.classList.remove("flip");
    void card.offsetWidth; // (restart the flip)
    card.classList.add("flip");
    clearTimeout(timer);
    say("Saving…");
    busy = true;
    timer = window.setTimeout(async () => {
      try {
        await saveMyAvatar(pic);
        say("Saved in every game", "done");
      } catch (e) {
        say("");
        toast((e as Error).message, "bad");
      } finally {
        busy = false;
      }
    }, 400);
  };
  // Chosen somewhere else (another tab, another device): this page follows, live.
  const follow = () => {
    if (!stage.isConnected) {
      if (shown) stopFollowing();
      return;
    }
    shown = true;
    const now = myAvatar();
    if (busy || now === pic) return;
    pic = now;
    openGroup(groupOf(now), false);
    show();
    const tile = scroller.querySelector<HTMLElement>(`.avatar-option[data-pic="${now}"]`);
    if (tile) reveal(tile, true);
    card.classList.remove("flip");
    void card.offsetWidth;
    card.classList.add("flip");
  };
  let shown = false;
  const unAccount = account.subscribe(() => follow());
  window.addEventListener(AVATAR_EVENT, follow);
  const stopFollowing = () => {
    unAccount();
    window.removeEventListener(AVATAR_EVENT, follow);
  };
  const tile = (a: AvatarPic, i: number) => {
    const img = avatarImg(a.id, 120);
    img.loading = "lazy";
    return h("button", {
      type: "button", class: "avatar-option", role: "radio", "aria-label": `${a.name}, ${a.pack}`, title: a.name, "data-pic": String(a.id), "data-sfx": "pick",
      style: { "--i": String(Math.min(i, 15)) }, onclick: () => choose(a.id),
    }, img, h("span", { class: "avatar-option-name" }, a.name), h("span", { class: "avatar-tick" }, icon("check", 14)));
  };
  // Each group's packs, made the first time it opens.
  const made = new Map<number, HTMLElement>();
  const groupBox = (g: number) => {
    let box = made.get(g);
    if (!box) {
      box = h("div", { class: "avatar-group" }, ...AVATAR_GROUPS[g]!.packs.map(pack =>
        h("section", { class: "avatar-pack", "data-pack": pack.name, "aria-label": `${pack.name} pack` },
          h("h4", { class: "avatar-pack-head" }, h("b", null, pack.name), h("span", null, `${pack.avatars.length} · by ${pack.credit.by.replace(/ - .*$/, "")}`)),
          h("div", { class: "avatar-grid" }, ...pack.avatars.map(tile)))));
      made.set(g, box);
      scroller.append(box);
    }
    return box;
  };
  const tabs = AVATAR_GROUPS.map((g, i) => h("button", {
    type: "button", "aria-pressed": "false", "data-sfx": "tab", onclick: () => openGroup(i, true),
  }, g.name));
  let open = -1;
  const openGroup = (i: number, ripple: boolean) => {
    if (i === open) return;
    open = i;
    const box = groupBox(i);
    for (const [k, b] of made) {
      b.hidden = k !== i;
      b.classList.toggle("ripple", ripple && k === i);
    }
    mark();
    scroller.scrollTop = 0;
    tabs.forEach((t, k) => t.setAttribute("aria-pressed", String(k === i)));
    packNav.replaceChildren(...AVATAR_GROUPS[i]!.packs.map(pack => h("button", {
      type: "button", class: "chip-btn", "data-sfx": "tab",
      onclick: () => { const sec = box.querySelector<HTMLElement>(`[data-pack="${CSS.escape(pack.name)}"]`); if (sec) reveal(sec, true, true); },
    }, pack.name)));
  };
  const groupTabs = h("div", { class: "segmented avatar-tabs", "aria-label": "Avatar groups", "data-pad-row": "" }, ...tabs);
  const shuffle = h("button", {
    class: "btn btn-sm", type: "button", "data-sfx": "yay",
    onclick: () => {
      const others = AVATARS.filter(a => a.id !== pic);
      choose(others[Math.floor(Math.random() * others.length)]!.id, true);
    },
  }, icon("dice", 18), "Surprise me");
  show();

  const avatarPanel = h("div", { class: "me-edit-in" },
    h("div", { class: "avatar-row" },
      h("div", { class: "avatar-head" }, h("h3", null, "Your avatar"), h("span", { class: "avatar-count" }, `${AVATARS.length} to choose from`), groupTabs),
      packNav,
      scroller),
    h("div", { class: "me-foot", "data-pad-row": "" }, shuffle, saved));
  const namePanel = name === undefined ? null : nameForm(name);
  const panel = h("div", { class: "me-edit", inert: true });
  const card$ = h("section", { class: "card me-card" });
  const toggles: HTMLButtonElement[] = [];
  let opened: HTMLElement | null = null;
  /** Open one of the editors under your name (or close it, if it's the one open). */
  const openEditor = (which: HTMLElement | null, btn?: HTMLButtonElement) => {
    if (which === opened) which = null;
    opened = which;
    for (const t of toggles) t.setAttribute("aria-expanded", String(t === btn && !!which));
    card$.classList.toggle("editing-avatar", which === avatarPanel);
    panel.classList.toggle("open", !!which);
    panel.inert = !which;
    if (!which) return;
    panel.replaceChildren(which);
    // Bring it into sight once it has opened, if it opened below the screen (on a phone).
    window.setTimeout(() => {
      const r = panel.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 90) actions.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    }, 260);
    if (which === avatarPanel) {
      if (open < 0) openGroup(groupOf(pic), true);
      requestAnimationFrame(() => {
        const mine = scroller.querySelector<HTMLElement>(`.avatar-option[data-pic="${pic}"]`);
        if (mine) reveal(mine, false);
      });
    } else which.querySelector("input")?.focus({ preventScroll: true });
  };
  const toggle = (label: string, ic: string, target: HTMLElement) => {
    const b = h("button", { class: "btn btn-sm me-toggle", type: "button", "aria-expanded": "false", "data-sfx": "nav" }, icon(ic, 18), label) as HTMLButtonElement;
    b.addEventListener("click", () => openEditor(target, b));
    toggles.push(b);
    return b;
  };
  const avatarBtn = toggle("Change avatar", "palette", avatarPanel);
  // (tapping your picture opens the pictures too)
  const frame = h("button", { class: "me-avatar-frame", type: "button", "aria-label": "Change avatar", title: "Change avatar", "data-sfx": "nav", onclick: () => openEditor(avatarPanel, avatarBtn) }, card);
  namePanel?.addEventListener("me-close", () => openEditor(null));
  // your gamercard's motto, favourite game and colour (with 0014 run)
  const cardPanel = cardOwner ? h("div", { class: "me-card-edit" }) : null;
  const cardBtn = cardPanel && toggle("Edit card", "edit", cardPanel);
  if (cardBtn) cardBtn.hidden = true;
  const useCard = (c: CardInfo) => {
    cardNow = c;
    about.replaceChildren(...[aboutLine(c)].filter((x): x is HTMLElement => !!x));
    show();
  };
  if (cardOwner && cardPanel && cardBtn) {
    void cardOf(cardOwner, true).then(c => {
      if (!cardsReady()) return;
      cardBtn.hidden = false;
      useCard(c);
      cardPanel.replaceChildren(cardEditor(c, saved => { useCard(saved); openEditor(null); cardPanel.replaceChildren(cardEditor(saved, useCard)); }));
    });
  }
  const actions = h("div", { class: "me-actions", "data-pad-row": "" }, avatarBtn, namePanel && toggle("Edit name", "tag", namePanel), cardBtn);

  stage.append(h("div", { class: "me-spot" }), h("div", { class: "me-avatar-wrap" }, frame, h("div", { class: "me-floor" }),
    h("div", { class: "me-avatar-caption" }, caption, packLabel)));
  card$.append(
    stage,
    h("div", { class: "me-side" },
      h("div", { class: "me-name" }, h("h1", null, title), subtitle, about),
      trophyBadges(trophyCounts()),
      extra,
      actions,
      panel));
  return card$;
}

/**
 * Under your name, the rest of your gamercard: your level with its bar to the next (your trophy
 * score beside it), then one quiet line of play time, games played and (signed in) your friends:
 * how many, who's on, a tap to Social.
 */
function gamerLine(load: Promise<Record<string, GameStats>>, withFriends: boolean): HTMLElement {
  const time = h("b", null, "–"), games = h("b", null, "–");
  void load.then(st => {
    const all = Object.values(st).filter(x => gameById(x.game));
    time.textContent = shortTime(all.reduce((t, x) => t + x.play_seconds, 0));
    games.textContent = `${all.length}/${GAMES.length}`;
  }, () => {});
  const lvl = levelBlock(trophyCounts());
  const fact = (ic: string, value: HTMLElement, label: string) => h("li", null, icon(ic, 16), value, h("span", null, label));
  const line = h("ul", { class: "me-facts", role: "list", "aria-label": "Your gamercard" },
    fact("clock", time, "played"),
    fact("grid", games, "games"));
  const box = h("div", { class: "me-gamer" }, lvl, line);
  if (!withFriends) return box;
  const faces = h("span", { class: "gl-faces", "aria-hidden": "true" });
  const label = h("span", null, "friends");
  const count = h("b", null, "–");
  const friends = h("a", { class: "me-friends", href: link("social"), "data-sfx": "nav" }, icon("users", 16), count, label, faces);
  line.append(h("li", null, friends));
  let last = "";
  const off = social.subscribe(s => {
    if (!line.isConnected && last) return queueMicrotask(() => off());
    const on = s.friends.filter(f => f.online);
    const key = `${s.friends.length}:${on.map(f => f.id + f.pic).join()}`;
    if (key === last) return;
    last = key;
    count.textContent = String(s.friends.length);
    label.textContent = on.length ? `friends · ${on.length} on` : s.friends.length === 1 ? "friend" : "friends";
    friends.setAttribute("aria-label", `${s.friends.length} friends, ${on.length} online: go to Social`);
    faces.replaceChildren(...on.slice(0, 3).map(f => avatarImg(f.pic, 22)));
  });
  return box;
}

/** Level, its bar to the next, and the trophy score it comes from. */
export function levelBlock(counts: Record<TrophyTier, number>): HTMLElement {
  const { score, level, along, toNext } = trophyScore(counts);
  return h("div", { class: "me-level" },
    h("div", { class: "me-level-top" },
      h("b", null, `level ${level}`),
      h("span", null, h("b", null, score.toLocaleString()), " trophy score")),
    h("div", { class: "me-meter", role: "progressbar", "aria-label": `Level ${level}`, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(along * 100)) },
      h("span", { style: { "--along": String(along) } })),
    h("small", null, `${toNext} pts to level ${level + 1}`));
}

/**
 * What you've been up to lately, in three short columns: the games you played last, your newest
 * trophies, and your latest forum threads (each hidden while it has nothing).
 */
function recentStrip(userId: string | null): HTMLElement | null {
  return recentPanel({
    played: recentActivity().filter(a => gameById(a.game)).slice(0, 3).map(a => ({ game: a.game, detail: a.title, at: a.at })),
    trophies: earnedTrophies(),
    userId,
  });
}

/**
 * What someone's been up to lately, in three short columns: games played, newest trophies, latest
 * forum threads (a column only when it has something; the panel only when one does). `trophies`
 * may come later (another player's), and replaces the column when it does.
 */
export function recentPanel(o: { played: { game: string; detail: string; at: number }[]; trophies: EarnedTrophy[] | Promise<EarnedTrophy[] | null>; userId: string | null; title?: string }): HTMLElement {
  const col = (ic: string, title: string, rows: HTMLElement[], cls: string) =>
    h("div", { class: `mr-col ${cls}` }, h("h3", null, icon(ic, 16), title), h("div", { class: "mr-list" }, rows));
  const cols = h("div", { class: "mr-cols" });
  const strip = h("section", { class: "card card-pad me-recent", hidden: true },
    h("h2", { class: "card-title" }, icon("history", 18), o.title ?? "Recently"), cols);
  const show = () => { strip.hidden = !cols.childElementCount; };
  if (o.played.length) cols.append(col("history", "Played", o.played.map(a => {
    const g = gameById(a.game)!;
    return h("a", { class: "mr-row", href: link(`games/${g.id}`), "data-sfx": "nav" },
      h("span", { class: "mr-art", style: bg(g.coverSmall), "aria-hidden": "true" }),
      h("span", { class: "mr-text" }, h("b", null, g.title), h("small", null, `${a.detail} · ${timeAgo(a.at)}`)));
  }), "mr-played"));
  const putTrophies = (list: EarnedTrophy[]) => {
    const top = [...list].sort((a, b) => b.at - a.at).filter(t => trophyDef(t.game, t.id)).slice(0, 3);
    if (!top.length) return;
    const el = col("trophy", "Trophies", top.map(t => {
      const def = trophyDef(t.game, t.id)!;
      const pic = h("span", { class: "mr-trophy", "aria-hidden": "true" });
      pic.innerHTML = trophySvg(def.tier, 30);
      return h("a", { class: "mr-row", href: link(`games/${t.game}?tab=trophies`), "data-sfx": "nav" }, pic,
        h("span", { class: "mr-text" }, h("b", null, def.name), h("small", null, `${gameById(t.game)?.title ?? t.game} · ${timeAgo(t.at)}`)));
    }), "mr-trophies");
    const after = cols.querySelector(".mr-played");
    if (after) after.after(el); else cols.prepend(el);
    show();
  };
  if (Array.isArray(o.trophies)) putTrophies(o.trophies);
  else void o.trophies.then(l => l && putTrophies(l));
  if (o.userId && forumsEnabled()) {
    void forumActivity(o.userId, 3).then(f => {
      if (!f.latest.length) return;
      cols.append(col("forum", "Forums", f.latest.slice(0, 3).map(t =>
        h("a", { class: "mr-row", href: link(`forums/t/${t.id}`), "data-sfx": "nav" },
          h("span", { class: "mr-dot", "aria-hidden": "true" }, icon("forum", 16)),
          h("span", { class: "mr-text" }, h("b", null, t.title), h("small", null, `${t.replies} ${t.replies === 1 ? "reply" : "replies"} · ${timeAgo(Date.parse(t.lastPostAt))}`)))), "mr-forums"));
      show();
    }).catch(() => {});
  }
  show();
  return strip;
}

/** Your trophies as four small badges, one per kind, with how many you have of each. */
export function trophyBadges(counts: Record<TrophyTier, number> = { platinum: 0, gold: 0, silver: 0, bronze: 0 }): HTMLElement {
  return h("ul", { class: "me-badges", role: "list", "aria-label": "Trophies" }, TROPHY_TIERS.map(({ tier, name }) => {
    const pic = h("span", { class: "mb-pic", "aria-hidden": "true" });
    pic.innerHTML = trophySvg(tier, 30);
    return h("li", { class: `mb mb-${tier}`, title: `${name} trophies`, "aria-label": `${name} trophies: ${counts[tier]}` }, pic, h("b", { "aria-hidden": "true" }, String(counts[tier])));
  }));
}

/** The field for your display name, inside your gamercard. Saving (or Cancel) closes it. */
function nameForm(current: string): HTMLElement {
  const input = h("input", { id: "display-name", value: current, maxlength: DISPLAY_NAME_MAX, autocomplete: "nickname", enterkeyhint: "done" });
  const note = h("p", { class: "field-note" }, `Shown in games and to other players. Up to ${DISPLAY_NAME_MAX} characters.`);
  const save = h("button", { class: "btn btn-accent", type: "submit" }, icon("check", 18), "Save name");
  const close = () => form.dispatchEvent(new Event("me-close"));
  const cancel = h("button", { class: "btn", type: "button", onclick: () => { input.value = current; close(); } }, "Cancel");
  const form = h("form", { class: "form me-edit-in me-name-form" },
    h("div", { class: "field" }, h("label", { for: "display-name" }, "Display name"), input, note),
    h("div", { class: "me-foot", "data-pad-row": "" }, save, cancel));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const name = cleanDisplayName(input.value);
    if (!name) return void (note.textContent = "Enter a name");
    if (name === current) return close();
    save.disabled = true;
    try {
      await account.updateProfile({ display_name: name });
      toast("Name saved", "good");
      close();
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      save.disabled = false;
    }
  });
  return form;
}

export const ProfileView: View = ctx => {
  const s = ctx.account;
  if (s.status === "loading" && !s.profile) return h("div", { class: "page" }, ghostBlock(320, "card"));
  const signedIn = s.status === "signed-in" || (s.status === "loading" && !!s.profile);
  const p = signedIn ? s.profile : null;

  if (!p) {
    const canJoin = accountsEnabled();
    const local = Promise.resolve(localStats());
    return h("div", { class: "page" },
      meCard("Guest", h("p", { class: "muted" }, "Your avatar and progress are kept on this device."), undefined, gamerLine(local, false)),
      canJoin && h("section", { class: "card card-pad join-card" },
        h("div", null, h("h2", null, "Keep everything, everywhere"), h("p", null, "A free account keeps your games, trophies and play time in the cloud, and puts your name and avatar in every game.")),
        accountUnlocks(),
        h("div", { class: "join-actions" },
          h("button", { class: "btn btn-accent", type: "button", onclick: () => openAuth("signup") }, icon("heart", 18), "Make an account"),
          h("button", { class: "btn", type: "button", onclick: () => openAuth("signin") }, "Sign in"))),
      recentStrip(null),
      mePivots(ctx.route.query.get("tab"), local, "Played on this device"),
    );
  }
  const mine = accountStats();
  const card = meCard(p.display_name || p.username,
    h("p", { class: "muted" }, `@${p.username} · joined ${formatDate(p.created_at)}`), p.display_name, gamerLine(mine, true), s.userId ?? undefined);
  // (password, sign out and the rest live in Settings, a press away)
  card.querySelector(".me-actions")?.append(
    h("a", { class: "btn btn-sm", href: link("settings/account"), "data-sfx": "nav" }, icon("gear", 18), "Account settings"));
  // (your badges beside your name, as on your page)
  const name = card.querySelector(".me-name h1");
  const badgesBy = () => (s.userId ? nameInsignia(s.userId, 30) : null);
  if (name && s.userId) {
    const row = h("div", { class: "me-title-row" });
    name.replaceWith(row);
    row.append(name, badgesBy()!);
  }
  const redraw = () => { const b = badgesBy(); if (b) card.querySelector(".name-insignia")?.replaceWith(b); };
  return h("div", { class: "page" }, card,
    recentStrip(s.userId),
    s.userId && h("div", { class: "section" }, badgeCard({ id: s.userId, display_name: p.display_name || p.username }, true, redraw)),
    mePivots(ctx.route.query.get("tab"), mine, "Your games"));
};

/** Under your gamercard, your trophies and what you've played, one at a time. */
function mePivots(tab: string | null, stats: Promise<Record<string, GameStats>>, playedTitle: string): HTMLElement {
  const earned = earnedTrophies();
  return h("div", { class: "section" }, pivot([
    { id: "trophies", label: "Trophies", icon: "trophy", count: String(earned.length), build: () => trophyCase(earned, undefined, { summary: false }) },
    { id: "played", label: "Played", icon: "clock", build: () => statsCard(stats, playedTitle) },
  ], tab, { label: "Your profile", className: "me-pivot" }));
}
