// What can be worn on one day of a trip, after what the days before it wore.
import { getSlot } from '../clothes/kinds.ts';
import type { Availability } from '../laundry/availability.ts';
import { buildOutfits } from '../outfits/build-outfits.ts';
import type { Lock } from '../outfits/candidates.ts';
import type { OutfitContext } from '../outfits/context.ts';
import type { Scored } from '../outfits/outfit.ts';
import { suitsStyle } from '../outfits/style-match.ts';
import { DAY } from '../time.ts';
import type { Item, Slot } from '../types.ts';
import type { Suitcase } from './packing.ts';
import { getSkyOnDay, getSweatLevel, getWearCost, getWearDays, isOnSkin } from './trip-rules.ts';
import { getOutfitContext } from './weather.ts';

/** How many ordinary days are left in a piece. */
export const getWearsLeft = ({ usedUp }: Suitcase, item: Item) =>
  getWearDays(item) - (usedUp.get(item.id) ?? 0);
export const isWet = ({ dryFrom }: Suitcase, item: Item, day: number) =>
  (dryFrom.get(item.id) ?? 0) > day;
export const isFresh = (suitcase: Suitcase, item: Item, day: number) =>
  !isWet(suitcase, item, day) &&
  getWearsLeft(suitcase, item) >=
    (isOnSkin(item) ? getWearCost(item, getSweatLevel(suitcase.trip, day)) : 1);

export function getTripDayContext(
  { state, trip, days, packed }: Suitcase,
  day: number,
): OutfitContext {
  // rain or not, and how warm, on that day where the forecast knows
  const weather = getSkyOnDay(trip, day) ?? { temp: trip.temp ?? 15, rain: !!trip.rain };
  return {
    ...getOutfitContext(state, trip.acts[day] ?? 'casual', trip.from + day * DAY, weather),
    // the same clothes twice only when there is a reason
    log: days.flatMap(({ at, outfit, occ: occasion }) =>
      outfit ? [{ id: '', at, ids: outfit.ids, occ: occasion }] : [],
    ),
    packed: packed.size ? packed : null,
    light: trip.how?.bag === 'hand',
  };
}

type Test = (item: Item, availability: Availability) => boolean;
/** The best outfit there is: clean things first, then what is washed before the trip, and only when a kind has run out something that was worn already. */
export function getBestOutfit(
  suitcase: Suitcase,
  day: number,
  context: OutfitContext,
  lock?: Lock,
): Scored | null {
  const { items, avail: availability, usedBefore } = suitcase;
  const getBest = (test: Test): Scored | null =>
    buildOutfits(items, context, {
      n: 1,
      lock,
      usable: item => test(item, availability.get(item.id)!),
    })[0] ?? null;

  const isThere: Test = (_, { k }) => k !== 'no';
  const isFreshThen = (item: Item) => isFresh(suitcase, item, day);
  const tests: Test[] = [
    (item, at) => isThere(item, at) && !usedBefore.has(item.id) && isFreshThen(item),
  ];
  if (usedBefore.size) {
    tests.push(
      (item, at) => isThere(item, at) && isFreshThen(item),
      (item, at) =>
        (isThere(item, at) || (usedBefore.has(item.id) && !!at.from)) && isFreshThen(item),
    );
  }
  tests.push(leastWorn(suitcase, day, context), isThere); // better unwashed than without trousers
  for (const test of tests) {
    const best = getBest(test);
    if (best) {
      return best;
    }
  }
  return null;
}
/** Fresh pieces, and of the kinds that have none left the ones worn on the fewest days. */
function leastWorn(suitcase: Suitcase, day: number, context: OutfitContext): Test {
  const { items, avail: availability, worn } = suitcase;
  const isThere = (item: Item) =>
    availability.get(item.id)!.k !== 'no' && !isWet(suitcase, item, day);
  const getWears = (item: Item) => worn[item.id] ?? 0;
  const possible = items.filter(item => isThere(item) && suitsStyle(item, context.occ));
  const hasFresh = new Set(possible.filter(item => isFresh(suitcase, item, day)).map(getSlot));
  const fewest = new Map<Slot, number>();
  for (const item of possible) {
    fewest.set(getSlot(item), Math.min(fewest.get(getSlot(item)) ?? Infinity, getWears(item)));
  }
  return item =>
    isThere(item) &&
    (isFresh(suitcase, item, day) ||
      (!hasFresh.has(getSlot(item)) && getWears(item) <= fewest.get(getSlot(item))!));
}
