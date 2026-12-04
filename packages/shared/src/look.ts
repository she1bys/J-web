import { account } from "./account";
import type { CharacterLook } from "./avatar";
import { PLATFORM } from "./config";
import { readJSON, writeJSON } from "./storage";

const KEY = `${PLATFORM.storagePrefix}.look`;

/** The player's character colours: from their account, or kept on this device for guests. */
export function myLook(): CharacterLook | null {
  const s = account.state;
  if (s.status === "signed-in" && s.profile) return s.profile.avatar;
  const l = readJSON<CharacterLook | null>(KEY, null);
  return l && typeof l === "object" && "skin" in l ? l : null;
}

/** Change the look everywhere: on this device, and in the account when signed in. */
export async function saveMyLook(look: CharacterLook): Promise<void> {
  writeJSON(KEY, look);
  if (account.state.status === "signed-in") await account.updateProfile({ avatar: look });
}
