import { Euler, Quaternion, Vector3 } from 'three';
import { Rng } from '../core/mathx.ts';
import type { Prop, PropSystem } from './Props.ts';
import { BENCH, HALL, MEZZ, QUIET, RACK } from './Room.ts';

/** Where the staff clock in. */
export interface StaffSpot {
  who: string;
  at: Vector3;
  yaw: number;
}

export const STAFF: StaffSpot[] = [
  { who: 'gary', at: new Vector3(0, 0, 0.1), yaw: 0 },
  { who: 'brenda', at: new Vector3(4.9, 0, 1.0), yaw: -1.2 },
  { who: 'chad', at: new Vector3(2.1, 0, -5.5), yaw: 0.5 },
  { who: 'kyle', at: new Vector3(-3.6, 0, -2.3), yaw: 0.9 },
  { who: 'dummy', at: new Vector3(-4.6, 0, 3.9), yaw: 1.2 },
];

export const PLAYER_START = new Vector3(0, 0, 5.9);

const _q = new Quaternion();
const _e = new Euler();
const _v = new Vector3();

/** Dresses the hall. Deterministic, so "reset room" always restores the same place. */
export function dressHall(props: PropSystem): void {
  const r = new Rng(20260101);
  const N = Math.PI;
  const put = (id: string, x: number, y: number, z: number, yaw = 0, tint?: string): Prop =>
    props.stand(id, x, y, z, yaw, { tint, asleep: true });
  const lay = (id: string, x: number, y: number, z: number, yaw: number, tip: [number, number], lift: number): Prop => {
    _q.setFromEuler(_e.set(tip[0], yaw, tip[1], 'YXZ'));
    return props.spawn(id, _v.set(x, y + lift, z).clone(), _q.clone(), {});
  };
  const jig = (a: number): number => r.range(-a, a);

  // ------------------------------------------------------------------ racking
  const bayZ = (i: number): number => RACK.z0 + (i + 0.5) * RACK.bay;
  const [L0, L1, L2] = RACK.levels;
  const rx = RACK.x;
  // Bay one: paper and storage.
  for (let i = 0; i < 4; i++) put('reams', rx + jig(0.02), L0 + Math.floor(i / 2) * 0.258, bayZ(0) - 0.9 + (i % 2) * 0.36, N / 2 + jig(0.05));
  put('crate', rx, L0, bayZ(0) + 0.35, N / 2 + jig(0.04));
  put('cartonL', rx, L1, bayZ(0) - 0.72, N / 2 + jig(0.06));
  put('cartonM', rx, L1, bayZ(0) + 0.05, N / 2 + jig(0.08));
  put('cartonS', rx, L1 + 0.388, bayZ(0) + 0.05, N / 2 + jig(0.2));
  put('cartonM', rx, L1, bayZ(0) + 0.72, N / 2 + jig(0.08));
  put('crate', rx, L2, bayZ(0) - 0.6, N / 2);
  put('cartonL', rx, L2, bayZ(0) + 0.35, N / 2 + jig(0.05));
  // Bay two: heavy things.
  for (const dz of [-0.85, -0.2]) put('drum', rx, L0, bayZ(1) + dz, jig(3));
  put('barrel', rx, L0, bayZ(1) + 0.55, 1.4);
  put('crate', rx, L1, bayZ(1) - 0.75, N / 2 + jig(0.05));
  put('crate', rx, L1, bayZ(1) + 0.02, N / 2 + jig(0.05));
  for (let i = 0; i < 3; i++) put('melon', rx + jig(0.12), L1, bayZ(1) + 0.52 + i * 0.32, jig(3));
  put('safe', rx, L2, bayZ(1) - 0.7, N / 2);
  put('cartonM', rx, L2, bayZ(1) + 0.1, N / 2 + jig(0.07));
  put('cartonM', rx, L2, bayZ(1) + 0.7, N / 2 + jig(0.07));
  // Bay three: things nobody has claimed.
  for (let i = 0; i < 3; i++) put('block', rx + jig(0.03), L0 + i * 0.203, bayZ(2) - 0.85, N / 2 + jig(0.08));
  for (let i = 0; i < 3; i++) put('block', rx + jig(0.03), L0 + i * 0.203, bayZ(2) - 0.42, N / 2 + jig(0.08));
  put('tv', rx, L0, bayZ(2) + 0.55, N / 2 + jig(0.1));
  for (let i = 0; i < 4; i++) put('gnome', rx + 0.18 + jig(0.06), L1, bayZ(2) - 1.02 + i * 0.28, N / 2 + jig(0.4));
  for (let i = 0; i < 2; i++) put('vase', rx + jig(0.05), L1, bayZ(2) + 0.24 + i * 0.4, jig(3));
  put('trophy', rx + 0.1, L1, bayZ(2) + 1.05, N / 2);
  put('cartonL', rx, L2, bayZ(2) - 0.6, N / 2 + jig(0.05));
  put('cartonS', rx, L2, bayZ(2) + 0.1, N / 2 + jig(0.15));
  put('crate', rx, L2, bayZ(2) + 0.72, N / 2);

  // --------------------------------------------------------------- south-west
  put('pallet', -8.4, 0, 6.3, 0.05);
  put('crate', -8.72, 0.12, 6.3, 0.08);
  put('crate', -8.06, 0.12, 6.36, -0.05);
  put('crate', -8.42, 0.744, 6.3, 0.2);
  for (let i = 0; i < 3; i++) put('tyre', -6.65, i * 0.203, 6.95, i);
  put('trolley', -4.9, 0, 6.8, -N / 2 + 0.2);
  for (const [x, z] of [[-3.1, 6.95], [3.05, 6.9], [-3.05, 6.1]] as const) put('cone', x, 0, z, jig(1));

  // ------------------------------------------------------------------ bowling
  let row = 0;
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k <= i; k++) put('pin', -5.6 - i * 0.27, 0, 5.35 + (k - i / 2) * 0.31, row++);
  }
  put('bowling', 2.55, 0, 5.05, 0);
  put('bowling', 2.55, 0, 5.4, 1);
  put('bowling', 2.85, 0, 5.22, 2);

  // ------------------------------------------------------------------ dominos
  for (let i = 0; i < 9; i++) {
    const a = -0.5 + i * 0.2;
    const R = 3.15;
    put('domino', -2.35 + Math.cos(a + N) * R * 0.98, 0, 0.55 + Math.sin(a + N) * R * 0.8 + 1.5, -a, i % 2 ? '#ffffff' : '#ffe9c9');
  }

  // ------------------------------------------------------------------ offices
  const cubicle = (x: number, z: number, screen: number, seed: number): void => {
    put('desk', x, 0, z, -N / 2);
    const top = 0.754;
    put(`monitor${screen}`, x + 0.16, top, z - 0.04, -N / 2 + jig(0.2));
    put('keyboard', x - 0.16, top, z - 0.04, -N / 2 + jig(0.06));
    put(seed % 2 ? 'mug' : 'can', x - 0.12, top, z + 0.34 + jig(0.04), jig(3));
    put('phone', x + 0.05, top, z - 0.5, -N / 2 + jig(0.2));
    if (seed % 2) put('lamp', x + 0.2, top, z + 0.52, -N / 2 - 0.5);
    else put('plate', x + 0.12, top, z + 0.45, 0);
    put('pc', x + 0.2, 0, z - 0.22, -N / 2);
    put('chair', x - 0.78, 0, z + jig(0.15), N / 2 + jig(0.7));
  };
  cubicle(8.9, 2.7, 0, 1);
  cubicle(8.9, 0.75, 1, 2);
  cubicle(8.9, -1.35, 3, 3);
  for (const z of [1.72, -0.3]) put('divider', 8.75, 0, z, 0);
  put('divider', 8.75, 0, 3.72, 0);
  put('desk', 5.6, 0, -0.55, N / 2);
  put('laptop', 5.52, 0.754, -0.5, N / 2 + 0.2);
  put('mug', 5.75, 0.754, -0.12, 1);
  for (let i = 0; i < 3; i++) put('book', 5.55 + jig(0.01), 0.754 + i * 0.037, -1.02, jig(0.3));
  put('monitor2', 5.42, 0.754, 0.02, N / 2 - 0.25);
  put('chair', 6.45, 0, -0.45, -N / 2 + 0.3);
  put('cabinet', 9.62, 0, 3.98 + 0.45, -N / 2);
  put('cabinet', 9.62, 0, 3.98 + 0.95, -N / 2);
  put('printer', 9.6, 1.304, 4.43, -N / 2);
  put('reams', 9.62, 1.304, 4.93, -N / 2 + 0.1);
  put('plant', 9.55, 0, 5.75, 0.4);
  put('bin', 7.75, 0, 3.5, 0);
  put('cooler', 9.68, 0, -2.75, -N / 2);

  // ----------------------------------------------------------- under the deck
  put('vending', 5.05, 0, -7.05, 0);
  put('vending', 4.02, 0, -7.05, 0.03);
  put('shelf', 2.72, 0, -7.3, 0);
  put('bin', 3.3, 0, -7.2, 0);
  put('table', 0, 0, -6.15, 0);
  put('stool', -0.86, 0, -6.0, 0.2);
  put('stool', 0.82, 0, -6.35, 0.6);
  put('vase', 0.02, 0.742, -6.18, 0);
  for (const [x, z] of [[-0.28, -5.92], [0.3, -5.95], [0.05, -6.5]] as const) put('plate', x, 0.742, z, 0);
  for (const [x, z] of [[-0.33, -6.3], [0.34, -6.3]] as const) put('bottle', x, 0.742, z, r.range(0, 6));
  put('plant', -4.75, 0, -7.0, 1);
  put('drum', -3.9, 0, -7.0, 0.3);
  put('barrel', -3.25, 0, -6.95, 0);
  put('extinguisher', 1.82, 0, -4.12, 0);

  // --------------------------------------------------------------- quiet room
  const qx = (QUIET.x0 + QUIET.x1) / 2;
  put('table', qx, 0.012, -6.15, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * N * 2 + 0.6;
    put('chair', qx + Math.sin(a) * 1.02, 0.012, -6.15 + Math.cos(a) * 0.92, a + N + jig(0.3));
  }
  put('laptop', qx + 0.12, 0.754, -5.95, 0.3);
  put('mug', qx - 0.28, 0.754, -6.1, 0);
  put('mug', qx + 0.2, 0.754, -6.42, 2);
  put('plant', -9.4, 0.012, -7.0, 0);
  put('cabinet', -5.72, 0.012, -7.1, 0);
  const pane = (x: number, z: number, yaw: number): void => {
    props.stand('glassPane', x, 0.05, z, yaw, { frozen: true });
  };
  const w = (QUIET.x1 - QUIET.x0) / 4;
  for (let i = 0; i < 4; i++) pane(QUIET.x0 + w * (i + 0.5), QUIET.z, 0);
  pane(QUIET.x1, QUIET.z - 0.62, N / 2);
  pane(QUIET.x1, -HALL.d / 2 + 0.6, N / 2);

  // ---------------------------------------------------------------- mezzanine
  const y = MEZZ.y;
  // Clear of the incident board, but one good shove from the gap in the railing.
  put('piano', 2.3, y, -5.95, 0);
  put('stool', 2.1, y, -5.35, 0.3);
  put('safe', 0.75, y, -5.05, -0.2);
  put('toilet', -9.2, y, -6.9, 0.35);
  put('plant', -8.4, y, -7.05, 2);
  put('yoga', -7.3, y, -6.4, 0);
  put('yoga', -6.4, y, -6.9, 0);
  put('crate', 4.9, y, -4.98, 0.15);
  put('cartonM', 4.12, y, -5.0, -0.2);
  for (let i = 0; i < 3; i++) put('block', 3.4 + i * 0.44, y, -7.2, jig(0.05));
  put('melon', -0.75, y, -4.75, 0);
  put('melon', -1.7, y, -5.0, 0);
  put('bowling', -2.6, y, -5.2, 0);
  put('tyre', -3.6, y, -5.4, 0);
  put('tv', -4.6, y, -7.1, 0.1);

  // --------------------------------------------------------------- foam corner
  for (let i = 0; i < 9; i++) {
    const c = i % 3;
    put('foam', -6.85 + (c - 1) * 0.02, 0.0 + Math.floor(i / 3) * 0.303, -2.9 + (c - 1) * 0.33, N / 2 + N / 2 + jig(0.03));
  }
  put('basketball', 7.2, 0, 4.7, 0);
  put('yoga', 3.9, 0, 3.3, 0);

  // ----------------------------------------------------------------- toolbench
  const by = BENCH.h;
  const front = BENCH.z - 0.1;
  lay('sledge', BENCH.x - 1.5, by, front - 0.02, 0, [0, N / 2 - 0.02], 0.045);
  lay('crowbar', BENCH.x + 0.55, by, front - 0.2, 0.05, [0, N / 2], 0.02);
  lay('chicken', BENCH.x + 1.55, by, front - 0.1, 0.4, [N / 2, 0], 0.06);
  put('radio', BENCH.x - 0.35, by, front + 0.18, N);
  for (let i = 0; i < 4; i++) put('bottle', BENCH.x + 0.95 + i * 0.11, by, front + 0.24, i);
  put('gnome', BENCH.x + 1.92, by, front + 0.12, N + 0.2);
  put('extinguisher', BENCH.x - 2.35, 0, 7.15, N);
  lay('plank', BENCH.x + 2.45, 0, 7.05, 0.2, [0.09, 0], 1.02);
  lay('plank', BENCH.x + 2.75, 0, 7.05, -0.1, [0.09, 0], 1.02);
  put('cartonS', BENCH.x - 1.2, 0.33, 6.95, 0.2);
  put('cartonS', BENCH.x - 0.4, 0.33, 6.95, -0.1);
  put('reams', BENCH.x + 0.5, 0.33, 6.95, 0.06);
  // Hung on the pegboard until somebody takes them.
  const hang = (id: string, x: number, h: number, roll: number): void => {
    const p = props.spawn(id, _v.set(BENCH.x + x, h, HALL.d / 2 - 0.125).clone(), _q.setFromEuler(_e.set(0, N, roll, 'YXZ')).clone(), { frozen: true });
    p.hung = true;
  };
  hang('bat', -1.75, 1.72, N);
  hang('club', -1.42, 1.78, N);
  hang('pan', -1.02, 1.82, N);
  hang('pipe', -0.66, 1.8, N);
  hang('guitar', -0.05, 1.86, 0);
  hang('tubelight', 0.62, 1.86, N);
  hang('bat', 1.02, 1.72, N);
  hang('pan', 1.45, 1.82, N);
}
