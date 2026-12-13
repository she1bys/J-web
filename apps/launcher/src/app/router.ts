/** Hash routes (#/games/gracia): they work on any static host, including GitHub Pages. */
export interface Route {
  parts: string[];
  query: URLSearchParams;
}

export function currentRoute(): Route {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, q = ""] = raw.split("?");
  return { parts: path.split("/").filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}

export function navigate(path: string): void {
  const target = `#/${path.replace(/^\/+/, "")}`;
  if ((location.hash || "#/") === target) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = target;
}

/**
 * The home page shows as the site's plain address (tuckzed.com/), not ".../#/". Links to it are
 * still "#/" (so going home never reloads the page); once there, the "#/" is taken off the address
 * without a new step in the history. A link home while already home does nothing, as before.
 */
export function tidyHomeUrl(): void {
  if (location.hash === "#/" || location.hash === "#") history.replaceState(history.state, "", location.pathname + location.search);
}
export function keepHomeTidy(): void {
  document.addEventListener("click", e => {
    if (location.hash || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.("a");
    if (a?.getAttribute("href") === "#/" && !a.target) e.preventDefault();
  });
}

export const link = (path: string): string => `#/${path.replace(/^\/+/, "")}`;
