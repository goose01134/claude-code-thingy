import { Quaternion, Vector3 } from 'three';
import type { ChallengeDef } from '../Challenge.ts';

const COLLEAGUE = 500;

/** The skip is hungry. */
export const tidy: ChallengeDef = {
  id: 'tidy',
  name: 'Clear your desk',
  brief: 'Get valuable things into the skip before time runs out. Breaking them in there counts too. Colleagues are worth $500 each.',
  hint: 'Laptops, computers and printers are worth the walk. Colleagues are heavy, but they are also right there.',
  time: 60,
  unit: 'money',
  medals: [1500, 3000, 4500],
  gadgets: [],
  start: [3.4, 3.4, 0.6],
  setup(k) {
    const { props, staff } = k.s;
    k.clear(0.2, -1.6, 3.2, 1.9);
    staff.clear();
    k.hire('gary', -1.1, 2.4, -0.4);
    k.hire('brenda', 6.4, 1.9, -1.8);
    k.hire('chad', 5.2, -2.6, -1.1);
    k.hire('kyle', -1.6, -1.7, 0.8);
    const skip = props.stand('skip', 1.7, 0, 0.3, 0.35, { frozen: true });
    const inv = new Quaternion().copy(skip.body.quat).invert();
    const inside = (p: Vector3): boolean => {
      _v.copy(p).sub(skip.body.pos).applyQuaternion(inv);
      const half = 0.72 + (_v.y + 0.5) * 0.44;
      return _v.y > -0.5 && _v.y < 0.95 && Math.abs(_v.x) < half && Math.abs(_v.z) < 0.68;
    };
    let score = 0;
    let things = 0;
    let people = 0;
    let wait = 0;
    // Whatever smashes on its way in has still been thrown away.
    let scrap = 0;
    let scraps = 0;
    k.on('break', (e) => {
      if (!inside(e.at)) return;
      scrap += e.def.price;
      scraps++;
      wait = 0;
    });
    const count = (): void => {
      score = scrap;
      things = scraps;
      people = 0;
      for (const p of props.list) {
        if (!p.def || p === skip || p.held || !inside(p.body.pos)) continue;
        score += p.def.price;
        things++;
      }
      for (const c of staff.list) {
        if (c.brain.held || !inside(c.doll.com)) continue;
        score += COLLEAGUE;
        people++;
      }
    };
    let was = 0;
    return {
      get score() {
        return score;
      },
      get note() {
        const a = things === 1 ? '1 object' : `${things} objects`;
        return people ? `${a} and ${people === 1 ? 'a colleague' : `${people} colleagues`} in the skip` : `${a} in the skip`;
      },
      over: false,
      step(dt) {
        wait -= dt;
        if (wait > 0) return;
        wait = 0.2;
        count();
        if (score > was) k.game.s.sound.ui('ding');
        was = score;
      },
      buzzer: () => 1.4,
    };
  },
};

const _v = new Vector3();
