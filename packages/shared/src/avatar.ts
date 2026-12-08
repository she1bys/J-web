/**
 * Avatars: ten pictures, shared by the launcher and every game. Your account keeps which one is
 * yours (`{ pic: 1…10 }` in the profile's `avatar`), and every game shows it.
 *
 * The pictures are `packages/shared/avatars/avatar-01` … `avatar-10`. A `.png`, `.webp` or `.jpg`
 * there wins over the `.svg` placeholder of the same number, so new pictures only need dropping in.
 */

const FILES = import.meta.glob("../avatars/avatar-*.{png,webp,jpg,jpeg,svg}", {
  eager: true, query: "?url", import: "default",
}) as Record<string, string>;

/** The characters, in order: avatar 1 is Max. */
const NAMES = ["Max", "Ruby", "Kai", "Zara", "Leo", "Mia", "Theo", "Ivy", "Sam", "Juno"];

export interface AvatarPic { id: number; name: string; url: string }

/** A picture beats the placeholder drawing. */
const RANK: Record<string, number> = { png: 0, webp: 0, jpg: 0, jpeg: 0, svg: 1 };

export const AVATARS: AvatarPic[] = NAMES.map((name, i) => {
  const id = i + 1;
  const tag = `avatar-${String(id).padStart(2, "0")}.`;
  const found = Object.keys(FILES)
    .filter(path => path.slice(path.lastIndexOf("/") + 1).startsWith(tag))
    .sort((a, b) => (RANK[a.split(".").pop()!.toLowerCase()] ?? 2) - (RANK[b.split(".").pop()!.toLowerCase()] ?? 2));
  return { id, name, url: found.length ? FILES[found[0]!]! : "" };
});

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
      return (((n % AVATARS.length) + AVATARS.length) % AVATARS.length) + 1;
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
