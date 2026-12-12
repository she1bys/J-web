import { h } from "./dom";
import { currentInput, padKind } from "./gamepad";

export type Button = "a" | "b" | "x" | "y" | "lb" | "rb" | "rs" | "start";

/** What each button is called on the keyboard, when no controller is in use. */
const KEYS: Record<Button, string> = { a: "Enter", b: "Esc", x: "X", y: "I", lb: "Q", rb: "E", rs: "PgDn", start: "S" };
const XBOX: Record<Button, string> = { a: "A", b: "B", x: "X", y: "Y", lb: "LB", rb: "RB", rs: "Right stick", start: "Start" };
const PS: Record<Button, string> = { a: "Cross", b: "Circle", x: "Square", y: "Triangle", lb: "L1", rb: "R1", rs: "R3", start: "Options" };

/** The PlayStation face buttons as plain shapes (not the logo marks). */
const PS_SHAPES: Partial<Record<Button, string>> = {
  a: '<path d="M7 7l10 10M17 7 7 17"/>',
  b: '<circle cx="12" cy="12" r="5.5"/>',
  x: '<rect x="6.5" y="6.5" width="11" height="11" rx="0.5"/>',
  y: '<path d="M12 6.2 18 16.8H6z"/>',
};

/** The Xbox 360 look, drawn here (not Microsoft's artwork): glossy round face buttons in their
 *  colours with a white letter, dark bumpers curved like the controller's shoulders, and the
 *  silver Start button with its arrow. */
const FACE: Partial<Record<Button, [fill: string, rim: string]>> = {
  a: ["#5db12f", "#2f6b13"],
  b: ["#e2312d", "#8e1714"],
  x: ["#2b7bd6", "#154a8a"],
  y: ["#f2b705", "#9a6f00"],
};
const FONT = `font-family="'Barlow Condensed', 'Arial Narrow', Arial, sans-serif" font-weight="700"`;

function x360(b: Button): string {
  const face = FACE[b];
  if (face) {
    const [fill, rim] = face;
    return `<svg class="x360" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <circle cx="16" cy="16" r="15.5" fill="${rim}"/>
      <circle cx="16" cy="16" r="13.5" fill="${fill}"/>
      <ellipse cx="16" cy="10" rx="10" ry="6.5" fill="#fff" opacity="0.3"/>
      <text x="16" y="22" text-anchor="middle" font-size="17" ${FONT} fill="#fff" stroke="${rim}" stroke-width="0.6" paint-order="stroke">${b.toUpperCase()}</text>
    </svg>`;
  }
  if (b === "lb" || b === "rb") {
    // the left bumper rises to the left, the right one to the right
    const shape = "M3 23.5 H41 a2.5 2.5 0 0 0 2.5-2.5 V11 a3 3 0 0 0-3-3 H20 C11 8 4.5 11.5 1.5 17.5 V22 a1.5 1.5 0 0 0 1.5 1.5z";
    const flip = b === "rb" ? ` transform="translate(45 0) scale(-1 1)"` : "";
    return `<svg class="x360 x360-bumper" viewBox="0 0 45 26" width="45" height="26" aria-hidden="true">
      <path d="${shape}"${flip} fill="#2b2e33" stroke="#111316" stroke-width="1"/>
      <path d="M8 11.5 H38" stroke="#fff" stroke-opacity="0.18" stroke-width="2" stroke-linecap="round"${flip}/>
      <text x="${b === "lb" ? 26 : 19}" y="20.5" text-anchor="middle" font-size="13" ${FONT} fill="#fff">${b.toUpperCase()}</text>
    </svg>`;
  }
  if (b === "rs") {
    // the right stick from above: a dark dome with a grippy ring, and arrows up and down
    return `<svg class="x360" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <circle cx="16" cy="16" r="15.5" fill="#111316"/>
      <circle cx="16" cy="16" r="13" fill="#2b2e33" stroke="#4a4f56" stroke-width="2" stroke-dasharray="2 2.4"/>
      <circle cx="16" cy="16" r="8.5" fill="#3a3e44"/>
      <path d="M16 4.5 19 8H13zM16 27.5 19 24H13z" fill="#fff"/>
      <text x="16" y="19.6" text-anchor="middle" font-size="9.5" ${FONT} fill="#fff">RS</text>
    </svg>`;
  }
  return `<svg class="x360" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="#e9ecef" stroke="#8a9096" stroke-width="1.5"/>
      <ellipse cx="16" cy="11" rx="10" ry="6" fill="#fff" opacity="0.7"/>
      <path d="M12.5 10 L21.5 16 L12.5 22z" fill="#2b2e33"/>
    </svg>`;
}

const svg = (body: string): SVGElement => {
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
  return t.content.firstElementChild as SVGElement;
};

/** A small button cap: a round one for face buttons, a pill for keys and shoulder buttons. */
export function buttonCap(b: Button, as?: "pad"): HTMLElement {
  const input = as ?? currentInput();
  if (input === "pad") {
    const ps = padKind() === "ps";
    const label = ps ? PS[b] : XBOX[b];
    if (!ps) {
      const t = document.createElement("template");
      t.innerHTML = x360(b);
      return h("span", { class: `cap cap-x360 cap-${b}`, role: "img", "aria-label": label, title: label }, t.content.firstElementChild as SVGElement);
    }
    const shape = PS_SHAPES[b];
    if (shape) return h("span", { class: `cap cap-face cap-${b}`, "aria-label": label, title: label }, svg(shape));
    return h("span", { class: "cap cap-key", "aria-label": label, title: label }, label);
  }
  return h("span", { class: "cap cap-key", "aria-label": `${KEYS[b]} key` }, KEYS[b]);
}

/** A row of hints: a cap and what it does. */
export function hintRow(items: [Button, string][]): HTMLElement {
  return h("div", { class: "hints" }, items.map(([b, text]) => h("span", { class: "hint" }, buttonCap(b), h("span", null, text))));
}
