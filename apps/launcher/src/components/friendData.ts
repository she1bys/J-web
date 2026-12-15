/**
 * Friends' games and trophies, asked for once in a while and shared by every page that shows
 * them (a game's friends and leaderboard, its trophies, the pop-ups), so moving about doesn't
 * ask the database again each time.
 */
import { account, social, type GameStats } from "@joanagame/shared";
import { playerTrophies, type EarnedTrophy } from "@joanagame/shared/trophies";

const FRESH_MS = 3 * 60e3;
const stats = new Map<string, { at: number; p: Promise<GameStats[] | null> }>();
const trophies = new Map<string, { at: number; p: Promise<EarnedTrophy[] | null> }>();

function cached<T>(map: Map<string, { at: number; p: Promise<T | null> }>, id: string, ask: () => Promise<T | null>, fresh: boolean): Promise<T | null> {
  const c = map.get(id);
  if (c && !fresh && Date.now() - c.at < FRESH_MS) return c.p;
  const p = ask().catch(() => null);
  map.set(id, { at: Date.now(), p });
  return p;
}

/** A friend's games and play time (null: not to be had). */
export const friendStats = (id: string, fresh = false): Promise<GameStats[] | null> => cached(stats, id, () => social.playerStats(id), fresh);

/** A friend's trophies (null: not to be had). */
export const friendTrophies = (id: string, fresh = false): Promise<EarnedTrophy[] | null> => cached(trophies, id, () => playerTrophies(id), fresh);

/** Your friends (at most `max`, those online first), once the list has loaded. */
export function friendsReady(max = 12): Promise<typeof social.state.friends> {
  return new Promise(done => {
    let off = () => {};
    let finished = false;
    off = social.subscribe(s => {
      const waiting = s.status === "loading" || (s.status === "off" && (account.state.status === "signed-in" || account.state.status === "loading"));
      if (finished || waiting) return;
      finished = true;
      queueMicrotask(() => off());
      done(s.status === "ready" ? s.friends.filter(f => f.status === "friend").slice(0, max) : []);
    });
  });
}
