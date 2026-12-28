// What has to be washed for plans and trips, and by when.
import { DAY } from '../time.ts';
import type { Item, State } from '../types.ts';
import { getAvailabilityAt, getUpcomingOutfits, getUsedItems } from './timeline.ts';
import { planTripOutfits } from './trips.ts';

export interface WashTask {
  items: Item[];
  by: number;
  title: string;
  at: number;
  link: string;
  must: boolean;
}
type Reason = Omit<WashTask, 'items' | 'by'>;

/** What is still to be worn before that joins once it has been worn. */
function taskFor(state: State, id: string, need: Item[], reason: Reason): WashTask | null {
  const used = getUsedItems(state, reason.at, id);
  const getAvailability = getAvailabilityAt(state, reason.at, id);
  const items = need.filter(item => (used.get(item.id)?.end ?? 0) <= state.now);
  const deadline = Math.min(...items.map(item => getAvailability(item).by ?? Infinity));
  return deadline < Infinity ? { ...reason, items, by: deadline } : null;
}

/** Everything that has to be washed for something coming up, earliest deadline first. */
export function getWashTasks(
  state: State,
  days = 10,
  planned = getUpcomingOutfits(state, days),
): WashTask[] {
  const forPlans = planned.map(({ plan, answer }) =>
    answer.wash
      ? taskFor(state, plan.id, answer.wash.need, {
          title: plan.title,
          at: plan.at,
          link: '#plan',
          must: !answer.ready.length || !!plan.ids?.length,
        })
      : null,
  );
  const until = state.now + (days + 4) * DAY;
  const forTrips = state.trips
    .filter(
      trip => (trip.state ?? 'planned') === 'planned' && trip.from > state.now && trip.from < until,
    )
    .map(trip => {
      const { wash, by: deadline } = planTripOutfits(state, trip);
      return deadline
        ? taskFor(
            state,
            trip.id,
            wash.map(({ i }) => i),
            { title: trip.place, at: trip.from, link: `#trip-${trip.id}`, must: true },
          )
        : null;
    });
  return [...forPlans, ...forTrips]
    .filter(task => task !== null)
    .sort((one, other) => one.by - other.by);
}
