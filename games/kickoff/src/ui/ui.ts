// The interface: in-play display, menus, settings, controls and the first-run tutorial.
// It only reads the game, except for the switches the contract gives it (menuOpen, paused, start, settings).
//
// Query flags: by default the title menu opens on load, except under ?manual (test harness) or ?mode=...;
// &ui=title forces it there too. window.__ui is this object, for tests.
// Online play (game.net, on Patch or with ?online): the Online entry on the title, its menus, the room code entry, the
// lobby and the online pause and full time; the flow follows the room (syncNet), whoever started it.

// tuckzed's menu look (its colours and the Barlow faces) first, then the game's own interface over it
import '@joanagame/shared/ui.css';
import './ui.css';
import type { Car } from '../sim/car.ts';
import type { WorldEvent } from '../sim/world.ts';
import type { Game } from '../game/game.ts';
import type { MatchEvent } from '../game/match.ts';
import { type Settings, defaultSettings, saveSettings } from '../game/settings.ts';
import type { CarEvent, Subsystem } from '../game/systems.ts';
import { TouchControls } from './touch.ts';
import { ICON, type Action, type Device, type Shown, bound, prompt, refreshPrompts, setBinds, setDevice, setPadStyle } from './glyphs.ts';
import { BIND_GROUPS, BIND_LABEL, type BindAction, PAD_FIXED, PAD_LAYOUTS, defaultBinds, layoutBinds, matchLayout, padStyleOf } from '../game/binds.ts';
import { Hud, TEAM_NAME, statsTable } from './hud.ts';
import { Chat } from './chat.ts';
import { type Item, MenuView, type ScreenDef } from './menus.ts';
import { motion } from './motion.ts';
import { MenuInput } from './nav.ts';
import { Onboarding } from './onboarding.ts';
import type { Online } from '../net/online.ts';
import { CodePad, MARKS, Marks, NetToast, Signal, rosterHtml } from './net.ts';

type Prefs = { onboarded: boolean; teamSize: 1 | 2 | 3; bot: number; unlimited: boolean };
const PREFS_KEY = 'carball.ui.v1';
const loadPrefs = (): Prefs => {
  const p: Prefs = { onboarded: false, teamSize: 1, bot: 1, unlimited: true };
  try {
    Object.assign(p, JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}'));
  } catch {
    // storage unavailable: defaults
  }
  return p;
};

const BOT_LEVELS: [string, number][] = [['Rookie', 0.3], ['Pro', 0.6], ['All-Star', 0.9]];
const CAR_NAMES: Record<string, string> = { panda: 'Panda', 'box-hatch': 'Hatch', 'cartoon-sports': 'Sports', 'rally-hatch': 'Rally', 'cartoon-suv': 'SUV', 'toon-muscle': 'Muscle', offroad: 'Offroad', 'cyber-muscle': 'Cyber' };
const carName = (slug: string): string => CAR_NAMES[slug] ?? (slug.split('-').pop() ?? slug);
const TABS = ['Camera', 'Controls', 'Audio', 'Video'] as const;

// hooks other systems may offer; every use is optional
type MusicTrack = { file: string; title: string; author: string; licence?: string };
type MusicNow = { track: MusicTrack | null; at: number; duration: number; paused: boolean; shuffle: boolean };
type SoundHooks = {
  ui?: (name: string) => void; nowPlaying?: unknown; next?: () => void; applySettings?: (s: Settings) => void;
  // the music player (audio.ts)
  tracks?: readonly MusicTrack[]; musicState?: () => MusicNow | null; playTrack?: (file: string) => void;
  toggleMusic?: () => void; prevTrack?: () => void; setShuffle?: (on: boolean) => void;
};
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
type GameHooks = { setPlayerCar?: (slug: string) => void; playerCar?: string; carChoices?: string[]; carInfo?: Record<string, { name: string; by?: string; licence?: string }>; fantasy?: boolean; hasFantasy?: boolean; setFantasy?: (on: boolean) => void };
type Credits = { sections: { title?: string; items?: { name?: string; by?: string; licence?: string; url?: string }[] }[] };
type BundleHooks = { applyVideo?: (v: Settings['video']) => void; setQuality?: (q: string) => void };

const int = (v: number): string => String(Math.round(v));
const dec = (n: number) => (v: number): string => v.toFixed(n);
const pct = (v: number): string => `${Math.round(v * 100)}%`;

export class Ui implements Subsystem {
  private game!: Game;
  private root!: HTMLElement;
  hud!: Hud;
  private chat!: Chat;
  menu!: MenuView;
  private nav = new MenuInput();
  private ob!: Onboarding;
  private touch!: TouchControls;
  private touchPause = false; // the on-screen Pause was tapped: taken as the pause button on the next frame
  private prefs = loadPrefs();
  private stack: string[] = [];
  private tab = 0;
  private ctlTab = 0; // controls: 0 controller, 1 keyboard
  private binding: { device: Device; action: BindAction } | null = null;
  private bindBox: HTMLElement | null = null;
  private closing = false; // menus are shut but the button that shut them is still down
  private attract = false; // the title's background match is running
  private attractRestart = 0;
  private tutorial = false;
  private afterTutorial: (() => void) | null = null;
  private endTimer = 0;
  private endInfo = { winner: 0, overtime: false };
  private shift = 0;
  private shiftApplied = 0;
  private saveIn = 0;
  private basePixelRatio = 1;
  private nowPlayingShown = '';
  private ready = false;
  private credits: Credits | null = null;
  private creditsFailed = false;
  // online
  private net: Online | null = null;
  private netDirty = false;
  private netSeen = { phase: '', active: false, hostId: '', code: '', sig: '' };
  private netNames = new Map<string, string>();
  private lastCode = ''; // the room this page was last in (for Rejoin)
  private tryCode = ''; // the code last typed
  private retry: (() => Promise<void>) | null = null;
  private joinWait = 0;
  private inviteText = '';
  private inviteCopied = false;
  private code = new CodePad();
  private marks = new Marks();
  private signal!: Signal;
  private plate!: HTMLElement; // the parked car's name card (title and Garage)
  private carsSeen = 0;
  private netToast!: NetToast;

  // ---- for tests ----
  get screen(): string {
    return this.stack[this.stack.length - 1] ?? '';
  }
  get focusId(): string {
    return this.menu.visible ? this.menu.focusedId() : '';
  }

  init(game: Game): void {
    this.game = game;
    setBinds(game.settings.binds);
    const root = document.createElement('div');
    root.className = 'kui dev-keys';
    const q = new URLSearchParams(location.search);
    if (q.has('manual') && q.get('uianim') !== '1') {
      motion.on = false;
      root.classList.add('instant');
    }
    game.hud.querySelector('.kui')?.remove();
    game.hud.appendChild(root);
    this.root = root;
    this.hud = new Hud(root);
    this.chat = new Chat(root);
    this.ob = new Onboarding(root);
    this.touch = new TouchControls(root, game);
    this.touch.onPause = () => { this.touchPause = true; };
    // the console's guide came up over a match: pause it underneath (taken as the pause button on the next frame)
    window.addEventListener('tuckzed:guide', (e) => { if ((e as CustomEvent<{ open: boolean }>).detail.open && !this.menu.visible) this.touchPause = true; });
    this.menu = new MenuView(root, (n) => this.sfx(n));
    this.menu.onPointer = () => { game.input.usingPad = false; };
    this.ob.onDone = () => this.finishTutorial();
    this.signal = new Signal(root);
    this.plate = document.createElement('div');
    this.plate.className = 'car-plate';
    root.appendChild(this.plate);
    this.netToast = new NetToast(root);
    this.listenCodeEntry();
    this.hud.reset(game, true);
    this.basePixelRatio = game.bundle.renderer.getPixelRatio();
    if (game.settings.video.resolutionScale !== 1) this.applyVideo();
    (window as unknown as { __ui: Ui }).__ui = this;
    document.addEventListener('fullscreenchange', () => { if (this.screen === 'settings') this.menu.refresh(); });
    this.ready = true;
    const wantTitle = q.get('ui') === 'title' || (!q.has('manual') && !q.has('mode') && q.get('ui') !== 'play');
    if (wantTitle) this.goTitle();
  }

  private ballCamSeen = 0;
  private sound(): SoundHooks | null {
    return (this.game.systems.find((s) => 'ui' in s) as SoundHooks | undefined) ?? null;
  }
  private sfx(name: string): void {
    try {
      this.sound()?.ui?.(name);
    } catch {
      // the sound system is optional
    }
  }
  private savePrefs(): void {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      // ignore
    }
  }

  // ---- flow ----
  private open(id: string): void {
    if (id === 'controls') this.ctlTab = this.game.input.usingPad ? 0 : 1; // opens on the device in hand
    this.stack.push(id);
    this.render();
  }
  private back(): void {
    this.flushSettings();
    this.stack.pop();
    if (this.stack.length) this.render();
    else this.closeMenus();
  }
  private render(keep = false, focusId?: string): void {
    const id = this.screen;
    if (!id) return;
    this.game.menuOpen = true;
    this.closing = false;
    this.game.showMode = id === 'garage' ? 'garage' : 'title';
    this.menu.show(this.build(id), { keep, focusId });
    this.updateMusic();
    this.showPlate();
    if (id === 'join') this.code.attach(this.root);
    this.marks.bind(this.root);
  }
  private closeMenus(): void {
    this.flushSettings();
    this.stack = [];
    this.menu.hide();
    this.showPlate();
    this.closing = true; // the game takes input again once accept/back are let go
  }

  private goTitle(): void {
    this.tutorial = false;
    this.ob.stop();
    this.hud.suppressStrip = false;
    this.endTimer = 0;
    this.startAttract();
    this.game.paused = false;
    this.stack = ['title'];
    this.render();
  }
  // Behind the title: the player's car parked on the pitch, as in a showroom (game/showroom.ts). Patch's game ran a bot
  // match here.
  private startAttract(): void {
    const g = this.game;
    this.attract = true;
    this.attractRestart = 0;
    g.startShowroom();
  }
  // The parked car's name card, bottom right: on the title its name, in the Garage the car in focus and its credit.
  private shownSig = '';
  private showPlate(): void {
    const g = this.game;
    const screen = this.screen;
    const on = g.showroom && this.menu.visible && (screen === 'title' || screen === 'garage');
    const hooks = g as unknown as GameHooks;
    const slug = g.previewCar ?? (hooks.carChoices?.includes(g.playerCar) ? g.playerCar : hooks.carChoices?.[0] ?? '');
    const info = hooks.carInfo?.[slug];
    const cars = hooks.carChoices ?? [];
    const garage = screen === 'garage';
    const sig = on ? `${screen}|${slug}|${cars.length}|${g.playerCar}` : '';
    if (sig === this.shownSig) return;
    this.shownSig = sig;
    this.plate.classList.toggle('on', on && !!slug);
    this.plate.classList.toggle('big', garage);
    if (!on || !slug) return;
    const esc = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
    const name = info?.name ?? carName(slug);
    const using = slug === g.playerCar || (!cars.includes(g.playerCar) && slug === cars[0]);
    const kick = garage ? (using ? 'Your car' : `${cars.indexOf(slug) + 1} of ${cars.length}`) : 'Your car';
    const credit = garage && info?.by ? `<div class="cp-by">Model by ${esc(info.by)}${info.licence ? ` · ${esc(info.licence)}` : ''}</div>` : '';
    this.plate.innerHTML = `<div class="cp-k">${esc(kick)}</div><div class="cp-n">${esc(name)}</div>${credit}`;
  }
  private pause(): void {
    this.game.paused = true;
    this.stack = ['pause'];
    this.render(false, 'resume');
    this.sfx('select');
  }
  private resume(): void {
    this.closeMenus();
  }

  // Every mode starts at once (blendi, 2026-11-25: "let them get straight in"); How to play is on the title menu
  // for whoever wants it, and nobody is asked first.
  private begin(run: () => void): void {
    run();
  }
  private startMatch(): void {
    const g = this.game;
    this.attract = false;
    this.tutorial = false;
    g.paused = false;
    g.start({ mode: 'match', teamSize: this.prefs.teamSize, botSkill: BOT_LEVELS[this.prefs.bot][1], unlimitedBoost: false });
    g.ballCam = true;
    this.closeMenus();
  }
  private startFreeplay(): void {
    const g = this.game;
    this.attract = false;
    this.tutorial = false;
    g.paused = false;
    g.start({ mode: 'freeplay', unlimitedBoost: this.prefs.unlimited });
    this.closeMenus();
  }
  private startTutorial(): void {
    const g = this.game;
    this.attract = false;
    this.tutorial = true;
    g.paused = false;
    g.start({ mode: 'freeplay', unlimitedBoost: false });
    this.hud.suppressStrip = true;
    this.ob.begin(g);
    this.closeMenus();
  }
  private finishTutorial(): void {
    this.tutorial = false;
    this.ob.stop();
    this.hud.suppressStrip = false;
    this.prefs.onboarded = true;
    this.savePrefs();
    const next = this.afterTutorial;
    this.afterTutorial = null;
    if (next) next();
    else this.goTitle();
  }
  private restart(): void {
    if (this.tutorial) this.startTutorial();
    else if (this.game.options.mode === 'match') this.startMatch();
    else this.startFreeplay();
  }

  // ---- screens ----
  private build(id: string): ScreenDef {
    const g = this.game;
    const p = this.prefs;
    const btn = (bid: string, label: string, act: () => void, primary = false): Item => ({ kind: 'button', id: bid, label, act, primary });
    const back = (): void => this.back();
    const hooks = g as unknown as GameHooks;
    // the car models the game has loaded (it remembers the pick itself)
    const cars = hooks.carChoices ?? [];
    // (in the plain game the car is chosen in the Garage; Fantasy mode picks its character here)
    const carItem: Item[] = hooks.fantasy && typeof hooks.setPlayerCar === 'function' && cars.length > 1 ? [{
      kind: 'choice', id: 'car', label: hooks.fantasy ? 'Play as' : 'Car', options: cars.map(carName),
      get: () => Math.max(0, cars.indexOf(hooks.playerCar ?? '')),
      set: (i) => hooks.setPlayerCar?.(cars[i]),
    }] : [];
    // Fantasy mode: the players as characters, or the plain game with its cars (game.ts setFantasy)
    const fantasyItem: Item[] = hooks.hasFantasy ? [{
      kind: 'choice', id: 'fantasy', label: 'Fantasy mode', options: ['Off', 'On'],
      get: () => (hooks.fantasy ? 1 : 0),
      set: (i) => hooks.setFantasy?.(i === 1),
    }] : [];
    switch (id) {
      case 'title':
        return {
          id, title: 'Kickoff', layout: 'side', wordmark: true, hints: fantasyItem.length ? ['move', 'adjust', 'select'] : ['move', 'select'],
          items: [
            btn('match', 'Play match', () => this.open('match')),
            ...(this.net?.available ? [btn('online', 'Online', () => this.open('online'))] : []),
            // straight in: unlimited boost is switched inside free play (pause), and with one car there is nothing to pick
            // (asked when pressed: the bodies may load after this screen is built)
            btn('freeplay', 'Free play', () => (hooks.fantasy && (hooks.carChoices ?? []).length > 1 ? this.open('freeplay') : this.begin(() => this.startFreeplay()))),
            btn('garage', 'Garage', () => this.open('garage')),
            btn('music', 'Music', () => this.open('music')),
            ...fantasyItem,
            btn('settings', 'Settings', () => this.open('settings')),
            btn('controls', 'Controls', () => this.open('controls')),
            btn('howto', 'How to play', () => { this.afterTutorial = null; this.startTutorial(); }),
            btn('credits', 'Credits', () => this.open('credits')),
            // tuckzed: back to the launcher this copy lives in (/games/kickoff/ → /)
            btn('home', "tuckzed", () => location.assign(new URL('../../', location.href).href)),
          ],
        };
      case 'match':
        return {
          id, title: 'Play match', layout: 'side', back, hints: ['move', 'adjust', 'select', 'back'],
          items: [
            { kind: 'choice', id: 'teamSize', label: 'Team size', options: ['1v1', '2v2', '3v3'], get: () => p.teamSize - 1, set: (i) => { p.teamSize = (i + 1) as 1 | 2 | 3; this.savePrefs(); } },
            { kind: 'choice', id: 'bot', label: 'Bot level', options: BOT_LEVELS.map((b) => b[0]), get: () => p.bot, set: (i) => { p.bot = i; this.savePrefs(); } },
            ...carItem,
            btn('start', 'Start', () => this.begin(() => this.startMatch()), true),
          ],
        };
      case 'garage': {
        // every car loaded so far, one to a line: the one in focus is parked on the pitch; Select drives it from now on
        const name = (slug: string): string => hooks.carInfo?.[slug]?.name ?? carName(slug);
        const mine = cars.includes(g.playerCar) ? g.playerCar : cars[0];
        return {
          id, title: 'Garage', kicker: 'Choose your car', layout: 'side', startOn: mine,
          back: () => { g.preview(null); this.back(); },
          hints: ['move', ['accept', 'Drive this car'], 'back'],
          onFocus: (slug) => { if (cars.includes(slug)) { g.preview(slug === g.playerCar ? null : slug); this.showPlate(); } },
          items: cars.map((slug) => btn(slug, name(slug), () => {
            g.setPlayerCar(slug);
            g.preview(null);
            this.sfx('select');
            this.render(true, slug);
          }, false)).map((it) => (it.id === mine ? { ...it, note: 'In use' } : it)),
        };
      }
      case 'freeplay':
        return {
          id, title: 'Free play', layout: 'side', back, hints: ['move', 'adjust', 'select', 'back'],
          items: [
            ...carItem,
            btn('start', 'Start', () => this.begin(() => this.startFreeplay()), true),
          ],
        };
      case 'pause': {
        const m = g.match;
        const net = this.net;
        if (net && net.active) {
          // online the match goes on behind the menu, and nothing here starts anything else
          return {
            id, title: 'Match live', kicker: `${TEAM_NAME[0]} ${m.score[0]} – ${m.score[1]} ${TEAM_NAME[1]}`, layout: 'side', back: () => this.resume(),
            items: [
              btn('resume', 'Resume', () => this.resume()),
              btn('settings', 'Settings', () => this.open('settings')),
              btn('controls', 'Controls', () => this.open('controls')),
              btn('music', 'Music', () => this.open('music')),
              btn('leave', 'Leave match', () => net.leave()),
            ],
          };
        }
        const kicker = this.tutorial ? 'How to play' : m.mode === 'match' ? `${TEAM_NAME[0]} ${m.score[0]} – ${m.score[1]} ${TEAM_NAME[1]}` : 'Free play';
        const snd = this.sound();
        const track = this.trackName();
        this.nowPlayingShown = track;
        return {
          id, title: 'Paused', kicker, layout: 'side', back: () => this.resume(), hints: m.mode === 'freeplay' && !this.tutorial ? ['move', 'adjust', 'select', 'back'] : undefined,
          body: track ? `<div class="np-chip">${ICON.note}<span class="np-t">${track.replace(/[<&]/g, '')}</span></div>` : '',
          items: [
            btn('resume', 'Resume', () => this.resume()),
            btn('restart', 'Restart', () => this.restart()),
            // free play: unlimited boost switches here, at once (blendi, 2026-11-24: not a choice made before going in)
            ...(m.mode === 'freeplay' && !this.tutorial ? [{
              kind: 'choice', id: 'unlimited', label: 'Unlimited boost', options: ['On', 'Off'], get: () => (g.player.unlimitedBoost ? 0 : 1),
              set: (i: number) => { const on = i === 0; g.setUnlimitedBoost(on); p.unlimited = on; this.savePrefs(); },
            } as Item] : []),
            ...(this.tutorial ? [btn('skipTutorial', 'Skip tutorial', () => this.finishTutorial())] : []),
            btn('settings', 'Settings', () => this.open('settings')),
            btn('controls', 'Controls', () => this.open('controls')),
            ...(typeof snd?.musicState === 'function' ? [btn('music', 'Music', () => this.open('music'))] : []),
            btn('credits', 'Credits', () => this.open('credits')),
            btn('menu', 'Main menu', () => this.goTitle()),
          ],
        };
      }
      case 'end': {
        const m = g.match;
        const won = this.endInfo.winner === g.player.team;
        const l = g.player.team, r = 1 - l;
        const cls = ['blue', 'orange'];
        const def: ScreenDef = {
          id, title: won ? 'Victory' : 'Defeat', kicker: this.endInfo.overtime ? 'Overtime' : 'Full time', layout: 'center', hints: ['move', 'select'],
          body: `<div class="end-score"><div class="es-side ${cls[l]}"><span class="es-team">${TEAM_NAME[l]}</span><span class="es-n">${m.score[l]}</span></div>
            <i class="es-dash"></i><div class="es-side ${cls[r]}"><span class="es-n">${m.score[r]}</span><span class="es-team">${TEAM_NAME[r]}</span></div></div>`
            + (m.mvp >= 0 ? `<div class="end-mvp"><i>MVP</i><span>${this.hud.nameFor(g, m.mvp)}</span></div>` : '')
            + statsTable(g, (c) => this.hud.nameFor(g, c), m.mvp, (c) => this.hud.isBot(g, c)),
          items: this.net && this.net.active
            ? (this.net.state.host ? [btn('rematch', 'Rematch', () => this.net?.start(), true), btn('lobby', 'Lobby', () => this.net?.toLobby())] : [btn('leave', 'Leave', () => this.net?.leave())])
            : [btn('again', 'Play again', () => this.startMatch(), true), btn('menu', 'Menu', () => this.goTitle())],
        };
        if (this.net && this.net.active && !this.net.state.host) {
          def.body += `<div class="net-line">${MARKS}<span>Waiting for host</span></div>`;
          def.hints = ['select'];
        }
        return def;
      }
      case 'online': case 'friends': case 'quickpick': case 'join': case 'joining': case 'lobby': case 'quick': case 'neterr':
        return this.netScreen(id);
      case 'credits':
        this.loadCredits();
        return { id, title: 'Credits', layout: 'wide', back, hints: ['scroll', 'back'], items: [], body: this.creditsBody() };
      case 'controls':
        return this.controlsScreen();
      case 'music':
        return this.musicScreen();
      default:
        return this.settingsScreen();
    }
  }

  // ---- controls: rebinding, one list per device ----
  private controlsScreen(): ScreenDef {
    const dev: Device = this.ctlTab === 0 ? 'pad' : 'keys';
    const items: Item[] = [
      { kind: 'tabs', id: 'tabs', tabs: ['Controller', 'Keyboard'], get: () => this.ctlTab, set: (i) => { this.ctlTab = i; this.render(true, this.menu.focusedId() === 'tabs' ? 'tabs' : undefined); } },
    ];
    // at the top, so it is in view without scrolling
    items.push({ kind: 'button', id: 'defaults', label: 'Reset to default', act: () => {
      const d = defaultBinds();
      if (dev === 'pad') this.game.settings.binds.pad = d.pad;
      else this.game.settings.binds.keys = d.keys;
      this.bindsChanged();
    } });
    if (dev === 'pad') {
      // a ready-made layout, which stick does what, and which way is nose up (tuckzed)
      const s = this.game.settings;
      const names = [...PAD_LAYOUTS.map((l) => l.name), 'Custom'];
      items.push({ kind: 'choice', id: 'layout', label: 'Button layout', options: names,
        get: () => { const m = matchLayout(s.binds.pad); return m < 0 ? names.length - 1 : m; },
        set: (i) => { if (i < PAD_LAYOUTS.length) { s.binds.pad = layoutBinds(i); this.bindsChanged(); } } });
      const stickChoice = (id: 'swapSticks' | 'invertPitch', label: string, options: [string, string]): Item => ({ kind: 'choice', id, label, options,
        get: () => (s.controls[id] ? 1 : 0),
        set: (i) => { s.controls[id] = i === 1; saveSettings(s); this.render(true, this.menu.focusedId()); } });
      items.push(stickChoice('swapSticks', 'Steer and aim with', ['Left stick', 'Right stick']));
      items.push(stickChoice('invertPitch', 'Nose up in the air', ['Pull back', 'Push forward']));
    }
    for (const g of BIND_GROUPS) {
      for (const a of g.actions) {
        if (dev === 'pad' && PAD_FIXED.includes(a)) continue;
        items.push({ kind: 'bind', id: a, label: BIND_LABEL[a], glyphs: () => bound(a, dev), act: () => this.startBind(dev, a) });
      }
    }
    return { id: 'controls', title: 'Controls', layout: 'settings', back: () => this.back(), hints: ['move', 'select', 'tabs', 'back'], items, startOn: 'forward' };
  }

  private startBind(device: Device, action: BindAction): void {
    this.binding = { device, action };
    if (!this.bindBox) {
      const box = document.createElement('div');
      box.className = 'bind-box';
      this.root.appendChild(box);
      this.bindBox = box;
    }
    const cancel = device === 'pad' ? prompt('pause', 'pad') : prompt('back', 'keys');
    this.bindBox.innerHTML = `<div class="bind-card"><div class="bind-t">${BIND_LABEL[action]}</div><div class="bind-q">${device === 'pad' ? 'Press a button' : 'Press a key'}</div><div class="bind-c">${cancel}<span>Cancel</span></div></div>`;
    this.bindBox.classList.add('on');
    this.game.input.listen(device, (code) => {
      this.bindBox?.classList.remove('on');
      this.binding = null;
      if (code === null) return;
      const b = this.game.settings.binds;
      const list = (device === 'pad' ? b.pad[action] : b.keys[action]) as (string | number)[];
      // the new button takes the first place; a second one stays unless it is the same
      const next = [code, ...list.slice(1).filter((x) => x !== code)];
      if (device === 'pad') b.pad[action] = next as number[];
      else b.keys[action] = next as string[];
      this.bindsChanged();
    });
  }

  private bindsChanged(): void {
    setBinds(this.game.settings.binds);
    saveSettings(this.game.settings);
    refreshPrompts(this.root);
    if (this.screen === 'controls') this.render(true, this.menu.focusedId());
  }

  private trackName(): string {
    const np = this.sound()?.nowPlaying;
    if (!np) return '';
    if (typeof np === 'string') return np;
    const o = np as { title?: string; name?: string; artist?: string };
    const t = o.title ?? o.name ?? '';
    return o.artist && t ? `${t} · ${o.artist}` : t;
  }

  // ---- the music player: what's playing, the buttons of a player, and every track to pick from
  private musicScreen(): ScreenDef {
    const snd = this.sound();
    const s = this.game.settings;
    const now = (): MusicNow | null => snd?.musicState?.() ?? null;
    const act = (f: (() => void) | undefined) => (): void => { try { f?.(); } catch { /* optional */ } this.updateMusic(); };
    const tracks = snd?.tracks ?? [];
    return {
      id: 'music', title: 'Music', layout: 'settings', back: () => this.back(), hints: ['move', 'adjust', 'select', 'back'],
      body: `<div class="mp" aria-live="polite">
          <div class="mp-art">${ICON.note}<i class="mp-eq"><b></b><b></b><b></b></i></div>
          <div class="mp-info"><div class="mp-t"></div><div class="mp-a"></div>
            <div class="mp-bar"><i class="mp-fill"></i></div>
            <div class="mp-time"><span class="mp-at"></span><span class="mp-dur"></span></div></div></div>`,
      items: [
        { kind: 'button', id: 'mpToggle', label: now()?.paused ? 'Play' : 'Pause', act: act(snd?.toggleMusic?.bind(snd)), primary: true },
        { kind: 'button', id: 'mpNext', label: 'Next track', act: act(snd?.next?.bind(snd)) },
        { kind: 'button', id: 'mpPrev', label: 'Previous track', act: act(snd?.prevTrack?.bind(snd)) },
        { kind: 'choice', id: 'mpShuffle', label: 'Order', options: ['In order', 'Shuffle'], get: () => (now()?.shuffle ? 1 : 0), set: (i) => snd?.setShuffle?.(i === 1) },
        {
          kind: 'slider', id: 'music', label: 'Volume', min: 0, max: 1, step: 0.05, fmt: pct,
          get: () => s.audio.music, set: (v) => { s.audio.music = v; this.changed('audio', 'music'); },
        },
        ...tracks.map((t): Item => ({ kind: 'button', id: `trk:${t.file}`, label: t.title, note: t.author, act: act(() => snd?.playTrack?.(t.file)) })),
      ],
    };
  }

  // Keep the player's screen up to date (called every frame while it's open, and after a press).
  private updateMusic(): void {
    if (this.screen !== 'music') return;
    const st = this.sound()?.musicState?.() ?? null;
    const q = <T extends HTMLElement>(sel: string): T | null => this.root.querySelector<T>(sel);
    const set = (sel: string, text: string): void => { const n = q(sel); if (n && n.textContent !== text) n.textContent = text; };
    const t = st?.track;
    set('.mp-t', t ? t.title : 'No music yet');
    set('.mp-a', t ? t.author : 'It starts with your first press.');
    set('.mp-at', st && t ? clock(st.at) : '');
    set('.mp-dur', st && t && st.duration ? clock(st.duration) : '');
    const fill = q('.mp-fill');
    if (fill) fill.style.transform = `scaleX(${st && st.duration ? Math.min(1, st.at / st.duration).toFixed(4) : 0})`;
    q('.mp')?.classList.toggle('paused', !st || st.paused);
    set('.mi[data-id="mpToggle"] .mi-l', st && !st.paused ? 'Pause' : 'Play');
    this.root.querySelectorAll<HTMLElement>('.mi[data-id^="trk:"]').forEach((n) => n.classList.toggle('playing', !!t && n.dataset.id === `trk:${t.file}`));
  }

  private settingsScreen(): ScreenDef {
    const s = this.game.settings;
    const slider = <G extends keyof Settings>(group: G, key: keyof Settings[G] & string, label: string, min: number, max: number, step: number, fmt: (v: number) => string): Item => ({
      kind: 'slider', id: key, label, min, max, step, fmt,
      get: () => s[group][key] as unknown as number,
      set: (v) => { (s[group] as Record<string, unknown>)[key] = v; this.changed(group, key); },
    });
    const choice = <G extends keyof Settings>(group: G, key: keyof Settings[G] & string, label: string, options: string[], values: unknown[]): Item => ({
      kind: 'choice', id: key, label, options,
      get: () => Math.max(0, values.indexOf(s[group][key])),
      set: (i) => { (s[group] as Record<string, unknown>)[key] = values[i]; this.changed(group, key); },
    });
    const onOff = <G extends keyof Settings>(group: G, key: keyof Settings[G] & string, label: string): Item => choice(group, key, label, ['Off', 'On'], [false, true]);
    let items: Item[];
    if (this.tab === 0) {
      items = [
        slider('camera', 'fov', 'Field of view', 60, 110, 1, int),
        slider('camera', 'distance', 'Distance', 100, 400, 10, int),
        slider('camera', 'height', 'Height', 40, 200, 10, int),
        slider('camera', 'angle', 'Angle', -15, 0, 1, int),
        slider('camera', 'stiffness', 'Stiffness', 0, 1, 0.05, dec(2)),
        slider('camera', 'swivelSpeed', 'Swivel speed', 1, 10, 0.1, dec(1)),
        slider('camera', 'transitionSpeed', 'Transition speed', 1, 2, 0.05, dec(2)),
        onOff('camera', 'shake', 'Camera shake'),
        choice('camera', 'ballCamToggle', 'Ball camera', ['Toggle', 'Hold'], [true, false]),
        onOff('camera', 'invertSwivel', 'Invert swivel'),
      ];
    } else if (this.tab === 1) {
      items = [
        slider('controls', 'steeringSensitivity', 'Steering sensitivity', 1, 10, 0.01, dec(2)),
        slider('controls', 'aerialSensitivity', 'Aerial sensitivity', 1, 10, 0.01, dec(2)),
        slider('controls', 'deadzone', 'Controller deadzone', 0, 0.75, 0.01, dec(2)),
        slider('controls', 'dodgeDeadzone', 'Dodge deadzone', 0.1, 1, 0.01, dec(2)),
        onOff('controls', 'vibration', 'Vibration'),
        onOff('controls', 'landingAssist', 'Landing help'),
        onOff('controls', 'smoothSteer', 'Smooth key steering'),
        onOff('controls', 'autoRecover', 'Get back up by itself'),
      ];
    } else if (this.tab === 2) {
      items = [
        slider('audio', 'master', 'Master', 0, 1, 0.05, pct),
        slider('audio', 'sfx', 'Effects', 0, 1, 0.05, pct),
        slider('audio', 'music', 'Music', 0, 1, 0.05, pct),
        slider('audio', 'crowd', 'Crowd', 0, 1, 0.05, pct),
      ];
    } else {
      items = [
        (() => {
          // choosing a tier (or Auto again) is remembered as the player's own pick
          const q = choice('video', 'quality', 'Quality', ['Auto', 'Low', 'Medium', 'High'], ['auto', 'low', 'medium', 'high']);
          const set = (q as { set: (i: number) => void }).set;
          (q as { set: (i: number) => void }).set = (i) => { s.video.qualityPicked = true; set(i); };
          return q;
        })(),
        slider('video', 'resolutionScale', 'Resolution scale', 0.5, 1, 0.05, pct),
        choice('video', 'awards', 'Awards', ['Off', 'Default', 'All'], ['off', 'default', 'all']),
        // not a stored setting: the row shows what the browser says, and a refused request leaves it as it was
        { kind: 'choice', id: 'fullscreen', label: 'Fullscreen', options: ['Off', 'On'], get: () => (document.fullscreenElement ? 1 : 0), set: (i) => this.setFullscreen(i === 1) },
      ];
    }
    const group = (['camera', 'controls', 'audio', 'video'] as const)[this.tab];
    return {
      id: 'settings', title: 'Settings', layout: 'settings', back: () => this.back(), hints: ['move', 'adjust', 'tabs', 'back'],
      items: [
        { kind: 'tabs', id: 'tabs', tabs: [...TABS], get: () => this.tab, set: (i) => { this.tab = i; this.render(true, this.menu.focusedId() === 'tabs' ? 'tabs' : undefined); } },
        ...items,
        { kind: 'button', id: 'reset', label: 'Reset defaults', act: () => {
          Object.assign(s[group], defaultSettings()[group]);
          for (const k of Object.keys(s[group])) this.changed(group, k);
          this.menu.refresh();
        } },
      ],
    };
  }

  // A setting changed: it is already in game.settings (the camera and input read it every frame); apply the rest.
  private changed(group: keyof Settings, key: string): void {
    const g = this.game;
    const s = g.settings;
    this.saveIn = 0.25;
    if (group === 'controls' && key === 'dodgeDeadzone') (g.player.config as { dodgeDeadzone: number }).dodgeDeadzone = s.controls.dodgeDeadzone;
    if (group === 'controls' && key === 'vibration' && s.controls.vibration) g.input.rumble(0.5, 0.5, 140);
    if (group === 'video') this.applyVideo();
    if (group === 'audio') {
      try {
        this.sound()?.applySettings?.(s);
      } catch {
        // optional
      }
    }
    window.dispatchEvent(new CustomEvent('carball:settings', { detail: { group, key } }));
  }
  // Browsers only enter fullscreen from a key or a click; a pad press may be refused, which is caught here.
  private setFullscreen(on: boolean): void {
    if (on === !!document.fullscreenElement) return;
    try {
      const r = (window as unknown as { __toggleFullscreen?: () => unknown }).__toggleFullscreen?.();
      if (r instanceof Promise) r.catch(() => {});
    } catch {
      // refused: the row keeps showing the true state
    }
  }
  private applyVideo(): void {
    const g = this.game;
    const v = g.settings.video;
    const b = g.bundle as unknown as BundleHooks;
    try {
      if (typeof b.applyVideo === 'function') {
        b.applyVideo(v);
        return;
      }
      b.setQuality?.(v.quality);
      const r = g.bundle.renderer;
      const pr = this.basePixelRatio * v.resolutionScale;
      if (Math.abs(r.getPixelRatio() - pr) > 1e-3) {
        r.setPixelRatio(pr);
        g.bundle.resize();
        window.dispatchEvent(new Event('resize'));
      }
    } catch (e) {
      console.warn('video settings not applied', e);
    }
  }
  private flushSettings(): void {
    if (this.saveIn > 0) {
      this.saveIn = 0;
      saveSettings(this.game.settings);
    }
  }

  // ---- credits (public/credits.json; whatever sections it holds are shown) ----
  private loadCredits(): void {
    fetch('./credits.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: Credits) => {
        const changed = JSON.stringify(d) !== JSON.stringify(this.credits);
        this.credits = d;
        this.creditsFailed = false;
        if (changed && this.screen === 'credits') this.render(true);
      })
      .catch(() => {
        if (this.credits) return;
        this.creditsFailed = true;
        if (this.screen === 'credits') this.render(true);
      });
  }
  private creditsBody(): string {
    const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
    const sections = Array.isArray(this.credits?.sections) ? this.credits.sections : [];
    let inner: string;
    if (!sections.length) {
      inner = `<p class="cr-note">${this.creditsFailed ? 'Credits unavailable' : 'Loading'}</p>`;
    } else {
      inner = sections.map((sec) => {
        const items = (Array.isArray(sec.items) ? sec.items : []).map((it) => {
          const url = typeof it.url === 'string' && /^https?:\/\//i.test(it.url) ? it.url : '';
          const shown = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
          return `<div class="cr-item"><div class="cr-top"><b>${esc(it.name)}</b>${it.licence ? `<span class="cr-lic">${esc(it.licence)}</span>` : ''}</div>
            ${it.by ? `<div class="cr-by">${esc(it.by)}</div>` : ''}
            ${url ? `<a class="cr-url" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(shown)}</a>` : ''}</div>`;
        }).join('');
        return `<section><h2>${esc(sec.title)}</h2><div class="cr-grid">${items}</div></section>`;
      }).join('');
    }
    return `<div class="cr"><div class="m-scroll"><div class="cr-inner">${inner}</div></div><div class="m-scrollbar"><i></i></div></div>`;
  }

  // The pad drawn as line art (our own generic shape) with a labelled line to each control.
  private padDiagram(): string {
    const T = (x: number, y: number, anchor: string, name: string, label: string, sub = ''): string =>
      `<text x="${x}" y="${y}" text-anchor="${anchor}" class="pd-l">${name ? `<tspan class="pd-n">${name}</tspan><tspan dx="12">${label}</tspan>` : label}</text>`
      + (sub ? `<text x="${x}" y="${y + 25}" text-anchor="${anchor}" class="pd-s">${sub}</text>` : '');
    const L = (pts: string, cx: number, cy: number): string => `<polyline points="${pts}" class="pd-line"/><circle cx="${cx}" cy="${cy}" r="3.6" class="pd-dot"/>`;
    const face = (x: number, y: number, shape: string): string => `<circle cx="${x}" cy="${y}" r="15.5" class="pd-btn"/><g transform="translate(${x} ${y})" class="pd-sym">${shape}</g>`;
    const stickAt = (x: number, y: number): string => `<circle cx="${x}" cy="${y}" r="30" class="pd-btn"/><circle cx="${x}" cy="${y}" r="19" class="pd-cap"/>`;
    return `<svg class="pd" viewBox="0 0 1120 440" aria-hidden="true">
      <path class="pd-trig" d="M378 118v-14a10 10 0 0 1 10-10h38a10 10 0 0 1 10 10v14Z"/><path class="pd-trig" d="M684 118v-14a10 10 0 0 1 10-10h38a10 10 0 0 1 10 10v14Z"/>
      <rect class="pd-btn" x="366" y="122" width="84" height="15" rx="7"/><rect class="pd-btn" x="670" y="122" width="84" height="15" rx="7"/>
      <path class="pd-body" d="M560 142H680C720 142 752 150 766 180C790 230 806 300 800 360C797 392 782 408 762 408C742 408 730 394 718 370C708 350 696 322 660 322H460C424 322 412 350 402 370C390 394 378 408 358 408C338 408 323 392 320 360C314 300 330 230 354 180C368 150 400 142 440 142Z"/>
      <rect class="pd-mid" x="522" y="158" width="76" height="52" rx="10"/>
      <path class="pd-btn" d="M406 181h16v26h26v16h-26v26h-16v-26h-26v-16h26Z"/>
      <rect class="pd-btn" x="492" y="170" width="13" height="24" rx="6.5"/><rect class="pd-btn" x="615" y="170" width="13" height="24" rx="6.5"/>
      ${stickAt(490, 282)}${stickAt(630, 282)}
      ${face(706, 179, '<path d="M0-7.5 6.8 4.6H-6.8Z"/>')}${face(742, 215, '<circle r="6.2"/>')}${face(706, 251, '<path d="M-5.4-5.4 5.4 5.4M5.4-5.4-5.4 5.4"/>')}${face(670, 215, '<rect x="-5.6" y="-5.6" width="11.2" height="11.2" rx="0.8"/>')}
      ${L('262,84 378,104', 378, 104)}${T(250, 92, 'end', 'L2', 'Brake / reverse', 'Air roll in the air')}
      ${L('262,160 366,131', 366, 131)}${T(250, 168, 'end', 'L1', 'Roll left')}
      ${L('262,222 380,215', 380, 215)}${T(250, 230, 'end', 'D-pad', 'Menus')}
      ${L('262,296 461,286', 461, 286)}${T(250, 304, 'end', 'Left stick', 'Steer', 'Pitch and yaw in the air')}
      ${T(250, 392, 'end', '', 'Dodge', 'Direction + jump in the air')}
      ${L('858,84 742,104', 742, 104)}${T(870, 92, 'start', 'R2', 'Drive')}
      ${L('858,136 754,131', 754, 131)}${T(870, 144, 'start', 'R1', 'Roll right')}
      ${L('858,186 806,186 721,180', 721, 180)}${T(870, 194, 'start', '', 'Ball camera')}
      ${L('858,236 816,236 757,217', 757, 217)}${T(870, 244, 'start', '', 'Boost')}
      ${L('858,286 816,286 720,256', 720, 256)}${T(870, 294, 'start', '', 'Jump', 'Skips a replay')}
      ${L('858,350 670,350 670,231', 670, 231)}${T(870, 358, 'start', '', 'Powerslide')}
      ${L('858,400 630,400 630,312', 630, 312)}${T(870, 408, 'start', 'Right stick', 'Look', 'Press for rear view')}
      ${L('498,62 498,170', 498, 170)}${T(512, 50, 'end', 'Share', 'Reset ball')}
      ${L('622,62 622,170', 622, 170)}${T(608, 50, 'start', 'Options', 'Pause')}
    </svg>`;
  }

  private controlsBody(): string {
    const P = (a: Action, d: Device): string => prompt(a, d);
    const set = (d: Device): string => {
      const row = (label: string, glyphs: string, note = ''): string =>
        `<div class="ctl-row"><span class="ctl-l">${label}${note ? `<em>${note}</em>` : ''}</span><span class="ctl-g">${glyphs}</span></div>`;
      const card = (title: string, rows: string): string => `<div class="ctl-card"><h2>${title}</h2>${rows}</div>`;
      return `<div class="ctl-set ${d}">
        ${card('On the ground', row('Drive', P('drive', d)) + row('Brake / reverse', P('brake', d)) + row('Steer', P('steer', d)) + row('Jump', P('jump', d)) + row('Boost', P('boost', d)) + row('Powerslide', P('powerslide', d)))}
        ${card('In the air', row('Pitch / yaw', P('airSteer', d)) + row('Air roll', P('airRoll', d), 'Hold') + row('Roll left', P('airRollLeft', d)) + row('Roll right', P('airRollRight', d)) + row('Dodge', P('dodge', d)) + row('Double jump', P('doubleJump', d)))}
        ${card('Camera and match', row('Ball camera', P('ballCam', d)) + row('Look', P('look', d)) + row('Rear view', P('rearView', d)) + row('Pause', P('pause', d)) + row('Reset ball', P('resetBall', d), 'Free play') + row('Skip replay', P('skip', d)) + (d === 'keys' ? row('Fullscreen', P('fullscreen', d)) : ''))}
      </div>`;
    };
    return `<div class="ctl-dev"><span class="pad">Controller</span><span class="keys">Keyboard</span></div><div class="ctl-set pad diagram">${this.padDiagram()}</div>${set('keys')}`;
  }

  // ---- online ----
  private hookNet(net: Online): void {
    this.net = net;
    this.hud.nameOf = (car) => {
      if (!net.active) return null;
      const id = net.state.seats[car];
      return id ? (net.state.players.find((p) => p.id === id)?.name ?? null) : null;
    };
    net.onChange = () => { this.netDirty = true; };
    // chat: someone else's message, and this page's own (shown at once, sent to everyone else)
    const who = (id: string): { name: string; team: number } => {
      const p = net.state.players.find((x) => x.id === id);
      return { name: p?.name ?? 'Player', team: p?.team ?? -1 };
    };
    this.chat.stamp = () => this.game.match.clockText();
    net.onChat = (from, text, team) => { const w = who(from); this.chat.add(w.name, w.team, text, team); this.sfx('chat'); };
    this.chat.send = (text, team) => {
      const me = net.state.players.find((x) => x.me);
      this.chat.add(me?.name ?? 'You', me?.team ?? -1, text, team);
      net.chat(text, team);
    };
    this.netDirty = true;
    if (this.screen === 'title') this.render(true);
  }
  // Begin a room (make one, quick match or join by code) unless one is already under way.
  private netGo(f: () => Promise<void>, code = ''): void {
    const net = this.net;
    if (!net || net.state.phase !== 'idle') return;
    this.retry = f;
    this.tryCode = code;
    void f();
  }
  private joinCode(): void {
    const net = this.net;
    if (!net || !this.code.full) return;
    const code = this.code.code;
    this.netGo(() => net.join(code), code);
  }
  private async inviteLink(): Promise<void> {
    const net = this.net;
    if (!net) return;
    const r = (await net.invite()) as { link?: string; copied?: boolean } | null;
    this.inviteCopied = !!r?.copied;
    this.inviteText = r?.copied ? 'Link copied' : typeof r?.link === 'string' && r.link ? r.link : 'No link';
    this.netDirty = true;
  }
  private toOnline(): void {
    this.stack = ['title', 'online'];
    this.render();
  }
  // Typing, pasting and clicking on the room code entry.
  private listenCodeEntry(): void {
    // capture: ahead of the game's own keys (F is fullscreen) while a code is typed
    window.addEventListener('keydown', (e) => {
      if (this.screen !== 'join' || e.ctrlKey || e.metaKey || e.altKey) return;
      const m = /^(?:Key([A-Z])|Digit([0-9])|Numpad([0-9]))$/.exec(e.code);
      if (m) {
        this.code.type(m[1] ?? m[2] ?? m[3]);
        this.sfx('click');
      } else if (e.code === 'Backspace') {
        this.code.erase();
        this.sfx('back');
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    window.addEventListener('paste', (e) => {
      if (this.screen !== 'join') return;
      this.code.paste(e.clipboardData?.getData('text') ?? '');
      e.preventDefault();
    });
    this.menu.root.addEventListener('pointerdown', (e) => {
      if (this.screen !== 'join' || e.button !== 0) return;
      const k = (e.target as HTMLElement).closest?.('.cp-key') as HTMLElement | null;
      const key = k?.dataset.key;
      if (!key) return;
      this.code.focusKey(key);
      this.sfx('click');
      if (this.code.press(key) === 'join') this.joinCode();
    });
  }

  // The screens follow the room: joining, its lobby, its match, and out of it again (by choice or not).
  private syncNet(game: Game, dt: number): void {
    const net = this.net as Online;
    const s = net.state;
    const seen = this.netSeen;
    // a rematch: the full-time screen gives way to the new kickoff
    if (net.active && this.screen === 'end' && game.match.phase !== 'ended') {
      this.endTimer = 0;
      this.closeMenus();
    }
    if (this.joinWait > 0) {
      this.joinWait -= dt;
      if (this.joinWait <= 0 && s.phase === 'joining') {
        this.menu.forget('joining');
        this.stack = ['title', 'online', 'joining'];
        this.render();
      }
    }
    if (!this.netDirty && net.active === seen.active) return;
    this.netDirty = false;
    const prevPhase = seen.phase, prevActive = seen.active, prevHost = seen.hostId, prevCode = seen.code;
    const hostP = s.players.find((p) => p.host);
    const hostId = hostP?.id ?? '';
    seen.phase = s.phase;
    seen.active = net.active;
    seen.hostId = hostId;
    seen.code = s.code ?? '';
    if (s.code) this.lastCode = s.code;
    if (s.code && s.code !== prevCode) {
      this.inviteText = '';
      this.netNames.clear();
    }
    // news: someone else hosts now; someone came or went
    if (s.code && s.code === prevCode) {
      if (prevHost && hostId && hostId !== prevHost) this.netToast.say(hostP?.me ? 'You host now' : `${hostP?.name ?? ''} hosts`);
      else {
        for (const p of s.players) if (!this.netNames.has(p.id) && !p.me) this.netToast.say(`${p.name} joined`);
        for (const [id, name] of this.netNames) if (!s.players.some((p) => p.id === id)) this.netToast.say(`${name} left`);
      }
    }
    this.netNames.clear();
    for (const p of s.players) this.netNames.set(p.id, p.name);

    const sig = JSON.stringify([s.phase, s.code, s.host, s.size, s.quick, s.players, s.seats, this.inviteText]);
    const sigChanged = sig !== seen.sig;
    seen.sig = sig;
    const screen = this.screen;
    switch (s.phase) {
      case 'joining':
        if (prevPhase !== 'joining' && screen !== 'joining') this.joinWait = 0.25;
        break;
      case 'lobby': {
        this.joinWait = 0;
        const id = s.quick ? 'quick' : 'lobby';
        if (screen !== id) {
          if (!this.attract) this.startAttract();
          this.game.paused = false;
          this.endTimer = 0;
          this.menu.forget(id); // a new visit to a lobby starts on its first choice, never on Leave
          this.stack = ['title', 'online', id];
          this.render();
        } else if (sigChanged) this.render(true, this.menu.focusedId());
        break;
      }
      case 'match':
        this.joinWait = 0;
        if (net.active) {
          if (!prevActive) {
            // the match has begun on this page: the computer no longer plays behind the menus
            this.attract = false;
            this.attractRestart = 0;
            this.tutorial = false;
            this.hud.suppressStrip = false;
            this.game.paused = false;
            if (!['pause', 'settings', 'controls', 'end'].includes(screen)) this.closeMenus();
          } else if (sigChanged && (screen === 'end' || screen === 'pause')) this.render(true, this.menu.focusedId());
          if (sigChanged) this.hud.relabel();
        } else if (screen !== 'joining') {
          // in the room, waiting for the host to give this page a car
          this.menu.forget('joining');
          this.stack = ['title', 'online', 'joining'];
          this.render();
        }
        break;
      default:
        this.joinWait = 0;
        if (prevPhase === 'joining' || prevPhase === 'lobby' || prevPhase === 'match') {
          if (!this.attract) this.startAttract();
          this.game.paused = false;
          this.endTimer = 0;
          this.stack = ['title', 'online'];
          if (s.why) this.stack.push('neterr');
          this.menu.forget('neterr');
          this.render();
        }
    }
  }

  private netScreen(id: string): ScreenDef {
    const net = this.net as Online;
    const s = net.state;
    const btn = (bid: string, label: string, act: () => void, primary = false): Item => ({ kind: 'button', id: bid, label, act, primary });
    const back = (): void => this.back();
    const sizes = [1, 2, 3] as const;
    switch (id) {
      case 'online':
        return {
          id, title: 'Online', layout: 'side', back,
          items: [
            btn('friends', 'Play friends', () => this.open('friends')),
            btn('quick', 'Quick match', () => this.open('quickpick')),
            btn('code', 'Join code', () => { this.code.clear(); this.open('join'); }),
          ],
        };
      case 'friends':
        return { id, title: 'Play friends', kicker: 'Online', layout: 'side', back, items: sizes.map((n) => btn(`s${n}`, `${n}v${n}`, () => this.netGo(() => net.create(n)))) };
      case 'quickpick':
        return { id, title: 'Quick match', kicker: 'Online', layout: 'side', back, items: sizes.map((n) => btn(`s${n}`, `${n}v${n}`, () => this.netGo(() => net.quick(n)))) };
      case 'join':
        return { id, title: 'Join code', kicker: 'Online', layout: 'center', back, items: [], body: this.code.html(), hints: ['move', 'select', ['erase', 'Delete'], ['confirm', 'Join'], 'back'] };
      case 'joining': {
        const code = s.code ?? (this.tryCode || net.launch || '');
        return {
          id, title: 'Joining', kicker: code || 'Online', layout: 'center', back: () => net.leave(),
          body: `<div class="net-wait">${MARKS}</div>`, items: [btn('cancel', 'Cancel', () => net.leave())], hints: ['select', ['back', 'Cancel']],
        };
      }
      case 'lobby': {
        const host = s.host;
        const chips: string[] = [];
        if (!host) chips.push(`<span class="lob-chip wait">${MARKS}<span>Waiting for host</span></span>`);
        if (this.inviteText) chips.push(`<span class="lob-chip${this.inviteCopied ? ' ok' : ' link'}">${this.inviteCopied ? ICON.check : ''}<span class="lob-ct">${this.inviteText.replace(/[<&"]/g, '')}</span></span>`);
        // Back first goes to Leave, so a stray press never throws the room away
        const leaveGuard = (): void => { if (this.menu.focusedId() === 'leave') net.leave(); else this.render(true, 'leave'); };
        return {
          id, title: s.code ?? '', kicker: `Room code · ${s.size}v${s.size}`, layout: 'lobby', back: leaveGuard,
          body: `<div class="lob-note">${chips.join('')}</div>${rosterHtml(s)}`,
          items: [
            btn('invite', 'Invite', () => { void this.inviteLink(); }),
            btn('team', 'Switch team', () => net.switchTeam()),
            ...(host ? [
              { kind: 'choice', id: 'size', label: 'Team size', options: ['1v1', '2v2', '3v3'], get: () => s.size - 1, set: (i: number) => net.setSize((i + 1) as 1 | 2 | 3) } as Item,
              btn('start', 'Start', () => net.start(), true),
            ] : []),
            btn('leave', 'Leave', () => net.leave()),
          ],
          hints: host ? ['move', 'adjust', 'select', ['back', 'Leave']] : ['move', 'select', ['back', 'Leave']],
        };
      }
      case 'quick': {
        const many = s.players.length > 1;
        return {
          id, title: many ? 'Starting' : 'Finding players', kicker: `Quick match · ${s.size}v${s.size}`, layout: 'lobby', back: () => net.leave(),
          body: `<div class="lob-note">${MARKS}</div>${rosterHtml(s)}`,
          items: [btn('leave', 'Leave', () => net.leave())], hints: ['select', ['back', 'Leave']],
        };
      }
      default: {
        const why = s.why ?? 'failed';
        const titles: Record<string, string> = { room_not_found: 'Room not found', room_full: 'Room full', room_needs_update: 'Update needed', lost: 'Connection lost' };
        const toOnline = (): void => this.toOnline();
        let items: Item[];
        if (why === 'room_not_found') {
          items = [btn('edit', 'Edit code', () => { this.code.clear(); this.code.paste(this.tryCode || net.launch || ''); this.stack = ['title', 'online', 'join']; this.render(); }, true), btn('back', 'Back', toOnline)];
        } else if (why === 'room_full') items = [btn('back', 'Back', toOnline, true)];
        else if (why === 'room_needs_update') items = [btn('reload', 'Reload', () => location.reload(), true), btn('back', 'Back', toOnline)];
        else if (why === 'lost') {
          const code = this.lastCode;
          items = [...(code ? [btn('rejoin', 'Rejoin', () => this.netGo(() => net.join(code), code), true)] : []), btn('back', 'Back', toOnline)];
        } else items = [...(this.retry ? [btn('retry', 'Try again', () => { if (this.retry) this.netGo(this.retry, this.tryCode); }, true)] : []), btn('back', 'Back', toOnline)];
        const kicker = why === 'lost' ? this.lastCode : why === 'room_not_found' || why === 'room_full' ? this.tryCode || net.launch || '' : '';
        return { id, title: titles[why] ?? "Can't connect", kicker: kicker || 'Online', layout: 'center', back: toOnline, items, hints: ['move', 'select', 'back'] };
      }
    }
  }
  // for tests
  get netToastText(): string {
    return this.netToast?.text ?? '';
  }

  // ---- contract ----
  onReset(game: Game): void {
    if (!this.ready) return;
    this.hud.reset(game, game.world.tick === 0);
    if (game.world.tick === 0) this.endTimer = 0;
  }
  onWorldEvent(e: WorldEvent, game: Game): void {
    if (!this.ready) return;
    this.hud.onWorldEvent(e, game);
    if (!game.replaying) this.ob.onWorldEvent(e, game);
  }
  onCarEvent(car: Car, e: CarEvent, game: Game): void {
    if (!this.ready) return;
    this.hud.onCarEvent(car, e, game);
    if (!game.replaying) this.ob.onCarEvent(car, e, game);
  }
  onMatchEvent(e: MatchEvent, game: Game): void {
    if (!this.ready) return;
    this.hud.onMatchEvent(e, game);
    if (e.type === 'ended' && !game.replaying) {
      if (this.attract) this.attractRestart = 6;
      else {
        this.endInfo = { winner: e.winner, overtime: game.match.overtime };
        this.endTimer = 3;
      }
    }
  }

  frame(game: Game, dt: number): void {
    if (!this.ready) return;
    if (!this.net && game.net) this.hookNet(game.net);
    this.nav.typing = this.screen === 'join' || this.chat.typing;
    const nav = this.nav.poll(dt, game.input.padIndex);
    if (this.touchPause) { nav.pause = true; this.touchPause = false; }
    const dev: Shown = game.input.usingPad ? 'pad' : game.input.usingTouch ? 'touch' : 'keys';
    // while waiting for a new binding, and until the button that set it is let go, the menus hear nothing
    if (this.binding || game.input.capturing || game.input.swallowing) return;
    if (setPadStyle(padStyleOf(game.input.padId))) {
      refreshPrompts(this.root);
      if (this.screen === 'controls') this.render(true, this.menu.focusedId());
    }
    if (setDevice(dev)) {
      this.root.classList.toggle('dev-pad', dev === 'pad');
      this.root.classList.toggle('dev-keys', dev === 'keys');
      this.root.classList.toggle('dev-touch', dev === 'touch');
      refreshPrompts(this.root);
    }

    if (this.closing) {
      if (!nav.confirmHeld) {
        this.closing = false;
        game.menuOpen = false;
        game.paused = false;
      }
    } else if (this.menu.visible) {
      if (nav.pause) nav.back = true;
      if (this.screen === 'join') {
        const was = this.code.focusedKey;
        const r = this.code.nav(nav);
        if (this.code.focusedKey !== was) this.sfx('hover');
        if (nav.accept || nav.erase) this.sfx('click');
        if (r === 'join') this.joinCode();
      }
      this.menu.nav(nav, dt);
      this.updateMusic();
      if (this.screen === 'pause') {
        const t = this.trackName();
        if (t !== this.nowPlayingShown) {
          this.nowPlayingShown = t;
          const n = this.root.querySelector('.np-t');
          if (n) n.textContent = t;
        }
      }
    } else if (nav.pause && !this.attract && game.match.phase !== 'ended') {
      this.pause();
    }

    const carCount = (game as unknown as GameHooks).carChoices?.length ?? 0;
    if (carCount !== this.carsSeen) {
      this.carsSeen = carCount;
      if (this.screen === 'garage') this.render(true, this.menu.focusedId());
      else this.showPlate();
    }

    if (this.saveIn > 0) {
      this.saveIn -= dt;
      if (this.saveIn <= 0) saveSettings(game.settings);
    }
    if (this.attract && this.attractRestart > 0) {
      this.attractRestart -= dt;
      if (this.attractRestart <= 0) this.startAttract();
    }
    if (this.endTimer > 0 && !this.menu.visible) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.stack = ['end'];
        this.render(false, 'again');
      }
    }

    if (this.net) this.syncNet(game, dt);
    this.marks.frame(dt);
    const inPlay = !this.menu.visible;
    this.netToast.frame(dt, this.menu.visible);
    this.signal.frame(game, inPlay && !game.replaying && game.match.phase !== 'ended', dt);
    this.hud.frame(game, dt, inPlay);
    // the ball camera switched by the player: a camera's click (blendi's pick, 2026-11-24)
    if (game.ballCamSwitches !== this.ballCamSeen) {
      if (inPlay && !game.replaying) this.sfx('ballcam');
      this.ballCamSeen = game.ballCamSwitches;
    }
    // chat: only in an online match, while playing (not in a menu)
    const chatOn = !!this.net?.active && game.match.mode === 'match' && inPlay;
    const chatDev = game.input.usingPad ? 'pad' : 'keys';
    const qc = game.input.takeQuickChat(), co = game.input.takeChatOpen(), ct = game.input.takeTeamChatOpen(); // (taken every frame, so none waits for later)
    this.chat.frame(dt, chatOn, chatOn ? qc : 0, chatOn && co, (i) => bound((['qc1', 'qc2', 'qc3', 'qc4'] as const)[i - 1], chatDev), chatOn && ct);
    this.ob.frame(game, dt, inPlay);
    this.touch.frame(game, inPlay && !this.chat.typing);
    this.slideView(game, dt);
  }

  // While a side menu is open the picture slides right, so the car stays in view beside the panel.
  private slideView(game: Game, dt: number): void {
    const layout = this.menu.def?.layout;
    const target = layout === 'settings' ? 0.2 : layout === 'side' ? 0.13 : 0; // the lobby keeps the picture still
    const d = target - this.shift;
    this.shift = Math.abs(d) < 0.0005 ? target : this.shift + d * (1 - Math.exp(-dt * 11));
    const w = window.innerWidth, h = window.innerHeight;
    const cam = game.bundle.camera;
    const key = this.shift === 0 ? 0 : this.shift * w + h * 1e-7;
    if (key === this.shiftApplied) return;
    this.shiftApplied = key;
    if (this.shift === 0) {
      if (cam.view) cam.clearViewOffset();
    } else {
      cam.setViewOffset(w, h, -this.shift * w, 0, w, h);
    }
  }
}
