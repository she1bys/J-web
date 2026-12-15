import { badgeInfo } from "@joanagame/shared/badges";

/**
 * The badges are pictures of small 3D models: bevelled pieces of gold, silver and bronze with
 * enamel set into them and words raised on banners, lit like a studio shot, on a clear background
 * with a soft shadow. They follow the U.S. Army's insignia (chevrons and rockers, bars, oak leaves,
 * an eagle, stars), and the honors are emblems of their own.
 *
 * They're made by scripts/badges (`npm run badges -w apps/launcher`) into public/badges/: each at
 * 288px with every detail, for 64px and up, and in sm/ at 128px, without the words and the finest
 * detail, for smaller.
 */
export const BADGE_SMALL_BELOW = 64;

/** Where a badge's picture is, for showing it `px` wide. */
export function insigniaUrl(id: string, px = 48): string {
  const known = badgeInfo(id) ? id : "bg";
  return `${import.meta.env.BASE_URL}badges/${px < BADGE_SMALL_BELOW ? "sm/" : ""}${known}.webp`;
}

/** A badge as an element (a <span> holding its picture). `label`: what a screen reader says (default: its name). */
export function insignia(id: string, px = 48, label?: string): HTMLElement {
  const info = badgeInfo(id);
  const name = label ?? info?.name ?? "Badge";
  const el = document.createElement("span");
  el.className = "insignia-wrap";
  const img = document.createElement("img");
  img.className = `insignia insignia-${info?.group ?? "enlisted"}`;
  img.src = insigniaUrl(id, px);
  img.width = img.height = px;
  img.alt = name;
  img.title = name;
  img.decoding = "async";
  img.draggable = false;
  el.append(img);
  return el;
}
