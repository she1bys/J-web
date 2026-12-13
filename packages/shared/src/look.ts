import { account } from "./account";
import { avatarImg, avatarImgHtml, avatarInfo, avatarPic, type Avatar } from "./avatar";
import { PLATFORM } from "./config";
import { readJSON, writeJSON } from "./storage";

const KEY = `${PLATFORM.storagePrefix}.avatar`;
/** Sent on `window` when you choose another avatar. */
export const AVATAR_EVENT = "jweb:avatar";
/** Where guests' character colours were kept before avatars were pictures. */
const OLD_KEY = `${PLATFORM.storagePrefix}.look`;

/** Your avatar picture: from your account, or kept on this device for guests. */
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

let watching = false;

/**
 * Keep every picture of you on the page (made with `myAvatarImg`) showing your avatar: when you
 * choose another here, in another tab, or on another device (your account says so, live).
 */
function watchMine(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  const update = () => {
    const pic = myAvatar();
    const url = avatarInfo(pic).url;
    for (const img of document.querySelectorAll<HTMLImageElement>("img[data-me]")) {
      if (img.dataset.pic === String(pic)) continue;
      img.src = url;
      img.dataset.pic = String(pic);
    }
  };
  window.addEventListener(AVATAR_EVENT, update);
  account.subscribe(update);
  // a guest's choice in another tab
  window.addEventListener("storage", e => {
    if (e.key === KEY && account.state.status !== "signed-in") window.dispatchEvent(new Event(AVATAR_EVENT));
  });
}

/** Your avatar as an `<img>` that changes by itself when you choose another, wherever you do. */
export function myAvatarImg(size = 40, cls = "avatar-pic"): HTMLImageElement {
  watchMine();
  const img = avatarImg(myAvatar(), size, cls);
  img.dataset.me = "";
  return img;
}

/** The same, as HTML. */
export function myAvatarImgHtml(size = 40, cls = "avatar-pic"): string {
  watchMine();
  return avatarImgHtml(myAvatar(), size, cls).replace("<img ", "<img data-me ");
}
