import { avatarImg } from "@joanagame/shared";
import { h } from "./dom";

const PX = { sm: 38, md: 56, lg: 160 } as const;

/** A player's avatar picture in a frame. Sizes: sm (chip), md (cards), lg (profile). */
export function avatar(pic: number, size: "sm" | "md" | "lg" = "md"): HTMLElement {
  return h("span", { class: `avatar avatar-${size}`, "aria-hidden": "true" }, avatarImg(pic, PX[size]));
}
