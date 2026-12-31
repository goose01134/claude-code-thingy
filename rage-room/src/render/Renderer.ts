import {
  BlendFunction,
  BloomEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
} from 'postprocessing';
import {
  Color,
  CubeCamera,
  Group,
  HalfFloatType,
  type DirectionalLight,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  type ShaderMaterial,
  type SpotLight,
  type Texture,
  Uniform,
  UnsignedByteType,
  Vector3,
  WebGLCubeRenderTarget,
  WebGLRenderer,
} from 'three';
// @ts-expect-error n8ao ships without type declarations
import { N8AOPostPass } from 'n8ao';
import { clamp, damp } from '../core/mathx.ts';
import type { Quality } from '../core/Settings.ts';
import { scrubMaterials } from './scrub.ts';

export type Preset = Exclude<Quality, 'auto'>;

export interface PresetDef {
  /** Highest device pixel ratio used. */
  ratio: number;
  sunShadow: number;
  lampShadow: number;
  ao: 'off' | 'half' | 'full';
  bloom: boolean;
  smaa: boolean;
  msaa: number;
  /** Voxel scale of the sculpted characters: 1 = finest. */
  detail: number;
  motes: number;
}

export const PRESETS: Record<Preset, PresetDef> = {
  low: { ratio: 1, sunShadow: 1024, lampShadow: 512, ao: 'off', bloom: false, smaa: true, msaa: 0, detail: 1.8, motes: 120 },
  medium: { ratio: 1.25, sunShadow: 2048, lampShadow: 512, ao: 'off', bloom: true, smaa: true, msaa: 0, detail: 1.45, motes: 260 },
  high: { ratio: 1.5, sunShadow: 2048, lampShadow: 1024, ao: 'half', bloom: true, smaa: true, msaa: 0, detail: 1.15, motes: 420 },
  ultra: { ratio: 2, sunShadow: 4096, lampShadow: 1024, ao: 'full', bloom: true, smaa: true, msaa: 4, detail: 1, motes: 600 },
};

const GRADE = /* glsl */ `
uniform float uExposure;
uniform vec3 uFlash;
uniform float uPulse;
uniform vec3 uPulseColor;
uniform float uSlow;
uniform float uClock;
uniform float uFade;

float shoulder(float x) {
  const float start = 0.7;
  const float d = 1.0 - start;
  return x < start ? x : 1.0 - d * d / (x + d - start);
}

vec3 tone(vec3 c) {
  // Keeps base colours honest, then rolls highlights off. Pure hue-preserving
  // roll-off turns sunlit white into salmon, so most of it happens per channel.
  float x = min(c.r, min(c.g, c.b));
  c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  vec3 hue = c * (shoulder(peak) / max(peak, 1e-4));
  vec3 film = vec3(shoulder(c.r), shoulder(c.g), shoulder(c.b));
  return mix(hue, film, 0.8);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = scrub(inputColor.rgb) * uExposure + uFlash;
  vec2 q = uv - 0.5;
  float r2 = dot(q, q);
  c *= 1.0 - r2 * 0.62;
  c = tone(c);
  // Gentle contrast around middle grey, warm lights over cool shadows.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.2);
  c *= mix(vec3(0.95, 0.99, 1.06), vec3(1.035, 1.0, 0.955), smoothstep(0.0, 0.42, l));
  c = mix(vec3(l), c, 1.07);
  // Slow motion drains colour and cools the frame.
  float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, mix(vec3(g), c, 0.62) * vec3(0.9, 0.99, 1.1), uSlow);
  float edge = smoothstep(0.1, 0.52, r2);
  c = mix(c, uPulseColor, edge * uPulse);
  c *= 1.0 - uSlow * edge * 0.45;
  // Film grain hides banding in the soft shadows.
  float n = fract(sin(dot(floor(uv * resolution) + uClock * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  c += n * (0.004 + 0.012 * l);
  outputColor = vec4(max(c, 0.0) * uFade, 1.0);
}`;

/** Tone mapping, grading and full-screen feedback in one pass. */
class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', GRADE, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.NONE,
      uniforms: new Map<string, Uniform>([
        ['uExposure', new Uniform(1)],
        ['uFlash', new Uniform(new Color(0, 0, 0))],
        ['uPulse', new Uniform(0)],
        ['uPulseColor', new Uniform(new Color('#7a1410'))],
        ['uSlow', new Uniform(0)],
        ['uClock', new Uniform(0)],
        ['uFade', new Uniform(1)],
      ]),
    });
  }
}

interface AoPass {
  configuration: Record<string, unknown>;
  setQualityMode(m: string): void;
  setSize(w: number, h: number): void;
  enabled: boolean;
  dispose(): void;
}

type Lit = DirectionalLight | SpotLight;

/** Owns the canvas, the post chain, shadows scheduling and resolution scaling. */
export class GameRenderer {
  readonly gl: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(78, 16 / 9, 0.05, 70);
  /** Coarse stand-ins that exist only while shadow maps are drawn. */
  readonly shadowOnly = new Group();
  /** Objects hidden from shadow maps because a stand-in replaces them. */
  readonly noShadow = new Set<Object3D>();
  private composer: EffectComposer;
  private readonly grade = new GradeEffect();
  private bloom: BloomEffect | null = null;
  preset: Preset = 'high';
  private scale = 1;
  private userScale = 1;
  private width = 1;
  private height = 1;
  private lamps: Lit[] = [];
  private sun: Lit | null = null;
  private frame = 0;
  private flashR = 0;
  private readonly flashColor = new Color();
  private pulse = 0;
  slow = 0;
  exposure = 1.3;
  /**
   * 0 is the normal picture. If it comes out black, 1 goes without baked reflections and
   * glow, and 2 also uses plain 8-bit buffers.
   */
  backup = 0;
  private dark = 0;
  private looks = 0;
  fade = 1;
  private env: Texture | null = null;

  constructor(canvas: HTMLCanvasElement) {
    scrubMaterials();
    this.gl = new WebGLRenderer({
      canvas,
      antialias: false,
      stencil: false,
      depth: false,
      powerPreference: 'high-performance',
    });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    this.gl.info.autoReset = false;
    this.scene.background = new Color('#0f1312');
    this.shadowOnly.visible = false;
    this.scene.add(this.shadowOnly);
    // Swap in the low-detail casters around the shadow pass only.
    const maps = this.gl.shadowMap as unknown as { render(l: Lit[], s: Scene, c: PerspectiveCamera): void };
    const render = maps.render.bind(maps);
    maps.render = (l, s, c) => {
      this.shadowOnly.visible = true;
      render(l, s, c);
      this.shadowOnly.visible = false;
    };
    this.composer = this.build();
  }

  private build(): EffectComposer {
    const def = this.def;
    const c = new EffectComposer(this.gl, {
      frameBufferType: this.backup > 1 ? UnsignedByteType : HalfFloatType,
      multisampling: def.msaa,
      stencilBuffer: false,
    });
    c.addPass(new RenderPass(this.scene, this.camera));
    if (def.ao !== 'off') {
      const ao = new N8AOPostPass(this.scene, this.camera, this.width, this.height) as AoPass;
      ao.setQualityMode(def.ao === 'full' ? 'High' : 'Medium');
      Object.assign(ao.configuration, {
        aoRadius: 0.85,
        distanceFalloff: 0.7,
        intensity: 2.6,
        halfRes: def.ao === 'half',
        gammaCorrection: false,
        transparencyAware: false,
        color: new Color('#0b0a10'),
      });
      c.addPass(ao as never);
    }
    this.bloom = def.bloom
      ? new BloomEffect({
          mipmapBlur: true,
          luminanceThreshold: 1.05,
          luminanceSmoothing: 0.35,
          intensity: 0.62,
          radius: 0.74,
          levels: 6,
        })
      : null;
    if (this.bloom) {
      // Bloom reads the scene through this pass, so nothing broken gets past it to be blurred.
      const m = this.bloom.luminancePass.fullscreenMaterial as ShaderMaterial;
      const clean = m.fragmentShader.replace(/(vec4 texel ?= ?texture2D\([^;]*;)/, '$1 texel.rgb = scrub(texel.rgb);');
      if (!clean.includes('texel.rgb = scrub')) console.warn('Bloom shader changed; bad pixels are not filtered.');
      m.fragmentShader = clean;
    }
    c.addPass(this.bloom ? new EffectPass(this.camera, this.bloom, this.grade) : new EffectPass(this.camera, this.grade));
    if (def.smaa && !def.msaa) c.addPass(new EffectPass(this.camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM })));
    return c;
  }

  get def(): PresetDef {
    const d = PRESETS[this.preset];
    return this.backup ? { ...d, ao: 'off', bloom: false, msaa: 0 } : d;
  }

  setPreset(p: Preset): void {
    if (p === this.preset && this.composer) {
      this.applyShadows();
      return;
    }
    this.preset = p;
    this.composer.dispose();
    this.composer = this.build();
    this.applyShadows();
    this.resize(this.width, this.height);
  }

  /** Lights whose shadow maps are refreshed on a budget. */
  setLights(sun: Lit, lamps: Lit[]): void {
    this.sun = sun;
    this.lamps = lamps;
    this.applyShadows();
  }

  private applyShadows(): void {
    const def = this.def;
    const size = (l: Lit | null, n: number): void => {
      const s = l?.shadow;
      if (!s) return;
      s.autoUpdate = false;
      s.needsUpdate = true;
      if (s.mapSize.x === n) return;
      s.mapSize.set(n, n);
      s.map?.dispose();
      s.map = null;
    };
    size(this.sun, def.sunShadow);
    for (const l of this.lamps) size(l, def.lampShadow);
  }

  /** Takes the familiar horizontal angle at 16:9 and derives the vertical one. */
  setFov(horizontal: number): void {
    const v = 2 * Math.atan(Math.tan((horizontal * Math.PI) / 360) * (9 / 16));
    const deg = (v * 180) / Math.PI;
    if (Math.abs(deg - this.camera.fov) < 0.01) return;
    this.camera.fov = deg;
    this.camera.updateProjectionMatrix();
  }

  resize(w: number, h: number): void {
    this.width = Math.max(1, Math.floor(w));
    this.height = Math.max(1, Math.floor(h));
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    const dpr = Math.min(globalThis.devicePixelRatio || 1, this.def.ratio);
    this.gl.setPixelRatio(clamp(dpr * this.scale * this.userScale, 0.35, 3));
    this.composer.setSize(this.width, this.height, false);
  }

  /** Fraction of full resolution chosen by the frame-time governor. */
  setScale(s: number): void {
    if (Math.abs(s - this.scale) < 0.02) return;
    this.scale = s;
    this.resize(this.width, this.height);
  }
  setUserScale(s: number): void {
    if (s === this.userScale) return;
    this.userScale = s;
    this.resize(this.width, this.height);
  }
  get resolution(): [number, number] {
    const r = this.gl.getPixelRatio();
    return [Math.round(this.width * r), Math.round(this.height * r)];
  }

  // ----------------------------------------------------------------- feedback

  flash(color: string, amount: number): void {
    if (amount < this.flashR) return;
    this.flashColor.set(color);
    this.flashR = amount;
  }

  /** Tints the edges of the screen, e.g. when something hits the player. */
  hurt(amount: number, color = '#7a1410'): void {
    this.pulse = Math.min(0.85, Math.max(this.pulse, amount));
    (this.grade.uniforms.get('uPulseColor')!.value as Color).set(color);
  }

  // -------------------------------------------------------------- environment

  /**
   * Photographs the finished room from inside, twice: the second pass is lit by the
   * first, which gives one real bounce of indirect light for free at run time.
   */
  bakeEnvironment(at: Vector3, hide: Object3D[]): void {
    const was = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    for (const l of [this.sun, ...this.lamps]) if (l?.shadow) l.shadow.needsUpdate = true;
    const pm = new PMREMGenerator(this.gl);
    const auto = this.gl.autoClear;
    this.gl.autoClear = true;
    for (let i = 0; i < 2; i++) {
      const rt = new WebGLCubeRenderTarget(256, { type: HalfFloatType });
      const cam = new CubeCamera(0.1, 60, rt);
      cam.position.copy(at);
      cam.update(this.gl, this.scene);
      const env = pm.fromCubemap(rt.texture).texture;
      this.env?.dispose();
      this.env = env;
      this.scene.environment = env;
      rt.dispose();
    }
    pm.dispose();
    this.gl.autoClear = auto;
    hide.forEach((o, i) => (o.visible = was[i]!));
  }

  /** Compiles every shader up front so nothing hitches mid-swing. */
  async warm(): Promise<void> {
    this.shadowOnly.visible = true;
    await this.gl.compileAsync(this.scene, this.camera).catch(() => {});
    this.shadowOnly.visible = false;
  }

  // -------------------------------------------------------------------- frame

  render(dt: number, time: number): void {
    this.gl.info.reset();
    // The sun map follows the action every frame; hanging lamps take turns.
    if (this.sun?.shadow) this.sun.shadow.needsUpdate = this.preset !== 'low' || this.frame % 2 === 0;
    const lit = this.lamps.filter((l) => l.intensity > 0.01);
    lit.forEach((l, i) => {
      if (l.shadow) l.shadow.needsUpdate = this.preset === 'ultra' || this.frame % lit.length === i;
    });
    this.frame++;

    this.flashR *= Math.exp(-11 * dt);
    if (this.flashR < 0.002) this.flashR = 0;
    this.pulse = damp(this.pulse, 0, 2.6, dt);
    const u = this.grade.uniforms;
    u.get('uExposure')!.value = this.exposure;
    (u.get('uFlash')!.value as Color).copy(this.flashColor).multiplyScalar(this.flashR);
    u.get('uPulse')!.value = this.pulse;
    u.get('uSlow')!.value = this.slow;
    u.get('uClock')!.value = time % 10;
    u.get('uFade')!.value = this.fade;
    this.composer.render(dt);
    this.inspect();
  }

  /** Check the picture again, e.g. because the view has just changed completely. */
  recheck(): void {
    this.looks = 0;
  }

  /** Looks at a few spots of the finished frame, and simplifies the picture if it is black. */
  private inspect(): void {
    if (this.backup > 1 || this.fade < 1 || this.exposure < 1) return;
    // Reading pixels back stalls the graphics chip, so stop once the picture has proved fine.
    if ((this.looks >= 24 && !this.dark) || this.frame % 12) return;
    this.looks++;
    const g = this.gl.getContext();
    this.gl.setRenderTarget(null);
    const [w, h] = [g.drawingBufferWidth, g.drawingBufferHeight];
    let top = 0;
    for (let i = 0; i < 9; i++) {
      const x = Math.floor(w * (0.2 + 0.3 * (i % 3)));
      const y = Math.floor(h * (0.2 + 0.3 * Math.floor(i / 3)));
      g.readPixels(x, y, 4, 4, g.RGBA, g.UNSIGNED_BYTE, _spot);
      for (let k = 0; k < _spot.length; k++) if (k % 4 !== 3) top = Math.max(top, _spot[k]!);
    }
    this.dark = top < 14 ? this.dark + 1 : 0;
    if (this.dark < 8) return;
    this.dark = this.looks = 0;
    this.backup++;
    console.warn(`The picture was black; trying backup ${this.backup}.`);
    this.scene.environment = null;
    this.composer.dispose();
    this.composer = this.build();
    this.applyShadows();
    this.resize(this.width, this.height);
  }

  get stats(): { calls: number; triangles: number } {
    return { calls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles };
  }
}

const _spot = new Uint8Array(4 * 4 * 4);
