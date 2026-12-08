import type { Level } from "../core/ai";

/**
 * Quick chat at the table: a few faces and a few friendly lines, sent with a tap and shown in a
 * bubble by the player's picture. The computer players answer now and then, each in its own way.
 */

export interface ChatMessage {
  /** A face or a sign, shown big. */
  emoji?: string;
  text?: string;
}

/** The faces and signs on offer (the device's own emoji). */
export const EMOJIS = ["😀", "😎", "😂", "😍", "😉", "😮", "🤔", "😬", "😢", "😤", "🙈", "👏", "👍", "🔥", "🍀", "🎱"];

/** The lines on offer. */
export const PHRASES = [
  "Good luck!", "Nice shot!", "Great game!", "Well played", "Thanks!", "Oops!",
  "So close!", "Wow!", "Your turn", "Take your time", "Unlucky!", "Rematch?",
];

/** Things at the table the computer may say something about. */
export type ChatEvent =
  | "youPottedLots" // you potted two or more of yours in one shot
  | "youFouled"
  | "itPotted" // the computer potted one of its own
  | "itFouled"
  | "itWon"
  | "youWon";

/** How each computer player talks: Pip is all smiles, Nova is polite, Orion is cool and brief. */
const VOICES: Record<Level, Record<ChatEvent, ChatMessage[]>> = {
  easy: {
    youPottedLots: [{ emoji: "😮" }, { text: "Wow!" }, { emoji: "👏" }],
    youFouled: [{ emoji: "🙈" }, { text: "Oops!" }],
    itPotted: [{ emoji: "😀" }, { emoji: "🎱" }],
    itFouled: [{ emoji: "😬" }, { text: "Oops!" }, { emoji: "🙈" }],
    itWon: [{ text: "Great game!" }, { emoji: "😍" }],
    youWon: [{ text: "Well played" }, { emoji: "👏" }, { text: "Rematch?" }],
  },
  normal: {
    youPottedLots: [{ text: "Nice shot!" }, { emoji: "👏" }],
    youFouled: [{ text: "Unlucky!" }, { emoji: "😬" }],
    itPotted: [{ emoji: "😉" }],
    itFouled: [{ emoji: "😬" }, { text: "Oops!" }],
    itWon: [{ text: "Great game!" }, { text: "Thanks!" }],
    youWon: [{ text: "Well played" }, { emoji: "👏" }],
  },
  wild: {
    youPottedLots: [{ emoji: "🔥" }, { text: "Wow!" }, { emoji: "😮" }],
    youFouled: [{ emoji: "😂" }, { text: "Unlucky!" }],
    itPotted: [{ emoji: "🔥" }, { emoji: "😎" }, { text: "Boom!" }],
    itFouled: [{ emoji: "😂" }, { emoji: "🙈" }, { text: "Too hard?" }],
    itWon: [{ emoji: "🔥" }, { text: "Great game!" }],
    youWon: [{ text: "Rematch?" }, { emoji: "😤" }, { text: "Well played" }],
  },
  expert: {
    youPottedLots: [{ text: "Nicely done" }, { emoji: "🤔" }],
    youFouled: [{ emoji: "😉" }],
    itPotted: [{ emoji: "😎" }],
    itFouled: [{ emoji: "😬" }],
    itWon: [{ text: "Good game" }, { emoji: "👍" }],
    youWon: [{ text: "Impressive" }, { emoji: "👏" }, { text: "Well played" }],
  },
  hard: {
    youPottedLots: [{ emoji: "🤔" }, { text: "Not bad" }],
    youFouled: [{ emoji: "😎" }],
    itPotted: [{ emoji: "😎" }, { emoji: "🔥" }],
    itFouled: [{ emoji: "😤" }],
    itWon: [{ emoji: "😎" }, { text: "Great game!" }],
    youWon: [{ text: "Well played" }, { emoji: "🤔" }],
  },
};

/** How likely each computer player is to say anything at all. */
const CHATTY: Record<Level, number> = { easy: 0.6, normal: 0.4, wild: 0.7, hard: 0.3, expert: 0.2 };
/** Some things are always worth a word. */
const ALWAYS: ChatEvent[] = ["itWon", "youWon"];

/** What the computer says about an event, if anything. */
export function cpuSays(level: Level, event: ChatEvent, random: () => number = Math.random): ChatMessage | null {
  if (!ALWAYS.includes(event) && random() > CHATTY[level]) return null;
  const options = VOICES[level][event];
  return options[Math.floor(random() * options.length)] ?? null;
}

/** The computer's answer to something you sent, if any. */
export function cpuReplies(level: Level, to: ChatMessage, random: () => number = Math.random): ChatMessage | null {
  if (random() > (level === "hard" || level === "expert" ? 0.45 : 0.7)) return null;
  const pick = (m: ChatMessage[]) => m[Math.floor(random() * m.length)];
  switch (to.text) {
    case "Good luck!": return pick([{ text: "You too!" }, { text: "Thanks!" }, { emoji: "🍀" }]);
    case "Nice shot!": case "Wow!": return pick([{ text: "Thanks!" }, { emoji: "😎" }]);
    case "Great game!": case "Well played": return pick([{ text: "Great game!" }, { emoji: "👍" }]);
    case "Thanks!": return pick([{ emoji: "👍" }, { emoji: "😉" }]);
    case "Rematch?": return pick([{ text: "Any time!" }, { emoji: "🔥" }]);
    case "Oops!": case "Unlucky!": case "So close!": return pick([{ emoji: "😬" }, { emoji: "🙈" }]);
  }
  if (to.emoji) {
    const warm = ["😀", "😍", "👏", "👍", "😂"].includes(to.emoji);
    return pick(warm ? [{ emoji: "😀" }, { emoji: "👍" }, { emoji: "😉" }] : [{ emoji: "😎" }, { emoji: "🤔" }]);
  }
  return null;
}
