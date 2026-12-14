import { GAME } from "../config/game";
import * as THREE from "three";
import type { Settings, CameraMode } from "../config/settings";
import type { AudioEngine } from "../audio/AudioEngine";
import { Ambience } from "../audio/Ambience";
import { createRng, type Rng } from "../core/random";
import type { Viewport } from "../core/viewport";
import { isTouchDevice } from "../core/timeline";
import { AdaptiveQuality } from "../core/quality";
import { getMap, type MapDefinition, type Vec3 } from "./maps";
import { MODE_NAMES, MODE_RULES, type GameMode, type ModeRules } from "./modes";
import { World } from "./world/World";
import { Block, blockDef, facingToward } from "./world/blocks";
import { Lighting, brightness } from "./world/Lighting";
import { ChunkRenderer } from "./world/ChunkRenderer";
import { raycast, type RayHit } from "./world/raycast";
import {
  DEFAULT_RULES, loadWorld, saveWorld, updateWorldMeta,
  type WorldMeta, type WorldRules,
} from "./world/WorldStore";
import { paintAtlas, tileAverage } from "./textures/atlas";
import { Player } from "./player/Player";
import { CameraRig } from "./player/CameraRig";
import { Character } from "./player/Character";
import { HeldItem } from "./player/HeldItem";
import { Sky } from "./effects/Sky";
import { Clouds } from "./effects/Clouds";
import { Debris } from "./effects/Debris";
import { BlockSelection } from "./effects/BlockSelection";
import { ItemEntities } from "./entities/ItemEntities";
import { Creatures, FAVOURITE_FOOD, creatureDrops, type Creature, type CreatureKind } from "./entities/Creatures";
import { Weather } from "./effects/Weather";
import { Inventory, type ItemStack } from "./items/Inventory";
import { itemDef } from "./items/items";
import type { Station } from "./items/recipes";
import { oakTree, pineTree } from "./maps/shared/structures";
import { blockDrops, miningInfo } from "./items/drops";
import { Vitals } from "./survival/Vitals";
import { ACHIEVEMENTS, Achievements } from "./progress/Achievements";
import { TIER_NAME, TROPHY_POINTS, earnTrophy, startTrophySync, trophyDef } from "@joanagame/shared/trophies";
import { CREATIVE_TIPS, SURVIVAL_TIPS } from "./progress/Tips";
import { createCommands } from "./commands/builtin";
import type { CommandContext } from "./commands/types";
import type { CommandRegistry } from "./commands/registry";
import { Hud } from "./hud/Hud";
import { Fluids } from "./world/Fluids";
import type { BuiltWorld } from "./world/generate";
import type { NetSession } from "../net/NetSession";
import type { NetCell } from "../net/protocol";
import { RemotePlayers } from "./entities/RemotePlayers";
export { prepareWorld } from "./world/prepareWorld";
import { lookColors } from "../config/character";
import { FallingBlocks } from "./entities/FallingBlocks";
import { InventoryScreen } from "./hud/InventoryScreen";
import { CommandBar } from "./hud/CommandBar";
import { DeathScreen } from "./hud/DeathScreen";
import { emptyInput, type InputActions } from "./input/InputState";
import { KeyboardMouse } from "./input/KeyboardMouse";
import { TouchControls } from "./input/TouchControls";
import { GamepadControls } from "./input/GamepadControls";

/** One in-game day, in seconds. */
const DAY_SECONDS = GAME.daySeconds;
const REACH = 5;

export interface GameOptions {
  /** The element the game draws into (the play layer). */
  container: HTMLElement;
  viewport: Viewport;
  settings: Settings;
  /** The saved world to play. */
  world: WorldMeta;
  /** Its blocks, already generated and lit (see prepareWorld). */
  built: BuiltWorld;
  /** Playing online: the connection to the shared world. */
  net?: NetSession;
  audio: AudioEngine;
  /** The player asked to pause (button, Esc, or the mouse was released). */
  onPause: () => void;
  /** "Main menu" from the death screen. */
  onExitToMenu: () => void;
}

/**
 * A playable world: owns the blocks, rendering, player, inventory, survival stats,
 * dropped items, commands, controls and HUD, and runs the frame loop while not paused.
 */
export class Game {
  private readonly opts: GameOptions;
  private readonly meta: WorldMeta;
  private readonly map: MapDefinition;
  private readonly touch = isTouchDevice();
  private readonly rng: Rng;
  private settings: Settings;
  private camMode: CameraMode;
  private mode: GameMode;
  private rules: WorldRules;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(75, 1, 0.05, 260);
  private canvas: HTMLCanvasElement;
  private texture: THREE.CanvasTexture;
  private atlas: HTMLCanvasElement;

  private world: World;
  private chunks: ChunkRenderer;
  private player: Player;
  private rig: CameraRig;
  private character: Character;
  private held: HeldItem;
  private sky: Sky;
  private clouds: Clouds;
  private debris: Debris;
  private selection: BlockSelection;
  private items: ItemEntities;
  private fluids: Fluids;
  private remote: RemotePlayers | null = null;
  /** True while applying someone else's changes (so they aren't sent back). */
  private applyingRemote = false;
  private pad: GamepadControls;
  private falling: FallingBlocks;
  private flowTimer = 0;
  private creatures: Creatures;
  private weather: Weather;
  private attackCooldown = 0;

  private inventory = new Inventory();
  private vitals = new Vitals();
  private commands: CommandRegistry = createCommands();

  private hud: Hud;
  private invScreen: InventoryScreen;
  private cmdBar: CommandBar;
  private death: DeathScreen;
  private input = emptyInput();
  private kbm: KeyboardMouse | null = null;
  private touchControls: TouchControls | null = null;

  private spawn: Vec3 & { yaw: number };
  private time: number;
  private slot = 0;
  private target: RayHit | null = null;
  private mineKey = "";
  private mineProgress = 0;
  private mineCooldown = 0;
  private hitTimer = 0;
  private saveTimer = 0;
  private dirty = false;
  private paused = true;
  private disposed = false;
  private lastT = 0;
  private colors = new Map<number, [number, number, number]>();
  private quality = new AdaptiveQuality();
  private ambience: Ambience;
  private lighting: Lighting;
  /** Chest contents, keyed by block index. */
  private chests = new Map<number, Inventory>();
  /** Crops and saplings that are still growing (block indices). */
  private growing = new Set<number>();
  private growTimer = 0;
  private progress: Achievements;
  private tipStep = 0;
  private tipTimer = 0;
  private lastPos = new THREE.Vector3();
  /** The chest shown in the inventory screen, if one is open. */
  private openChestInv: Inventory | null = null;
  private unsubscribers: (() => void)[] = [];

  constructor(opts: GameOptions) {
    this.opts = opts;
    this.meta = opts.world;
    this.map = getMap(this.meta.mapId);
    this.settings = { ...opts.settings, appearance: { ...opts.settings.appearance } };
    this.camMode = this.settings.camera;
    this.rng = createRng(this.meta.seed ^ 0x5bd1e995);

    // World: generated from the seed with the player's changes applied and lit (in a worker).
    const built = opts.built;
    const size = { x: built.sx, y: built.sy, z: built.sz };
    this.world = new World(built.sx, built.sy, built.sz, built);
    const save = loadWorld(this.meta.id);
    if (save) this.world.applyEdits(save.edits); // (already applied; this records them as edits)
    this.world.recording = true;
    this.spawn = save?.spawn ? { ...save.spawn, yaw: built.spawn.yaw } : built.spawn;
    this.time = opts.net?.time ?? save?.time ?? this.map.startTime;
    this.mode = opts.net?.world.mode ?? save?.mode ?? this.meta.mode;
    this.rules = { ...DEFAULT_RULES, ...save?.rules };
    if (save?.inventory) this.inventory.load(save.inventory);
    else if (this.mode === "creative") this.map.hotbar.forEach((id, i) => this.inventory.set(i, { id, count: 1 }));
    if (save?.vitals) Object.assign(this.vitals, save.vitals);
    this.slot = save?.selectedSlot ?? 0;
    for (const [k, data] of Object.entries(save?.chests ?? {})) {
      const inv = new Inventory(27);
      inv.load(data);
      this.chests.set(Number(k), inv);
    }
    this.progress = new Achievements(
      a => {
        earnTrophy("gracia", a.id, { popup: false }); // the game's own notice, below
        const tier = trophyDef("gracia", a.id)?.tier;
        this.hud?.achievement(a.name, a.description, tier ? `${TIER_NAME[tier]} trophy · +${TROPHY_POINTS[tier]}` : undefined);
        this.opts.audio.play("craft");
        this.dirty = true;
      },
      save?.progress,
      a => !a.survival || this.mode === "survival",
    );
    this.tipStep = save?.progress?.tip ?? 0;
    // achievements earned in this world before they were trophies count as trophies too
    startTrophySync();
    for (const id of this.progress.got) earnTrophy("gracia", id, { popup: false });
    // Light the world, and find anything still growing.
    this.lighting = new Lighting(this.world);
    const { data } = this.world;
    for (let i = 0; i < data.length; i++) if (data[i] === Block.Wheat || data[i] === Block.Sapling) this.growing.add(i);

    // Rendering
    this.canvas = document.createElement("canvas");
    this.canvas.className = "g-view";
    opts.container.appendChild(this.canvas);
    // Smooth edges unless the chunky retro look is on (chosen when the world is opened).
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.settings.retro, powerPreference: "high-performance" });
    this.atlas = paintAtlas();
    this.texture = new THREE.CanvasTexture(this.atlas);
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;

    this.chunks = new ChunkRenderer(this.world, this.texture, this.scene);
    // Draw as far as the fog lets you see; build what's around the player now, the rest as it comes into view.
    this.chunks.viewDistance = this.map.fog[1] + 8;
    const start = save?.player ?? this.spawn;
    this.chunks.buildAround(start.x, start.z, 40);
    this.sky = new Sky(this.scene, this.map.sky, this.map.fog);
    this.clouds = new Clouds(this.scene, size.x, size.z, size.y + 2, this.meta.seed);
    this.debris = new Debris(this.scene, this.world);
    this.selection = new BlockSelection(this.scene, this.texture);
    this.items = new ItemEntities(this.scene, this.world, this.texture);
    this.fluids = new Fluids(this.world);
    this.falling = new FallingBlocks(this.scene, this.world, this.texture);
    this.creatures = new Creatures(this.scene);
    this.weather = new Weather(this.scene, opts.audio, this.map.weather, createRng(this.meta.seed + 99));
    this.scene.add(this.camera); // so the held item (a child of the camera) renders
    this.ambience = new Ambience(opts.audio, this.map.ambience);
    this.held = new HeldItem(this.camera, this.texture);
    this.character = new Character(this.settings.appearance);
    this.applyLook();

    // Player
    this.player = new Player(this.world);
    const sp = save?.player;
    this.player.pos.set(sp?.x ?? this.spawn.x, sp?.y ?? this.spawn.y, sp?.z ?? this.spawn.z);
    this.player.yaw = sp?.yaw ?? this.spawn.yaw;
    this.player.pitch = sp?.pitch ?? 0.12;
    this.player.flying = !!sp?.flying && this.rulesNow.flight;
    if (this.player.collides()) this.respawnAt(this.spawn);
    this.player.resetFall();
    this.rig = new CameraRig(this.camera, this.world);
    this.scene.add(this.character.root);

    // Controls and screens
    const actions: InputActions = {
      use: () => this.use(),
      toggleCamera: () => {
        this.camMode = this.camMode === "first" ? "third" : "first";
      },
      toggleFly: () => this.setFlying(!this.player.flying),
      selectSlot: n => this.select(n),
      cycleSlot: d => this.select(this.slot + d),
      pause: () => this.pause(),
      openInventory: () => this.openInventory(),
      openCommands: prefill => this.openCommands(prefill),
      dropItem: all => this.dropHeld(all),
    };
    this.hud = new Hud(opts.container, this.touch, () => this.pause(), n => this.select(n));
    if (this.touch) {
      this.touchControls = new TouchControls(opts.container, this.canvas, this.input, actions, opts.viewport, this.rulesNow.flight);
    } else {
      this.kbm = new KeyboardMouse(this.canvas, this.input, actions, locked => {
        this.hud.showHint(!locked && !this.paused && !this.uiOpen);
        // Losing the mouse while playing (Esc, alt-tab) pauses; opening a screen doesn't.
        if (!locked && !this.paused && !this.uiOpen) this.pause();
      });
    }
    this.pad = new GamepadControls(this.input, actions, {
      uiOpen: () => this.uiOpen && !this.death.isOpen,
      closeUi: () => (this.invScreen.isOpen ? this.invScreen.close() : this.cmdBar.close()),
      dead: () => this.death.isOpen,
      respawn: () => this.respawn(),
      onConnect: () => {
        this.hud.showHint(false);
        this.hud.toast("Controller connected · Start for menu", 3500);
      },
    });
    this.invScreen = new InventoryScreen(
      opts.container,
      this.inventory,
      () => this.closeUi(),
      stack => this.throwStack(stack),
      kind => opts.audio.play(kind),
      id => this.progress.crafted(id),
    );
    this.cmdBar = new CommandBar(
      opts.container,
      line => this.runCommand(line),
      line => this.commands.complete(line, this.commandContext),
      () => this.closeUi(),
    );
    this.death = new DeathScreen(opts.container, () => this.respawn(), () => opts.onExitToMenu());
    if (opts.net) this.goOnline(opts.net);

    this.unsubscribers.push(this.inventory.onChange(() => this.refreshHotbar()));
    this.hud.onTipDismiss(() => {
      this.tipStep = 99;
      this.hud.setTip(null);
      this.dirty = true;
    });
    this.lastPos.copy(this.player.pos);
    this.hud.setFpsVisible(this.settings.showFps);
    this.applyMode();
    this.select(this.slot);

    this.unsubscribers.push(opts.viewport.onChange(this.resize));
    addEventListener("resize", this.resize);
    this.resize();
    if (!save) this.cmdBar.log(`${this.meta.name}: ${MODE_NAMES[this.mode]} mode. Type /help for commands.`, "info");
  }

  private get rulesNow(): ModeRules {
    return MODE_RULES[this.mode];
  }

  private get uiOpen(): boolean {
    return this.invScreen.isOpen || this.cmdBar.isOpen || this.death.isOpen;
  }

  /* ---------- Lifecycle ---------- */

  resume(): void {
    if (!this.paused || this.disposed) return;
    this.paused = false;
    this.setControlsEnabled(!this.uiOpen);
    if (this.kbm && !this.uiOpen) {
      this.hud.showHint(true);
      this.kbm.requestLock();
    }
    if (this.touchControls) {
      this.hud.showHint(true);
      setTimeout(() => this.hud.showHint(false), 4500);
    }
    this.ambience.setActive(true);
    this.updateTip();
    this.lastT = performance.now();
    requestAnimationFrame(this.frame);
  }

  /** Stop the loop. `notify` false is used for cutscenes (no pause menu). */
  pause(notify = true): void {
    if (this.paused) return;
    this.paused = true;
    if (this.invScreen.isOpen) this.invScreen.close();
    if (this.cmdBar.isOpen) this.cmdBar.close();
    this.setControlsEnabled(false);
    this.kbm?.releaseLock();
    this.hud.showHint(false);
    this.ambience.setActive(false);
    this.opts.audio.setUnderwater(false);
    this.save();
    if (notify) this.opts.onPause();
  }

  /** Match the first-person hand to the character's colours. */
  private applyLook(): void {
    const c = lookColors(this.settings.appearance);
    this.held.setColors(c.outfit, c.skin);
  }

  setSettings(s: Settings): void {
    const cameraChanged = s.camera !== this.settings.camera;
    const lookChanged = JSON.stringify(s.appearance) !== JSON.stringify(this.settings.appearance);
    this.settings = { ...s, appearance: { ...s.appearance } };
    if (lookChanged) {
      this.character.dispose();
      this.character = new Character(this.settings.appearance);
      this.scene.add(this.character.root);
      this.applyLook();
    }
    if (cameraChanged) this.camMode = s.camera;
    this.hud.setFpsVisible(s.showFps);
    this.resize();
  }

  toast(text: string): void {
    this.hud.toast(text, 3200);
  }

  dispose(): void {
    if (this.disposed) return;
    this.pause(false);
    this.disposed = true;
    removeEventListener("resize", this.resize);
    this.unsubscribers.forEach(u => u());
    this.kbm?.dispose();
    this.touchControls?.dispose();
    this.hud.dispose();
    this.invScreen.dispose();
    this.cmdBar.dispose();
    this.death.dispose();
    this.chunks.dispose();
    this.sky.dispose();
    this.clouds.dispose();
    this.debris.dispose();
    this.selection.dispose();
    this.items.dispose();
    this.falling.dispose();
    this.creatures.dispose();
    this.weather.dispose();
    this.ambience.dispose();
    this.held.dispose();
    this.remote?.dispose();
    this.opts.net?.close();
    this.character.dispose();
    this.texture.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  private setControlsEnabled(on: boolean): void {
    if (this.kbm) {
      this.kbm.enabled = on;
      if (!on) this.kbm.reset();
    }
    if (this.touchControls) {
      this.touchControls.enabled = on;
      if (!on) this.touchControls.reset();
    }
  }

  /* ---------- Screens ---------- */

  private openInventory(chest?: Inventory): void {
    if (this.paused || this.uiOpen) return;
    this.setControlsEnabled(false);
    this.kbm?.releaseLock();
    this.hud.showHint(false);
    this.invScreen.open(this.mode, this.slot, this.nearbyStations(), chest);
  }


  private openCommands(prefill: string): void {
    if (this.paused || this.uiOpen) return;
    this.setControlsEnabled(false);
    this.kbm?.releaseLock();
    this.hud.showHint(false);
    this.cmdBar.open(prefill);
  }

  private closeUi(): void {
    if (this.openChestInv && !this.openChestInv.isEmpty()) this.progress.unlock("chest");
    this.openChestInv = null;
    if (this.paused || this.uiOpen) return;
    this.setControlsEnabled(true);
    if (this.kbm) {
      this.kbm.requestLock();
      // If the browser refuses the mouse capture, "click to play" explains what to do.
      setTimeout(() => this.hud.showHint(!this.kbm?.locked && !this.paused && !this.uiOpen), 150);
    }
  }

  /* ---------- Frame loop ---------- */

  private frame = (now: number): void => {
    if (this.paused || this.disposed) return;
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    if (this.quality.sample(dt)) this.resize();
  };

  private update(dt: number): void {
    const { player, input, settings } = this;
    const alive = !this.death.isOpen;
    const audio = this.opts.audio;
    const feet = { x: player.pos.x, y: player.pos.y, z: player.pos.z };

    if (!this.paused) this.pad.poll(dt);
    // Look
    const sens = (0.0008 + settings.look * 0.00045) * (this.touch ? 2.4 : 1);
    player.yaw -= input.lookX * sens;
    player.pitch -= input.lookY * sens * (settings.invertY ? -1 : 1);
    player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch));
    input.lookX = input.lookY = 0;

    // Move
    const ev = player.update(dt, alive ? {
      x: input.moveX, z: input.moveZ, jump: input.jump, sprint: input.sprint && this.vitals.hunger > 6, descend: input.descend,
    } : { x: 0, z: 0, jump: false, sprint: false, descend: false }, this.touch);
    if (ev.step !== null) {
      const d = blockDef(ev.step);
      if (d) audio.step(d.sound, feet);
    }
    if (ev.landed) {
      const d = blockDef(this.world.get(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z)));
      if (d) audio.step(d.sound, feet);
      audio.play("land", { at: feet, volume: Math.min(1, 0.4 + ev.fell * 0.1) });
    }
    if (ev.splashed) audio.play("splash", { at: feet });

    // Survival: fall damage, hunger, air
    if (this.rulesNow.vitals && alive) {
      let hurt = ev.fell > 3 ? this.vitals.fall(ev.fell) : 0;
      if (ev.jumped) this.vitals.exert(0.6);
      const eye = player.eye;
      hurt += this.vitals.update(dt, {
        sprinting: player.sprinting,
        moving: player.speed > 0.5,
        submerged: this.world.isWater(Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z)),
      });
      if (hurt > 0) {
        this.hud.flashHurt();
        audio.play("hurt");
        navigator.vibrate?.(30);
      }
      if (this.vitals.dead) this.die();
    }
    if (player.pos.y < -10) {
      if (this.rulesNow.vitals && alive) {
        this.vitals.damage(999, "void");
        this.die();
      } else if (!this.rulesNow.vitals) this.respawnAt(this.spawn);
    }
    this.hud.setVitals(this.vitals.health, this.vitals.hunger, this.vitals.air);

    // Camera, character and the item in hand
    this.rig.update(player, this.camMode, dt);
    this.character.root.visible = this.camMode === "third";
    this.character.root.position.copy(player.pos);
    this.character.root.rotation.y = player.yaw;
    this.character.animate(dt, player.speed, player.inWater || player.flying);
    this.held.visible = this.camMode === "first" && alive;

    // Sky and lighting
    const prevTime = this.time;
    if (settings.dayCycle && this.rules.dayCycle) this.time = (this.time + dt / DAY_SECONDS) % 1;
    this.progress.timeOfDay(prevTime, this.time, this.mode === "survival", alive);
    if (!player.flying) {
      const moved = Math.hypot(player.pos.x - this.lastPos.x, player.pos.z - this.lastPos.z);
      if (moved < 2) {
        const surface = this.world.surfaceY(Math.floor(player.pos.x), Math.floor(player.pos.z));
        this.progress.moved(moved, surface - player.pos.y);
      }
    }
    this.lastPos.copy(player.pos);
    this.tipTimer += dt;
    if (this.tipTimer > 0.5) {
      this.tipTimer = 0;
      this.updateTip();
    }
    const eyeCell = player.eye;
    const covered = this.world.skyLight(Math.floor(eyeCell.x), Math.floor(eyeCell.y), Math.floor(eyeCell.z)) < 12;
    const wx = this.weather.update(dt, this.camera.position, covered);
    this.hud.lightning(wx.flash);
    this.sky.update(this.time, this.camera, this.rig.underwater(), wx.dim);
    const light = this.sky.light;
    // How bright the open sky is (0 night … 1 day); caves and shade come from the light map.
    const daylight = (0.16 + 0.84 * Math.max(0, Math.min(1, (light - 0.3) / 0.7))) * (1 - wx.dim * 0.7) + wx.flash * 0.6;
    this.chunks.setDaylight(daylight);
    const here = this.lightAt(player.eye.x, player.eye.y, player.eye.z, daylight);
    this.clouds.update(dt, light);
    this.debris.update(dt, here);
    this.held.update(dt, player.onGround ? player.speed : 0, here);

    // Creatures: friendly animals by day, glooms in the dark (survival only)
    const res = this.creatures.update(dt, {
      world: this.world,
      rng: this.rng,
      player: player.pos,
      daylight,
      hostile: this.rules.nightCreatures && this.mode === "survival" && alive,
      animals: this.rules.animals,
      lightLevel: (x, y, z) => Math.max(Math.round(this.world.skyLight(x, y, z) * daylight), this.world.blockLight(x, y, z)),
    });
    for (const snd of res.sounds) audio.play(snd.name, { at: snd.at });
    if (res.hits && this.rulesNow.vitals && alive && this.vitals.damage(res.hits, "creature") > 0) {
      this.hud.flashHurt();
      audio.play("hurt");
      navigator.vibrate?.(40);
      if (this.vitals.dead) this.die();
    }
    this.character.setLight(this.lightAt(player.pos.x, player.pos.y + 0.5, player.pos.z, daylight));
    this.growTimer += dt;
    if (this.growTimer >= 1) {
      this.growTimer = 0;
      this.grow();
    }
    // Water flows and sand falls a few times a second.
    this.flowTimer += dt;
    if (this.flowTimer >= 0.25 && this.fluids.pending) {
      this.flowTimer = 0;
      const { edits, falling } = this.fluids.step();
      for (const [x, y, z, id, meta] of falling) this.falling.spawn(id, meta, x, y, z);
      this.editBlocks([...edits, ...falling.map(([x, y, z]) => [x, y, z, Block.Air, 0] as [number, number, number, number, number])]);
    }
    this.falling.update(dt, here, (id, meta, x, y, z) => {
      const spot = this.world.get(x, y, z);
      if (this.world.inBounds(x, y, z) && (spot === Block.Air || spot === Block.Water)) {
        this.editBlocks([[x, y, z, id, meta]]);
        const d = blockDef(id);
        if (d) audio.place(d.sound, { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
      } else if (this.rulesNow.drops) for (const s of blockDrops(id, this.rng, meta)) this.items.spawn(s, x + 0.5, y + 0.5, z + 0.5);
    });

    // Dropped items fly into the inventory when you walk over them
    this.items.update(dt, player.pos, here, stack => {
      if (!alive) return stack.count;
      const left = this.inventory.add(stack.id, stack.count, stack.dur);
      if (left < stack.count) {
        this.progress.pickedUp(stack.id);
        audio.play("pickup", { volume: 0.7 });
        this.dirty = true;
      }
      return left;
    });

    this.chunks.update(player.pos.x, player.pos.z);
    if (this.remote) {
      this.remote.update(dt, here);
      this.opts.net?.move(player.pos.x, player.pos.y, player.pos.z, player.yaw, player.pitch);
    }
    if (alive) {
      this.updateTarget();
      this.updateMining(dt);
    } else this.selection.hide();

    // Sound follows the camera; ambience follows the time of day.
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    audio.setListener(this.camera.position, fwd, up);
    audio.setUnderwater(this.rig.underwater());
    this.ambience.update(dt, this.camera.position, Math.max(0, Math.min(1, (light - 0.3) / 0.7)));

    this.hud.tickFps(dt);
    this.saveTimer += dt;
    if (this.dirty && this.saveTimer > 8) this.save();
  }

  /* ---------- Mode ---------- */

  private applyMode(): void {
    const rules = this.rulesNow;
    if (!rules.flight && this.player.flying) this.setFlying(false);
    this.touchControls?.setFlightAllowed(rules.flight);
    this.hud.setVitalsVisible(rules.vitals);
    if (!rules.vitals) this.vitals.reset();
    this.refreshHotbar();
  }

  private setMode(mode: GameMode): void {
    this.mode = mode;
    this.applyMode();
    this.dirty = true;
  }

  private setFlying(on: boolean): boolean {
    if (on && !this.rulesNow.flight) return false;
    this.player.flying = on;
    this.player.vel.y = 0;
    this.player.resetFall();
    this.hud.setFlying(on);
    this.touchControls?.setFlying(on);
    return on;
  }

  /* ---------- Blocks ---------- */

  private get heldStack(): ItemStack | null {
    return this.inventory.get(this.slot);
  }

  private updateTarget(): void {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const extra = this.camMode === "third" ? this.camera.position.distanceTo(this.player.eye) : 0;
    this.target = raycast(this.world, this.camera.position, dir, REACH + extra);
    if (!this.target) this.selection.hide();
  }

  /** The creature under the crosshair, if one is within reach and nearer than any block. */
  private targetCreature(): Creature | null {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const extra = this.camMode === "third" ? this.camera.position.distanceTo(this.player.eye) : 0;
    const hit = this.creatures.raycast(this.camera.position, dir, 3.6 + extra);
    if (!hit) return null;
    const t = this.target;
    if (t && this.camera.position.distanceTo(new THREE.Vector3(t.x + 0.5, t.y + 0.5, t.z + 0.5)) < hit.distance - 0.4) return null;
    return hit.creature;
  }

  /** Swing at a creature: weapons hit harder, and wear down a little each hit. */
  private attack(c: Creature): void {
    const def = this.heldStack ? itemDef(this.heldStack.id) : undefined;
    const damage = def?.damage ?? (def?.tool ? 2 : 1);
    this.attackCooldown = 0.45;
    this.held.swing();
    const defeated = this.creatures.hurt(c, damage, this.player.pos);
    this.opts.audio.play(defeated ? "creature.defeat" : "creature.hurt", { at: c.pos });
    if (def?.tool && !this.rulesNow.infiniteBlocks && this.inventory.wear(this.slot)) this.opts.audio.play("toolBreak");
    if (defeated) {
      if (this.rulesNow.drops) for (const d of creatureDrops(c.kind, this.rng)) this.items.spawn(d, c.pos.x, c.pos.y + 0.5, c.pos.z);
      this.debris.burst(c.pos.x - 0.5, c.pos.y, c.pos.z - 0.5, c.kind === "gloom" ? [0.35, 0.2, 0.5] : c.kind === "fluffbun" ? [1, 1, 1] : [0.45, 0.55, 0.3], 16);
      if (c.kind === "gloom") this.progress.unlock("hunter");
      this.creatures.remove(c);
    }
    if (this.rulesNow.vitals) this.vitals.exert(0.2);
  }

  private updateMining(dt: number): void {
    this.mineCooldown -= dt;
    this.attackCooldown -= dt;
    if (this.input.mining) {
      const c = this.targetCreature();
      if (c) {
        this.selection.hide();
        this.mineProgress = 0;
        if (this.attackCooldown <= 0) this.attack(c);
        return;
      }
    }
    const t = this.target;
    if (!t) {
      this.mineProgress = 0;
      return;
    }
    if (!this.input.mining || this.mineCooldown > 0) {
      this.mineProgress = 0;
      this.mineKey = "";
      this.selection.show(t.x, t.y, t.z, 0);
      return;
    }
    const key = `${t.x},${t.y},${t.z}`;
    if (key !== this.mineKey) {
      this.mineKey = key;
      this.mineProgress = 0;
      this.hitTimer = 0;
    }
    const id = this.world.get(t.x, t.y, t.z);
    const def = blockDef(id);
    if (!def) return;
    const tool = this.heldStack ? itemDef(this.heldStack.id)?.tool : undefined;
    const info = miningInfo(id, tool);
    const instant = this.rulesNow.instantMine;
    this.mineProgress += instant || info.seconds <= 0 ? 1 : dt / info.seconds;
    this.hitTimer -= dt;
    if (this.hitTimer <= 0 && !instant) {
      this.opts.audio.hit(def.sound, { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 });
      this.held.swing();
      this.hitTimer = 0.25;
    }
    this.selection.show(t.x, t.y, t.z, this.mineProgress);
    if (this.mineProgress >= 1) {
      this.breakBlock(t, info.drops);
      if (tool && !instant && this.inventory.wear(this.slot)) {
        this.opts.audio.play("toolBreak");
        this.hud.toast("Your tool broke");
      }
      if (this.rulesNow.vitals) this.vitals.exert(0.3);
      this.mineProgress = 0;
      this.mineKey = "";
      this.mineCooldown = instant ? 0.2 : 0.05;
    }
  }

  private colorOf(id: number): [number, number, number] {
    let c = this.colors.get(id);
    if (!c) {
      c = tileAverage(this.atlas, blockDef(id)?.tiles[1] ?? 0);
      this.colors.set(id, c);
    }
    return c;
  }

  /**
   * Change blocks and refresh meshes and light around them. Every world edit goes through here
   * (cells are [x, y, z, id] or [x, y, z, id, meta]).
   */
  private editBlocks(cells: Iterable<[number, number, number, number, number?]>): number {
    const w = this.world;
    let n = 0;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const removed: [number, number, number][] = [];
    const changed: NetCell[] = [];
    for (const [x, y, z, id, meta = 0] of cells) {
      if (!w.inBounds(x, y, z)) continue;
      const i = w.index(x, y, z);
      if (w.data[i] === id && w.meta[i] === meta) continue;
      const was = w.data[i];
      w.set(x, y, z, id, meta);
      // Bookkeeping: growing plants and chest contents follow the blocks.
      if (id === Block.Wheat || id === Block.Sapling) this.growing.add(i);
      else this.growing.delete(i);
      if (was === Block.Chest && id !== Block.Chest) this.spillChest(i, x, y, z);
      if (!blockDef(id)?.solid) removed.push([x, y, z]);
      changed.push([x, y, z, id + meta * 256]);
      this.fluids.touch(x, y, z);
      this.chunks.markDirty(x, z);
      x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z);
      n++;
    }
    if (!n) return 0;
    if (this.opts.net && !this.applyingRemote) this.opts.net.edit(changed);
    this.chunks.markChunks(this.lighting.updateBox(x0, z0, x1, z1));
    this.chunks.flush();
    this.dirty = true;
    // Torches and plants fall off when the block holding them up goes.
    for (const [x, y, z] of removed) this.checkSupport(x, y + 1, z);
    return n;
  }

  /** Copy a box of blocks (id + meta × 256), to see what changed later. */
  private snapshot(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number[] {
    const out: number[] = [];
    const w = this.world;
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) out.push(w.get(x, y, z) + w.getMeta(x, y, z) * 256);
    return out;
  }

  private diff(before: number[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): NetCell[] {
    const now = this.snapshot(x0, y0, z0, x1, y1, z1);
    const out: NetCell[] = [];
    let k = 0;
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++, k++) {
      if (now[k] !== before[k] && this.world.inBounds(x, y, z)) out.push([x, y, z, now[k]]);
    }
    return out;
  }

  /** Show the other players and keep the world in sync with them. */
  private goOnline(net: NetSession): void {
    const remote = (this.remote = new RemotePlayers(this.scene));
    const names = new Map<number, string>();
    for (const p of net.players) {
      remote.add(p);
      names.set(p.id, p.name);
    }
    net.on("join", p => {
      remote.add(p);
      names.set(p.id, p.name);
      this.cmdBar.log(`${p.name} joined`, "info");
    });
    net.on("leave", id => {
      remote.remove(id);
      this.cmdBar.log(`${names.get(id) ?? "Someone"} left`, "info");
    });
    net.on("move", m => remote.moved(m.id, m.x, m.y, m.z, m.yaw));
    net.on("edit", (_by, cells) => this.applyRemoteEdits(cells));
    net.on("chat", (name, text) => {
      this.cmdBar.log(`${name}: ${text}`, "ok");
      this.opts.audio.play("click", { volume: 0.5 });
    });
    net.on("closed", reason => {
      this.hud.toast(`Offline: ${reason}`, 5000);
      this.cmdBar.log(`Disconnected (${reason}). Your changes are still saved on this device.`, "error");
    });
    this.cmdBar.log(`Online · code ${net.code} · ${net.players.length + 1} here. Type to chat.`, "info");
  }

  /** Someone else changed blocks. */
  private applyRemoteEdits(cells: NetCell[]): void {
    this.applyingRemote = true;
    try {
      this.editBlocks(cells.map(([x, y, z, v]) => [x, y, z, v & 255, v >> 8] as [number, number, number, number, number]));
    } finally {
      this.applyingRemote = false;
    }
  }

  /** Break a torch or plant at (x, y, z) if nothing solid is under it any more. */
  private checkSupport(x: number, y: number, z: number): void {
    const id = this.world.get(x, y, z);
    const def = blockDef(id);
    if (!def?.needsSupport) return;
    const below = this.world.get(x, y - 1, z);
    const ok = id === Block.Wheat ? below === Block.Farmland : blockDef(below)?.solid;
    if (ok) return;
    const meta = this.world.getMeta(x, y, z);
    const remote = this.applyingRemote;
    this.editBlocks([[x, y, z, Block.Air]]);
    if (this.rulesNow.drops && !remote) for (const d of blockDrops(id, this.rng, meta)) this.items.spawn(d, x + 0.5, y + 0.3, z + 0.5);
  }

  private spillChest(i: number, x: number, y: number, z: number): void {
    const inv = this.chests.get(i);
    this.chests.delete(i);
    if (!inv) return;
    for (const s of inv.slots) if (s) this.items.spawn(s, x + 0.5, y + 0.5, z + 0.5);
  }

  /** Brightness (0–1) at a point: the brighter of open sky (scaled by daylight) and torchlight. */
  private lightAt(x: number, y: number, z: number, daylight: number): number {
    const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
    const sky = brightness(this.world.skyLight(fx, fy, fz)) * daylight;
    const blk = brightness(this.world.blockLight(fx, fy, fz));
    return Math.max(0.06, sky, blk);
  }

  /** Once a second: crops ripen and saplings may grow into trees (they need some light). */
  private grow(): void {
    const w = this.world;
    for (const i of [...this.growing]) {
      const [x, y, z] = w.coords(i);
      const id = w.data[i];
      const lit = Math.max(w.skyLight(x, y, z), w.blockLight(x, y, z)) >= 9;
      if (!lit) continue;
      if (id === Block.Wheat) {
        const stage = w.meta[i];
        if (stage < 3 && this.rng() < 1 / 30) this.editBlocks([[x, y, z, Block.Wheat, stage + 1]]);
        if (stage + 1 >= 3) this.growing.delete(i);
      } else if (id === Block.Sapling && this.rng() < 1 / 75) {
        // Needs room to grow: no blocks in the space above
        let room = true;
        for (let k = 1; k <= 6 && room; k++) if (w.get(x, y + k, z) !== Block.Air) room = false;
        if (!room) continue;
        const pine = w.meta[i] === 1;
        const before = this.opts.net ? this.snapshot(x - 3, y, z - 3, x + 3, y + 10, z + 3) : null;
        w.set(x, y, z, Block.Air);
        this.growing.delete(i);
        if (pine) pineTree(w, this.rng, x, y - 1, z);
        else oakTree(w, this.rng, x, y - 1, z);
        if (before) this.opts.net!.edit(this.diff(before, x - 3, y, z - 3, x + 3, y + 10, z + 3));
        // The tree was written straight into the world: refresh meshes and light around it.
        for (let dz = -3; dz <= 3; dz += 3) for (let dx = -3; dx <= 3; dx += 3) this.chunks.markDirty(x + dx, z + dz);
        this.chunks.markChunks(this.lighting.updateBox(x - 3, z - 3, x + 3, z + 3));
        this.chunks.flush();
        this.dirty = true;
      }
    }
  }

  /** The other half of a door (doors are two blocks tall; meta bit 8 marks the top). */
  private doorPartner(x: number, y: number, z: number): number {
    const top = (this.world.getMeta(x, y, z) & 8) !== 0;
    const oy = top ? y - 1 : y + 1;
    return this.world.get(x, oy, z) === Block.Door ? oy : -1;
  }

  private toggleDoor(x: number, y: number, z: number): void {
    const meta = this.world.getMeta(x, y, z) ^ 4;
    const cells: [number, number, number, number, number][] = [[x, y, z, Block.Door, meta]];
    const oy = this.doorPartner(x, y, z);
    if (oy >= 0) cells.push([x, oy, z, Block.Door, this.world.getMeta(x, oy, z) ^ 4]);
    // Don't swing shut on the player.
    if ((meta & 4) === 0 && cells.some(c => this.player.overlapsBlock(c[0], c[1], c[2]))) return;
    this.editBlocks(cells);
    this.opts.audio.play(meta & 4 ? "open" : "close", { at: { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, volume: 0.8 });
  }

  private breakBlock(t: RayHit, drops: boolean): void {
    const id = this.world.get(t.x, t.y, t.z);
    const meta = this.world.getMeta(t.x, t.y, t.z);
    if (id === Block.Door) {
      const oy = this.doorPartner(t.x, t.y, t.z);
      if (oy >= 0) this.editBlocks([[t.x, oy, t.z, Block.Air]]);
    }
    const def = blockDef(id);
    this.progress.mined(id, meta);
    // Any water next to the hole flows into it (see Fluids).
    this.editBlocks([[t.x, t.y, t.z, Block.Air]]);
    this.debris.burst(t.x, t.y, t.z, this.colorOf(id));
    if (def) this.opts.audio.breakBlock(def.sound, { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 });
    navigator.vibrate?.(12);
    if (drops && this.rulesNow.drops) {
      for (const d of blockDrops(id, this.rng, meta)) this.items.spawn(d, t.x + 0.5, t.y + 0.5, t.z + 0.5);
    }
  }

  /** Use whatever you're pointing at or holding: open a chest, sleep, eat, till, plant, or place a block. */
  private use(): void {
    if (this.paused || this.death.isOpen) return;
    // Feed a friendly animal its favourite food
    const c = this.targetCreature();
    const held = this.heldStack;
    if (c && held && FAVOURITE_FOOD[c.kind]?.includes(held.id)) {
      if (!this.rulesNow.infiniteBlocks) this.inventory.takeOne(this.slot);
      this.opts.audio.play("feed", { at: c.pos });
      this.debris.burst(c.pos.x - 0.5, c.pos.y + 0.6, c.pos.z - 0.5, [1, 0.36, 0.6], 8);
      c.fleeing = 0;
      c.think = 3;
      c.wantX = c.wantZ = 0;
      this.progress.unlock("friend");
      this.held.swing();
      return;
    }
    const t = this.target;
    // Blocks that do something when used take priority over placing.
    if (t) {
      const tid = this.world.get(t.x, t.y, t.z);
      if (blockDef(tid)?.interactive) {
        this.held.swing();
        if (tid === Block.Chest) return this.openChest(t.x, t.y, t.z);
        if (tid === Block.Bed) return this.sleep(t.x, t.y, t.z);
        if (tid === Block.Door) return this.toggleDoor(t.x, t.y, t.z);
        return this.openInventory();
      }
    }
    const stack = this.heldStack;
    const def = stack ? itemDef(stack.id) : undefined;
    if (!stack || !def) return;

    // Hoe: turn grass or dirt into farmland
    if (def.tool?.type === "hoe") {
      if (!t) return;
      const tid = this.world.get(t.x, t.y, t.z);
      if ((tid === Block.Grass || tid === Block.Dirt || tid === Block.SnowyGrass) && this.world.get(t.x, t.y + 1, t.z) === Block.Air) {
        this.editBlocks([[t.x, t.y, t.z, Block.Farmland]]);
        this.opts.audio.place("dirt", { x: t.x + 0.5, y: t.y + 1, z: t.z + 0.5 });
        this.held.swing();
        if (!this.rulesNow.infiniteBlocks && this.inventory.wear(this.slot)) this.opts.audio.play("toolBreak");
      }
      return;
    }
    // Seeds and saplings: plant on top of the block you're pointing at
    if (def.plants) {
      if (!t) return;
      const ok = def.plants.on.includes(this.world.get(t.x, t.y, t.z) as never) && this.world.get(t.x, t.y + 1, t.z) === Block.Air;
      if (!ok) {
        this.hud.toast(def.plants.block === Block.Wheat ? "Plant seeds on farmland (use a hoe)" : "Plant on grass or dirt");
        return;
      }
      this.editBlocks([[t.x, t.y + 1, t.z, def.plants.block, def.plants.meta]]);
      if (!this.rulesNow.infiniteBlocks) this.inventory.takeOne(this.slot);
      this.opts.audio.place("leaves", { x: t.x + 0.5, y: t.y + 1, z: t.z + 0.5 });
      this.held.swing();
      return;
    }

    if (def.food !== undefined) {
      if (!this.rulesNow.vitals) return;
      if (this.vitals.eat(def.food)) {
        this.inventory.takeOne(this.slot);
        this.progress.ate(def.id);
        this.opts.audio.play("eat");
        this.held.swing();
        this.dirty = true;
      } else this.hud.toast("You're full");
      return;
    }
    if (def.block === undefined) return;

    if (!t) return;
    const bdef = blockDef(def.block);
    const kind = bdef?.shape.kind;
    // A slab on a matching slab makes a whole block.
    if (kind === "slab" && this.world.get(t.x, t.y, t.z) === def.block && bdef?.full !== undefined) {
      const top = (this.world.getMeta(t.x, t.y, t.z) & 1) === 1;
      if ((!top && t.py > t.y) || (top && t.py < t.y)) {
        this.editBlocks([[t.x, t.y, t.z, bdef.full]]);
        return this.placed(def.block, t.x, t.y, t.z);
      }
    }
    const { px, py, pz } = t;
    if (!this.world.inBounds(px, py, pz)) return;
    const free = (x: number, y: number, z: number) => {
      const id = this.world.get(x, y, z);
      return this.world.inBounds(x, y, z) && (id === Block.Air || id === Block.Water);
    };
    if (!free(px, py, pz)) return;
    if (bdef?.solid && this.player.overlapsBlock(px, py, pz)) return;
    if (bdef?.needsSupport && !blockDef(this.world.get(px, py - 1, pz))?.solid) {
      this.hud.toast(`${bdef.name}: place it on top of a block`);
      return;
    }
    const toward = facingToward(px, pz, this.player.pos.x, this.player.pos.z);
    // Furnaces and chests face you; stairs climb away from you.
    let meta = bdef?.front ? toward : 0;
    if (kind === "stairs") meta = (toward + 2) & 3;
    if (kind === "slab") {
      // Upper half when placed against a ceiling or the top half of a block's side.
      const top = py < t.y || (py === t.y && t.hy - Math.floor(t.hy) > 0.5);
      meta = top ? 1 : 0;
    }
    if (kind === "door") {
      if (!free(px, py + 1, pz) || this.player.overlapsBlock(px, py + 1, pz)) {
        this.hud.toast("Doors need two blocks of space");
        return;
      }
      if (!blockDef(this.world.get(px, py - 1, pz))?.solid) {
        this.hud.toast("Door: place it on top of a block");
        return;
      }
      this.editBlocks([[px, py, pz, def.block, toward], [px, py + 1, pz, def.block, toward | 8]]);
    } else this.editBlocks([[px, py, pz, def.block, meta]]);
    this.placed(def.block, px, py, pz);
  }

  /** After placing a block: count it, use it up, and give feedback. */
  private placed(block: number, px: number, py: number, pz: number): void {
    this.progress.placedBlock(block);
    if (!this.rulesNow.infiniteBlocks) this.inventory.takeOne(this.slot);
    const bd = blockDef(block);
    if (bd) this.opts.audio.place(bd.sound, { x: px + 0.5, y: py + 0.5, z: pz + 0.5 });
    this.held.swing();
    navigator.vibrate?.(8);
  }

  /** Show the next getting-started tip the player hasn't done yet. */
  private updateTip(): void {
    const tips = this.mode === "creative" ? CREATIVE_TIPS : SURVIVAL_TIPS;
    const ctx = { inv: this.inventory, got: this.progress.got, touch: this.touch, time: this.time };
    while (this.tipStep < tips.length && tips[this.tipStep].done(ctx)) {
      this.tipStep++;
      this.dirty = true;
    }
    const show = this.settings.tips && this.tipStep < tips.length && !this.uiOpen;
    this.hud.setTip(show ? tips[this.tipStep].text(this.touch) : null);
  }

  /** For the pause menu: every achievement and whether it's been earned. */
  achievementList(): { name: string; description: string; got: boolean }[] {
    return ACHIEVEMENTS.map(a => ({ name: a.name, description: a.description, got: this.progress.got.has(a.id) }));
  }

  /** Crafting stations within reach (4 blocks) of the player. */
  private nearbyStations(): Set<Station> {
    const near = new Set<Station>(["hand"]);
    const p = this.player.pos;
    const cx = Math.floor(p.x), cy = Math.floor(p.y + 1), cz = Math.floor(p.z);
    for (let y = cy - 4; y <= cy + 4; y++) {
      for (let z = cz - 4; z <= cz + 4; z++) {
        for (let x = cx - 4; x <= cx + 4; x++) {
          const id = this.world.get(x, y, z);
          if (id === Block.CraftingTable) near.add("table");
          else if (id === Block.Furnace) near.add("furnace");
        }
      }
    }
    return near;
  }

  private openChest(x: number, y: number, z: number): void {
    const i = this.world.index(x, y, z);
    let inv = this.chests.get(i);
    if (!inv) {
      inv = new Inventory(27);
      this.chests.set(i, inv);
    }
    this.dirty = true;
    this.openChestInv = inv;
    this.openInventory(inv);
  }

  /** Beds: set your respawn point, and at night skip to morning. */
  private sleep(x: number, y: number, z: number): void {
    this.spawn = { x: x + 0.5, y: y + 1, z: z + 0.5, yaw: this.player.yaw };
    const night = this.time > 0.52 && this.time < 0.97;
    if (night) {
      this.hud.sleepFade();
      this.opts.audio.play("respawn");
      setTimeout(() => {
        this.time = 0.02;
        this.hud.toast("Good morning");
        this.progress.unlock("sleep");
      }, 900);
    } else {
      this.hud.toast("Respawn point set · you can sleep at night");
      this.opts.audio.play("click");
    }
    this.dirty = true;
  }

  private select(n: number): void {
    this.slot = ((n % 9) + 9) % 9;
    const s = this.heldStack;
    this.hud.select(this.slot, s);
    this.held.show(s?.id ?? -1);
  }

  private refreshHotbar(): void {
    this.hud.setHotbar(this.inventory.slots, this.rulesNow.infiniteBlocks);
    this.held.show(this.heldStack?.id ?? -1);
  }

  /** Throw the held item forward (Q). */
  private dropHeld(all: boolean): void {
    const s = this.heldStack;
    if (!s) return;
    const n = all ? s.count : 1;
    const thrown = { ...s, count: n };
    this.inventory.set(this.slot, s.count - n > 0 ? { ...s, count: s.count - n } : null);
    this.throwStack(thrown);
  }

  private throwStack(stack: ItemStack): void {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const eye = this.player.eye;
    this.items.spawn(stack, eye.x + dir.x * 0.5, eye.y - 0.3, eye.z + dir.z * 0.5, dir.multiplyScalar(5).add(new THREE.Vector3(0, 1.5, 0)), 1.5);
    this.dirty = true;
  }

  /* ---------- Survival: dying and respawning ---------- */

  private die(): void {
    if (this.death.isOpen) return;
    this.progress.died();
    const p = this.player.pos;
    if (!this.rules.keepInventory) {
      // Everything you carried spills out where you fell.
      for (const s of this.inventory.slots) if (s) this.items.spawn(s, p.x, Math.max(p.y, 1) + 0.6, p.z);
      this.inventory.clear();
    }
    // Show the death screen first: closing the other screens checks it and won't recapture the mouse.
    this.death.show(Vitals.deathMessage(this.vitals.lastCause));
    if (this.invScreen.isOpen) this.invScreen.close();
    if (this.cmdBar.isOpen) this.cmdBar.close();
    this.setControlsEnabled(false);
    this.kbm?.releaseLock();
    this.hud.showHint(false);
    this.opts.audio.play("death");
    this.save();
  }

  private respawn(): void {
    this.death.hide();
    this.opts.audio.play("respawn");
    this.vitals.reset();
    this.respawnAt(this.spawn);
    this.setControlsEnabled(true);
    this.kbm?.requestLock();
    this.save();
  }

  private respawnAt(s: Vec3): void {
    this.player.pos.set(s.x, s.y, s.z);
    // If something was built on the spawn point, start on top of it.
    while (this.player.collides() && this.player.pos.y < this.world.sy) this.player.pos.y += 1;
    this.player.vel.set(0, 0, 0);
    this.player.resetFall();
  }

  /* ---------- Commands ---------- */

  private runCommand(line: string): void {
    // Online, plain text (or /say) is chat.
    const net = this.opts.net;
    if (net && (!line.startsWith("/") || line.startsWith("/say "))) {
      const msg = line.replace(/^\/say /, "").trim();
      if (msg) net.chat(msg);
      return;
    }
    const text = line.startsWith("/") ? line : `/${line}`;
    this.cmdBar.log(text, "info");
    const r = this.commands.execute(text, this.commandContext);
    this.cmdBar.log(r.message, r.ok ? "ok" : "error");
    if (r.ok) this.dirty = true;
  }

  /** What commands can see and change. */
  private get commandContext(): CommandContext {
    const g = this;
    return {
      get mode() { return g.mode; },
      setMode: m => g.setMode(m),
      get position() { return { x: g.player.pos.x, y: g.player.pos.y, z: g.player.pos.z }; },
      teleport: (x, y, z) => {
        g.player.pos.set(x, y, z);
        g.player.vel.set(0, 0, 0);
        g.player.resetFall();
      },
      get spawn() { return { x: g.spawn.x, y: g.spawn.y, z: g.spawn.z }; },
      setSpawn: (x, y, z) => { g.spawn = { x, y, z, yaw: g.player.yaw }; },
      give: (id, count) => count - g.inventory.add(id, count),
      clearInventory: () => {
        const n = g.inventory.slots.reduce((a, s) => a + (s?.count ?? 0), 0);
        g.inventory.clear();
        return n;
      },
      get time() { return g.time; },
      setTime: t => { g.time = ((t % 1) + 1) % 1; },
      get rules() { return { ...g.rules }; },
      setRule: (k, v) => { g.rules[k] = v; },
      heal: () => g.vitals.heal(),
      feed: () => g.vitals.feed(),
      kill: () => {
        if (g.rulesNow.vitals) {
          g.vitals.damage(999, "command");
          g.die();
        } else g.respawnAt(g.spawn);
      },
      get flying() { return g.player.flying; },
      setFlying: on => g.setFlying(on),
      get worldSize() { return { x: g.world.sx, y: g.world.sy, z: g.world.sz }; },
      getBlock: (x, y, z) => g.world.get(Math.floor(x), Math.floor(y), Math.floor(z)),
      setBlocks: cells => g.editBlocks(cells),
      get seed() { return g.meta.seed; },
      get worldName() { return g.meta.name; },
      get weather() { return g.weather.label; },
      setWeather: (kind, minutes) => g.weather.set(kind, minutes),
      summon: (kind, x, y, z) => {
        if (kind !== "fluffbun" && kind !== "mossback" && kind !== "gloom") return false;
        g.creatures.add(kind as CreatureKind, x, y, z);
        return true;
      },
    };
  }

  /* ---------- Saving ---------- */

  private save(): void {
    const flat: number[] = [];
    for (const [i, id] of this.world.edits) flat.push(i, id);
    const p = this.player;
    saveWorld(this.meta.id, {
      v: 2,
      mode: this.mode,
      edits: flat,
      player: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, flying: p.flying },
      time: this.time,
      inventory: this.inventory.save(),
      vitals: { health: this.vitals.health, hunger: this.vitals.hunger, air: this.vitals.air },
      spawn: { x: this.spawn.x, y: this.spawn.y, z: this.spawn.z },
      rules: this.rules,
      selectedSlot: this.slot,
      progress: this.progress.save(this.tipStep),
      chests: Object.fromEntries([...this.chests].filter(([, inv]) => !inv.isEmpty()).map(([i, inv]) => [String(i), inv.save()])),
    });
    updateWorldMeta(this.meta.id, { lastPlayed: Date.now(), mode: this.mode });
    this.dirty = false;
    this.saveTimer = 0;
  }

  /* ---------- Sizing ---------- */

  private resize = (): void => {
    const w = this.opts.viewport.width;
    const h = this.opts.viewport.height;
    const dpr = devicePixelRatio || 1;
    // Retro mode renders at low resolution and scales up with hard pixel edges.
    const base = this.settings.retro
      ? Math.min(1, Math.max(320, w / 2) / w)
      : Math.min(dpr, this.touch ? 1.5 : 2);
    // Adaptive quality lowers it further if frames are slow (never below ~240 pixels wide).
    const ratio = Math.max(240 / w, base * this.quality.scale);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h);
    this.canvas.classList.toggle("retro", this.settings.retro);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };
}
