import type { ChallengeDef } from '../Challenge.ts';

/** Long-haul, economy. */
export const travel: ChallengeDef = {
  id: 'travel',
  name: 'Business travel',
  brief: 'Send a colleague as far as you can in a single flight, measured from take-off to landing. Your best flight in 75 seconds counts.',
  hint: 'Stack a few charges at someone\'s feet, or stand them next to a barrel. Throwing by hand is economy class.',
  time: 75,
  unit: 'metres',
  medals: [5, 8, 11],
  gadgets: ['glove', 'charge'],
  start: [0, 5, 0],
  setup(k) {
    const { staff, props } = k.s;
    k.clear(-6.9, -3.6, 4.4, 4.8);
    staff.clear();
    k.hire('gary', -5.2, 0.8, 1.5);
    k.hire('brenda', -5.2, -1.4, 1.5);
    k.hire('kyle', -5.2, 3, 1.5);
    k.hire('chad', -2.2, 3.4, 1.2);
    for (const [x, z] of [[-5.9, 0.9], [-5.95, -1.5], [-3.9, 5.4]] as const) props.stand('barrel', x, 0, z, 0, { asleep: true });
    k.chalk.draw(-5.2, -3.4, 4.2, 4.6, 40, (g, w, h) => {
      g.fillStyle = '#efe9da';
      g.font = '800 26px "Barlow Condensed"';
      g.textAlign = 'center';
      for (let m = 1; m <= 9; m++) {
        const x = m * 40;
        g.globalAlpha = m % 5 ? 0.5 : 1;
        g.fillRect(x - 1.5, 0, 3, h);
        if (m % 5 === 0 || m === 1) g.fillText(`${m} m`, Math.min(w - 26, x + 24), h - 10);
      }
      g.globalAlpha = 1;
    });
    let last = 0;
    let flights = 0;
    k.on('land', (e) => {
      last = e.metres;
      flights++;
    });
    return {
      get score() {
        return k.ledger.flight;
      },
      get note() {
        return flights ? `Last flight ${last.toFixed(1)} m` : 'Nobody has left the ground';
      },
      over: false,
      step() {},
      buzzer: () => 2.5,
    };
  },
};
