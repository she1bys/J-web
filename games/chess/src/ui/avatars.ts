import { lookPreviewSvg, type CharacterLook } from "@joanagame/shared";

/** Head-and-shoulders of the player's character, cropped from the shared avatar picture. */
export function playerAvatar(look: CharacterLook): string {
  return lookPreviewSvg(look).replace('viewBox="0 0 16 32"', 'viewBox="1 -1 14 14"').replace('width="64" height="128"', 'width="40" height="40"');
}

export const CPU_NAMES = { easy: "Pip", normal: "Nova", hard: "Orion" } as const;

/** The computer players' pictures are pieces from the set: Pip a pawn, Nova a knight, Orion a queen (types from core/chess). */
export const CPU_PIECE = { easy: 1, normal: 2, hard: 5 } as const;
