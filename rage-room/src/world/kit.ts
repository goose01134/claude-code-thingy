import type { Surface } from '../physics/surfaces.ts';
import type { ShapeSpec, V3 } from '../physics/shapes.ts';
import { type GeoBuilder, Pat, type Skin } from '../render/GeoBuilder.ts';
import { crackBox, crackShell, type Shard, type ShellOptions } from './fracture.ts';

export type { ShapeSpec, V3 };

export type Spray =
  | 'paper'
  | 'splinters'
  | 'glass'
  | 'ceramic'
  | 'sparks'
  | 'dust'
  | 'juice'
  | 'water'
  | 'soil'
  | 'plastic'
  | 'foam'
  | 'feathers'
  | 'gold';

/** One rigid component. Whole props are welded from these and fall apart into them. */
export interface PartSpec {
  at: V3;
  rot?: V3;
  mass: number;
  surface: Surface;
  shapes: ShapeSpec[];
  draw?: (g: GeoBuilder) => void;
  /** Goes to the transparent batch. */
  clear?: (g: GeoBuilder) => void;
  /** Fresh breaks. Created lazily, once. */
  shards?: () => Shard[];
  /** Shatter every time, or only when hit much harder than needed. */
  brittle?: boolean;
  /** Shards are see-through. */
  clearShards?: boolean;
}

export interface WeaponSpec {
  /** Where the hand holds it, in prop space with the handle along +Y. */
  grip: V3;
  /** Distance from the grip to the business end. */
  reach: number;
  /** Momentum delivered by a full swing, N*s. */
  power: number;
  /** Seconds for a full swing. Heavy things take longer. */
  time: number;
  two?: boolean;
  radius?: number;
  /** Which side lands first: the x face (default) or the flat z face, like a pan. */
  face?: 'x' | 'z';
}

export type PropGroup = 'Office' | 'Furniture' | 'Fragile' | 'Yard' | 'Weapons' | 'Toys' | 'Hazards';

export interface PropDef {
  id: string;
  label: string;
  note: string;
  group: PropGroup;
  price: number;
  parts: PartSpec[];
  /** Blow needed to break it when new, N*s. Omit for things that never break. */
  tough?: number;
  spray?: Spray[];
  weapon?: WeaponSpec;
  /** Possible instance colours, multiplied over the whole prop. */
  tints?: string[];
  restitution?: number;
  friction?: number;
  linearDamping?: number;
  angularDamping?: number;
  /** Rolls or slides freely while upright. */
  casters?: boolean;
  boom?: { power: number; radius: number; kind: 'fire' | 'foam' };
  /** Loose things released on breaking. */
  spill?: { id: string; count: number }[];
  use?: 'radio' | 'print' | 'spray' | 'squeak' | 'vend';
  sound?: 'pan' | 'piano' | 'squeak' | 'guitar' | 'pin';
  /** Part of the building: not offered in the object menu. */
  fixture?: boolean;
}

// ---------------------------------------------------------------------- skins

export const paint = (color: string, rough = 0.45): Skin => ({ color, rough, metal: 0.05, pat: Pat.Painted });
export const plastic = (color: string, rough = 0.42): Skin => ({ color, rough, pat: Pat.Plain });
export const wood = (color = '#b98a57', rough = 0.62): Skin => ({ color, rough, pat: Pat.Wood });
export const steel = (color = '#aab0b3', rough = 0.34): Skin => ({ color, rough, metal: 0.92, pat: Pat.Brushed });
export const cloth = (color: string): Skin => ({ color, rough: 0.96, pat: Pat.Fabric });
export const rubber = (color = '#26272a', rough = 0.8): Skin => ({ color, rough, pat: Pat.Rubber });
export const card = (color = '#c1935f'): Skin => ({ color, rough: 0.9, pat: Pat.Cardboard });
export const glaze = (color: string): Skin => ({ color, rough: 0.16, pat: Pat.Ceramic });
export const stone = (color: string): Skin => ({ color, rough: 0.92, pat: Pat.Concrete });
export const RAW_WOOD: Skin = { color: '#e2bd87', rough: 0.85, pat: Pat.Wood };

let atlasRect: (name: string) => [number, number, number, number] = () => [0, 0, 1, 1];
/** The catalogue is plain data; the artwork is bound in once it has been drawn. */
export function bindAtlas(f: typeof atlasRect): void {
  atlasRect = f;
}
/** Printed face. */
export const print = (name: string, extra: Skin = {}): Skin & { rect: [number, number, number, number] } => ({
  color: '#ffffff',
  rough: 0.5,
  pat: Pat.Atlas,
  rect: atlasRect(name),
  ...extra,
});
export const lit = (name: string, glow = 1.1): Skin & { rect: [number, number, number, number] } => ({
  color: '#ffffff',
  pat: Pat.Screen,
  glow,
  rect: atlasRect(name),
});

// ---------------------------------------------------------------------- parts

export interface PartOptions {
  rot?: V3;
  surface?: Surface;
  /** Number of pieces it cracks into. */
  shards?: number;
  brittle?: boolean;
  core?: Skin;
  stretch?: [number, number, number];
  bevel?: number;
  /** Extra detail drawn on top. */
  extra?: (g: GeoBuilder) => void;
  round?: number;
}

/** Box component. */
export function slab(size: V3, at: V3, skin: Skin, mass: number, o: PartOptions = {}): PartSpec {
  const [x, y, z] = size;
  const s: PartSpec = {
    at,
    mass,
    surface: o.surface ?? 'wood',
    shapes: [{ k: 'box', h: [x / 2, y / 2, z / 2], round: o.round }],
    draw: (g) => {
      g.box(0, 0, 0, x, y, z, { bevel: o.bevel ?? 0.008, ...skin });
      o.extra?.(g);
    },
  };
  if (o.rot) s.rot = o.rot;
  if (o.shards) {
    const count = o.shards;
    s.shards = () =>
      crackBox(x / 2, y / 2, z / 2, {
        count,
        skin,
        core: o.core ?? skin,
        stretch: o.stretch ?? (o.surface === undefined || o.surface === 'wood' ? grain(size) : [1, 1, 1]),
        seed: Math.round(x * 977 + y * 1543 + z * 2221),
      });
  }
  if (o.brittle) s.brittle = true;
  return s;
}

/** Wood splits along its longest side. */
function grain(size: V3): [number, number, number] {
  const m = Math.max(...size);
  return size.map((v) => (v === m ? 4 : 1)) as [number, number, number];
}

/** Upright cylinder component. */
export function post(r0: number, r1: number, h: number, at: V3, skin: Skin, mass: number, o: PartOptions = {}): PartSpec {
  const s: PartSpec = {
    at,
    mass,
    surface: o.surface ?? 'metal',
    shapes: [{ k: 'cyl', hh: h / 2, r: Math.max(r0, r1), round: o.round }],
    draw: (g) => {
      g.cyl(0, 0, 0, r0, r1, h, 20, { bevel: o.bevel ?? 0.005, ...skin });
      o.extra?.(g);
    },
  };
  if (o.rot) s.rot = o.rot;
  return s;
}

/** Anything else. */
export function part(at: V3, mass: number, surface: Surface, shapes: ShapeSpec[], draw: (g: GeoBuilder) => void, more: Partial<PartSpec> = {}): PartSpec {
  return { at, mass, surface, shapes, draw, ...more };
}

/** Hollow turned object that shatters into curved shards. */
export function vessel(
  at: V3,
  mass: number,
  surface: Surface,
  shapes: ShapeSpec[],
  o: ShellOptions & { seg?: number; clear?: boolean; extra?: (g: GeoBuilder) => void; solidShards?: () => Shard[] },
): PartSpec {
  const inner: [number, number][] = [];
  // Inside wall, so open vessels look hollow.
  for (let i = o.profile.length - 1; i > 0; i--) {
    const [r, y] = o.profile[i]!;
    if (r > o.thickness * 1.5) inner.push([r - o.thickness, i === o.profile.length - 1 ? y : Math.max(y, o.profile[0]![1] + o.thickness)]);
  }
  inner.push([0, o.profile[0]![1] + o.thickness]);
  const draw = (g: GeoBuilder): void => {
    g.lathe(0, 0, 0, [...o.profile, inner[0]!], o.seg ?? 28, o.skin);
    g.lathe(0, 0, 0, inner, o.seg ?? 28, o.inside ?? o.skin);
    o.extra?.(g);
  };
  const s: PartSpec = {
    at,
    mass,
    surface,
    shapes,
    shards: () => [...crackShell(o), ...(o.solidShards?.() ?? [])],
    brittle: true,
  };
  if (o.clear) {
    s.clear = draw;
    s.clearShards = true;
  } else s.draw = draw;
  return s;
}
