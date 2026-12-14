/**
 * The launcher's pages have plain addresses: tuckzed.com/social/maya, tuckzed.com/settings. The
 * site sends every address that isn't a file to the launcher (vercel.json), and moving between pages
 * changes the address without loading anything (the History API).
 *
 * Inside, routes are written as before ("games/gracia", "social/maya"); only the address differs
 * where a route would be a real folder: a game's page is /game/<id>, as /games/<id>/ is the game
 * itself. Old addresses with "#/" in them (bookmarks, links already sent) still work: they're
 * turned into the new ones when the launcher opens.
 */
export interface Route {
  parts: string[];
  query: URLSearchParams;
}

/** Sent on window whenever the page to show changes: a link, Back or Forward, or navigate(). */
export const ROUTE_EVENT = "launcher:route";

const BASE = import.meta.env.BASE_URL.endsWith("/") ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;

/** A route ("games/gracia?x=1") as the address it shows as ("/game/gracia?x=1"). */
export function routeToUrl(path: string): string {
  const [p = "", q] = path.replace(/^[#/]+/, "").split("?");
  const parts = p.split("/").filter(Boolean);
  if (parts[0] === "games" && parts[1]) parts[0] = "game";
  return `${BASE}${parts.join("/")}${q ? `?${q}` : ""}`;
}

/** The route an address's path is ("/game/gracia" → ["games", "gracia"]). */
export function partsOf(pathname: string): string[] {
  const rest = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname.replace(/^\/+/, "");
  const parts = rest.split("/").filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch { return p; } });
  if (parts[0] === "game") parts[0] = "games";
  return parts;
}

export function currentRoute(): Route {
  return { parts: partsOf(location.pathname), query: new URLSearchParams(location.search) };
}

/** Which page is shown, as one string (to remember things by page). */
export const routeKey = (): string => location.pathname + location.search;

export function navigate(path: string, o: { replace?: boolean } = {}): void {
  const target = routeToUrl(path);
  if (target !== routeKey()) history[o.replace ? "replaceState" : "pushState"](null, "", target);
  window.dispatchEvent(new Event(ROUTE_EVENT));
}

export const link = (path: string): string => routeToUrl(path);

/** A link that's one of the launcher's own pages (not a game, a file or another site). */
function launcherLink(a: HTMLAnchorElement): string | null {
  if (a.target && a.target !== "_self") return null;
  if (a.hasAttribute("download") || a.dataset.reload !== undefined) return null;
  const href = a.getAttribute("href");
  if (!href || href.startsWith("#") && !href.startsWith("#/")) return null;
  let url: URL;
  try { url = new URL(a.href, location.href); } catch { return null; }
  if (url.origin !== location.origin || !url.pathname.startsWith(BASE)) return null;
  const rest = url.pathname.slice(BASE.length);
  // the games (and their files), downloads, and anything that's a file
  if (/^(games|download|assets|avatars|icons)\//.test(rest) || /\.[a-z0-9]+$/i.test(rest)) return null;
  return url.pathname + url.search;
}

/**
 * Start following the address: links to the launcher's pages change it in place, Back and Forward
 * show the page they come to, and an old "#/…" address becomes its plain one.
 */
export function startRouter(): void {
  const oldStyle = () => {
    if (!location.hash.startsWith("#/")) return false;
    history.replaceState(null, "", routeToUrl(location.hash.slice(2)));
    return true;
  };
  oldStyle();
  // (and one typed or followed while the launcher is open)
  window.addEventListener("hashchange", () => { if (oldStyle()) window.dispatchEvent(new Event(ROUTE_EVENT)); });
  window.addEventListener("popstate", () => window.dispatchEvent(new Event(ROUTE_EVENT)));
  document.addEventListener("click", e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.("a");
    if (!(a instanceof HTMLAnchorElement)) return;
    const to = launcherLink(a);
    if (to === null) return;
    e.preventDefault();
    // (the page you're on: nothing to load, as a link to it did nothing before)
    if (to === routeKey()) return;
    history.pushState(null, "", to);
    window.dispatchEvent(new Event(ROUTE_EVENT));
  });
}
