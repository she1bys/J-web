import type { MapDefinition } from "./types";
import { meadow } from "./meadow";
import { desert } from "./desert";
import { snowyPeaks } from "./snowyPeaks";
import { sunsetIslands } from "./sunsetIslands";
import { flatlands } from "./flatlands";

/** Every playable map, in the order shown on the map select screen. */
export const MAPS: readonly MapDefinition[] = [meadow, desert, snowyPeaks, sunsetIslands, flatlands];

export function getMap(id: string): MapDefinition {
  return MAPS.find(m => m.id === id) ?? MAPS[0];
}

/** How big a world is, across (height stays the map's own). */
export type WorldSize = "normal" | "large" | "huge";

export const WORLD_SIZES: readonly { id: WorldSize; name: string; scale: number }[] = [
  { id: "normal", name: "Normal", scale: 1 },
  { id: "large", name: "Large", scale: 2 },
  { id: "huge", name: "Huge", scale: 3 },
];

/** The block dimensions of a world on this map at this size. */
export function worldDimensions(map: MapDefinition, size: WorldSize = "normal"): { x: number; y: number; z: number } {
  const scale = WORLD_SIZES.find(s => s.id === size)?.scale ?? 1;
  return { x: map.size.x * scale, y: map.size.y, z: map.size.z * scale };
}

export type { MapDefinition, Vec3 } from "./types";
