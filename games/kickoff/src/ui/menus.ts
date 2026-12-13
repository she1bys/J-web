// One menu screen at a time: a column of items driven by the pad, the keyboard or the mouse.
// Screens are plain data (ScreenDef); the flow between them lives in ui.ts.

import { type Action, ICON, live } from './glyphs.ts';
import type { NavState } from './nav.ts';

export type Item =
  | { kind: 'button'; id: string; label: string; act: () => void; primary?: boolean; note?: string }
  | { kind: 'choice'; id: string; label: string; options: string[]; get: () => number; set: (i: number) => void }
  | { kind: 'slider'; id: string; label: string; min: number; max: number; step: number; get: () => number; set: (v: number) => void; fmt: (v: number) => string }
  | { kind: 'tabs'; id: string; tabs: string[]; get: () => number; set: (i: number) => void }
  | { kind: 'bind'; id: string; label: string; glyphs: () => string; act: () => void };

export type ScreenDef = {
  id: string;
  title: string;
  layout: 'side' | 'settings' | 'wide' | 'center' | 'lobby';
  items: Item[];
  wordmark?: boolean; // the title screen shows the game's name instead of a heading
  kicker?: string; // small line above the heading
  body?: string; // extra markup between the heading and the items
  back?: () => void; // what Back does; absent on the root screen
  startOn?: string; // item focused when the screen opens fresh (default: the first that is not tabs)
  onFocus?: (id: string) => void; // the item in focus changed (and once when the screen opens)
  hints?: ('move' | 'select' | 'adjust' | 'tabs' | 'scroll' | 'back' | [Action, string])[]; // a pair: any button with its own word
};

export type Sfx = (name: 'hover' | 'click' | 'select' | 'back') => void;

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export class MenuView {
  root: HTMLElement;
  def: ScreenDef | null = null;
  focus = 0;
  private padAnchor: { x: number; y: number } | null = null; // where the cursor rested when the keys or pad last moved
  private nodes: HTMLElement[] = [];
  private remembered = new Map<string, string>(); // screen id -> focused item id
  private sfx: Sfx;
  private sliderAcc = 0;
  private drag: { item: number; track: HTMLElement } | null = null;
  private lastPointer = { x: -1, y: -1 };
  // a screen whose body scrolls (credits): the view, what moves inside it, and where it is
  private scroll: { view: HTMLElement; inner: HTMLElement; bar: HTMLElement | null; y: number; max: number; grab: number } | null = null;
  onPointer: (() => void) | null = null; // the mouse was used

  constructor(parent: HTMLElement, sfx: Sfx) {
    this.sfx = sfx;
    const root = document.createElement('div');
    root.className = 'menu';
    parent.appendChild(root);
    this.root = root;
    root.addEventListener('pointermove', (e) => this.pointerMove(e));
    root.addEventListener('pointerdown', (e) => this.pointerDown(e));
    root.addEventListener('pointerup', (e) => {
      if (this.drag) this.dragTo(e.clientX);
      this.drag = null;
      if (this.scroll) this.scroll.grab = -1;
    });
    root.addEventListener('pointercancel', () => { this.drag = null; if (this.scroll) this.scroll.grab = -1; });
    root.addEventListener('wheel', (e) => { if (this.scroll) this.scrollBy(e.deltaY * (e.deltaMode === 1 ? 32 : 1)); }, { passive: true });
  }

  get visible(): boolean {
    return this.def !== null;
  }

  hide(): void {
    if (!this.def) return;
    this.remember();
    this.def = null;
    this.root.classList.remove('on');
    this.drag = null;
    this.scroll = null;
  }

  // The next showing of this screen starts on its first item again.
  forget(screenId: string): void {
    this.remembered.delete(screenId);
  }

  private remember(): void {
    if (this.def && this.def.items[this.focus]) this.remembered.set(this.def.id, this.def.items[this.focus].id);
  }

  // Show a screen. `keep` redraws the same screen in place (tab change) without the entrance motion.
  show(def: ScreenDef, opts: { focusId?: string; keep?: boolean } = {}): void {
    if (!opts.keep) this.remember();
    // redrawn in place (keep) without a target: stay on the item in focus, not the one remembered from an earlier visit
    const current = opts.keep && this.def?.id === def.id ? this.def.items[this.focus]?.id : undefined;
    this.def = def;
    const want = opts.focusId ?? current ?? this.remembered.get(def.id);
    let f = def.items.findIndex((it) => it.id === want);
    if (f < 0 && def.startOn) f = def.items.findIndex((it) => it.id === def.startOn);
    if (f < 0) f = def.items.findIndex((it) => it.kind !== 'tabs');
    this.focus = Math.max(0, f);
    // The menus are the launcher's (tuckzed's dashboard): on the side and settings screens the game's name is the
    // big title and the screen's own name heads the window of items, a grey bar over the silver; the lobby and the
    // centred panels keep their title as the heading.
    const bar = (def.layout === 'side' || def.layout === 'settings') && def.items.length > 0;
    const back = def.back ? `<div class="m-back" data-back="1">${ICON.chevron}<span>Back</span></div>` : '';
    const head = def.wordmark
      ? `<div class="m-head m-home"><div class="m-kicker">tuckzed</div><h1 class="wordmark" aria-label="Kickoff">Kickoff</h1></div>`
      : bar
        ? `<div class="m-head">${back}${def.kicker ? `<div class="m-kicker">${esc(def.kicker)}</div>` : ''}<h1 class="m-game">Kickoff</h1></div>`
        : `<div class="m-head">${back}${def.kicker ? `<div class="m-kicker">${esc(def.kicker)}</div>` : ''}<h1>${esc(def.title)}</h1></div>`;
    const barHtml = bar ? `<div class="m-bar"><span>${esc(def.wordmark ? 'Main menu' : def.title)}</span></div>` : '';
    const hints = (def.hints ?? ['move', 'select', 'back']).filter((h) => h !== 'back' || def.back).map((h) => {
      if (Array.isArray(h)) return `<span class="hint">${live(h[0])}<b>${esc(h[1])}</b></span>`;
      switch (h) {
        case 'move': return `<span class="hint">${live('navigate')}<b>Move</b></span>`;
        case 'scroll': return `<span class="hint">${live('navigate')}<b>Scroll</b></span>`;
        case 'select': return `<span class="hint">${live('accept')}<b>Select</b></span>`;
        case 'adjust': return `<span class="hint">${live('adjust')}<b>Adjust</b></span>`;
        case 'tabs': return `<span class="hint">${live('tabPrev')}${live('tabNext')}<b>Tab</b></span>`;
        default: return `<span class="hint">${live('back')}<b>Back</b></span>`;
      }
    }).join('');
    this.root.innerHTML = `
      <div class="m-scrim ${def.layout}"></div>
      <div class="m-screen ${def.layout}${opts.keep ? ' keep' : ''}" data-screen="${def.id}">
        ${head}
        ${def.body ?? ''}
        ${barHtml}<div class="m-items${def.items.length > 6 ? ' many' : ''}">${def.items.map((it, i) => this.itemHtml(it, i)).join('')}</div>
      </div>
      <div class="m-hints ${def.layout}">${hints}</div>`;
    this.nodes = Array.from(this.root.querySelectorAll<HTMLElement>('.mi'));
    this.root.classList.add('on');
    // a title wider than its panel ("Connection lost" in the centred panel) shrinks until it fits
    const h1 = this.root.querySelector<HTMLElement>('.m-head h1');
    const box = h1?.parentElement;
    if (h1 && box && h1.scrollWidth > box.clientWidth + 1) {
      const size = parseFloat(getComputedStyle(h1).fontSize);
      h1.style.fontSize = `${Math.floor(size * (box.clientWidth / h1.scrollWidth) * 0.97)}px`;
    }
    this.setupScroll(opts.keep ? this.scroll?.y ?? 0 : 0);
    this.paintFocus();
    this.refresh();
    def.onFocus?.(this.focusedId());
  }

  private itemHtml(it: Item, i: number): string {
    switch (it.kind) {
      case 'button':
        return `<div class="mi btn${it.primary ? ' primary' : ''}" data-i="${i}" data-id="${it.id}"><span class="mi-l">${esc(it.label)}</span>${it.note ? `<span class="mi-note">${esc(it.note)}</span>` : ''}</div>`;
      case 'choice':
        return `<div class="mi row" data-i="${i}" data-id="${it.id}"><span class="mi-l">${esc(it.label)}</span><span class="seg n${it.options.length}">${it.options.map((o, k) => `<span class="seg-o" data-o="${k}">${esc(o)}</span>`).join('')}</span></div>`;
      case 'slider':
        return `<div class="mi row" data-i="${i}" data-id="${it.id}"><span class="mi-l">${esc(it.label)}</span><span class="sl"><span class="sl-track" data-track="1"><i class="sl-fill"></i><i class="sl-thumb"></i></span><span class="sl-v"></span></span></div>`;
      case 'bind':
        return `<div class="mi row bind" data-i="${i}" data-id="${it.id}"><span class="mi-l">${esc(it.label)}</span><span class="bind-g">${it.glyphs() || '<span class="bind-none">None</span>'}</span></div>`;
      case 'tabs':
        return `<div class="mi tabs" data-i="${i}" data-id="${it.id}">${live('tabPrev', 'tab-g')}${it.tabs.map((t, k) => `<span class="tab" data-o="${k}">${esc(t)}</span>`).join('')}${live('tabNext', 'tab-g')}</div>`;
    }
  }

  // Re-read every value from its source.
  refresh(): void {
    const def = this.def;
    if (!def) return;
    for (let i = 0; i < def.items.length; i++) {
      const it = def.items[i];
      const node = this.nodes[i];
      if (!node) continue;
      if (it.kind === 'choice' || it.kind === 'tabs') {
        const v = it.get();
        node.querySelectorAll<HTMLElement>('[data-o]').forEach((o) => o.classList.toggle('on', Number(o.dataset.o) === v));
      } else if (it.kind === 'slider') {
        const v = it.get();
        const f = clamp((v - it.min) / (it.max - it.min), 0, 1);
        (node.querySelector('.sl-fill') as HTMLElement).style.transform = `scaleX(${f.toFixed(4)})`;
        (node.querySelector('.sl-thumb') as HTMLElement).style.left = `${(f * 100).toFixed(2)}%`;
        const txt = it.fmt(v);
        const vn = node.querySelector('.sl-v') as HTMLElement;
        if (vn.textContent !== txt) vn.textContent = txt;
      }
    }
  }

  private paintFocus(): void {
    for (let i = 0; i < this.nodes.length; i++) this.nodes[i].classList.toggle('focus', i === this.focus);
  }

  private setFocus(i: number, sound = true): void {
    if (!this.def || i === this.focus || i < 0 || i >= this.def.items.length) return;
    this.focus = i;
    this.sliderAcc = 0;
    this.paintFocus();
    this.nodes[i]?.scrollIntoView?.({ block: 'nearest' }); // long lists (the controls) scroll with the focus
    if (sound) this.sfx('hover');
    this.def.onFocus?.(this.focusedId());
  }

  focusedId(): string {
    return this.def?.items[this.focus]?.id ?? '';
  }

  // ---- pad and keyboard ----
  nav(s: NavState, dt: number): void {
    const def = this.def;
    if (!def) return;
    const n = def.items.length;
    if (n === 0) {
      if (this.scroll && s.holdY !== 0) {
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
        this.scrollBy(s.holdY * rem * (34 + 50 * clamp(s.holdYTime / 1.2, 0, 1)) * dt);
      }
      if (s.back && def.back) {
        this.sfx('back');
        def.back();
      }
      return;
    }
    if (s.up || s.down || s.left || s.right || s.accept) this.padAnchor = { x: this.lastPointer.x, y: this.lastPointer.y };
    if (s.up) this.setFocus((this.focus - 1 + n) % n);
    if (s.down) this.setFocus((this.focus + 1) % n);
    const it = def.items[this.focus];
    const tabs = def.items.find((x) => x.kind === 'tabs');
    if (tabs && tabs.kind === 'tabs' && (s.tabPrev || s.tabNext)) {
      const k = clamp(tabs.get() + (s.tabNext ? 1 : -1), 0, tabs.tabs.length - 1);
      if (k !== tabs.get()) {
        this.sfx('select');
        tabs.set(k);
      }
      return;
    }
    if (!it) return;
    if (it.kind === 'button' || it.kind === 'bind') {
      if (s.accept) {
        this.sfx('click');
        it.act();
        return;
      }
    } else if (it.kind === 'choice' || it.kind === 'tabs') {
      const count = it.kind === 'choice' ? it.options.length : it.tabs.length;
      let v = it.get();
      if (s.left) v = Math.max(0, v - 1);
      if (s.right) v = Math.min(count - 1, v + 1);
      if (s.accept && it.kind === 'choice') v = (v + 1) % count;
      if (v !== it.get()) {
        this.sfx('select');
        it.set(v);
        if (this.def === def) this.refresh();
        return;
      }
    } else if (it.kind === 'slider') {
      const steps = Math.round((it.max - it.min) / it.step);
      let move = 0;
      if (s.holdX !== 0) {
        if (s.holdTime === 0) {
          move = s.holdX;
          this.sliderAcc = 0;
        } else if (s.holdTime > 0.3) {
          const ramp = clamp((s.holdTime - 0.3) / 1.5, 0, 1);
          const rate = 8 + Math.max(0, steps * 0.6 - 8) * ramp * ramp; // steps a second
          this.sliderAcc += rate * dt;
          const whole = Math.floor(this.sliderAcc);
          this.sliderAcc -= whole;
          move = whole * s.holdX;
        }
      } else {
        this.sliderAcc = 0;
      }
      if (move !== 0) this.setSlider(it, it.get() + move * it.step, s.holdTime === 0);
    }
    if (s.back && def.back) {
      this.sfx('back');
      def.back();
    }
  }

  private setSlider(it: Extract<Item, { kind: 'slider' }>, raw: number, sound: boolean): void {
    const k = Math.round((clamp(raw, it.min, it.max) - it.min) / it.step);
    const v = Number((it.min + k * it.step).toFixed(4));
    if (v === it.get()) return;
    it.set(v);
    if (sound) this.sfx('select');
    this.refresh();
  }

  // ---- scrolling body ----
  private setupScroll(y: number): void {
    const view = this.root.querySelector<HTMLElement>('.m-scroll');
    const inner = view?.firstElementChild as HTMLElement | null;
    if (!view || !inner) {
      this.scroll = null;
      return;
    }
    this.scroll = { view, inner, bar: this.root.querySelector<HTMLElement>('.m-scrollbar i'), y: 0, max: 0, grab: -1 };
    this.scrollBy(y);
  }
  scrollBy(d: number): void {
    const sc = this.scroll;
    if (!sc) return;
    const vh = sc.view.clientHeight, ih = sc.inner.scrollHeight;
    sc.max = Math.max(0, ih - vh);
    sc.y = clamp(sc.y + d, 0, sc.max);
    sc.inner.style.transform = `translate3d(0,${(-sc.y).toFixed(1)}px,0)`;
    sc.view.classList.toggle('more', sc.y < sc.max - 1);
    sc.view.classList.toggle('less', sc.y > 1);
    if (sc.bar) {
      const frac = ih > 0 ? Math.min(1, vh / ih) : 1;
      sc.bar.style.height = `${(frac * 100).toFixed(2)}%`;
      sc.bar.style.transform = `translate3d(0,${((sc.max > 0 ? sc.y / sc.max : 0) * (1 / frac - 1) * 100).toFixed(2)}%,0)`;
      (sc.bar.parentElement as HTMLElement).style.visibility = sc.max > 0 ? 'visible' : 'hidden';
    }
  }
  get scrollPos(): { y: number; max: number } {
    return { y: this.scroll?.y ?? 0, max: this.scroll?.max ?? 0 };
  }

  // ---- mouse ----
  private itemAt(target: EventTarget | null): number {
    const node = (target as HTMLElement | null)?.closest?.('.mi') as HTMLElement | null;
    return node ? Number(node.dataset.i) : -1;
  }
  private pointerMove(e: PointerEvent): void {
    if (e.clientX === this.lastPointer.x && e.clientY === this.lastPointer.y) return;
    this.lastPointer.x = e.clientX;
    this.lastPointer.y = e.clientY;
    if (!this.def) return;
    if (this.drag) {
      this.dragTo(e.clientX);
      return;
    }
    if (this.scroll && this.scroll.grab >= 0) {
      this.scrollBy(this.scroll.grab - e.clientY);
      this.scroll.grab = e.clientY;
      return;
    }
    // after the keys or the pad moved the focus, a resting cursor's twitch (a streamed mouse sends them) must not
    // take it back: the pointer leads again once it has moved a few pixels
    if (this.padAnchor) {
      if (Math.hypot(e.clientX - this.padAnchor.x, e.clientY - this.padAnchor.y) < 8) return;
      this.padAnchor = null;
    }
    const i = this.itemAt(e.target);
    if (i >= 0) this.setFocus(i);
  }
  private dragTo(x: number): void {
    const d = this.drag;
    const def = this.def;
    if (!d || !def) return;
    const it = def.items[d.item];
    if (it.kind !== 'slider') return;
    const r = d.track.getBoundingClientRect();
    const f = clamp((x - r.left) / r.width, 0, 1);
    this.setSlider(it, it.min + f * (it.max - it.min), false);
  }
  private pointerDown(e: PointerEvent): void {
    const def = this.def;
    if (!def || e.button !== 0) return;
    this.onPointer?.();
    const t = e.target as HTMLElement;
    if (t.closest('[data-back]') && def.back) {
      this.sfx('back');
      def.back();
      return;
    }
    if (this.scroll && t.closest('.m-scroll') && !t.closest('a')) {
      this.scroll.grab = e.clientY; // drag the list
      return;
    }
    const i = this.itemAt(t);
    if (i < 0) return;
    this.setFocus(i, false);
    const it = def.items[i];
    if (it.kind === 'button' || it.kind === 'bind') {
      this.sfx('click');
      it.act();
    } else if (it.kind === 'choice' || it.kind === 'tabs') {
      const o = t.closest('[data-o]') as HTMLElement | null;
      if (!o) return;
      const k = Number(o.dataset.o);
      if (k !== it.get()) {
        this.sfx('select');
        it.set(k);
        if (this.def === def) this.refresh();
      }
    } else if (it.kind === 'slider') {
      const track = this.nodes[i].querySelector('.sl-track') as HTMLElement;
      if (!t.closest('.sl')) return;
      this.drag = { item: i, track };
      try {
        this.root.setPointerCapture(e.pointerId);
      } catch {
        // no capture: dragging still works while the pointer stays over the menu
      }
      this.dragTo(e.clientX);
    }
  }
}
