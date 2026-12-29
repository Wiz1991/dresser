import { getSlot } from '../../../../domain/clothes/kinds.ts';
import type { Item, Slot } from '../../../../domain/types.ts';

const PLACES = {
  upper: ['top', 'mid', 'full', 'base'],
  bottom: ['bottom', 'full', 'base'],
  shoes: ['shoes'],
} satisfies Record<string, Slot[]>;

export type FirstPlace = keyof typeof PLACES;

export function findFirst(items: Item[], place: FirstPlace): Item | undefined {
  const slots: Slot[] = PLACES[place];
  return items.find(item => slots.includes(getSlot(item)));
}

export const canMakeOutfit = (items: Item[]) =>
  !!findFirst(items, 'upper') && !!findFirst(items, 'bottom');

export function describeNextPiece(items: Item[]) {
  if (findFirst(items, 'upper')) {
    return { title: 'Now add trousers or a skirt', line: 'Then your first outfit is ready.' };
  }

  if (findFirst(items, 'bottom')) {
    return { title: 'Now add a top', line: 'Then your first outfit is ready.' };
  }

  return {
    title: 'Add what you’re wearing now',
    line: 'A top and trousers are enough for your first outfit.',
  };
}
