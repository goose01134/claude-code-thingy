import { Vector3 } from 'three';
import type { Character } from '../../character/Character.ts';
import type { Prop } from '../../world/Props.ts';
import { text } from '../../world/signage.ts';
import type { ChallengeDef } from '../Challenge.ts';

const LINE = 3.7;
const THROWS = 3;

/** Bowling. Some of the pins have opinions. */
export const strike: ChallengeDef = {
  id: 'strike',
  name: 'Strike action',
  brief: 'You have three throws. Every pin you knock over is worth 1 point, every colleague is worth 2.',
  hint: 'Hold the throw button for a harder throw, and aim at the floor just in front of the pins.',
  time: 75,
  unit: 'points',
  medals: [8, 12, 16],
  gadgets: [],
  noPeople: true,
  start: [0, 5.3, 0],
  setup(k) {
    k.clear(-2.8, -4.3, 2.75, 4.6);
    k.s.staff.clear();
    const pins: { p: Prop; at: Vector3; down: boolean }[] = [];
    for (let r = 0; r < 4; r++) {
      for (let i = 0; i <= r; i++) {
        const p = k.s.props.stand('pin', (i - r / 2) * 0.36, 0, -0.55 - r * 0.31, 0, { asleep: true });
        pins.push({ p, at: p.body.pos.clone(), down: false });
      }
    }
    const staff: { c: Character; down: boolean }[] = (
      [
        ['chad', -1.25, -1.75, 0.25],
        ['gary', -0.45, -2.25, 0.05],
        ['kyle', 0.45, -2.25, -0.05],
        ['brenda', 1.25, -1.75, -0.25],
      ] as const
    ).map(([id, x, z, yaw]) => {
      const c = k.hire(id, x, z, yaw);
      c.brain.wander = false;
      return { c, down: false };
    });
    for (let i = 0; i < THROWS; i++) k.s.props.stand('bowling', 0.75 + i * 0.27, 0, 4.75, i, { asleep: true });
    k.fence(-10, LINE, 10, LINE);
    k.chalk.draw(-1.75, -3.1, 1.75, LINE + 0.35, 96, (g, w, h) => {
      const m = 96;
      g.strokeStyle = g.fillStyle = '#efe9da';
      g.lineWidth = 7;
      g.strokeRect(6, 6, w - 12, h - 0.35 * m - 6);
      g.fillRect(0, h - 0.35 * m - 6, w, 13);
      text(g, 'STAND BEHIND THIS LINE', w / 2, h - 13, 24, '#efe9da');
      for (const x of [-1, 0, 1]) {
        g.beginPath();
        const cx = w / 2 + x * 0.55 * m;
        const cy = h - 1.75 * m - (x === 0 ? 0.35 * m : 0);
        g.moveTo(cx, cy - 26);
        g.lineTo(cx + 13, cy + 16);
        g.lineTo(cx - 13, cy + 16);
        g.fill();
      }
    });
    let thrown = 0;
    let after = 0;
    let score = 0;
    k.on('throw', (e) => {
      if (!e.prop) return;
      thrown++;
      after = 0;
    });
    const count = (): void => {
      score = 0;
      for (const p of pins) {
        if (!p.down) {
          const b = p.p.body;
          p.down = p.p.removed || _up.set(0, 1, 0).applyQuaternion(b.quat).y < 0.72 || Math.hypot(b.pos.x - p.at.x, b.pos.z - p.at.z) > 0.5;
        }
        if (p.down) score++;
      }
      for (const s of staff) {
        s.down ||= s.c.brain.state !== 'stand';
        if (s.down) score += 2;
      }
    };
    return {
      get score() {
        return score;
      },
      get note() {
        const left = THROWS - thrown;
        return left > 1 ? `${left} throws left` : left === 1 ? 'Last throw' : 'Waiting for the dust to settle';
      },
      get over() {
        return score >= 18 || (thrown >= THROWS && after > 4.5);
      },
      step(dt) {
        after += dt;
        count();
      },
      buzzer: () => 1.5,
    };
  },
};

const _up = new Vector3();
