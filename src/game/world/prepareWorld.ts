import { buildWorld, type BuiltWorld, type WorldRecipe } from "./generate";
import { loadWorld, type WorldMeta } from "./WorldStore";

/**
 * Build a saved world in a background thread (falling back to this one if workers aren't
 * available). Start it early, e.g. while the intro plays, and hand the result to the Game.
 */
export function prepareWorld(meta: WorldMeta): Promise<BuiltWorld> {
  const recipe: WorldRecipe = { mapId: meta.mapId, seed: meta.seed, size: meta.size, edits: loadWorld(meta.id)?.edits ?? [] };
  return new Promise<BuiltWorld>(resolve => {
    const inline = () => resolve(buildWorld(recipe));
    let worker: Worker;
    try {
      worker = new Worker(new URL("./generate.worker.ts", import.meta.url), { type: "module" });
    } catch {
      return inline();
    }
    worker.onmessage = (e: MessageEvent<{ ok: boolean; world?: BuiltWorld }>) => {
      worker.terminate();
      if (e.data.ok && e.data.world) resolve(e.data.world);
      else inline();
    };
    worker.onerror = () => {
      worker.terminate();
      inline();
    };
    worker.postMessage(recipe);
  });
}
