import type { ChallengeDef } from '../Challenge.ts';
import { deny } from './deny.ts';
import { juggle } from './juggle.ts';
import { lineup } from './lineup.ts';
import { stack } from './stack.ts';
import { strike } from './strike.ts';
import { tidy } from './tidy.ts';
import { travel } from './travel.ts';
import { writeoff } from './writeoff.ts';

export const CHALLENGES: readonly ChallengeDef[] = [strike, writeoff, tidy, travel, stack, deny, juggle, lineup];
