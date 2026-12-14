import { avatarImg } from "./avatar";
import { party, PARTY_MAX, type PartyMember, type PartyState } from "./party";
import { showInvitePopups } from "./partyPopup";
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
  /** Leave this friend's party invite to the page (no pop-up): a chat with them is open, say. */
  skipInvite?: (friend: string) => boolean;
  /** A friend's party invite has popped up (a sound, say). */
  onInvite?: () => void;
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
  // a friend's invite pops up along the bottom, with accept and decline
  showInvitePopups({ gameTitle: o.gameTitle, skip: o.skipInvite, onShow: o.onInvite });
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
  chevron: '<path d="m6 9 6 6 6-6"/>',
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
  private drawnView: Bar["view"] = "closed";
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
    // Keys pressed on the bar's buttons are the bar's: a game listening on the whole window (Space
    // to jump, Enter to shoot, arrows to steer) mustn't hear them, nor stop Space pressing a button.
    for (const t of ["keydown", "keyup", "keypress"] as const) {
      this.root.addEventListener(t, e => { if ((e as KeyboardEvent).key !== "Escape") e.stopPropagation(); });
    }
    if (!o.mount) window.setInterval(() => this.dodge(), 1200);
  }

  // ——— over a page: a corner with nothing of the page's in it ———
  private busy = 0;
  private dodge(): void {
    if (this.root.hidden || this.view !== "closed" || document.visibilityState !== "visible") return;
    // (never out from under the pointer or a button that has the focus)
    if (this.root.matches(":hover, :focus-within")) { this.busy = 0; return; }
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
    this.root.dataset.opens = up ? "up" : "down";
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
      this.drawnView = "closed";
      this.root.replaceChildren();
      return;
    }
    // (drawn again only when something shown changes; someone starting or stopping talking only
    // lights their ring, so a button you're pressing right then stays put)
    const key = JSON.stringify([s.status, s.mic, s.muted, s.deafened, s.needsTap, s.error, s.members.map(m => ({ ...m, speaking: false })), this.view, this.note]);
    if (key === this.shown && !force) {
      const talking = new Set(s.members.filter(m => m.speaking).map(m => m.id));
      for (const f of this.root.querySelectorAll<HTMLElement>(".tzp-face[data-id]")) {
        f.classList.toggle("talking", talking.has(f.dataset.id!));
        f.closest(".tzp-row")?.classList.toggle("talking", talking.has(f.dataset.id!));
      }
      return;
    }
    this.shown = key;
    const parts = this.buttonParts(s);
    if (this.view !== "closed") {
      const panel = this.view === "invite" ? this.invitePanel(s) : this.panel(s);
      parts.push(panel);
    }
    const opening = this.view !== "closed" && this.drawnView === "closed";
    this.drawnView = this.view;
    // the button you just pressed keeps the focus when it's drawn again
    const buttons = () => [...this.root.querySelectorAll<HTMLElement>("button")];
    const focused = this.root.contains(document.activeElement) ? document.activeElement?.getAttribute("aria-label") : null;
    const at = focused ? buttons().indexOf(document.activeElement as HTMLElement) : -1;
    const scroll = this.root.querySelector(".tzp-list")?.scrollTop ?? 0;
    this.root.replaceChildren(...parts);
    const list = this.root.querySelector(".tzp-list");
    if (list) list.scrollTop = scroll;
    // (the same button, or the one in its place: Mute is "Mic on" once pressed)
    if (focused) (buttons().find(b => b.getAttribute("aria-label") === focused) ?? buttons()[at])?.focus({ preventScroll: true });
    this.place();
    // (it opens with a little zoom; redrawn because something changed, or turned to invite, it just
    // changes. The zoom starts once it's placed, or the place would be measured mid-zoom.)
    if (opening) this.root.querySelector(".tzp-panel")?.classList.add("tzp-opening");
  }

  /**
   * The capsule: a headset badge, everyone's picture and an arrow (pressed, it opens into the
   * party), and your mic beside them.
   */
  private buttonParts(s: PartyState): HTMLElement[] {
    const pill = button("tzp-pill", this.view === "closed" ? "Open the party" : "Close the party", `<span class="tzp-hs">${svg("sound", 19)}</span>`, () => this.setView(this.view === "closed" ? "open" : "closed"));
    pill.setAttribute("aria-expanded", String(this.view !== "closed"));
    const faces = el("span", "tzp-faces");
    for (const m of s.members.slice(0, 4)) faces.append(this.face(m, 28));
    pill.append(faces);
    if (s.members.length > 4) pill.append(el("span", "tzp-more", `+${s.members.length - 4}`));
    if (s.status === "joining") pill.append(el("span", "tzp-dots", "<i></i><i></i><i></i>"));
    pill.append(el("span", "tzp-chev", svg("chevron", 16)));
    const quiet = s.muted || s.deafened || s.mic !== "on";
    const mic = button(`tzp-mic${quiet ? " off" : ""}`, s.mic === "blocked" ? "Your mic is blocked" : quiet ? "Turn your mic on" : "Mute your mic", svg(quiet ? "micOff" : "mic", 18), () => {
      if (s.mic === "on") party.setMuted(!(s.muted || s.deafened));
      else this.setView("open");
    });
    if (s.status === "elsewhere") mic.disabled = true;
    const top = el("div", "tzp-top");
    top.append(pill, mic);
    const parts: HTMLElement[] = [top];
    if (s.needsTap && this.view === "closed") parts.push(el("div", "tzp-tip", "tap anywhere to hear the party"));
    return parts;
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
    const head = el("div", "tzp-head", `<b>party</b><small>${s.members.length} of ${PARTY_MAX}</small>`);
    head.append(button("tzp-x", "Close", svg("x", 16), () => this.setView("closed")));
    p.append(head);
    p.append(...this.notes(s));
    const list = el("ul", "tzp-list");
    for (const m of s.members) {
      const li = el("li", `tzp-row${m.speaking ? " talking" : ""}`);
      li.append(this.face(m, 40));
      const who = el("span", "tzp-who");
      who.append(el("b"), el("small"));
      who.firstElementChild!.textContent = m.display_name;
      who.lastElementChild!.textContent = this.where(m);
      li.append(who);
      if (m.muted) li.append(el("span", "tzp-state", svg("micOff", 16)));
      list.append(li);
    }
    p.append(list, this.actions(s));
    return p;
  }

  /** What you'd want to know: the mic's blocked, the sound's held back, something went wrong. */
  private notes(s: PartyState): HTMLElement[] {
    const out: HTMLElement[] = [];
    const tip = (text: string, act?: [string, () => void]) => {
      const t = el("div", "tzp-note");
      t.append(document.createTextNode(text));
      if (act) t.append(button("tzp-link", act[0], act[0], act[1]));
      out.push(t);
    };
    if (s.status === "elsewhere") tip("You're talking in another tab.", ["Talk here", () => void party.talkHere()]);
    if (s.mic === "blocked") tip("Your mic is blocked, so friends can't hear you. Allow the microphone for this site in your browser's settings, then join again.");
    if (s.mic === "none") tip("No microphone found: you can listen, but friends can't hear you.");
    if (s.needsTap) tip("Your browser is holding the sound back. Tap here to hear the party.", ["Turn sound on", () => {}]);
    if (s.error) tip(s.error);
    if (this.note) tip(this.note);
    return out;
  }

  /** Mute, sound off, invite, leave. */
  private actions(s: PartyState): HTMLElement {
    const acts = el("div", "tzp-acts");
    const quiet = s.muted || s.deafened;
    const invite = button("tzp-act", "Invite friends", `${svg("invite")}<span>invite</span>`, () => { this.setView("invite"); void social.refresh(); });
    acts.append(
      button(`tzp-act${quiet ? " on" : ""}`, quiet ? "Mic on" : "Mute mic", `${svg(quiet ? "micOff" : "mic")}<span>${quiet ? "mic on" : "mute"}</span>`, () => party.setMuted(!quiet)),
      button(`tzp-act${s.deafened ? " on" : ""}`, s.deafened ? "Sound on" : "Sound off", `${svg(s.deafened ? "soundOff" : "sound")}<span>${s.deafened ? "sound on" : "sound off"}</span>`, () => party.setDeafened(!s.deafened)),
      invite,
      button("tzp-act danger", "Leave the party", `${svg("leave")}<span>leave</span>`, () => {
        this.setView("closed");
        void party.leave().catch(() => {});
      }),
    );
    if (s.mic !== "on" || s.status === "elsewhere") for (const b of [...acts.children].slice(0, 1)) (b as HTMLButtonElement).disabled = true;
    return acts;
  }

  private invitePanel(s: PartyState): HTMLElement {
    const p = el("div", "tzp-panel");
    const head = el("div", "tzp-head");
    head.append(button("tzp-x", "Back", svg("back", 16), () => this.setView("open")), el("b", "", "invite friends"));
    head.append(button("tzp-x", "Close", svg("x", 16), () => this.setView("closed")));
    p.append(head);
    const inParty = new Set(s.members.map(m => m.id));
    const friends: Friend[] = social.state.friends;
    const list = el("ul", "tzp-list tzp-scroll");
    if (!friends.length) list.append(el("li", "tzp-empty", social.state.status === "ready" ? "Add friends on the Social tab to invite them." : "Loading your friends…"));
    for (const f of friends) {
      const li = el("li", "tzp-row");
      const face = el("span", `tzp-face${f.online ? "" : " away"}`);
      face.append(avatarImg(f.pic, 40, "tzp-img"));
      const who = el("span", "tzp-who");
      who.append(el("b"), el("small"));
      who.firstElementChild!.textContent = f.display_name;
      who.lastElementChild!.textContent = f.online ? (f.playing ? `Playing ${this.o.gameTitle?.(f.playing) ?? f.playing}` : "Online") : "Offline";
      li.append(face, who);
      if (inParty.has(f.id)) li.append(el("span", "tzp-tag", "in the party"));
      else if (this.invited.has(f.id)) li.append(el("span", "tzp-tag", `${svg("check", 14)} invited`));
      else if (s.members.length >= PARTY_MAX) li.append(el("span", "tzp-tag", "party full"));
      else {
        li.append(button("tzp-inv", `Invite ${f.display_name}`, "invite", () => {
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
/* In the Xbox 360 dashboard's way, like the rest of the site: silver panels under a grey title bar,
   glossy green for what's on, square gamerpics with a white edge, lowercase Barlow. */
.tzp {
  --tzp-silver: linear-gradient(180deg, #f7f7f7 0%, #ececec 45%, #dedede 92%);
  --tzp-green: linear-gradient(0deg, #738f32 0%, #8edb46 100%);
  --tzp-green-hi: linear-gradient(0deg, #7fa236 0%, #a3e85a 100%);
  --tzp-red: linear-gradient(0deg, #a3262f 0%, #e2515b 100%);
  --tzp-dark: linear-gradient(0deg, #707070 7%, #999999 63%, #a3a3a3 80%);
  --tzp-edge: inset 0 1px 0 rgb(255 255 255 / 0.7), 0 0 0 1px rgb(0 0 0 / 0.08), 0 6px 18px -8px rgb(0 0 0 / 0.55);
  --tzp-gloss: inset 0 1px 0 rgb(255 255 255 / 0.4), 0 1px 2px rgb(0 0 0 / 0.25);
  position: fixed; z-index: 2147482000; display: grid; gap: 8px; justify-items: end;
  font: 500 14px/1.25 Barlow, "Segoe UI", system-ui, -apple-system, sans-serif; color: #26292d;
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
.tzp button { font: inherit; color: inherit; cursor: pointer; }
.tzp button:focus-visible { outline: none; box-shadow: 0 0 0 2px #fff, 0 0 0 4px #8edb46, 0 0 14px 2px rgb(142 219 70 / 0.6); }

/* ——— the capsule: one silver piece; a green headset badge, everyone's picture and an arrow (the
   party opens that way), then the mic (green, red when off) ——— */
.tzp-top { display: flex; align-items: center; gap: 4px; padding: 4px; border-radius: 6px; background: var(--tzp-silver); box-shadow: var(--tzp-edge); }
.tzp-pill, .tzp-mic { display: flex; align-items: center; gap: 8px; height: 44px; border: 0; border-radius: 4px; }
.tzp-pill { padding: 0 8px 0 4px; background: transparent; transition: background 0.15s, box-shadow 0.15s; }
.tzp-pill:hover { background: rgb(255 255 255 / 0.75); box-shadow: 0 1px 2px rgb(0 0 0 / 0.12); }
.tzp-pill[aria-expanded="true"] { background: var(--tzp-green); box-shadow: var(--tzp-gloss); }
.tzp-hs { display: grid; place-items: center; width: 36px; height: 36px; flex: none; border-radius: 4px; background: linear-gradient(180deg, rgb(255 255 255 / 0.22), transparent 55%), var(--tzp-green); color: #fff; box-shadow: var(--tzp-gloss); }
.tzp-hs svg { filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.3)); }
.tzp-pill[aria-expanded="true"] .tzp-hs { background: rgb(255 255 255 / 0.2); box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.75); }
.tzp-chev { display: grid; color: #6b6b6b; transition: transform 0.25s cubic-bezier(0.3, 1.3, 0.5, 1); }
.tzp[data-opens="up"] .tzp-chev, .tzp[data-corner^="bottom"] .tzp-chev { transform: rotate(180deg); }
.tzp-pill[aria-expanded="true"] .tzp-chev { color: #fff; transform: rotate(180deg); }
.tzp[data-opens="up"] .tzp-pill[aria-expanded="true"] .tzp-chev, .tzp[data-corner^="bottom"] .tzp-pill[aria-expanded="true"] .tzp-chev { transform: none; }
.tzp-mic { justify-content: center; width: 44px; padding: 0; background: var(--tzp-green); color: #fff; box-shadow: var(--tzp-gloss); }
.tzp-mic svg { filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.3)); }
.tzp-mic.off { background: var(--tzp-red); }
.tzp-mic:disabled { filter: grayscale(1); opacity: 0.6; cursor: default; }
.tzp-faces { display: flex; }
.tzp-faces { padding: 0 2px; }
.tzp-faces .tzp-face + .tzp-face { margin-left: 5px; }
.tzp-face { position: relative; display: grid; flex: none; border-radius: 3px; box-shadow: 0 0 0 2px #fff, 0 1px 3px rgb(0 0 0 / 0.35); transition: box-shadow 0.12s ease, filter 0.2s, opacity 0.2s; }
.tzp-face img { display: block; border-radius: 3px; background: #fff; }
/* talking: a green ring of light round their picture, breathing */
.tzp-face.talking { z-index: 1; box-shadow: 0 0 0 2px #fff, 0 0 0 4px #8edb46, 0 0 14px 3px rgb(142 219 70 / 0.85); animation: tzp-talk 0.9s ease-in-out infinite; }
@keyframes tzp-talk { 50% { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #a3e85a, 0 0 20px 5px rgb(142 219 70 / 0.6); } }
.tzp-face.away { filter: grayscale(1); opacity: 0.55; }
.tzp-face.muted::after {
  content: ""; position: absolute; right: -5px; bottom: -5px; width: 15px; height: 15px; border-radius: 50%;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23fff' stroke-width='3.2' stroke-linecap='round'%3E%3Cpath d='M15 9.3V6a3 3 0 0 0-5.7-1.3M9 9v3a3 3 0 0 0 4.6 2.5M3 3l18 18'/%3E%3C/svg%3E") center / 10px no-repeat, var(--tzp-red);
  box-shadow: 0 0 0 1.5px #fff, 0 1px 2px rgb(0 0 0 / 0.4);
}
.tzp-more { font-weight: 700; font-size: 13px; color: #525252; }
.tzp-pill[aria-expanded="true"] .tzp-more { color: #fff; }
.tzp-dots { display: flex; gap: 3px; margin-left: 2px; }
.tzp-dots i { width: 5px; height: 5px; border-radius: 1px; background: #6fbf2f; animation: tzp-dot 1s ease-in-out infinite; }
.tzp-dots i:nth-child(2) { animation-delay: 0.15s; }
.tzp-dots i:nth-child(3) { animation-delay: 0.3s; }
@keyframes tzp-dot { 50% { opacity: 0.3; transform: translateY(-3px); } }
.tzp-tip { padding: 8px 14px; border-radius: 4px; background: var(--tzp-green); color: #fff; font-weight: 600; font-size: 14px; text-transform: lowercase; text-shadow: 0 1px 1px rgb(0 0 0 / 0.25); box-shadow: var(--tzp-gloss), 0 8px 20px -8px rgb(0 0 0 / 0.6); animation: tzp-in 0.3s cubic-bezier(0.2, 1.3, 0.4, 1); }

/* ——— the party: a silver window under a grey title bar ——— */
.tzp-panel {
  width: min(330px, calc(100vw - 24px)); max-height: min(470px, calc(100dvh - 90px)); display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto;
  overflow: hidden; border-radius: 4px; background: var(--tzp-silver); color: #26292d;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.1), 0 1px 2px rgb(0 0 0 / 0.16), 0 22px 48px -14px rgb(0 0 0 / 0.6);
}
.tzp-panel.tzp-opening { animation: tzp-in 0.28s cubic-bezier(0.2, 1.25, 0.4, 1); }
.tzp[data-corner^="bottom"] .tzp-panel { transform-origin: 100% 100%; }
.tzp[data-corner^="top"] .tzp-panel { transform-origin: 100% 0; }
@keyframes tzp-in { from { opacity: 0; transform: scale(0.9) translateY(-6px); } }
.tzp-head {
  display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 8px 0 16px;
  background: var(--tzp-dark); color: #fff; text-shadow: 0 1px 1px rgb(0 0 0 / 0.25);
}
.tzp-head b { font-size: 19px; font-weight: 600; text-transform: lowercase; }
.tzp-head small { flex: 1; font-size: 13.5px; opacity: 0.9; }
.tzp-head b:not(:first-child) { flex: 1; }
.tzp-x { display: grid; place-items: center; width: 34px; height: 34px; border: 0; border-radius: 3px; background: none; color: #fff !important; }
.tzp-x:hover { background: var(--tzp-green); }
.tzp-head .tzp-x:first-child { margin-left: -8px; }
.tzp-note {
  margin: 10px 12px 0; padding: 9px 12px; border-radius: 3px; background: rgb(255 255 255 / 0.7);
  box-shadow: inset 3px 0 0 #6fbf2f, 0 1px 2px rgb(0 0 0 / 0.08); font-size: 13.5px; line-height: 1.35; color: #41464d;
}
.tzp-link { margin-left: 6px; padding: 0; border: 0; background: none; color: #3a8a12 !important; font-weight: 700; text-decoration: underline; }
.tzp-list { margin: 0; padding: 6px 0; list-style: none; overflow-y: auto; overscroll-behavior: contain; display: grid; align-content: start; }
.tzp-row { display: flex; align-items: center; gap: 12px; padding: 7px 14px; }
.tzp-row + .tzp-row { border-top: 1px solid rgb(0 0 0 / 0.07); }
.tzp-row:hover { background: rgb(255 255 255 / 0.55); }
.tzp-who { display: grid; gap: 1px; min-width: 0; flex: 1; }
.tzp-who b, .tzp-who small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tzp-who b { font-size: 16px; font-weight: 600; }
.tzp-who small { font-size: 13px; color: #6b6b6b; }
.tzp-row.talking .tzp-who small { color: #3a8a12; font-weight: 600; }
.tzp-state { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 3px; background: var(--tzp-red); color: #fff; box-shadow: var(--tzp-gloss); }
.tzp-tag { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: #6b6b6b; white-space: nowrap; text-transform: lowercase; }
.tzp-tag svg { color: #3a8a12; }
.tzp-inv {
  height: 32px; padding: 0 14px; border: 0; border-radius: 3px; background: var(--tzp-green); color: #fff !important;
  font-weight: 600 !important; font-size: 14px; text-transform: lowercase; text-shadow: 0 1px 1px rgb(0 0 0 / 0.25); box-shadow: var(--tzp-gloss);
}
.tzp-inv:hover { background: var(--tzp-green-hi); }
.tzp-empty { padding: 16px 14px; color: #6b6b6b; font-size: 14px; }
.tzp-acts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; padding: 10px; border-top: 1px solid rgb(0 0 0 / 0.08); background: rgb(0 0 0 / 0.03); }
.tzp-act {
  display: grid; justify-items: center; gap: 4px; padding: 9px 2px 8px; border: 0; border-radius: 3px;
  background: var(--tzp-silver); color: #525252 !important; box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.7), 0 1px 2px rgb(0 0 0 / 0.2);
  font-size: 13px; font-weight: 600 !important; text-transform: lowercase;
}
.tzp-act:hover:not(:disabled) { background: var(--tzp-green); color: #fff !important; text-shadow: 0 1px 1px rgb(0 0 0 / 0.25); box-shadow: var(--tzp-gloss); }
.tzp-act.on { background: var(--tzp-red); color: #fff !important; box-shadow: var(--tzp-gloss); }
.tzp-act.danger { color: #b3313a !important; }
.tzp-act.danger:hover { background: var(--tzp-red); color: #fff !important; }
.tzp-act:disabled { opacity: 0.45; cursor: default; }

@media (max-width: 520px) {
  .tzp-pill, .tzp-mic { height: 40px; }
  .tzp-mic { width: 40px; }
}
@media (hover: none) {
  .tzp-row:hover { background: none; }
  .tzp-act:hover:not(:disabled):not(.on) { background: var(--tzp-silver); color: #525252 !important; text-shadow: none; box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.7), 0 1px 2px rgb(0 0 0 / 0.2); }
  .tzp-act.danger:hover { color: #b3313a !important; }
}
@media (prefers-reduced-motion: reduce) { .tzp-panel.tzp-opening, .tzp-tip { animation: none; } .tzp-dots i, .tzp-face.talking { animation: none; } }
`;
