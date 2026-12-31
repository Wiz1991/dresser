import { getMachineSteps } from '@komoda/domain/laundry/wash-words.ts';
import type { Wash } from '@komoda/domain/laundry/washes.ts';
import type { Item, Machine } from '@komoda/domain/types.ts';
import { DRIES, MACHINE } from '../fakes/machine.ts';
import { anItem } from './wardrobe.ts';

export const DARK = '#20242c';
export const WHITE = '#ffffff';

export const getMade = (fibre: string | null): Item['comp'] =>
  fibre === null ? [] : [{ fibre, pct: 100 }];

export const inBasket = (details: Partial<Item> = {}): Item =>
  anItem({
    name: details.type ?? 'tee',
    colour: '',
    hex: DARK,
    status: 'basket',
    wears: 1,
    total: 9,
    ...details,
  });

export const several = (count: number, make: () => Item): Item[] =>
  Array.from({ length: count }, make);

export const machineWithout = (name: string): Machine => ({
  ...MACHINE,
  programmes: MACHINE.programmes.filter(programme => programme.name !== name),
});

export const WITH_DRYER = { dryer: true, dries: DRIES };

export const getSetting = (wash: Wash) => getMachineSteps(wash).slice(0, 3).join(', ');

export const namedSettings = (washes: Wash[]) =>
  washes.map(wash => `${wash.name}: ${getSetting(wash)}`);

export const getIds = (items: Item[]) => items.map(item => item.id);
