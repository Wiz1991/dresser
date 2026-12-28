// The suitcase of a trip, after everything that comes before it.
import type { State, Trip } from '../types.ts';
import { calculatePacking, getCachedPacking, getPacking, type Packing } from './packing.ts';
import type { Fix } from './repair-trip.ts';
import { getUsedItems } from './timeline.ts';

export const planTripOutfits = (state: State, trip: Trip): Packing =>
  getCachedPacking(state, trip) ?? getPacking(state, trip, getUsedItems(state, trip.from, trip.id));

/** The outfits somebody chose for a trip (`swaps`), put right where they break a rule, with a list of what was changed. */
export function repairTripOutfits(
  state: State,
  trip: Trip,
): { k: Packing; fixes: Fix[]; swaps: Record<number, string[]> } {
  const fixes: Fix[] = [];
  const packing = calculatePacking(state, trip, getUsedItems(state, trip.from, trip.id), fixes);
  return {
    k: packing,
    fixes,
    swaps: Object.fromEntries(
      packing.days.flatMap(({ d, outfit }) => (outfit ? [[d, outfit.ids]] : [])),
    ),
  };
}
