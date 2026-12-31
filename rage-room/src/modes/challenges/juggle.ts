import { Vector3 } from 'three';
import type { ChallengeDef } from '../Challenge.ts';

const START = 0.22;

/** High expectations, low gravity. */
export const juggle: ChallengeDef = {
  id: 'juggle',
  name: 'High performer',
  brief: 'Keep Gary off the floor for as long as you can. Gravity starts low and rises.',
  hint: 'Get underneath him and hit upwards. Kicks lift more than punches, and there is a bat behind you.',
  time: 0,
  unit: 'seconds',
  medals: [10, 20, 35],
  gadgets: [],
  noPeople: true,
  gravity: START,
  start: [0, 2.6, 0],
  setup(k) {
    const { staff } = k.s;
    k.clear(-6.6, -4.2, 4.4, 5.6);
    staff.clear();
    const gary = k.hire('gary', 0, 0.4, 0);
    k.hire('brenda', 5.6, 1.6, -1.4);
    k.hire('dolores', -7.2, 1.2, 1.5);
    let seconds = 0;
    let over = false;
    let rest = 0;
    let touches = 0;
    k.on('hit', (e) => {
      if (e.who !== gary || !e.byPlayer) return;
      touches++;
      // Motivation goes upwards here, whatever angle it is delivered at.
      const v = gary.doll.comVel;
      const want = Math.min(4.6, 2.3 + e.severity * 1.7);
      if (v.y >= want) return;
      for (const p of gary.doll.parts) p.impulse(_v.set(0, want - Math.max(v.y, -1.5), 0).multiplyScalar(p.mass));
    });
    return {
      get score() {
        return seconds;
      },
      get note() {
        return touches === 1 ? '1 intervention' : `${touches} interventions`;
      },
      get over() {
        return over;
      },
      begin() {
        gary.brain.fall();
        for (const p of gary.doll.parts) p.impulse(_v.set(0, 4.4, 0.25).multiplyScalar(p.mass));
        gary.chest.angularImpulse(_v.set(1.4, 0.5, 0.6));
        k.game.s.sound.play('gust', { at: gary.chest.pos, gain: 0.5 });
      },
      step(dt, taken) {
        seconds = taken;
        // Gravity asks for its raise a little at a time.
        k.game.setGravityScale(START + taken * 0.008);
        if (gary.brain.state !== 'out') gary.brain.fall();
        let low = 9;
        for (const p of gary.doll.parts) low = Math.min(low, p.pos.y);
        rest = gary.doll.comVel.lengthSq() < 0.09 ? rest + dt : 0;
        // Lying on a table does not count as flying.
        if (taken > 0.8 && (low < 0.13 || rest > 1)) over = true;
      },
    };
  },
};

const _v = new Vector3();
