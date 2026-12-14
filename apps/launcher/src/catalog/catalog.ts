/**
 * The game library. Every folder in games/ that has a store/manifest.json shows up here
 * automatically, with its cover and screenshots from the same folder (see docs/ADDING_A_GAME.md).
 */
export type Control = "keyboard" | "touch" | "gamepad";

export interface GameManifest {
  id: string;
  title: string;
  tagline: string;
  description: string[];
  /** Where the game is served, relative to the launcher (e.g. "games/gracia/"). */
  path: string;
  /** Its development server, used when running the launcher with `npm run dev`. */
  devUrl?: string;
  version: string;
  released: string;
  updated: string;
  developer: string;
  accent: string;
  genres: string[];
  modes: string[];
  players: { min: number; max: number; label: string };
  controls: Control[];
  offline: boolean;
  saves: string;
  features: { icon: string; title: string; text: string }[];
  screenshots: { file: string; caption: string }[];
  cover: string;
  howToPlay: { action: string; keyboard: string; touch: string; gamepad: string }[];
  news: { date: string; title: string; text: string }[];
}

export interface Game extends GameManifest {
  coverUrl: string;
  /** The cover at tile size (scripts/store-images.py makes it), else the full one. */
  coverSmall: string;
  shots: { url: string; small: string; caption: string }[];
}

const manifests = import.meta.glob<GameManifest>("../../../../games/*/store/manifest.json", { eager: true, import: "default" });
const images = import.meta.glob<string>("../../../../games/*/store/*.{jpg,jpeg,png,webp}", { eager: true, query: "?url", import: "default" });

function imageFor(manifestPath: string, file: string): string {
  return images[manifestPath.replace(/manifest\.json$/, file)] ?? "";
}
/** The tile-size copy of a picture (name.small.webp), if there is one. */
const smallFor = (manifestPath: string, file: string): string =>
  imageFor(manifestPath, file.replace(/\.[a-z]+$/, ".small.webp")) || imageFor(manifestPath, file);

export const GAMES: Game[] = Object.entries(manifests)
  .map(([path, m]) => ({
    ...m,
    coverUrl: imageFor(path, m.cover),
    coverSmall: smallFor(path, m.cover),
    shots: m.screenshots.map(s => ({ url: imageFor(path, s.file), small: smallFor(path, s.file), caption: s.caption })).filter(s => s.url),
  }))
  .sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title));

export const gameById = (id: string): Game | undefined => GAMES.find(g => g.id === id);

/** The address that opens a game (optionally straight into something, e.g. "?world=abc"). */
export function playUrl(game: Game, resume = ""): string {
  // (from the site's root: the launcher's own pages have addresses of their own, /social/maya)
  const base = import.meta.env.DEV && game.devUrl ? game.devUrl : `${import.meta.env.BASE_URL}${game.path}`;
  return base + resume;
}

export const CONTROL_LABELS: Record<Control, { label: string; icon: string }> = {
  keyboard: { label: "Keyboard and mouse", icon: "keyboard" },
  touch: { label: "Touch screen", icon: "touch" },
  gamepad: { label: "Controller", icon: "gamepad" },
};

/** "4 Dec 2026" */
export function formatDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
