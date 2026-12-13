import {
  AVATARS, AVATAR_GROUPS, DISPLAY_NAME_MAX, account, accountStats, accountsEnabled, avatarImg, avatarInfo, cleanDisplayName, formatPlayTime,
  AVATAR_EVENT, localStats, myAvatar, saveMyAvatar, timeAgo, type AvatarPic, type GameStats,
} from "@joanagame/shared";
import { GAMES, formatDate, gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { openAuth } from "../components/authDialog";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { toast } from "../components/toast";
import { TROPHY_TIERS, trophySvg, type TrophyTier } from "../components/trophy";
import { bg, empty, sectionHead, shortTime, type View } from "./parts";


function gameStatsList(stats: Record<string, GameStats>, other?: string): HTMLElement {
  const rows = Object.values(stats).filter(s => gameById(s.game)).sort((a, b) => b.play_seconds - a.play_seconds);
  if (!rows.length) return other
    ? empty("grid", "Nothing played yet", `${other}'s games and play time will show up here.`)
    : empty("grid", "Nothing played yet", "Your games and play time will show up here.", h("a", { class: "btn btn-sm", href: link("games") }, "Find a game"));
  return h("div", null, rows.map(s => {
    const g = gameById(s.game)!;
    return h("a", { class: "game-stat", href: link(`games/${g.id}`), "data-sfx": "nav" },
      h("span", { class: "thumb", style: bg(g.coverSmall) }),
      h("span", null, h("b", null, g.title),
        h("small", null, `${s.sessions} ${s.sessions === 1 ? "session" : "sessions"}${s.last_played ? ` · ${timeAgo(new Date(s.last_played).getTime())}` : ""}`)),
      h("b", { class: "stat-time" }, formatPlayTime(s.play_seconds)));
  }));
}

/** Play time, sessions and games tried, then each game. `other`: whose they are, when not yours. */
export function statsCard(load: Promise<Record<string, GameStats>>, title: string, other?: string): HTMLElement {
  const tiles = h("div", { class: "stats" });
  const list = h("div", { class: "skeleton", style: { height: "80px" } });
  void load.then(s => {
    const all = Object.values(s);
    tiles.replaceChildren(
      h("div", { class: "stat" }, h("b", null, shortTime(all.reduce((t, x) => t + x.play_seconds, 0))), h("span", null, "Play time")),
      h("div", { class: "stat" }, h("b", null, String(all.reduce((t, x) => t + x.sessions, 0))), h("span", null, "Sessions")),
      h("div", { class: "stat" }, h("b", null, `${all.filter(x => gameById(x.game)).length}/${GAMES.length}`), h("span", null, "Games tried")));
    list.className = "";
    list.removeAttribute("style");
    list.replaceChildren(gameStatsList(s, other));
  });
  return h("section", { class: "card card-pad" }, h("h2", { class: "card-title" }, icon("clock", 20), title), tiles, list);
}

/**
 * Your trophies, in the Xbox 360 dashboard's way: a silver tile for each kind, platinum to bronze,
 * the trophy in a glossy orb lit in its metal's colour and a grey caption bar with how many you
 * have (green and glowing on the one you're on). Under them, the list your latest trophies go in,
 * like the console's achievements list. (How they're won comes later: everyone starts at none.)
 */
export function trophyCase(counts: Record<TrophyTier, number> = { platinum: 0, gold: 0, silver: 0, bronze: 0 }, other?: string): HTMLElement {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const tiles = TROPHY_TIERS.map(({ tier, name }) => {
    const orb = h("span", { class: "tt-orb", "aria-hidden": "true" });
    orb.innerHTML = trophySvg(tier, 80);
    return h("li", { class: `tt tt-${tier}`, tabindex: "0", "aria-label": `${name} trophies: ${counts[tier]}` },
      h("span", { class: "tt-stage" }, orb),
      h("span", { class: "tt-bar", "aria-hidden": "true" }, h("span", null, name.toLowerCase()), h("b", null, String(counts[tier]))));
  });
  const lock = h("span", { class: "tl-icon", "aria-hidden": "true" }, icon("lock", 26));
  return h("section", { class: "card card-pad trophy-card" },
    h("h2", { class: "card-title" }, icon("trophy", 20), "Trophies", h("span", { class: "tc-total" }, `${total} earned`)),
    h("ul", { class: "tt-row", role: "list", "data-pad-row": "" }, tiles),
    h("p", { class: "tl-head" }, "latest trophies"),
    total === 0 && h("div", { class: "tl-row tl-locked" }, lock,
      h("span", { class: "tl-text" }, h("b", null, "No trophies yet"), h("small", null, other ? `${other} hasn't earned any yet. Their latest ones will show here.` : "Play games to earn them. Your latest ones will show here."))));
}

/**
 * Your avatar, big, with the pictures to choose from beside it, like a console's gamercard. The
 * stage is lit in your picture's own colour; changing picture flips the card over to the new one.
 * A choice saves by itself.
 *
 * There are hundreds, so they come in groups (People, Faces, Robots & fun, Patterns), each a tab;
 * a group shows its packs one under another in a box of its own that scrolls, with a chip per pack
 * to jump to it. A group's tiles are only made when it's first opened, and each picture only
 * downloads as it scrolls into sight.
 */
function avatarPicker(title: string, subtitle: HTMLElement): HTMLElement {
  let pic = myAvatar();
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
    mark();
  };
  const say = (text: string, cls = "") => {
    clearTimeout(fade);
    saved.className = `saved ${cls}`.trim();
    saved.replaceChildren(...(cls === "done" ? [icon("check", 16)] : []), text);
    if (cls === "done") fade = window.setTimeout(() => saved.classList.add("gone"), 2600);
  };
  /** Scroll the box (not the page) so `el` is in sight. */
  const reveal = (el: HTMLElement, smooth: boolean, top = false) => {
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
  openGroup(groupOf(pic), false);
  const groupTabs = h("div", { class: "segmented avatar-tabs", "aria-label": "Avatar groups", "data-pad-row": "" }, ...tabs);
  const shuffle = h("button", {
    class: "btn btn-sm", type: "button", "data-sfx": "yay",
    onclick: () => {
      const others = AVATARS.filter(a => a.id !== pic);
      choose(others[Math.floor(Math.random() * others.length)]!.id, true);
    },
  }, icon("dice", 18), "Surprise me");
  show();
  // once it's on the page, bring yours into sight in the box
  requestAnimationFrame(() => {
    const mine = scroller.querySelector<HTMLElement>(`.avatar-option[data-pic="${pic}"]`);
    if (mine && scroller.isConnected) reveal(mine, false);
  });
  stage.append(h("div", { class: "me-spot" }), h("div", { class: "me-avatar-wrap" }, h("div", { class: "me-avatar-frame" }, card), h("div", { class: "me-floor" }),
    h("div", { class: "me-avatar-caption" }, caption, packLabel)));
  return h("section", { class: "card me-card" },
    stage,
    h("div", { class: "me-side" },
      h("div", { class: "me-name" }, h("h1", null, title), subtitle),
      h("div", { class: "avatar-row" },
        h("div", { class: "avatar-head" }, h("h3", null, "Your avatar"), h("span", { class: "avatar-count" }, `${AVATARS.length} to choose from`), groupTabs),
        packNav,
        scroller),
      h("div", { class: "me-foot", "data-pad-row": "" }, shuffle, saved)));
}

function nameEditor(current: string): HTMLElement {
  const input = h("input", { id: "display-name", value: current, maxlength: DISPLAY_NAME_MAX, autocomplete: "nickname" });
  const note = h("p", { class: "field-note" }, `Shown in games and to other players. Up to ${DISPLAY_NAME_MAX} characters.`);
  const save = h("button", { class: "btn", type: "submit" }, "Save name");
  const form = h("form", { class: "form" }, h("div", { class: "field" }, h("label", { for: "display-name" }, "Display name"), input, note), save);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const name = cleanDisplayName(input.value);
    if (!name) return void (note.textContent = "Enter a name");
    save.disabled = true;
    try {
      await account.updateProfile({ display_name: name });
      toast("Name saved", "good");
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      save.disabled = false;
    }
  });
  return h("section", { class: "card card-pad" }, h("h2", { class: "card-title" }, icon("tag", 20), "Your name"), form);
}

export const ProfileView: View = ctx => {
  const s = ctx.account;
  if (s.status === "loading" && !s.profile) return h("div", { class: "page" }, h("div", { class: "skeleton", style: { height: "320px" } }));
  const signedIn = s.status === "signed-in" || (s.status === "loading" && !!s.profile);
  const p = signedIn ? s.profile : null;

  if (!p) {
    const canJoin = accountsEnabled();
    return h("div", { class: "page" },
      avatarPicker("Guest", h("p", { class: "muted" }, "Your avatar and progress are kept on this device.")),
      h("div", { class: "section" }, trophyCase()),
      canJoin && h("section", { class: "card card-pad join-card" },
        h("div", null, h("h2", null, "Keep everything, everywhere"), h("p", null, "A free account saves your worlds in the cloud and puts your name and avatar in every game.")),
        h("div", { class: "join-actions" },
          h("button", { class: "btn btn-accent", type: "button", onclick: () => openAuth("signup") }, icon("heart", 18), "Make an account"),
          h("button", { class: "btn", type: "button", onclick: () => openAuth("signin") }, "Sign in"))),
      h("div", { class: "section" }, statsCard(Promise.resolve(localStats()), "Played on this device")),
    );
  }
  return h("div", { class: "page" },
    avatarPicker(p.display_name || p.username,
      h("p", { class: "muted" }, `@${p.username} · joined ${formatDate(p.created_at)}`)),
    h("div", { class: "section" }, trophyCase()),
    h("div", { class: "profile-grid" }, nameEditor(p.display_name), statsCard(accountStats(), "Your games")),
    h("section", { class: "section" }, sectionHead("Account"),
      h("p", { class: "note" }, icon("gear", 18), h("span", null, "Change your password, sign out or delete your account in ", h("a", { href: link("settings") }, "Settings"), "."))),
  );
};
