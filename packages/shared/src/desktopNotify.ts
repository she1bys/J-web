import { account } from "./account";
import { isMuted } from "./chatPrefs";
import { forumShare, inviteGame, inviteJoin, partyInvite, social, type Message } from "./social";

/**
 * In tuckzed for Windows and Mac (desktop/ at the top of the repository): a friend's message or
 * invite, while the app isn't in front, as a notification of the computer's own (Windows'
 * notification centre, the Mac's Notification Centre), and the app's taskbar button or Dock icon
 * asks for attention. In front, the page's own banners and pop-ups show it as before. Nothing at
 * all in a browser. Turned off in the launcher's Settings (on the app's row) with `setAppNotify`.
 */

interface AppBridge {
  can?: readonly string[];
}
interface TauriBridge {
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}
const app = (): AppBridge | undefined => (globalThis as { __TUCKZED_APP__?: AppBridge }).__TUCKZED_APP__;
const tauri = (): TauriBridge | undefined => (globalThis as { __TAURI_INTERNALS__?: TauriBridge }).__TAURI_INTERNALS__;

/** The app can show the computer's notifications (from 1.2.0). */
export const appCanNotify = (): boolean => typeof window !== "undefined" && !!app()?.can?.includes("notify") && !!tauri();

const KEY = "jg.appNotify";
/** Whether the app shows them (on unless turned off). */
export function appNotify(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}
export function setAppNotify(on: boolean): void {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private mode */ }
}

/** A game's id as words, when the page doesn't know its name ("pocket-stars" is "Pocket Stars"). */
const titleOf = (id: string, name?: (id: string) => string | undefined): string =>
  name?.(id) ?? id.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

/** What a message says, as one line for a notification. */
export function notificationText(body: string, gameTitle?: (id: string) => string | undefined): string {
  if (partyInvite(body)) return "Invited you to their party";
  const shared = forumShare(body);
  if (shared) return `Shared a forum thread: ${shared.title}`;
  const g = inviteGame(body);
  if (g) return inviteJoin(body) ? `Challenged you to ${titleOf(g, gameTitle)} online` : `Invited you to play ${titleOf(g, gameTitle)}`;
  const one = body.replace(/\s+/g, " ").trim();
  return one.length > 140 ? `${one.slice(0, 139)}…` : one;
}

let started = false;

export function startDesktopNotifications(o: { gameTitle?: (id: string) => string | undefined } = {}): void {
  if (started || !appCanNotify()) return;
  started = true;
  social.start({ poll: false });
  social.onMessage((m: Message) => {
    const me = account.state.userId;
    if (!me || m.sender === me || m.recipient !== me || isMuted(m.sender) || !appNotify()) return;
    // (only as they arrive, not old ones caught up on; and not while you're looking)
    if (Date.now() - Date.parse(m.created_at) > 120_000) return;
    if (document.visibilityState === "visible" && document.hasFocus()) return;
    void (async () => {
      let f = social.state.friends.find(x => x.id === m.sender);
      if (!f) {
        await social.refresh().catch(() => {});
        f = social.state.friends.find(x => x.id === m.sender);
      }
      await tauri()!.invoke("notify", { title: f?.display_name ?? "A friend", body: notificationText(m.body, o.gameTitle) }).catch(() => {});
    })();
  });
}
