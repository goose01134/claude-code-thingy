import { damp } from './mathx.ts';

/** Game time: slow motion that eases in and out, and the split-second freeze on a solid hit. */
export class Clock {
  /** Player toggle. */
  slowmo = false;
  /** Brief automatic slow motion for great moments, in real seconds. */
  private drama = 0;
  private stop = 0;
  private scale = 1;
  hitStopEnabled = true;

  hitStop(seconds: number): void {
    if (this.hitStopEnabled) this.stop = Math.min(0.16, Math.max(this.stop, seconds));
  }

  dramatic(seconds: number): void {
    if (this.hitStopEnabled) this.drama = Math.max(this.drama, seconds);
  }

  /** Returns the time multiplier for this frame. */
  update(real: number): number {
    this.drama = Math.max(0, this.drama - real);
    const want = this.slowmo ? 0.2 : this.drama > 0 ? 0.32 : 1;
    this.scale = damp(this.scale, want, want < this.scale ? 14 : 7, real);
    if (Math.abs(this.scale - want) < 0.004) this.scale = want;
    if (this.stop > 0) {
      this.stop -= real;
      return this.scale * 0.04;
    }
    return this.scale;
  }

  get rate(): number {
    return this.scale;
  }
  /** 0 at normal speed, 1 in full slow motion: drives the colour grade and audio pitch. */
  get slowness(): number {
    return Math.min(1, (1 - this.scale) / 0.8);
  }

  reset(): void {
    this.slowmo = false;
    this.drama = this.stop = 0;
    this.scale = 1;
  }
}
