import type { ChallengeDef } from '../Challenge.ts';

const WANTED = 3;
const FINE = 10;

/** Accidents will happen. */
export const deny: ChallengeDef = {
  id: 'deny',
  name: 'Plausible deniability',
  brief: 'Knock out three colleagues without hitting or grabbing any of them yourself. Every time you touch one adds 10 seconds. Fastest time wins.',
  hint: 'Throwing things is an accident. So is the red button. So is a barrel.',
  time: 0,
  unit: 'seconds',
  less: true,
  medals: [60, 35, 20],
  gadgets: [],
  start: [0, 5.6, 0],
  setup(k) {
    const { staff } = k.s;
    staff.clear();
    k.hire('gary', 0, 0.1, 0);
    k.hire('brenda', 4.9, 1.2, -1.2);
    k.hire('chad', 2.0, -5.3, 0.5);
    k.hire('kyle', -3.4, -2.4, 0.9);
    k.hire('marcel', -2.2, 3.4, 1);
    const out = new Set<number>();
    let fines = 0;
    let quiet = 0;
    let clock = 0;
    const touched = (): void => {
      if (quiet > 0) return;
      quiet = 1.2;
      fines++;
      k.game.s.sound.ui('deny');
    };
    k.on('hit', (e) => {
      if (e.byPlayer && (e.source === 'player' || e.source === 'melee')) touched();
    });
    k.on('grab', (e) => {
      if (e.who) touched();
    });
    k.on('knockout', (e) => {
      if (out.has(e.who.id)) return;
      out.add(e.who.id);
      k.game.s.sound.ui('ding');
    });
    return {
      get score() {
        return out.size >= WANTED ? clock + fines * FINE : Infinity;
      },
      get note() {
        const w = fines === 0 ? 'no witnesses' : fines === 1 ? '1 witness, +10 s' : `${fines} witnesses, +${fines * FINE} s`;
        return `${out.size} of ${WANTED} out cold, ${w}`;
      },
      get over() {
        return out.size >= WANTED || clock > 150;
      },
      step(dt, taken) {
        clock = taken;
        quiet -= dt;
      },
    };
  },
};
