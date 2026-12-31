/** Physical surface kinds. One table drives friction, bounce, sound and effects. */
export type Surface =
  | 'concrete'
  | 'metal'
  | 'wood'
  | 'glass'
  | 'ceramic'
  | 'plastic'
  | 'cardboard'
  | 'rubber'
  | 'flesh'
  | 'drywall'
  | 'electronics';

export interface SurfaceDef {
  friction: number;
  restitution: number;
  /** 0 = pillow, 1 = anvil. Scales damage dealt to whatever it hits. */
  hardness: number;
}

export const SURFACES: Record<Surface, SurfaceDef> = {
  concrete: { friction: 0.85, restitution: 0.05, hardness: 1 },
  metal: { friction: 0.55, restitution: 0.16, hardness: 1 },
  wood: { friction: 0.62, restitution: 0.18, hardness: 0.75 },
  glass: { friction: 0.42, restitution: 0.12, hardness: 0.7 },
  ceramic: { friction: 0.5, restitution: 0.12, hardness: 0.75 },
  plastic: { friction: 0.5, restitution: 0.28, hardness: 0.45 },
  cardboard: { friction: 0.65, restitution: 0.06, hardness: 0.22 },
  rubber: { friction: 0.95, restitution: 0.62, hardness: 0.25 },
  flesh: { friction: 0.78, restitution: 0.04, hardness: 0.3 },
  drywall: { friction: 0.7, restitution: 0.04, hardness: 0.5 },
  electronics: { friction: 0.5, restitution: 0.14, hardness: 0.6 },
};
