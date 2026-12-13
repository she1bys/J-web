import { avatarImg } from "./avatar";
import { party, PARTY_MAX, type PartyMember, type PartyState } from "./party";
import { social, type Friend } from "./social";

export interface PartyBarOptions {
  /** This page's game (its id), or null in the launcher. */
  playing?: string | null;
  /** A game's name from its id ("in KICKOFF"). */
  gameTitle?: (id: string) => string | undefined;
  /**
   * Where the bar would like to sit, over the page (top right if not said). It moves to another
   * corner while something of the page's is in that one (a menu's hints, a game's buttons), so it
   * never covers anything.
   */
  corner?: Corner;
  /**
   * Or a place in the page's own layout (a top bar, say) for it to sit in, taking up room rather
   * than covering anything; its panel opens below it. The page may move this element around.
   */
  mount?: HTMLElement;
}

/**
 * The party, on every page while you're in one: a small bar with everyone's picture (a green ring
 * while they talk) and your mic button. Pressing the pictures opens the party: who's in it and
 * what they're playing, your mic, everyone's sound, inviting friends, and leaving.
 */
type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
const CORNERS: Corner[] = ["top-right", "bottom-right", "top-left", "bottom-left"];
let started = false;
export function showPartyBar(o: PartyBarOptions = {}): void {
  if (started || typeof document === "undefined") return;
  started = true;
  party.start(o.playing ?? null);
  social.start({ poll: false });
  injectStyle();
  const bar = new Bar(o);
  party.subscribe(s => bar.draw(s));
  social.subscribe(() => { if (bar.view === "invite") bar.draw(party.state, true); });
}

const ICONS: Record<string, string> = {
  mic: '<path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  micOff: '<path d="M15 9.3V6a3 3 0 0 0-5.7-1.3M9 9v3a3 3 0 0 0 4.6 2.5"/><path d="M5 11a7 7 0 0 0 11.3 5.5M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18"/>',
  sound: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
  soundOff: '<path d="M4 14v-2a8 8 0 0 1 12.6-6.5M20 12v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><path d="M17 17v3M3 3l18 18"/>',
  invite: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5 1.5 0 2.8.3 3.9.8M19 13v6M16 16h6"/>',
  leave: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
};
const svg = (name: string, size = 18): string =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", html = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
function button(cls: string, label: string, html: string, run: () => void): HTMLButtonElement {
  const b = el("button", cls, html);
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.title = label;
  b.addEventListener("click", e => { e.stopPropagation(); run(); });
  return b;
}

class Bar {
  view: "closed" | "open" | "invite" = "closed";
  private root = el("div", "tzp");
  private shown = "";
  private invited = new Set<string>();
  private note = "";

  private o: PartyBarOptions;

  constructor(o: PartyBarOptions) {
    this.o = o;
    this.root.dataset.corner = o.mount ? "inline" : o.corner ?? "top-right";
    this.root.hidden = true;
    this.root.setAttribute("role", "region");
    this.root.setAttribute("aria-label", "Party");
    (o.mount ?? document.body).append(this.root);
    document.addEventListener("pointerdown", e => {
      if (this.view !== "closed" && !this.root.contains(e.target as Node)) this.setView("closed");
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && this.view !== "closed") { e.stopPropagation(); this.setView("closed"); }
    }, true);
    window.addEventListener("resize", () => this.place());
    if (!o.mount) window.setInterval(() => this.dodge(), 1200);
  }

  // ——— over a page: a corner with nothing of the page's in it ———
  private busy = 0;
  private dodge(): void {
    if (this.root.hidden || this.view !== "closed" || document.visibilityState !== "visible") return;
    const now = `${this.root.dataset.corner}@${this.shift}`;
    const w = this.root.offsetWidth, h = this.root.offsetHeight;
    if (!w) return;
    const things = this.pageThings();
    const free = (at: string) => { const [c, x] = at.split("@"); return !things.some(r => overlaps(r, spot(c as Corner, w, h, +x))); };
    const first = this.o.corner ?? "top-right";
    const order = [first, ...CORNERS.filter(c => c !== first)];
    // a corner; or, when the page has something in all four, a gap along the top or bottom edge
    let best = order.map(c => `${c}@0`).find(free);
    for (let x = 8; !best && x < innerWidth / 2; x += 8) best = order.map(c => `${c}@${x}`).find(free);
    if (!best || best === now) { this.busy = 0; return; }
    // (moved only when it's been so for a moment, or to go back where it likes to be)
    if (free(now) && best !== `${first}@0`) return;
    if (!free(now) && ++this.busy < 2) return;
    this.busy = 0;
    const [c, x] = best.split("@");
    this.root.dataset.corner = c;
    this.shift = +x;
    this.root.style.setProperty("--tzp-x", `${x}px`);
  }
  private shift = 0;

  /** What the page shows: text, pictures, buttons, anything with a fill or an edge (not the bar). */
  private pageThings(): DOMRect[] {
    const out: DOMRect[] = [];
    const W = innerWidth, H = innerHeight;
    for (const e of document.body.querySelectorAll<HTMLElement>("*")) {
      if (this.root.contains(e) || e.closest(".tzm-stack, .tzp")) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.right < W - 400 && r.left > 400 || r.bottom < H - 160 && r.top > 160) continue;
      if (r.width > W * 0.7 && r.height > H * 0.7) continue; // (a backdrop, the game's canvas)
      const shows = e instanceof HTMLCanvasElement || e instanceof HTMLImageElement || e instanceof SVGElement || e instanceof HTMLButtonElement || e instanceof HTMLInputElement
        || [...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim())
        || filled(getComputedStyle(e));
      if (!shows) continue;
      if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      out.push(r);
    }
    return out;
  }

  /**
   * In a page's own layout, the panel (and the tip) are placed on the screen itself, below the bar
   * or above it, whichever has room, so nothing the bar sits in can cut them off.
   */
  private place(): void {
    if (this.root.dataset.corner !== "inline" || this.root.hidden) return;
    const r = this.root.getBoundingClientRect();
    const up = r.top > innerHeight / 2;
    // (the box it has to stay inside: the screen, or something around it that cuts off what spills out)
    let left = 0, right = innerWidth;
    for (let a = this.root.parentElement; a && a !== document.body; a = a.parentElement) {
      if (getComputedStyle(a).overflowX === "visible") continue;
      const b = a.getBoundingClientRect();
      left = Math.max(left, b.left);
      right = Math.min(right, b.right);
      break;
    }
    const room = Math.max(160, (up ? r.top : innerHeight - r.bottom) - 30);
    for (const p of this.root.querySelectorAll<HTMLElement>(":scope > .tzp-panel, :scope > .tzp-tip")) {
      Object.assign(p.style, {
        position: "fixed",
        // (lined up with the bar's right edge, but never off the screen's left)
        right: `${innerWidth - Math.min(right - 10, Math.max(r.right, left + 10 + Math.min(p.offsetWidth, right - left - 20)))}px`,
        maxWidth: `${right - left - 20}px`,
        top: up ? "auto" : `${r.bottom + 10}px`,
        bottom: up ? `${innerHeight - r.top + 10}px` : "auto",
        transformOrigin: up ? "100% 100%" : "100% 0",
      });
      if (p.classList.contains("tzp-panel")) p.style.maxHeight = `min(470px, ${room}px)`;
      // (inside something moved by a transform, "fixed" is measured from that instead of the
      // screen: put right where it landed)
      const got = p.getBoundingClientRect();
      const wantRight = innerWidth - parseFloat(p.style.right);
      if (Math.abs(got.right - wantRight) > 1) p.style.right = `${parseFloat(p.style.right) + (got.right - wantRight)}px`;
      if (up) {
        const want = innerHeight - parseFloat(p.style.bottom);
        if (Math.abs(got.bottom - want) > 1) p.style.bottom = `${parseFloat(p.style.bottom) + (got.bottom - want)}px`;
      } else {
        const want = parseFloat(p.style.top);
        if (Math.abs(got.top - want) > 1) p.style.top = `${want - (got.top - want)}px`;
      }
    }
  }

  private setView(v: Bar["view"]): void {
    this.view = v;
    this.draw(party.state, true);
    if (v !== "closed") this.root.querySelector<HTMLElement>(".tzp-panel button")?.focus({ preventScroll: true });
  }

  private where(m: PartyMember): string {
    if (m.me) return party.state.status === "elsewhere" ? "You · talking in another tab" : "You";
    if (!m.here) return "Not here right now";
    if (!m.linked) return "Connecting…";
    if (m.playing) return `In ${this.o.gameTitle?.(m.playing) ?? m.playing.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")}`;
    return "In the launcher";
  }

  draw(s: PartyState, force = false): void {
    const on = s.status === "in" || s.status === "joining" || s.status === "elsewhere";
    this.root.hidden = !on;
    if (!on) {
      this.view = "closed";
      this.shown = "";
      this.root.replaceChildren();
      return;
    }
    // (drawn again only when something shown changes; someone starting or stopping talking only
    // lights their ring, so a button you're pressing right then stays put)
    const key = JSON.stringify([s.status, s.mic, s.muted, s.deafened, s.needsTap, s.error, s.members.map(m => ({ ...m, speaking: false })), this.view, this.note]);
    if (key === this.shown && !force) {
      const talking = new Set(s.members.filter(m => m.speaking).map(m => m.id));
      for (const f of this.root.querySelectorAll<HTMLElement>(".tzp-face[data-id]")) f.classList.toggle("talking", talking.has(f.dataset.id!));
      return;
    }
    this.shown = key;
    const pill = button("tzp-pill", this.view === "closed" ? "Open the party" : "Close the party", "", () => this.setView(this.view === "closed" ? "open" : "closed"));
    pill.setAttribute("aria-expanded", String(this.view !== "closed"));
    const faces = el("span", "tzp-faces");
    for (const m of s.members.slice(0, 4)) faces.append(this.face(m, 28));
    pill.append(faces);
    if (s.members.length > 4) pill.append(el("span", "tzp-more", `+${s.members.length - 4}`));
    if (s.status === "joining") pill.append(el("span", "tzp-dots", "<i></i><i></i><i></i>"));
    const quiet = s.muted || s.deafened || s.mic !== "on";
    const mic = button(`tzp-mic${quiet ? " off" : ""}`, s.mic === "blocked" ? "Your mic is blocked" : quiet ? "Turn your mic on" : "Mute your mic", svg(quiet ? "micOff" : "mic", 18), () => {
      if (s.mic === "on") party.setMuted(!(s.muted || s.deafened));
      else this.setView("open");
    });
    if (s.status === "elsewhere") mic.disabled = true;
    const top = el("div", "tzp-top");
    top.append(pill, mic);
    const parts: HTMLElement[] = [top];
    if (s.needsTap && this.view === "closed") parts.push(el("div", "tzp-tip", "Tap anywhere to hear the party"));
    if (this.view !== "closed") parts.push(this.view === "invite" ? this.invitePanel(s) : this.panel(s));
    this.root.replaceChildren(...parts);
    this.place();
  }

  private face(m: PartyMember, size: number): HTMLElement {
    const f = el("span", `tzp-face${m.speaking ? " talking" : ""}${m.here ? "" : " away"}${m.muted ? " muted" : ""}`);
    f.append(avatarImg(m.pic, size, "tzp-img"));
    f.title = m.display_name;
    f.dataset.id = m.id;
    return f;
  }

  private panel(s: PartyState): HTMLElement {
    const p = el("div", "tzp-panel");
    const head = el("div", "tzp-head", `<b>Party</b><small>${s.members.length} of ${PARTY_MAX}</small>`);
    head.append(button("tzp-x", "Close", svg("x", 16), () => this.setView("closed")));
    p.append(head);
    const tip = (text: string, act?: [string, () => void]) => {
      const t = el("div", "tzp-note");
      t.append(document.createTextNode(text));
      if (act) t.append(button("tzp-link", act[0], act[0], act[1]));
      p.append(t);
    };
    if (s.status === "elsewhere") tip("You're talking in another tab.", ["Talk here", () => void party.talkHere()]);
    if (s.mic === "blocked") tip("Your mic is blocked, so friends can't hear you. Allow the microphone for this site in your browser's settings, then join again.");
    if (s.mic === "none") tip("No microphone found: you can listen, but friends can't hear you.");
    if (s.needsTap) tip("Your browser is holding the sound back. Tap here to hear the party.", ["Turn sound on", () => {}]);
    if (s.error) tip(s.error);
    if (this.note) tip(this.note);
    const list = el("ul", "tzp-list");
    for (const m of s.members) {
      const li = el("li", "tzp-row");
      li.append(this.face(m, 38));
      const who = el("span", "tzp-who");
      who.append(el("b"), el("small"));
      who.firstElementChild!.textContent = m.display_name;
      who.lastElementChild!.textContent = this.where(m);
      li.append(who);
      if (m.muted) li.append(el("span", "tzp-state", svg("micOff", 16)));
      list.append(li);
    }
    p.append(list);
    const acts = el("div", "tzp-acts");
    const quiet = s.muted || s.deafened;
    acts.append(
      button(`tzp-act${quiet ? " on" : ""}`, quiet ? "Mic on" : "Mute mic", `${svg(quiet ? "micOff" : "mic")}<span>${quiet ? "Mic on" : "Mute"}</span>`, () => party.setMuted(!quiet)),
      button(`tzp-act${s.deafened ? " on" : ""}`, s.deafened ? "Sound on" : "Sound off", `${svg(s.deafened ? "soundOff" : "sound")}<span>${s.deafened ? "Sound on" : "Sound off"}</span>`, () => party.setDeafened(!s.deafened)),
      button("tzp-act", "Invite friends", `${svg("invite")}<span>Invite</span>`, () => { this.setView("invite"); void social.refresh(); }),
      button("tzp-act danger", "Leave the party", `${svg("leave")}<span>Leave</span>`, () => {
        this.setView("closed");
        void party.leave().catch(() => {});
      }),
    );
    if (s.mic !== "on" || s.status === "elsewhere") for (const b of [...acts.children].slice(0, 1)) (b as HTMLButtonElement).disabled = true;
    p.append(acts);
    return p;
  }

  private invitePanel(s: PartyState): HTMLElement {
    const p = el("div", "tzp-panel");
    const head = el("div", "tzp-head");
    head.append(button("tzp-x", "Back", svg("back", 16), () => this.setView("open")), el("b", "", "Invite friends"));
    head.append(button("tzp-x", "Close", svg("x", 16), () => this.setView("closed")));
    p.append(head);
    const inParty = new Set(s.members.map(m => m.id));
    const friends: Friend[] = social.state.friends;
    const list = el("ul", "tzp-list tzp-scroll");
    if (!friends.length) list.append(el("li", "tzp-empty", social.state.status === "ready" ? "Add friends on the Social tab to invite them." : "Loading your friends…"));
    for (const f of friends) {
      const li = el("li", "tzp-row");
      const face = el("span", `tzp-face${f.online ? "" : " away"}`);
      face.append(avatarImg(f.pic, 38, "tzp-img"));
      const who = el("span", "tzp-who");
      who.append(el("b"), el("small"));
      who.firstElementChild!.textContent = f.display_name;
      who.lastElementChild!.textContent = f.online ? (f.playing ? `Playing ${this.o.gameTitle?.(f.playing) ?? f.playing}` : "Online") : "Offline";
      li.append(face, who);
      if (inParty.has(f.id)) li.append(el("span", "tzp-tag", "In the party"));
      else if (this.invited.has(f.id)) li.append(el("span", "tzp-tag", `${svg("check", 14)} Invited`));
      else if (s.members.length >= PARTY_MAX) li.append(el("span", "tzp-tag", "Party full"));
      else {
        li.append(button("tzp-inv", `Invite ${f.display_name}`, "Invite", () => {
          this.invited.add(f.id);
          this.draw(party.state, true);
          party.invite(f.id).catch(e => {
            this.invited.delete(f.id);
            this.note = (e as Error).message;
            this.view = "open";
            this.draw(party.state, true);
            window.setTimeout(() => { this.note = ""; this.draw(party.state, true); }, 5000);
          });
        }));
      }
      list.append(li);
    }
    p.append(list);
    return p;
  }
}

function injectStyle(): void {
  if (document.getElementById("tzp-style")) return;
  const s = document.createElement("style");
  s.id = "tzp-style";
  s.textContent = CSS;
  document.head.append(s);
}

/** Where the bar would be in a corner (as the CSS below places it, with a little room around). */
function spot(c: Corner, w: number, h: number, shift = 0): { l: number; t: number; r: number; b: number } {
  const m = 12, pad = 6;
  const l = c.endsWith("left") ? m + shift : innerWidth - m - w - shift;
  const t = c.startsWith("top") ? m : innerHeight - m - h;
  return { l: l - pad, t: t - pad, r: l + w + pad, b: t + h + pad };
}
const overlaps = (a: DOMRect, b: { l: number; t: number; r: number; b: number }) => a.left < b.r && a.right > b.l && a.top < b.b && a.bottom > b.t;
function filled(cs: CSSStyleDeclaration): boolean {
  const clear = (c: string) => c === "transparent" || /rgba?\([^)]*,\s*0\)$/.test(c);
  return !clear(cs.backgroundColor) || cs.backgroundImage !== "none" || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0 || cs.boxShadow !== "none";
}

const CSS = `
.tzp {
  position: fixed; z-index: 2147482000; display: grid; gap: 8px; justify-items: end;
  font: 500 14px/1.25 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #fff;
  -webkit-tap-highlight-color: transparent;
}
.tzp[hidden] { display: none; }
.tzp[data-corner$="right"] { right: calc(max(12px, env(safe-area-inset-right)) + var(--tzp-x, 0px)); }
.tzp[data-corner$="left"] { left: calc(max(12px, env(safe-area-inset-left)) + var(--tzp-x, 0px)); justify-items: start; }
.tzp[data-corner^="top"] { top: calc(max(12px, env(safe-area-inset-top)) + var(--tzp-y, 0px)); }
.tzp[data-corner^="bottom"] { bottom: calc(max(12px, env(safe-area-inset-bottom)) + var(--tzp-y, 0px)); }
.tzp[data-corner^="bottom"] { grid-auto-flow: row; }
.tzp[data-corner^="bottom"] .tzp-top { order: 2; }
.tzp[data-corner="inline"] { position: relative; z-index: 30; }
.tzp[data-corner="inline"] > .tzp-panel, .tzp[data-corner="inline"] > .tzp-tip { position: absolute; top: calc(100% + 10px); right: 0; }
.tzp[data-corner="inline"] > .tzp-tip { white-space: nowrap; }
.tzp[data-corner="inline"] .tzp-panel { transform-origin: 100% 0; }
.tzp button { font: inherit; color: inherit; cursor: pointer; }
.tzp button:focus-visible { outline: 2px solid #9be15d; outline-offset: 2px; }
.tzp-top { display: flex; align-items: center; gap: 6px; }
.tzp-pill, .tzp-mic {
  display: flex; align-items: center; gap: 6px; height: 44px; border: 0; border-radius: 22px;
  background: rgb(18 22 28 / 0.82); box-shadow: 0 0 0 1px rgb(255 255 255 / 0.12), 0 8px 24px -8px rgb(0 0 0 / 0.6);
  -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
}
.tzp-pill { padding: 0 12px 0 8px; }
.tzp-mic { justify-content: center; width: 44px; padding: 0; }
.tzp-mic.off { background: rgb(200 40 52 / 0.9); }
.tzp-mic:disabled { opacity: 0.5; cursor: default; }
.tzp-pill[aria-expanded="true"] { box-shadow: 0 0 0 2px #8edb46, 0 8px 24px -8px rgb(0 0 0 / 0.6); }
.tzp-faces { display: flex; }
.tzp-faces .tzp-face + .tzp-face { margin-left: -6px; }
.tzp-face { position: relative; display: grid; flex: none; border-radius: 50%; box-shadow: 0 0 0 2px rgb(18 22 28); transition: box-shadow 0.12s ease, opacity 0.2s; }
.tzp-face img { display: block; border-radius: 50%; background: #2a3038; }
.tzp-face.talking { box-shadow: 0 0 0 2px #8edb46, 0 0 10px 2px rgb(142 219 70 / 0.7); z-index: 1; }
.tzp-face.away { opacity: 0.45; }
.tzp-face.muted::after {
  content: ""; position: absolute; right: -2px; bottom: -2px; width: 11px; height: 11px; border-radius: 50%;
  background: #d03440 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23fff' stroke-width='4' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12'/%3E%3C/svg%3E") center / 7px no-repeat;
  box-shadow: 0 0 0 1.5px rgb(18 22 28);
}
.tzp-more { font-weight: 700; font-size: 12.5px; opacity: 0.85; }
.tzp-dots { display: flex; gap: 3px; }
.tzp-dots i { width: 5px; height: 5px; border-radius: 50%; background: #8edb46; animation: tzp-dot 1s ease-in-out infinite; }
.tzp-dots i:nth-child(2) { animation-delay: 0.15s; }
.tzp-dots i:nth-child(3) { animation-delay: 0.3s; }
@keyframes tzp-dot { 50% { opacity: 0.3; transform: translateY(-3px); } }
.tzp-tip { padding: 6px 12px; border-radius: 14px; background: #8edb46; color: #0e2a05; font-weight: 700; font-size: 13px; box-shadow: 0 8px 20px -8px rgb(0 0 0 / 0.6); }
.tzp-panel {
  width: min(320px, calc(100vw - 24px)); max-height: min(470px, calc(100dvh - 90px)); display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto;
  overflow: hidden; border-radius: 14px; background: rgb(22 26 33 / 0.96); box-shadow: 0 0 0 1px rgb(255 255 255 / 0.1), 0 20px 50px -14px rgb(0 0 0 / 0.75);
  animation: tzp-in 0.2s cubic-bezier(0.2, 1.2, 0.4, 1);
}
.tzp[data-corner^="bottom"] .tzp-panel { transform-origin: 100% 100%; }
@keyframes tzp-in { from { opacity: 0; transform: scale(0.94); } }
.tzp-head { display: flex; align-items: center; gap: 8px; padding: 12px 10px 8px 16px; }
.tzp-head b { font-size: 16px; }
.tzp-head small { opacity: 0.6; flex: 1; }
.tzp-head b:not(:first-child) { flex: 1; }
.tzp-x { display: grid; place-items: center; width: 32px; height: 32px; border: 0; border-radius: 50%; background: rgb(255 255 255 / 0.08); }
.tzp-x:hover { background: rgb(255 255 255 / 0.16); }
.tzp-note { margin: 0 12px 8px; padding: 8px 10px; border-radius: 8px; background: rgb(255 255 255 / 0.07); font-size: 13px; line-height: 1.35; color: #e6e9ee; }
.tzp-link { margin-left: 6px; padding: 0; border: 0; background: none; color: #9be15d; font-weight: 700; text-decoration: underline; }
.tzp-list { margin: 0; padding: 2px 8px 6px; list-style: none; overflow-y: auto; overscroll-behavior: contain; display: grid; align-content: start; gap: 2px; }
.tzp-row { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 8px; }
.tzp-row:hover { background: rgb(255 255 255 / 0.05); }
.tzp-row .tzp-face { box-shadow: 0 0 0 2px rgb(22 26 33); }
.tzp-row .tzp-face.talking { box-shadow: 0 0 0 2.5px #8edb46, 0 0 12px 2px rgb(142 219 70 / 0.7); }
.tzp-who { display: grid; gap: 1px; min-width: 0; flex: 1; }
.tzp-who b, .tzp-who small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tzp-who b { font-size: 14.5px; }
.tzp-who small { font-size: 12.5px; color: #aab2bd; }
.tzp-state { color: #ff8a93; display: grid; }
.tzp-tag { display: inline-flex; align-items: center; gap: 3px; font-size: 12px; color: #aab2bd; white-space: nowrap; }
.tzp-inv { height: 30px; padding: 0 12px; border: 0; border-radius: 15px; background: #6fbf2e; color: #fff; font-weight: 700; font-size: 13px; }
.tzp-inv:hover { background: #7fd33a; }
.tzp-empty { padding: 14px 8px; color: #aab2bd; font-size: 13.5px; }
.tzp-acts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; padding: 8px 10px 10px; border-top: 1px solid rgb(255 255 255 / 0.08); }
.tzp-act { display: grid; justify-items: center; gap: 4px; padding: 8px 2px; border: 0; border-radius: 10px; background: rgb(255 255 255 / 0.07); font-size: 12px; font-weight: 600; }
.tzp-act:hover { background: rgb(255 255 255 / 0.14); }
.tzp-act.on { background: rgb(200 40 52 / 0.85); }
.tzp-act.danger { color: #ff9aa2; }
.tzp-act.danger:hover { background: rgb(200 40 52 / 0.85); color: #fff; }
.tzp-act:disabled { opacity: 0.4; cursor: default; }
@media (max-width: 520px) {
  .tzp-pill, .tzp-mic { height: 40px; border-radius: 20px; }
  .tzp-mic { width: 40px; }
}
@media (prefers-reduced-motion: reduce) { .tzp-panel { animation: none; } .tzp-dots i { animation: none; } }
`;
