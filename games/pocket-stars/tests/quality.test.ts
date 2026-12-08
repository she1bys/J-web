import { describe, expect, it } from "vitest";
import { FrameWatch, MAX_PIXELS, renderScale } from "../src/game/quality";

describe("render scale", () => {
  it("draws a phone at its own density", () => {
    expect(renderScale(3, 852, 393, "sharp")).toBe(3);
    expect(renderScale(3, 393, 852, "smooth")).toBe(2);
    expect(renderScale(2, 1180, 820, "sharp")).toBe(2);
  });

  it("supersamples a 1x screen and stays within 4K", () => {
    expect(renderScale(1, 1280, 720, "sharp")).toBe(1.5);
    expect(renderScale(1, 1280, 720, "smooth")).toBe(1);
    const k = renderScale(2, 2560, 1440, "sharp");
    expect(2560 * 1440 * k * k).toBeLessThanOrEqual(MAX_PIXELS * 1.01);
    expect(renderScale(1, 3840, 2160, "sharp")).toBe(1);
  });

  it("respects the safety net's cap and bad input", () => {
    expect(renderScale(3, 852, 393, "sharp", 2.25)).toBe(2.25);
    expect(renderScale(NaN, 800, 600, "smooth")).toBe(1);
  });
});

describe("frame watch", () => {
  it("steps down only when well under 25 frames a second", () => {
    const w = new FrameWatch();
    let t = 0, down = false;
    // a phone in low-power mode: a steady 30
    for (let i = 0; i < 400; i++) down ||= w.add((t += 33.4), 33.4);
    expect(down).toBe(false);
    for (let i = 0; i < 130; i++) down ||= w.add((t += 55), 55);
    expect(down).toBe(true);
  });

  it("ignores the moment after a resize", () => {
    const w = new FrameWatch();
    w.hush(0);
    let down = false;
    for (let i = 0; i < 50; i++) down ||= w.add(i * 55, 55);
    expect(down).toBe(false);
  });
});
