import { lookPreviewSvg, type CharacterLook } from "@joanagame/shared";

/** Head-and-shoulders of the player's character, cropped from the shared avatar picture. */
export function playerAvatar(look: CharacterLook): string {
  return lookPreviewSvg(look).replace('viewBox="0 0 16 32"', 'viewBox="1 -1 14 14"').replace('width="64" height="128"', 'width="40" height="40"');
}

// (The computer players and a friend without a character get a 3D ball with a face: game/three/hud3d.ts.)

export const CPU_NAMES = { easy: "Pip", normal: "Nova", hard: "Orion" } as const;
