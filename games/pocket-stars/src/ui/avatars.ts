import { lookPreviewSvg, type CharacterLook } from "@joanagame/shared";

/** Head-and-shoulders of the player's character, cropped from the shared avatar picture. */
export function playerAvatar(look: CharacterLook | null): string {
  if (!look) return blankAvatar();
  return lookPreviewSvg(look).replace('viewBox="0 0 16 32"', 'viewBox="1 -1 14 14"').replace('width="64" height="128"', 'width="40" height="40"');
}

/** A plain outline person, for a second player with no character. */
export function blankAvatar(): string {
  return `<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><circle cx="20" cy="15" r="7" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M7 37c1-8 6-12 13-12s12 4 13 12" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>`;
}

/** The computer players: a ball with a face, a different look per level. */
export function cpuAvatar(level: "easy" | "normal" | "hard"): string {
  const color = { easy: "#f7c21a", normal: "#2f6fe0", hard: "#101010" }[level];
  const brow = level === "hard" ? '<path d="M12 15l5 2M28 15l-5 2" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>' : "";
  const mouth = level === "easy" ? '<path d="M15 25q5 4 10 0" fill="none" stroke="#000" stroke-width="2.2" stroke-linecap="round"/>' : '<path d="M15.5 25.5h9" stroke="#000" stroke-width="2.2" stroke-linecap="round"/>';
  return `<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="${color}" stroke="#fff" stroke-width="2.4"/><ellipse cx="20" cy="21" rx="11" ry="10" fill="#fff"/><circle cx="16" cy="19" r="1.9" fill="#000"/><circle cx="24" cy="19" r="1.9" fill="#000"/>${mouth}${brow}</svg>`;
}

export const CPU_NAMES = { easy: "Pip", normal: "Nova", hard: "Orion" } as const;
