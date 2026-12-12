/**
 * The tuckzed menu: a big title, a coloured header bar and a list of rows, one of them
 * selected (white). Up and down (or the mouse) pick a row, Enter or a tap runs it, left and right
 * flick through a row's values, and Esc goes back. Below the list, a line about the selected row.
 * Styles: ui/ui.css.
 */

export type MenuItem =
  | {
    kind?: "action";
    label: string;
    /** Shown below the list while this row is selected. */
    desc?: string;
    /** Small text at the right of the row ("2 days ago", "New"). */
    tag?: string;
    /** A small picture before the label. */
    image?: string;
    disabled?: boolean;
    run: () => void;
  }
  | {
    kind: "option";
    label: string;
    desc?: string | ((value: string) => string);
    options: { value: string; label: string }[];
    value: string;
    /** SVG markup shown before the value (or none for this value). */
    icon?: (value: string) => string | undefined;
    change: (value: string) => void;
  }
  | {
    kind: "input";
    label: string;
    desc?: string;
    value: string;
    maxLength?: number;
    change: (value: string) => void;
  };

export interface MenuPage {
  /** The words in the header bar. */
  head: string;
  items: MenuItem[];
  /** Big title above the list (the game's name, or "You win!"). */
  title?: string;
  /** A smaller line under the title. */
  subtitle?: string;
  /** Small capitals over the title; a link if `kickerHref` is given (back to the launcher). */
  kicker?: string;
  kickerHref?: string;
  /** Esc / Backspace (none: Esc does nothing). */
  back?: () => void;
  /** Small print under the list (credits). */
  foot?: Node | string;
  /** Centred over a dimmed game, rather than at the left over the scene. */
  dim?: boolean;
  /** The row selected at first. */
  selected?: number;
  /** Something small at the right of the header bar (a balance). */
  badge?: Node;
}

export interface MenuSounds {
  move?: () => void;
  select?: () => void;
  back?: () => void;
}

const SVG = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" aria-hidden="true"><path d="${d}"/></svg>`;
const LEFT = SVG("M15 5l-7 7 7 7"), RIGHT = SVG("M9 5l7 7-7 7");

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class Menu {
  /** The screen: put it in the app's root once; show() fills it, hide() empties it. */
  readonly el = el("div", "ui-screen");
  private page: MenuPage | null = null;
  private rows: HTMLElement[] = [];
  private at = 0;
  private desc = el("div", "ui-desc");
  private readonly onKey = (e: KeyboardEvent) => this.key(e);

  constructor(private readonly sounds: MenuSounds = {}) {
    this.el.hidden = true;
    // text wraps differently at another width
    window.addEventListener("resize", () => { if (this.open) this.fitDesc(); });
    this.el.setAttribute("role", "dialog");
    window.addEventListener("keydown", this.onKey, { capture: true });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(page: MenuPage): void {
    this.page = page;
    // a long list over the game: on a short screen its title gives way (ui.css)
    this.el.className = `ui-screen${page.dim ? " ui-dim" : ""}${page.items.length > 5 ? " ui-many" : ""}`;
    this.el.setAttribute("aria-label", page.head);
    const panel = el("div", "ui-panel");
    if (page.kicker) {
      const k = el("p", "ui-kicker");
      if (page.kickerHref) {
        const a = el("a");
        a.href = page.kickerHref;
        a.innerHTML = SVG("M15 5l-7 7 7 7").replace("<svg", '<svg width="12" height="12"');
        a.append(page.kicker);
        k.append(a);
      } else k.textContent = page.kicker;
      panel.append(k);
    }
    if (page.title) {
      const t = el("h1", "ui-title", page.title);
      if (page.subtitle) t.append(el("small", undefined, page.subtitle));
      panel.append(t);
    }
    const head = el("div", "ui-head");
    const count = el("span", "ui-count");
    head.append(el("span", undefined, page.head));
    if (page.badge) {
      const b = el("span", "ui-badge");
      b.append(page.badge);
      head.append(b);
    }
    head.append(count);
    const list = el("div", "ui-list");
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", page.head);
    this.rows = page.items.map((item, i) => this.row(item, i));
    list.append(...this.rows);
    this.desc = el("div", "ui-desc");
    this.desc.setAttribute("aria-live", "polite");
    panel.append(head, list, this.desc);
    if (page.foot) {
      const f = el("div", "ui-foot");
      f.append(page.foot);
      panel.append(f);
    }
    const hints = el("div", "ui-hints");
    const hint = (key: string, text: string) => {
      const h = el("span", "ui-hint");
      h.append(el("span", "ui-key", key), text);
      return h;
    };
    hints.append(hint("Enter", "Select"));
    if (page.back) hints.append(hint("Esc", "Back"));
    this.el.replaceChildren(panel, hints);
    this.el.hidden = false;
    const first = page.selected ?? 0;
    this.at = -1;
    this.select(this.usable(first) ? first : this.next(first, 1), false);
    this.updateCount = () => { count.textContent = this.rows.length > 1 ? `${this.at + 1}/${this.rows.length}` : ""; };
    this.updateCount();
    this.fitDesc();
  }

  /**
   * Keep the description box as tall as its longest text, so the panel never changes height as
   * the selection moves (a centred panel would jump, and the row under the pointer with it).
   */
  private fitDesc(): void {
    const page = this.page;
    if (!page) return;
    const texts: string[] = [];
    for (const it of page.items) {
      if (it.kind === "option") {
        for (const o of it.options) texts.push((typeof it.desc === "function" ? it.desc(o.value) : it.desc) ?? "");
      } else texts.push(it.desc ?? "");
    }
    const d = this.desc;
    d.style.boxSizing = "border-box";
    d.style.minHeight = "";
    d.classList.remove("ui-desc-blank");
    let tallest = 0;
    for (const t of texts) {
      if (!t) continue;
      d.textContent = t;
      tallest = Math.max(tallest, d.offsetHeight);
    }
    if (tallest > 0) d.style.minHeight = `${tallest}px`;
    else d.classList.add("ui-desc-blank");
    this.describe();
  }

  hide(): void {
    this.el.hidden = true;
    this.el.replaceChildren();
    this.page = null;
  }

  private updateCount = () => {};

  private usable(i: number): boolean {
    const it = this.page?.items[i];
    return !!it && !(it.kind === undefined || it.kind === "action" ? it.disabled : false);
  }

  private next(from: number, dir: 1 | -1): number {
    const n = this.rows.length;
    for (let k = 1; k <= n; k++) {
      const i = (((from + dir * k) % n) + n) % n;
      if (this.usable(i)) return i;
    }
    return from;
  }

  private select(i: number, sound = true): void {
    if (i === this.at || i < 0 || i >= this.rows.length) return;
    this.rows[this.at]?.setAttribute("aria-selected", "false");
    this.at = i;
    const row = this.rows[i];
    row.setAttribute("aria-selected", "true");
    row.scrollIntoView?.({ block: "nearest" });
    if (sound) this.sounds.move?.();
    this.describe();
    this.updateCount();
  }

  private describe(): void {
    const it = this.page?.items[this.at];
    if (!it) return;
    const d = it.kind === "option" ? (typeof it.desc === "function" ? it.desc(it.value) : it.desc) : it.desc;
    this.desc.textContent = d ?? "";
  }

  private row(item: MenuItem, i: number): HTMLElement {
    const r = el("div", "ui-row");
    r.setAttribute("role", "option");
    r.setAttribute("aria-selected", "false");
    r.tabIndex = -1;
    r.addEventListener("pointermove", e => { if (e.pointerType === "mouse" && this.usable(i)) this.select(i, false); });
    const main = el("span", "ui-row-main");
    if ((item.kind === undefined || item.kind === "action") && item.image) {
      const img = el("img");
      img.src = item.image;
      img.alt = "";
      main.append(img);
    }
    main.append(el("span", "ui-label", item.label));
    r.append(main);
    if (item.kind === "option") {
      const value = el("span", "ui-value");
      // the row itself is the control (left and right flick it); the arrows are only for the
      // pointer, so they aren't buttons of their own and a screen reader reads "Label, value"
      const left = el("span", "ui-arrow");
      left.innerHTML = LEFT;
      left.setAttribute("aria-hidden", "true");
      const right = el("span", "ui-arrow");
      right.innerHTML = RIGHT;
      right.setAttribute("aria-hidden", "true");
      const text = el("span", "ui-value-text");
      const paint = () => {
        text.textContent = item.options.find(o => o.value === item.value)?.label ?? item.value;
        const svg = item.icon?.(item.value);
        if (svg) text.insertAdjacentHTML("afterbegin", svg);
      };
      paint();
      // (the value text is marked with the way it went, for a game that wants to slide it in)
      const turn = (d: 1 | -1) => {
        this.flick(item, d, paint);
        text.classList.remove("ui-flick-l", "ui-flick-r");
        void text.offsetWidth;
        text.classList.add(d > 0 ? "ui-flick-r" : "ui-flick-l");
      };
      left.addEventListener("click", e => { e.stopPropagation(); this.select(i, false); turn(-1); });
      right.addEventListener("click", e => { e.stopPropagation(); this.select(i, false); turn(1); });
      value.append(left, text, right);
      r.append(value);
      r.addEventListener("click", () => { this.select(i, false); turn(1); });
      (r as HTMLElement & { flick?: (d: 1 | -1) => void }).flick = d => turn(d);
    } else if (item.kind === "input") {
      const input = el("input", "ui-input");
      input.value = item.value;
      input.maxLength = item.maxLength ?? 16;
      input.setAttribute("aria-label", item.label);
      input.addEventListener("input", () => { item.value = input.value; item.change(input.value); });
      input.addEventListener("focus", () => this.select(i, false));
      input.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === "Escape" || e.key === "ArrowUp" || e.key === "ArrowDown") input.blur();
      });
      r.append(input);
      r.addEventListener("click", () => { this.select(i, false); input.focus(); });
    } else {
      if (item.tag) r.append(el("span", "ui-tag", item.tag));
      if (item.disabled) r.setAttribute("aria-disabled", "true");
      r.addEventListener("click", () => {
        if (item.disabled) return;
        this.select(i, false);
        this.sounds.select?.();
        item.run();
      });
    }
    return r;
  }

  private flick(item: Extract<MenuItem, { kind: "option" }>, dir: 1 | -1, paint: () => void): void {
    const n = item.options.length;
    const k = item.options.findIndex(o => o.value === item.value);
    item.value = item.options[(((k + dir) % n) + n) % n].value;
    paint();
    this.sounds.move?.();
    item.change(item.value);
    this.describe();
  }

  private key(e: KeyboardEvent): void {
    if (this.el.hidden || !this.page) return;
    const target = e.target as HTMLElement | null;
    if (target?.tagName === "INPUT" && e.key !== "Tab") return;
    const page = this.page;
    let handled = true;
    switch (e.key) {
      case "ArrowDown": case "s": case "S": this.select(this.next(this.at, 1)); break;
      case "ArrowUp": case "w": case "W": this.select(this.next(this.at, -1)); break;
      case "ArrowLeft": case "a": case "A": (this.rows[this.at] as HTMLElement & { flick?: (d: 1 | -1) => void })?.flick?.(-1); break;
      case "ArrowRight": case "d": case "D": (this.rows[this.at] as HTMLElement & { flick?: (d: 1 | -1) => void })?.flick?.(1); break;
      case "Enter": case " ": this.rows[this.at]?.click(); break;
      case "Escape": case "Backspace":
        if (page.back) { this.sounds.back?.(); page.back(); }
        break;
      default: handled = false;
    }
    if (handled) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
}
