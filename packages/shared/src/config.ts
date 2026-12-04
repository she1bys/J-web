/**
 * Platform-wide settings. Rename the platform here.
 */
export const PLATFORM = {
  name: "Joana's Games",
  /** Shown under the name on the home page. */
  tagline: "Play together, right in your browser",
  domain: "joanagame.com",
  version: "0.1.0",
  /** Prefix for everything the launcher keeps in the browser. */
  storagePrefix: "joanagame",
} as const;

/**
 * Supabase project (accounts, profiles, cloud saves). Both values are safe to publish: the
 * database is protected by row-level security (see supabase/migrations). Set them here, or as
 * VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY when building. Empty = accounts turned off
 * (everything still works as a guest, saved on the device).
 */
export const SUPABASE = {
  url: (import.meta.env?.VITE_SUPABASE_URL as string | undefined) || "",
  anonKey: (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) || "",
};

export const accountsEnabled = (): boolean => !!(SUPABASE.url && SUPABASE.anonKey);
