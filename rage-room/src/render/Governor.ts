import { clamp } from '../core/mathx.ts';
import type { GameRenderer, Preset } from './Renderer.ts';

/** A first guess from what the browser says about the machine. */
export function guessPreset(gl: WebGLRenderingContext | WebGL2RenderingContext, touch: boolean): Preset {
  let name = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).toLowerCase();
  } catch {
    /* some browsers keep this private */
  }
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return 'low';
  if (touch || /mali|adreno|powervr|videocore/.test(name)) return /apple/.test(name) ? 'medium' : 'low';
  if (/apple m\d|rtx|rx [5-9]\d{3}|radeon pro|arc|geforce gtx 1[06]/.test(name)) return 'high';
  if (/intel|iris|uhd|vega|radeon\(tm\) graphics/.test(name)) return 'medium';
  return (navigator.hardwareConcurrency ?? 4) >= 8 ? 'high' : 'medium';
}

const ORDER: Preset[] = ['low', 'medium', 'high', 'ultra'];

/**
 * Keeps the frame rate up by trading resolution first and, if that is not enough,
 * dropping a quality preset. It climbs back slowly and remembers what did not work.
 */
export class Governor {
  private readonly renderer: GameRenderer;
  private scale = 1;
  private slow = 0;
  private fast = 0;
  private patience = 4;
  private wait = 2;
  private bad = 0;
  avg = 1 / 60;
  /** Allowed to change the preset as well as the resolution. */
  auto = true;
  enabled = true;
  onPreset: (p: Preset) => void = () => {};

  constructor(renderer: GameRenderer) {
    this.renderer = renderer;
  }

  reset(): void {
    this.scale = 1;
    this.slow = this.fast = this.bad = 0;
    this.wait = 2;
    this.renderer.setScale(1);
  }

  /** Real seconds since the last frame. */
  update(dt: number): void {
    // Tab switches and loading are not performance problems.
    if (dt > 0.25) return;
    this.avg += (dt - this.avg) * Math.min(1, dt * 3);
    if (!this.enabled) return;
    if (this.wait > 0) {
      this.wait -= dt;
      return;
    }
    if (this.avg > 1 / 52) {
      this.slow += dt;
      this.fast = 0;
    } else {
      this.fast += dt;
      this.slow = Math.max(0, this.slow - dt * 2);
      this.bad = Math.max(0, this.bad - dt * 0.2);
    }
    if (this.slow > 0.7) {
      this.slow = 0;
      this.wait = 0.6;
      const need = clamp((1 / 60 / this.avg) ** 0.6, 0.7, 0.93);
      if (this.scale > 0.62) {
        // Failed soon after climbing: be slower to try again.
        if (this.patience < 60) this.patience *= 1.7;
        this.scale = Math.max(0.6, this.scale * need);
        this.renderer.setScale(this.scale);
      } else if (this.auto && ++this.bad > 2) {
        const i = ORDER.indexOf(this.renderer.preset);
        if (i > 0) {
          this.bad = 0;
          this.scale = 0.85;
          this.wait = 2.5;
          this.renderer.setPreset(ORDER[i - 1]!);
          this.renderer.setScale(this.scale);
          this.onPreset(this.renderer.preset);
        }
      }
    } else if (this.fast > this.patience && this.scale < 1) {
      this.fast = 0;
      this.scale = Math.min(1, this.scale + 0.08);
      this.renderer.setScale(this.scale);
    }
  }

  get resolutionScale(): number {
    return this.scale;
  }
}
