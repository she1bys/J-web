import { account } from "./account";
import { avatarPic, type Avatar } from "./avatar";
import { PLATFORM } from "./config";
import { readJSON, writeJSON } from "./storage";

const KEY = `${PLATFORM.storagePrefix}.avatar`;
/** Sent on `window` when you choose another avatar. */
export const AVATAR_EVENT = "jweb:avatar";
/** Where guests' character colours were kept before avatars were pictures. */
const OLD_KEY = `${PLATFORM.storagePrefix}.look`;

/** Your avatar picture (1…10): from your account, or kept on this device for guests. */
export function myAvatar(): number {
  const s = account.state;
  if (s.status === "signed-in" && s.profile) return avatarPic(s.profile.avatar);
  return avatarPic(readJSON<unknown>(KEY, null) ?? readJSON<unknown>(OLD_KEY, null));
}

/** Choose your avatar everywhere: on this device, and in your account when signed in. */
export async function saveMyAvatar(pic: number): Promise<void> {
  const a: Avatar = { pic: avatarPic({ pic }) };
  writeJSON(KEY, a);
  if (account.state.status === "signed-in") await account.updateProfile({ avatar: a });
  // (for anything showing it on this page, like the launcher's top bar)
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AVATAR_EVENT));
}
