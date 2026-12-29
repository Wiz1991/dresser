import { getSlot } from '../../../../domain/clothes/kinds.ts';
import type { Item, Slot, State } from '../../../../domain/types.ts';

const SLOTS_OF = {
  upper: ['top', 'mid', 'full', 'base'],
  bottom: ['bottom', 'full', 'base'],
  shoes: ['shoes'],
} satisfies Record<string, Slot[]>;

export type FirstPlace = keyof typeof SLOTS_OF;
export const PLACES = Object.keys(SLOTS_OF) as FirstPlace[];

type Kind = Pick<Item, 'type'>;

const fits = (item: Kind, place: FirstPlace) => (SLOTS_OF[place] as Slot[]).includes(getSlot(item));

export const findFirst = <T extends Kind>(items: T[], place: FirstPlace): T | undefined =>
  items.find(item => fits(item, place));

export const canMakeOutfit = (items: Kind[]) =>
  !!findFirst(items, 'upper') && !!findFirst(items, 'bottom');

export const isStarting = ({ items, day }: Pick<State, 'items' | 'day'>) =>
  !canMakeOutfit(items) && !day.length;

export const listFirstOutfit = (items: Item[]) => [
  ...new Set(PLACES.flatMap(place => findFirst(items, place) ?? [])),
];

export interface NewPiece {
  id: string;
  type?: Item['type'];
}

export type Filled<T> = Partial<Record<FirstPlace, Item | T>>;

export function fillPlaces<T extends NewPiece>(items: Item[], pieces: T[]): Filled<T> {
  const known = pieces.filter((piece): piece is T & Kind => !!piece.type);
  const unknown = pieces.filter(piece => !piece.type);

  return Object.fromEntries(
    PLACES.map(place => {
      const found = findFirst(items, place) ?? findFirst(known, place);
      return [place, found ?? unknown.shift()];
    }),
  );
}

export const findNextPlace = (filled: Filled<NewPiece>) => PLACES.find(place => !filled[place]);

export const ASKING: Record<FirstPlace, { title: string; line: string }> = {
  upper: {
    title: 'Start with a top',
    line: 'Lay it flat and take a photo. With trousers it makes your first outfit.',
  },
  bottom: { title: 'Now trousers or a skirt', line: 'One photo, laid flat.' },
  shoes: { title: 'Now shoes', line: 'The last piece. You can also leave them out.' },
};
