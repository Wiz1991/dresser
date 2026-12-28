import { getStatusAfterWearing } from '../../../../domain/clothes/cloth.ts';
import type { TripDay } from '../../../../domain/planning/packing.ts';
import { isOnTrip, isTripOver } from '../../../../domain/planning/trip-rules.ts';
import { planTripOutfits } from '../../../../domain/planning/trips.ts';
import { DAY, daysBetween } from '../../../../domain/time.ts';
import type { Item, State, Trip } from '../../../../domain/types.ts';
import type { useApp } from '../../lib/store.tsx';
import { formatFullDate } from '../../lib/words.ts';

type Act = ReturnType<typeof useApp>['submitChange'];

/** The trip somebody is on right now. */
export const findCurrentTrip = (state: State): Trip | null =>
  state.trips.find(trip => isOnTrip(trip, state.now)) ?? null;

/** What the trip has for today. Null at home, also while the packed suitcase still waits there. */
export function findTripDay(state: State): TripDay | null {
  const trip = findCurrentTrip(state);
  const today = trip && daysBetween(trip.from, state.now);
  return trip ? (planTripOutfits(state, trip).days.find(({ d }) => d === today) ?? null) : null;
}

/** "Until Thu 7 Jan" */
export function describeTripEnd(trip: Trip, now: number) {
  const lastDay = formatFullDate(trip.from + (trip.days - 1) * DAY);
  return isTripOver(trip, now) ? `Ended ${lastDay}` : `Until ${lastDay}`;
}

export const getTripUrl = (trip: Trip) => `/api/trips/${encodeURIComponent(trip.id)}`;

/** What was packed counts as worn and goes where it belongs. */
export function finishTrip(act: Act, trip: Trip, packed: Item[]) {
  const hasLaundry = packed.some(item => getStatusAfterWearing(item) === 'laundry');
  return act(
    'PATCH',
    getTripUrl(trip),
    { state: 'done' },
    hasLaundry ? 'In laundry' : 'Trip finished',
  );
}
