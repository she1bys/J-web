import { buttonCap, type Button } from "./buttonHint";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";
import { onPadButton } from "./gamepad";
import { sfx } from "./sound";

const TYPES = new Set(["text", "search", "email", "password", "url", "tel", ""]);

/** A box you type in (not a checkbox, not one that's locked). */
export function typeable(el: Element): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly;
  return el instanceof HTMLInputElement && TYPES.has(el.getAttribute("type") ?? "") && !el.disabled && !el.readOnly;
}

const ROWS = ["1234567890", "qwertyuiop", "asdfghjkl-", "zxcvbnm_.@"];

/**
 * An on-screen keyboard for a controller, like a console's: the box being typed in at the top,
 * the keys under it. Each key types as it's pressed (so a search filters as you go). X deletes,
 * Y is a space, Start or Done finishes, B closes. Typing on a real keyboard still works too.
 */
export function openPadKeyboard(field: HTMLInputElement | HTMLTextAreaElement): void {
  const secret = field instanceof HTMLInputElement && field.type === "password";
  const label = field.getAttribute("aria-label") || field.labels?.[0]?.textContent?.trim() || field.placeholder || "Type";
  const max = field.maxLength > 0 ? field.maxLength : Infinity;
  const d = new Dialog(`Keyboard: ${label}`, "pad-keyboard");
  let upper = false;

  const shown = h("output", { class: "kb-text", "aria-live": "polite" });
  const draw = () => {
    const v = field.value;
    shown.replaceChildren(h("span", null, secret ? "•".repeat(v.length) : v), h("i", { class: "kb-caret" }));
    for (const k of letters) k.textContent = upper ? k.dataset.ch!.toUpperCase() : k.dataset.ch!;
    shift.setAttribute("aria-pressed", String(upper));
  };
  const put = (v: string) => {
    field.value = v.slice(0, max);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    draw();
  };
  const type = (ch: string) => {
    put(field.value + (upper ? ch.toUpperCase() : ch));
    if (upper) upper = false;
    draw();
  };
  const erase = () => put(field.value.slice(0, -1));
  const done = () => {
    field.dispatchEvent(new Event("change", { bubbles: true }));
    d.close();
  };

  const key = (ch: string) => h("button", { type: "button", class: "kb-key", dataset: { ch, sfx: "pick" }, onclick: () => type(ch) }, ch);
  const rows = ROWS.map(r => h("div", { class: "kb-row" }, [...r].map(key)));
  const letters = rows.flatMap(r => [...r.querySelectorAll<HTMLElement>(".kb-key")]).filter(k => /[a-z]/.test(k.dataset.ch!));
  const shift = h("button", { type: "button", class: "kb-key kb-wide", "aria-label": "Shift", "data-sfx": "pick", onclick: () => { upper = !upper; draw(); } }, "⇧ shift");
  const space = h("button", { type: "button", class: "kb-key kb-space", "data-sfx": "pick", onclick: () => type(" ") }, "space");
  const back = h("button", { type: "button", class: "kb-key kb-wide", "aria-label": "Delete", "data-sfx": "pick", onclick: erase }, icon("chevronLeft", 18), "delete");
  const ok = h("button", { type: "button", class: "kb-key kb-wide kb-done", "data-sfx": "", onclick: done }, icon("check", 18), "done");

  d.set(
    h("div", { class: "kb-head" }, h("b", null, label), shown),
    h("div", { class: "kb-keys" }, rows, h("div", { class: "kb-row" }, shift, space, back, ok)),
    h("div", { class: "kb-help hints" }, ([["x", "delete"], ["y", "space"], ["start", "done"], ["b", "close"]] as [Button, string][])
      .map(([b, text]) => h("span", { class: "hint" }, buttonCap(b), h("span", null, text)))),
  );
  const off = onPadButton(b => {
    if (!d.el.open) return false;
    if (b === "x") erase();
    else if (b === "y") type(" ");
    else return false;
    sfx("pick");
    return true;
  });
  const offStart = (e: Event) => { if ((e as CustomEvent<string>).detail === "start") { e.preventDefault(); done(); } };
  d.el.addEventListener("pad", offStart);
  d.open(() => off());
  draw();
  rows[1]?.querySelector<HTMLElement>(".kb-key")?.focus();
}
