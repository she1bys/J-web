import { afterEach, describe, expect, it } from "vitest";
import { GamepadControls } from "../src/game/input/GamepadControls";
import { emptyInput, type InputActions } from "../src/game/input/InputState";
import { PAD } from "../src/core/gamepad";

/** A fake controller the test can push buttons and sticks on. */
function fakePad() {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons };
  Object.defineProperty(globalThis, "navigator", { value: { getGamepads: () => [pad] }, configurable: true });
  return pad;
}

const actions = () => {
  const calls: string[] = [];
  const a: InputActions = {
    use: () => calls.push("use"),
    openInventory: () => calls.push("inventory"),
    openCommands: () => calls.push("commands"),
    dropItem: () => calls.push("drop"),
    toggleCamera: () => calls.push("camera"),
    toggleFly: () => calls.push("fly"),
    selectSlot: () => calls.push("select"),
    cycleSlot: d => calls.push(`slot${d}`),
    pause: () => calls.push("pause"),
  };
  return { a, calls };
};

const hooks = { uiOpen: () => false, closeUi: () => {}, dead: () => false, respawn: () => {}, onConnect: () => {} };

afterEach(() => {
  Object.defineProperty(globalThis, "navigator", { value: undefined, configurable: true });
});

describe("gamepad", () => {
  it("sticks move and look; releasing hands control back", () => {
    const pad = fakePad();
    const s = emptyInput();
    const { a } = actions();
    const g = new GamepadControls(s, a, hooks);
    pad.axes = [0, -1, 1, 0];
    g.poll(0.1);
    expect(s.moveZ).toBeLessThan(-0.9);
    expect(s.lookX).toBeGreaterThan(50);
    pad.axes = [0, 0.05, 0, 0]; // inside the dead zone
    g.poll(0.1);
    expect(s.moveZ).toBe(0);
    // The keyboard can now drive the state without the pad overwriting it
    s.moveX = 1;
    g.poll(0.1);
    expect(s.moveX).toBe(1);
  });

  it("buttons fire once per press", () => {
    const pad = fakePad();
    const s = emptyInput();
    const { a, calls } = actions();
    const g = new GamepadControls(s, a, hooks);
    pad.buttons[PAD.RB].pressed = true;
    pad.buttons[PAD.RT].pressed = true;
    g.poll(0.016);
    g.poll(0.016);
    expect(calls.filter(c => c === "slot1").length).toBe(1);
    expect(s.mining).toBe(true);
    pad.buttons[PAD.Start].pressed = true;
    g.poll(0.016);
    expect(calls).toContain("pause");
  });
});
