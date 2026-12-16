export { PLATFORM, SUPABASE, accountsEnabled } from "./config";
export { account, friendlyError, linkError, supabase, type AccountState, type AccountStatus, type Profile } from "./account";
export { cloudSavesReady, deleteSave, getSave, listSaves, putSave, type CloudSave } from "./saves";
export {
  accountStats, addPlayTime, withActivity, forgetActivity, formatPlayTime, localStats, recentActivity, recordActivity, timeAgo,
  type Activity, type GameStats,
} from "./activity";
export * from "./avatar";
export { AVATAR_EVENT, myAvatar, myAvatarImg, myAvatarImgHtml, saveMyAvatar } from "./look";
export * from "./validation";
export { readJSON, writeJSON, removeKey } from "./storage";
export { CLOUD_DATA_EVENT, SYNC_SLOT, mergeSynced, syncDeviceData, type SyncOptions, type SyncedData, type SyncedValue } from "./deviceSync";
export {
  MESSAGE_MAX, ONLINE_MS, REACTIONS, forumShare, forumShareBody, inviteBody, inviteGame, inviteJoin, isOnline, partyBody, partyInvite, social, sortFriends, startPresence,
  type Friend, type Message, type Player, type PlayerCard, type SocialState,
} from "./social";
export {
  CHAT_PREFS_EVENT, CHAT_PREFS_KEY, chatPrefs, clearChat, setTypingShared, clearedAt, hiddenMessages, hideMessage, isFavourite, isMuted, pinnedMessage, setFavourite, setMuted, setPinned,
  type ChatPrefs,
} from "./chatPrefs";
export { showMessageBanners, type BannerOptions } from "./messageBanner";
export { appCanDiscord, discordStatus, presenceFor, setDiscordStatus, showInDiscord } from "./desktopPresence";
export { appCanNotify, appNotify, notificationText, setAppNotify, startDesktopNotifications } from "./desktopNotify";
export { PARTY_MAX, party, type PartyMember, type PartyState } from "./party";
export { showPartyBar, type PartyBarOptions } from "./partyBar";
