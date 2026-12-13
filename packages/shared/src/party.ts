import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { account, friendlyError, supabase } from "./account";
import { PLATFORM } from "./config";
import { avatarPic } from "./avatar";
import { partyBody, social } from "./social";
import { readJSON, removeKey, writeJSON } from "./storage";

/**
 * Parties: voice chat with friends, on every page of the site (the launcher and each game).
 *
 * Who's in which party is kept in the database (0007_parties.sql). The voice goes straight from
 * player to player (WebRTC, a connection between each two of them: fine for the 6 a party holds),
 * so nothing anyone says passes through a server. To find each other, the players' pages pass a
 * few small notes over the party's private Realtime channel ("party:<id>", members only):
 *
 *   hello / ping: "I'm here" (on joining, then every few seconds, with whether my mic is muted and
 *   what I'm playing); bye: "I've gone"; offer / answer / ice: setting up the connection between
 *   two pages. Of each two, the page with the smaller session id starts it, so they never both do.
 *
 * Each page is its own session: opening a game (a new page) leaves the call and joins it again a
 * moment later, from the game. Only one page of yours talks at a time: a page that joins tells the
 * others in this browser, and they step aside ("talking in another tab") until it's closed.
 */

export interface PartyMember {
  id: string;
  username: string;
  display_name: string;
  pic: number;
  /** you */
  me: boolean;
  /** on a page that has joined the call (else: still in the party, but not here right now) */
  here: boolean;
  /** their voice is reaching you (or, for you, you're in the call) */
  linked: boolean;
  speaking: boolean;
  muted: boolean;
  /** the game they're in (its id), or null in the launcher */
  playing: string | null;
}

export interface PartyState {
  /**
   * off: not signed in, or the site has no parties (0007 not run); none: not in a party; joining;
   * in: in the call; elsewhere: in the party, talking on another page of yours
   */
  status: "off" | "none" | "joining" | "in" | "elsewhere";
  id: string | null;
  members: PartyMember[];
  /** your microphone: asking for it, on, blocked, or none to be had */
  mic: "asking" | "on" | "blocked" | "none";
  muted: boolean;
  /** everyone's sound off (and your mic with it) */
  deafened: boolean;
  /** the browser won't play the party's sound until you tap or click the page */
  needsTap: boolean;
  /** the last thing that went wrong, to show */
  error: string | null;
}

/** At most this many in a party (the database says so too). */
export const PARTY_MAX = 6;
const KEY = `${PLATFORM.storagePrefix}.party`;
const PING_MS = 6000;
const GONE_MS = 20000;
/** a page that joined within this long ago (you opened a game, or reloaded) joins again by itself */
const RESUME_MS = 3 * 60_000;
const PLAYER_COLUMNS = "id, username, display_name, avatar";

/** STUN finds each player's public address. A relay (TURN) can be added with VITE_ICE_SERVERS. */
function iceServers(): RTCIceServer[] {
  const list: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
  const extra = (import.meta.env?.VITE_ICE_SERVERS as string | undefined) ?? "";
  if (extra) {
    try {
      const parsed = JSON.parse(extra) as RTCIceServer | RTCIceServer[];
      list.push(...[parsed].flat());
    } catch {
      console.warn("VITE_ICE_SERVERS isn't JSON: left out");
    }
  }
  return list;
}

const missing = (e: { code?: string; message?: string } | null): boolean =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|could not find the (table|function)/i.test(e.message ?? ""));

interface Note {
  t: "hello" | "ping" | "bye" | "offer" | "answer" | "ice";
  from: string;
  user: string;
  to?: string;
  sdp?: RTCSessionDescriptionInit;
  cand?: RTCIceCandidateInit | null;
  muted?: boolean;
  playing?: string | null;
}

interface Peer {
  session: string;
  user: string;
  pc: RTCPeerConnection | null;
  audio: HTMLAudioElement;
  level: (() => number) | null;
  lastSeen: number;
  muted: boolean;
  playing: string | null;
  linked: boolean;
  speaking: boolean;
  quietSince: number;
  queue: RTCIceCandidateInit[];
}

interface Profile { id: string; username: string; display_name: string | null; avatar: unknown }

const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

class PartyStore {
  state: PartyState = { status: "off", id: null, members: [], mic: "asking", muted: false, deafened: false, needsTap: false, error: null };
  private listeners = new Set<(s: PartyState) => void>();
  private started = false;
  private me: string | null = null;
  private playing: string | null = null;
  /** this page's id in the call */
  private session = newId();
  private sb: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private roster: RealtimeChannel | null = null;
  private profiles = new Map<string, Profile>();
  private memberIds: string[] = [];
  private peers = new Map<string, Peer>();
  private mic: MediaStream | null = null;
  private micLevel: (() => number) | null = null;
  private meSpeaking = false;
  private meQuiet = 0;
  private ctx: AudioContext | null = null;
  private timers: number[] = [];
  private tabs: BroadcastChannel | null = null;
  private joinedAt = 0;

  subscribe(fn: (s: PartyState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<PartyState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  /**
   * Once a page: follow the account, and join the party again if this browser was in its call a
   * moment ago (you opened a game, or came back to the launcher). `playing`: this page's game.
   */
  start(playing: string | null = null): void {
    if (this.started || typeof window === "undefined") return;
    this.started = true;
    this.playing = playing;
    if (typeof BroadcastChannel !== "undefined") {
      this.tabs = new BroadcastChannel(`${PLATFORM.storagePrefix}:party`);
      this.tabs.onmessage = e => this.fromTab(e.data as { t: string; session: string; id?: string });
    }
    account.subscribe(s => {
      const me = s.status === "signed-in" ? s.userId : null;
      if (me === this.me) return;
      this.me = me;
      if (!me) {
        void this.hangUp();
        this.set({ status: "off", id: null, members: [], error: null });
      } else void this.resume();
    });
    window.addEventListener("pagehide", () => {
      if (this.state.status !== "in") return;
      this.note({ t: "bye" });
      // (a page of this browser that stepped aside can take the call back)
      this.tabs?.postMessage({ t: "released", session: this.session, id: this.state.id });
      this.remember();
    });
    // (the browser only plays sound after you've touched the page)
    const unlock = () => {
      void this.ctx?.resume();
      if (!this.state.needsTap) return;
      for (const p of this.peers.values()) void p.audio.play().catch(() => {});
      this.set({ needsTap: false });
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
  }

  private async client(): Promise<{ sb: SupabaseClient; me: string }> {
    const sb = await supabase();
    const me = account.state.userId;
    if (!sb || !me || account.state.status !== "signed-in") throw new Error("Sign in to start a party");
    return { sb, me };
  }

  private remember(): void {
    if (this.state.id) writeJSON(KEY, { id: this.state.id, at: Date.now() });
  }

  /** On a new page: which party you're in, and whether to join its call again straight away. */
  private async resume(): Promise<void> {
    let sb: SupabaseClient, me: string;
    try {
      ({ sb, me } = await this.client());
    } catch {
      return;
    }
    const { data, error } = await sb.from("party_members").select("party_id").eq("user_id", me).maybeSingle();
    if (me !== this.me) return;
    if (missing(error)) return this.set({ status: "off" });
    if (error) return this.set({ status: "none" });
    const id = (data as { party_id: string } | null)?.party_id ?? null;
    if (!id) {
      removeKey(KEY);
      return this.set({ status: "none", id: null, members: [] });
    }
    const last = readJSON<{ id?: string; at?: number }>(KEY, {});
    if (last.id === id && Date.now() - (last.at ?? 0) < RESUME_MS) {
      await this.connect(id);
    } else {
      // You left the site a while ago without leaving the party: you're out of it now.
      await sb.rpc("leave_party").then(() => {}, () => {});
      removeKey(KEY);
      this.set({ status: "none", id: null, members: [] });
    }
  }

  /** Start a party (leaving the one you're in), and join its call. */
  async create(): Promise<string> {
    const { sb } = await this.client();
    const { data, error } = await sb.rpc("create_party");
    if (error) throw new Error(missing(error) ? "Parties aren't set up on this site yet" : friendlyError(error));
    await this.connect(data as string);
    return data as string;
  }

  /** Join a friend's party (leaving the one you're in). */
  async join(id: string): Promise<void> {
    if (this.state.id === id && (this.state.status === "in" || this.state.status === "joining")) return;
    const { sb } = await this.client();
    const { error } = await sb.rpc("join_party", { p_party: id });
    if (error) throw new Error(missing(error) ? "Parties aren't set up on this site yet" : friendlyError(error));
    await this.connect(id);
  }

  /** Invite a friend: a party card in your chat with them (starting a party first if need be). */
  async invite(friend: string): Promise<void> {
    const id = this.state.id ?? (await this.create());
    await social.send(friend, partyBody(id));
  }

  /** Leave the party (and its call). */
  async leave(): Promise<void> {
    const id = this.state.id;
    if (this.state.status === "in") this.note({ t: "bye" });
    await this.hangUp();
    removeKey(KEY);
    this.tabs?.postMessage({ t: "left", session: this.session, id });
    this.set({ status: "none", id: null, members: [], error: null, needsTap: false });
    const { sb } = await this.client();
    await sb.rpc("leave_party");
  }

  /** Talk on this page, when another page of yours has the call. */
  async talkHere(): Promise<void> {
    if (this.state.id) await this.connect(this.state.id);
  }

  /** Your mic off or on (on again also brings everyone's sound back, if you'd turned it off). */
  setMuted(muted: boolean): void {
    this.set({ muted, deafened: muted && this.state.deafened });
    this.applySound();
  }

  /** Everyone's sound off, and your mic with it (on again: both back as they were). */
  setDeafened(deafened: boolean): void {
    this.set({ deafened });
    this.applySound();
  }

  private applySound(): void {
    const quiet = this.state.muted || this.state.deafened;
    for (const t of this.mic?.getAudioTracks() ?? []) t.enabled = !quiet;
    for (const p of this.peers.values()) p.audio.muted = this.state.deafened;
    this.note({ t: "ping" });
    this.draw();
  }

  /** Who's in a party (for an invite card): its members' ids, or null if it has ended. */
  async peek(id: string): Promise<string[] | null> {
    const { sb } = await this.client();
    const { data, error } = await sb.from("party_members").select("user_id").eq("party_id", id);
    if (error) throw new Error(friendlyError(error));
    const ids = (data ?? []).map(r => (r as { user_id: string }).user_id);
    return ids.length ? ids : null;
  }

  // ——— joining the call ———

  private async connect(id: string): Promise<void> {
    await this.hangUp();
    const { sb, me } = await this.client();
    this.sb = sb;
    this.joinedAt = Date.now();
    this.set({ status: "joining", id, error: null });
    this.tabs?.postMessage({ t: "taken", session: this.session, id });
    this.remember();
    await this.loadRoster(id);
    // live: who joins and leaves the party
    this.roster = sb
      .channel(`party-roster:${id}:${this.session}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "party_members", filter: `party_id=eq.${id}` }, () => void this.loadRoster(id))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "party_members" }, p => {
        const old = p.old as { party_id?: string; user_id?: string };
        if (old.party_id && old.party_id !== id) return;
        if (old.user_id === me && this.state.id === id && Date.now() - this.joinedAt > 3000) {
          // (taken out on another device)
          void this.hangUp().then(() => this.set({ status: "none", id: null, members: [] }));
          return;
        }
        void this.loadRoster(id);
      })
      .subscribe();
    await this.openMic();
    if (this.state.id !== id) return;
    this.channel = sb
      .channel(`party:${id}`, { config: { private: true, broadcast: { self: false } } })
      .on("broadcast", { event: "note" }, ({ payload }) => void this.onNote(payload as Note))
      .subscribe(status => {
        if (status === "SUBSCRIBED") {
          this.set({ status: "in" });
          this.note({ t: "hello" });
          this.draw();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          this.set({ error: "Couldn't reach the party's voice. Trying again…" });
        }
      });
    this.timers.push(
      window.setInterval(() => {
        this.note({ t: "ping" });
        this.remember();
        const now = Date.now();
        for (const p of [...this.peers.values()]) if (now - p.lastSeen > GONE_MS) this.drop(p.session);
      }, PING_MS),
      window.setInterval(() => this.listen(), 120),
    );
  }

  private async loadRoster(id: string): Promise<void> {
    const sb = this.sb;
    if (!sb) return;
    const { data } = await sb.from("party_members").select("user_id, joined_at").eq("party_id", id).order("joined_at");
    if (this.state.id !== id) return;
    this.memberIds = (data ?? []).map(r => (r as { user_id: string }).user_id);
    const unknown = this.memberIds.filter(u => !this.profiles.has(u));
    if (unknown.length) {
      const { data: ps } = await sb.from("profiles").select(PLAYER_COLUMNS).in("id", unknown);
      for (const p of (ps ?? []) as Profile[]) this.profiles.set(p.id, p);
    }
    this.draw();
  }

  /** The members, as the bar shows them. */
  private draw(): void {
    const me = this.me;
    const byUser = new Map<string, Peer>();
    for (const p of this.peers.values()) if (!byUser.has(p.user) || p.linked) byUser.set(p.user, p);
    const ids = [...new Set([...this.memberIds, ...byUser.keys(), ...(me ? [me] : [])])];
    const members = ids.flatMap((id): PartyMember[] => {
      const prof = this.profiles.get(id);
      if (!prof) return [];
      const mine = id === me;
      const peer = byUser.get(id);
      return [{
        id, username: prof.username, display_name: prof.display_name || prof.username, pic: avatarPic(prof.avatar), me: mine,
        here: mine ? this.state.status === "in" : !!peer,
        linked: mine ? this.state.status === "in" : !!peer?.linked,
        speaking: mine ? this.meSpeaking : !!peer?.speaking,
        muted: mine ? this.state.muted || this.state.deafened || this.state.mic !== "on" : !!peer?.muted,
        playing: mine ? this.playing : peer?.playing ?? null,
      }];
    });
    // you first, then in the order they joined
    members.sort((a, b) => Number(b.me) - Number(a.me));
    this.set({ members });
  }

  private async openMic(): Promise<void> {
    if (this.mic) return;
    if (!navigator.mediaDevices?.getUserMedia) return this.set({ mic: "none" });
    this.set({ mic: "asking" });
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      for (const t of this.mic.getAudioTracks()) t.enabled = !this.state.muted && !this.state.deafened;
      this.micLevel = this.meter(this.mic);
      this.set({ mic: "on" });
    } catch (e) {
      const name = (e as { name?: string }).name;
      this.set({ mic: name === "NotFoundError" ? "none" : "blocked" });
    }
  }

  /** How loud a stream is, from 0, as a function to call now and then. */
  private meter(stream: MediaStream): (() => number) | null {
    try {
      this.ctx ??= new AudioContext();
      void this.ctx.resume().catch(() => {});
      const an = this.ctx.createAnalyser();
      an.fftSize = 512;
      this.ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      return () => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        return Math.sqrt(sum / buf.length);
      };
    } catch {
      return null;
    }
  }

  /** Who's speaking now (a little hold, so a ring doesn't flicker between words). */
  private listen(): void {
    const now = Date.now();
    let changed = false;
    const loud = (level: (() => number) | null) => !!level && level() > 0.018;
    const meNow = loud(this.micLevel) && !this.state.muted && !this.state.deafened && this.state.mic === "on";
    if (meNow) this.meQuiet = now;
    const me = meNow || now - this.meQuiet < 350;
    if (me !== this.meSpeaking) { this.meSpeaking = me; changed = true; }
    for (const p of this.peers.values()) {
      const on = loud(p.level) && !p.muted;
      if (on) p.quietSince = now;
      const speaking = on || now - p.quietSince < 350;
      if (speaking !== p.speaking) { p.speaking = speaking; changed = true; }
    }
    if (changed) this.draw();
  }

  private note(n: Omit<Note, "from" | "user">): void {
    if (!this.channel || !this.me) return;
    const full: Note = { ...n, from: this.session, user: this.me, muted: this.state.muted || this.state.deafened || this.state.mic !== "on", playing: this.playing };
    void this.channel.send({ type: "broadcast", event: "note", payload: full });
  }

  private async onNote(n: Note): Promise<void> {
    if (!n || n.from === this.session || (n.to && n.to !== this.session)) return;
    if (n.user === this.me) return; // (another page of yours: it steps aside by itself)
    if (n.t === "bye") return this.drop(n.from);
    let p = this.peers.get(n.from);
    if (!p) {
      p = this.addPeer(n.from, n.user);
      if (!this.profiles.has(n.user)) void this.loadRoster(this.state.id ?? "");
      // a new page in the party: say hello back, and of each two, the smaller session calls
      if (n.t === "hello" || n.t === "ping") {
        this.note({ t: "ping", to: n.from });
        if (this.session < n.from) void this.call(p);
      }
    } else if (n.t === "hello") {
      // (they reloaded under the same id: start again)
      this.note({ t: "ping", to: n.from });
      if (this.session < n.from) void this.call(p);
    }
    p.lastSeen = Date.now();
    if (n.muted !== undefined) p.muted = n.muted;
    if (n.playing !== undefined) p.playing = n.playing ?? null;
    if (n.t === "offer" && n.sdp) await this.answer(p, n.sdp);
    else if (n.t === "answer" && n.sdp && p.pc) await p.pc.setRemoteDescription(n.sdp).then(() => this.flush(p!)).catch(() => {});
    else if (n.t === "ice" && n.cand) {
      if (p.pc?.remoteDescription) await p.pc.addIceCandidate(n.cand).catch(() => {});
      else p.queue.push(n.cand);
    }
    this.draw();
  }

  private addPeer(session: string, user: string): Peer {
    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = this.state.deafened;
    const p: Peer = { session, user, pc: null, audio, level: null, lastSeen: Date.now(), muted: false, playing: null, linked: false, speaking: false, quietSince: 0, queue: [] };
    this.peers.set(session, p);
    return p;
  }

  private makePc(p: Peer): RTCPeerConnection {
    p.pc?.close();
    p.queue = [];
    p.linked = false;
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    pc.onicecandidate = e => this.note({ t: "ice", to: p.session, cand: e.candidate?.toJSON() ?? null });
    pc.ontrack = e => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      p.audio.srcObject = stream;
      p.level = this.meter(stream);
      void p.audio.play().catch(() => this.set({ needsTap: true }));
    };
    pc.onconnectionstatechange = () => {
      if (p.pc !== pc) return;
      p.linked = pc.connectionState === "connected";
      // (a connection that fails is tried again by the one who started it)
      if (pc.connectionState === "failed" && this.session < p.session) window.setTimeout(() => { if (p.pc === pc) void this.call(p); }, 1500);
      this.draw();
    };
    p.pc = pc;
    return pc;
  }

  private async call(p: Peer): Promise<void> {
    const pc = this.makePc(p);
    const tr = pc.addTransceiver("audio", { direction: "sendrecv" });
    const track = this.mic?.getAudioTracks()[0];
    if (track) await tr.sender.replaceTrack(track);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.note({ t: "offer", to: p.session, sdp: pc.localDescription?.toJSON() ?? offer });
  }

  private async answer(p: Peer, sdp: RTCSessionDescriptionInit): Promise<void> {
    const pc = this.makePc(p);
    await pc.setRemoteDescription(sdp);
    const tr = pc.getTransceivers()[0];
    if (tr) {
      tr.direction = "sendrecv";
      const track = this.mic?.getAudioTracks()[0];
      if (track) await tr.sender.replaceTrack(track);
    }
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.note({ t: "answer", to: p.session, sdp: pc.localDescription?.toJSON() ?? answer });
    this.flush(p);
  }

  private flush(p: Peer): void {
    const q = p.queue;
    p.queue = [];
    for (const c of q) void p.pc?.addIceCandidate(c).catch(() => {});
  }

  private drop(session: string): void {
    const p = this.peers.get(session);
    if (!p) return;
    p.pc?.close();
    p.audio.srcObject = null;
    this.peers.delete(session);
    this.draw();
  }

  /** Out of the call on this page (still in the party). */
  private async hangUp(): Promise<void> {
    for (const t of this.timers) window.clearInterval(t);
    this.timers = [];
    for (const s of [...this.peers.keys()]) this.drop(s);
    for (const t of this.mic?.getTracks() ?? []) t.stop();
    this.mic = null;
    this.micLevel = null;
    this.meSpeaking = false;
    const chs = [this.channel, this.roster];
    this.channel = this.roster = null;
    for (const ch of chs) if (ch) await this.sb?.removeChannel(ch);
  }

  /** Another page of yours in this browser. */
  private fromTab(m: { t: string; session: string; id?: string }): void {
    if (!m || m.session === this.session) return;
    if (m.t === "taken" && (this.state.status === "in" || this.state.status === "joining")) {
      // it talks now; this page steps aside
      void this.hangUp().then(() => this.set({ status: "elsewhere", needsTap: false }));
    } else if (m.t === "released" && this.state.status === "elsewhere" && m.id === this.state.id) {
      // the page that was talking has closed: this one takes the call back
      window.setTimeout(() => { if (this.state.status === "elsewhere") void this.connect(m.id!); }, 600);
    } else if (m.t === "left" && this.state.id && m.id === this.state.id) {
      void this.hangUp().then(() => this.set({ status: "none", id: null, members: [] }));
    }
  }
}

export const party = new PartyStore();
