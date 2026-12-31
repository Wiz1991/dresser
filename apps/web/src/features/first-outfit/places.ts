import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import type { Item, Slot, State } from '@komoda/domain/types.ts';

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
  upper: { title: 'Start with a top', line: 'Lay it flat or hang it up, then take a photo.' },
  bottom: {
    title: 'Now trousers or a skirt',
    line: 'Lay them flat or hang them up, then take a photo.',
  },
  shoes: { title: 'Now shoes', line: 'The last item. You can skip it.' },
};

export function describePlace(place: FirstPlace, filled: Filled<NewPiece>) {
  const { title, line } = ASKING[place];

  if (place !== 'upper') {
    return { title, line };
  }

  const later = [!filled.bottom && 'trousers', !filled.shoes && 'shoes'].filter(Boolean);
  if (!later.length) {
    return { title, line };
  }

  const names = later.join(' and ');

  return { title, line: `${line} ${names[0].toUpperCase()}${names.slice(1)} come next.` };
}
