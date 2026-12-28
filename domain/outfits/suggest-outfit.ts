// What to wear now, and whether a wash would make it better.
import { getSlot } from '../clothes/kinds.ts';
import { type Availability, checkAvailability } from '../laundry/availability.ts';
import type { Item, Slot } from '../types.ts';
import { buildOutfits } from './build-outfits.ts';
import type { OutfitOptions } from './candidates.ts';
import type { OutfitContext } from './context.ts';
import { getPieces, type Scored } from './outfit.ts';
import { isDressedFor, suitsStyle } from './style-match.ts';

export interface WashNeed {
  need: Item[];
  by: number;
  outfit: Scored;
  gain: number;
}
export interface OutfitSuggestion {
  ready: Scored[];
  wash: WashNeed | null;
  soonest: number | null;
  missing: Slot[];
}
/** The value of a wash when nothing at all is ready. */
export const GAIN_FROM_NOTHING = 9;
const WORTH_A_WASH = 0.3;

/** The answer for one occasion: what to wear from what is ready, and whether a wash would make it clearly better or possible at all. */
export function suggestOutfit(
  items: Item[],
  context: OutfitContext,
  options: OutfitOptions = {},
): OutfitSuggestion {
  const { now } = context;
  const at = context.at ?? now;
  const dryer = { dryer: !!context.dryer, dries: context.dries };
  const known = new Map(
    items.map(item => [item.id, options.avail?.(item) ?? checkAvailability(item, at, now, dryer)]),
  );
  const getAvailability = (item: Item) => known.get(item.id)!;
  const getBest = (usable: (item: Item) => boolean): Scored | undefined =>
    buildOutfits(items, context, { ...options, n: 1, usable })[0];

  const ready = buildOutfits(items, context, {
    ...options,
    usable: item => getAvailability(item).k === 'yes',
  });
  const canWash = items.some(item => getAvailability(item).k === 'wash');
  const withWash = canWash ? getBest(item => getAvailability(item).k !== 'no') : ready[0];
  let soonest: number | null = null;
  if (!ready[0] && !withWash) {
    const later = getBest(item => getAvailability(item).k !== 'no' || !!getAvailability(item).from);
    soonest = later
      ? Math.max(...getPieces(later.o).map(item => getAvailability(item).from ?? now))
      : null;
  }
  return {
    ready,
    wash: withWash ? washNeed(withWash, ready[0], getAvailability) : null,
    soonest,
    missing: missingSlots(items, context),
  };
}
function washNeed(
  outfit: Scored,
  ready: Scored | undefined,
  getAvailability: (item: Item) => Availability,
): WashNeed | null {
  const need = getPieces(outfit.o).filter(item => getAvailability(item).k === 'wash');
  const gain = ready ? outfit.score - ready.score : GAIN_FROM_NOTHING;
  if (!need.length || gain <= WORTH_A_WASH) {
    return null;
  }
  return { need, by: Math.min(...need.map(item => getAvailability(item).by!)), outfit, gain };
}
/** Slots with nothing at all for this occasion, clean or not. */
function missingSlots(items: Item[], context: OutfitContext): Slot[] {
  const own = new Set(
    items
      .filter(
        item =>
          suitsStyle(item, context.occ) &&
          getSlot(item) !== 'extra' &&
          isDressedFor(item, context.occ, 2),
      )
      .map(getSlot),
  );
  return (['top', 'bottom', 'shoes'] as Slot[]).filter(
    place => !own.has(place) && !(own.has('full') && place !== 'shoes'),
  );
}
