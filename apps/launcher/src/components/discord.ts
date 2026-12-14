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

/** What Discord tells anyone about a server whose widget is switched on. */
interface Widget {
  name?: string;
  presence_count?: number;
  members?: { username?: string; avatar_url?: string; status?: string }[];
}

/** Who's on the server now: a count and a row of faces. With no data yet, a still placeholder. */
function liveCard(w: Widget | null): HTMLElement {
  if (!w) return h("div", { class: "discord-live is-loading", "aria-busy": "true" },
    h("div", { class: "discord-count" }, h("i", { class: "skeleton" }), h("i", { class: "skeleton" })),
    h("div", { class: "discord-faces" }, Array.from({ length: 8 }, () => h("i", { class: "skeleton" }))));
  const n = w.presence_count ?? 0;
  const faces = (w.members ?? []).filter(m => m.avatar_url).slice(0, 12);
  return h("div", { class: "discord-live" },
    h("div", { class: "discord-count" },
      h("b", null, n ? `${n} online now` : "Quiet right now"),
      h("small", null, n ? "Say hello, or find someone to play with." : "Be the first in: others will join.")),
    faces.length > 0 && h("div", { class: "discord-faces", "aria-hidden": "true" },
      faces.map(m => h("img", { src: m.avatar_url, alt: "", width: 36, height: 36, loading: "lazy", referrerpolicy: "no-referrer", title: m.username ?? "" }))));
}

/** The Discord window, over the page. */
export function openDiscord(): void {
  const d = new Dialog("Discord", "discord-dialog");
  const join = DISCORD.invite || "https://discord.com/app";
  const live = /^\d{5,25}$/.test(DISCORD.server);
  const note = (text: string) => h("div", { class: "discord-soon" }, discordMark(64), h("p", null, text));
  const joinNote = () => note(DISCORD.invite ? "Join the server to chat with other players. Discord opens in a new tab." : "Our server is opening soon. Discord opens in a new tab.");
  // The server's live numbers come from Discord's widget data, drawn here, rather than Discord's
  // own embedded widget: that one showed "0 Members Online" while it loaded and had a second Join
  // button of its own. Until the numbers arrive, a placeholder the same size holds their place.
  const stage = h("div", { class: "discord-stage" }, live ? liveCard(null) : joinNote());
  if (live) {
    void fetch(`https://discord.com/api/guilds/${DISCORD.server}/widget.json`)
      .then(r => (r.ok ? r.json() as Promise<Widget> : null))
      .catch(() => null)
      .then(w => stage.replaceChildren(w ? liveCard(w) : joinNote()));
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
