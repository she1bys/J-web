import { h } from "./dom";
import { currentInput, padKind } from "./gamepad";

export type Button = "a" | "b" | "x" | "y" | "lb" | "rb" | "start";

/** What each button is called on the keyboard, when no controller is in use. */
const KEYS: Record<Button, string> = { a: "Enter", b: "Esc", x: "X", y: "I", lb: "Q", rb: "E", start: "S" };
const XBOX: Record<Button, string> = { a: "A", b: "B", x: "X", y: "Y", lb: "LB", rb: "RB", start: "Menu" };
const PS: Record<Button, string> = { a: "Cross", b: "Circle", x: "Square", y: "Triangle", lb: "L1", rb: "R1", start: "Options" };

/** The PlayStation face buttons as plain shapes (not the logo marks). */
const PS_SHAPES: Partial<Record<Button, string>> = {
  a: '<path d="M7 7l10 10M17 7 7 17"/>',
  b: '<circle cx="12" cy="12" r="5.5"/>',
  x: '<rect x="6.5" y="6.5" width="11" height="11" rx="0.5"/>',
  y: '<path d="M12 6.2 18 16.8H6z"/>',
};

const svg = (body: string): SVGElement => {
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
  return t.content.firstElementChild as SVGElement;
};

/** A small button cap: a round one for face buttons, a pill for keys and shoulder buttons. */
export function buttonCap(b: Button): HTMLElement {
  const input = currentInput();
  if (input === "pad") {
    const ps = padKind() === "ps";
    const label = ps ? PS[b] : XBOX[b];
    const shape = ps ? PS_SHAPES[b] : undefined;
    if (shape) return h("span", { class: `cap cap-face cap-${b}`, "aria-label": label, title: label }, svg(shape));
    const face = b === "a" || b === "b" || b === "x" || b === "y";
    return h("span", { class: `cap ${face ? `cap-face cap-${b}` : "cap-key"}`, "aria-label": label, title: label }, label);
  }
  return h("span", { class: "cap cap-key", "aria-label": `${KEYS[b]} key` }, KEYS[b]);
}

/** A row of hints: a cap and what it does. */
export function hintRow(items: [Button, string][]): HTMLElement {
  return h("div", { class: "hints" }, items.map(([b, text]) => h("span", { class: "hint" }, buttonCap(b), h("span", null, text))));
}
