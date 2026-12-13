export { PLATFORM, SUPABASE, accountsEnabled } from "./config";
export { account, friendlyError, linkError, supabase, type AccountState, type AccountStatus, type Profile } from "./account";
export { cloudSavesReady, deleteSave, getSave, listSaves, putSave, type CloudSave } from "./saves";
export {
  accountStats, addPlayTime, forgetActivity, formatPlayTime, localStats, recentActivity, recordActivity, timeAgo,
  type Activity, type GameStats,
} from "./activity";
export * from "./avatar";
export { AVATAR_EVENT, myAvatar, myAvatarImg, myAvatarImgHtml, saveMyAvatar } from "./look";
export * from "./validation";
export { readJSON, writeJSON, removeKey } from "./storage";
export { CLOUD_DATA_EVENT, SYNC_SLOT, mergeSynced, syncDeviceData, type SyncOptions, type SyncedData, type SyncedValue } from "./deviceSync";
export {
  MESSAGE_MAX, ONLINE_MS, inviteBody, inviteGame, isOnline, social, sortFriends, startPresence,
  type Friend, type Message, type Player, type PlayerCard, type SocialState,
} from "./social";
export { showMessageBanners, type BannerOptions } from "./messageBanner";
