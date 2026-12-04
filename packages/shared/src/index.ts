export { PLATFORM, SUPABASE, accountsEnabled } from "./config";
export { account, friendlyError, linkError, supabase, type AccountState, type AccountStatus, type Profile } from "./account";
export { cloudSavesReady, deleteSave, getSave, listSaves, putSave, type CloudSave } from "./saves";
export {
  accountStats, addPlayTime, forgetActivity, formatPlayTime, localStats, recentActivity, recordActivity, timeAgo,
  type Activity, type GameStats,
} from "./activity";
export * from "./avatar";
export { myLook, saveMyLook } from "./look";
export * from "./validation";
export { readJSON, writeJSON, removeKey } from "./storage";
