import { Box3, Color, DirectionalLight, HemisphereLight, Mesh, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderTarget } from 'three';
import { Character } from '../character/Character.ts';
import type { Systems } from '../core/Boot.ts';
import { lookById } from '../character/looks.ts';

const W = 224;
const H = 190;

/** Product photography: every object and colleague, shot once in a tiny studio. */
export class Thumbs {
  private readonly s: Systems;
  private readonly scene = new Scene();
  private readonly cam = new PerspectiveCamera(24, W / H, 0.05, 60);
  private readonly rt = new WebGLRenderTarget(W, H, { samples: 4, colorSpace: SRGBColorSpace });
  private readonly pixels = new Uint8Array(W * H * 4);
  private readonly shots = new Map<string, HTMLCanvasElement>();
  private readonly queue: (() => void)[] = [];

  constructor(s: Systems) {
    this.s = s;
    const sky = new HemisphereLight('#fff8ec', '#8f8371', 1.7);
    const key = new DirectionalLight('#fff1dc', 2.7);
    key.position.set(-2.2, 3.4, 2.6);
    const rim = new DirectionalLight('#dfeefa', 1.5);
    rim.position.set(3, 1.6, -2.4);
    this.scene.add(sky, key, rim);
    this.scene.environmentIntensity = 0.55;
  }

  /** Compiles the studio's shaders ahead of time, so opening the menu does not stutter. */
  async warm(): Promise<void> {
    const p = this.s.props;
    const a = p.models.get('mug')!;
    const b = p.models.get('bottle')!;
    const meshes = [new Mesh(a.solidGeo!, p.material), ...(b.clearGeo ? [new Mesh(b.clearGeo, p.glass)] : [])];
    this.scene.environment = this.s.renderer.scene.environment;
    this.scene.add(...meshes);
    await this.s.renderer.gl.compileAsync(this.scene, this.cam).catch(() => {});
    this.scene.remove(...meshes);
  }

  prop(id: string): HTMLCanvasElement {
    return this.shot(id, (g) => {
      const { props } = this.s;
      const m = props.models.get(id);
      if (!m) return;
      const meshes: Mesh[] = [];
      if (m.solidGeo) meshes.push(new Mesh(m.solidGeo, props.material));
      if (m.clearGeo) meshes.push(new Mesh(m.clearGeo, props.glass));
      const box = new Box3().set(m.min, m.max);
      const at = box.getCenter(new Vector3());
      const r = Math.max(0.05, box.getSize(new Vector3()).length() / 2);
      const long = m.max.y - m.min.y > 3.2 * Math.max(m.max.x - m.min.x, m.max.z - m.min.z);
      // Tall thin things are laid across the frame, like in any decent brochure.
      const tilt = long ? 0.95 : 0;
      this.cam.up.set(Math.sin(tilt), Math.cos(tilt), 0);
      const d = r / Math.sin((this.cam.fov * Math.PI) / 360);
      this.cam.position.set(0.62, 0.5, 1).normalize().multiplyScalar(d * 1.04).add(at);
      this.cam.lookAt(at);
      const tint = m.def?.tints?.[0];
      const was = props.material.color.clone();
      if (tint) props.material.color.set(tint);
      this.expose(g, meshes, !long);
      props.material.color.copy(was);
    });
  }

  person(id: string): HTMLCanvasElement {
    return this.shot(`@${id}`, (g) => {
      const { world, renderer, settings } = this.s;
      // Hired for one photograph, far below the building.
      const c = new Character(world, renderer.scene, lookById(id), new Vector3(0, -40, 0), 0, settings.data.tuning, renderer.def.detail, {
        onSay: () => 0,
        onEvent: () => {},
      });
      c.render(1, 1 / 60, 0);
      const head = c.headPosition(new Vector3());
      this.cam.up.set(0, 1, 0);
      this.cam.position.set(head.x + 0.42, head.y + 0.08, head.z + 1.72);
      this.cam.lookAt(head.x, head.y - 0.03, head.z);
      this.expose(g, [c.mesh], false);
      c.destroy();
    });
  }

  private shot(key: string, take: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const had = this.shots.get(key);
    if (had) return had;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    this.shots.set(key, c);
    const g = c.getContext('2d')!;
    this.queue.push(() => take(g));
    return c;
  }

  /** Develops a few pictures per frame while the menu is open. */
  update(ms = 7): void {
    const t = performance.now();
    while (this.queue.length && performance.now() - t < ms) this.queue.shift()!();
  }

  private expose(g: CanvasRenderingContext2D, meshes: Mesh[], ground: boolean): void {
    const { gl, scene } = this.s.renderer;
    this.scene.environment = scene.environment;
    this.scene.add(...meshes);
    const auto = gl.autoClear;
    const target = gl.getRenderTarget();
    const back = gl.getClearColor(new Color());
    const alpha = gl.getClearAlpha();
    gl.autoClear = true;
    gl.setClearColor(0x000000, 0);
    gl.setRenderTarget(this.rt);
    this.cam.updateMatrixWorld(true);
    gl.render(this.scene, this.cam);
    gl.readRenderTargetPixels(this.rt, 0, 0, W, H, this.pixels);
    gl.setRenderTarget(target);
    gl.setClearColor(back, alpha);
    gl.autoClear = auto;
    this.scene.remove(...meshes);

    const img = g.createImageData(W, H);
    let low = 0;
    let x0 = W;
    let x1 = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const a = ((H - 1 - y) * W + x) * 4;
        const b = (y * W + x) * 4;
        const o = this.pixels[a + 3]!;
        if (!o) continue;
        const k = 255 / o;
        for (let i = 0; i < 3; i++) img.data[b + i] = Math.min(255, this.pixels[a + i]! * k);
        img.data[b + 3] = o;
        if (o > 128) {
          low = Math.max(low, y);
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
        }
      }
    }
    g.clearRect(0, 0, W, H);
    if (ground && low > 0) {
      // A soft pool of shadow to stand on.
      const cx = (x0 + x1) / 2;
      const rx = Math.max(14, (x1 - x0) * 0.56);
      g.save();
      g.translate(cx, Math.min(H - 8, low - rx * 0.1));
      g.scale(1, 0.24);
      const f = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      f.addColorStop(0, 'rgba(50,36,16,.42)');
      f.addColorStop(0.6, 'rgba(50,36,16,.2)');
      f.addColorStop(1, 'rgba(50,36,16,0)');
      g.fillStyle = f;
      g.fillRect(-rx, -rx, rx * 2, rx * 2);
      g.restore();
    }
    const tmp = document.createElement('canvas');
    tmp.width = W;
    tmp.height = H;
    tmp.getContext('2d')!.putImageData(img, 0, 0);
    g.drawImage(tmp, 0, 0);
  }
}
