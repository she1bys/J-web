import type { RealtimeChannel, Session, SupabaseClient } from "@supabase/supabase-js";
import { PLATFORM, SUPABASE, accountsEnabled } from "./config";
import { readJSON, removeKey, writeJSON } from "./storage";
import { DEFAULT_AVATAR, avatarPic, type Avatar } from "./avatar";
import { cleanDisplayName, usernameProblem } from "./validation";

/** A player's public profile (the `profiles` table). */
export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar: Avatar;
  created_at: string;
}

export type AccountStatus =
  /** Supabase isn't set up for this site: everyone plays as a guest. */
  | "disabled"
  | "loading"
  | "guest"
  | "signed-in";

export interface AccountState {
  status: AccountStatus;
  email: string | null;
  userId: string | null;
  profile: Profile | null;
  /** Came back from a "reset password" email: ask for a new password. */
  recovering: boolean;
}

const PROFILE_KEY = `${PLATFORM.storagePrefix}.profile`;

let clientPromise: Promise<SupabaseClient | null> | null = null;

/** The Supabase client, loaded only when first needed (null when accounts are off). */
export function supabase(): Promise<SupabaseClient | null> {
  if (!accountsEnabled()) return Promise.resolve(null);
  clientPromise ??= import("@supabase/supabase-js")
    .then(({ createClient }) =>
      createClient(SUPABASE.url, SUPABASE.anonKey, {
        // PKCE puts "?code=" in the query string, which leaves the launcher's #/routes alone.
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
      }),
    )
    .catch(() => null);
  return clientPromise;
}

/** Error from an email link (expired or already used), read once from the address bar. */
export let linkError: string | null = null;

/** Remove "?code=…" and "?error=…" left in the address by email links, so a reload doesn't reuse them. */
function cleanAuthParams(): void {
  if (typeof location === "undefined") return;
  const url = new URL(location.href);
  const desc = url.searchParams.get("error_description");
  if (desc) linkError = /expired|invalid/i.test(desc) ? "That email link has expired or was already used. Ask for a new one." : desc;
  const keys = ["code", "error", "error_code", "error_description", "type"];
  if (!keys.some(k => url.searchParams.has(k))) return;
  for (const k of keys) url.searchParams.delete(k);
  history.replaceState(history.state, "", url.toString());
}

/** Turn Supabase's error messages into ones a player understands. */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/invalid login credentials/i.test(msg)) return "Wrong email or password";
  if (/email not confirmed/i.test(msg)) return "Confirm your email first (check your inbox)";
  if (/already registered|already been registered/i.test(msg)) return "There's already an account with that email";
  if (/rate limit|too many/i.test(msg)) return "Too many tries. Wait a minute and try again";
  if (/password should be|weak password/i.test(msg)) return "Choose a stronger password";
  if (/failed to fetch|network/i.test(msg)) return "Can't reach the server. Check your connection";
  if (/database error saving new user|duplicate key/i.test(msg)) return "That username is taken";
  return msg || "Something went wrong";
}

/**
 * The signed-in account, shared by the launcher and every game on the site (they're on the same
 * address, so one sign-in covers them all). Subscribe to hear about changes.
 */
class AccountStore {
  state: AccountState = {
    status: accountsEnabled() ? "loading" : "disabled",
    email: null,
    userId: null,
    // Shown straight away (even offline) until the real profile arrives.
    profile: readJSON<Profile | null>(PROFILE_KEY, null),
    recovering: false,
  };
  private listeners = new Set<(s: AccountState) => void>();
  private started: Promise<void> | null = null;
  /** your own profile, live: a change made on another device or tab shows here at once */
  private mine: RealtimeChannel | null = null;
  private mineFor: string | null = null;

  /** Start listening to Supabase (safe to call more than once). */
  init(): Promise<void> {
    this.started ??= this.start();
    return this.started;
  }

  private async start(): Promise<void> {
    const sb = await supabase();
    if (!sb) {
      this.set({ status: accountsEnabled() ? "guest" : "disabled", profile: null });
      return;
    }
    const { data } = await sb.auth.getSession();
    cleanAuthParams();
    await this.useSession(data.session);
    // (as well as live, coming back to the page looks again: for a database that doesn't send
    // profiles live yet, and for changes made while this page was asleep)
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && this.state.status === "signed-in") void this.refreshProfile();
      });
    }
    sb.auth.onAuthStateChange((event, session) => {
      // Supabase asks not to call it from inside this callback, so wait a tick.
      setTimeout(() => {
        if (event === "PASSWORD_RECOVERY") this.set({ recovering: true });
        void this.useSession(session);
      }, 0);
    });
  }

  private async useSession(session: Session | null): Promise<void> {
    void this.watchMine(session?.user.id ?? null);
    if (!session) {
      removeKey(PROFILE_KEY);
      this.set({ status: "guest", email: null, userId: null, profile: null });
      return;
    }
    const user = session.user;
    this.set({ status: "signed-in", email: user.email ?? null, userId: user.id });
    if (this.state.profile?.id !== user.id) this.set({ profile: null });
    await this.refreshProfile();
  }

  /** Follow your own row in `profiles` while signed in. */
  private async watchMine(id: string | null): Promise<void> {
    if (id === this.mineFor) return;
    this.mineFor = id;
    const sb = await supabase();
    const old = this.mine;
    this.mine = null;
    if (old) await sb?.removeChannel(old);
    if (!sb || !id || id !== this.mineFor) return;
    this.mine = sb
      .channel(`me:${id}:${Date.now().toString(36)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${id}` }, p => {
        const row = p.new as Profile;
        if (row.id !== this.state.userId) return;
        this.useProfile(row);
      })
      .subscribe();
  }

  private useProfile(data: Omit<Profile, "avatar"> & { avatar: unknown }): Profile {
    const profile = { ...data, avatar: { pic: avatarPic(data.avatar) } } as Profile;
    const was = this.state.profile;
    if (was && was.id === profile.id && was.display_name === profile.display_name && was.username === profile.username && was.avatar.pic === profile.avatar.pic) return was;
    writeJSON(PROFILE_KEY, profile);
    this.set({ profile });
    return profile;
  }

  async refreshProfile(): Promise<Profile | null> {
    const sb = await supabase();
    const id = this.state.userId;
    if (!sb || !id) return null;
    const { data, error } = await sb.from("profiles").select("id, username, display_name, avatar, created_at").eq("id", id).maybeSingle();
    if (error || !data) return this.state.profile;
    return this.useProfile(data as Profile);
  }

  subscribe(fn: (s: AccountState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<AccountState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  /** The name to show for the player: display name, username, or "Guest". */
  get displayName(): string {
    const p = this.state.profile;
    return p?.display_name || p?.username || "Guest";
  }

  private async client(): Promise<SupabaseClient> {
    const sb = await supabase();
    if (!sb) throw new Error("Accounts aren't set up on this site yet");
    return sb;
  }

  async usernameAvailable(username: string): Promise<boolean> {
    const sb = await this.client();
    const { data, error } = await sb.from("profiles").select("id").ilike("username", username.replace(/[%_\\]/g, c => `\\${c}`)).limit(1);
    if (error) throw new Error(friendlyError(error));
    return !data?.length;
  }

  /** Make an account. Returns whether the player must confirm their email before signing in. */
  async signUp(o: { email: string; password: string; username: string; displayName?: string; avatar?: Avatar; redirectTo: string }): Promise<{ confirmEmail: boolean }> {
    const problem = usernameProblem(o.username);
    if (problem) throw new Error(`Username: ${problem}`);
    if (!(await this.usernameAvailable(o.username))) throw new Error("That username is taken");
    const sb = await this.client();
    const { data, error } = await sb.auth.signUp({
      email: o.email.trim(),
      password: o.password,
      options: {
        emailRedirectTo: o.redirectTo,
        data: { username: o.username, display_name: cleanDisplayName(o.displayName || o.username), avatar: o.avatar ?? DEFAULT_AVATAR },
      },
    });
    if (error) throw new Error(friendlyError(error));
    // An existing, confirmed email comes back with no identities (Supabase hides that it exists).
    if (data.user && data.user.identities?.length === 0) throw new Error("There's already an account with that email");
    return { confirmEmail: !data.session };
  }

  async signIn(email: string, password: string): Promise<void> {
    const sb = await this.client();
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(friendlyError(error));
    // Signed in once your profile's here too, so "Welcome back" has your name (not "Guest").
    await this.useSession(data.session);
  }

  async signOut(): Promise<void> {
    const sb = await this.client();
    await sb.auth.signOut();
    await this.useSession(null);
  }

  async sendPasswordReset(email: string, redirectTo: string): Promise<void> {
    const sb = await this.client();
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error) throw new Error(friendlyError(error));
  }

  async updatePassword(password: string): Promise<void> {
    const sb = await this.client();
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw new Error(friendlyError(error));
    this.set({ recovering: false });
  }

  async updateProfile(patch: { display_name?: string; avatar?: Avatar }): Promise<void> {
    const sb = await this.client();
    const id = this.state.userId;
    if (!id) throw new Error("Sign in first");
    const row: Record<string, unknown> = {};
    if (patch.display_name !== undefined) row.display_name = cleanDisplayName(patch.display_name);
    if (patch.avatar) row.avatar = patch.avatar;
    const { error } = await sb.from("profiles").update(row).eq("id", id);
    if (error) throw new Error(friendlyError(error));
    await this.refreshProfile();
  }

  /** Delete the account and everything stored with it (saves, stats). Can't be undone. */
  async deleteAccount(): Promise<void> {
    const sb = await this.client();
    const { error } = await sb.rpc("delete_own_account");
    if (error) throw new Error(friendlyError(error));
    await sb.auth.signOut().catch(() => {});
    await this.useSession(null);
  }
}

export const account = new AccountStore();
