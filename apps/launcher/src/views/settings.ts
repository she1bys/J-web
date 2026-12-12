import { PLATFORM, account, forgetActivity, passwordProblem, PASSWORD_MIN, recentActivity } from "@joanagame/shared";
import { canInstall, install, installed, isIOS } from "../app/install";
import type { Prefs } from "../app/prefs";
import { openAuth } from "../components/authDialog";
import { Dialog } from "../components/dialog";
import { h, type Child } from "../components/dom";
import { icon } from "../components/icons";
import { toast } from "../components/toast";
import { sfx } from "../components/sound";
import { MUSIC_CREDIT } from "../components/music";
import type { View, ViewContext } from "./parts";
import { GAMES } from "../catalog/catalog";

function setting(title: string, text: Child, control: Child): HTMLElement {
  return h("div", { class: "setting" }, h("div", null, h("b", null, title), h("small", null, text)), control);
}

function segmented<T extends string>(label: string, value: T, options: [T, string][], onPick: (v: T) => void): HTMLElement {
  const box = h("div", { class: "segmented", role: "group", "aria-label": label });
  const draw = (cur: T) => box.replaceChildren(...options.map(([v, text]) =>
    h("button", { type: "button", "aria-pressed": String(v === cur), "data-sfx": "pick", onclick: () => { onPick(v); draw(v); } }, text)));
  draw(value);
  return box;
}

function changePassword(): void {
  const d = new Dialog("Change password");
  const input = h("input", { id: "new-pw", type: "password", autocomplete: "new-password", required: true });
  const note = h("p", { class: "field-note" }, `At least ${PASSWORD_MIN} characters, with letters and numbers.`);
  const submit = h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Save new password");
  const form = h("form", { class: "form" }, h("div", { class: "field" }, h("label", { for: "new-pw" }, "New password"), input, note), submit);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const bad = passwordProblem(input.value);
    if (bad) return void (note.textContent = bad);
    submit.disabled = true;
    try {
      await account.updatePassword(input.value);
      d.close();
      toast("Password changed", "good");
    } catch (err) {
      note.textContent = (err as Error).message;
      submit.disabled = false;
    }
  });
  d.set(h("div", { class: "auth-head" }, icon("lock", 32), h("h2", null, "Change password")), form);
  d.open();
  setTimeout(() => input.focus(), 50);
}

function deleteAccount(username: string): void {
  const d = new Dialog("Delete account");
  const input = h("input", { id: "confirm-name", autocomplete: "off", spellcheck: "false", autocapitalize: "off" });
  const submit = h("button", { class: "btn btn-danger btn-block", type: "submit", disabled: true }, icon("trash", 18), "Delete my account forever");
  input.addEventListener("input", () => (submit.disabled = input.value.trim().toLowerCase() !== username.toLowerCase()));
  const form = h("form", { class: "form" },
    h("p", null, "This deletes your profile, your cloud saves and your play time, for every game. It can't be undone. Worlds saved on this device stay here."),
    h("div", { class: "field" }, h("label", { for: "confirm-name" }, "Type your username, ", h("b", null, username), ", to confirm"), input),
    submit);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    submit.disabled = true;
    try {
      await account.deleteAccount();
      d.close();
      toast("Your account was deleted", "good");
    } catch (err) {
      toast((err as Error).message, "bad");
      submit.disabled = false;
    }
  });
  d.set(h("div", { class: "auth-head" }, icon("trash", 32), h("h2", null, "Delete account")), form);
  d.open();
}

function accountCard(ctx: ViewContext): HTMLElement {
  const s = ctx.account;
  const title = h("h2", { class: "card-title" }, icon("user", 18), "Account");
  if (s.status === "disabled") {
    return h("section", { class: "card card-pad" }, title,
      h("p", { class: "note" }, icon("info", 16), "Accounts aren't switched on for this site yet. Everything you play is saved on this device."));
  }
  if (s.status !== "signed-in") {
    return h("section", { class: "card card-pad" }, title,
      setting("You're playing as a guest", "Sign in to save your progress in the cloud and use your name in every game.",
        h("div", { style: { display: "flex", gap: "8px" } },
          h("button", { class: "btn btn-sm btn-primary", type: "button", onclick: () => openAuth("signin") }, "Sign in"),
          h("button", { class: "btn btn-sm", type: "button", onclick: () => openAuth("signup") }, "Create account"))));
  }
  return h("section", { class: "card card-pad" }, title,
    setting("Email", s.email ?? "", h("span", { class: "chip" }, icon("lock", 14), "Private")),
    setting("Username", s.profile ? `@${s.profile.username}. Usernames can't be changed.` : "", null),
    setting("Password", "Choose a new password for signing in.", h("button", { class: "btn btn-sm", type: "button", onclick: changePassword }, "Change")),
    setting("Sign out", "Your worlds stay saved in your account.",
      h("button", { class: "btn btn-sm", type: "button", onclick: async () => { await account.signOut(); toast("Signed out"); } }, icon("logout", 16), "Sign out")),
  );
}

export const SettingsView: View = ctx => {
  const s = ctx.account;
  const installRow = (() => {
    if (installed()) return setting("App", `${PLATFORM.name} is installed on this device.`, h("span", { class: "chip" }, icon("check", 14), "Installed"));
    if (canInstall()) {
      return setting("Install the app", "Play full screen, straight from your home screen or dock.",
        h("button", { class: "btn btn-sm", type: "button", onclick: async () => { if (await install()) toast("Installed", "good"); } }, icon("download", 16), "Install"));
    }
    return setting("Install the app", isIOS()
      ? "In Safari, tap Share, then \"Add to Home Screen\"."
      : "Use your browser's menu and choose \"Install\" or \"Add to Home Screen\".", null);
  })();

  const activityCount = recentActivity().length;
  return h("div", { class: "page" },
    h("header", { class: "page-head" }, h("div", null, h("h1", null, "Settings"), h("p", null, "Your account and how the launcher works on this device"))),
    h("div", { class: "settings" },
      accountCard(ctx),
      h("section", { class: "card card-pad" },
        h("h2", { class: "card-title" }, icon("soundOn", 18), "Sound"),
        setting("Sounds", "Little pops and dings when you point at and press things. Off silences the music too.",
          segmented<"on" | "off">("Sounds", ctx.prefs.sound ? "on" : "off", [["on", "On"], ["off", "Off"]], v => {
            ctx.setPrefs({ sound: v === "on" });
            if (v === "on") sfx("on");
          })),
        setting("Music", h("span", null, "Relaxing music behind the dashboard: ",
          h("a", { href: MUSIC_CREDIT.url, target: "_blank", rel: "noopener" }, MUSIC_CREDIT.title), ` by ${MUSIC_CREDIT.by} (${MUSIC_CREDIT.licence}).`),
          segmented<"on" | "off">("Music", ctx.prefs.music ? "on" : "off", [["on", "On"], ["off", "Off"]], v => ctx.setPrefs({ music: v === "on" })))),
      h("section", { class: "card card-pad" },
        h("h2", { class: "card-title" }, icon("play", 18), "Playing"),
        setting("Open games", "Play in this tab, or keep the launcher open in its own tab.",
          segmented<Prefs["openIn"]>("Open games", ctx.prefs.openIn, [["same", "This tab"], ["new", "New tab"]], openIn => ctx.setPrefs({ openIn }))),
        installRow),
      h("section", { class: "card card-pad" },
        h("h2", { class: "card-title" }, icon("history", 18), "Data on this device"),
        setting("Recently played", `${activityCount} ${activityCount === 1 ? "entry" : "entries"} in "Continue playing". Your saves aren't touched.`,
          h("button", {
            class: "btn btn-sm", type: "button", disabled: !activityCount,
            onclick: (e: Event) => { for (const g of GAMES) forgetActivity(g.id); (e.currentTarget as HTMLButtonElement).disabled = true; toast("Cleared"); },
          }, "Clear"))),
      s.status === "signed-in" && s.profile && h("section", { class: "card card-pad danger-zone" },
        h("h2", { class: "card-title" }, icon("trash", 18), "Delete account"),
        setting("Delete your account", "Removes your profile, cloud saves and play time for good.",
          h("button", { class: "btn btn-sm btn-danger", type: "button", onclick: () => deleteAccount(s.profile!.username) }, "Delete"))),
      h("section", { class: "card card-pad" },
        h("h2", { class: "card-title" }, icon("info", 18), "About"),
        h("div", { class: "credits" },
          h("p", null, h("b", null, PLATFORM.name), ` ${PLATFORM.version} · ${PLATFORM.domain}`),
          h("p", null, `${GAMES.length} ${GAMES.length === 1 ? "game" : "games"}: ${GAMES.map(g => `${g.title} ${g.version}`).join(", ")}`),
          h("p", null, "Most games, music and sounds are made for this site. Some games and 3D models come from other creators and are used under their licences, credited on each game's page."),
          h("p", { class: "muted" }, `Accounts: ${s.status === "disabled" ? "not set up" : "on"} · ${navigator.onLine ? "Online" : "Offline"}`))),
    ),
  );
};
