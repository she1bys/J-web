import { avatarImg } from "@joanagame/shared";
import { h } from "./dom";

/** A group's picture for small places (the notification centre): uploaded, or from the library. */
export function groupPicHtml(g: { pic: number; image: string | null }, px: number): HTMLElement {
  if (!g.image) return avatarImg(g.pic, px);
  const img = h("img", { src: g.image, alt: "", width: String(px), height: String(px), decoding: "async" });
  img.addEventListener("error", () => img.replaceWith(avatarImg(g.pic, px)), { once: true });
  return img;
}
