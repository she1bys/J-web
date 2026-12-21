import { GameView } from "../views/game";
import { GamesView } from "../views/games";
import { HomeView } from "../views/home";
import { NotFoundView } from "../views/notFound";
import type { View } from "../views/parts";
import { currentRoute } from "./router";

/**
 * Which page draws which section. Home and Games come with the launcher; the others (Forums, Social
 * and chat, a player, Me, Settings: more than half the launcher's code) load the first time they're
 * wanted, and all of them a moment after the launcher's up, so going to one is still instant.
 */
const LATER: Record<string, () => Promise<View>> = {
  forums: () => import("../views/forums").then(m => m.ForumsView),
  social: () => import("../views/social").then(m => m.SocialView),
  players: () => import("../views/player").then(m => m.PlayerView),
  profile: () => import("../views/profile").then(m => m.ProfileView),
  settings: () => import("../views/settings").then(m => m.SettingsView),
};
const loaded = new Map<string, View>();
const loading = new Map<string, Promise<View>>();

/** The page for a section, if it's here now (null: `loadPage` it first). */
export function pageFor(section: string): View | null {
  switch (section) {
    case "": return HomeView;
    case "games": return currentRoute().parts[1] ? GameView : GamesView;
  }
  if (!LATER[section]) return NotFoundView;
  return loaded.get(section) ?? null;
}

/** Bring a section's page here (at once for one that's always here). */
export function loadPage(section: string): Promise<void> {
  const get = LATER[section];
  if (!get || loaded.has(section)) return Promise.resolve();
  let p = loading.get(section);
  if (!p) {
    p = get().then(
      view => { loaded.set(section, view); return view; },
      err => { loading.delete(section); throw err; },
    );
    loading.set(section, p);
  }
  return p.then(() => undefined);
}

/** Every page, quietly, once the browser has nothing better to do. */
export function loadPagesSoon(): void {
  const idle = (f: () => void) =>
    typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 1500);
  idle(() => {
    for (const section of Object.keys(LATER)) void loadPage(section).catch(() => { /* when it's wanted */ });
  });
}
