import { PLATFORM } from "@joanagame/shared";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { discordMark, icon } from "./icons";

/**
 * The community on Discord: the tuckzed games server, built in. Either can be changed when building:
 *   VITE_DISCORD_SERVER_ID  the server's ID, to show its live widget (who's online, a Join button)
 *                           inside the site. Turn the widget on first: Server Settings → Widget.
 *   VITE_DISCORD_INVITE     an invite link (https://discord.gg/…), for the Join button.
 * Discord's own website can't be shown inside another site (it refuses to be framed), so the
 * window shows the server's widget, which Discord makes to be embedded, and opens Discord itself
 * in a new tab. The widget shows only once it's switched on for the server (the window asks
 * Discord first); until then, the window has the Join button alone.
 */
export const DISCORD = {
  server: ((import.meta.env.VITE_DISCORD_SERVER_ID as string | undefined) || "1545767269810839623").trim(),
  invite: ((import.meta.env.VITE_DISCORD_INVITE as string | undefined) || "https://discord.com/invite/y4Cv53AZFe").trim(),
};

/** The Discord window, over the page. */
export function openDiscord(): void {
  const d = new Dialog("Discord", "discord-dialog");
  const join = DISCORD.invite || "https://discord.com/app";
  const live = /^\d{5,25}$/.test(DISCORD.server);
  const note = (text: string) => h("div", { class: "discord-soon" }, discordMark(64), h("p", null, text));
  const joinNote = () => note(DISCORD.invite ? "Join the server to chat with other players. Discord opens in a new tab." : "Our server is opening soon. Discord opens in a new tab.");
  // (the widget only if Discord says it's switched on: otherwise it would show an error)
  const stage = h("div", { class: "discord-stage" }, live ? h("div", { class: "skeleton", style: { height: "190px" } }) : joinNote());
  if (live) {
    void fetch(`https://discord.com/api/guilds/${DISCORD.server}/widget.json`)
      .then(r => r.ok)
      .catch(() => false)
      .then(on => stage.replaceChildren(on
        ? h("iframe", {
          class: "discord-widget",
          title: `${PLATFORM.name} Discord server`,
          src: `https://discord.com/widget?id=${DISCORD.server}&theme=dark`,
          sandbox: "allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts",
          loading: "lazy",
          referrerpolicy: "no-referrer",
        })
        : joinNote()));
  }
  d.set(
    h("header", { class: "discord-head" },
      h("span", { class: "discord-orb", "aria-hidden": "true" }, discordMark(26)),
      h("span", null, h("b", null, `${PLATFORM.name} on Discord`), h("small", null, "Chat with other players, find a game and hear about updates first."))),
    stage,
    h("div", { class: "discord-actions" },
      h("a", { class: "btn btn-primary", href: join, target: "_blank", rel: "noopener noreferrer", "data-sfx": "nav" },
        discordMark(18), DISCORD.invite ? "Join the server" : "Open Discord", icon("external", 16))),
  );
  d.open();
}
