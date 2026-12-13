import { myAvatarImg } from "@joanagame/shared";

/** Your avatar picture: the one you chose in tuckzed, the same in every game. */
export function playerAvatar(): HTMLImageElement {
  // (it changes by itself if you choose another avatar while playing, here or elsewhere)
  return myAvatarImg(48);
}

export const CPU_NAMES = { easy: "Pip", normal: "Nova", hard: "Orion" } as const;

/** The computer players' pictures are pieces from the set: Pip a pawn, Nova a knight, Orion a queen (types from core/chess). */
export const CPU_PIECE = { easy: 1, normal: 2, hard: 5 } as const;
