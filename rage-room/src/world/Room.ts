import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
  Vector3,
  Vector4,
} from 'three';
import type { BodyOwner, PhysBody } from '../physics/PhysBody.ts';
import { Layer, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import * as shapes from '../physics/shapes.ts';
import type { Surface } from '../physics/surfaces.ts';
import { GeoBuilder, Pat, type Skin } from '../render/GeoBuilder.ts';
import { createSurfaceMaterial } from '../render/SurfaceMaterial.ts';
import { type Atlas, COND, createFloorPaint, createRoomAtlas } from './signage.ts';

/** Interior dimensions in metres. X runs west to east, Z north to south. */
export const HALL = { w: 20, d: 15, h: 6.1 } as const;
const HX = HALL.w / 2;
const HZ = HALL.d / 2;
export const MEZZ = { y: 2.75, front: -4.4, x0: -HX, x1: 6, gap: 1.35 } as const;
export const LAUNCH_PAD = new Vector3(3.0, 0, -2.6);
/** The wrecking ball hangs over the target painted in the middle of the floor. */
export const PENDULUM = { pivot: new Vector3(0, 5.86, 0), length: 4.55, parked: -1.19 } as const;
export const FAN = new Vector3(HX - 0.06, 4.5, 3.0);
/** Control posts: position, heading and the sign on the front. */
export const POSTS = [
  { id: 'ball', x: 2.35, z: 2.75, yaw: 0.35, sign: 'postBall' },
  { id: 'eject', x: 4.05, z: -1.62, yaw: 0.5, sign: 'postEject' },
] as const;
/** Where each rack bay starts along Z, and shelf heights. */
export const RACK = { x: -9.35, depth: 1.05, bay: 2.7, z0: -3.7, bays: 3, levels: [0.16, 1.5, 2.8] } as const;
export const BENCH = { x: 6.6, z: 6.95, w: 4.2, h: 0.92, d: 0.8 } as const;
export const QUIET = { x0: -9.9, x1: -5.3, z: -4.5 } as const;

const C = {
  upper: '#dcd8cd',
  steel: '#8d9296',
  dark: '#2c2f33',
  yellow: '#d99e22',
  blue: '#2f5f8a',
  orange: '#cf5c26',
  green: '#3d6a60',
  roof: '#6f7d84',
  wood: '#a9794a',
};

/** Static scenery is also an owner, so impacts can tell floor from furniture. */
export class Scenery implements BodyOwner {
  readonly kind = 'room';
}

export class Room {
  readonly group = new Group();
  readonly material: MeshStandardMaterial & { time: { value: number } };
  readonly atlas: Atlas;
  readonly owner = new Scenery();
  readonly sun: DirectionalLight;
  readonly sky: HemisphereLight;
  readonly shafts: ShaderMaterial;
  readonly probe = new Vector3(0.5, 1.7, 1.2);
  private readonly world: PhysicsWorld;
  private readonly g = new GeoBuilder();
  private readonly digits: { canvas: HTMLCanvasElement; texture: CanvasTexture };

  constructor(world: PhysicsWorld, noise: Texture) {
    this.world = world;
    this.atlas = createRoomAtlas();
    this.material = createSurfaceMaterial({
      noise,
      atlas: this.atlas.texture,
      room: {
        floorPaint: createFloorPaint(HALL.w, HALL.d),
        rect: new Vector4(-HX, -HZ, HALL.w, HALL.d),
        probe: {
          min: new Vector3(-HX, 0, -HZ),
          max: new Vector3(HX, HALL.h, HZ),
          center: this.probe,
        },
      },
    });

    this.shell();
    this.mezzanine();
    this.stairs();
    this.racks();
    this.quietRoom();
    this.services();
    this.signs();
    this.workbench();
    this.controls();

    const mesh = new Mesh(this.g.build(), this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.name = 'room';
    this.group.add(mesh);

    this.digits = this.incidentDigits();
    this.shafts = this.windowsAndShafts();

    // Late sun through the clerestory windows.
    this.sun = new DirectionalLight('#ffdcae', 9);
    this.sun.position.set(-15, 11.2, -4.4);
    this.sun.target.position.set(0, 0.5, 0.6);
    this.sun.castShadow = true;
    const cam = this.sun.shadow.camera;
    cam.left = -9.5;
    cam.right = 9.5;
    cam.top = 11.6;
    cam.bottom = -9.5;
    cam.near = 2;
    cam.far = 40;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sky = new HemisphereLight('#d3e4f2', '#98938a', 1.25);
    this.group.add(this.sun, this.sun.target, this.sky);
  }

  // ------------------------------------------------------------------- helpers

  /** Visual box plus matching collider. */
  private solid(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    surface: Surface,
    skin: Skin,
  ): void {
    this.g.box(x, y, z, sx, sy, sz, skin);
    this.collider(x, y, z, sx, sy, sz, surface);
  }

  private collider(x: number, y: number, z: number, sx: number, sy: number, sz: number, surface: Surface, rot?: Quaternion): PhysBody {
    const b = this.world.addBody({
      shape: shapes.box(sx / 2, sy / 2, sz / 2, 0.01),
      position: new Vector3(x, y, z),
      rotation: rot,
      layer: Layer.Static,
      surface,
      motion: 'static',
    });
    b.owner = this.owner;
    return b;
  }

  private sign(name: string, x: number, y: number, z: number, w: number, h: number, ry: number, glow = 0, rx = 0): void {
    this.g.quad(x, y, z, w, h, {
      color: '#ffffff',
      rough: 0.55,
      pat: Pat.Atlas,
      rect: this.atlas.rect(name),
      rot: [rx, ry, 0],
      glow,
    });
  }

  // --------------------------------------------------------------------- shell

  private shell(): void {
    const g = this.g;
    const T = 0.5;
    const H = HALL.h;
    // Floor is one big quad; the collider is thick so nothing tunnels through.
    g.quad(0, 0, 0, HALL.w, HALL.d, { color: '#ffffff', rough: 0.4, pat: Pat.Floor, rot: [-Math.PI / 2, 0, 0] });
    this.fixFloorUv();
    this.collider(0, -1, 0, HALL.w + 4, 2, HALL.d + 4, 'concrete');
    this.collider(0, H + 0.5, 0, HALL.w + 4, 1, HALL.d + 4, 'metal');

    const wall = (x: number, y: number, z: number, sx: number, sy: number, sz: number): void =>
      this.solid(x, y, z, sx, sy, sz, 'concrete', { color: C.upper, rough: 0.72, pat: Pat.Block, uv: 'world', bevel: 0 });
    // North, south, east are solid. West has four high windows.
    wall(0, H / 2, -HZ - T / 2, HALL.w + T * 2, H, T);
    wall(0, H / 2, HZ + T / 2, HALL.w + T * 2, H, T);
    wall(HX + T / 2, H / 2, 0, T, H, HALL.d);
    const y0 = 3.95;
    const y1 = 5.45;
    wall(-HX - T / 2, y0 / 2, 0, T, y0, HALL.d);
    wall(-HX - T / 2, (y1 + H) / 2, 0, T, H - y1, HALL.d);
    const edges = [-HZ, -5.9, -3.7, -2.9, -0.7, 0.1, 2.3, 3.1, 5.3, HZ];
    for (let i = 0; i < edges.length; i += 2) {
      const a = edges[i]!;
      const b = edges[i + 1]!;
      wall(-HX - T / 2, (y0 + y1) / 2, (a + b) / 2, T, y1 - y0, b - a);
    }
    for (let i = 1; i < edges.length - 1; i += 2) {
      const a = edges[i]!;
      const b = edges[i + 1]!;
      const steel: Skin = { color: C.dark, rough: 0.5, metal: 0.4, pat: Pat.Painted };
      g.box(-HX - 0.1, y0 + 0.03, (a + b) / 2, 0.36, 0.06, b - a, steel);
      for (const f of [0, 1 / 3, 2 / 3, 1]) g.box(-HX - 0.2, (y0 + y1) / 2, a + (b - a) * f, 0.06, y1 - y0, 0.045, steel);
      g.box(-HX - 0.2, (y0 + y1) / 2, (a + b) / 2, 0.06, 0.04, b - a, steel);
    }

    // Painted dado: a green band with an orange line, in relief so it catches light.
    const band = (x: number, z: number, len: number, along: 'x' | 'z'): void => {
      const sx = along === 'x' ? len : 0.012;
      const sz = along === 'x' ? 0.012 : len;
      g.box(x, 0.66, z, sx, 1.32, sz, { color: C.green, rough: 0.5, pat: Pat.Block, uv: 'world', bevel: 0 });
      g.box(x, 1.36, z, sx * (along === 'z' ? 1.6 : 1), 0.08, sz * (along === 'x' ? 1.6 : 1), {
        color: C.orange,
        rough: 0.5,
        pat: Pat.Painted,
        uv: 'world',
        bevel: 0,
      });
    };
    band(0, -HZ + 0.006, HALL.w, 'x');
    band(0, HZ - 0.006, HALL.w, 'x');
    band(-HX + 0.006, 0, HALL.d, 'z');
    band(HX - 0.006, 0, HALL.d, 'z');

    // Corrugated roof on painted steel.
    g.quad(0, H, 0, HALL.w, HALL.d, { color: C.roof, rough: 0.62, metal: 0.25, pat: Pat.Corrugated, rot: [Math.PI / 2, 0, 0] });
    const beam: Skin = { color: C.orange, rough: 0.5, metal: 0.1, pat: Pat.Painted };
    for (const z of [-5.6, -1.9, 1.9, 5.6]) {
      g.box(0, H - 0.09, z, HALL.w, 0.05, 0.24, beam);
      g.box(0, H - 0.24, z, HALL.w, 0.28, 0.05, beam);
      g.box(0, H - 0.4, z, HALL.w, 0.05, 0.24, beam);
    }
    for (const x of [-6.6, -2.2, 2.2, 6.6]) {
      g.box(x, H - 0.05, 0, 0.1, 0.1, HALL.d, { color: C.steel, rough: 0.5, metal: 0.6, pat: Pat.Brushed });
    }
    // Pilasters.
    for (const z of [-5.6, -1.9, 1.9, 5.6]) {
      for (const x of [-HX + 0.11, HX - 0.11]) {
        if (x < 0 && z > -4 && z < 4.6) {
          g.box(x, H / 2, z, 0.2, H, 0.24, beam);
          continue;
        }
        this.solid(x, H / 2, z, 0.2, H, 0.24, 'metal', beam);
      }
    }
    // Roll-up shutter on the south wall.
    g.quad(0, 1.72, HZ - 0.05, 4.9, 3.44, { color: '#a9b0b2', rough: 0.5, metal: 0.35, pat: Pat.Corrugated, rot: [0, Math.PI, 0] });
    this.swapLastQuadUv();
    for (const x of [-2.52, 2.52]) this.solid(x, 1.8, HZ - 0.09, 0.16, 3.6, 0.18, 'metal', { color: C.yellow, rough: 0.5, pat: Pat.Painted });
    this.solid(0, 3.62, HZ - 0.24, 5.3, 0.5, 0.48, 'metal', { color: C.steel, rough: 0.45, metal: 0.5, pat: Pat.Painted });
    g.box(0, 0.05, HZ - 0.07, 4.9, 0.1, 0.07, { color: C.dark, rough: 0.8, pat: Pat.Rubber });
    // Skirting.
    for (const s of [-1, 1]) {
      g.box(0, 0.06, s * (HZ - 0.02), HALL.w, 0.12, 0.05, { color: C.dark, rough: 0.7, pat: Pat.Rubber });
      g.box(s * (HX - 0.02), 0.06, 0, 0.05, 0.12, HALL.d, { color: C.dark, rough: 0.7, pat: Pat.Rubber });
    }
  }

  /** The floor pattern reads world X and Z directly. */
  private fixFloorUv(): void {
    const n = this.g.vertexCount;
    for (let i = n - 4; i < n; i++) {
      this.g.uv[i * 2] = this.g.pos[i * 3]!;
      this.g.uv[i * 2 + 1] = this.g.pos[i * 3 + 2]!;
    }
  }

  private swapLastQuadUv(): void {
    const n = this.g.vertexCount;
    for (let i = n - 4; i < n; i++) {
      const u = this.g.uv[i * 2]!;
      this.g.uv[i * 2] = this.g.uv[i * 2 + 1]! * 1.7;
      this.g.uv[i * 2 + 1] = u;
    }
  }

  // ----------------------------------------------------------------- mezzanine

  private mezzanine(): void {
    const g = this.g;
    const { y, front, x0, x1, gap } = MEZZ;
    const cz = (front - HZ) / 2;
    const dz = front + HZ;
    this.collider((x0 + x1) / 2, y - 0.09, cz, x1 - x0, 0.18, dz, 'metal');
    g.box((x0 + x1) / 2, y - 0.025, cz, x1 - x0, 0.05, dz, { color: '#7d8488', rough: 0.5, metal: 0.55, pat: Pat.Tread, uv: 'world', bevel: 0.004 });
    const beam: Skin = { color: C.orange, rough: 0.5, metal: 0.1, pat: Pat.Painted };
    // Front I-beam, wide enough to read as structure.
    for (const [oy, h, d] of [
      [-0.08, 0.05, 0.2],
      [-0.22, 0.26, 0.05],
      [-0.36, 0.05, 0.2],
    ] as const)
      g.box((x0 + x1) / 2, y + oy, front - 0.1, x1 - x0, h, d, beam);
    this.collider((x0 + x1) / 2, y - 0.22, front - 0.1, x1 - x0, 0.33, 0.2, 'metal');
    for (let x = x0 + 0.9; x < x1; x += 1.45) g.box(x, y - 0.15, cz, 0.07, 0.18, dz - 0.2, { color: C.steel, rough: 0.5, metal: 0.5, pat: Pat.Painted });
    for (const x of [-5.2, 0.0 - gap - 0.3, gap + 0.3, x1 - 0.12]) {
      this.solid(x, (y - 0.38) / 2, front - 0.1, 0.16, y - 0.38, 0.16, 'metal', beam);
      g.box(x, 0.02, front - 0.1, 0.34, 0.04, 0.34, { color: C.steel, rough: 0.5, metal: 0.7, pat: Pat.Brushed });
    }
    // Guard rail with an irresponsible gap in the middle.
    this.rail([x0 + 0.05, front - 0.06], [-gap, front - 0.06], y);
    this.rail([gap, front - 0.06], [x1 - 0.05, front - 0.06], y);
    this.rail([x1 - 0.05, front - 0.06], [x1 - 0.05, -5.85], y);
    // Hazard lip on the open edge.
    for (let i = 0; i < 9; i++) {
      g.box(-gap + 0.15 + i * 0.3, y + 0.001, front - 0.12, 0.3, 0.012, 0.2, {
        color: i % 2 ? '#24211d' : C.yellow,
        rough: 0.5,
        pat: Pat.Painted,
        bevel: 0,
      });
    }
  }

  private rail(a: [number, number], b: [number, number], y: number): void {
    const g = this.g;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len / 1.35));
    const paint: Skin = { color: C.yellow, rough: 0.42, metal: 0.05, pat: Pat.Painted };
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[1] + (b[1] - a[1]) * t;
      g.rod([x, y, z], [x, y + 1.05, z], 0.024, 10, paint);
    }
    for (const h of [0.55, 1.05]) g.rod([a[0], y + h, a[1]], [b[0], y + h, b[1]], h > 1 ? 0.028 : 0.02, 10, paint);
    const cx = (a[0] + b[0]) / 2;
    const cz = (a[1] + b[1]) / 2;
    const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    g.box(cx, y + 0.075, cz, alongX ? len : 0.012, 0.15, alongX ? 0.012 : len, paint);
    this.collider(cx, y + 0.54, cz, alongX ? len : 0.07, 1.08, alongX ? 0.07 : len, 'metal');
  }

  private stairs(): void {
    const g = this.g;
    const steps = 11;
    const rise = MEZZ.y / steps;
    const run = 0.345;
    const z0 = -HZ;
    const z1 = -5.85;
    const cz = (z0 + z1) / 2;
    for (let i = 0; i < steps; i++) {
      const top = MEZZ.y - rise * (i + 1);
      const x = MEZZ.x1 + run * (i + 0.5);
      if (top > 0.02) {
        g.box(x, top - 0.022, cz, run + 0.03, 0.045, z1 - z0, { color: '#7d8488', rough: 0.5, metal: 0.55, pat: Pat.Tread, uv: 'world', bevel: 0.004 });
        g.box(x + run / 2, top - 0.012, cz, 0.03, 0.05, z1 - z0, { color: C.yellow, rough: 0.5, pat: Pat.Painted });
        this.collider(x, top / 2, cz, run, top, z1 - z0, 'metal');
      }
    }
    // Stringers and handrail follow the slope.
    const L = run * steps;
    const ang = Math.atan2(MEZZ.y, L);
    const len = Math.hypot(MEZZ.y, L);
    const paint: Skin = { color: C.yellow, rough: 0.42, metal: 0.05, pat: Pat.Painted };
    g.box(MEZZ.x1 + L / 2, MEZZ.y / 2 - 0.1, z1, len, 0.26, 0.05, { color: C.orange, rough: 0.5, pat: Pat.Painted, rot: [0, 0, -ang] });
    for (const h of [0.55, 1.0]) g.rod([MEZZ.x1, MEZZ.y + h, z1], [MEZZ.x1 + L - 0.1, h + 0.08, z1], h > 0.9 ? 0.028 : 0.02, 10, paint);
    for (let i = 0; i <= 3; i++) {
      const t = i / 3;
      const x = MEZZ.x1 + (L - 0.1) * t;
      const y = MEZZ.y * (1 - t) + 0.08 * t;
      g.rod([x, y - 0.05, z1], [x, y + 1.0, z1], 0.024, 10, paint);
    }
    this.collider(MEZZ.x1 + L / 2, MEZZ.y / 2 + 0.52, z1, len, 1.0, 0.06, 'metal', new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -ang));
  }

  // --------------------------------------------------------------------- racks

  private racks(): void {
    const { x, depth, bay, z0, bays, levels } = RACK;
    const up: Skin = { color: C.blue, rough: 0.45, metal: 0.1, pat: Pat.Painted };
    const beam: Skin = { color: C.orange, rough: 0.45, metal: 0.1, pat: Pat.Painted };
    const top = 3.7;
    for (let i = 0; i <= bays; i++) {
      const z = z0 + i * bay;
      for (const s of [-1, 1]) this.solid(x + (s * depth) / 2, top / 2, z, 0.08, top, 0.09, 'metal', up);
      for (let y = 0.35; y < top; y += 0.62) {
        this.g.rod([x - depth / 2, y, z], [x + depth / 2, y + 0.5 > top ? top : y + 0.5, z], 0.014, 6, up);
      }
    }
    for (let i = 0; i < bays; i++) {
      const cz = z0 + (i + 0.5) * bay;
      for (const y of levels) {
        for (const s of [-1, 1]) this.g.box(x + (s * depth) / 2, y - 0.06, cz, 0.05, 0.12, bay - 0.1, beam);
        this.solid(x, y - 0.018, cz, depth - 0.02, 0.036, bay - 0.1, 'wood', {
          color: '#c29a66',
          rough: 0.8,
          pat: Pat.Wood,
        });
        this.collider(x, y - 0.08, cz, depth, 0.1, bay - 0.1, 'metal');
      }
      this.sign('rackload', x + depth / 2 + 0.03, levels[1]! - 0.062, cz, 0.56, 0.107, Math.PI / 2);
    }
  }

  // ---------------------------------------------------------------- quiet room

  private quietRoom(): void {
    // Steel frame; the panes themselves are breakable props placed by the layout.
    const { x0, x1, z } = QUIET;
    const H = 2.34;
    const fr: Skin = { color: C.dark, rough: 0.45, metal: 0.4, pat: Pat.Painted };
    const w = x1 - x0;
    this.solid((x0 + x1) / 2, H + 0.05, z, w, 0.1, 0.1, 'metal', fr);
    this.g.box((x0 + x1) / 2, 0.025, z, w, 0.05, 0.1, fr);
    this.solid(x1, H / 2, z, 0.1, H, 0.1, 'metal', fr);
    this.solid(x1, H + 0.05, (z - HZ) / 2, 0.1, 0.1, z + HZ, 'metal', fr);
    this.g.box(x1, 0.025, (z - HZ) / 2, 0.1, 0.05, z + HZ, fr);
    // Carpet, because this is where the difficult conversations happen.
    this.g.box((x0 + x1) / 2, 0.006, (z - HZ) / 2, w, 0.012, z + HZ - 0.06, { color: '#5b6d7a', rough: 0.98, pat: Pat.Fabric, uv: 'world', bevel: 0 });
    // On the front of the mezzanine beam, where it can be read before entering.
    this.sign('quiet', x1 - 0.9, MEZZ.y - 0.22, MEZZ.front + 0.004, 1.42, 0.325, 0);
  }

  // ------------------------------------------------------------------ services

  private services(): void {
    const g = this.g;
    const zinc: Skin = { color: '#a7adb0', rough: 0.38, metal: 0.85, pat: Pat.Brushed };
    // Spiral duct along the south side with drops.
    g.rod([-HX, 5.2, 4.15], [HX, 5.2, 4.15], 0.27, 22, zinc);
    for (let x = -9; x < HX; x += 1.5) g.rod([x, 5.2, 4.15], [x + 0.05, 5.2, 4.15], 0.285, 22, { ...zinc, color: '#8d9396' });
    for (const x of [-5.5, 0.4, 6.2]) {
      g.cyl(x, 4.84, 4.15, 0.16, 0.16, 0.3, 18, zinc);
      g.cyl(x, 4.66, 4.15, 0.28, 0.17, 0.1, 18, { ...zinc, color: '#d9dcda', metal: 0.2 });
      g.rod([x, 5.45, 4.15], [x, HALL.h, 4.15], 0.012, 6, zinc);
    }
    // Pipes and conduit.
    const red: Skin = { color: '#a5291f', rough: 0.4, metal: 0.1, pat: Pat.Painted };
    g.tube([[HX - 0.16, 5.6, 7.2], [HX - 0.16, 5.6, 0], [HX - 0.16, 5.6, -3.4], [HX - 0.16, 5.5, -3.55], [HX - 0.16, 1.5, -3.55]], 0.045, 10, red, 6);
    for (const z of [5, 2.5, 0]) g.rod([HX - 0.16, 5.6, z], [HX - 1.6, 5.6, z], 0.026, 8, red);
    this.solid(HX - 0.16, 1.15, -3.55, 0.28, 0.75, 0.6, 'metal', red);
    g.box(HX - 0.31, 1.15, -3.55, 0.02, 0.62, 0.48, { color: '#c2362a', rough: 0.35, pat: Pat.Painted });
    for (const [i, z] of [6.6, 6.72, 6.84].entries())
      g.tube([[-HX + 0.05, 3.4, z], [-HX + 0.05, 0.9 + i * 0.2, z]], 0.016, 8, zinc, 2);
    this.solid(-HX + 0.12, 1.45, 6.72, 0.22, 0.95, 0.62, 'metal', { color: '#8c9691', rough: 0.45, metal: 0.2, pat: Pat.Painted });
    // Cable tray over the offices.
    g.box(7, 4.9, -0.3, 0.32, 0.03, 8, zinc);
    for (const s of [-1, 1]) g.box(7 + s * 0.16, 4.94, -0.3, 0.015, 0.1, 8, zinc);
    for (const z of [-3.6, 0, 3.4]) g.rod([7, 4.95, z], [7, HALL.h, z], 0.01, 6, zinc);
    g.tube([[7.05, 4.94, -4], [7.0, 4.95, 0], [7.08, 4.94, 3.6]], 0.03, 8, { color: '#26282b', rough: 0.7 }, 6);
    // Wall fan in the east gable.
    g.lathe(HX - 0.08, 4.5, 3.0, [[0.62, -0.09], [0.7, -0.09], [0.7, 0.09], [0.62, 0.09], [0.62, -0.09]], 32, { ...zinc, rot: [0, 0, Math.PI / 2] });
    // Sprinkler heads, never once activated.
    for (const z of [5, 2.5, 0]) g.cyl(HX - 1.6, 5.52, z, 0.02, 0.05, 0.1, 10, { color: '#c9a65a', rough: 0.3, metal: 1 });
  }

  private workbench(): void {
    const { x, z, w, h, d } = BENCH;
    this.solid(x, h - 0.03, z, w, 0.06, d, 'wood', { color: C.wood, rough: 0.6, pat: Pat.Wood });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.solid(x + sx * (w / 2 - 0.1), (h - 0.06) / 2, z + sz * (d / 2 - 0.08), 0.09, h - 0.06, 0.09, 'metal', { color: C.dark, rough: 0.5, metal: 0.3, pat: Pat.Painted });
    this.solid(x, 0.3, z, w - 0.1, 0.03, d - 0.1, 'wood', { color: '#8c6a45', rough: 0.8, pat: Pat.Wood });
    // Pegboard.
    this.g.box(x, 1.83, HZ - 0.05, w, 1.35, 0.04, { color: '#b89468', rough: 0.85, pat: Pat.Plain });
    for (let i = 0; i < 34; i++) for (let j = 0; j < 10; j++) this.g.quad(x - w / 2 + 0.13 + i * 0.12, 1.26 + j * 0.125, HZ - 0.0715, 0.013, 0.013, { color: '#2a1d10', rough: 1, rot: [0, Math.PI, 0] });
  }

  /** Posts for the big red buttons, and the trolley the ball hangs from. */
  private controls(): void {
    const g = this.g;
    const body: Skin = { color: C.yellow, rough: 0.42, metal: 0.1, pat: Pat.Painted };
    const dark: Skin = { color: C.dark, rough: 0.5, metal: 0.3, pat: Pat.Painted };
    for (const p of POSTS) {
      g.at(p.x, 0, p.z, p.yaw);
      g.box(0, 0.015, 0, 0.42, 0.03, 0.42, { color: C.steel, rough: 0.45, metal: 0.7, pat: Pat.Brushed });
      g.box(0, 0.46, 0, 0.17, 0.9, 0.17, dark);
      // The top leans towards whoever is about to regret pressing it, with the sign behind.
      g.box(0, 1.0, 0.0, 0.38, 0.27, 0.26, { ...body, rot: [0.42, 0, 0], bevel: 0.02 });
      g.box(0, 1.315, -0.13, 0.42, 0.17, 0.016, { ...dark, rot: [-0.1, 0, 0] });
      g.quad(0, 1.3155, -0.1205, 0.396, 0.14, { color: '#ffffff', rough: 0.5, pat: Pat.Atlas, rect: this.atlas.rect(p.sign), rot: [-0.1, 0, 0] });
      for (const s of [-1, 1]) g.rod([s * 0.16, 1.02, -0.1], [s * 0.16, 1.34, -0.142], 0.012, 8, dark);
      g.origin();
    }
    const { pivot } = PENDULUM;
    g.box(pivot.x, HALL.h - 0.05, 0, 0.16, 0.1, 3.9, { color: C.steel, rough: 0.5, metal: 0.6, pat: Pat.Brushed });
    g.box(pivot.x, pivot.y + 0.07, 0, 0.34, 0.16, 0.44, body);
    for (const s of [-1, 1]) g.cyl(pivot.x + s * 0.14, pivot.y + 0.17, 0, 0.05, 0.05, 0.03, 14, { ...dark, rot: [0, 0, Math.PI / 2] });
  }

  // --------------------------------------------------------------------- signs

  private signs(): void {
    const N = 0;
    const S = Math.PI;
    const E = -Math.PI / 2;
    this.sign('banner', -5.55, MEZZ.y + 0.62, MEZZ.front + 0.0, 5.9, 0.92, N);
    this.g.box(-5.55, MEZZ.y + 0.62, MEZZ.front - 0.012, 5.98, 1.0, 0.012, { color: '#d9d2c2', rough: 0.8, pat: Pat.Fabric });
    this.sign('caution1', 3.6, MEZZ.y + 0.6, MEZZ.front + 0.005, 0.86, 0.62, N);
    const P = [0.79, 1.12] as const;
    this.sign('poster1', HX - 0.02, 2.35, 6.2, ...P, E);
    this.sign('poster2', HX - 0.02, 2.35, 5.15, ...P, E);
    this.sign('poster3', -4.2, 2.3, HZ - 0.02, ...P, S);
    this.sign('poster4', -5.3, 2.3, HZ - 0.02, ...P, S);
    this.sign('poster5', -6.4, 2.3, HZ - 0.02, ...P, S);
    this.sign('tools', BENCH.x, 2.78, HZ - 0.03, 3.0, 0.47, S);
    this.sign('office', HX - 0.02, 3.35, 0.2, 2.3, 0.53, E);
    this.sign('caution2', LAUNCH_PAD.x + 1.5, 1.35, MEZZ.front - 0.012, 0.62, 0.45, N);
    this.sign('caution3', -HX + 0.72, 1.7, 5.62, 0.62, 0.45, Math.PI / 2);
    this.sign('noticeboard', -8.0, 1.85, HZ - 0.03, 1.5, 0.96, S);
    this.g.box(-8.0, 1.85, HZ - 0.02, 1.58, 1.04, 0.02, { color: '#6d4c2e', rough: 0.6, pat: Pat.Wood });
    // Lit exit sign over the shutter.
    this.g.box(3.35, 3.55, HZ - 0.09, 0.62, 0.3, 0.12, { color: C.dark, rough: 0.5 });
    this.sign('exit', 3.35, 3.55, HZ - 0.155, 0.56, 0.255, S, 1.4);
    // The incident board, high on the north wall for all to admire.
    this.g.box(0, 4.72, -HZ + 0.05, 3.3, 1.5, 0.1, { color: C.dark, rough: 0.5, metal: 0.3, pat: Pat.Painted });
    this.sign('board', 0, 4.72, -HZ + 0.102, 3.18, 1.38, N, 0.12);
    // Whiteboard in the office corner.
    this.g.box(HX - 0.03, 1.95, -1.6, 0.03, 1.08, 1.82, { color: '#b9bec0', rough: 0.4, metal: 0.6 });
    this.sign('whiteboard', HX - 0.048, 1.95, -1.6, 1.74, 1.0, E);
  }

  private incidentDigits(): { canvas: HTMLCanvasElement; texture: CanvasTexture } {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const m = new Mesh(
      new PlaneGeometry(1.66, 0.52),
      new MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: new Color('#ffffff'), emissiveIntensity: 0.35, roughness: 0.5 }),
    );
    m.position.set(0, 4.72, -HZ + 0.108);
    this.group.add(m);
    queueMicrotask(() => this.setIncident('0000'));
    return { canvas, texture };
  }

  /** Writes up to four characters on the flip board. */
  setIncident(value: string): void {
    const g = this.digits.canvas.getContext('2d')!;
    g.fillStyle = '#1f3d38';
    g.fillRect(0, 0, 512, 160);
    const s = value.padStart(4, ' ').slice(-4);
    for (let i = 0; i < 4; i++) {
      const x = 10 + i * 125;
      g.fillStyle = '#f1ece0';
      g.beginPath();
      g.roundRect(x, 6, 116, 148, 10);
      g.fill();
      g.font = `800 150px ${COND}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#b3261e';
      g.fillText(s[i]!, x + 58, 88);
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.fillRect(x, 78, 116, 4);
      g.fillStyle = 'rgba(0,0,0,.07)';
      g.fillRect(x, 6, 116, 72);
    }
    this.digits.texture.needsUpdate = true;
  }

  // ------------------------------------------------------------------- windows

  private windowsAndShafts(): ShaderMaterial {
    // Bright sky outside.
    const sky = new Mesh(
      new PlaneGeometry(13, 3.2),
      new MeshBasicMaterial({ color: new Color('#ffe9c9').multiplyScalar(2.6) }),
    );
    sky.position.set(-HX - 0.9, 4.9, -0.3);
    sky.rotation.y = Math.PI / 2;
    this.group.add(sky);

    // One slanted prism of light per window, soft at the sides and fading with depth.
    const dir = new Vector3(15, -10.7, 5).normalize();
    const pos: number[] = [];
    const edge: number[] = [];
    const idx: number[] = [];
    for (const [a, b] of [
      [-5.9, -3.7],
      [-2.9, -0.7],
      [0.1, 2.3],
      [3.1, 5.3],
    ] as const) {
      const layers = 7;
      for (let k = 0; k < layers; k++) {
        const y = 4.0 + ((k + 0.5) / layers) * 1.4;
        const len = y / -dir.y;
        const base = pos.length / 3;
        for (const [z, e] of [[a, 0], [b, 1]] as const) {
          pos.push(-HX, y, z);
          edge.push(e, 0);
          pos.push(-HX + dir.x * len, y + dir.y * len, z + dir.z * len);
          edge.push(e, 1);
        }
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(edge), 2));
    geo.setIndex(idx);
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uStrength: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vP;
        void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vP; uniform float uTime; uniform float uStrength;
        float h(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float n(vec3 p) { vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
                     mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
        void main() {
          float side = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float depth = smoothstep(0.0, 0.05, vUv.y) * pow(1.0 - vUv.y, 0.8);
          float dust = 0.55 + 0.75 * n(vP * 1.1 + vec3(uTime * 0.05, uTime * 0.03, 0.0));
          gl_FragColor = vec4(vec3(1.0, 0.8, 0.53) * side * depth * dust * 0.026 * uStrength, 1.0);
        }`,
    });
    const mesh = new Mesh(geo, mat);
    mesh.renderOrder = 20;
    mesh.name = 'shafts';
    this.group.add(mesh);
    return mat;
  }

  update(time: number): void {
    this.material.time.value = time;
    this.shafts.uniforms.uTime!.value = time;
  }
}
