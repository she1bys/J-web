/** Whether to keep movement to a minimum: the device asks for it, or you chose "less" in Settings. */
export const reducedMotion = (): boolean =>
  document.documentElement.dataset.motion === "less" || matchMedia("(prefers-reduced-motion: reduce)").matches;
