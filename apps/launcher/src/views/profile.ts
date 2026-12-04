import {
  ACCENT, DISPLAY_NAME_MAX, HAIR, OUTFIT, SKIN, account, accountStats, accountsEnabled, cleanDisplayName, formatPlayTime, localStats,
  myLook, saveMyLook, timeAgo, type CharacterLook, type GameStats, type Swatch,
} from "@joanagame/shared";
import { GAMES, formatDate, gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { openAuth } from "../components/authDialog";
import { Buddy } from "../components/buddy";
import { h } from "../components/dom";
import { planetStage } from "../components/planet";
import { icon } from "../components/icons";
import { toast } from "../components/toast";
import { bg, empty, sectionHead, shortTime, type View } from "./parts";

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
const DEFAULT: CharacterLook = { skin: 1, hair: 1, outfit: 5, accent: 0 };

function gameStatsList(stats: Record<string, GameStats>): HTMLElement {
  const rows = Object.values(stats).filter(s => gameById(s.game)).sort((a, b) => b.play_seconds - a.play_seconds);
  if (!rows.length) return empty("grid", "Nothing played yet", "Your games and play time will show up here.", h("a", { class: "btn btn-sm", href: link("games") }, "Find a game"));
  return h("div", null, rows.map(s => {
    const g = gameById(s.game)!;
    return h("a", { class: "game-stat", href: link(`games/${g.id}`), "data-sfx": "nav" },
      h("span", { class: "thumb", style: bg(g.coverUrl) }),
      h("span", null, h("b", null, g.title),
        h("small", null, `${s.sessions} ${s.sessions === 1 ? "session" : "sessions"}${s.last_played ? ` · ${timeAgo(new Date(s.last_played).getTime())}` : ""}`)),
      h("b", { class: "stat-time" }, formatPlayTime(s.play_seconds)));
  }));
}

function statsCard(load: Promise<Record<string, GameStats>>, title: string): HTMLElement {
  const tiles = h("div", { class: "stats" });
  const list = h("div", { class: "skeleton", style: { height: "80px" } });
  void load.then(s => {
    const all = Object.values(s);
    tiles.replaceChildren(
      h("div", { class: "stat", style: { "--c": "var(--accent)" } }, h("b", null, shortTime(all.reduce((t, x) => t + x.play_seconds, 0))), h("span", null, "Play time")),
      h("div", { class: "stat", style: { "--c": "var(--violet)" } }, h("b", null, String(all.reduce((t, x) => t + x.sessions, 0))), h("span", null, "Sessions")),
      h("div", { class: "stat", style: { "--c": "var(--cyan)" } }, h("b", null, `${all.filter(x => gameById(x.game)).length}/${GAMES.length}`), h("span", null, "Games tried")));
    list.className = "";
    list.removeAttribute("style");
    list.replaceChildren(gameStatsList(s));
  });
  return h("section", { class: "card card-pad" }, h("h2", { class: "card-title" }, icon("trophy", 20), title), tiles, list);
}

const PICK_LINES = ["Ooh, nice!", "Love it!", "So stylish!", "Is this me now?", "Fancy!", "Twirl!", "Looking sharp!"];

/** Your character, big, with colour pickers beside it. Changes save by themselves. */
function lookEditor(start: CharacterLook, title: string, subtitle: HTMLElement): HTMLElement {
  const look = { ...start };
  const buddy = new Buddy(look, { size: "lg", lines: () => ["Hi!", "Boop!", "Dress me up!", "Hehe!", "Do a spin? Poke me more!"] });
  const saved = h("span", { class: "saved", "aria-live": "polite" });
  let timer = 0;
  const save = () => {
    clearTimeout(timer);
    saved.textContent = "Saving…";
    timer = window.setTimeout(async () => {
      try {
        await saveMyLook({ ...look });
        saved.textContent = "Saved! It's the same in every game.";
      } catch (e) {
        saved.textContent = "";
        toast((e as Error).message, "bad");
      }
    }, 600);
  };
  const row = (label: string, key: keyof CharacterLook, list: Swatch[]) => {
    const group = h("div", { class: "swatches", role: "radiogroup", "aria-label": label });
    const draw = () => group.replaceChildren(...list.map((s, i) => h("button", {
      type: "button", class: "swatch", role: "radio", "aria-checked": String(look[key] === i), "aria-label": s.name, title: s.name,
      style: { background: hex(s.color) }, "data-sfx": "pick",
      onclick: () => {
        if (look[key] === i) return;
        look[key] = i;
        draw();
        buddy.setLook(look);
        if (Math.random() < 0.45) buddy.say(PICK_LINES[Math.floor(Math.random() * PICK_LINES.length)], 1500);
        save();
      },
    })));
    draw();
    return h("div", { class: "swatch-row" }, h("h3", null, label), group);
  };
  const shuffle = h("button", {
    class: "btn btn-sm", type: "button", "data-sfx": "yay",
    onclick: () => {
      look.skin = Math.floor(Math.random() * SKIN.length);
      look.hair = Math.floor(Math.random() * HAIR.length);
      look.outfit = Math.floor(Math.random() * OUTFIT.length);
      look.accent = Math.floor(Math.random() * ACCENT.length);
      editor.replaceWith(lookEditor(look, title, subtitle));
      save();
    },
  }, icon("spark", 18), "Surprise me");
  const editor = h("section", { class: "card me-card" },
    h("div", { class: "me-stage" }, planetStage({ character: buddy.el, blocks: false })),
    h("div", { class: "me-side" },
      h("div", { class: "me-name" }, h("h1", null, title), subtitle),
      row("Skin", "skin", SKIN), row("Hair", "hair", HAIR), row("Outfit", "outfit", OUTFIT), row("Heart", "accent", ACCENT),
      h("div", { class: "me-foot" }, shuffle, saved)));
  return editor;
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
      lookEditor(myLook() ?? DEFAULT, "Guest", h("p", { class: "muted" }, "Your look and progress are kept on this device.")),
      canJoin && h("section", { class: "card card-pad join-card" },
        h("div", null, h("h2", null, "Keep everything, everywhere"), h("p", null, "A free account saves your worlds in the cloud and puts your name and look in every game.")),
        h("div", { class: "join-actions" },
          h("button", { class: "btn btn-accent", type: "button", onclick: () => openAuth("signup") }, icon("heart", 18), "Make an account"),
          h("button", { class: "btn", type: "button", onclick: () => openAuth("signin") }, "Sign in"))),
      h("div", { class: "section" }, statsCard(Promise.resolve(localStats()), "Played on this device")),
    );
  }
  return h("div", { class: "page" },
    lookEditor(p.avatar, p.display_name || p.username,
      h("p", { class: "muted" }, `@${p.username} · joined ${formatDate(p.created_at)}`)),
    h("div", { class: "profile-grid" }, nameEditor(p.display_name), statsCard(accountStats(), "Your games")),
    h("section", { class: "section" }, sectionHead("Account"),
      h("p", { class: "note" }, icon("gear", 18), h("span", null, "Change your password, sign out or delete your account in ", h("a", { href: link("settings") }, "Settings"), "."))),
  );
};
