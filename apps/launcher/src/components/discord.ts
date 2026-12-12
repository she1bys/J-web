import { PLATFORM } from "@joanagame/shared";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { discordMark, icon } from "./icons";

/**
 * The community on Discord. Set when building (both optional):
 *   VITE_DISCORD_SERVER_ID  the server's ID, to show its live widget (who's online, a Join button)
 *                           inside the site. Turn the widget on first: Server Settings → Widget.
 *   VITE_DISCORD_INVITE     an invite link (https://discord.gg/…), for the Join button.
 * Discord's own website can't be shown inside another site (it refuses to be framed), so the
 * window shows the server's widget, which Discord makes to be embedded, and opens Discord itself
 * in a new tab.
 */
export const DISCORD = {
  server: ((import.meta.env.VITE_DISCORD_SERVER_ID as string | undefined) ?? "").trim(),
  invite: ((import.meta.env.VITE_DISCORD_INVITE as string | undefined) ?? "").trim(),
};

/** The Discord window, over the page. */
export function openDiscord(): void {
  const d = new Dialog("Discord", "discord-dialog");
  const join = DISCORD.invite || "https://discord.com/app";
  const live = /^\d{5,25}$/.test(DISCORD.server);
  d.set(
    h("header", { class: "discord-head" },
      h("span", { class: "discord-orb", "aria-hidden": "true" }, discordMark(26)),
      h("span", null, h("b", null, `${PLATFORM.name} on Discord`), h("small", null, "Chat with other players, find a game and hear about updates first."))),
    live
      ? h("iframe", {
        class: "discord-widget",
        title: `${PLATFORM.name} Discord server`,
        src: `https://discord.com/widget?id=${DISCORD.server}&theme=dark`,
        sandbox: "allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts",
        loading: "lazy",
        referrerpolicy: "no-referrer",
      })
      : h("div", { class: "discord-soon" }, discordMark(64), h("p", null, "Our server is opening soon. Discord opens in a new tab.")),
    h("div", { class: "discord-actions" },
      h("a", { class: "btn btn-primary", href: join, target: "_blank", rel: "noopener noreferrer", "data-sfx": "nav" },
        discordMark(18), DISCORD.invite ? "Join the server" : "Open Discord", icon("external", 16))),
  );
  d.open();
}
