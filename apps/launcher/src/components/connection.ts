import { account, accountsEnabled, social } from "@joanagame/shared";
import { h } from "./dom";
import { icon } from "./icons";
import { sfx } from "./sound";

/*
 * One strip under the top bar for the connection, the same everywhere: "you're offline" while the
 * device is, and "reconnecting…" while the site can't be reached (trying again by itself, with a
 * Retry to try now). It says "back online" for a moment when it's over, then goes. It sits in the
 * page's flow, so it pushes the page down rather than covering any of it (styles: polish.css).
 */

const WAITS = [5, 15, 30, 60];

export function connectionStrip(): HTMLElement {
  const text = h("span", { class: "conn-text" });
  const retry = h("button", { class: "conn-retry", type: "button", "data-sfx": "pick" }, icon("refresh", 14), "retry") as HTMLButtonElement;
  const strip = h("div", { class: "conn-strip", role: "status", hidden: true }, h("span", { class: "conn-ic", "aria-hidden": "true" }), text, retry);
  let shown: "offline" | "down" | null = null;
  let tries = 0;
  let timer = 0;
  let hideTimer = 0;

  const signedIn = () => accountsEnabled() && account.state.status === "signed-in";
  const down = () => signedIn() && social.state.status === "error";
  const tryNow = () => {
    window.clearTimeout(timer);
    retry.disabled = true;
    void social.refresh().finally(() => { retry.disabled = false; draw(); });
  };
  retry.addEventListener("click", () => { tries = 0; tryNow(); });

  const draw = () => {
    const now = !navigator.onLine ? "offline" : down() ? "down" : null;
    window.clearTimeout(timer);
    if (now) {
      window.clearTimeout(hideTimer);
      strip.hidden = false;
      strip.className = `conn-strip conn-${now}`;
      strip.querySelector(".conn-ic")!.replaceChildren(icon("wifiOff", 16));
      text.replaceChildren(now === "offline"
        ? h("span", null, h("b", null, "You're offline."), " Games you've played still work; friends and chat come back with the connection.")
        : h("span", null, h("b", null, "Reconnecting…"), " Can't reach your friends and chat just now."));
      retry.hidden = now === "offline";
      // (trying again by itself, less and less often, while the page is in view)
      if (now === "down") timer = window.setTimeout(() => { if (document.visibilityState === "visible") { tries++; tryNow(); } else draw(); }, WAITS[Math.min(tries, WAITS.length - 1)]! * 1000);
      shown = now;
      return;
    }
    tries = 0;
    if (!shown) return;
    shown = null;
    strip.className = "conn-strip conn-back";
    strip.querySelector(".conn-ic")!.replaceChildren(icon("check", 16));
    text.replaceChildren(h("span", null, h("b", null, "Back online.")));
    retry.hidden = true;
    sfx("pick");
    hideTimer = window.setTimeout(() => { strip.hidden = true; }, 2500);
  };
  window.addEventListener("online", () => { if (signedIn()) void social.refresh().finally(draw); draw(); });
  window.addEventListener("offline", draw);
  social.subscribe(() => draw());
  account.subscribe(() => draw());
  draw();
  return strip;
}
