import { Quaternion, Vector3 } from 'three';
import type { Game } from '../core/Game.ts';
import { store } from '../core/Settings.ts';
import { yawOf } from '../core/mathx.ts';

/** id, position, rotation, tint, 1 = frozen, 2 = hanging on a hook */
type PropSave = [string, number, number, number, number, number, number, number, string, number];

interface StaffSave {
  id: string;
  at: [number, number, number];
  yaw: number;
  /** Position and rotation of every bone, for people posed in mid-air. */
  pose?: number[];
}

export interface Layout {
  when: number;
  /** Small picture of the room, as a data URL. */
  shot: string;
  props: PropSave[];
  staff: StaffSave[];
}

export const SLOTS = 4;
const KEY = 'rage-room.layouts.v1';
const r3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Saved room arrangements for creative mode. */
export class Layouts {
  readonly slots: (Layout | null)[] = [];

  constructor() {
    const raw = store.get<(Layout | null)[]>(KEY) ?? [];
    for (let i = 0; i < SLOTS; i++) {
      const l = raw[i];
      this.slots.push(l && Array.isArray(l.props) && Array.isArray(l.staff) ? l : null);
    }
  }

  private file(): void {
    store.set(KEY, this.slots);
  }

  save(i: number, game: Game): void {
    const { props, staff } = game.s;
    const out: Layout = { when: Date.now(), shot: snapshot(game), props: [], staff: [] };
    for (const p of props.list) {
      const d = p.def;
      if (!d || p.held || p.dying >= 0 || d.id === 'wreckingBall') continue;
      const { pos, quat } = p.body;
      out.props.push([d.id, r3(pos.x), r3(pos.y), r3(pos.z), r3(quat.x), r3(quat.y), r3(quat.z), r3(quat.w), p.tint, p.hung ? 2 : p.frozen ? 1 : 0]);
    }
    for (const c of staff.list) {
      const hip = c.doll.part(0);
      const s: StaffSave = { id: c.look.id, at: [r3(hip.pos.x), 0, r3(hip.pos.z)], yaw: r3(yawOf(hip.quat)) };
      s.at[1] = r3(Math.max(0, c.frozen ? hip.pos.y - 1 : staff.floorBelow(hip.pos)));
      if (c.frozen && c.doll.whole) {
        s.pose = [];
        for (const b of c.doll.parts) s.pose.push(r3(b.pos.x), r3(b.pos.y), r3(b.pos.z), r3(b.quat.x), r3(b.quat.y), r3(b.quat.z), r3(b.quat.w));
      }
      out.staff.push(s);
    }
    this.slots[i] = out;
    this.file();
  }

  forget(i: number): void {
    this.slots[i] = null;
    this.file();
  }

  /** Replaces everything in the room. Call behind the curtain. */
  load(i: number, game: Game): void {
    const l = this.slots[i];
    if (!l) return;
    game.resetRoom({ props: false, staff: false });
    const { props, staff } = game.s;
    for (const [id, x, y, z, qx, qy, qz, qw, tint, how] of l.props) {
      if (!props.models.has(id)) continue;
      const p = props.spawn(id, new Vector3(x, y, z), new Quaternion(qx, qy, qz, qw).normalize(), { tint, frozen: how > 0, asleep: how === 0 });
      p.hung = how === 2;
    }
    for (const s of l.staff) {
      const c = staff.spawn(s.id, new Vector3(...s.at), s.yaw);
      if (!c || !s.pose || s.pose.length !== c.doll.parts.length * 7) continue;
      const n = s.pose;
      c.doll.parts.forEach((b, k) => {
        const o = k * 7;
        b.teleport(new Vector3(n[o], n[o + 1], n[o + 2]), new Quaternion(n[o + 3], n[o + 4], n[o + 5], n[o + 6]).normalize());
      });
      c.freeze(true);
    }
    game.s.world.optimize();
  }
}

function snapshot(game: Game): string {
  const { renderer } = game.s;
  const c = document.createElement('canvas');
  c.width = 224;
  c.height = 126;
  try {
    // The drawing buffer is only readable in the same breath as the render.
    renderer.render(0, game.time);
    const src = renderer.gl.domElement;
    const k = Math.max(c.width / src.width, c.height / src.height);
    c.getContext('2d')!.drawImage(src, (c.width - src.width * k) / 2, (c.height - src.height * k) / 2, src.width * k, src.height * k);
    return c.toDataURL('image/jpeg', 0.72);
  } catch {
    return '';
  }
}
