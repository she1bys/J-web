import { h, type Child } from "./dom";
import { icon } from "./icons";
import { sfx, type Sfx } from "./sound";

/** A modal window. Closes with Esc, the close button, or a click outside. */
export class Dialog {
  readonly el: HTMLDialogElement;
  readonly body: HTMLDivElement;
  private onClose: (() => void) | null = null;
  /** The sounds it comes and goes with. */
  openSfx: Sfx = "open";
  closeSfx: Sfx = "close";

  constructor(label: string, className = "") {
    this.body = h("div", { class: "dialog-body" });
    this.el = h(
      "dialog",
      { class: `dialog ${className}`, "aria-label": label },
      h("button", { class: "icon-btn dialog-close", type: "button", "aria-label": "Close", "data-sfx": "", onclick: () => this.close() }, icon("x")),
      this.body,
    );
    this.el.addEventListener("click", e => {
      if (e.target === this.el) this.close();
    });
    this.el.addEventListener("close", () => {
      sfx(this.closeSfx);
      this.el.remove();
      this.onClose?.();
    });
    document.body.append(this.el);
  }

  set(...children: Child[]): void {
    this.body.replaceChildren();
    for (const c of children.flat(Infinity as 1) as Child[]) if (c) this.body.append(c instanceof Node ? c : String(c));
  }

  open(onClose?: () => void): this {
    this.onClose = onClose ?? null;
    this.el.showModal();
    sfx(this.openSfx);
    return this;
  }

  close(): void {
    if (this.el.open) this.el.close();
  }
}
