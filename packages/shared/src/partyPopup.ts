import { account } from "./account";
import { avatarImg } from "./avatar";
import { isMuted } from "./chatPrefs";
import { party, PARTY_MAX } from "./party";
import { partyInvite, social, type Friend } from "./social";

export interface InvitePopupOptions {
  /** A game's name from its id ("in Kickoff"). */
  gameTitle?: (id: string) => string | undefined;
  /** Leave this friend's invite to the page (a chat with them is open, showing its card). */
  skip?: (friend: string) => boolean;
  /** An invite has come up (a sound, say). */
  onShow?: () => void;
}

/** How long an invite waits for an answer, unless you're pointing at it. */
const WAIT_MS = 30_000;
let started = false;

/**
 * A friend's invite to their party, as the console did it: a pop-up that rises from the bottom of
 * the screen with their picture, ringing, and **accept** (you're in the call) or **decline**. On
 * every page that shows the party bar (the launcher and every game).
 */
export function showInvitePopups(o: InvitePopupOptions = {}): void {
  if (started || typeof document === "undefined") return;
  started = true;
  let open: Popup | null = null;
  social.onMessage(m => {
    const me = account.state.userId;
    const id = partyInvite(m.body);
    if (!id || !me || m.sender === me || m.recipient !== me || isMuted(m.sender) || o.skip?.(m.sender)) return;
    if (party.state.id === id && party.state.status !== "none") return;
    // (only invites as they arrive, not old ones)
    if (Date.now() - Date.parse(m.created_at) > 120_000) return;
    void friendOf(m.sender).then(f => {
      if (!f) return;
      open?.close("replaced");
      open = new Popup(f, id, o, () => { open = null; });
      o.onShow?.();
    });
  });
  // in the party by another way (its card, another tab): the invite has been answered
  party.subscribe(s => {
    if (open && s.id === open.party && (s.status === "in" || s.status === "joining")) open.close("accepted");
  });
}

async function friendOf(id: string): Promise<Friend | undefined> {
  const find = () => social.state.friends.find(f => f.id === id);
  if (!find()) await social.refresh().catch(() => {});
  return find();
}

class Popup {
  private root = el("div", "tzi");
  private card = el("div", "tzi-card");
  private timer = 0;
  private left = WAIT_MS;
  private since = Date.now();
  private done = false;

  readonly party: string;
  private o: InvitePopupOptions;
  private gone: () => void;

  constructor(f: Friend, partyId: string, o: InvitePopupOptions, gone: () => void) {
    this.party = partyId;
    this.o = o;
    this.gone = gone;
    injectStyle();
    this.root.setAttribute("role", "alertdialog");
    this.root.setAttribute("aria-label", `${f.display_name} invited you to their party`);
    const pic = el("span", "tzi-pic");
    pic.append(avatarImg(f.pic, 64, "tzi-img"), el("i", "tzi-ring"), el("i", "tzi-ring"), el("span", "tzi-badge", HEADSET));
    const body = el("div", "tzi-body");
    const label = el("span", "tzi-label", "party invite");
    const name = el("b", "tzi-name");
    name.textContent = f.display_name;
    const text = el("span", "tzi-text");
    text.textContent = f.online && f.playing ? `invited you to their party · playing ${this.title(f.playing)}` : "invited you to their party";
    body.append(label, name, text);
    const acts = el("div", "tzi-acts");
    const yes = button("tzi-btn tzi-yes", `${CHECK}<span>accept</span>`, `Accept ${f.display_name}'s invite`, () => void this.accept(yes));
    const no = button("tzi-btn tzi-no", `${CROSS}<span>decline</span>`, "Decline", () => this.close("declined"));
    acts.append(yes, no);
    const time = el("i", "tzi-time");
    time.style.animationDuration = `${WAIT_MS}ms`;
    this.card.append(pic, body, acts, time);
    this.root.append(this.card);
    (document.fullscreenElement ?? document.body).append(this.root);
    // waits while you're pointing at it or on one of its buttons
    const hold = (on: boolean) => {
      this.card.classList.toggle("tzi-hold", on);
      if (on) { window.clearTimeout(this.timer); this.left -= Date.now() - this.since; }
      else { this.since = Date.now(); this.wait(); }
    };
    this.card.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") hold(true); });
    this.card.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") hold(false); });
    this.card.addEventListener("focusin", () => hold(true));
    this.card.addEventListener("focusout", e => { if (!this.card.contains(e.relatedTarget as Node)) hold(false); });
    this.wait();
    // who's in it, once known: "3 in it", or full
    void party.peek(partyId).then(ids => {
      if (this.done) return;
      if (!ids) { text.textContent = "invited you to their party, which has ended"; yes.disabled = true; return; }
      if (ids.length >= PARTY_MAX) { text.textContent = "invited you to their party, which is full"; yes.disabled = true; return; }
      if (ids.length > 1) text.textContent += ` · ${ids.length} in it`;
    }, () => {});
  }

  private title(id: string): string {
    return this.o.gameTitle?.(id) ?? id.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }

  private wait(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.close("timeout"), Math.max(0, this.left));
  }

  private async accept(b: HTMLButtonElement): Promise<void> {
    b.disabled = true;
    b.setAttribute("aria-busy", "true");
    try {
      await party.join(this.party);
      this.close("accepted");
    } catch (e) {
      b.removeAttribute("aria-busy");
      const text = this.card.querySelector(".tzi-text")!;
      text.textContent = (e as Error).message;
      this.card.classList.add("tzi-shake");
      window.setTimeout(() => this.close("declined"), 3500);
    }
  }

  close(how: "accepted" | "declined" | "timeout" | "replaced"): void {
    if (this.done) return;
    this.done = true;
    window.clearTimeout(this.timer);
    this.gone();
    this.root.classList.add(how === "accepted" ? "tzi-yes-out" : "tzi-out");
    const remove = () => this.root.remove();
    this.root.addEventListener("animationend", e => { if (e.target === this.root) remove(); });
    window.setTimeout(remove, 900);
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", html = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
function button(cls: string, html: string, label: string, run: () => void): HTMLButtonElement {
  const b = el("button", cls, html);
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.addEventListener("click", e => { e.stopPropagation(); run(); });
  return b;
}
const icon = (paths: string, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const HEADSET = icon('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="5" height="7" rx="2"/><rect x="16" y="14" width="5" height="7" rx="2"/>', 14);
const CHECK = icon('<path d="m5 12 5 5 9-10"/>');
const CROSS = icon('<path d="M6 6l12 12M18 6 6 18"/>');

function injectStyle(): void {
  if (document.getElementById("tzi-style")) return;
  const s = document.createElement("style");
  s.id = "tzi-style";
  s.textContent = CSS;
  document.head.append(s);
}

const CSS = `
/* A console notification along the bottom: a silver card that rises with a bounce, a green shine
   across it, their picture ringing, and green Accept / silver Decline. */
.tzi {
  position: fixed; z-index: 2147483100; left: 50%; translate: -50% 0;
  bottom: calc(max(16px, env(safe-area-inset-bottom)) + var(--tzi-y, 0px));
  width: min(470px, calc(100vw - 24px));
  font: 500 14px/1.25 Barlow, "Segoe UI", system-ui, -apple-system, sans-serif; color: #26292d;
  -webkit-tap-highlight-color: transparent;
  animation: tzi-in 0.62s cubic-bezier(0.18, 1.35, 0.4, 1) both;
}
.tzi-card {
  position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 14px;
  padding: 14px 14px 17px; overflow: hidden; border-radius: 4px;
  background: linear-gradient(180deg, #f9f9f9 0%, #ececec 45%, #dcdcdc 92%);
  box-shadow: inset 4px 0 0 #6fbf2f, inset 0 1px 0 #fff, 0 0 0 1px rgb(0 0 0 / 0.1), 0 24px 50px -16px rgb(0 0 0 / 0.65), 0 0 40px -6px rgb(142 219 70 / 0.45);
}
/* the shine: a band of light across it as it arrives */
.tzi-card::before {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(105deg, transparent 35%, rgb(255 255 255 / 0.9) 47%, rgb(196 245 150 / 0.55) 52%, transparent 62%);
  transform: translateX(-110%); animation: tzi-shine 0.9s ease-out 0.35s both;
}
.tzi-pic { position: relative; display: grid; width: 64px; height: 64px; animation: tzi-pop 0.5s cubic-bezier(0.2, 1.6, 0.4, 1) 0.18s both; }
.tzi-img { position: relative; z-index: 1; width: 64px; height: 64px; display: block; border-radius: 4px; background: #fff; box-shadow: 0 0 0 2px #fff, 0 3px 8px rgb(0 0 0 / 0.3); }
/* ringing: green rings spreading from the picture */
.tzi-ring { position: absolute; inset: 0; border-radius: 6px; box-shadow: 0 0 0 2px #8edb46; opacity: 0; animation: tzi-ring 1.8s ease-out 0.6s infinite; }
.tzi-ring + .tzi-ring { animation-delay: 1.5s; }
.tzi-badge {
  position: absolute; z-index: 2; right: -8px; bottom: -8px; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%;
  background: linear-gradient(0deg, #738f32, #8edb46); color: #fff; box-shadow: 0 0 0 2px #fff, 0 2px 5px rgb(0 0 0 / 0.35);
  animation: tzi-badge 0.55s cubic-bezier(0.2, 1.7, 0.4, 1) 0.45s both, tzi-wiggle 1.8s ease-in-out 1.2s infinite;
}
.tzi-body { display: grid; gap: 2px; min-width: 0; }
.tzi-label { color: #3a8a12; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: lowercase; }
.tzi-name { font-size: 19px; font-weight: 600; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tzi-text { font-size: 14px; color: #555b62; line-height: 1.3; }
.tzi-acts { display: grid; gap: 6px; }
.tzi-btn {
  display: flex; align-items: center; justify-content: center; gap: 6px; height: 38px; min-width: 112px; padding: 0 14px;
  border: 0; border-radius: 3px; cursor: pointer; font: 600 15px/1 Barlow, "Segoe UI", system-ui, sans-serif; text-transform: lowercase;
}
.tzi-yes { background: linear-gradient(0deg, #738f32 0%, #8edb46 100%); color: #fff; text-shadow: 0 1px 1px rgb(0 0 0 / 0.25); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.4), 0 1px 2px rgb(0 0 0 / 0.25); }
.tzi-yes svg { filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.25)); }
.tzi-no { background: linear-gradient(180deg, #f7f7f7 0%, #ececec 45%, #dedede 92%); color: #525252; box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.7), 0 0 0 1px rgb(0 0 0 / 0.07), 0 1px 2px rgb(0 0 0 / 0.2); }
.tzi-btn:focus-visible { outline: none; box-shadow: 0 0 0 2px #fff, 0 0 0 4px #8edb46, 0 0 16px 2px rgb(142 219 70 / 0.6); }
.tzi-btn:disabled { opacity: 0.5; cursor: default; }
.tzi-yes[aria-busy="true"] { opacity: 1; animation: tzi-busy 0.8s ease-in-out infinite; }
@media (hover: hover) {
  .tzi-yes:hover:not(:disabled) { background: linear-gradient(0deg, #7fa236 0%, #a3e85a 100%); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.4), 0 0 0 2px #fff, 0 0 16px 2px rgb(142 219 70 / 0.55); }
  .tzi-no:hover { background: linear-gradient(0deg, #a3262f 0%, #e2515b 100%); color: #fff; text-shadow: 0 1px 1px rgb(0 0 0 / 0.25); }
}
/* the time it waits, running down along the bottom */
.tzi-time { position: absolute; left: 4px; right: 0; bottom: 0; height: 4px; background: linear-gradient(90deg, #738f32, #8edb46); transform-origin: 0 50%; animation: tzi-time linear both; }
.tzi-hold .tzi-time { animation-play-state: paused; }
.tzi-shake { animation: tzi-shake 0.4s ease-in-out; }
.tzi-out { animation: tzi-out 0.4s cubic-bezier(0.5, 0, 0.75, 0) both; pointer-events: none; }
.tzi-yes-out { animation: tzi-yes-out 0.55s cubic-bezier(0.4, 0, 0.6, 1) both; pointer-events: none; }
.tzi-yes-out .tzi-card { background: linear-gradient(0deg, #738f32 0%, #8edb46 100%); transition: background 0.15s; }
.tzi-yes-out .tzi-card * { color: #fff !important; }

@keyframes tzi-in { from { opacity: 0; transform: translateY(130%) scale(0.88); } 55% { opacity: 1; } }
@keyframes tzi-out { to { opacity: 0; transform: translateY(130%) scale(0.92); } }
@keyframes tzi-yes-out { 30% { transform: scale(1.04); } to { opacity: 0; transform: translateY(-30px) scale(0.9); } }
@keyframes tzi-shine { to { transform: translateX(110%); } }
@keyframes tzi-pop { from { transform: scale(0) rotate(-8deg); } }
@keyframes tzi-badge { from { transform: scale(0); } }
@keyframes tzi-wiggle { 0%, 60%, 100% { transform: rotate(0); } 10%, 30%, 50% { transform: rotate(-14deg); } 20%, 40% { transform: rotate(14deg); } }
@keyframes tzi-ring { from { opacity: 0.9; transform: scale(1); } to { opacity: 0; transform: scale(1.55); } }
@keyframes tzi-time { from { transform: scaleX(1); } to { transform: scaleX(0); } }
@keyframes tzi-busy { 50% { filter: brightness(1.15); } }
@keyframes tzi-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }

/* a narrow screen: the buttons side by side under the words */
@media (max-width: 460px) {
  .tzi-card { grid-template-columns: auto minmax(0, 1fr); row-gap: 12px; padding: 14px 12px 16px 16px; }
  .tzi-acts { grid-column: 1 / -1; grid-template-columns: 1fr 1fr; }
  .tzi-pic, .tzi-img { width: 56px; height: 56px; }
}
@media (prefers-reduced-motion: reduce) {
  .tzi, .tzi-out, .tzi-yes-out { animation-name: tzi-fade; animation-duration: 0.25s; }
  .tzi-out, .tzi-yes-out { animation-direction: reverse; }
  .tzi-card::before, .tzi-ring { display: none; }
  .tzi-pic, .tzi-badge { animation: none; }
  @keyframes tzi-fade { from { opacity: 0; } }
}
`;
