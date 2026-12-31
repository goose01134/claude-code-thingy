import type { ChallengeDef } from '../Challenge.ts';

/** Sixty seconds, no further questions. */
export const writeoff: ChallengeDef = {
  id: 'writeoff',
  name: 'Write-off',
  brief: 'Cause as much damage as you can in 60 seconds. Broken things, bruised colleagues and long flights all count.',
  hint: 'Offices are expensive. So are vending machines, and there is a sledgehammer on the workbench.',
  time: 60,
  unit: 'money',
  medals: [4000, 8000, 14000],
  gadgets: ['glove', 'balloon', 'rope', 'charge'],
  start: [1.6, 5.4, 0.1],
  setup(k) {
    return {
      get score() {
        return k.ledger.total;
      },
      get note() {
        const n = k.ledger.broken;
        return n === 0 ? 'Nothing broken yet' : n === 1 ? '1 thing broken' : `${n} things broken`;
      },
      over: false,
      step() {},
      buzzer: () => 1.2,
    };
  },
};
