import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";
import { padKind } from "./gamepad";
import { toast } from "./toast";

/** What each standard button is called, Xbox way and PlayStation way. */
const NAMES: [xbox: string, ps: string][] = [
  ["A", "Cross"], ["B", "Circle"], ["X", "Square"], ["Y", "Triangle"],
  ["LB", "L1"], ["RB", "R1"], ["LT", "L2"], ["RT", "R2"],
  ["View", "Share"], ["Start", "Options"], ["LS", "L3"], ["RS", "R3"],
  ["Up", "Up"], ["Down", "Down"], ["Left", "Left"], ["Right", "Right"], ["Guide", "PS"],
];
const HOLD_TO_CLOSE = 1000;

/**
 * The controller test, as a console's settings have: every button lights up as it's pressed, the
 * triggers fill, the sticks move, and the controller can rumble. While it's open the launcher
 * doesn't act on the pad (components/gamepad.ts), so B can be tried too: holding it closes the window.
 */
export function openPadTest(): void {
  const d = new Dialog("Controller test", "pad-test");
  d.el.setAttribute("data-pad-test", "");
  const name = h("p", { class: "pt-name" });
  const caps = NAMES.map(([x], i) => h("span", { class: `pt-btn pt-b${i}`, dataset: { i: String(i) } }, x));
  const trig = [0, 1].map(() => h("span", { class: "pt-fill" }));
  const sticks = [0, 1].map(() => h("span", { class: "pt-dot" }));
  const vals = [0, 1].map(() => h("small", { class: "pt-val" }, "0.00, 0.00"));
  const closing = h("span", { class: "pt-closing" });
  const rumble = h("button", { class: "btn btn-sm", type: "button", "data-sfx": "pick" }, icon("gamepad", 16), "Rumble");
  rumble.addEventListener("click", () => {
    const p = pad();
    const act = (p as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | null)?.vibrationActuator;
    if (!act?.playEffect) return toast("This controller or browser can't rumble");
    void act.playEffect("dual-rumble", { duration: 400, strongMagnitude: 0.8, weakMagnitude: 0.5 }).catch(() => {});
  });
  const board = h("div", { class: "pt-board" },
    h("div", { class: "pt-row" }, h("span", { class: "pt-trig" }, "LT", trig[0]), caps[4], h("span", { class: "pt-gap" }), caps[5], h("span", { class: "pt-trig" }, "RT", trig[1])),
    h("div", { class: "pt-row pt-mid" },
      h("div", { class: "pt-stick" }, sticks[0], vals[0]),
      h("div", { class: "pt-centre" }, caps[8], caps[16], caps[9]),
      h("div", { class: "pt-face" }, caps[3], caps[2], caps[1], caps[0])),
    h("div", { class: "pt-row pt-mid" },
      h("div", { class: "pt-dpad" }, caps[12], caps[14], caps[15], caps[13]),
      h("div", { class: "pt-centre" }, caps[10], caps[11]),
      h("div", { class: "pt-stick" }, sticks[1], vals[1])));
  d.set(
    h("div", { class: "auth-head" }, icon("gamepad", 32), h("h2", null, "Controller test")),
    name, board,
    h("div", { class: "pt-foot" }, rumble, h("span", { class: "pt-hint" }, closing, "Hold B to close")));
  let raf = 0;
  let bSince = 0;
  const pad = (): Gamepad | null => navigator.getGamepads?.().find(p => p?.connected) ?? null;
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const p = pad();
    const ps = padKind() === "ps";
    name.textContent = p ? p.id.replace(/\s*\(.*?\)\s*/g, " ").trim() || "Controller" : "No controller yet: connect one and press any button.";
    board.classList.toggle("off", !p);
    caps.forEach((c, i) => {
      c.textContent = NAMES[i][ps ? 1 : 0];
      c.classList.toggle("on", !!p?.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5));
    });
    trig.forEach((t, k) => { t.style.transform = `scaleX(${p?.buttons[6 + k]?.value ?? 0})`; });
    sticks.forEach((s, k) => {
      const x = p?.axes[k * 2] ?? 0, y = p?.axes[k * 2 + 1] ?? 0;
      s.style.transform = `translate(${x * 26}px, ${y * 26}px)`;
      vals[k].textContent = `${x.toFixed(2)}, ${y.toFixed(2)}`;
    });
    // hold B to close (a press alone only lights it up, so it can be tested)
    const b = !!p?.buttons[1]?.pressed;
    if (!b) bSince = 0;
    else if (!bSince) bSince = now;
    const held = bSince ? Math.min(1, (now - bSince) / HOLD_TO_CLOSE) : 0;
    closing.style.setProperty("--p", String(held));
    if (held >= 1) d.close();
  };
  raf = requestAnimationFrame(draw);
  d.open(() => cancelAnimationFrame(raf));
}
