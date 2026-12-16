/**
 * The personal bits of a gamercard: a motto, a favourite game and a card colour (shared gamercard.ts),
 * shown under a player's name on their card, and the editor for your own on the Me page.
 */
import { CARD_COLORS, MOTTO_MAX, cardColor, saveCard, type CardInfo } from "@joanagame/shared/gamercard";
import { GAMES, gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";

/** Under the name: the motto in quotes, and the favourite game (nothing when neither is set). */
export function aboutLine(card: CardInfo): HTMLElement | null {
  const fav = card.favGame ? gameById(card.favGame) : undefined;
  if (!card.motto && !fav) return null;
  return h("div", { class: "card-about" },
    card.motto && h("q", { class: "card-motto" }, card.motto),
    fav && h("a", { class: "card-fav", href: link(`games/${fav.id}`), "data-sfx": "nav" },
      h("span", { class: "card-fav-art", style: { backgroundImage: `url("${fav.coverSmall}")` }, "aria-hidden": "true" }),
      h("small", null, "favourite"), h("b", null, fav.title)));
}

/** Light the card in its colour (the stage behind the picture); null leaves the picture's own. */
export function tintCard(stage: HTMLElement, card: CardInfo): boolean {
  const c = cardColor(card.color);
  if (!c) return false;
  stage.style.setProperty("--pic-a", c.from);
  stage.style.setProperty("--pic-b", c.to);
  stage.dataset.cardColor = c.id;
  return true;
}

/** The editor: a motto, a favourite game and a colour, saved together. */
export function cardEditor(now: CardInfo, saved: (card: CardInfo) => void): HTMLElement {
  let color = now.color;
  const motto = h("input", {
    class: "field", type: "text", maxlength: String(MOTTO_MAX), value: now.motto ?? "", placeholder: "Say something about yourself",
    "aria-label": "Your motto", autocomplete: "off",
  }) as HTMLInputElement;
  const left = h("small", { class: "ce-left", "aria-live": "polite" });
  const count = () => { left.textContent = `${MOTTO_MAX - motto.value.length} left`; };
  motto.addEventListener("input", count);
  count();
  const fav = h("select", { class: "field", "aria-label": "Your favourite game" },
    h("option", { value: "" }, "None"),
    ...GAMES.map(g => h("option", { value: g.id, selected: g.id === now.favGame }, g.title))) as HTMLSelectElement;
  const swatches = h("div", { class: "ce-swatches", role: "radiogroup", "aria-label": "Card colour", "data-pad-row": "" });
  const drawSwatches = () => swatches.replaceChildren(
    h("button", { class: "ce-swatch ce-auto", type: "button", role: "radio", "aria-checked": String(!color), title: "Your avatar's colours", "aria-label": "Your avatar's colours", "data-sfx": "pick", onclick: () => { color = null; drawSwatches(); } }, icon("palette", 16)),
    ...CARD_COLORS.map(c => h("button", {
      class: "ce-swatch", type: "button", role: "radio", "aria-checked": String(color === c.id), title: c.name, "aria-label": c.name, "data-sfx": "pick",
      style: { "--a": c.from, "--b": c.to }, onclick: () => { color = c.id; drawSwatches(); },
    }, color === c.id && icon("check", 16))));
  drawSwatches();
  const save = h("button", {
    class: "btn btn-accent", type: "button", "data-sfx": "",
    onclick: async () => {
      save.setAttribute("disabled", "");
      const card: CardInfo = { motto: motto.value.trim() || null, favGame: fav.value || null, color };
      try {
        await saveCard(card);
        sfx("yay");
        toast("Your gamercard is saved", "good");
        saved(card);
      } catch (e) {
        toast((e as Error).message, "bad");
      } finally {
        save.removeAttribute("disabled");
      }
    },
  }, icon("check", 18), "Save card");
  return h("div", { class: "ce-form" },
    h("label", { class: "ce-row" }, h("span", { class: "ce-label" }, "Motto", left), motto),
    h("label", { class: "ce-row" }, h("span", { class: "ce-label" }, "Favourite game"), fav),
    h("div", { class: "ce-row" }, h("span", { class: "ce-label" }, "Card colour"), swatches),
    h("div", { class: "ce-foot" }, save));
}
