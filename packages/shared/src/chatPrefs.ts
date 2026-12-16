import { PLATFORM } from "./config";
import { readJSON, writeJSON } from "./storage";

/**
 * Your own choices about your chats, kept with your settings (the launcher keeps this key in your
 * account, so every device knows them): friends you've muted, chats you've cleared, messages you
 * removed for yourself, and the message pinned at the top of each chat. None of it changes what
 * your friend sees.
 */
export interface ChatPrefs {
  /** friends whose messages don't pop up or make a sound (still counted on the Social tab) */
  muted: string[];
  /** a friend's id -> the time you cleared the chat: earlier messages aren't shown to you */
  cleared: Record<string, string>;
  /** messages you removed for yourself */
  hidden: number[];
  /** a friend's id -> the message pinned at the top of that chat */
  pinned: Record<string, number>;
  /** friends kept at the top of your friends list */
  favourites: string[];
  /** don't show others when you're typing to them */
  typingOff: boolean;
}

export const CHAT_PREFS_KEY = `${PLATFORM.storagePrefix}.chat`;
/** Sent on `window` when any of these change on this page. */
export const CHAT_PREFS_EVENT = "jweb:chat-prefs";
const HIDDEN_MAX = 2000;

export function chatPrefs(): ChatPrefs {
  const s = readJSON<Partial<ChatPrefs>>(CHAT_PREFS_KEY, {});
  return {
    muted: Array.isArray(s.muted) ? s.muted.filter(x => typeof x === "string") : [],
    cleared: s.cleared && typeof s.cleared === "object" ? s.cleared : {},
    hidden: Array.isArray(s.hidden) ? s.hidden.filter(x => typeof x === "number") : [],
    pinned: s.pinned && typeof s.pinned === "object" ? s.pinned : {},
    favourites: Array.isArray(s.favourites) ? s.favourites.filter(x => typeof x === "string") : [],
    typingOff: s.typingOff === true,
  };
}

function change(fn: (p: ChatPrefs) => void): void {
  const p = chatPrefs();
  fn(p);
  if (p.hidden.length > HIDDEN_MAX) p.hidden = p.hidden.slice(-HIDDEN_MAX);
  writeJSON(CHAT_PREFS_KEY, p);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(CHAT_PREFS_EVENT));
}

export const isMuted = (friend: string): boolean => chatPrefs().muted.includes(friend);

export const isFavourite = (friend: string): boolean => chatPrefs().favourites.includes(friend);
export const setFavourite = (friend: string, on: boolean): void =>
  change(p => { p.favourites = p.favourites.filter(x => x !== friend).concat(on ? [friend] : []); });
export const setMuted = (friend: string, on: boolean): void =>
  change(p => { p.muted = p.muted.filter(x => x !== friend).concat(on ? [friend] : []); });

/** When you cleared the chat with a friend (ISO time), or null. */
export const clearedAt = (friend: string): string | null => chatPrefs().cleared[friend] ?? null;
export const clearChat = (friend: string): void =>
  change(p => {
    p.cleared[friend] = new Date().toISOString();
    delete p.pinned[friend];
  });

export const hiddenMessages = (): Set<number> => new Set(chatPrefs().hidden);
export const hideMessage = (id: number): void =>
  change(p => { if (!p.hidden.includes(id)) p.hidden.push(id); });

export const pinnedMessage = (friend: string): number | null => chatPrefs().pinned[friend] ?? null;
export const setPinned = (friend: string, id: number | null): void =>
  change(p => {
    if (id) p.pinned[friend] = id;
    else delete p.pinned[friend];
  });

/** Show others when you're typing to them (on unless you turn it off). */
export const setTypingShared = (on: boolean): void => change(p => { p.typingOff = !on; });
