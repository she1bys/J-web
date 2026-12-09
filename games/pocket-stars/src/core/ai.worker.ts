/// <reference lib="webworker" />
import { planShot, type Level, type Tune } from "./ai";
import type { Ball } from "./physics";
import type { RulesState } from "./rules";

/** Runs the computer player off the main thread so the table keeps animating while it thinks. */
self.onmessage = (e: MessageEvent<{ id: number; rules: RulesState; balls: Ball[]; level: Level | Tune; exact?: boolean }>) => {
  const { id, rules, balls, level, exact } = e.data;
  const plan = planShot(rules, balls, level, Math.random, !!exact);
  (self as unknown as Worker).postMessage({ id, plan });
};
