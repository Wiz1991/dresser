import { getSlot } from '../../../../domain/clothes/kinds.ts';
import type { OutfitContext } from '../../../../domain/outfits/context.ts';
import { getOutfitIds, type Outfit } from '../../../../domain/outfits/outfit.ts';
import { scoreOutfit } from '../../../../domain/outfits/score.ts';
import { suggestOutfit } from '../../../../domain/outfits/suggest-outfit.ts';
import type { Item, Slot } from '../../../../domain/types.ts';

export type RowName = 'outer' | 'mid' | 'top' | 'bottom' | 'shoes' | 'extra';

export interface Row {
  name: RowName;
  title: string;
  places: Slot[];
  isOptional: boolean;
}

export const ROWS: Row[] = [
  { name: 'outer', title: 'Coat', places: ['outer'], isOptional: true },
  { name: 'mid', title: 'Knitwear', places: ['mid'], isOptional: true },
  { name: 'top', title: 'Top', places: ['top', 'full'], isOptional: true },
  { name: 'bottom', title: 'Trousers', places: ['bottom'], isOptional: false },
  { name: 'shoes', title: 'Shoes', places: ['shoes'], isOptional: true },
  { name: 'extra', title: 'Accessory', places: ['extra'], isOptional: true },
];

export type Chosen = Partial<Record<RowName, Item>>;

const isIn = (row: Row, item: Item) => row.places.includes(getSlot(item));

export function listRowItems(row: Row, items: Item[], context: OutfitContext): Item[] {
  const scores = new Map(
    items
      .filter(item => isIn(row, item) && !item.home)
      .map(item => [item, scoreOutfit({ [getSlot(item)]: item }, context)]),
  );

  return [...scores.keys()].sort((one, other) => scores.get(other)! - scores.get(one)!);
}

const findRow = (item: Item) => ROWS.find(row => isIn(row, item));

export const chooseFrom = (outfit: Outfit): Chosen =>
  Object.fromEntries(
    Object.values(outfit).flatMap(item => {
      const row = findRow(item);
      return row ? [[row.name, item]] : [];
    }),
  );

export const isDressed = ({ top }: Chosen) => !!top && getSlot(top) === 'full';

export const listChosen = (chosen: Chosen): Item[] =>
  ROWS.filter(({ name }) => name !== 'bottom' || !isDressed(chosen)).flatMap(
    ({ name }) => chosen[name] ?? [],
  );

export const isWhole = (chosen: Chosen) =>
  isDressed(chosen) || (!!chosen.bottom && !!(chosen.mid ?? chosen.top));

function lockRows(chosen: Chosen, locked: RowName[]) {
  const lock: Partial<Record<Slot, Item | null>> = {};

  for (const row of ROWS.filter(({ name }) => locked.includes(name))) {
    const item = chosen[row.name];

    if (item) {
      lock[getSlot(item)] = item;
    } else {
      for (const place of row.places) {
        lock[place] = null;
      }
    }
  }

  return lock;
}

interface ShuffleOptions {
  items: Item[];
  context: OutfitContext;
  chosen: Chosen;
  locked: RowName[];
  random?: () => number;
}

const OUTFITS_ASKED = 24;

export function shuffleRows({
  items,
  context,
  chosen,
  locked,
  random = Math.random,
}: ShuffleOptions): Chosen | null {
  const originals = new Map(items.map(item => [item.id, item]));
  const asClean = items.map((item): Item => ({ ...item, status: 'ready' }));

  const { ready } = suggestOutfit(asClean, context, {
    n: OUTFITS_ASKED,
    lock: lockRows(chosen, locked),
  });

  const now = listChosen(chosen)
    .map(({ id }) => id)
    .sort()
    .join();

  const others = ready.filter(({ o: outfit }) => getOutfitIds(outfit).sort().join() !== now);
  const next = others[Math.floor(random() * others.length)];
  if (!next) {
    return null;
  }

  const picked = chooseFrom(next.o);

  return Object.fromEntries(
    Object.entries(picked).map(([name, item]) => [name, originals.get(item.id)!]),
  );
}
