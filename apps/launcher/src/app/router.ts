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
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = target;
}

export const link = (path: string): string => `#/${path.replace(/^\/+/, "")}`;
