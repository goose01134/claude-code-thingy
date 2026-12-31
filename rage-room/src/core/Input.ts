import type { Action, Settings } from './Settings.ts';

export type Button = 'primary' | 'secondary' | 'middle';

/**
 * Keyboard, mouse, gamepad and touch, reduced to actions. Presses are latched until a
 * frame has seen them, so a fast tap is never lost between frames.
 */
export class Input {
  private readonly settings: Settings;
  private readonly el: HTMLElement;
  private readonly keys = new Set<string>();
  private readonly pressedKeys = new Set<string>();
  private readonly buttons = new Set<Button>();
  private readonly pressedButtons = new Set<Button>();
  private readonly releasedButtons = new Set<Button>();
  private readonly virtual = new Set<Action>();
  private readonly pressedVirtual = new Set<Action>();
  private dx = 0;
  private dy = 0;
  private wheelSum = 0;
  /** Analogue movement from touch or gamepad: x right, y forward. */
  readonly stick = { x: 0, y: 0 };
  /** True while gameplay should receive input. */
  enabled = false;
  locked = false;
  /** Set when the browser refuses pointer lock: look by dragging instead. */
  dragLook = false;
  touch = false;
  private padButtons: boolean[] = [];
  private readonly padLook = { x: 0, y: 0 };
  private lastLockError = 0;

  onLockLost: (() => void) | null = null;
  onEscape: (() => void) | null = null;
  onAnyKey: ((code: string) => void) | null = null;
  onDragLook: (() => void) | null = null;

  constructor(el: HTMLElement, settings: Settings) {
    this.el = el;
    this.settings = settings;
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => document.hidden && this.clear());
    el.addEventListener('mousedown', (e) => this.mouse(e, true));
    window.addEventListener('mouseup', (e) => this.mouse(e, false));
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => this.move(e));
    el.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        this.wheelSum += Math.sign(e.deltaY);
      },
      { passive: false },
    );
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.el;
      if (was && !this.locked) {
        this.clear();
        this.onLockLost?.();
      }
    });
    document.addEventListener('pointerlockerror', () => this.lockFailed());
  }

  // ---------------------------------------------------------------- pointer lock

  /** Must be called from a click. Falls back to drag-to-look where lock is unavailable. */
  capture(): void {
    if (this.touch || this.dragLook || this.locked) return;
    const req = this.el.requestPointerLock as
      | ((o?: { unadjustedMovement?: boolean }) => Promise<void> | undefined)
      | undefined;
    if (!req) return this.lockFailed();
    try {
      // Raw input where the platform supports it: no OS acceleration in the aim.
      const p = req.call(this.el, { unadjustedMovement: true });
      p?.catch?.((err: DOMException) => {
        if (err?.name === 'NotSupportedError') req.call(this.el)?.catch?.(() => this.lockFailed());
        else this.lockFailed();
      });
    } catch {
      this.lockFailed();
    }
  }

  private lockFailed(): void {
    // Browsers also refuse for about a second after Esc; only give up on repeated failure.
    const now = performance.now();
    if (now - this.lastLockError < 6000 || !('requestPointerLock' in this.el)) {
      this.dragLook = true;
      this.onDragLook?.();
    }
    this.lastLockError = now;
  }

  release(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  clear(): void {
    this.keys.clear();
    this.buttons.clear();
    this.virtual.clear();
    this.pressedKeys.clear();
    this.pressedButtons.clear();
    this.pressedVirtual.clear();
    this.wheelSum = 0;
    this.stick.x = this.stick.y = 0;
    this.dx = this.dy = 0;
  }

  // --------------------------------------------------------------------- events

  private keyDown(e: KeyboardEvent): void {
    if (e.repeat) {
      if (this.enabled) e.preventDefault();
      return;
    }
    if (this.onAnyKey) {
      e.preventDefault();
      const cb = this.onAnyKey;
      this.onAnyKey = null;
      cb(e.code);
      return;
    }
    if (e.code === 'Escape') {
      this.onEscape?.();
      return;
    }
    const typing = e.target instanceof HTMLInputElement && e.target.type === 'text';
    if (typing) return;
    this.keys.add(e.code);
    this.pressedKeys.add(e.code);
    if (this.enabled && !e.metaKey && !(e.ctrlKey && e.code === 'KeyR')) e.preventDefault();
  }

  private static button(e: MouseEvent): Button | null {
    return e.button === 0 ? 'primary' : e.button === 2 ? 'secondary' : e.button === 1 ? 'middle' : null;
  }

  private mouse(e: MouseEvent, down: boolean): void {
    const b = Input.button(e);
    if (!b) return;
    if (!down) {
      if (this.buttons.delete(b)) this.releasedButtons.add(b);
      return;
    }
    if (!this.enabled) return;
    e.preventDefault();
    if (!this.locked && !this.dragLook && !this.touch) {
      this.capture();
      return;
    }
    this.buttons.add(b);
    this.pressedButtons.add(b);
  }

  private move(e: MouseEvent): void {
    if (!this.enabled) return;
    if (this.locked || (this.dragLook && this.buttons.size > 0)) {
      // Some browsers report a huge jump right after locking.
      if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    }
  }

  // --------------------------------------------------------------------- queries

  down(a: Action): boolean {
    return this.enabled && (this.keys.has(this.settings.data.keys[a]) || this.virtual.has(a));
  }

  pressed(a: Action): boolean {
    return this.enabled && (this.pressedKeys.has(this.settings.data.keys[a]) || this.pressedVirtual.has(a));
  }

  /** Raw key press, for number keys and menus. */
  pressedCode(code: string): boolean {
    return this.enabled && this.pressedKeys.has(code);
  }

  mouseDown(b: Button): boolean {
    return this.enabled && this.buttons.has(b);
  }
  mousePressed(b: Button): boolean {
    return this.enabled && this.pressedButtons.has(b);
  }
  mouseReleased(b: Button): boolean {
    return this.releasedButtons.has(b);
  }

  /** Movement intent, length 0..1. */
  axis(out: { x: number; y: number }): void {
    let x = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    let y = (this.down('forward') ? 1 : 0) - (this.down('back') ? 1 : 0);
    if (this.enabled) {
      x += this.stick.x;
      y += this.stick.y;
    }
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    out.x = x;
    out.y = y;
  }

  /** Accumulated look motion in pixels since the last call. */
  takeLook(out: { x: number; y: number }, dt: number): void {
    out.x = this.dx + this.padLook.x * dt * 1100;
    out.y = this.dy + this.padLook.y * dt * 800;
    this.dx = this.dy = 0;
  }

  takeWheel(): number {
    const w = this.wheelSum;
    this.wheelSum = 0;
    return w;
  }

  // --------------------------------------------------------- touch and gamepad

  addLook(x: number, y: number): void {
    this.dx += x;
    this.dy += y;
  }

  setVirtual(a: Action, on: boolean): void {
    if (on) {
      if (!this.virtual.has(a)) this.pressedVirtual.add(a);
      this.virtual.add(a);
    } else this.virtual.delete(a);
  }

  setButton(b: Button, on: boolean): void {
    if (on) {
      if (!this.buttons.has(b)) this.pressedButtons.add(b);
      this.buttons.add(b);
    } else if (this.buttons.delete(b)) this.releasedButtons.add(b);
  }

  pollGamepad(): void {
    const pads = navigator.getGamepads?.() ?? [];
    const pad = pads.find((p) => p?.connected && p.mapping === 'standard');
    if (!pad) {
      if (this.padButtons.length) {
        this.padButtons = [];
        this.padLook.x = this.padLook.y = 0;
        this.stick.x = this.stick.y = 0;
      }
      return;
    }
    const dead = (v: number): number => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
    this.stick.x = dead(pad.axes[0] ?? 0);
    this.stick.y = -dead(pad.axes[1] ?? 0);
    const curve = (v: number): number => dead(v) * Math.abs(dead(v));
    this.padLook.x = curve(pad.axes[2] ?? 0);
    this.padLook.y = curve(pad.axes[3] ?? 0);
    const map: [number, Action | Button][] = [
      [0, 'jump'],
      [1, 'crouch'],
      [2, 'interact'],
      [3, 'kick'],
      [4, 'slowmo'],
      [5, 'reset'],
      [6, 'secondary'],
      [7, 'primary'],
      [8, 'spawnMenu'],
      [10, 'sprint'],
    ];
    for (const [i, a] of map) {
      const on = (pad.buttons[i]?.value ?? 0) > 0.35;
      if (on === !!this.padButtons[i]) continue;
      this.padButtons[i] = on;
      if (a === 'primary' || a === 'secondary' || a === 'middle') this.setButton(a, on && this.enabled);
      else this.setVirtual(a, on);
    }
    const start = !!pad.buttons[9]?.pressed;
    if (start && !this.padButtons[9]) this.onEscape?.();
    this.padButtons[9] = start;
  }

  /** Call once per rendered frame, after gameplay has read its input. */
  endFrame(): void {
    this.pressedKeys.clear();
    this.pressedButtons.clear();
    this.releasedButtons.clear();
    this.pressedVirtual.clear();
  }
}
