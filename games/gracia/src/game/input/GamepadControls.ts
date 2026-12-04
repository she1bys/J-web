import { PAD, PadReader } from "../../core/gamepad";
import type { InputActions, InputState } from "./InputState";

export interface GamepadHooks {
  /** A screen (inventory, commands) is open. */
  uiOpen(): boolean;
  /** Close the open screen. */
  closeUi(): void;
  /** The death screen is showing. */
  dead(): boolean;
  respawn(): void;
  /** A controller was used for the first time. */
  onConnect(): void;
}

/** How far the right stick turns the view per second at full tilt, in "mouse pixels". */
const LOOK_SPEED = 900;

/**
 * Play with a controller.
 * Left stick move (click to sprint) · right stick look · A jump · B sneak / fly down ·
 * RT mine · LT use · LB/RB or d-pad left/right change slot · Y inventory · X drop ·
 * Back camera · Start pause · d-pad up fly · d-pad down commands.
 */
export class GamepadControls {
  private reader = new PadReader();
  private active = false;
  private seen = false;

  constructor(private state: InputState, private actions: InputActions, private hooks: GamepadHooks) {}

  /** Call once per frame while the game is running (not paused). */
  poll(dt: number): void {
    const pad = this.reader.read();
    if (!pad) {
      this.release();
      return;
    }
    const s = this.state;
    const a = this.actions;
    const anyInput = pad.lx || pad.ly || pad.rx || pad.ry || [...Array(16).keys()].some(b => pad.held(b));
    if (anyInput && !this.seen) {
      this.seen = true;
      this.hooks.onConnect();
    }
    if (this.hooks.dead()) {
      if (pad.pressed(PAD.A) || pad.pressed(PAD.Start)) this.hooks.respawn();
      this.release();
      return;
    }
    if (this.hooks.uiOpen()) {
      if (pad.pressed(PAD.B) || pad.pressed(PAD.Y) || pad.pressed(PAD.Start)) this.hooks.closeUi();
      this.release();
      return;
    }
    if (pad.pressed(PAD.Start)) {
      this.release();
      return a.pause();
    }

    // Sticks and held buttons drive the shared input state while the pad is in use, then
    // hand it back to the keyboard and mouse.
    const using = !!anyInput;
    if (using || this.active) {
      s.moveX = pad.lx;
      s.moveZ = pad.ly;
      s.jump = pad.held(PAD.A);
      s.descend = pad.held(PAD.B);
      s.mining = pad.held(PAD.RT);
      s.sprint = pad.held(PAD.L3) || (s.sprint && Math.hypot(pad.lx, pad.ly) > 0.5);
      this.active = using;
    }
    // Ease in the look so small tilts allow fine aim.
    const curve = (v: number) => Math.sign(v) * v * v;
    s.lookX += curve(pad.rx) * LOOK_SPEED * dt;
    s.lookY += curve(pad.ry) * LOOK_SPEED * dt;

    if (pad.pressed(PAD.LT)) a.use();
    if (pad.pressed(PAD.RB) || pad.pressed(PAD.Right)) a.cycleSlot(1);
    if (pad.pressed(PAD.LB) || pad.pressed(PAD.Left)) a.cycleSlot(-1);
    if (pad.pressed(PAD.Y)) a.openInventory();
    if (pad.pressed(PAD.X)) a.dropItem(false);
    if (pad.pressed(PAD.Back)) a.toggleCamera();
    if (pad.pressed(PAD.Up)) a.toggleFly();
    if (pad.pressed(PAD.Down)) a.openCommands("/");
  }

  /** Let go of everything the pad was holding. */
  private release(): void {
    if (!this.active) return;
    this.active = false;
    const s = this.state;
    s.moveX = s.moveZ = 0;
    s.jump = s.descend = s.mining = s.sprint = false;
  }
}
