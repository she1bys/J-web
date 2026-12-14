/**
 * Pivots, the way the Xbox 360's Marketplace and profile pages had them: a row of lowercase words
 * over a panel, the one you're on dark with a green line under it, and only its part of the page
 * showing. Changing pivot slides the new part in from the side it's on. The choice is kept in the
 * address (?tab=…) without adding a step to Back, so a reload or a shared link opens on it.
 *
 * Left and right go from pivot to pivot (as a controller's bumpers would); up and down leave the row.
 */
import { h, type Child } from "./dom";
import { icon } from "./icons";
import { moveFocus } from "./gamepad";
import { sfx } from "./sound";

export interface PivotItem {
  id: string;
  label: string;
  icon: string;
  /** A small number beside the word ("3/13", "4"). */
  count?: string;
  /** What the pivot shows: drawn the first time it's chosen, then kept. */
  build: () => Child;
}

export function pivot(items: PivotItem[], initial?: string | null, o: { label?: string; className?: string } = {}): HTMLElement {
  const start = items.find(i => i.id === initial) ?? items[0];
  let current = start.id;
  const drawn = new Map<string, HTMLElement>();
  const panel = h("div", { class: "pivot-panel", role: "tabpanel" });
  const tabs = h("div", { class: "pivot-tabs", role: "tablist", "aria-label": o.label ?? "Sections" });

  const buttons = items.map(it => {
    const b = h("button", {
      type: "button", role: "tab", class: "pivot-tab", id: `pv-${it.id}`, "data-id": it.id, "data-sfx": "",
      "aria-selected": String(it.id === current), tabindex: it.id === current ? "0" : "-1",
    }, icon(it.icon, 18), h("span", null, it.label), it.count && h("small", null, it.count));
    b.addEventListener("click", () => choose(it.id, true));
    return b;
  });
  tabs.append(...buttons);

  const contentOf = (id: string): HTMLElement => {
    let el = drawn.get(id);
    if (!el) {
      const it = items.find(i => i.id === id)!;
      el = h("div", { class: "pivot-part" }, it.build());
      drawn.set(id, el);
    }
    return el;
  };

  function choose(id: string, animate: boolean): void {
    if (id === current && panel.firstChild) return;
    const from = items.findIndex(i => i.id === current);
    const to = items.findIndex(i => i.id === id);
    current = id;
    for (const b of buttons) {
      const on = b.dataset.id === id;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    panel.setAttribute("aria-labelledby", `pv-${id}`);
    const el = contentOf(id);
    panel.replaceChildren(el);
    if (animate) {
      sfx("tab");
      el.style.setProperty("--from", to >= from ? "18px" : "-18px");
      el.classList.remove("pivot-in");
      void el.offsetWidth;
      el.classList.add("pivot-in");
      // (kept in the address, without a new step for Back)
      const url = new URL(location.href);
      if (id === items[0].id) url.searchParams.delete("tab"); else url.searchParams.set("tab", id);
      history.replaceState(history.state, "", url);
    }
  }

  tabs.addEventListener("keydown", e => {
    const i = buttons.findIndex(b => b === document.activeElement);
    if (i < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    let next = -1;
    if (e.key === "ArrowRight") next = Math.min(buttons.length - 1, i + 1);
    else if (e.key === "ArrowLeft") next = Math.max(0, i - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = buttons.length - 1;
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      moveFocus(e.key === "ArrowDown" ? "down" : "up");
      return;
    }
    if (next < 0) return;
    e.preventDefault();
    if (next === i) return void sfx("bump");
    buttons[next].focus();
    choose(items[next].id, true);
  });

  choose(start.id, false);
  return h("div", { class: `pivot ${o.className ?? ""}`.trim() }, tabs, panel);
}
