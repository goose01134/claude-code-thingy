import { Euler, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { clamp, damp, noise1 } from '../core/mathx.ts';

/** Critically tunable spring on one axis. */
class Spring {
  x = 0;
  v = 0;
  private readonly k: number;
  private readonly d: number;
  constructor(k: number, d: number) {
    this.k = k;
    this.d = d;
  }
  step(dt: number): number {
    // Semi-implicit, sub-stepped so a slow frame cannot make it explode.
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.k * this.x - this.d * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  reset(): void {
    this.x = this.v = 0;
  }
}

/**
 * Everything the camera does on top of where the player's eyes are: shake, recoil,
 * landing dip, bob, strafe lean and field-of-view punches. All of it is additive and
 * scaled by the player's comfort settings.
 */
export class CameraRig {
  private readonly pitch = new Spring(190, 17);
  private readonly yaw = new Spring(190, 17);
  private readonly roll = new Spring(150, 14);
  private readonly dip = new Spring(150, 17);
  private readonly fov = new Spring(120, 15);
  /** 0..1, decays; shake grows with its square. */
  private trauma = 0;
  private lean = 0;
  private sprint = 0;
  private time = 0;
  /** Comfort multipliers from settings. */
  shake = 1;
  bob = 1;
  baseFov = 96;

  readonly offset = new Vector3();
  readonly euler = new Euler(0, 0, 0, 'YXZ');
  fovNow = 96;

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Directional knock, in radians per second-ish. Positive pitch looks up. */
  kick(pitch: number, yaw: number, roll = 0): void {
    this.pitch.v += pitch * this.shake;
    this.yaw.v += yaw * this.shake;
    this.roll.v += roll * this.shake;
  }

  punchFov(amount: number): void {
    this.fov.v += amount * this.shake;
  }

  land(speed: number): void {
    this.dip.v -= clamp(speed, 0, 12) * 0.16;
    this.pitch.v -= clamp(speed - 3, 0, 9) * 0.1 * this.shake;
  }

  reset(): void {
    for (const s of [this.pitch, this.yaw, this.roll, this.dip, this.fov]) s.reset();
    this.trauma = 0;
  }

  update(dt: number, bobPhase: number, bobAmount: number, strafe: number, sprinting: number): void {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.55);
    this.lean = damp(this.lean, strafe, 8, dt);
    this.sprint = damp(this.sprint, sprinting, 6, dt);
    const s = this.trauma * this.trauma * this.shake;
    const t = this.time * 21;
    const b = bobAmount * this.bob;
    this.offset.set(
      Math.cos(bobPhase) * 0.014 * b + noise1(t, 1) * 0.028 * s,
      -Math.abs(Math.sin(bobPhase)) * 0.034 * b + 0.017 * b + this.dip.step(dt) + noise1(t, 2) * 0.028 * s,
      0,
    );
    this.euler.set(
      this.pitch.step(dt) + noise1(t, 3) * 0.05 * s + Math.abs(Math.sin(bobPhase)) * -0.003 * b,
      this.yaw.step(dt) + noise1(t, 4) * 0.045 * s,
      this.roll.step(dt) + noise1(t, 5) * 0.06 * s - this.lean * 0.014 * this.bob + Math.cos(bobPhase) * 0.0022 * b,
    );
    this.fovNow = clamp(this.baseFov + this.sprint * 5 + this.fov.step(dt), 50, 125);
  }

  /** Composes the final camera transform. */
  apply(camera: PerspectiveCamera, eye: Vector3, yaw: number, pitch: number): void {
    _e.set(clamp(pitch + this.euler.x, -1.55, 1.55), yaw + this.euler.y, this.euler.z, 'YXZ');
    camera.quaternion.setFromEuler(_e);
    _q.setFromAxisAngle(_y, yaw);
    camera.position.copy(this.offset).applyQuaternion(_q).add(eye);
    camera.updateMatrixWorld(true);
  }
}

const _e = new Euler(0, 0, 0, 'YXZ');
const _q = new Quaternion();
const _y = new Vector3(0, 1, 0);
