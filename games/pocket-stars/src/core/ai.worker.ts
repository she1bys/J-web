/// <reference lib="webworker" />
import { planShot, type Level } from "./ai";
import type { Ball } from "./physics";
import type { RulesState } from "./rules";

/** Runs the computer player off the main thread so the table keeps animating while it thinks. */
self.onmessage = (e: MessageEvent<{ id: number; rules: RulesState; balls: Ball[]; level: Level }>) => {
  const { id, rules, balls, level } = e.data;
  const plan = planShot(rules, balls, level);
  (self as unknown as Worker).postMessage({ id, plan });
};
