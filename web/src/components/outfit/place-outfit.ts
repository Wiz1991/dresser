import { getSlot } from '../../../../domain/clothes/kinds.ts';
import type { Item, Slot } from '../../../../domain/types.ts';

export type OutfitShape = 'wide' | 'tall';
export type Place = [left: number, top: number, width: number, height: number];

export interface PlacedItem {
  item: Item;
  place: Place;
  layer: number;
  isStanding: boolean;
}

interface Layout {
  outer?: Place;
  upper: Place[];
  bottom: Place;
  shoes: Place;
  extras: Place[];
}

type Shapes = Record<OutfitShape, Layout>;

const UNDER_COAT: Shapes = {
  wide: {
    outer: [3, 1, 45, 91],
    upper: [
      [43, 1, 40, 53],
      [66, 2, 32, 43],
    ],
    bottom: [48, 43, 33, 56],
    shoes: [80, 73, 18, 24],
    extras: [
      [85, 3, 13, 16],
      [85, 47, 13, 16],
      [1, 80, 13, 16],
    ],
  },
  tall: {
    outer: [0, 2, 53, 80],
    upper: [
      [34, 0, 60, 43],
      [58, 0, 42, 32],
    ],
    bottom: [38, 37, 49, 50],
    shoes: [43, 86, 38, 14],
    extras: [
      [4, 84, 24, 14],
      [84, 84, 16, 12],
      [84, 46, 16, 12],
    ],
  },
};

const WITHOUT_COAT: Shapes = {
  wide: {
    upper: [
      [21, 1, 50, 54],
      [54, 2, 38, 45],
    ],
    bottom: [30, 43, 34, 56],
    shoes: [69, 73, 20, 24],
    extras: [
      [77, 4, 16, 18],
      [77, 48, 16, 18],
      [6, 70, 16, 18],
    ],
  },
  tall: {
    upper: [
      [13, 0, 74, 43],
      [52, 1, 48, 34],
    ],
    bottom: [25, 37, 50, 50],
    shoes: [31, 86, 38, 14],
    extras: [
      [76, 84, 24, 14],
      [0, 84, 24, 14],
      [80, 46, 20, 13],
    ],
  },
};

const DRESSES = {
  underCoat: { wide: [45, 2, 36, 95], tall: [36, 2, 56, 83] },
  alone: { wide: [28, 1, 42, 97], tall: [16, 0, 68, 85] },
} satisfies Record<string, Record<OutfitShape, Place>>;

const LAYERS: Record<Slot, number> = {
  outer: 1,
  bottom: 2,
  full: 3,
  base: 3,
  top: 3,
  mid: 4,
  shoes: 5,
  extra: 6,
};

const isDress = (item: Item) => ['full', 'base'].includes(getSlot(item));
const listOf = (items: Item[], ...slots: Slot[]) =>
  slots.flatMap(slot => items.filter(item => getSlot(item) === slot));

const pair = (items: Item[], places: Place[], lift = 0): PlacedItem[] =>
  items.slice(0, places.length).map((item, index) => ({
    item,
    place: places[index],
    layer: LAYERS[getSlot(item)] + lift - index * 0.1,
    isStanding: getSlot(item) === 'shoes',
  }));

const SHRUNK = 0.78;

const shrink = (piece: PlacedItem): PlacedItem => {
  const [left, top, width, height] = piece.place.map(share => share * SHRUNK);
  return { ...piece, place: [left + (100 - 100 * SHRUNK) / 2, top, width, height] };
};

function placeBelow(items: Item[]): PlacedItem[] {
  const width = Math.min(25, 100 / items.length);
  const start = (100 - width * items.length) / 2;

  return items.map((item, index) => ({
    item,
    place: [start + index * width, 80, width, 20],
    layer: LAYERS[getSlot(item)],
    isStanding: getSlot(item) === 'shoes',
  }));
}

export function placeOutfit(items: Item[], shape: OutfitShape): PlacedItem[] {
  const [coat, ...moreCoats] = listOf(items, 'outer');
  const layouts = coat ? UNDER_COAT : WITHOUT_COAT;
  const { outer, upper, bottom, shoes, extras } = layouts[shape];
  const [dress] = items.filter(isDress);
  const dresses = coat ? DRESSES.underCoat : DRESSES.alone;
  const tops = listOf(items, 'mid', 'top');
  const small = [...listOf(items, 'extra'), ...listOf(items, 'shoes').slice(1), ...moreCoats];

  const placed = [
    ...(coat && outer ? pair([coat], [outer]) : []),
    ...(dress ? pair([dress], [dresses[shape]]) : []),
    ...pair(tops, dress ? upper.slice(1) : upper),
    ...pair(listOf(items, 'bottom'), [bottom]),
    ...pair(listOf(items, 'shoes'), [shoes]),
    ...pair(small, extras),
  ];

  const left = items.filter(item => !placed.some(piece => piece.item === item));
  return left.length ? [...placed.map(shrink), ...placeBelow(left)] : placed;
}
