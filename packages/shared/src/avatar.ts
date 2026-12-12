/**
 * Avatars: thirty pictures in three packs, shared by the launcher and every game. Your account
 * keeps which one is yours (`{ pic: 1…30 }` in the profile's `avatar`), and every game shows it.
 *
 * The pictures are `packages/shared/avatars/avatar-01` … `avatar-30`, made by
 * `scripts/avatars.mjs`, which also writes `avatars.json` (names, packs, credits). A `.png`,
 * `.webp` or `.jpg` there wins over the `.svg` of the same number.
 */
import LIST from "../avatars/avatars.json";

const FILES = import.meta.glob("../avatars/avatar-*.{png,webp,jpg,jpeg,svg}", {
  eager: true, query: "?url", import: "default",
}) as Record<string, string>;

/** Who drew a pack's pictures, and under what licence. */
export interface AvatarCredit { work: string; by: string; url: string; license: string }
export interface AvatarPack { name: string; credit: AvatarCredit; avatars: AvatarPic[] }

export interface AvatarPic {
  id: number; name: string; pack: string; url: string;
  /** The picture's background, top-left to bottom-right (to light things around it in its colour). */
  colors: readonly [string, string];
}

/** A picture beats the placeholder drawing. */
const RANK: Record<string, number> = { png: 0, webp: 0, jpg: 0, jpeg: 0, svg: 1 };

export const AVATARS: AvatarPic[] = LIST.avatars.map(({ id, name, pack, colors }) => {
  const tag = `avatar-${String(id).padStart(2, "0")}.`;
  const found = Object.keys(FILES)
    .filter(path => path.slice(path.lastIndexOf("/") + 1).startsWith(tag))
    .sort((a, b) => (RANK[a.split(".").pop()!.toLowerCase()] ?? 2) - (RANK[b.split(".").pop()!.toLowerCase()] ?? 2));
  return { id, name, pack, url: found.length ? FILES[found[0]!]! : "", colors: [colors[0]!, colors[1]!] as const };
});

/** The packs, in order, each with its pictures. */
export const AVATAR_PACKS: AvatarPack[] = LIST.packs.map(p => ({ ...p, avatars: AVATARS.filter(a => a.pack === p.name) }));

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
  return `<img class="${cls}" src="${a.url}" width="${size}" height="${size}" alt="" draggable="false" decoding="async">`;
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
  return img;
}
