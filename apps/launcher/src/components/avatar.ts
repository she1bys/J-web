import { lookPreviewSvg, type CharacterLook } from "@joanagame/shared";
import { h, trusted } from "./dom";

const DEFAULT: CharacterLook = { skin: 0, hair: 0, outfit: 0, accent: 0 };

/** A player's pixel character in a frame. Sizes: sm (chip), md (cards), lg (profile). */
export function avatar(look: CharacterLook | null | undefined, size: "sm" | "md" | "lg" = "md"): HTMLElement {
  return h("span", { class: `avatar avatar-${size}`, "aria-hidden": "true" }, trusted(lookPreviewSvg(look ?? DEFAULT)));
}
