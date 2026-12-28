import { OCCASION_INFO } from '../clothes/occasions.ts';
import { type Person } from '../stylist/person.ts';
import type { Occasion, Settings, WearLog, Weather } from '../types.ts';

export interface OutfitContext extends Weather {
  occ: Occasion;
  now: number;
  at?: number;
  warm?: number;
  likes?: Record<string, number>;
  log?: WearLog[];
  packed?: Set<string> | null;
  light?: boolean;
  again?: Set<string>;
  dryer?: boolean;
  dries?: Settings['dries'];
  person?: Person;
}

export const getNeededInsulation = (temp: number, warm = 0) =>
  Math.max(0.3, Math.min(2.2, 1.62 - temp * 0.056 + warm));

export const getWantedStyle = (context: OutfitContext) =>
  OCCASION_INFO[context.occ] ?? OCCASION_INFO.casual;
