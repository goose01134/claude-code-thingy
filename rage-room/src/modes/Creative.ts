import { Vector3 } from 'three';
import type { Character } from '../character/Character.ts';
import type { Game, Mode } from '../core/Game.ts';
import type { Prop } from '../world/Props.ts';

/** Build mode: everything can be lifted, frozen in place, copied and deleted. */
export class CreativeMode implements Mode {
  readonly id = 'creative';
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
    game.s.hands.creative = true;
  }

  get unbreakable(): boolean {
    return this.game.s.props.unbreakable;
  }
  set unbreakable(on: boolean) {
    this.game.s.props.unbreakable = on;
  }

  update(): void {
    if (this.game.phase !== 'play') return;
    const { input } = this.game.s;
    if (input.pressed('freeze')) this.freeze();
    if (input.pressed('duplicate')) this.copy();
    if (input.pressed('remove')) this.remove();
  }

  private target(): { prop: Prop | null; who: Character | null; held: boolean } {
    const { hands } = this.game.s;
    const h = hands.hold;
    if (h) return { prop: h.prop, who: h.who, held: true };
    return { prop: hands.focus.prop, who: hands.focus.who, held: false };
  }

  private freeze(): void {
    const { hands, props, sound, fx } = this.game.s;
    const { prop, who, held } = this.target();
    if (held) hands.release();
    if (prop) {
      const on = held || !prop.frozen;
      prop.hung = false;
      props.freeze(prop, on);
      sound.play(on ? 'clunk' : 'swish', { at: prop.body.pos, gain: 0.7, rate: on ? 1.3 : 0.9 });
      if (on) fx.poof(prop.body.pos, Math.min(0.5, prop.model.radius * 0.6));
    } else if (who) {
      const on = held || !who.frozen;
      who.freeze(on);
      sound.play(on ? 'clunk' : 'swish', { at: who.chest.pos, gain: 0.7, rate: on ? 1.3 : 0.9 });
      if (on) fx.poof(who.chest.pos, 0.5);
    } else sound.ui('deny');
  }

  /** While carrying: leaves a frozen copy here. Otherwise: takes a copy of what is in view. */
  private copy(): void {
    const { hands, props, staff, sound, player } = this.game.s;
    const { prop, who, held } = this.target();
    if (prop?.def && !prop.def.fixture) {
      if (!this.game.roomFor()) return;
      if (held) {
        props.spawn(prop.def.id, prop.body.pos.clone(), prop.body.quat.clone(), { tint: prop.tint, frozen: true });
        sound.play('clunk', { at: prop.body.pos, gain: 0.6, rate: 1.5 });
        return;
      }
      _v.copy(player.right).multiplyScalar(prop.model.radius * 1.6).add(prop.body.pos);
      _v.y = Math.max(_v.y, prop.body.pos.y) + 0.06;
      const c = props.spawn(prop.def.id, _v.clone(), prop.body.quat.clone(), { tint: prop.tint });
      hands.pickUp(c);
      sound.play('pop', { at: c.body.pos, gain: 0.5 });
    } else if (who && !held) {
      _v.copy(player.right).multiplyScalar(0.95).add(who.doll.com);
      _v.y = staff.floorBelow(_v);
      staff.spawn(who.look, _v.clone(), staff.headingOf(who));
      sound.play('pop', { at: who.chest.pos, gain: 0.5, rate: 0.7 });
    } else sound.ui('deny');
  }

  private remove(): void {
    if (this.game.gadgets.sweep()) return;
    const { hands, props, staff, sound, fx } = this.game.s;
    const { prop, who } = this.target();
    if (prop && !prop.def?.fixture) {
      hands.release();
      fx.poof(prop.body.pos, Math.max(0.12, prop.model.radius * 0.8));
      sound.play('pop', { at: prop.body.pos, gain: 0.5, rate: 0.7 });
      props.remove(prop);
    } else if (who) {
      hands.release();
      fx.poof(who.doll.com, 0.8);
      sound.play('pop', { at: who.chest.pos, gain: 0.6, rate: 0.5 });
      staff.remove(who);
    } else sound.ui('deny');
  }

  /** Stops or releases every object and person at once. */
  freezeAll(on: boolean): void {
    const { props, staff, hands } = this.game.s;
    hands.release();
    for (const p of props.list) {
      if (!p.def || p.def.fixture || p.hung) continue;
      if (p.frozen !== on) props.freeze(p, on);
    }
    for (const c of staff.list) c.freeze(on);
  }

  dispose(): void {
    const { hands, props } = this.game.s;
    hands.creative = false;
    props.unbreakable = false;
  }
}

const _v = new Vector3();
