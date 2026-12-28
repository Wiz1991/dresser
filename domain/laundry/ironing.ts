import type { GarmentType, Item } from '../types.ts';
import { getCareRules } from './care.ts';
import { isDenim } from './cloths.ts';

const PRESSED: GarmentType[] = [
  'shirt',
  'chinos',
  'trousers',
  'skirt',
  'dress',
  'jumpsuit',
  'overshirt',
];

export function getIronHeat(items: Item[]): { heat: 0 | 1 | 2; items: Item[] }[] {
  const pressed = items.filter(item => PRESSED.includes(item.type) && !isDenim(item));

  return ([2, 1, 0] as const)
    .map(heat => ({ heat, items: pressed.filter(item => getCareRules(item).iron === heat) }))
    .filter(group => group.items.length);
}

export const IRON = { 0: 'Do not iron', 1: 'Cool · 110°', 2: 'Medium · 150°' } as const;
