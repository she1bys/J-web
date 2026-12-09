/** Quick chat: the buttons by the names, the panel and the speech bubbles. */
import type { Seat } from "../../core/rules";
import { sfxChat, sfxMove, sfxTap } from "../../ui/audio";
import { EMOJIS, PHRASES, cpuReplies, type ChatMessage } from "../chat";
import { h, icon } from "../../ui/dom";
import type { App } from "../App";

export function paintChatBtns(app: App): void {
  const cpu = app.mode.kind === "cpu";
  for (const seat of [0, 1] as Seat[]) {
    const b = app.chatBtns[seat];
    // against the computer its button mutes it; otherwise each player chats from their own
    const mute = cpu && seat === 1;
    const muted = mute && app.settings.muteChat;
    const label = mute ? (muted ? `Show what ${app.names[1]} says` : `Mute ${app.names[1]}'s chat`) : `Chat as ${app.names[seat]}`;
    const key = `${mute}:${muted}`;
    b.setAttribute("aria-label", label);
    b.title = label;
    b.classList.toggle("muted", muted);
    if (b.dataset.key !== key) { b.dataset.key = key; b.replaceChildren(icon(muted ? "chatOff" : "chat", 20)); }
  }
}

export function chatButton(app: App, seat: Seat): void {
  if (app.mode.kind === "cpu" && seat === 1) {
    app.save({ muteChat: !app.settings.muteChat });
    if (app.settings.muteChat) hideBubble(app, 1);
    sfxTap();
    paintChatBtns(app);
    app.say(app.settings.muteChat ? `${app.names[1]}'s chat muted` : `${app.names[1]}'s chat on`);
    return;
  }
  if (!app.chatPanel.hidden && app.chatPanel.dataset.seat === String(seat)) { closeChat(app); return; }
  openChat(app, seat);
}

/** The panel: two tabs, the faces in a grid and the lines in a list. */
export function openChat(app: App, seat: Seat): void {
  if (app.hud.hidden) return;
  sfxTap();
  app.game.cancelCharge();
  const p = app.chatPanel;
  p.dataset.seat = String(seat);
  const send = (m: ChatMessage) => { closeChat(app); sendChat(app, seat, m); };
  const tab = (id: "emoji" | "text", name: string, label: string) => h("button", {
    class: `chat-tab${app.chatTab === id ? " on" : ""}`, type: "button", "aria-label": label, "aria-pressed": String(app.chatTab === id),
    onclick: () => { app.chatTab = id; sfxMove(); openChat(app, seat); },
  }, icon(name, 26));
  const body = app.chatTab === "emoji"
    ? h("div", { class: "chat-emojis" }, ...EMOJIS.map(e => h("button", { class: "chat-emoji", type: "button", "aria-label": e, onclick: () => send({ emoji: e }) }, e)))
    : h("div", { class: "chat-lines" }, ...PHRASES.map(t => h("button", { class: "chat-line", type: "button", onclick: () => send({ text: t }) }, t)));
  p.replaceChildren(h("div", { class: "chat-tabs" }, tab("emoji", "smile", "Faces"), tab("text", "chat", "Lines")), body);
  p.classList.toggle("right", seat === 1);
  // under the scoreboard, on the side of the player who is chatting
  const b = app.chatBtns[seat].getBoundingClientRect();
  const top = Math.round(Math.max(b.bottom, app.faces[seat].getBoundingClientRect().bottom) + 10);
  p.setAttribute("style", seat === 0
    ? `top:${top}px;left:${Math.max(8, Math.round(b.left))}px`
    : `top:${top}px;right:${Math.max(8, Math.round(window.innerWidth - b.right))}px`);
  p.hidden = false;
  // the arrows move between the faces (four to a row) or the lines
  const items = [...body.querySelectorAll<HTMLElement>("button")];
  const cols = app.chatTab === "emoji" ? 4 : 1;
  p.onkeydown = e => {
    const i = items.indexOf(document.activeElement as HTMLElement);
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (step === undefined) {
      return;
    }
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, (i < 0 ? 0 : i + step)))]?.focus();
  };
  items[0]?.focus({ preventScroll: true });
}

export function closeChat(app: App): void {
  app.chatPanel.hidden = true;
  app.chatPanel.replaceChildren();
}

export function sendChat(app: App, seat: Seat, m: ChatMessage): void {
  showBubble(app, seat, m);
  if (app.mode.kind === "cpu" && seat === 0) cpuChat(app, cpuReplies(app.mode.level, m), 1300);
}

/** The computer says something (a moment later, not too often, and not while muted). */
export function cpuChat(app: App, m: ChatMessage | null, delay: number): void {
  if (!m || app.mode.kind !== "cpu") return;
  const now = performance.now();
  if (now - app.cpuSpoke < 4000) return;
  app.cpuSpoke = now;
  const game = app.game.match;
  window.setTimeout(() => {
    if (app.game.match !== game || app.hud.hidden || app.settings.muteChat) return;
    showBubble(app, 1, m);
  }, delay);
}

export function showBubble(app: App, seat: Seat, m: ChatMessage): void {
  const b = app.bubbles[seat];
  b.className = `bubble${seat === 1 ? " right" : ""}${m.emoji ? " emoji" : ""}`;
  b.textContent = m.emoji ?? m.text ?? "";
  void b.offsetWidth; // restart the pop
  b.classList.add("show");
  sfxChat(seat === 0 || app.mode.kind === "local");
  clearTimeout(app.bubbleTimers[seat]);
  app.bubbleTimers[seat] = window.setTimeout(() => hideBubble(app, seat), m.emoji ? 2600 : 3200);
}

export function hideBubble(app: App, seat: Seat): void {
  clearTimeout(app.bubbleTimers[seat]);
  app.bubbles[seat].classList.remove("show");
}
