import { Quaternion, Vector3 } from 'three';
import type { ChallengeDef } from '../Challenge.ts';
import type { Prop } from '../../world/Props.ts';

const RADIUS = 1.15;
const STILL = 1.2;

/** Growth, but upwards. */
export const stack: ChallengeDef = {
  id: 'stack',
  name: 'Vertical growth',
  brief: 'Build the tallest stack you can on the bullseye in 90 seconds. It has to stand still for a moment to count.',
  hint: 'Put the big flat things at the bottom. You can stand on a crate to reach higher.',
  time: 90,
  unit: 'metres',
  medals: [1.8, 2.5, 3.2],
  gadgets: [],
  noPeople: true,
  start: [0, 4.6, 0],
  setup(k) {
    const { props, staff } = k.s;
    k.clear(-3.4, -3.4, 2.3, 4.2);
    staff.clear();
    k.hire('gary', -2.7, -2.9, 0.7);
    k.hire('chad', 1.5, -3.4, -0.4);
    const put = (id: string, x: number, y: number, z: number, yaw = 0): Prop => props.stand(id, x, y, z, yaw, { asleep: true });
    for (let i = 0; i < 3; i++) put('crate', -2.5 + i * 0.02, i === 2 ? 0.63 : 0, 1.4 + (i % 2) * 0.72, 0.1 * i);
    put('cartonL', 2.05, 0, 1.6, 0.1);
    put('cartonL', 2.02, 0.46, 1.62, 0.05);
    for (let i = 0; i < 3; i++) put('cartonM', 1.9 + (i % 2) * 0.55, i === 2 ? 0.4 : 0, 2.35, 0.1 * i);
    put('drum', -2.4, 0, 0.4);
    put('drum', -3.0, 0, 0.1);
    put('stool', 2.1, 0, 0.7, 0.4);
    put('stool', 1.6, 0, 3.2, 1);
    put('table', -2.5, 0, 3.4, 1.5);
    put('melon', -1.7, 0, 3.0);
    put('cone', 1.2, 0, 3.6);
    let best = 0;
    let now = 0;
    let rest = 0;
    let level = 0;
    const height = (): number => {
      let top = 0;
      for (const p of props.list) {
        const b = p.body;
        if (p.held || p.def?.fixture || Math.hypot(b.pos.x, b.pos.z) > RADIUS || b.vel.lengthSq() > 0.02) continue;
        top = Math.max(top, b.pos.y + reach(p));
      }
      return top;
    };
    return {
      get score() {
        return best;
      },
      get note() {
        return now > 0.02 ? `Standing now: ${now.toFixed(2)} m` : 'Nothing on the bullseye yet';
      },
      over: false,
      step(dt) {
        now = height();
        // Count a height only once it has been there for a while.
        if (now >= level - 0.03) rest += dt;
        else rest = 0;
        if (rest === 0 || now > level + 0.03) {
          level = now;
          rest = 0;
        }
        if (rest > STILL && level > best) {
          if (level > best + 0.1) k.game.s.sound.ui('ding');
          best = level;
        }
      },
      buzzer: () => STILL + 0.1,
    };
  },
};

/** How far a prop reaches above its centre in its current orientation. */
function reach(p: Prop): number {
  const { min, max } = p.model;
  _v.set(0, 1, 0).applyQuaternion(_q.copy(p.body.quat).invert());
  return Math.max(_v.x * min.x, _v.x * max.x) + Math.max(_v.y * min.y, _v.y * max.y) + Math.max(_v.z * min.z, _v.z * max.z);
}

const _v = new Vector3();
const _q = new Quaternion();
