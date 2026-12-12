/**
 * A PostCSS plugin: every rule that styles `:hover` is kept for screens with a real pointer.
 *
 * On iPhones (and other touch screens) a tap leaves the tapped thing "hovered" until you tap
 * somewhere else, so a button that lights up on hover stays lit after you've pressed it. This
 * moves each `:hover` selector into `@media (hover: hover)`; the rest of the rule (focus,
 * selected, the controller's focus) is left where it was, so nothing changes with a mouse,
 * a keyboard or a controller.
 */
interface Node { type: string; parent?: Node; params?: string; name?: string }
interface Rule extends Node { selector: string; selectors: string[]; clone(o?: object): Rule; before(n: unknown): void; remove(): void }
interface Root { walkRules(cb: (r: Rule) => void): void }
interface Helpers { AtRule: new (o: { name: string; params: string }) => Node & { append(n: unknown): void } }

const inHoverMedia = (n: Node | undefined): boolean => {
  for (let p = n?.parent; p; p = p.parent) if (p.type === "atrule" && p.name === "media" && /\(\s*hover\s*:\s*hover\s*\)/.test(p.params ?? "")) return true;
  return false;
};
const insideKeyframes = (n: Node): boolean => {
  for (let p = n.parent; p; p = p.parent) if (p.type === "atrule" && /keyframes$/.test(p.name ?? "")) return true;
  return false;
};

export function hoverOnly(): { postcssPlugin: string; OnceExit(root: Root, h: Helpers): void } {
  return {
    postcssPlugin: "hover-only",
    OnceExit(root, { AtRule }) {
      const found: Rule[] = [];
      root.walkRules(r => { if (r.selector.includes(":hover") && !insideKeyframes(r) && !inHoverMedia(r)) found.push(r); });
      for (const rule of found) {
        const hover = rule.selectors.filter(s => s.includes(":hover"));
        const rest = rule.selectors.filter(s => !s.includes(":hover"));
        const media = new AtRule({ name: "media", params: "(hover: hover)" });
        media.append(rule.clone({ selectors: hover }));
        rule.before(media);
        if (rest.length) rule.selectors = rest;
        else rule.remove();
      }
    },
  };
}
