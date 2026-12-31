import type { BuildParams } from '../ragdoll/BodyPlan.ts';
import type { Temperament } from '../ragdoll/Brain.ts';

export type HairStyle = 'short' | 'quiff' | 'bun' | 'bob' | 'ring' | 'mop' | 'bald' | 'spiky';
export type TopStyle = 'shirt' | 'suit' | 'blazer' | 'vest' | 'hoodie' | 'stripes' | 'coverall' | 'dummy';
export type HatStyle = 'beret' | 'beanie' | 'hardhat';

export interface Look {
  id: string;
  name: string;
  role: string;
  blurb: string;
  build: BuildParams;
  temperament: Temperament;
  wander: boolean;
  skin: string;
  hair: { style: HairStyle; color: string };
  brows: string;
  eye: string;
  facial?: 'mustache' | 'beard';
  lips?: string;
  glasses?: 'round' | 'shades';
  hat?: { style: HatStyle; color: string };
  top: { style: TopStyle; color: string; accent: string; print?: string };
  shortSleeves?: boolean;
  bust?: number;
  tie?: string;
  pants: string;
  belt?: string;
  shoes: string;
  soles: string;
  /** Voice: base pitch in Hz and how gravelly it is. Null = never speaks. */
  voice: { pitch: number; rasp: number; formant: number } | null;
}

/**
 * The staff. All volunteers, all insured, none of them read the form.
 */
export const LOOKS: Look[] = [
  {
    id: 'gary',
    name: 'Gary',
    role: 'Accounting',
    blurb: 'Eleven years without a sick day. Until now.',
    build: { height: 1.76, mass: 84, bulk: 1.06, belly: 0.45, head: 1.16, shoulders: 0.98 },
    temperament: 'nervous',
    wander: true,
    skin: '#e3a27c',
    hair: { style: 'ring', color: '#4a3426' },
    brows: '#3d2a1e',
    eye: '#5b7a8c',
    facial: 'mustache',
    glasses: 'round',
    top: { style: 'shirt', color: '#dfe6ec', accent: '#a9b7c4' },
    tie: '#a2312b',
    pants: '#4b4439',
    belt: '#2a1c14',
    shoes: '#4a2c1a',
    soles: '#1a120c',
    voice: { pitch: 128, rasp: 0.25, formant: 1 },
  },
  {
    id: 'brenda',
    name: 'Brenda',
    role: 'Human Resources',
    blurb: 'Has a form for this. Has a form for the form.',
    build: { height: 1.68, mass: 64, bulk: 0.9, belly: 0.1, head: 1.16, shoulders: 0.88 },
    temperament: 'cocky',
    wander: true,
    skin: '#c98d66',
    hair: { style: 'bun', color: '#6b2f1c' },
    brows: '#4c2114',
    eye: '#4f7a45',
    lips: '#b03a3c',
    glasses: 'round',
    top: { style: 'blazer', color: '#7b2f4a', accent: '#f0e7dc' },
    bust: 0.55,
    pants: '#2c2a33',
    shoes: '#201c22',
    soles: '#0e0d10',
    voice: { pitch: 216, rasp: 0.08, formant: 1.18 },
  },
  {
    id: 'chad',
    name: 'Chad',
    role: 'Growth & Synergy',
    blurb: 'Would like to circle back on your anger.',
    build: { height: 1.86, mass: 88, bulk: 1.08, belly: 0, head: 1.08, shoulders: 1.12 },
    temperament: 'cocky',
    wander: true,
    skin: '#d99a6c',
    hair: { style: 'quiff', color: '#c9a14e' },
    brows: '#9a7430',
    eye: '#3f86b0',
    glasses: 'shades',
    top: { style: 'vest', color: '#2f4d6b', accent: '#c9dcec' },
    pants: '#b79f7a',
    belt: '#5a3a22',
    shoes: '#e9e6df',
    soles: '#c8543a',
    voice: { pitch: 118, rasp: 0.12, formant: 0.96 },
  },
  {
    id: 'kyle',
    name: 'Kyle',
    role: 'Unpaid Intern',
    blurb: 'Doing this for the exposure.',
    build: { height: 1.71, mass: 58, bulk: 0.84, belly: 0, head: 1.2, shoulders: 0.9 },
    temperament: 'nervous',
    wander: true,
    skin: '#f0bd98',
    hair: { style: 'mop', color: '#a4501f' },
    brows: '#843f18',
    eye: '#6b5a3a',
    top: { style: 'hoodie', color: '#5f8f4e', accent: '#e8e2d2', print: 'INTERN' },
    pants: '#3d5270',
    shoes: '#b8322c',
    soles: '#efeae0',
    voice: { pitch: 172, rasp: 0.18, formant: 1.1 },
  },
  {
    id: 'sterling',
    name: 'Mr. Sterling',
    role: 'Regional Director',
    blurb: 'Your bonus was a pizza. He ate the pizza.',
    build: { height: 1.8, mass: 118, bulk: 1.24, belly: 1, head: 1.14, shoulders: 1.02 },
    temperament: 'calm',
    wander: false,
    skin: '#d98d74',
    hair: { style: 'ring', color: '#c9c6c0' },
    brows: '#a9a49c',
    eye: '#55616b',
    facial: 'beard',
    top: { style: 'suit', color: '#2e3036', accent: '#efece4' },
    tie: '#c98f1f',
    pants: '#2b2d33',
    belt: '#14100e',
    shoes: '#17120f',
    soles: '#080706',
    voice: { pitch: 92, rasp: 0.4, formant: 0.9 },
  },
  {
    id: 'marcel',
    name: 'Marcel',
    role: 'Corporate Mime',
    blurb: 'Has opinions. Will not be sharing them.',
    build: { height: 1.78, mass: 66, bulk: 0.88, belly: 0, head: 1.12, shoulders: 0.94 },
    temperament: 'nervous',
    wander: true,
    skin: '#f4efe8',
    hair: { style: 'short', color: '#17151a' },
    brows: '#0f0e10',
    eye: '#2b2a30',
    lips: '#a51f24',
    hat: { style: 'beret', color: '#8e1f24' },
    top: { style: 'stripes', color: '#efebe3', accent: '#1d1b20' },
    pants: '#1c1a1f',
    shoes: '#141216',
    soles: '#050505',
    voice: null,
  },
  {
    id: 'dolores',
    name: 'Dolores',
    role: 'Facilities',
    blurb: 'Will be cleaning this up herself. Remember that.',
    build: { height: 1.65, mass: 78, bulk: 1.08, belly: 0.55, head: 1.18, shoulders: 0.94 },
    temperament: 'calm',
    wander: true,
    skin: '#8d5a3c',
    hair: { style: 'bob', color: '#241a18' },
    brows: '#1c1312',
    eye: '#3a2618',
    hat: { style: 'hardhat', color: '#e8b01e' },
    bust: 0.6,
    top: { style: 'coverall', color: '#c8622b', accent: '#e9e4c8' },
    pants: '#c8622b',
    belt: '#3a2c20',
    shoes: '#5b4327',
    soles: '#1d1610',
    voice: { pitch: 190, rasp: 0.3, formant: 1.08 },
  },
  {
    id: 'dummy',
    name: 'Unit 7',
    role: 'Crash Test Dummy',
    blurb: 'Feels nothing. Judges everything.',
    build: { height: 1.78, mass: 78, bulk: 1, belly: 0, head: 1.1, shoulders: 1 },
    temperament: 'dummy',
    wander: false,
    skin: '#e2b331',
    hair: { style: 'bald', color: '#000000' },
    brows: '#1b1a18',
    eye: '#111111',
    top: { style: 'dummy', color: '#e2b331', accent: '#1b1a18' },
    pants: '#e2b331',
    shoes: '#1b1a18',
    soles: '#0c0b0b',
    voice: { pitch: 150, rasp: 0.9, formant: 0.8 },
  },
];

export const lookById = (id: string): Look => LOOKS.find((l) => l.id === id) ?? LOOKS[0]!;
