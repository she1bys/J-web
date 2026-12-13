import { myAvatarImg } from "@joanagame/shared";

/** Your avatar picture: the one you chose in tuckzed, the same in every game. */
export function playerAvatar(): HTMLImageElement {
  // (it changes by itself if you choose another avatar while playing, here or elsewhere)
  return myAvatarImg(48);
}

// (The computer players and a friend get a 3D ball with a face: game/three/hud3d.ts.)

export const CPU_NAMES = { easy: "Pip", normal: "Nova", wild: "Blaze", hard: "Orion", expert: "Vega" } as const;
