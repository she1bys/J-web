import { h } from "./dom";

/**
 * Where the voice party you're in shows (packages/shared/src/partyBar.ts): on a computer, a small
 * capsule in the bottom-left corner of the screen that opens up into the party; on phones a tab
 * along the bottom. An open chat on a phone covers the tabs, so while one is open the party moves
 * into its title bar.
 */
export const partySlot = h("div", { class: "party-slot" });
const phone = window.matchMedia("(max-width: 900px)");
let held: HTMLElement | null = null;
let dock: HTMLElement | null = null;
let tabs: HTMLElement | null = null;

function place(): void {
  if (held && phone.matches) held.append(partySlot);
  else if (phone.matches) tabs?.append(partySlot);
  else dock?.append(partySlot);
}

/** The launcher's own places for it. */
export function homeParty(corner: HTMLElement, bottom: HTMLElement): void {
  dock = corner;
  tabs = bottom;
  phone.addEventListener("change", place);
  place();
}

/** An open chat (on a phone) holds the party in its title bar, until it lets go or is taken away. */
export function holdParty(at: HTMLElement): () => void {
  held = at;
  place();
  // (a chat can go with its page before it's told to stop: the party doesn't go with it)
  const gone = new MutationObserver(() => { if (!at.isConnected) letGo(); });
  gone.observe(document.body, { childList: true, subtree: true });
  function letGo(): void {
    gone.disconnect();
    if (held !== at) return;
    held = null;
    place();
  }
  return letGo;
}
