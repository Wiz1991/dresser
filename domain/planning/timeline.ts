import { checkAvailability } from '../laundry/availability.ts';
import { getRestingOutfits } from '../outfits/outfit.ts';
import { addDays, DAY, HOUR } from '../time.ts';
import type { Item, State } from '../types.ts';
import { planOutfit } from './plan-outfit.ts';
import {
  countTripsBefore,
  getSoiledItems,
  getUsesToday,
  type Planned,
  type Timeline,
} from './planned-use.ts';

function buildTimeline(state: State, days: number): Timeline {
  const timeline: Timeline = {
    state,
    days,
    planned: [],
    uses: getUsesToday(state),
    shown: [],
    isRefused: getRestingOutfits(state),
    started: new Set((state.day ?? []).map(outing => outing.planId)),
    tripsAhead: state.trips
      .filter(
        trip =>
          trip.state !== 'done' &&
          (trip.state === 'away' || addDays(trip.from, trip.days) > state.now),
      )
      .sort((one, other) => one.from - other.from),
  };

  const plans = state.plans
    .filter(
      plan => !plan.hidden && plan.at > state.now - 3 * HOUR && plan.at < state.now + days * DAY,
    )
    .sort((one, other) => one.at - other.at);

  for (const plan of plans) {
    timeline.planned.push(planOutfit(timeline, plan));
  }

  return timeline;
}

const known = new WeakMap<State, Timeline>();

function getTimeline(state: State, days = 14): Timeline {
  let timeline = known.get(state);

  if (!timeline || timeline.days < days) {
    timeline = buildTimeline(state, Math.max(14, days));
    known.set(state, timeline);
  }

  return timeline;
}

export const getUpcomingOutfits = (state: State, days = 14): Planned[] =>
  getTimeline(state, days).planned.filter(({ plan }) => plan.at < state.now + days * DAY);

export function getUsedItems(state: State, at: number, self?: string) {
  const timeline = getTimeline(state);
  countTripsBefore(timeline, at);
  return getSoiledItems(timeline.uses, at, self);
}

export function getAvailabilityAt(state: State, at: number, self?: string) {
  const used = getUsedItems(state, at, self);

  return (item: Item) =>
    checkAvailability(item, at, state.now, state.settings, used.get(item.id)?.end);
}
