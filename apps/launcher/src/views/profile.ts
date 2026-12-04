import {
  ACCENT, DISPLAY_NAME_MAX, HAIR, OUTFIT, SKIN, account, accountStats, cleanDisplayName, formatPlayTime, localStats, timeAgo,
  type CharacterLook, type GameStats, type Swatch,
} from "@joanagame/shared";
import { GAMES, formatDate, gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { openAuth } from "../components/authDialog";
import { avatar } from "../components/avatar";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { toast } from "../components/toast";
import { bg, empty, sectionHead, shortTime, type View, type ViewContext } from "./parts";

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

function gameStatsList(stats: Record<string, GameStats>): HTMLElement {
  const rows = Object.values(stats).filter(s => gameById(s.game)).sort((a, b) => b.play_seconds - a.play_seconds);
  if (!rows.length) return empty("grid", "Nothing played yet", "Your games and play time show up here.", h("a", { class: "btn btn-sm", href: link("games") }, "Browse games"));
  return h("div", null, rows.map(s => {
    const g = gameById(s.game)!;
    return h("a", { class: "game-stat", href: link(`games/${g.id}`) },
      h("span", { class: "thumb", style: bg(g.coverUrl) }),
      h("span", null, h("b", null, g.title),
        h("small", null, `${s.sessions} ${s.sessions === 1 ? "session" : "sessions"}${s.last_played ? ` · last played ${timeAgo(new Date(s.last_played).getTime())}` : ""}`)),
      h("b", null, formatPlayTime(s.play_seconds)));
  }));
}

function statsSection(load: Promise<Record<string, GameStats>>, title: string): HTMLElement {
  const tiles = h("div", { class: "stats", style: { marginBottom: "16px" } });
  const list = h("div", { class: "skeleton", style: { height: "80px" } });
  void load.then(s => {
    const all = Object.values(s);
    const secs = all.reduce((t, x) => t + x.play_seconds, 0);
    tiles.replaceChildren(
      h("div", { class: "stat" }, h("b", null, shortTime(secs)), h("span", null, "Total play time")),
      h("div", { class: "stat" }, h("b", null, String(all.reduce((t, x) => t + x.sessions, 0))), h("span", null, "Sessions")),
      h("div", { class: "stat" }, h("b", null, `${all.filter(x => gameById(x.game)).length}/${GAMES.length}`), h("span", null, "Games tried")));
    list.className = "";
    list.replaceChildren(gameStatsList(s));
  });
  return h("section", { class: "card card-pad" }, h("h2", { class: "card-title" }, icon("trophy", 18), title), tiles, list);
}

function avatarEditor(start: CharacterLook): HTMLElement {
  const look = { ...start };
  const preview = h("div", null, avatar(look, "lg"));
  const save = h("button", { class: "btn btn-primary", type: "button", disabled: true }, "Save look");
  const changed = () => (Object.keys(look) as (keyof CharacterLook)[]).some(k => look[k] !== start[k]);
  const row = (label: string, key: keyof CharacterLook, list: Swatch[]) => {
    const group = h("div", { class: "swatches", role: "radiogroup", "aria-label": label });
    const draw = () => group.replaceChildren(...list.map((s, i) => h("button", {
      type: "button", class: "swatch", role: "radio", "aria-checked": String(look[key] === i), "aria-label": s.name, title: s.name,
      style: { background: hex(s.color) },
      onclick: () => {
        look[key] = i;
        draw();
        preview.replaceChildren(avatar(look, "lg"));
        save.disabled = !changed();
      },
    })));
    draw();
    return h("div", null, h("h3", null, label), group);
  };
  save.addEventListener("click", async () => {
    save.disabled = true;
    save.textContent = "Saving…";
    try {
      await account.updateProfile({ avatar: look });
      toast("Look saved. It's the same in every game.", "good");
    } catch (e) {
      toast((e as Error).message, "bad");
      save.disabled = false;
    } finally {
      save.textContent = "Save look";
    }
  });
  return h("section", { class: "card card-pad" },
    h("h2", { class: "card-title" }, icon("user", 18), "Your look"),
    h("div", { class: "editor" },
      h("div", { style: { display: "grid", gap: "12px", justifyItems: "center" } }, preview, save),
      h("div", { class: "editor-rows" },
        row("Skin", "skin", SKIN), row("Hair", "hair", HAIR), row("Outfit", "outfit", OUTFIT), row("Accent", "accent", ACCENT))));
}

function nameEditor(current: string): HTMLElement {
  const input = h("input", { id: "display-name", value: current, maxlength: DISPLAY_NAME_MAX, autocomplete: "nickname" });
  const note = h("p", { class: "field-note" }, `Shown in games and to other players. Up to ${DISPLAY_NAME_MAX} characters.`);
  const save = h("button", { class: "btn", type: "submit" }, "Save name");
  const form = h("form", { class: "form" },
    h("div", { class: "field" }, h("label", { for: "display-name" }, "Display name"), input, note), save);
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
  return h("section", { class: "card card-pad" }, h("h2", { class: "card-title" }, icon("tag", 18), "Name"), form);
}

function guestProfile(ctx: ViewContext): HTMLElement {
  const off = ctx.account.status === "disabled";
  return h("div", { class: "page" },
    h("header", { class: "page-head" }, h("div", null, h("h1", null, "Profile"), h("p", null, "Playing as a guest on this device"))),
    h("section", { class: "card profile-head" },
      avatar(null, "lg"),
      h("div", null,
        h("h1", null, "Guest"),
        h("p", { class: "handle" }, off ? "Accounts are coming soon. Your progress is kept on this device." : "Create a free account to keep your progress, name and look in every game."),
        !off && h("div", { style: { display: "flex", gap: "10px", marginTop: "16px", flexWrap: "wrap" } },
          h("button", { class: "btn btn-primary", type: "button", onclick: () => openAuth("signup") }, icon("plus", 18), "Create account"),
          h("button", { class: "btn", type: "button", onclick: () => openAuth("signin") }, "Sign in")))),
    h("div", { class: "section" }, statsSection(Promise.resolve(localStats()), "Played on this device")),
  );
}

export const ProfileView: View = ctx => {
  const s = ctx.account;
  if (s.status === "loading" && !s.profile) return h("div", { class: "page" }, h("div", { class: "skeleton", style: { height: "200px" } }));
  if (s.status !== "signed-in" && !(s.status === "loading" && s.profile)) return guestProfile(ctx);
  const p = s.profile;
  if (!p) return h("div", { class: "page" }, empty("user", "Loading your profile", "One moment…"));
  return h("div", { class: "page" },
    h("section", { class: "card profile-head" },
      avatar(p.avatar, "lg"),
      h("div", null,
        h("h1", null, p.display_name || p.username),
        h("p", { class: "handle" }, `@${p.username}`),
        h("div", { class: "since" },
          h("span", null, icon("calendar", 16), `Joined ${formatDate(p.created_at)}`),
          h("span", null, icon("shield", 16), "Email kept private")))),
    h("div", { class: "profile-grid" },
      h("div", { style: { display: "grid", gap: "24px" } }, avatarEditor(p.avatar), nameEditor(p.display_name)),
      h("div", null, statsSection(accountStats(), "Your games"))),
    h("section", { class: "section" }, sectionHead("Account"),
      h("p", { class: "note" }, icon("gear", 16), h("span", null, "Change your password, sign out or delete your account in ", h("a", { href: link("settings") }, "Settings"), "."))),
  );
};
