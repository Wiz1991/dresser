// Which styles a piece can be part of.
import { isPatterned } from '../clothes/cloth.ts';
import { getDressiness, getSlot, isShoe } from '../clothes/kinds.ts';
import { OCCASION_INFO, OCCASIONS } from '../clothes/occasions.ts';
import type { GarmentType, Item, Occasion } from '../types.ts';

/** For sport: sports clothes, and what people wear to it anyway. Never jeans. */
const SPORTY = new Set<GarmentType>([
  'tee',
  'hoodie',
  'sweats',
  'leggings',
  'shorts',
  'shell',
  'gilet',
  'sneaker',
  'swimwear',
  'cap',
  'beanie',
  'gloves',
]);
/** Kinds of clothes that a style does without. Everything else is weighed by how dressy it is. */
const LEFT_OUT: Record<Exclude<Occasion, 'sporty'>, Set<GarmentType>> = {
  casual: new Set(['heel']),
  smartcasual: new Set(['hoodie', 'sweats', 'leggings', 'cap', 'sandal']),
  smart: new Set(['hoodie', 'sweats', 'leggings', 'shorts', 'cap', 'sandal', 'gilet']),
  street: new Set([
    'polo',
    'roll',
    'cardigan',
    'blazer',
    'chinos',
    'dress',
    'jumpsuit',
    'loafer',
    'heel',
    'sandal',
  ]),
};
/** The styles one piece can be part of: what was chosen for it, else what its kind allows. */
export function suitsStyle(item: Item, style: Occasion): boolean {
  if (item.home) {
    return false;
  }
  if (item.styles?.length) {
    const goesWithAll = getSlot(item) === 'extra' || (getSlot(item) === 'outer' && !!item.rain);
    return item.styles.includes(style) || goesWithAll;
  }
  if (style === 'sporty') {
    return !!item.sport || SPORTY.has(item.type);
  }
  const isPlainShirt = item.type === 'shirt' && !isPatterned(item);
  return (
    (!item.sport || isShoe(item)) &&
    !LEFT_OUT[style]?.has(item.type) &&
    !(style === 'street' && isPlainShirt)
  );
}
/** Dressy enough for a style and not too dressy, or chosen for it. */
export const isDressedFor = (item: Item, style: Occasion, tolerance: number) =>
  getSlot(item) === 'extra' ||
  !!item.styles?.includes(style) ||
  Math.abs(getDressiness(item) - (OCCASION_INFO[style] ?? OCCASION_INFO.casual).f) <= tolerance;

export const getStyles = (item: Item) =>
  OCCASIONS.filter(style => suitsStyle(item, style) && isDressedFor(item, style, 1.3));
