import type { Character } from '../../character/Character.ts';
import { text } from '../../world/signage.ts';
import type { ChallengeDef } from '../Challenge.ts';

/** One button. One ball. One very efficient afternoon. */
export const lineup: ChallengeDef = {
  id: 'lineup',
  name: 'Mass restructuring',
  brief: 'Colleagues freeze wherever you let go of them. Arrange all eight in the path of the ball, then press the button once.',
  hint: 'The ball swings along the painted line, low in the middle and high at the ends. If time runs out, it goes by itself.',
  time: 75,
  unit: 'points',
  medals: [4, 6, 8],
  gadgets: [],
  noStrike: true,
  start: [2.2, 4.4, 0.35],
  setup(k) {
    const { staff, machines } = k.s;
    k.clear(-6.7, -2.4, 4.4, 2.6);
    staff.clear();
    const team = (
      [
        ['gary', -1.9, 2.3, 0],
        ['brenda', -0.7, 2.7, 0],
        ['chad', 0.5, 2.7, 0],
        ['kyle', -3.1, 2.1, 0.3],
        ['marcel', -2.4, -2.1, 3],
        ['dolores', -1.1, -2.5, 3.1],
        ['sterling', 0.2, -2.6, 3.1],
        ['dummy', 1.5, -2.3, -2.9],
      ] as const
    ).map(([id, x, z, yaw]) => {
      const c = k.hire(id, x, z, yaw);
      c.brain.wander = false;
      return c;
    });
    k.chalk.draw(-3.6, -0.42, 3.6, 0.42, 80, (g, w, h) => {
      g.strokeStyle = g.fillStyle = '#efe9da';
      g.lineWidth = 6;
      g.setLineDash([34, 20]);
      g.strokeRect(5, 5, w - 10, h - 10);
      text(g, 'BALL', 70, h / 2 + 2, 44, '#efe9da');
      text(g, 'BALL', w - 70, h / 2 + 2, 44, '#efe9da');
    });
    const moved = new Set<Character>();
    const hit = new Set<Character>();
    let released = -1;
    k.on('grab', (e) => {
      if (e.who) moved.add(e.who);
    });
    k.on('machine', (e) => {
      if (e.id === 'ball' && released < 0) released = 0;
    });
    k.on('hit', (e) => {
      if (released >= 0 && e.impulse > 8) hit.add(e.who);
    });
    const step = (dt: number): void => {
      if (released < 0) {
        // Let go of somebody and they stay exactly like that.
        for (const c of moved) if (!c.frozen && !c.brain.held) c.freeze(true);
        return;
      }
      released += dt;
      const ball = machines.ball?.body;
      for (const c of team) {
        if (!c.frozen || !ball) continue;
        // Wake them just before the ball arrives, or it would be like hitting a wall.
        let near = 9;
        for (const p of c.doll.parts) near = Math.min(near, p.pos.distanceTo(ball.pos));
        if (near < 0.95) c.freeze(false);
      }
    };
    return {
      get score() {
        return hit.size;
      },
      get note() {
        if (released >= 0) return hit.size === 1 ? '1 colleague restructured' : `${hit.size} colleagues restructured`;
        const n = moved.size;
        return n === 0 ? 'Nobody in position yet' : n === 1 ? '1 colleague in position' : `${n} colleagues in position`;
      },
      get over() {
        return released > 7 || (hit.size === team.length && released > 2.5);
      },
      step,
      buzzer() {
        if (released < 0) {
          k.s.hands.release();
          for (const c of moved) c.freeze(true);
          machines.releaseBall();
          released = 0;
        }
        return Math.max(1, 6 - released);
      },
    };
  },
};
