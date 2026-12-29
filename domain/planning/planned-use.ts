import { getStatusAfterWearing } from '../clothes/cloth.ts';
import { getOutingEnd } from '../day/outings.ts';
import { type Outfit, type Scored, toWearing } from '../outfits/outfit.ts';
import type { OutfitSuggestion } from '../outfits/suggest-outfit.ts';
import { addDays, getDaysBetween, getLocalDate } from '../time.ts';
import type { Item, Outing, Plan, State, Trip } from '../types.ts';
import { getPacking } from './packing.ts';

export interface Planned {
  plan: Plan;
  answer: OutfitSuggestion;
  pick: Scored | null;
  reserve: string[];
  gave?: { item: Item; to: Plan };
  clash?: { item: Item; with: Use };
  same?: Plan;
  away?: { trip: Trip; day: number };
}

export interface Use {
  id: string;
  title: string;
  at: number;
  end: number;
  ids: string[];
}

export interface Timeline {
  state: State;
  days: number;
  planned: Planned[];
  uses: Use[];
  shown: { item: Item; plan: Plan }[];
  isRefused: (outfit: Outfit) => boolean;
  started: Set<string | undefined>;
  tripsAhead: Trip[];
}

export const toLaundry = (items: Item[]) =>
  items.filter(item => getStatusAfterWearing(item) === 'laundry').map(item => item.id);

export function getUsesToday(state: State): Use[] {
  const { wearing } = state;
  const outings: Pick<Outing, 'id' | 'planId' | 'at' | 'end' | 'ids' | 'did' | 'home'>[] = [
    ...(state.day ?? []),
  ];

  if (wearing && !toWearing(state.day ?? [])) {
    const { planId, since, ids } = wearing;
    outings.push({ id: 'now', planId, at: since, ids, did: {} });
  }

  return outings.map(({ id, planId, at, end, home, ids, did }) => ({
    id: planId ?? id,
    title: state.plans.find(plan => plan.id === planId)?.title ?? '',
    at,
    end: end ?? getOutingEnd({ at, home }),
    ids: toLaundry(
      state.items.filter(
        item => ids.includes(item.id) && !did[item.id] && !state.again?.includes(item.id),
      ),
    ),
  }));
}

export function getSoiledItems(uses: Use[], at: number, self?: string) {
  const last = new Map<string, Use>();

  for (const use of uses) {
    if (use.id === self || use.end > at) {
      continue;
    }

    for (const id of use.ids) {
      if ((last.get(id)?.end ?? 0) < use.end) {
        last.set(id, use);
      }
    }
  }

  return last;
}

export function countTripsBefore({ state, uses, tripsAhead }: Timeline, at: number) {
  while (tripsAhead.length && tripsAhead[0].from < at) {
    const trip = tripsAhead.shift()!;
    const packing = getPacking(state, trip, getSoiledItems(uses, trip.from, trip.id));
    const taken = new Set([...packing.list.map(item => item.id), ...trip.packed]);

    uses.push({
      id: trip.id,
      title: trip.place,
      at: trip.from,
      end: getLocalDate(addDays(trip.from, trip.days - 1)).setHours(17, 0, 0, 0),
      ids: toLaundry(state.items.filter(item => taken.has(item.id))),
    });
  }
}

export function getTripAt(state: State, at: number): { trip: Trip; day: number } | null {
  for (const trip of state.trips) {
    const day = getDaysBetween(trip.from, at);
    const isAway = day < trip.days - 1 || getLocalDate(at).getHours() < 17;
    if ((trip.state ?? 'planned') !== 'done' && at >= trip.from && day < trip.days && isAway) {
      return { trip, day };
    }
  }

  return null;
}
