/// <reference lib="webworker" />
import { chooseMove, type Level } from "./ai";

/** Runs the computer player off the main thread so the board keeps animating while it thinks. */
self.onmessage = (e: MessageEvent<{ id: number; fen: string; moves: string[]; level: Level; seed: number }>) => {
  const { id, fen, moves, level, seed } = e.data;
  const move = chooseMove(fen, moves, level, seed);
  (self as unknown as Worker).postMessage({ id, move });
};
