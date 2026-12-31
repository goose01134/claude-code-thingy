import { Vector3 } from 'three';
import { type GeoBuilder, Pat, type Skin } from '../render/GeoBuilder.ts';
import { crackBox } from './fracture.ts';
import {
  card,
  cloth,
  glaze,
  lit,
  paint,
  part,
  type PartSpec,
  plastic,
  post,
  print,
  type PropDef,
  RAW_WOOD,
  rubber,
  slab,
  steel,
  stone,
  type V3,
  vessel,
  wood,
} from './kit.ts';

const CREAM = '#e4dfd2';
const DARK = '#2b2e32';
const GLASS: Skin = { color: '#bfe0da', rough: 0.05, pat: Pat.Ceramic };
const GREEN_GLASS: Skin = { color: '#3f7a4c', rough: 0.06, pat: Pat.Ceramic };

const defs: PropDef[] = [];
const add = (d: PropDef): void => {
  defs.push(d);
};

const TAU = Math.PI * 2;

// ==================================================================== furniture

add({
  id: 'desk',
  label: 'Office desk',
  note: 'Ergonomic, if you are a desk.',
  group: 'Furniture',
  price: 180,
  tough: 210,
  spray: ['splinters'],
  parts: [
    slab([1.4, 0.035, 0.7], [0, 0.735, 0], wood('#c69a66', 0.5), 14, { shards: 5, core: RAW_WOOD, bevel: 0.006 }),
    ...([-1, 1] as const).map((s) =>
      part([s * 0.62, 0.36, 0], 3.4, 'metal', [
        { k: 'box', h: [0.022, 0.34, 0.03], at: [0, 0, 0.27] },
        { k: 'box', h: [0.022, 0.34, 0.03], at: [0, 0, -0.27] },
        { k: 'box', h: [0.025, 0.02, 0.33], at: [0, -0.34, 0] },
      ], (g) => {
        for (const z of [-0.27, 0.27]) g.box(0, 0, z, 0.045, 0.7, 0.06, paint(DARK));
        g.box(0, -0.34, 0, 0.05, 0.035, 0.66, paint(DARK));
        g.box(0, 0.33, 0, 0.04, 0.035, 0.6, paint(DARK));
      }),
    ),
    slab([1.18, 0.34, 0.018], [0, 0.54, -0.27], wood('#b98a57'), 3, { shards: 3, core: RAW_WOOD }),
    part([0.38, 0.45, 0.02], 7, 'metal', [{ k: 'box', h: [0.19, 0.25, 0.27] }], (g) => {
      g.box(0, 0, 0, 0.38, 0.5, 0.54, plastic(CREAM));
      for (const y of [-0.16, 0, 0.16]) {
        g.box(0, y, 0.272, 0.355, 0.145, 0.014, plastic('#d3cdbd'));
        g.box(0, y + 0.04, 0.285, 0.13, 0.014, 0.016, steel());
      }
    }),
  ],
});

add({
  id: 'chair',
  label: 'Swivel chair',
  note: 'Five wheels, no brakes, big plans.',
  group: 'Furniture',
  price: 95,
  tough: 150,
  spray: ['feathers', 'plastic'],
  casters: true,
  tints: ['#ffffff', '#ffffff', '#d8c9c0'],
  parts: [
    part([0, 0.08, 0], 3.2, 'plastic', [{ k: 'cyl', hh: 0.045, r: 0.3, at: [0, -0.02, 0] }], (g) => {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.3;
        g.box(Math.sin(a) * 0.15, 0.015, Math.cos(a) * 0.15, 0.05, 0.035, 0.31, { ...plastic(DARK), rot: [0, a, 0], bevel: 0.012 });
        g.cyl(Math.sin(a) * 0.29, -0.045, Math.cos(a) * 0.29, 0.032, 0.032, 0.05, 12, { ...rubber(), rot: [0, a, Math.PI / 2] });
      }
      g.cyl(0, 0.05, 0, 0.045, 0.035, 0.08, 14, plastic(DARK));
    }),
    post(0.026, 0.026, 0.27, [0, 0.27, 0], steel(), 1.4),
    slab([0.48, 0.085, 0.47], [0, 0.46, 0.01], cloth('#b8402c'), 3.4, { surface: 'plastic', bevel: 0.035 }),
    part([0, 0.79, -0.23], 2.8, 'plastic', [{ k: 'box', h: [0.22, 0.27, 0.035] }], (g) => {
      g.box(0, 0.03, 0.01, 0.44, 0.48, 0.07, { ...cloth('#b8402c'), bevel: 0.03 });
      g.box(0, 0.02, -0.035, 0.38, 0.42, 0.03, { ...plastic(DARK), bevel: 0.014 });
      g.box(0, -0.25, -0.03, 0.07, 0.26, 0.025, plastic(DARK));
    }),
    ...([-1, 1] as const).map((s) =>
      part([s * 0.265, 0.6, 0], 0.7, 'plastic', [{ k: 'box', h: [0.022, 0.09, 0.13] }], (g) => {
        g.box(0, 0.075, 0, 0.05, 0.03, 0.26, { ...plastic(DARK), bevel: 0.012 });
        g.box(0, -0.02, 0, 0.028, 0.18, 0.05, plastic(DARK));
      }),
    ),
  ],
});

add({
  id: 'cabinet',
  label: 'Filing cabinet',
  note: 'Contains every form except the one you need.',
  group: 'Furniture',
  price: 140,
  tough: 420,
  spray: ['paper', 'paper'],
  tints: ['#ffffff', '#c9d6d2', '#dfcfae'],
  parts: [
    slab([0.46, 1.28, 0.56], [0, 0.66, -0.02], paint('#9aa39f', 0.5), 20, { surface: 'metal', bevel: 0.012 }),
    ...[0.19, 0.5, 0.81, 1.12].map((y) =>
      part([0, y, 0.28], 3.2, 'metal', [{ k: 'box', h: [0.21, 0.14, 0.02] }], (g) => {
        g.box(0, 0, 0, 0.42, 0.285, 0.022, { ...paint('#a7b0ac', 0.48), bevel: 0.006 });
        g.box(0, 0.045, 0.022, 0.13, 0.018, 0.028, steel());
        g.box(0, 0.09, 0.0135, 0.1, 0.034, 0.004, plastic(CREAM));
      }),
    ),
  ],
});

add({
  id: 'divider',
  label: 'Cubicle wall',
  note: 'Privacy, except for sounds, smells and despair.',
  group: 'Furniture',
  price: 70,
  tough: 190,
  spray: ['dust', 'splinters'],
  tints: ['#ffffff', '#c7dcd6', '#e9d5b4'],
  parts: [
    slab([1.16, 1.38, 0.035], [0, 0.76, 0], cloth('#8a9aa3'), 6, { surface: 'drywall', shards: 6, core: card() }),
    slab([1.24, 0.045, 0.055], [0, 1.47, 0], steel('#c3c7c8', 0.45), 1.4, { surface: 'metal' }),
    ...([-1, 1] as const).map((s) => slab([0.045, 1.44, 0.055], [s * 0.6, 0.74, 0], steel('#c3c7c8', 0.45), 1.3, { surface: 'metal' })),
    ...([-1, 1] as const).map((s) => slab([0.05, 0.035, 0.42], [s * 0.6, 0.018, 0], paint(DARK), 1.4, { surface: 'metal' })),
  ],
});

add({
  id: 'shelf',
  label: 'Bookcase',
  note: 'Self-help. It cannot help itself.',
  group: 'Furniture',
  price: 120,
  tough: 260,
  spray: ['splinters', 'dust'],
  spill: [{ id: 'book', count: 7 }],
  parts: [
    ...([-1, 1] as const).map((s) => slab([0.03, 1.7, 0.3], [s * 0.44, 0.85, 0], wood('#8d6238'), 5, { shards: 3, core: RAW_WOOD })),
    slab([0.88, 1.66, 0.012], [0, 0.85, -0.143], wood('#9b6e42'), 3, { shards: 4, core: RAW_WOOD }),
    ...[0.05, 0.46, 0.87, 1.28, 1.68].map((y, i) =>
      part([0, y, 0], 2.6, 'wood', [{ k: 'box', h: [0.425, 0.014, 0.145] }], (g) => {
        g.box(0, 0, 0, 0.85, 0.026, 0.29, wood('#8d6238'));
        if (i === 4) return;
        // Rows of books between the shelves.
        const cols = ['#a5392c', '#2f5d56', '#d7a43a', '#35506e', '#e4dfd2', '#6d3f5a', '#58734a'];
        let x = -0.39;
        let n = i * 5 + 3;
        while (x < 0.3) {
          n = (n * 16807) % 2147483647;
          const w = 0.022 + (n % 100) / 4200;
          const h = 0.2 + (n % 77) / 700;
          const d = 0.17 + (n % 31) / 700;
          if (n % 9 !== 0) g.box(x + w / 2, 0.013 + h / 2, 0.02, w * 0.94, h, d, { color: cols[n % 7]!, rough: 0.7, bevel: 0.003, rot: n % 11 === 0 ? [0, 0, -0.16] : [0, 0, 0] });
          x += w + (n % 11 === 0 ? 0.05 : 0.001);
        }
      }),
    ),
  ],
});

add({
  id: 'table',
  label: 'Meeting table',
  note: 'Could have been an email.',
  group: 'Furniture',
  price: 160,
  tough: 230,
  spray: ['splinters'],
  parts: [
    part([0, 0.72, 0], 13, 'wood', [{ k: 'cyl', hh: 0.018, r: 0.58 }], (g) => g.cyl(0, 0, 0, 0.58, 0.58, 0.036, 40, { ...wood('#a97a48', 0.45), bevel: 0.008 }), {
      shards: () => crackBox(0.5, 0.018, 0.5, { count: 6, seed: 5, skin: wood('#a97a48', 0.45), core: RAW_WOOD, stretch: [3, 1, 1] }),
    }),
    post(0.05, 0.04, 0.66, [0, 0.37, 0], steel(), 5),
    post(0.3, 0.08, 0.05, [0, 0.025, 0], paint(DARK), 7),
  ],
});

add({
  id: 'stool',
  label: 'Bar stool',
  note: 'Bar not included.',
  group: 'Furniture',
  price: 35,
  tough: 130,
  spray: ['splinters'],
  tints: ['#ffffff', '#e8b08a', '#a9c9bf'],
  parts: [
    post(0.17, 0.175, 0.045, [0, 0.72, 0], wood('#b98a57', 0.5), 2.2, { surface: 'wood' }),
    ...[0, 1, 2, 3].map((i) => {
      const a = (i / 4) * TAU + Math.PI / 4;
      return slab([0.035, 0.7, 0.035], [Math.sin(a) * 0.165, 0.35, Math.cos(a) * 0.165], wood('#a87848'), 0.8, { rot: [Math.cos(a) * -0.09, 0, Math.sin(a) * 0.09] });
    }),
    part([0, 0.26, 0], 0.7, 'metal', [{ k: 'cyl', hh: 0.012, r: 0.18 }], (g) => {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        g.box(Math.sin(a) * 0.135, 0, Math.cos(a) * 0.135, 0.24, 0.018, 0.018, { ...steel(), rot: [0, a, 0] });
      }
    }),
  ],
});

add({
  id: 'piano',
  label: 'Upright piano',
  note: 'Out of tune, but dramatic from a height.',
  group: 'Furniture',
  price: 900,
  tough: 950,
  spray: ['splinters', 'splinters', 'dust'],
  sound: 'piano',
  parts: [
    slab([1.4, 1.12, 0.36], [0, 0.62, -0.1], { color: '#3a2015', rough: 0.24, pat: Pat.Wood }, 95, { shards: 9, core: RAW_WOOD, bevel: 0.014 }),
    slab([1.46, 0.035, 0.42], [0, 1.2, -0.09], { color: '#44261a', rough: 0.24, pat: Pat.Wood }, 6, { shards: 3, core: RAW_WOOD }),
    part([0, 0.68, 0.2], 14, 'wood', [{ k: 'box', h: [0.68, 0.05, 0.13] }], (g) => {
      g.box(0, 0, 0, 1.36, 0.09, 0.26, { color: '#3a2015', rough: 0.24, pat: Pat.Wood });
      g.quad(0, 0.0465, 0.035, 1.2, 0.15, { ...print('piano', { rough: 0.25 }), rot: [-Math.PI / 2, 0, 0] });
      g.box(0, 0.06, -0.075, 1.22, 0.03, 0.03, { color: '#5a1f18', rough: 0.9 });
    }),
    ...([-1, 1] as const).map((s) => slab([0.07, 0.64, 0.07], [s * 0.63, 0.32, 0.26], { color: '#3a2015', rough: 0.3, pat: Pat.Wood }, 2.4)),
    slab([1.4, 0.08, 0.5], [0, 0.04, -0.03], { color: '#2f1a11', rough: 0.35, pat: Pat.Wood }, 10),
  ],
});

add({
  id: 'toilet',
  label: 'Executive washroom',
  note: 'The only door in the building that locked.',
  group: 'Furniture',
  price: 130,
  tough: 190,
  spray: ['ceramic', 'water', 'water'],
  parts: [
    part([0, 0.2, 0.08], 17, 'ceramic', [{ k: 'cyl', hh: 0.2, r: 0.17 }], (g) => {
      g.lathe(0, -0.2, 0, [[0, 0], [0.13, 0], [0.125, 0.05], [0.1, 0.16], [0.13, 0.27], [0.19, 0.36], [0.2, 0.4], [0.17, 0.4], [0.13, 0.33], [0.05, 0.26], [0, 0.25]], 30, glaze('#f0eee6'));
    }, { shards: () => crackBox(0.15, 0.19, 0.15, { count: 9, seed: 9, skin: glaze('#f0eee6'), core: { color: '#e4dccb', rough: 0.9 } }), brittle: true }),
    part([0, 0.425, 0.08], 1.4, 'plastic', [{ k: 'cyl', hh: 0.014, r: 0.2 }], (g) => {
      g.lathe(0, 0, 0, [[0.115, -0.012], [0.2, -0.012], [0.206, 0], [0.195, 0.014], [0.125, 0.014], [0.115, -0.012]], 30, plastic('#5a3420', 0.35));
    }),
    slab([0.4, 0.36, 0.18], [0, 0.58, -0.2], glaze('#f0eee6'), 11, { surface: 'ceramic', shards: 7, brittle: true, bevel: 0.025, stretch: [1, 1, 1], core: { color: '#e4dccb', rough: 0.9 } }),
    slab([0.43, 0.035, 0.21], [0, 0.78, -0.2], glaze('#f0eee6'), 2, { surface: 'ceramic', bevel: 0.012, extra: (g) => g.cyl(0, 0.026, 0, 0.022, 0.022, 0.018, 14, steel()) }),
  ],
});

// ======================================================================= office

const panel = (screen: string): PartSpec =>
  part([0, 0.36, 0], 2.6, 'electronics', [{ k: 'box', h: [0.285, 0.175, 0.02] }], (g) => {
    g.box(0, 0, 0, 0.57, 0.35, 0.032, { ...plastic(DARK, 0.35), bevel: 0.01 });
    g.box(0, 0, -0.025, 0.3, 0.2, 0.03, { ...plastic(DARK, 0.5), bevel: 0.012 });
    g.quad(0, 0.004, 0.0166, 0.54, 0.31, lit(screen, 1.25));
  }, {
    shards: () => crackBox(0.285, 0.175, 0.016, { count: 9, seed: 21, radial: true, skin: { color: '#15181b', rough: 0.2 }, core: { color: '#4d7a5a', rough: 0.6 } }),
    brittle: true,
  });

for (const [i, screen] of ['screenSheet', 'screenMail', 'screenCrash', 'screenCall'].entries())
  add({
    id: `monitor${i}`,
    label: ['Spreadsheet monitor', 'Inbox monitor', 'Crashed monitor', 'Video call monitor'][i]!,
    note: ['Circular reference detected.', '4,812 unread. All urgent.', 'It gave up before you did.', 'Everybody can see you.'][i]!,
    group: 'Office',
    price: 110,
    tough: 26,
    spray: ['glass', 'sparks'],
    parts: [
      panel(screen),
      part([0, 0.15, -0.045], 0.7, 'plastic', [{ k: 'box', h: [0.03, 0.13, 0.014] }], (g) => g.box(0, 0, 0, 0.065, 0.26, 0.026, { ...plastic(DARK, 0.4), bevel: 0.008 })),
      part([0, 0.012, 0], 1.5, 'plastic', [{ k: 'box', h: [0.12, 0.011, 0.09] }], (g) => g.box(0, 0, 0, 0.25, 0.022, 0.19, { ...plastic(DARK, 0.4), bevel: 0.009 })),
    ],
  });

add({
  id: 'keyboard',
  label: 'Keyboard',
  note: 'The caps lock is structural.',
  group: 'Office',
  price: 18,
  tough: 9,
  spray: ['plastic', 'plastic'],
  parts: [
    part([0, 0.014, 0], 0.75, 'plastic', [{ k: 'box', h: [0.225, 0.013, 0.075] }], (g) => {
      g.box(0, 0, 0, 0.45, 0.024, 0.15, { ...plastic('#35383c'), bevel: 0.006 });
      g.quad(0, 0.0125, 0, 0.44, 0.14, { ...print('keys'), rot: [-Math.PI / 2, 0, 0] });
    }, { shards: () => crackBox(0.225, 0.011, 0.075, { count: 4, seed: 3, skin: plastic('#35383c'), core: { color: '#4d7a5a', rough: 0.6 }, stretch: [2, 1, 1] }), brittle: true }),
  ],
});

add({
  id: 'pc',
  label: 'Computer',
  note: 'The fan sounds like a helicopter with doubts.',
  group: 'Office',
  price: 420,
  tough: 95,
  spray: ['sparks', 'plastic', 'sparks'],
  parts: [
    part([0, 0.21, 0], 6.5, 'electronics', [{ k: 'box', h: [0.09, 0.2, 0.2] }], (g) => {
      g.box(0, 0, 0, 0.18, 0.41, 0.4, { ...paint('#8f948f', 0.5), bevel: 0.008 });
      g.box(0, -0.206, 0.15, 0.14, 0.012, 0.03, rubber());
      g.box(0, -0.206, -0.15, 0.14, 0.012, 0.03, rubber());
    }, { shards: () => crackBox(0.085, 0.19, 0.19, { count: 5, seed: 8, skin: { color: '#4d7a5a', rough: 0.55 }, core: steel('#8d9396') }) }),
    part([0, 0.21, 0.205], 0.6, 'plastic', [{ k: 'box', h: [0.092, 0.205, 0.01] }], (g) => {
      g.box(0, 0, 0, 0.186, 0.415, 0.02, { ...plastic('#33363a'), bevel: 0.006 });
      g.quad(0, 0, 0.0105, 0.17, 0.385, print('pcFront'));
    }),
    ...([-1, 1] as const).map((s) => slab([0.008, 0.4, 0.39], [s * 0.095, 0.21, -0.002], paint('#a3a89f', 0.45), 0.9, { surface: 'metal', bevel: 0.002 })),
  ],
});

add({
  id: 'laptop',
  label: 'Laptop',
  note: 'Someone is drafting a resignation.',
  group: 'Office',
  price: 650,
  tough: 16,
  spray: ['glass', 'sparks', 'plastic'],
  parts: [
    part([0, 0.011, 0.02], 1.1, 'electronics', [{ k: 'box', h: [0.165, 0.01, 0.115] }], (g) => {
      g.box(0, 0, 0, 0.33, 0.018, 0.23, { ...steel('#b9bdbf', 0.4), bevel: 0.006 });
      g.quad(0, 0.0095, -0.03, 0.29, 0.1, { ...print('keys'), rot: [-Math.PI / 2, 0, 0] });
      g.quad(0, 0.0095, 0.073, 0.1, 0.055, { color: '#8f9496', rough: 0.3, rot: [-Math.PI / 2, 0, 0] });
    }),
    part([0, 0.125, -0.13], 0.6, 'electronics', [{ k: 'box', h: [0.165, 0.11, 0.006] }], (g) => {
      g.box(0, 0, 0, 0.33, 0.225, 0.01, { ...steel('#b9bdbf', 0.4), bevel: 0.004 });
      g.quad(0, 0, 0.0054, 0.312, 0.2, lit('laptop', 1));
    }, { rot: [-0.24, 0, 0], shards: () => crackBox(0.165, 0.11, 0.005, { count: 6, seed: 4, radial: true, skin: { color: '#1c1f22', rough: 0.2 } }), brittle: true }),
  ],
});

add({
  id: 'printer',
  label: 'The printer',
  note: 'It knows what it did.',
  group: 'Office',
  price: 380,
  tough: 175,
  spray: ['paper', 'sparks', 'plastic', 'paper'],
  use: 'print',
  parts: [
    part([0, 0.16, 0], 11, 'electronics', [{ k: 'box', h: [0.23, 0.155, 0.2] }], (g) => {
      g.box(0, 0, 0, 0.46, 0.31, 0.4, { ...plastic('#d9d4c6'), bevel: 0.016 });
      g.box(0, -0.075, 0.2, 0.38, 0.1, 0.012, { ...plastic('#c4beae'), bevel: 0.004 });
      g.box(0, -0.06, 0.21, 0.1, 0.016, 0.014, plastic('#6f6c64'));
      g.box(0, 0.045, 0.195, 0.34, 0.035, 0.014, { color: '#17191b', rough: 0.9 });
      g.quad(0.115, 0.108, 0.2012, 0.17, 0.054, print('printerPanel', { glow: 0.5 }));
    }, { shards: () => crackBox(0.2, 0.13, 0.17, { count: 6, seed: 14, skin: { color: '#4b4f53', rough: 0.5, metal: 0.4 }, core: { color: '#4d7a5a', rough: 0.6 } }) }),
    slab([0.44, 0.035, 0.36], [0, 0.333, -0.01], plastic('#cfc9ba'), 1.6, { surface: 'plastic', bevel: 0.012, extra: (g) => g.box(0, 0.02, 0.02, 0.32, 0.006, 0.22, plastic('#3a3d40')) }),
    slab([0.34, 0.012, 0.14], [0, 0.19, 0.27], plastic('#6f6c64'), 0.5, { surface: 'plastic', rot: [0.18, 0, 0], extra: (g) => g.box(0, 0.009, 0, 0.21, 0.006, 0.13, { color: '#f7f5ee', rough: 0.9 }) }),
    slab([0.3, 0.2, 0.012], [0, 0.43, -0.15], plastic('#8a867b'), 0.5, { surface: 'plastic', rot: [-0.3, 0, 0], extra: (g) => g.box(0, 0.045, 0.009, 0.21, 0.2, 0.008, { color: '#f7f5ee', rough: 0.9 }) }),
    ...([-1, 1] as const).map((s) => slab([0.014, 0.28, 0.37], [s * 0.232, 0.16, 0], plastic('#d9d4c6'), 0.9, { surface: 'plastic', bevel: 0.004 })),
  ],
});

add({
  id: 'cooler',
  label: 'Water cooler',
  note: 'Gossip station. Nineteen litres of rumour.',
  group: 'Office',
  price: 150,
  tough: 150,
  spray: ['water', 'water', 'water', 'plastic'],
  parts: [
    slab([0.31, 0.92, 0.31], [0, 0.46, 0], plastic('#e6e3da'), 9, {
      surface: 'plastic',
      bevel: 0.02,
      extra: (g) => {
        g.box(0, 0.2, 0.14, 0.23, 0.26, 0.05, { color: '#2d3134', rough: 0.6, bevel: 0.01 });
        for (const [x, c] of [[-0.055, '#c23a2a'], [0.055, '#2f6fb0']] as const) {
          g.box(x, 0.26, 0.175, 0.035, 0.05, 0.05, { ...plastic(c), bevel: 0.008 });
          g.cyl(x, 0.225, 0.185, 0.01, 0.01, 0.03, 10, steel());
        }
        g.box(0, 0.085, 0.17, 0.2, 0.014, 0.07, steel());
      },
    }),
    part([0, 1.13, 0], 15, 'plastic', [{ k: 'cyl', hh: 0.19, r: 0.135, round: 0.03 }], (g) => {
      g.cyl(0, -0.2, 0, 0.06, 0.06, 0.06, 18, plastic('#3f86b0'));
    }, {
      clear: (g) => {
        g.lathe(0, 0, 0, [[0.05, -0.215], [0.06, -0.19], [0.13, -0.13], [0.135, -0.09], [0.129, -0.05], [0.135, -0.01], [0.129, 0.03], [0.135, 0.07], [0.135, 0.17], [0.12, 0.2], [0, 0.2]], 28, { color: '#7fb8d8', rough: 0.08 });
        g.lathe(0, 0, 0, [[0, -0.2], [0.05, -0.2], [0.124, -0.13], [0.124, 0.1], [0, 0.1]], 24, { color: '#5fa3cc', rough: 0.03 });
      },
      shards: () => crackBox(0.1, 0.18, 0.1, { count: 6, seed: 2, skin: { color: '#7fb8d8', rough: 0.1 } }),
      brittle: true,
      clearShards: true,
    }),
  ],
});

add({
  id: 'phone',
  label: 'Desk phone',
  note: 'It has been ringing since March.',
  group: 'Office',
  price: 40,
  tough: 14,
  spray: ['plastic', 'sparks'],
  parts: [
    part([0, 0.03, 0], 0.7, 'plastic', [{ k: 'box', h: [0.1, 0.026, 0.09] }], (g) => {
      g.box(0, 0, 0, 0.2, 0.05, 0.18, { ...plastic('#33363a'), bevel: 0.012 });
      g.quad(0.0, 0.0262, 0.0, 0.18, 0.15, { ...print('phone'), rot: [-Math.PI / 2, 0, 0] });
    }),
    part([-0.055, 0.077, 0], 0.25, 'plastic', [{ k: 'box', h: [0.022, 0.02, 0.1] }], (g) => {
      g.box(0, 0.008, 0, 0.036, 0.022, 0.13, { ...plastic('#26282b'), bevel: 0.009 });
      for (const z of [-0.075, 0.075]) g.box(0, -0.002, z, 0.046, 0.036, 0.05, { ...plastic('#26282b'), bevel: 0.012 });
    }),
  ],
});

add({
  id: 'lamp',
  label: 'Desk lamp',
  note: 'Leans in, judges your work.',
  group: 'Office',
  price: 30,
  tough: 22,
  spray: ['glass', 'sparks'],
  tints: ['#ffffff', '#ffb184', '#9fd3c6'],
  parts: [
    post(0.085, 0.075, 0.025, [0, 0.013, 0], paint('#d7d2c4'), 1.3),
    part([0, 0.18, -0.03], 0.35, 'metal', [{ k: 'box', h: [0.01, 0.16, 0.01] }], (g) => g.rod([0, -0.16, 0.03], [0, 0.16, -0.05], 0.008, 10, steel())),
    part([0, 0.38, 0.03], 0.3, 'metal', [{ k: 'box', h: [0.01, 0.06, 0.12] }], (g) => g.rod([0, -0.04, -0.12], [0, 0.05, 0.1], 0.008, 10, steel())),
    part([0, 0.4, 0.16], 0.5, 'metal', [{ k: 'cyl', hh: 0.05, r: 0.075 }], (g) => {
      g.lathe(0, 0, 0, [[0.082, -0.055], [0.075, -0.03], [0.04, 0.04], [0.03, 0.055], [0, 0.056]], 22, { ...paint('#d7d2c4'), rot: [0.35, 0, 0] });
      g.ball(0, -0.022, -0.01, 0.032, 12, { color: '#fff3d6', glow: 1.6 });
    }),
  ],
});

add({
  id: 'bin',
  label: 'Waste bin',
  note: 'Where feedback goes.',
  group: 'Office',
  price: 9,
  tints: ['#ffffff', '#c9e0da', '#f0d9b0'],
  parts: [
    part([0, 0.17, 0], 0.9, 'plastic', [
      { k: 'cyl', hh: 0.01, r: 0.12, at: [0, -0.16, 0] },
      ...Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * TAU;
        return { k: 'box', h: [0.06, 0.16, 0.006], at: [Math.sin(a) * 0.135, 0, Math.cos(a) * 0.135], rot: [0.09, a, 0] } as const;
      }),
    ], (g) => {
      g.lathe(0, 0, 0, [[0, -0.17], [0.12, -0.17], [0.15, 0.16], [0.158, 0.165], [0.156, 0.172], [0.145, 0.168], [0.116, -0.16], [0, -0.16]], 26, plastic('#7d8790', 0.55));
    }),
  ],
});

add({
  id: 'reams',
  label: 'Box of paper',
  note: 'Two and a half thousand sheets of nothing.',
  group: 'Office',
  price: 22,
  tough: 60,
  spray: ['paper', 'paper', 'paper', 'paper'],
  parts: [
    slab([0.42, 0.25, 0.3], [0, 0.125, 0], card('#e3ddcf'), 11, {
      surface: 'cardboard',
      shards: 4,
      stretch: [1, 1, 1],
      bevel: 0.006,
      extra: (g) => {
        g.quad(0, 0, 0.1512, 0.34, 0.17, print('paper', { rough: 0.8 }));
        g.quad(0, 0, -0.1512, 0.34, 0.17, { ...print('paper', { rough: 0.8 }), rot: [0, Math.PI, 0] });
        g.box(0, 0.045, 0, 0.428, 0.17, 0.308, { ...card('#d8d1c0'), bevel: 0.006 });
      },
    }),
  ],
});
// The lid drawn above hides part of the label on purpose; keep the label proud of it.
defs[defs.length - 1]!.parts[0]!.draw = (g: GeoBuilder) => {
  g.box(0, -0.01, 0, 0.42, 0.23, 0.3, { ...card('#e3ddcf'), bevel: 0.006 });
  g.box(0, 0.085, 0, 0.432, 0.085, 0.312, { ...card('#d3cbb8'), bevel: 0.006 });
  g.quad(0, -0.035, 0.1512, 0.3, 0.14, print('paper', { rough: 0.8 }));
  g.quad(0, -0.035, -0.1512, 0.3, 0.14, { ...print('paper', { rough: 0.8 }), rot: [0, Math.PI, 0] });
};

add({
  id: 'book',
  label: 'Self-help book',
  note: 'Page one: put down the bat.',
  group: 'Office',
  price: 12,
  tints: ['#ffffff', '#ffffff', '#ffe2c4', '#c9e6ff'],
  parts: [
    part([0, 0.02, 0], 0.6, 'cardboard', [{ k: 'box', h: [0.075, 0.018, 0.11] }], (g) => {
      g.box(0.003, 0, 0, 0.142, 0.03, 0.21, { color: '#f1ece0', rough: 0.95, bevel: 0.002 });
      for (const y of [-0.0165, 0.0165]) g.box(0, y, 0, 0.15, 0.004, 0.22, { color: '#8e2f26', rough: 0.6, bevel: 0.001 });
      g.box(-0.074, 0, 0, 0.005, 0.036, 0.22, { color: '#8e2f26', rough: 0.6, bevel: 0.002 });
      g.quad(0, 0.0188, 0, 0.144, 0.212, { ...print('book0', { rough: 0.6 }), rot: [-Math.PI / 2, 0, 0] });
      g.quad(0, -0.0188, 0, 0.144, 0.212, { ...print('book1', { rough: 0.6 }), rot: [Math.PI / 2, 0, 0] });
    }),
  ],
});

add({
  id: 'vending',
  label: 'Vending machine',
  note: 'Owes you $1.75.',
  group: 'Office',
  price: 2400,
  tough: 900,
  spray: ['glass', 'sparks', 'sparks', 'plastic'],
  spill: [{ id: 'can', count: 14 }],
  use: 'vend',
  parts: [
    part([0, 0.93, -0.04], 120, 'metal', [{ k: 'box', h: [0.46, 0.92, 0.35] }], (g) => {
      g.box(0, 0, 0, 0.92, 1.84, 0.7, { ...paint('#a5291f', 0.36), bevel: 0.02 });
      for (const x of [-0.38, 0.38]) g.box(x, -0.925, 0.2, 0.1, 0.02, 0.1, rubber());
      g.quad(-0.1, 0.12, 0.3535, 0.62, 1.2, { ...print('vending', { glow: 0.85, rough: 0.12 }) });
      g.box(-0.1, 0.73, 0.352, 0.68, 0.02, 0.02, steel());
      g.box(-0.1, -0.49, 0.352, 0.68, 0.02, 0.02, steel());
      for (const x of [-0.43, 0.23]) g.box(x, 0.12, 0.352, 0.02, 1.24, 0.02, steel());
      g.quad(0, 0.82, 0.3515, 0.86, 0.17, print('vendingTop', { glow: 0.7 }));
      g.box(0.345, 0.16, 0.355, 0.17, 0.62, 0.02, { ...plastic('#26282b'), bevel: 0.006 });
      g.box(0.345, 0.36, 0.368, 0.1, 0.05, 0.006, { color: '#9fe0a8', glow: 0.9 });
      for (let i = 0; i < 9; i++) g.box(0.305 + (i % 3) * 0.04, 0.27 - Math.floor(i / 3) * 0.045, 0.368, 0.026, 0.026, 0.01, { ...plastic('#d9d4c6'), bevel: 0.004 });
      g.box(0.345, 0.05, 0.368, 0.06, 0.012, 0.006, steel());
      g.box(-0.1, -0.68, 0.352, 0.6, 0.17, 0.012, { color: '#17191b', rough: 0.35 });
    }),
    slab([0.9, 0.05, 0.66], [0, 1.86, -0.04], paint('#7d1f17', 0.4), 8, { surface: 'metal' }),
  ],
});

add({
  id: 'can',
  label: 'Can of Rage-Ade',
  note: 'Tastes like a performance review.',
  group: 'Office',
  price: 2,
  tough: 24,
  spray: ['foam'],
  tints: ['#ff6b57', '#5fbfae', '#ffcf5a', '#6fa4e0'],
  parts: [
    part([0, 0.06, 0], 0.36, 'metal', [{ k: 'cyl', hh: 0.06, r: 0.033, round: 0.006 }], (g) => {
      g.lathe(0, 0, 0, [[0, -0.056], [0.024, -0.06], [0.033, -0.05], [0.033, 0.048], [0.026, 0.058], [0.024, 0.056], [0, 0.054]], 20, { color: '#dfe3e4', rough: 0.25, metal: 0.8 });
      // Wrapped label.
      const n = 20;
      const pts: Vector3[] = [];
      const nr: Vector3[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const r = print('can').rect;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU;
        for (const [j, y] of [-0.047, 0.045].entries()) {
          pts.push(new Vector3(Math.sin(a) * 0.0334, y, Math.cos(a) * 0.0334));
          nr.push(new Vector3(Math.sin(a), 0, Math.cos(a)));
          uv.push(r[0] + (r[2] - r[0]) * (i / n), j ? r[3] : r[1]);
        }
        if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
      }
      g.patch(pts, nr, uv, idx, print('can', { rough: 0.3, metal: 0.3 }));
    }),
  ],
});

// ====================================================================== fragile

add({
  id: 'mug',
  label: 'Office mug',
  note: "World's Okayest Boss.",
  group: 'Fragile',
  price: 8,
  tough: 1.5,
  spray: ['ceramic'],
  tints: ['#ffffff', '#f0b24a', '#6fb7aa', '#e07a5f', '#8fb0d8', '#d9d4c8'],
  parts: [
    vessel([0, 0.048, 0], 0.34, 'ceramic', [{ k: 'cyl', hh: 0.047, r: 0.041, round: 0.006 }, { k: 'box', h: [0.02, 0.028, 0.006], at: [0.056, 0, 0] }], {
      profile: [[0, -0.048], [0.034, -0.048], [0.04, -0.042], [0.042, -0.02], [0.042, 0.046]],
      thickness: 0.0045,
      bands: [1, 3, 4],
      around: [3, 5],
      skin: glaze('#f4f1e8'),
      inside: glaze('#fbf9f2'),
      extra: (g) => g.tube([[0.04, 0.028, 0], [0.064, 0.026, 0], [0.072, 0.0, 0], [0.062, -0.024, 0], [0.04, -0.024, 0]], 0.0058, 9, glaze('#f4f1e8'), 6),
    }),
  ],
});

add({
  id: 'plate',
  label: 'Dinner plate',
  note: 'Greek wedding sold separately.',
  group: 'Fragile',
  price: 6,
  tough: 1.6,
  spray: ['ceramic'],
  tints: ['#ffffff', '#f3e3c0', '#cfe3ee'],
  parts: [
    part([0, 0.012, 0], 0.48, 'ceramic', [{ k: 'cyl', hh: 0.01, r: 0.13, round: 0.004 }], (g) => {
      g.lathe(0, 0, 0, [[0, -0.009], [0.07, -0.01], [0.078, -0.007], [0.13, 0.009], [0.131, 0.012], [0.128, 0.013], [0.077, -0.002], [0, -0.002]], 34, glaze('#f6f3ea'));
      g.lathe(0, 0.0006, 0, [[0.1, 0.0052], [0.106, 0.0068]], 34, { color: '#2f5f8a', rough: 0.2 });
    }, { shards: () => crackBox(0.1, 0.006, 0.1, { count: 8, seed: 31, radial: true, skin: glaze('#f6f3ea') }), brittle: true }),
  ],
});

const bottleProfile: [number, number][] = [[0, -0.14], [0.03, -0.142], [0.0365, -0.134], [0.037, -0.04], [0.037, 0.03], [0.027, 0.065], [0.0145, 0.088], [0.0135, 0.128], [0.0165, 0.132], [0.0165, 0.144]];
add({
  id: 'bottle',
  label: 'Empty bottle',
  note: 'From the last team-building event.',
  group: 'Fragile',
  price: 3,
  tough: 2,
  spray: ['glass'],
  weapon: { grip: [0, 0.2, 0], reach: 0.22, power: 70, time: 0.34 },
  tints: ['#ffffff', '#e8b06a', '#bcd8e8'],
  parts: [
    vessel([0, 0.144, 0], 0.46, 'glass', [{ k: 'cyl', hh: 0.085, r: 0.037, at: [0, -0.055, 0], round: 0.006 }, { k: 'cyl', hh: 0.045, r: 0.016, at: [0, 0.1, 0], round: 0.004 }], {
      profile: bottleProfile,
      thickness: 0.003,
      bands: [1, 3, 4, 6, 9],
      around: [3, 5, 4, 1],
      skin: GREEN_GLASS,
      clear: true,
      seg: 22,
    }),
  ],
});
defs[defs.length - 1]!.parts.push(part([0, 0.1, 0], 0.01, 'glass', [{ k: 'cyl', hh: 0.02, r: 0.02 }], (g) => g.lathe(0, 0, 0, [[0.0374, -0.035], [0.0374, 0.035]], 22, { color: '#efe6cf', rough: 0.8 })));

add({
  id: 'vase',
  label: 'Tasteful vase',
  note: 'Chosen by a committee of nine.',
  group: 'Fragile',
  price: 240,
  tough: 5.5,
  spray: ['ceramic', 'ceramic'],
  tints: ['#ffffff', '#ffd2b0', '#c4e4dc'],
  parts: [
    vessel([0, 0.21, 0], 2.1, 'ceramic', [{ k: 'cyl', hh: 0.11, r: 0.12, at: [0, -0.02, 0], round: 0.03 }, { k: 'cyl', hh: 0.05, r: 0.07, at: [0, -0.16, 0] }, { k: 'cyl', hh: 0.05, r: 0.055, at: [0, 0.15, 0] }], {
      profile: [[0, -0.21], [0.07, -0.21], [0.078, -0.2], [0.115, -0.1], [0.132, 0], [0.12, 0.075], [0.075, 0.125], [0.05, 0.155], [0.055, 0.19], [0.075, 0.21]],
      thickness: 0.007,
      bands: [1, 3, 4, 6, 9],
      around: [4, 6, 6, 4],
      skin: glaze('#e9e2d0'),
      inside: glaze('#cfc6b2'),
      extra: (g) => {
        for (const [r0, y0, r1, y1, c] of [[0.1165, -0.1, 0.1255, -0.05, '#2f5f8a'], [0.1335, 0, 0.128, 0.035, '#b3402c']] as const) g.lathe(0, 0, 0, [[r0, y0], [r1, y1]], 28, { color: c, rough: 0.18 });
      },
    }),
  ],
});

add({
  id: 'plant',
  label: 'Office plant',
  note: 'Thriving on neglect.',
  group: 'Fragile',
  price: 45,
  tough: 24,
  spray: ['soil', 'ceramic', 'soil'],
  parts: [
    vessel([0, 0.15, 0], 2.6, 'ceramic', [{ k: 'cyl', hh: 0.15, r: 0.15, round: 0.02 }], {
      profile: [[0, -0.15], [0.105, -0.15], [0.115, -0.145], [0.148, 0.085], [0.16, 0.088], [0.163, 0.15]],
      thickness: 0.012,
      bands: [1, 3, 5],
      around: [4, 6],
      skin: { color: '#b5623c', rough: 0.85, pat: Pat.Concrete },
      inside: { color: '#8d4a2d', rough: 0.95 },
    }),
    part([0, 0.17, 0], 4.2, 'rubber', [{ k: 'cyl', hh: 0.08, r: 0.12 }], (g) => g.lathe(0, 0, 0, [[0, -0.09], [0.1, -0.09], [0.138, 0.06], [0.1, 0.085], [0, 0.09]], 18, { color: '#3b2a1d', rough: 1, pat: Pat.Concrete })),
    part([0, 0.62, 0], 0.8, 'cardboard', [{ k: 'cap', hh: 0.18, r: 0.09 }], (g) => {
      // Snake plant: tapered, twisted blades.
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4;
        const lean = 0.05 + (i / 13) * 0.4;
        const h = 0.62 - (i % 4) * 0.09;
        const w = 0.036;
        const left: Vector3[] = [];
        const right: Vector3[] = [];
        for (let j = 0; j <= 6; j++) {
          const t = j / 6;
          const wide = w * (0.55 + 0.9 * t) * (1 - t ** 5);
          const out = lean * (0.12 + t * t * 0.42) + 0.02;
          const c = new Vector3(Math.sin(a) * out, -0.36 + t * h, Math.cos(a) * out);
          const s = new Vector3(Math.cos(a + t * 0.7), 0, -Math.sin(a + t * 0.7)).multiplyScalar(wide);
          left.push(c.clone().sub(s));
          right.push(c.clone().add(s));
        }
        for (let j = 0; j < 6; j++) {
          const col = { color: j % 2 ? '#4f7d3e' : '#3c6a36', rough: 0.5 };
          g.poly([left[j]!, right[j]!, right[j + 1]!, left[j + 1]!], col);
          g.poly([right[j]!, left[j]!, left[j + 1]!, right[j + 1]!], col);
        }
      }
    }),
  ],
});

add({
  id: 'tv',
  label: 'Old television',
  note: 'Heavier than it looks. Angrier, too.',
  group: 'Fragile',
  price: 60,
  tough: 70,
  spray: ['glass', 'sparks', 'glass', 'plastic'],
  parts: [
    part([0, 0.22, -0.05], 13, 'plastic', [{ k: 'box', h: [0.29, 0.21, 0.17] }, { k: 'box', h: [0.17, 0.13, 0.09], at: [0, 0, -0.24] }], (g) => {
      g.box(0, 0, 0, 0.6, 0.43, 0.34, { ...wood('#6b4327', 0.4), bevel: 0.018 });
      g.box(0, 0, -0.24, 0.36, 0.28, 0.2, { ...plastic('#26282b'), bevel: 0.03 });
      g.box(-0.055, 0.005, 0.168, 0.46, 0.38, 0.02, { ...plastic('#1b1d1f'), bevel: 0.012 });
      g.box(0.235, 0.005, 0.17, 0.095, 0.38, 0.016, { ...steel('#b9b4a4', 0.5), bevel: 0.006 });
      for (const y of [0.12, 0.03]) g.cyl(0.235, y, 0.186, 0.027, 0.024, 0.024, 16, { ...plastic('#2b2622'), rot: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 6; i++) g.box(0.235, -0.06 - i * 0.018, 0.179, 0.06, 0.006, 0.004, { color: '#2b2622', rough: 0.8 });
      g.rod([0.05, 0.21, -0.05], [0.25, 0.5, -0.05], 0.004, 6, steel());
      g.rod([-0.05, 0.21, -0.05], [-0.25, 0.48, -0.05], 0.004, 6, steel());
    }, { shards: () => crackBox(0.28, 0.2, 0.15, { count: 6, seed: 12, skin: wood('#6b4327', 0.4), core: { color: '#2b2e32', rough: 0.7 } }) }),
    part([-0.055, 0.225, 0.135], 2.4, 'glass', [{ k: 'box', h: [0.19, 0.15, 0.012] }], (g) => {
      const r = print('screenBars').rect;
      const n = 10;
      const pts: Vector3[] = [];
      const nr: Vector3[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const u = i / n;
          const v = j / n;
          const x = (u - 0.5) * 2;
          const y = (v - 0.5) * 2;
          pts.push(new Vector3(x * 0.2 * (1 - 0.06 * y * y), y * 0.158 * (1 - 0.06 * x * x), 0.004 + 0.022 * (1 - x * x * 0.5 - y * y * 0.5)));
          nr.push(new Vector3(x * 0.16, y * 0.16, 1).normalize());
          uv.push(r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v);
          if (i < n && j < n) {
            const q = j * (n + 1) + i;
            idx.push(q, q + 1, q + n + 2, q, q + n + 2, q + n + 1);
          }
        }
      g.patch(pts, nr, uv, idx, lit('screenBars', 1.1));
    }, { shards: () => crackBox(0.19, 0.15, 0.008, { count: 12, seed: 17, radial: true, skin: { color: '#20282a', rough: 0.1 } }), brittle: true }),
  ],
});

add({
  id: 'tubelight',
  label: 'Fluorescent tube',
  note: 'The correct tool for no job whatsoever.',
  group: 'Weapons',
  price: 5,
  tough: 3,
  spray: ['glass', 'dust', 'glass'],
  weapon: { grip: [0, 0.16, 0], reach: 1.0, power: 65, time: 0.36, two: true, radius: 0.09 },
  parts: [
    part([0, 0.6, 0], 0.5, 'glass', [{ k: 'cyl', hh: 0.57, r: 0.019 }], (g) => g.cyl(0, 0, 0, 0.019, 0.019, 1.14, 14, { color: '#f7fbff', rough: 0.2, glow: 0.35 }), {
      shards: () => crackBox(0.016, 0.57, 0.016, { count: 11, seed: 6, skin: { color: '#f7fbff', rough: 0.2 }, stretch: [1, 1, 1] }),
      brittle: true,
    }),
    ...[0.02, 1.18].map((y) => post(0.021, 0.021, 0.04, [0, y, 0], steel(), 0.06)),
  ],
});

add({
  id: 'trophy',
  label: 'Trophy',
  note: 'Awarded once. Stolen twice.',
  group: 'Fragile',
  price: 25,
  tough: 60,
  spray: ['gold'],
  weapon: { grip: [0, 0.13, 0], reach: 0.24, power: 90, time: 0.36 },
  parts: [
    slab([0.12, 0.07, 0.12], [0, 0.035, 0], wood('#4a2c18', 0.35), 0.9, { extra: (g) => g.quad(0, 0, 0.0605, 0.09, 0.044, print('trophy', { rough: 0.35, metal: 0.4 })) }),
    part([0, 0.22, 0], 1.3, 'metal', [{ k: 'cyl', hh: 0.09, r: 0.066, at: [0, 0.06, 0] }, { k: 'cyl', hh: 0.07, r: 0.022, at: [0, -0.08, 0] }], (g) => {
      const gold: Skin = { color: '#e2b13c', rough: 0.2, metal: 1 };
      g.lathe(0, 0, 0, [[0, -0.15], [0.046, -0.15], [0.046, -0.135], [0.014, -0.115], [0.013, -0.06], [0.024, -0.045], [0.014, -0.03], [0.05, 0.01], [0.066, 0.07], [0.07, 0.15], [0.074, 0.152], [0.066, 0.15], [0.055, 0.06], [0, 0.02]], 26, gold);
      for (const s of [-1, 1]) g.tube([[s * 0.066, 0.12, 0], [s * 0.108, 0.12, 0], [s * 0.108, 0.05, 0], [s * 0.052, 0.012, 0]], 0.0065, 8, gold, 6);
    }),
  ],
});

add({
  id: 'gnome',
  label: 'Garden gnome',
  note: 'Seen things. Says nothing.',
  group: 'Fragile',
  price: 28,
  tough: 9,
  spray: ['ceramic', 'dust'],
  tints: ['#ffffff'],
  parts: [
    part([0, 0.1, 0], 1.6, 'ceramic', [{ k: 'cyl', hh: 0.09, r: 0.085, round: 0.03 }], (g) => {
      g.lathe(0, 0, 0, [[0, -0.1], [0.085, -0.1], [0.088, -0.08], [0.098, -0.02], [0.088, 0.05], [0.06, 0.09], [0, 0.095]], 22, glaze('#2f5f8a'));
      g.lathe(0, -0.022, 0, [[0.099, -0.011], [0.1, 0], [0.099, 0.011]], 22, { color: '#2b1a10', rough: 0.5 });
      g.box(0, -0.022, 0.099, 0.035, 0.03, 0.01, { color: '#e2b13c', rough: 0.3, metal: 0.9 });
      for (const s of [-1, 1]) {
        g.ball(s * 0.045, -0.092, 0.075, 0.034, 12, glaze('#3a2415'), 0.6);
        g.ball(s * 0.097, 0.0, 0.03, 0.028, 12, glaze('#e0a583'), 1.1);
        g.rod([s * 0.075, 0.06, 0], [s * 0.1, 0.005, 0.02], 0.026, 10, glaze('#2f5f8a'));
      }
    }, { shards: () => crackBox(0.075, 0.09, 0.075, { count: 7, seed: 41, skin: glaze('#2f5f8a'), core: { color: '#e4dccb', rough: 0.9 } }), brittle: true }),
    part([0, 0.23, 0], 0.7, 'ceramic', [{ k: 'ball', r: 0.062 }], (g) => {
      g.ball(0, 0, 0, 0.06, 18, glaze('#e0a583'));
      g.lathe(0, -0.03, 0.022, [[0, -0.075], [0.03, -0.05], [0.056, 0.0], [0.05, 0.03], [0, 0.04]], 16, glaze('#f1ede2'));
      g.ball(0, 0.006, 0.062, 0.016, 10, glaze('#d98a6c'));
      g.quad(0, 0.018, 0.0615, 0.062, 0.04, { ...print('gnomeFace', { rough: 0.2 }), rot: [-0.12, 0, 0] });
      g.ball(0, 0.0, 0.058, 0.0165, 10, glaze('#d98a6c'));
    }, { shards: () => crackBox(0.05, 0.05, 0.05, { count: 4, seed: 43, skin: glaze('#e0a583'), core: { color: '#e4dccb', rough: 0.9 } }), brittle: true }),
    part([0, 0.34, 0], 0.5, 'ceramic', [{ k: 'cyl', hh: 0.07, r: 0.04 }], (g) => g.lathe(0, 0, 0, [[0, -0.075], [0.068, -0.075], [0.07, -0.062], [0.045, 0.005], [0.018, 0.075], [0, 0.092]], 20, glaze('#c02f22')), {
      shards: () => crackBox(0.04, 0.06, 0.04, { count: 3, seed: 45, skin: glaze('#c02f22'), core: { color: '#e4dccb', rough: 0.9 } }),
      brittle: true,
    }),
  ],
});

add({
  id: 'melon',
  label: 'Watermelon',
  note: 'Full of juice and consequences.',
  group: 'Fragile',
  price: 6,
  tough: 11,
  spray: ['juice', 'juice', 'juice'],
  parts: [
    vessel([0, 0.15, 0], 4.6, 'flesh', [{ k: 'ball', r: 0.15 }], {
      profile: Array.from({ length: 11 }, (_, i) => {
        const a = (i / 10) * Math.PI - Math.PI / 2;
        return [Math.max(0.0008, Math.cos(a) * 0.15), Math.sin(a) * 0.15] as const;
      }),
      thickness: 0.05,
      bands: [0, 5, 10],
      around: [4, 4],
      skin: { color: '#4d8a3f', rough: 0.35 },
      inside: { color: '#d8342b', rough: 0.35 },
      extra: (g) => {
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU;
          const pts: [number, number, number][] = [];
          for (let j = 1; j < 10; j++) {
            const b = (j / 10) * Math.PI - Math.PI / 2;
            const w = a + Math.sin(j * 2.1 + i) * 0.09;
            pts.push([Math.sin(w) * Math.cos(b) * 0.146, Math.sin(b) * 0.146, Math.cos(w) * Math.cos(b) * 0.146]);
          }
          g.tube(pts, 0.0095, 6, { color: '#24502a', rough: 0.4 }, 2);
        }
        g.cyl(0, 0.155, 0, 0.007, 0.005, 0.03, 8, { color: '#6d5a34', rough: 0.9 });
      },
    }),
  ],
});

// ========================================================================= yard

add({
  id: 'crate',
  label: 'Wooden crate',
  note: 'Contains: splinters.',
  group: 'Yard',
  price: 25,
  tough: 125,
  spray: ['splinters', 'splinters', 'dust'],
  parts: (() => {
    const S = 0.62;
    const t = 0.022;
    const W = wood('#c6965f', 0.78);
    const D = wood('#a97a48', 0.78);
    const p: PartSpec[] = [];
    for (const s of [-1, 1]) {
      for (const y of [-1, 1]) {
        p.push(slab([S, S / 2 - 0.006, t], [0, S / 2 + (y * S) / 4, s * (S / 2 - t / 2)], W, 1.05, {
          shards: 3, core: RAW_WOOD, bevel: 0.004,
          extra: (g) => {
            g.box(0, y * (S / 4 - 0.035), (s * t) / 2 + s * 0.008, S, 0.07, 0.016, D);
            for (const x of [-1, 1]) g.box(x * (S / 2 - 0.035), 0, (s * t) / 2 + s * 0.008, 0.07, S / 2 - 0.006, 0.0158, D);
            if (y < 0) g.quad(0, 0.045, s * (t / 2 + 0.0012), 0.3, 0.2, { ...print('stencil', { rough: 0.85 }), rot: [0, s > 0 ? 0 : Math.PI, 0] });
          },
        }));
        p.push(slab([t, S / 2 - 0.006, S - t * 2], [s * (S / 2 - t / 2), S / 2 + (y * S) / 4, 0], W, 1.0, {
          shards: 3, core: RAW_WOOD, bevel: 0.004,
          extra: (g) => g.box((s * t) / 2 + s * 0.008, y * (S / 4 - 0.035), 0, 0.016, 0.07, S - t * 2, D),
        }));
      }
      for (const x of [-1, 1]) p.push(slab([S / 2 - 0.006, t, S - t * 2], [(x * S) / 4, S / 2 + s * (S / 2 - t / 2), 0], W, 1.0, { bevel: 0.004 }));
    }
    return p;
  })(),
});

const carton = (id: string, label: string, note: string, w: number, h: number, d: number, tough: number, mass: number, price: number): void =>
  add({
    id, label, note, group: 'Yard', price, tough,
    spray: ['dust', 'paper'],
    linearDamping: 0.12,
    parts: (() => {
      const t = 0.008;
      const C = card();
      const p: PartSpec[] = [];
      const o = { surface: 'cardboard' as const, bevel: 0.002 };
      for (const s of [-1, 1]) {
        p.push(slab([w, h, t], [0, h / 2, s * (d / 2 - t / 2)], C, mass / 6, { ...o, extra: (g) => {
          if (w < 0.3) return;
          g.quad(s * w * 0.16, -h * 0.12, s * (t / 2 + 0.001), w * 0.42, w * 0.42 * 0.59, { ...print('fragile', { rough: 0.85 }), rot: [0, s > 0 ? 0 : Math.PI, 0] });
          g.box(0, h / 2 - 0.045, s * (t / 2 + 0.0004), 0.055, 0.09, 0.001, { color: '#d9bd8b', rough: 0.35 });
        } }));
        p.push(slab([t, h, d - t * 2], [s * (w / 2 - t / 2), h / 2, 0], C, mass / 6, o));
        p.push(slab([w - t * 2, t, d - t * 2], [0, h / 2 + s * (h / 2 - t / 2), 0], C, mass / 6, { ...o, extra: (g) => {
          if (s > 0) g.box(0, t / 2 + 0.0006, 0, 0.055, 0.001, d - t, { color: '#d9bd8b', rough: 0.35 });
        } }));
      }
      return p;
    })(),
  });
carton('cartonS', 'Small box', 'Rattles hopefully.', 0.32, 0.24, 0.3, 26, 1.1, 2);
carton('cartonM', 'Moving box', 'Labelled "misc". It always is.', 0.48, 0.38, 0.4, 38, 2.4, 3);
carton('cartonL', 'Large box', 'A fort, a hat, a home.', 0.62, 0.54, 0.54, 50, 3.6, 4);

add({
  id: 'pallet',
  label: 'Pallet',
  note: 'Future coffee table.',
  group: 'Yard',
  price: 15,
  tough: 230,
  spray: ['splinters', 'dust'],
  parts: [
    ...[-0.5, 0, 0.5].map((x) => slab([0.09, 0.085, 1.0], [x, 0.055, 0], wood('#a8804f', 0.85), 2, { shards: 2, core: RAW_WOOD })),
    ...[-0.44, -0.264, -0.088, 0.088, 0.264, 0.44].map((z) => slab([1.16, 0.02, 0.115], [0, 0.108, z], wood('#c09a66', 0.85), 1.2, { shards: 3, core: RAW_WOOD })),
  ],
});

add({
  id: 'plank',
  label: 'Plank',
  note: 'Excellent at doorways.',
  group: 'Yard',
  price: 8,
  tough: 120,
  spray: ['splinters'],
  weapon: { grip: [0, 0.35, 0], reach: 1.25, power: 190, time: 0.62, two: true, radius: 0.14, face: 'z' },
  parts: [
    slab([0.2, 2.0, 0.042], [0, 1.0, 0], wood('#bf935c', 0.8), 7.5, { shards: 3, core: RAW_WOOD, brittle: true }),
  ],
});

add({
  id: 'block',
  label: 'Cinder block',
  note: 'The paperweight of champions.',
  group: 'Yard',
  price: 4,
  tough: 160,
  spray: ['dust', 'dust'],
  parts: [
    part([0, 0.1, 0], 13, 'concrete', [{ k: 'box', h: [0.2, 0.1, 0.1] }], (g) => {
      const S = stone('#a5a198');
      for (const z of [-0.083, 0.083]) g.box(0, 0, z, 0.4, 0.2, 0.034, { ...S, bevel: 0.006 });
      for (const x of [-0.183, 0, 0.183]) g.box(x, 0, 0, 0.034, 0.2, 0.15, { ...S, bevel: 0.004 });
    }, { shards: () => crackBox(0.2, 0.1, 0.1, { count: 7, seed: 19, skin: stone('#a5a198'), core: stone('#8f8b82') }), brittle: true }),
  ],
});

const drumDraw = (body: string, band: string, label: boolean) => (g: GeoBuilder): void => {
  g.lathe(0, 0, 0, [
    [0, -0.42], [0.27, -0.42], [0.285, -0.44], [0.292, -0.43], [0.287, -0.41], [0.287, -0.17], [0.296, -0.155], [0.296, -0.135], [0.287, -0.12],
    [0.287, 0.12], [0.296, 0.135], [0.296, 0.155], [0.287, 0.17], [0.287, 0.41], [0.292, 0.43], [0.285, 0.44], [0.27, 0.42], [0, 0.42],
  ], 34, paint(body, 0.42));
  g.lathe(0, 0, 0, [[0.2878, -0.1], [0.2878, 0.1]], 34, { color: band, rough: 0.5 });
  g.cyl(0.13, 0.427, 0.05, 0.035, 0.035, 0.018, 14, steel());
  g.cyl(-0.15, 0.427, -0.02, 0.02, 0.02, 0.014, 12, steel());
  if (label)
    for (const a of [0, 2.1, 4.2]) {
      const n = 6;
      const pts: Vector3[] = [];
      const nr: Vector3[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const r = print('flammable').rect;
      for (let i = 0; i <= n; i++) {
        const q = a + (i / n - 0.5) * 1.25;
        for (const [j, y] of [-0.1, 0.1].entries()) {
          pts.push(new Vector3(Math.sin(q) * 0.2892, y, Math.cos(q) * 0.2892));
          nr.push(new Vector3(Math.sin(q), 0, Math.cos(q)));
          uv.push(r[0] + (r[2] - r[0]) * (i / n), j ? r[3] : r[1]);
        }
        if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
      }
      g.patch(pts, nr, uv, idx, print('flammable'));
    }
};

add({
  id: 'drum',
  label: 'Steel drum',
  note: 'Empty, and yet so loud.',
  group: 'Yard',
  price: 30,
  tints: ['#ffffff', '#ffffff', '#ffb98f'],
  parts: [part([0, 0.44, 0], 17, 'metal', [{ k: 'cyl', hh: 0.44, r: 0.29 }], drumDraw('#3d6f8f', '#e4dfd2', false))],
});

add({
  id: 'barrel',
  label: 'Explosive barrel',
  note: 'Every facility needs a few. For balance.',
  group: 'Hazards',
  price: 90,
  tough: 70,
  boom: { power: 480, radius: 5.2, kind: 'fire' },
  parts: [part([0, 0.44, 0], 22, 'metal', [{ k: 'cyl', hh: 0.44, r: 0.29 }], drumDraw('#b3261e', '#e0a72c', true))],
});

{
  // A builder's skip: sloping ends, so colleagues slide in and struggle out.
  const L0 = 0.72;
  const L1 = 1.16;
  const W = 0.68;
  const Y0 = -0.5;
  const Y1 = 0.5;
  const T = 0.035;
  const wall = (z: number): number[] => {
    const out: number[] = [];
    for (const dz of [-T, T]) for (const [x, y] of [[-L0, Y0], [L0, Y0], [L1, Y1], [-L1, Y1]] as const) out.push(x, y, z + dz);
    return out;
  };
  const end = (s: number): number[] => {
    const out: number[] = [];
    for (const z of [-W, W]) for (const [x, y] of [[L0 - T, Y0], [L0 + T, Y0], [L1 + T, Y1], [L1 - T, Y1]] as const) out.push(s * x, y, z);
    return out;
  };
  add({
    id: 'skip',
    label: 'Skip',
    note: 'For rubbish, careers and colleagues.',
    group: 'Yard',
    price: 480,
    friction: 0.7,
    parts: [
      part([0, 0.56, 0], 260, 'metal', [
        { k: 'box', h: [L0, 0.03, W], at: [0, Y0 + 0.02, 0] },
        { k: 'hull', pts: wall(W) },
        { k: 'hull', pts: wall(-W) },
        { k: 'hull', pts: end(1) },
        { k: 'hull', pts: end(-1) },
      ], (g) => {
        const Y = paint('#d9a21c', 0.55);
        const IN = paint('#a97c1a', 0.8);
        const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
        for (const s of [-1, 1]) {
          const o = s * (W + T);
          const i = s * (W - T);
          const face = [v(-L0, Y0, o), v(L0, Y0, o), v(L1, Y1, o), v(-L1, Y1, o)];
          const back = [v(-L0, Y0, i), v(L0, Y0, i), v(L1, Y1, i), v(-L1, Y1, i)];
          g.poly(s > 0 ? face : face.reverse(), Y);
          g.poly(s > 0 ? back.reverse() : back, IN);
          // Sloping end plates.
          const e = [v(s * (L0 + T), Y0, -W - T), v(s * (L0 + T), Y0, W + T), v(s * (L1 + T), Y1, W + T), v(s * (L1 + T), Y1, -W - T)];
          const f = [v(s * (L0 - T), Y0, -W), v(s * (L0 - T), Y0, W), v(s * (L1 - T), Y1, W), v(s * (L1 - T), Y1, -W)];
          g.poly(s > 0 ? e.reverse() : e, Y);
          g.poly(s > 0 ? f : f.reverse(), IN);
          // Rim, ribs and lifting lugs.
          g.box(0, Y1, o * 0.985, L1 * 2 + 0.12, 0.07, 0.09, { ...Y, bevel: 0.016 });
          g.box(s * L1, Y1, 0, 0.09, 0.07, W * 2 + 0.1, { ...Y, bevel: 0.016 });
          for (const x of [-0.62, 0.62]) {
            g.box(x, 0, o + s * 0.022, 0.07, 1, 0.05, { ...Y, bevel: 0.012 });
            g.cyl(x * 0.55, 0.22, o + s * 0.06, 0.032, 0.032, 0.14, 14, { ...steel('#8d8a84', 0.45), rot: [Math.PI / 2, 0, 0] });
          }
          g.quad(0, -0.02, o + s * 0.004, 0.95, 0.34, { ...print('skip', { rough: 0.6 }), rot: [0, s > 0 ? 0 : Math.PI, 0] });
        }
        g.box(0, Y0 + 0.02, 0, L0 * 2, 0.05, W * 2, IN);
        g.box(0, Y0 - 0.03, 0.4, L0 * 1.9, 0.05, 0.1, paint(DARK));
        g.box(0, Y0 - 0.03, -0.4, L0 * 1.9, 0.05, 0.1, paint(DARK));
      }),
    ],
  });
}

add({
  id: 'cone',
  label: 'Traffic cone',
  note: 'Also a hat.',
  group: 'Yard',
  price: 12,
  restitution: 0.3,
  parts: [
    part([0, 0.24, 0], 1.7, 'rubber', [
      { k: 'box', h: [0.17, 0.016, 0.17], at: [0, -0.224, 0] },
      { k: 'cyl', hh: 0.08, r: 0.115, at: [0, -0.13, 0] },
      { k: 'cyl', hh: 0.09, r: 0.075, at: [0, 0.03, 0] },
      { k: 'cyl', hh: 0.07, r: 0.042, at: [0, 0.18, 0] },
    ], (g) => {
      const o = { color: '#e0572a', rough: 0.55 };
      g.box(0, -0.224, 0, 0.35, 0.032, 0.35, { ...o, bevel: 0.012 });
      g.lathe(0, 0, 0, [[0.135, -0.21], [0.128, -0.2], [0.096, -0.07]], 28, o);
      g.lathe(0, 0, 0, [[0.0965, -0.07], [0.071, 0.035]], 28, { color: '#f4f0e6', rough: 0.35 });
      g.lathe(0, 0, 0, [[0.07, 0.035], [0.055, 0.1]], 28, o);
      g.lathe(0, 0, 0, [[0.0555, 0.1], [0.044, 0.15]], 28, { color: '#f4f0e6', rough: 0.35 });
      g.lathe(0, 0, 0, [[0.043, 0.15], [0.026, 0.24], [0.02, 0.246], [0, 0.246]], 28, o);
    }),
  ],
});

add({
  id: 'tyre',
  label: 'Old tyre',
  note: 'Rolls uphill if you believe.',
  group: 'Yard',
  price: 20,
  restitution: 0.58,
  parts: [
    part([0, 0.1, 0], 8.5, 'rubber', Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * TAU;
      return { k: 'cap', hh: 0.075, r: 0.09, at: [Math.sin(a) * 0.225, 0, Math.cos(a) * 0.225], rot: [0, a, Math.PI / 2] } as const;
    }), (g) => {
      const R = rubber('#2a2b2d', 0.85);
      g.lathe(0, 0, 0, [[0.185, -0.075], [0.2, -0.093], [0.27, -0.1], [0.312, -0.075], [0.32, -0.03], [0.32, 0.03], [0.312, 0.075], [0.27, 0.1], [0.2, 0.093], [0.185, 0.075], [0.215, 0.05], [0.24, 0], [0.215, -0.05], [0.185, -0.075]], 36, R);
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * TAU;
        g.box(Math.sin(a) * 0.319, 0, Math.cos(a) * 0.319, 0.03, 0.135, 0.014, { ...R, rot: [0, a, i % 2 ? 0.4 : -0.4], bevel: 0.003 });
      }
    }),
  ],
});

add({
  id: 'domino',
  label: 'Giant domino',
  note: 'Chain of command, literally.',
  group: 'Yard',
  price: 40,
  tough: 420,
  spray: ['splinters'],
  parts: [
    slab([0.5, 1.1, 0.13], [0, 0.55, 0], plastic('#efe9da', 0.35), 11, {
      shards: 5, core: RAW_WOOD, bevel: 0.02,
      extra: (g) => {
        g.quad(0, 0, 0.0655, 0.45, 1.02, print('domino', { rough: 0.35 }));
        g.quad(0, 0, -0.0655, 0.45, 1.02, { ...print('domino', { rough: 0.35 }), rot: [0, Math.PI, 0] });
      },
    }),
  ],
});

add({
  id: 'foam',
  label: 'Foam block',
  note: 'Violence, but safe for insurance.',
  group: 'Yard',
  price: 10,
  restitution: 0.35,
  linearDamping: 0.25,
  tints: ['#ff8a5c', '#5fc4b0', '#ffd15c', '#e8655a', '#8fb7e8'],
  parts: [slab([0.6, 0.3, 0.3], [0, 0.15, 0], { color: '#f2ede0', rough: 0.95, pat: Pat.Fabric }, 1.5, { surface: 'cardboard', bevel: 0.03, round: 0.02 })],
});

add({
  id: 'safe',
  label: 'Petty cash safe',
  note: 'Two hundred kilos of trust issues.',
  group: 'Yard',
  price: 600,
  parts: [
    part([0, 0.36, 0], 210, 'metal', [{ k: 'box', h: [0.31, 0.35, 0.3] }], (g) => {
      const S = paint('#3b4a46', 0.4);
      g.box(0, 0, 0, 0.62, 0.68, 0.58, { ...S, bevel: 0.022 });
      g.box(0, 0, 0.295, 0.54, 0.6, 0.03, { ...paint('#475a55', 0.38), bevel: 0.01 });
      g.quad(0, 0.13, 0.3108, 0.3, 0.3, print('safe', { rough: 0.4 }));
      g.cyl(0.13, -0.07, 0.325, 0.06, 0.055, 0.035, 24, { ...steel(), rot: [Math.PI / 2, 0, 0] });
      g.cyl(0.13, -0.07, 0.345, 0.012, 0.012, 0.03, 12, { color: '#c0362a', rot: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 3; i++) g.rod([-0.1, -0.07, 0.34], [-0.1 + Math.sin((i * TAU) / 3) * 0.085, -0.07 + Math.cos((i * TAU) / 3) * 0.085, 0.34], 0.011, 10, steel('#d8b75a'));
      g.cyl(-0.1, -0.07, 0.33, 0.028, 0.028, 0.04, 16, { ...steel('#d8b75a'), rot: [Math.PI / 2, 0, 0] });
      for (const x of [-0.24, 0.24]) for (const z of [-0.22, 0.22]) g.cyl(x, -0.35, z, 0.035, 0.03, 0.03, 14, rubber());
    }),
  ],
});

// ====================================================================== weapons

add({
  id: 'bat',
  label: 'Baseball bat',
  note: 'Percussive therapy.',
  group: 'Weapons',
  price: 30,
  tough: 900,
  spray: ['splinters'],
  weapon: { grip: [0, 0.13, 0], reach: 0.62, power: 185, time: 0.42, two: true, radius: 0.09 },
  parts: [
    part([0, 0.43, 0], 1.15, 'wood', [{ k: 'cyl', hh: 0.16, r: 0.033, at: [0, 0.26, 0] }, { k: 'cyl', hh: 0.24, r: 0.019, at: [0, -0.16, 0] }], (g) => {
      g.lathe(0, 0, 0, [[0, -0.43], [0.022, -0.43], [0.025, -0.415], [0.015, -0.4], [0.0125, -0.32], [0.013, -0.15], [0.02, 0.03], [0.032, 0.18], [0.035, 0.3], [0.034, 0.4], [0.026, 0.425], [0, 0.43]], 22, wood('#cf9f63', 0.35));
      g.lathe(0, 0, 0, [[0.0142, -0.395], [0.0142, -0.18]], 16, rubber('#8c2a20', 0.75));
      g.lathe(0, 0, 0, [[0.0352, 0.24], [0.0358, 0.3], [0.0356, 0.31]], 22, { color: '#8c2a20', rough: 0.4 });
    }, { shards: () => crackBox(0.024, 0.42, 0.024, { count: 3, seed: 2, skin: wood('#cf9f63', 0.4), core: RAW_WOOD, stretch: [1, 6, 1] }) }),
  ],
});

add({
  id: 'sledge',
  label: 'Sledgehammer',
  note: 'For when words fail. They always do.',
  group: 'Weapons',
  price: 45,
  weapon: { grip: [0, 0.24, 0], reach: 0.62, power: 380, time: 0.78, two: true, radius: 0.12 },
  parts: [
    post(0.017, 0.019, 0.86, [0, 0.44, 0], wood('#c08d52', 0.45), 1.2, { surface: 'wood', extra: (g) => g.lathe(0, 0, 0, [[0.0185, -0.42], [0.0185, -0.2]], 14, rubber()) }),
    part([0, 0.86, 0], 5.2, 'metal', [{ k: 'box', h: [0.095, 0.036, 0.036] }], (g) => {
      const S = steel('#80868a', 0.42);
      g.box(0, 0, 0, 0.11, 0.072, 0.072, { ...paint('#b3402c', 0.4), bevel: 0.012 });
      for (const s of [-1, 1]) {
        g.lathe(s * 0.075, 0, 0, [[0, -0.024], [0.036, -0.024], [0.04, -0.012], [0.04, 0.014], [0.034, 0.024], [0, 0.026]], 18, { ...S, rot: [0, 0, (-s * Math.PI) / 2] });
      }
    }),
  ],
});

add({
  id: 'club',
  label: 'Golf club',
  note: 'Fore. As in four of you, form a line.',
  group: 'Weapons',
  price: 80,
  weapon: { grip: [0, 0.12, 0], reach: 0.86, power: 150, time: 0.4, two: true, radius: 0.09 },
  parts: [
    post(0.0075, 0.0055, 0.94, [0, 0.49, 0], steel('#c3c8ca', 0.2), 0.5, { extra: (g) => g.lathe(0, 0, 0, [[0.0125, -0.47], [0.0095, -0.22]], 12, rubber()) }),
    part([0.045, 0.985, 0], 0.55, 'metal', [{ k: 'box', h: [0.055, 0.03, 0.016] }], (g) => {
      g.box(0.005, 0.0, 0, 0.11, 0.055, 0.02, { ...steel('#b4babd', 0.22), rot: [0.35, 0, 0.06], bevel: 0.007 });
      g.cyl(-0.045, -0.015, 0, 0.01, 0.009, 0.05, 12, steel());
      for (let i = 0; i < 4; i++) g.box(0.01, -0.014 + i * 0.009, 0.0115 + i * 0.003, 0.08, 0.0015, 0.002, { color: '#4a4e52', rough: 0.6, rot: [0.35, 0, 0.06], bevel: 0 });
    }),
  ],
});

add({
  id: 'crowbar',
  label: 'Crowbar',
  note: 'Opens doors, minds, vending machines.',
  group: 'Weapons',
  price: 20,
  weapon: { grip: [0, 0.14, 0], reach: 0.5, power: 170, time: 0.4, radius: 0.08 },
  parts: [
    part([0, 0.34, 0], 2.3, 'metal', [{ k: 'cyl', hh: 0.32, r: 0.013 }, { k: 'box', h: [0.045, 0.02, 0.012], at: [0.03, 0.32, 0] }], (g) => {
      const S = paint('#b8301f', 0.36);
      g.tube([[0, -0.33, 0], [0, -0.1, 0], [0, 0.18, 0], [0.004, 0.28, 0], [0.032, 0.33, 0], [0.068, 0.322, 0], [0.09, 0.29, 0]], 0.0125, 8, S, 7);
      g.box(0.095, 0.278, 0, 0.012, 0.04, 0.034, { ...steel(), rot: [0, 0, 0.5], bevel: 0.004 });
      g.box(-0.004, -0.345, 0, 0.012, 0.05, 0.032, { ...steel(), rot: [0, 0, -0.12], bevel: 0.004 });
    }),
  ],
});

add({
  id: 'pan',
  label: 'Frying pan',
  note: 'Non-stick. Mostly.',
  group: 'Weapons',
  price: 25,
  sound: 'pan',
  weapon: { grip: [0, 0.1, 0], reach: 0.34, power: 165, time: 0.4, radius: 0.13, face: 'z' },
  parts: [
    part([0, 0.12, 0], 0.4, 'plastic', [{ k: 'box', h: [0.014, 0.1, 0.009] }], (g) => {
      g.box(0, 0, 0, 0.028, 0.19, 0.018, { ...plastic('#26241f', 0.5), bevel: 0.007 });
      g.cyl(0, -0.08, 0, 0.007, 0.007, 0.02, 10, { ...steel(), rot: [Math.PI / 2, 0, 0] });
    }),
    part([0, 0.35, 0], 1.7, 'metal', [{ k: 'cyl', hh: 0.02, r: 0.135, rot: [Math.PI / 2, 0, 0] }], (g) => {
      g.lathe(0, 0, 0, [[0, -0.022], [0.108, -0.022], [0.116, -0.017], [0.138, 0.022], [0.141, 0.024], [0.136, 0.025], [0.112, -0.013], [0, -0.015]], 34, { color: '#3a3c3f', rough: 0.4, metal: 0.8, pat: Pat.Brushed, rot: [Math.PI / 2, 0, 0] });
      g.box(0, -0.14, 0.008, 0.03, 0.06, 0.012, steel());
    }),
  ],
});

add({
  id: 'pipe',
  label: 'Lead pipe',
  note: 'In the library, with feeling.',
  group: 'Weapons',
  price: 10,
  weapon: { grip: [0, 0.14, 0], reach: 0.56, power: 175, time: 0.42, radius: 0.08 },
  parts: [
    part([0, 0.36, 0], 2.6, 'metal', [{ k: 'cyl', hh: 0.36, r: 0.021 }], (g) => {
      g.lathe(0, 0, 0, [[0.013, -0.36], [0.02, -0.36], [0.02, 0.29], [0.028, 0.295], [0.029, 0.355], [0.021, 0.36], [0.013, 0.36]], 18, steel('#7f8587', 0.45));
      g.lathe(0, 0, 0, [[0.013, 0.36], [0.013, -0.36]], 14, { color: '#1b1c1d', rough: 0.9 });
    }),
  ],
});

add({
  id: 'guitar',
  label: 'Acoustic guitar',
  note: 'Anyway, here is a wall.',
  group: 'Weapons',
  price: 220,
  tough: 105,
  spray: ['splinters', 'splinters'],
  sound: 'guitar',
  weapon: { grip: [0, 0.2, 0], reach: 0.6, power: 150, time: 0.6, two: true, radius: 0.18, face: 'z' },
  parts: [
    part([0, 0.24, 0], 0.7, 'wood', [{ k: 'box', h: [0.026, 0.25, 0.015] }], (g) => {
      g.box(0, 0.04, 0, 0.048, 0.42, 0.026, { ...wood('#6b4327', 0.4), bevel: 0.008 });
      g.box(0, 0.04, 0.0145, 0.045, 0.42, 0.004, { color: '#241812', rough: 0.5 });
      for (let i = 0; i < 9; i++) g.box(0, 0.22 - i * 0.045, 0.017, 0.044, 0.002, 0.002, steel());
      g.box(0, -0.2, -0.004, 0.068, 0.1, 0.018, { ...wood('#6b4327', 0.4), bevel: 0.006 });
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.cyl(s * 0.042, -0.235 + i * 0.032, -0.004, 0.006, 0.006, 0.026, 8, { ...steel(), rot: [0, 0, Math.PI / 2] });
      for (let i = 0; i < 6; i++) g.box(-0.017 + i * 0.0068, 0.06, 0.0185, 0.0011, 0.46, 0.0011, { color: '#d9c9a0', rough: 0.3, metal: 0.9, bevel: 0 });
    }),
    part([0, 0.72, 0], 1.3, 'wood', [{ k: 'box', h: [0.17, 0.23, 0.045] }], (g) => {
      const top = { ...wood('#d99b52', 0.3) };
      const side = { ...wood('#7a4526', 0.32) };
      // Hourglass body, traced as a stack of slim boxes would look cheap: build the outline.
      const ring = (z: number, k: number): Vector3[] =>
        Array.from({ length: 40 }, (_, i) => {
          const a = (i / 40) * TAU;
          const y = -Math.cos(a) * 0.23;
          const waist = 1 - 0.32 * Math.exp(-(((y + 0.045) / 0.075) ** 2));
          const w = (y > 0 ? 0.185 : 0.142) * Math.sqrt(Math.max(0, 1 - (y / 0.232) ** 4)) * waist;
          return new Vector3(Math.sin(a) >= 0 ? w * k : -w * k, y * k, z);
        });
      const f = ring(0.046, 1);
      const b = ring(-0.046, 1);
      const fan = (r: Vector3[], z: number, s: Skin, flip: boolean): void => {
        for (let i = 0; i < 40; i++) {
          const p = r[i]!;
          const q = r[(i + 1) % 40]!;
          const c1 = new Vector3(0, p.y, z);
          const c2 = new Vector3(0, q.y, z);
          g.poly(flip ? [c1, p, q, c2] : [p, c1, c2, q], s);
        }
      };
      fan(f, 0.046, top, true);
      fan(b, -0.046, side, false);
      for (let i = 0; i < 40; i++) g.poly([f[i]!, b[i]!, b[(i + 1) % 40]!, f[(i + 1) % 40]!], side);
      g.cyl(0, -0.03, 0.0468, 0.05, 0.05, 0.002, 26, { color: '#17100b', rough: 0.9, rot: [Math.PI / 2, 0, 0] });
      g.lathe(0, -0.03, 0.0465, [[0.05, 0], [0.05, 0.003], [0.058, 0.003], [0.058, 0]], 26, { color: '#3a2415', rough: 0.4, rot: [Math.PI / 2, 0, 0] });
      g.box(0, 0.12, 0.05, 0.12, 0.02, 0.01, wood('#3a2415', 0.4));
      for (let i = 0; i < 6; i++) g.box(-0.017 + i * 0.0068, -0.06, 0.053, 0.0011, 0.36, 0.0011, { color: '#d9c9a0', rough: 0.3, metal: 0.9, bevel: 0 });
    }, { shards: () => crackBox(0.15, 0.22, 0.04, { count: 7, seed: 5, skin: wood('#d99b52', 0.35), core: RAW_WOOD, stretch: [1, 2.5, 1] }), brittle: true }),
  ],
});

add({
  id: 'chicken',
  label: 'Rubber chicken',
  note: 'The most dangerous thing in the building.',
  group: 'Weapons',
  price: 7,
  restitution: 0.55,
  sound: 'squeak',
  use: 'squeak',
  weapon: { grip: [0, 0.1, 0], reach: 0.4, power: 95, time: 0.3, radius: 0.1 },
  parts: [
    part([0, 0.28, 0], 0.7, 'rubber', [{ k: 'cap', hh: 0.09, r: 0.05, at: [0, 0.03, 0] }, { k: 'cyl', hh: 0.09, r: 0.022, at: [0, -0.16, 0] }], (g) => {
      const Y = { color: '#e9b83a', rough: 0.38 };
      g.lathe(0, 0, 0, [[0, 0.16], [0.03, 0.15], [0.056, 0.1], [0.06, 0.04], [0.045, -0.03], [0.026, -0.08], [0.021, -0.15], [0.026, -0.18], [0.03, -0.21], [0.022, -0.24], [0, -0.247]].reverse() as [number, number][], 20, Y);
      for (const s of [-1, 1]) {
        g.rod([s * 0.022, 0.15, 0], [s * 0.036, 0.24, 0.01], 0.009, 8, { color: '#e07a2a', rough: 0.4 });
        g.box(s * 0.038, 0.25, 0.02, 0.03, 0.012, 0.045, { color: '#e07a2a', rough: 0.4, bevel: 0.005 });
        g.ball(s * 0.055, 0.05, 0, 0.03, 10, { color: '#dba52b', rough: 0.4 }, 2);
        g.ball(s * 0.02, -0.215, 0.02, 0.007, 8, { color: '#1a1a1a', rough: 0.2 });
      }
      g.ball(0, -0.205, 0.036, 0.014, 10, { color: '#e07a2a', rough: 0.4 });
      for (let i = 0; i < 3; i++) g.ball(0, -0.246 - (i === 1 ? 0.006 : 0), -0.016 + i * 0.014, 0.012, 8, { color: '#c8281e', rough: 0.4 });
    }),
  ],
});

add({
  id: 'extinguisher',
  label: 'Fire extinguisher',
  note: 'Hold to spray. Hit to regret.',
  group: 'Hazards',
  price: 60,
  tough: 85,
  use: 'spray',
  boom: { power: 150, radius: 3, kind: 'foam' },
  parts: [
    part([0, 0.26, 0], 6.5, 'metal', [{ k: 'cyl', hh: 0.21, r: 0.082, at: [0, -0.03, 0], round: 0.03 }, { k: 'box', h: [0.03, 0.04, 0.05], at: [0, 0.23, 0] }], (g) => {
      g.lathe(0, 0, 0, [[0, -0.25], [0.07, -0.25], [0.08, -0.235], [0.082, -0.2], [0.082, 0.12], [0.07, 0.165], [0.035, 0.19], [0.028, 0.2], [0.028, 0.22], [0, 0.22]], 28, { ...paint('#bf2a1e', 0.26) });
      g.box(0, 0.235, 0.01, 0.035, 0.03, 0.07, { ...plastic('#26282b'), bevel: 0.006 });
      g.box(0, 0.265, 0.035, 0.022, 0.01, 0.11, { ...steel(), rot: [-0.2, 0, 0], bevel: 0.003 });
      g.box(0, 0.245, 0.05, 0.022, 0.01, 0.09, { ...steel(), rot: [0.12, 0, 0], bevel: 0.003 });
      g.tube([[0, 0.23, -0.03], [0.04, 0.24, -0.08], [0.07, 0.14, -0.09], [0.085, 0.0, -0.07]], 0.009, 8, rubber(), 6);
      g.cyl(0.087, -0.05, -0.068, 0.016, 0.01, 0.1, 12, plastic('#26282b'));
      const n = 6;
      const pts: Vector3[] = [];
      const nr: Vector3[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const r = print('extinguisher').rect;
      for (let i = 0; i <= n; i++) {
        const q = (i / n - 0.5) * 1.9;
        for (const [j, y] of [-0.1, 0.075].entries()) {
          pts.push(new Vector3(Math.sin(q) * 0.0828, y, Math.cos(q) * 0.0828));
          nr.push(new Vector3(Math.sin(q), 0, Math.cos(q)));
          uv.push(r[0] + (r[2] - r[0]) * (i / n), j ? r[3] : r[1]);
        }
        if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
      }
      g.patch(pts, nr, uv, idx, print('extinguisher'));
    }),
  ],
});

// ========================================================================= toys

add({
  id: 'bowling',
  label: 'Bowling ball',
  note: 'Aim for the management.',
  group: 'Toys',
  price: 55,
  friction: 0.35,
  restitution: 0.03,
  angularDamping: 0.05,
  linearDamping: 0.02,
  tints: ['#ffffff', '#ff9f7a', '#7fe0cb'],
  parts: [
    part([0, 0.11, 0], 6.6, 'plastic', [{ k: 'ball', r: 0.11 }], (g) => {
      g.ball(0, 0, 0, 0.11, 28, { color: '#2f3f6e', rough: 0.12, pat: Pat.Ceramic });
      for (const [x, z] of [[-0.018, 0.02], [0.018, 0.02], [0, -0.025]] as const) g.cyl(x, 0.1062, z, 0.0095, 0.0095, 0.006, 10, { color: '#0c0d12', rough: 0.9 });
    }),
  ],
});

add({
  id: 'pin',
  label: 'Bowling pin',
  note: 'Born to fall over.',
  group: 'Toys',
  price: 9,
  tough: 260,
  sound: 'pin',
  parts: [
    part([0, 0.19, 0], 1.1, 'wood', [{ k: 'cyl', hh: 0.1, r: 0.054, at: [0, -0.08, 0], round: 0.02 }, { k: 'cap', hh: 0.06, r: 0.028, at: [0, 0.09, 0] }], (g) => {
      g.lathe(0, 0, 0, [[0, -0.19], [0.026, -0.19], [0.03, -0.18], [0.05, -0.12], [0.0605, -0.065], [0.056, -0.01], [0.038, 0.05], [0.0235, 0.095], [0.0235, 0.11], [0.03, 0.14], [0.0325, 0.162], [0.026, 0.182], [0, 0.192]], 24, { color: '#f4f0e4', rough: 0.2 });
      for (const [r0, y0, r1, y1] of [[0.0275, 0.083, 0.0242, 0.093], [0.0242, 0.106, 0.0262, 0.118]] as const) g.lathe(0, 0, 0, [[r0, y0], [r1, y1]], 24, { color: '#b8301f', rough: 0.25 });
    }),
  ],
});

add({
  id: 'yoga',
  label: 'Exercise ball',
  note: 'Core strength. Mostly other people’s.',
  group: 'Toys',
  price: 20,
  restitution: 0.82,
  linearDamping: 0.1,
  tints: ['#ff8f66', '#66cdb8', '#ffd45e', '#a7b6f2'],
  parts: [
    part([0, 0.36, 0], 1.6, 'rubber', [{ k: 'ball', r: 0.36 }], (g) => {
      const prof: [number, number][] = [];
      for (let i = 0; i <= 44; i++) {
        const a = (i / 44) * Math.PI - Math.PI / 2;
        const k = 0.36 - (i % 4 === 0 && i > 3 && i < 41 ? 0.004 : 0);
        prof.push([Math.max(0, Math.cos(a) * k), Math.sin(a) * k]);
      }
      g.lathe(0, 0, 0, prof, 40, { color: '#f0ece2', rough: 0.35 });
    }),
  ],
});

add({
  id: 'basketball',
  label: 'Basketball',
  note: 'There is no hoop. There is a bin.',
  group: 'Toys',
  price: 18,
  restitution: 0.78,
  linearDamping: 0.05,
  parts: [
    part([0, 0.12, 0], 0.62, 'rubber', [{ k: 'ball', r: 0.12 }], (g) => {
      g.ball(0, 0, 0, 0.12, 30, { color: '#c8622a', rough: 0.62, pat: Pat.Rubber });
      const ring = (rot: V3): void => {
        g.lathe(0, 0, 0, [[0.1212, -0.0022], [0.1216, 0], [0.1212, 0.0022]], 34, { color: '#1c1512', rough: 0.8, rot: [...rot] as [number, number, number] });
      };
      ring([0, 0, 0]);
      ring([Math.PI / 2, 0, 0]);
      ring([0, 0, Math.PI / 2]);
    }),
  ],
});

add({
  id: 'trolley',
  label: 'Shopping trolley',
  note: 'One wheel has its own agenda.',
  group: 'Toys',
  price: 110,
  casters: true,
  parts: [
    part([0, 0.5, 0], 19, 'metal', [
      { k: 'box', h: [0.26, 0.015, 0.42], at: [0, 0, 0] },
      { k: 'box', h: [0.012, 0.19, 0.44], at: [-0.28, 0.2, 0] },
      { k: 'box', h: [0.012, 0.19, 0.44], at: [0.28, 0.2, 0] },
      { k: 'box', h: [0.28, 0.17, 0.012], at: [0, 0.18, 0.44] },
      { k: 'box', h: [0.28, 0.22, 0.012], at: [0, 0.23, -0.44] },
      { k: 'box', h: [0.23, 0.02, 0.4], at: [0, -0.32, 0] },
      { k: 'box', h: [0.02, 0.16, 0.02], at: [-0.23, -0.16, -0.36] },
      { k: 'box', h: [0.02, 0.16, 0.02], at: [0.23, -0.16, -0.36] },
      { k: 'ball', r: 0.055, at: [-0.22, -0.445, -0.36] },
      { k: 'ball', r: 0.055, at: [0.22, -0.445, -0.36] },
      { k: 'ball', r: 0.055, at: [-0.22, -0.445, 0.36] },
      { k: 'ball', r: 0.055, at: [0.22, -0.445, 0.36] },
      { k: 'cap', hh: 0.24, r: 0.018, at: [0, 0.5, -0.56], rot: [0, 0, Math.PI / 2] },
    ], (g) => {
      const S = steel('#b9bfc1', 0.28);
      const wire = (a: V3, b: V3, r = 0.0045): void => {
        g.rod(a, b, r, 6, S);
      };
      const top = 0.39;
      for (let i = 0; i <= 10; i++) {
        const z = -0.44 + i * 0.088;
        for (const s of [-1, 1]) wire([s * 0.27, 0, z], [s * 0.29, top, z]);
        wire([-0.27, 0, z], [0.27, 0, z]);
      }
      for (let i = 0; i <= 7; i++) {
        const x = -0.27 + i * 0.077;
        wire([x, 0, 0.44], [x * 1.05, top - 0.03, 0.455]);
        wire([x, 0, -0.44], [x * 1.05, top + 0.06, -0.45]);
      }
      for (const y of [0.13, 0.26, top]) {
        for (const s of [-1, 1]) wire([s * (0.27 + y * 0.05), y, -0.45], [s * (0.27 + y * 0.05), y, 0.45], y === top ? 0.009 : 0.0045);
        wire([-0.29, y, 0.452], [0.29, y, 0.452], y === top ? 0.009 : 0.0045);
        wire([-0.29, y + 0.05, -0.45], [0.29, y + 0.05, -0.45], y === top ? 0.009 : 0.0045);
      }
      for (const s of [-1, 1]) {
        g.tube([[s * 0.24, 0.44, -0.56], [s * 0.245, 0.3, -0.46], [s * 0.23, -0.1, -0.4], [s * 0.22, -0.34, -0.38], [s * 0.22, -0.36, 0], [s * 0.22, -0.36, 0.4]], 0.012, 8, S, 5);
        g.rod([s * 0.22, -0.34, 0.3], [s * 0.25, 0, 0.34], 0.01, 8, S);
        for (const z of [-0.36, 0.36]) {
          g.cyl(s * 0.22, -0.445, z, 0.055, 0.055, 0.03, 16, { ...rubber(), rot: [0, 0, Math.PI / 2] });
          g.box(s * 0.22, -0.4, z, 0.045, 0.07, 0.03, S);
        }
      }
      for (const z of [-0.3, 0, 0.3]) wire([-0.22, -0.36, z], [0.22, -0.36, z], 0.007);
      g.rod([-0.25, 0.44, -0.56], [0.25, 0.44, -0.56], 0.019, 14, plastic('#c23a2a'));
    }),
  ],
});

add({
  id: 'radio',
  label: 'Radio',
  note: 'Tuned to Calm FM. Interact to argue with it.',
  group: 'Toys',
  price: 45,
  tough: 45,
  spray: ['sparks', 'plastic', 'plastic'],
  use: 'radio',
  parts: [
    part([0, 0.12, 0], 2.6, 'electronics', [{ k: 'box', h: [0.22, 0.115, 0.055] }], (g) => {
      g.box(0, 0, 0, 0.44, 0.23, 0.11, { ...plastic('#c5b797', 0.4), bevel: 0.022 });
      g.quad(0, 0, 0.0556, 0.4, 0.2, print('radio', { glow: 0.12 }));
      g.tube([[-0.17, 0.11, 0], [-0.165, 0.16, 0], [0, 0.175, 0], [0.165, 0.16, 0], [0.17, 0.11, 0]], 0.009, 8, plastic('#2b2622'), 6);
      g.rod([0.18, 0.11, -0.03], [0.3, 0.42, -0.05], 0.0035, 6, steel());
    }, { shards: () => crackBox(0.21, 0.11, 0.05, { count: 6, seed: 22, skin: plastic('#c5b797'), core: { color: '#4d7a5a', rough: 0.6 } }), brittle: true }),
  ],
});

add({
  id: 'glassPane',
  label: 'Office glazing',
  note: 'Transparency in management, at last.',
  group: 'Fragile',
  price: 210,
  tough: 34,
  spray: ['glass', 'glass', 'glass', 'glass'],
  parts: [
    part([0, 1.12, 0], 18, 'glass', [{ k: 'box', h: [0.555, 1.1, 0.006] }], () => {}, {
      clear: (g) => {
        g.box(0, 0, 0, 1.11, 2.2, 0.012, { ...GLASS, bevel: 0.001 });
      },
      shards: () => crackBox(0.555, 1.1, 0.006, { count: 26, seed: 77, radial: true, skin: GLASS }),
      brittle: true,
      clearShards: true,
    }),
  ],
});

add({
  id: 'wreckingBall',
  label: 'Restructuring ball',
  note: 'Two hundred and twenty kilos of change management.',
  group: 'Hazards',
  price: 0,
  fixture: true,
  linearDamping: 0.012,
  angularDamping: 0.25,
  parts: [
    part([0, 0, 0], 220, 'metal', [{ k: 'ball', r: 0.41 }, { k: 'cyl', hh: 0.07, r: 0.09, at: [0, 0.44, 0] }], (g) => {
      const S: Skin = { color: '#3c4144', rough: 0.42, metal: 0.85, pat: Pat.Brushed };
      g.ball(0, 0, 0, 0.41, 44, S);
      g.lathe(0, 0, 0, [[0.412, -0.055], [0.417, -0.045], [0.417, 0.045], [0.412, 0.055]], 44, paint('#d99e22', 0.4));
      g.cyl(0, 0.43, 0, 0.1, 0.085, 0.12, 20, S);
      g.lathe(0, 0.52, 0, [[0.028, -0.018], [0.046, 0], [0.028, 0.018], [0.01, 0], [0.028, -0.018]], 16, { ...S, rot: [Math.PI / 2, 0, 0] });
    }),
  ],
});

export const CATALOG: readonly PropDef[] = defs;
export const defById = new Map(defs.map((d) => [d.id, d]));
export const GROUPS = ['Office', 'Furniture', 'Fragile', 'Yard', 'Weapons', 'Toys', 'Hazards'] as const;
