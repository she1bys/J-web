/**
 * Avatars: hundreds of pictures in packs, shared by the launcher and every game. Your account
 * keeps which one is yours (`{ pic }` in the profile's `avatar`), and every game shows it.
 *
 * The pictures are `packages/shared/avatars/avatar-01`, `avatar-02`, …, made by
 * `scripts/avatars.mjs`, which also writes `avatars.json` (names, packs, groups, credits). A `.png`,
 * `.webp` or `.jpg` there wins over the `.svg` of the same number. They're files of their own
 * (the `avatarFiles()` Vite plugin puts them in the site's `avatars/` folder), so a page only
 * downloads the ones it shows.
 */
import LIST from "../avatars/avatars.json";

/** Set by the `avatarFiles()` Vite plugin: where the pictures are, and which aren't `.svg`. */
declare const __AVATARS__: { base: string; ext: Record<string, string> } | undefined;
const FILES = typeof __AVATARS__ !== "undefined" ? __AVATARS__ : { base: "/avatars/", ext: {} as Record<string, string> };
const BASE = typeof document !== "undefined" ? new URL(FILES.base, document.baseURI).href : FILES.base;

/** Who drew a pack's pictures, and under what licence. */
export interface AvatarCredit { work: string; by: string; url: string; license: string }
export interface AvatarPack { name: string; group: string; credit: AvatarCredit; avatars: AvatarPic[] }

export interface AvatarPic {
  id: number; name: string; pack: string; url: string;
  /** The picture's background, top-left to bottom-right (to light things around it in its colour). */
  colors: readonly [string, string];
}

export const AVATARS: AvatarPic[] = LIST.avatars.map(({ id, name, pack, colors }) => ({
  id, name, pack,
  url: `${BASE}avatar-${String(id).padStart(2, "0")}.${FILES.ext[id] ?? "svg"}`,
  colors: [colors[0]!, colors[1]!] as const,
}));

/** The packs, in order, each with its pictures. */
export const AVATAR_PACKS: AvatarPack[] = LIST.packs.map(p => ({ ...p, avatars: AVATARS.filter(a => a.pack === p.name) }));

/** The packs gathered into groups (People, Faces, Robots & fun, Patterns), in order. */
export const AVATAR_GROUPS: { name: string; packs: AvatarPack[] }[] = LIST.groups
  .map(name => ({ name, packs: AVATAR_PACKS.filter(p => p.group === name) }))
  .filter(g => g.packs.length);

/** How many pictures there were before packs: a look from before pictures picks among these. */
const FIRST_SET = 10;

/** What a profile keeps: which picture. */
export interface Avatar { pic: number }

export const DEFAULT_AVATAR: Avatar = { pic: 1 };

/**
 * The picture for whatever an account or device has kept: `{ pic }`, or a look from before
 * avatars were pictures (skin, hair, outfit and heart colours), which picks one picture for good.
 */
export function avatarPic(saved: unknown): number {
  if (saved && typeof saved === "object") {
    const o = saved as Record<string, unknown>;
    if (typeof o.pic === "number" && Number.isInteger(o.pic) && o.pic >= 1 && o.pic <= AVATARS.length) return o.pic;
    if (typeof o.skin === "number") {
      const n = (o.skin as number) * 7 + (Number(o.hair) || 0) * 3 + (Number(o.outfit) || 0) + (Number(o.accent) || 0);
      return (((n % FIRST_SET) + FIRST_SET) % FIRST_SET) + 1;
    }
  }
  return DEFAULT_AVATAR.pic;
}

export const avatarInfo = (pic: number): AvatarPic => AVATARS[Math.min(AVATARS.length, Math.max(1, Math.round(pic))) - 1]!;

/** An `<img>` of avatar `pic`, `size` CSS pixels square, as HTML (for menus built from strings). */
export function avatarImgHtml(pic: number, size = 40, cls = "avatar-pic"): string {
  const a = avatarInfo(pic);
  return `<img class="${cls}" src="${a.url}" width="${size}" height="${size}" alt="" draggable="false" decoding="async" data-pic="${a.id}">`;
}

/** The same as an element. */
export function avatarImg(pic: number, size = 40, cls = "avatar-pic"): HTMLImageElement {
  const a = avatarInfo(pic);
  const img = document.createElement("img");
  img.className = cls;
  img.src = a.url;
  img.width = size;
  img.height = size;
  img.alt = "";
  img.draggable = false;
  img.decoding = "async";
  img.dataset.pic = String(a.id);
  return img;
}
