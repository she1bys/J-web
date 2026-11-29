import { buildWorld, type WorldRecipe } from "./generate";

/** Builds worlds off the main thread so menus and the intro stay smooth. */
self.onmessage = (e: MessageEvent<WorldRecipe>) => {
  try {
    const w = buildWorld(e.data);
    (self as unknown as Worker).postMessage({ ok: true, world: w }, [w.data.buffer, w.meta.buffer, w.light.buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: String(err) });
  }
};
