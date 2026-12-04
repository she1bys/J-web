import { GAME } from "../config/game";
import { loadSettings, saveSettings, type Settings } from "../config/settings";
import { PAD, PadReader } from "../core/gamepad";
import { ACCENT, HAIR, OUTFIT, SKIN, lookPreviewSvg, type CharacterLook, type Swatch } from "../config/character";
import { AudioEngine } from "../audio/AudioEngine";
import { MusicPlayer } from "../core/MusicPlayer";
import { addDeviceSongs, clearDeviceSongs } from "../core/songStore";
import { isIOS, isStandalone, isTouchDevice, prefersReducedMotion } from "../core/timeline";
import { readJSON, writeJSON } from "../core/storage";
import { requestPersistentStorage } from "../core/offline";
import { WORLD_FILE_ACCEPT, importWorldFile, shareOrDownload, worldToFile } from "../game/world/worldFiles";
import { Viewport } from "../core/viewport";
import { SunsetIntro } from "../cinematic/SunsetIntro";
import { Particles } from "../title/Particles";
import { PixelTrail } from "../title/PixelTrail";
import { TitleScreen } from "../title/TitleScreen";
import { Menu, button, input, text, title, type MenuItem } from "../ui/Menu";
import { MAPS, WORLD_SIZES, getMap, worldDimensions } from "../game/maps";
import { MODE_NAMES, type GameMode } from "../game/modes";
import {
  DEFAULT_RULES, createWorld, deleteWorld, getWorld, listWorlds, loadWorld, migrateLegacySaves, saveWorld, seedFromText, updateWorldMeta, type WorldMeta,
} from "../game/world/WorldStore";
import type { Game } from "../game/Game";
import type { BuiltWorld } from "../game/world/generate";
import { NetSession } from "../net/NetSession";
import { PLATFORM, account, accountsEnabled, myLook, recordActivity, saveMyLook, type AccountState } from "@joanagame/shared";
import { CloudSync, GAME_ID, isInCloud } from "./cloud";
import { PlayClock, launcherUrl } from "./platform";
import { MAX_NAME, cleanName, isRoomCode, randomRoomCode, type NetCell, type NetWorld } from "../net/protocol";

type Screen = "main" | "achievements" | "install" | "worlds" | "world" | "create" | "confirm-delete" | "settings" | "character" | "join" | "host" | "music" | "howto" | "credits" | "pause";

/** "just now", "5 min ago", "3 days ago" */
const ago = (t: number): string => {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The whole app as a small state machine:
 * title → menu → worlds (load or create) → break the name → intro movie → game ⇄ pause menu.
 */
export class App {
  private settings: Settings = loadSettings();
  private readonly audio = new AudioEngine();
  private readonly music = new MusicPlayer();
  private songPicker: HTMLInputElement;
  private worldPicker: HTMLInputElement;
  /** A short message shown on the worlds screen (import result). */
  private notice = "";
  /** Online play: the code typed on the join screen, the last connection problem, and the live session. */
  private joinCode = "";
  private onlineError = "";
  private connecting = false;
  private net: NetSession | null = null;
  private readonly touch = isTouchDevice();
  private readonly reduce = prefersReducedMotion();
  /** Joana's Games account: worlds in the cloud, play time, and your name and look in every game. */
  private readonly cloud = new CloudSync();
  private readonly clock = new PlayClock(GAME_ID);
  private acct: AccountState = account.state;
  private profileTimer = 0;

  private title: TitleScreen;
  private particles: Particles;
  private trail: PixelTrail;
  private intro: SunsetIntro;
  private viewport: Viewport;
  private titleMenu: Menu;
  private pauseMenu: Menu;

  private hintEl: HTMLElement;
  private menuEl: HTMLElement;
  private nameEl: HTMLElement;
  private playLayer: HTMLElement;
  private gameEl: HTMLElement;
  private pauseEl: HTMLElement;

  private stack: Screen[] = ["main"];
  private menuOpen = false;
  private busy = true;
  private game: Game | null = null;
  /** World picked on the worlds screen. */
  private selected: WorldMeta | null = null;
  /** The "New world" form. */
  private draft: { name: string; map: number; mode: GameMode; seed: string; glooms: boolean; size: number } = { name: "", map: 0, mode: "survival", seed: "", glooms: true, size: 0 };

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <canvas class="fx-trail" aria-hidden="true"></canvas>
      <canvas class="fx-debris" aria-hidden="true"></canvas>
      <main class="title-stage">
        <h1 class="name"></h1>
        <p class="hint off"></p>
        <nav class="menu" hidden></nav>
      </main>
      <div class="play-layer" hidden>
        <div class="game"></div>
        <div class="pause" hidden><nav class="menu"></nav></div>
      </div>`;
    const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
    this.nameEl = $(".name");
    this.hintEl = $(".hint");
    this.menuEl = $(".title-stage .menu");
    this.playLayer = $(".play-layer");
    this.gameEl = $(".game");
    this.pauseEl = $(".pause");

    this.particles = new Particles($(".fx-debris"));
    this.trail = new PixelTrail($(".fx-trail"));
    this.title = new TitleScreen(this.nameEl, $(".title-stage"), this.particles);
    this.intro = new SunsetIntro(root);
    this.viewport = new Viewport(this.playLayer);
    const click = () => this.audio.click();
    this.titleMenu = new Menu(this.menuEl, click);
    this.pauseMenu = new Menu(this.pauseEl.querySelector(".menu")!, click);

    // Hidden file picker for "Add songs from device".
    this.songPicker = document.createElement("input");
    this.songPicker.type = "file";
    this.songPicker.accept = "audio/*";
    this.songPicker.multiple = true;
    this.songPicker.hidden = true;
    root.appendChild(this.songPicker);
    this.songPicker.addEventListener("change", () => void this.addSongs());

    // Hidden file picker for "Import world".
    this.worldPicker = document.createElement("input");
    this.worldPicker.type = "file";
    this.worldPicker.accept = WORLD_FILE_ACCEPT;
    this.worldPicker.hidden = true;
    root.appendChild(this.worldPicker);
    this.worldPicker.addEventListener("change", () => void this.importWorld());

    this.applyAudioSettings();
    this.music.onChange = () => {
      if (this.stack[this.stack.length - 1] === "music") this.render(false, this.menu.focusedIndex());
    };
    void this.music.load();
    migrateLegacySaves(MAPS);
    this.bindAccount();
    this.bindGlobalEvents();
    void this.start();
  }

  private async start(): Promise<void> {
    this.title.build(GAME.title);
    this.resize();
    await this.title.assemble();
    this.busy = false;
    this.hintEl.textContent = this.touch ? "Tap to start" : "Click to start";
    this.hintEl.classList.remove("off");
    this.nameEl.classList.add("ready");
    await this.openDeepLink();
  }

  /* ---------- Joana's Games account ---------- */

  private bindAccount(): void {
    account.subscribe(s => {
      const before = this.acct;
      this.acct = s;
      const p = s.status === "signed-in" ? s.profile : null;
      if (p) {
        // Your account's name and look are used in every game.
        this.settings.playerName = p.display_name || p.username;
        this.settings.appearance = { ...p.avatar };
        saveSettings(this.settings);
      } else if (s.status === "guest" || s.status === "disabled") {
        // Guests share the look they picked in the launcher ("Dress me up").
        const look = myLook();
        if (look && JSON.stringify(look) !== JSON.stringify(this.settings.appearance)) {
          this.settings.appearance = { ...this.settings.appearance, ...look };
          saveSettings(this.settings);
        }
      }
      this.cloud.setUser(s.status === "signed-in" ? s.userId : s.status === "loading" ? this.acctUserBefore(before) : null);
      this.refreshMenu();
    });
    this.cloud.onChange = () => this.refreshMenu();
    void account.init();
  }

  /** While the account is still loading, keep whoever was signed in before. */
  private acctUserBefore(before: AccountState): string | null {
    return before.status === "signed-in" ? before.userId : null;
  }

  private get signedIn(): boolean {
    return this.acct.status === "signed-in";
  }

  /** Save a change made in this game (name or look) to the account, a moment after the last change. */
  private pushProfile(patch: { display_name?: string; avatar?: CharacterLook }): void {
    if (!this.signedIn) return;
    clearTimeout(this.profileTimer);
    this.profileTimer = window.setTimeout(() => void account.updateProfile(patch).catch(() => {}), 800);
  }

  /** Redraw the menu if it's showing something that depends on the account. */
  private refreshMenu(): void {
    if (!this.menuOpen || this.game || this.busy) return;
    const top = this.stack[this.stack.length - 1];
    if (top === "main" || top === "worlds" || top === "world") this.render(false, this.menu.focusedIndex());
  }

  private accountLine(): string {
    const s = this.acct;
    if (s.status === "disabled") return "";
    if (s.status === "signed-in") {
      const who = escapeHtml(s.profile?.display_name || s.profile?.username || "your account");
      const sync = { off: "", syncing: " · saving…", synced: " · worlds saved", offline: " · offline", error: " · couldn't sync" }[this.cloud.status];
      return `Signed in as ${who}${sync}`;
    }
    if (s.status === "guest") return `Playing as a guest<br><small>Sign in on ${PLATFORM.name} to keep worlds in the cloud</small>`;
    return "";
  }

  /** Opened from the launcher's "Continue playing" (…/games/gracia/?world=id): go straight to that world. */
  private async openDeepLink(): Promise<void> {
    const url = new URL(location.href);
    const id = url.searchParams.get("world");
    if (!id) return;
    url.searchParams.delete("world");
    history.replaceState(history.state, "", url.toString());
    // Give a signed-in player's worlds a moment to arrive from the cloud.
    await account.init();
    if (this.signedIn) await Promise.race([this.cloud.sync(), new Promise(r => setTimeout(r, 4000))]);
    const w = listWorlds().find(x => x.id === id) ?? null;
    this.openMenu();
    if (!w) return;
    this.selected = w;
    this.stack = ["main", "worlds", "world"];
    this.render();
  }

  /* ---------- Events ---------- */

  private bindGlobalEvents(): void {
    addEventListener("resize", () => this.resize());
    this.nameEl.addEventListener("click", () => this.openMenu());
    this.nameEl.addEventListener("pointerenter", e => {
      if (e.pointerType === "mouse" && !this.busy && !this.game) this.title.flip();
    });
    addEventListener("pointermove", e => {
      if (this.settings.trail && !this.game && !this.reduce) this.trail.warm(e.clientX, e.clientY);
    });
    // Any first tap or key unlocks sound (browsers require a user gesture).
    const unlock = () => {
      this.audio.unlock();
      this.music.unlock();
    };
    // iPhones may only allow audio when a tap ends, so listen to the whole tap.
    for (const ev of ["pointerdown", "touchend", "click", "keydown"]) addEventListener(ev, unlock, { capture: true });
    // iPhones can close background tabs without warning: save when leaving.
    addEventListener("pagehide", () => this.game?.pause());
    addEventListener("pointerdown", e => {
      if (this.intro.playing) {
        this.intro.skip();
        return;
      }
      if (this.settings.trail && !this.game && !this.reduce) this.trail.warm(e.clientX, e.clientY);
    });
    addEventListener("keydown", e => this.onKey(e));
    addEventListener("gamepadconnected", () => this.startMenuPad());
    // Pause and go quiet when the tab or app is hidden.
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.game?.pause();
        this.music.setPlaying(false);
      } else {
        this.music.setPlaying(true);
      }
    });
  }

  /** The connection problem (if any) and a hint when no server is set. */
  private onlineItems(): MenuItem[] {
    const items: MenuItem[] = [];
    if (this.onlineError) items.push(text(escapeHtml(this.onlineError)));
    if (!this.settings.server.trim()) items.push(text("Needs a multiplayer server:<br>see docs/MULTIPLAYER.md"));
    return items;
  }

  private onlineFields(): MenuItem[] {
    const s = this.settings;
    return [
      input("Your name", s.playerName, v => {
        s.playerName = v;
        saveSettings(s);
        const name = cleanName(v);
        if (name) this.pushProfile({ display_name: name });
      }, { placeholder: "Player", maxLength: MAX_NAME }),
      input("Server", s.server, v => {
        s.server = v.trim();
        saveSettings(s);
      }, { placeholder: "your-server.workers.dev", maxLength: 120 }),
    ];
  }

  /** Connect to the multiplayer server: host `world`, or join the code typed in (world null). */
  private async goOnline(world: WorldMeta | null): Promise<void> {
    if (this.busy || this.connecting) return;
    const s = this.settings;
    const code = world ? world.room! : this.joinCode;
    this.onlineError = "";
    if (!s.server.trim()) this.onlineError = "Add the server address first";
    else if (!isRoomCode(code)) this.onlineError = "Codes are 6 letters and numbers";
    if (this.onlineError) return this.render(false);
    this.connecting = true;
    this.render(false);
    try {
      let shared: { world: NetWorld; edits: NetCell[] } | undefined;
      if (world) {
        // Hosting: share the world and everything changed in it so far.
        const map = getMap(world.mapId);
        const dim = worldDimensions(map, world.size);
        const save = loadWorld(world.id);
        const flat = save?.edits ?? [];
        const edits: NetCell[] = [];
        for (let k = 0; k + 1 < flat.length; k += 2) {
          const i = flat[k];
          edits.push([i % dim.x, Math.floor(i / (dim.x * dim.z)), Math.floor(i / dim.x) % dim.z, flat[k + 1]]);
        }
        shared = {
          world: { mapId: world.mapId, seed: world.seed, size: world.size, mode: save?.mode ?? world.mode, sx: dim.x, sy: dim.y, sz: dim.z, time: save?.time ?? map.startTime, daySeconds: GAME.daySeconds },
          edits,
        };
      }
      const net = await NetSession.connect({ server: s.server, code, name: cleanName(s.playerName), look: s.appearance, ...shared });
      const now = Date.now();
      const meta: WorldMeta = world ?? {
        id: `net-${code}`,
        name: `Online ${code}`,
        mapId: net.world.mapId,
        mode: net.world.mode,
        seed: net.world.seed,
        size: (WORLD_SIZES.find(z => z.id === net.world.size)?.id) ?? "normal",
        created: now,
        lastPlayed: now,
      };
      this.connecting = false;
      await this.play(meta, net);
    } catch (e) {
      this.connecting = false;
      this.onlineError = e instanceof Error ? e.message : "Couldn't connect";
      this.render(false);
    }
  }

  /** Menus with a controller: d-pad or stick to move, A to choose, B to go back. */
  private padLoop = 0;
  private pausedAt = 0;
  private startMenuPad(): void {
    if (this.padLoop) return;
    const reader = new PadReader();
    let repeatAt = 0;
    let lastDir = "";
    const tick = (now: number) => {
      const pad = reader.read();
      if (!pad) {
        this.padLoop = 0;
        return;
      }
      this.padLoop = requestAnimationFrame(tick);
      if (this.game && this.pauseEl.hidden) return; // playing: the game reads the controller
      if (this.intro.playing) {
        if (pad.pressed(PAD.A) || pad.pressed(PAD.Start)) this.intro.skip();
        return;
      }
      const key = (k: string) => this.onKey(new KeyboardEvent("keydown", { key: k }));
      const dir =
        pad.held(PAD.Up) || pad.ly < -0.6 ? "ArrowUp" :
        pad.held(PAD.Down) || pad.ly > 0.6 ? "ArrowDown" :
        pad.held(PAD.Left) || pad.lx < -0.6 ? "ArrowLeft" :
        pad.held(PAD.Right) || pad.lx > 0.6 ? "ArrowRight" : "";
      if (dir && (dir !== lastDir || now >= repeatAt)) {
        repeatAt = now + (dir === lastDir ? 120 : 380);
        key(dir);
      }
      lastDir = dir;
      if (pad.pressed(PAD.A)) {
        const el = document.activeElement;
        if (el instanceof HTMLButtonElement && !el.closest("[hidden]")) el.click();
        else key("Enter");
      }
      if (pad.pressed(PAD.B)) key("Escape");
      // (The press that paused the game shouldn't also resume it.)
      if (pad.pressed(PAD.Start) && this.game && now - this.pausedAt > 400) this.resumeGame();
    };
    this.padLoop = requestAnimationFrame(tick);
  }

  private onKey(e: KeyboardEvent): void {
    if ((e.target as HTMLElement | null)?.closest?.("input")) return; // typing a world name or seed
    const inGame = !!this.game;
    if (inGame && this.pauseEl.hidden) return; // the game handles its own keys
    if (!this.menuOpen && !inGame) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.openMenu();
      }
      return;
    }
    const menu = inGame ? this.pauseMenu : this.titleMenu;
    if (menu.handleKey(e)) {
      e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      if (this.stack.length > 1) this.back();
      else if (inGame) this.resumeGame();
    }
  }

  private resize(): void {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.particles.resize(dpr);
    this.trail.resize(dpr, this.title.pixelSize);
  }

  /* ---------- Menus ---------- */

  private screens(): Record<Screen, () => MenuItem[]> {
    const s = this.settings;
    const onOff = (v: boolean) => (v ? "On" : "Off");
    const toggle = (k: keyof Settings) => () => {
      (s[k] as boolean) = !s[k];
      this.saveSettings();
    };
    const look = (d: number) => {
      s.look = ((s.look - 1 + d + 10) % 10) + 1;
      this.saveSettings();
    };
    const sfx = (d: number) => {
      s.sfxVolume = Math.max(0, Math.min(10, s.sfxVolume + d));
      this.saveSettings();
      this.audio.click();
    };
    const amb = (d: number) => {
      s.ambienceVolume = Math.max(0, Math.min(10, s.ambienceVolume + d));
      this.saveSettings();
    };
    const volume = (d: number) => {
      s.musicVolume = Math.max(0, Math.min(10, s.musicVolume + d));
      this.saveSettings();
    };
    return {
      main: () => [
        ...(this.accountLine() ? [text(this.accountLine())] : []),
        button("Play", () => this.go("worlds")),
        button("How to play", () => this.go("howto")),
        button("Settings", () => this.go("settings")),
        button("Credits", () => this.go("credits")),
        // iPhones only allow true fullscreen for sites added to the Home Screen.
        ...(this.showInstallTip ? [button("Play fullscreen", () => this.go("install"), { detail: "Add to Home Screen" })] : []),
        button(`${PLATFORM.name}`, () => location.assign(launcherUrl()), {
          detail: accountsEnabled() && !this.signedIn ? "More games · sign in" : "More games · your profile",
        }),
      ],
      achievements: () => [
        title("Achievements"),
        text(
          (this.game?.achievementList() ?? [])
            .map(a => `${a.got ? "★" : "☆"} ${escapeHtml(a.name)}<br><small>${escapeHtml(a.description)}</small>`)
            .join("<br>"),
        ),
        button("Back", () => this.back()),
      ],
      install: () => [
        title("Fullscreen"),
        text("1. Tap the Share button<br>2. Choose Add to Home Screen<br>3. Open Gracia from there"),
        text("It opens fullscreen like an app,<br>with your worlds kept."),
        button("Got it", () => {
          writeJSON(`${GAME.storagePrefix}.installTipDone`, true);
          this.stack = ["main"];
          this.render();
        }),
        button("Back", () => this.back()),
      ],
      worlds: () => {
        const worlds = listWorlds();
        const notice = this.notice;
        this.notice = "";
        return [
          title("Worlds"),
          ...(notice ? [text(escapeHtml(notice))] : []),
          button("Create new world", () => this.newWorld()),
          button("Join a friend", () => this.go("join"), { detail: "Play in a friend's world with their code" }),
          ...worlds.map(w =>
            button(w.name, () => {
              this.selected = w;
              this.go("world");
            }, { detail: `${getMap(w.mapId).name} · ${MODE_NAMES[w.mode]} · ${ago(w.lastPlayed)}${isInCloud(w) ? " · ☁" : ""}` }),
          ),
          ...(worlds.length ? [] : [text("No saved worlds yet")]),
          button("Import world", () => this.worldPicker.click(), { detail: "Open a .gracia file" }),
          button("Back", () => this.back()),
        ];
      },
      world: () => {
        const w = this.selected;
        if (!w) return [button("Back", () => this.back())];
        return [
          title(w.name),
          text(`${escapeHtml(getMap(w.mapId).name)} · ${MODE_NAMES[w.mode]}${w.size && w.size !== "normal" ? ` · ${w.size}` : ""}<br>Seed ${w.seed}` +
            (this.acct.status === "disabled" ? "" : `<br><small>${isInCloud(w) ? "Saved to your account" : this.signedIn ? "Saving to your account…" : "Saved on this device"}</small>`)),
          button("Play", () => void this.play(w)),
          button("Play online", () => this.go("host"), { detail: w.room ? `Code ${w.room}` : "Friends join with a code" }),
          button("Export world", () => {
            const file = worldToFile(w.id);
            if (file) shareOrDownload(file);
          }, { detail: "Save a copy as a file" }),
          button("Delete world", () => this.go("confirm-delete")),
          button("Back", () => this.back()),
        ];
      },
      "confirm-delete": () => [
        title("Delete world?"),
        text(`"${escapeHtml(this.selected?.name ?? "")}" and everything<br>built in it will be gone for good${this.selected && isInCloud(this.selected) ? ",<br>on every device" : ""}.`),
        button("Yes, delete it", () => {
          if (this.selected) deleteWorld(this.selected.id);
          this.selected = null;
          this.stack = ["main", "worlds"];
          this.render();
        }),
        button("No", () => this.back()),
      ],
      create: () => {
        const d = this.draft;
        const map = MAPS[d.map];
        const cycleMap = (dir: number) => {
          d.map = (d.map + dir + MAPS.length) % MAPS.length;
          this.render(false, this.menu.focusedIndex());
        };
        const cycleSize = (dir: number) => {
          d.size = (d.size + dir + WORLD_SIZES.length) % WORLD_SIZES.length;
          this.render(false, this.menu.focusedIndex());
        };
        return [
          title("New world"),
          input("Name", d.name, v => (d.name = v), { placeholder: "New world" }),
          button(`Map: ${map.name}`, () => cycleMap(1), { detail: map.description, onAdjust: cycleMap }),
          button(`Mode: ${MODE_NAMES[d.mode]}`, () => {
            d.mode = d.mode === "survival" ? "creative" : "survival";
            this.render(false, this.menu.focusedIndex());
          }, { detail: d.mode === "survival" ? "Health, hunger · gather and craft" : "Every block · fly · can't get hurt" }),
          button(`Night creatures: ${d.glooms ? "On" : "Off"}`, () => {
            d.glooms = !d.glooms;
            this.render(false, this.menu.focusedIndex());
          }, { detail: d.glooms ? "Glooms come out at night in survival" : "Peaceful nights" }),
          button(`Size: ${WORLD_SIZES[d.size].name}`, () => cycleSize(1), {
            detail: (() => {
              const dim = worldDimensions(map, WORLD_SIZES[d.size].id);
              return `${dim.x} × ${dim.z} blocks${d.size === 2 ? " · takes longer to load" : ""}`;
            })(),
            onAdjust: cycleSize,
          }),
          input("Seed", d.seed, v => (d.seed = v), { placeholder: "Random", maxLength: 24 }),
          button("Create world", () => {
            const w = createWorld({ name: d.name, mapId: map.id, mode: d.mode, seed: seedFromText(d.seed), size: WORLD_SIZES[d.size].id });
            if (!d.glooms) saveWorld(w.id, { v: 2, mode: d.mode, edits: [], rules: { ...DEFAULT_RULES, nightCreatures: false } });
            void this.play(w);
          }),
          button("Back", () => this.back()),
        ];
      },
      settings: () => [
        title("Settings"),
        button("Music", () => this.go("music")),
        button("Character", () => this.go("character")),
        button(`Sound effects: ${s.sfxVolume || "Off"}`, () => sfx(s.sfxVolume >= 10 ? -10 : 1), { onAdjust: sfx }),
        button(`Ambience: ${s.ambienceVolume || "Off"}`, () => amb(s.ambienceVolume >= 10 ? -10 : 1), { onAdjust: amb }),
        button(`Camera: ${s.camera === "first" ? "1st" : "3rd"} person`, () => {
          s.camera = s.camera === "first" ? "third" : "first";
          this.saveSettings();
        }),
        button(`Look speed: ${s.look}`, () => look(1), { onAdjust: look }),
        button(`Invert look: ${onOff(s.invertY)}`, toggle("invertY")),
        button(`Retro pixels: ${onOff(s.retro)}`, toggle("retro")),
        button(`Day and night: ${onOff(s.dayCycle)}`, toggle("dayCycle")),
        button(`Intro movie: ${onOff(s.intro)}`, toggle("intro")),
        button(`Cursor trail: ${onOff(s.trail)}`, toggle("trail")),
        button(`Show FPS: ${onOff(s.showFps)}`, toggle("showFps")),
        button(`Tips: ${onOff(s.tips)}`, toggle("tips")),
        button("Back", () => this.back()),
      ],
      character: () => {
        const a = s.appearance;
        const part = (label: string, key: keyof CharacterLook, list: Swatch[]) => {
          const n = list.length;
          const shift = (d: number) => {
            a[key] = (((a[key] + d) % n) + n) % n;
            this.saveSettings();
            if (this.signedIn) this.pushProfile({ avatar: { ...a } });
            else void saveMyLook({ ...a }).catch(() => {});
          };
          return button(`${label}: ${list[((a[key] % n) + n) % n].name}`, () => shift(1), { onAdjust: shift });
        };
        return [
          title("Character"),
          text(lookPreviewSvg(a)),
          text(`<small>Your look on ${PLATFORM.name}: the same in every game</small>`),
          part("Skin", "skin", SKIN),
          part("Hair", "hair", HAIR),
          part("Outfit", "outfit", OUTFIT),
          part("Heart", "accent", ACCENT),
          button("Back", () => this.back()),
        ];
      },
      music: () => {
        const { game, device } = this.music.count;
        const current = this.music.current;
        const items: MenuItem[] = [
          title("Music"),
          button(`Music: ${onOff(s.music)}`, toggle("music")),
          button(`Volume: ${s.musicVolume}`, () => volume(s.musicVolume >= 10 ? -10 : 1), { onAdjust: volume }),
        ];
        if (game + device === 0) {
          items.push(text("No songs yet.<br>Add some from your device."));
        } else {
          items.push(text(s.music && current ? `Now playing<br>${escapeHtml(current.title)}` : `${game + device} songs`));
          items.push(button("Next song", () => this.music.next()));
        }
        items.push(button("Add songs from device", () => this.songPicker.click(), { detail: "Stays on this device only" }));
        if (device) {
          items.push(button(`Remove my songs (${device})`, async () => {
            await clearDeviceSongs();
            await this.music.load();
          }));
        }
        items.push(button("Back", () => this.back()));
        return items;
      },
      howto: () => [
        title("How to play"),
        text(
          this.touch
            ? "Left thumb: move · push up to sprint<br>Right side: drag to look<br>Hold MINE · tap USE to build or eat<br>BAG: inventory and crafting<br>CMD: commands like /give"
            : "WASD move · Mouse look<br>Space jump · Shift sprint<br>Hold left click: mine<br>Right click: build or eat<br>E: inventory and crafting<br>T or /: commands · Q: drop<br>1-9 blocks · V camera",
        ),
        button("Back", () => this.back()),
      ],
      credits: () => [title("Credits"), text(GAME.credits.join("<br>")), button("Back", () => this.back())],
      join: () => [
        title("Join a friend"),
        ...this.onlineItems(),
        input("Code", this.joinCode, v => (this.joinCode = v.toUpperCase().replace(/[^A-Z0-9]/g, "")), { placeholder: "ABC234", maxLength: 6 }),
        ...this.onlineFields(),
        button(this.connecting ? "Connecting…" : "Join", () => void this.goOnline(null)),
        button("Back", () => this.back()),
      ],
      host: () => {
        const w = this.selected;
        if (!w) return [button("Back", () => this.back())];
        if (!w.room) {
          w.room = randomRoomCode();
          updateWorldMeta(w.id, { room: w.room });
        }
        return [
          title("Play online"),
          text(`Friends join <b>${escapeHtml(w.name)}</b> with this code:<br><span class="room-code">${w.room}</span>`),
          ...this.onlineItems(),
          ...this.onlineFields(),
          button(this.connecting ? "Connecting…" : "Start", () => void this.goOnline(w)),
          button("Back", () => this.back()),
        ];
      },
      pause: () => [
        title("Paused"),
        ...(this.net ? [text(this.net.connected
          ? `Online · code <span class="room-code">${this.net.code}</span><br>${this.net.players.length + 1} playing`
          : "Offline · lost the connection")] : []),
        button("Resume", () => this.resumeGame()),
        button("Achievements", () => this.go("achievements"), {
          detail: (() => {
            const list = this.game?.achievementList() ?? [];
            return `${list.filter(a => a.got).length} of ${list.length} earned`;
          })(),
        }),
        button("Settings", () => this.go("settings")),
        button("How to play", () => this.go("howto")),
        button("Save and quit", () => this.toMainMenu()),
      ],
    };
  }

  private get showInstallTip(): boolean {
    return isIOS() && !isStandalone() && !readJSON(`${GAME.storagePrefix}.installTipDone`, false);
  }

  private get menu(): Menu {
    return this.game ? this.pauseMenu : this.titleMenu;
  }

  private render(animate = true, focus = -1): void {
    const screen = this.stack[this.stack.length - 1];
    this.menu.render(this.screens()[screen](), { animate: animate && !this.reduce, focus });
  }

  private go(screen: Screen): void {
    this.onlineError = "";
    this.stack.push(screen);
    this.render();
  }

  private back(): void {
    if (this.stack.length > 1) this.stack.pop();
    this.render();
  }

  private saveSettings(): void {
    saveSettings(this.settings);
    this.applyAudioSettings();
    this.game?.setSettings(this.settings);
    // Redraw in place so the changed label shows, keeping keyboard focus.
    const at = this.menu.focusedIndex();
    this.render(false, at);
  }

  private applyAudioSettings(): void {
    this.audio.setVolumes(this.settings.sfxVolume / 10, this.settings.ambienceVolume / 10);
    this.music.enabled = this.settings.music;
    this.music.setVolume(this.settings.musicVolume / 10);
    this.music.setPlaying(true);
  }

  /** Save songs picked from the device, then add them to the playlist. */
  private async addSongs(): Promise<void> {
    const files = this.songPicker.files;
    if (!files?.length) return;
    const added = await addDeviceSongs(files);
    this.songPicker.value = "";
    await this.music.load();
    if (added && !this.settings.music) {
      this.settings.music = true;
      this.saveSettings();
    }
  }

  private openMenu(): void {
    if (this.menuOpen || this.busy) return;
    this.menuOpen = true;
    this.audio.click();
    // Slide the name up into place as the options appear below it.
    const before = this.nameEl.getBoundingClientRect().top;
    this.hintEl.hidden = true;
    this.menuEl.hidden = false;
    this.menuEl.parentElement?.classList.add("menu-open");
    this.stack = ["main"];
    this.render();
    const shift = before - this.nameEl.getBoundingClientRect().top;
    if (!this.reduce && shift) {
      this.nameEl.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], { duration: 320, easing: "steps(6)" });
    }
    void import("../game/Game"); // start loading the game in the background
  }

  /* ---------- Playing ---------- */

  private newWorld(): void {
    const n = listWorlds().length + 1;
    const map = this.draft.map;
    this.draft = { name: `World ${n}`, map, mode: MAPS[map].defaultMode ?? "survival", seed: "", glooms: true, size: 0 };
    this.go("create");
  }

  private async importWorld(): Promise<void> {
    const file = this.worldPicker.files?.[0];
    this.worldPicker.value = "";
    if (!file) return;
    try {
      const w = await importWorldFile(file);
      this.notice = `Imported "${w.name}"`;
    } catch (e) {
      this.notice = e instanceof Error ? e.message : "Couldn't import that file";
    }
    this.stack = ["main", "worlds"];
    this.render(false);
  }

  private async play(world: WorldMeta, net?: NetSession): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    requestPersistentStorage();
    // Ask for fullscreen landscape now, while we still have the tap.
    Viewport.requestLandscape();
    this.menuEl.hidden = true;
    const loading = import("../game/Game");
    // Build the world in the background while the animations play.
    const preparing = loading.then(m => m.prepareWorld(world, net));
    this.net = net ?? null;
    preparing.catch(() => {});
    const r = this.nameEl.getBoundingClientRect();
    await this.title.mine(r.left + r.width / 2, r.top + r.height / 2);
    if (this.settings.intro && !this.reduce) await this.intro.play();
    try {
      const { Game } = await loading;
      const note = document.createElement("p");
      note.className = "loading-note";
      note.textContent = "Building world…";
      const showNote = setTimeout(() => document.body.appendChild(note), 250);
      const built = await preparing.finally(() => {
        clearTimeout(showNote);
        note.remove();
      });
      this.startGame(Game, world, built, net);
    } catch {
      this.busy = false;
      this.menuEl.hidden = false;
      this.stack = ["main"];
      this.render();
      this.menuEl.insertAdjacentHTML("afterbegin", '<p class="menu-text">Could not load the game.<br>Please try again.</p>');
      await this.title.rebuild();
    }
  }

  private startGame(GameClass: typeof Game, world: WorldMeta, built: BuiltWorld, net?: NetSession): void {
    this.playLayer.hidden = false;
    this.viewport.setActive(true);
    this.game = new GameClass({
      container: this.gameEl,
      viewport: this.viewport,
      settings: this.settings,
      world,
      built,
      net,
      audio: this.audio,
      onPause: () => this.showPause(),
      onExitToMenu: () => void this.toMainMenu(),
    });
    this.busy = false;
    this.game.resume();
    this.clock.start(true);
    const saved = getWorld(world.id);
    recordActivity({
      game: GAME_ID,
      title: world.name,
      detail: net ? `Online · code ${net.code}` : `${getMap(world.mapId).name} · ${MODE_NAMES[world.mode]}`,
      resume: saved ? `?world=${encodeURIComponent(world.id)}` : undefined,
    });
  }

  private showPause(): void {
    this.clock.stop();
    void this.cloud.flush();
    this.stack = ["pause"];
    this.pauseEl.hidden = false;
    this.pausedAt = performance.now();
    this.render();
  }

  private resumeGame(): void {
    this.pauseEl.hidden = true;
    this.stack = ["pause"];
    this.game?.resume();
    this.clock.start();
  }

  private async toMainMenu(): Promise<void> {
    this.clock.stop();
    this.game?.dispose();
    void this.cloud.flush();
    this.game = null;
    this.net = null;
    this.pauseEl.hidden = true;
    this.playLayer.hidden = true;
    this.viewport.setActive(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    this.busy = true;
    this.stack = ["main"];
    this.menuEl.hidden = false;
    this.render();
    await this.title.rebuild();
    this.busy = false;
  }
}
