// What to wear on each day of a trip, and with that what goes in the suitcase.
import { getSlot, SLOTS } from '../clothes/kinds.ts';
import { type Availability, checkAvailability } from '../laundry/availability.ts';
import { needsDryCleaning } from '../laundry/care.ts';
import type { OutfitContext } from '../outfits/context.ts';
import { createOutfitFromIds, getOutfitIds, getPieces, type Scored } from '../outfits/outfit.ts';
import { DAY } from '../time.ts';
import type { Item, Occasion, State, Trip } from '../types.ts';
import { type Basic, getBasics } from './basics.ts';
import type { Use } from './planned-use.ts';
import { type Fix, repairOutfit } from './repair-trip.ts';
import { getBestOutfit, getTripDayContext, getWearsLeft, isFresh } from './trip-day.ts';
import {
  getDryAgainDay,
  getSweatLevel,
  getTripWashDays,
  getWearCost,
  isLeftAtHome,
  isOnSkin,
} from './trip-rules.ts';

export interface TripDay {
  d: number;
  occ: Occasion;
  at: number;
  outfit: Scored | null;
}
export interface Packing {
  days: TripDay[];
  list: Item[];
  worn: Record<string, number>;
  /** worn although it should be washed first, because nothing else is left or the person chose it */
  stale: { d: number; item: Item }[];
  wash: { i: Item; by: number }[];
  by: number | null;
  basics: Basic[];
}

/** A trip while its days are filled in, first to last: each day knows what the ones before it wore. */
export interface Suitcase {
  state: State;
  trip: Trip;
  /** What may come along. */
  items: Item[];
  /** Kinds and pieces that stay at home, as TripHow.not keeps them. */
  leftOut: string[];
  /** What something before the trip leaves in the laundry. */
  usedBefore: Map<string, Use>;
  avail: Map<string, Availability>;
  packed: Set<string>;
  days: TripDay[];
  worn: Record<string, number>;
  stale: Packing['stale'];
  /** How much of a piece is used up since its last wash. */
  usedUp: Map<string, number>;
  /** From which day it is dry again after a wash on the way. */
  dryFrom: Map<string, number>;
}
function emptySuitcase(state: State, trip: Trip, usedBefore: Map<string, Use>): Suitcase {
  const leftOut = trip.how?.not ?? [];
  const getAvailability = (item: Item): Availability =>
    trip.state === 'away'
      ? { k: item.status === 'packed' ? 'yes' : 'no' }
      : checkAvailability(item, trip.from, state.now, state.settings, usedBefore.get(item.id)?.end);
  return {
    state,
    trip,
    items: leftOut.length ? state.items.filter(item => !isLeftAtHome(item, leftOut)) : state.items,
    leftOut,
    usedBefore,
    avail: new Map(state.items.map(item => [item.id, getAvailability(item)])),
    packed: new Set(),
    days: [],
    worn: {},
    stale: [],
    usedUp: new Map(),
    dryFrom: new Map(),
  };
}

/** The outfit somebody chose for a day. With `fixes` it is put right where it breaks a rule, and they say how. */
function chosenFor(
  suitcase: Suitcase,
  day: number,
  context: OutfitContext,
  fixes?: Fix[],
): Scored | null {
  const { state, trip } = suitcase;
  const ids = trip.swaps?.[day];
  if (!ids?.length) {
    return null;
  }
  const chosen = createOutfitFromIds(ids, state.items);
  const outfit = fixes ? repairOutfit(suitcase, day, context, chosen, fixes) : chosen;
  return outfit && (fixes || getPieces(outfit).length)
    ? { score: 0, o: outfit, ids: getOutfitIds(outfit) }
    : null;
}
function wear(suitcase: Suitcase, day: number, outfit: Scored | null) {
  const { trip, packed, worn, stale, usedUp } = suitcase;
  const sweat = getSweatLevel(trip, day);
  for (const item of outfit ? getPieces(outfit.o) : []) {
    if (!isFresh(suitcase, item, day)) {
      stale.push({ d: day, item });
    }
    packed.add(item.id);
    worn[item.id] = (worn[item.id] ?? 0) + 1;
    usedUp.set(item.id, (usedUp.get(item.id) ?? 0) + getWearCost(item, sweat));
  }
}
function washOnTheWay(suitcase: Suitcase, day: number) {
  const { state, usedUp, dryFrom } = suitcase;
  for (const item of state.items) {
    const needsWash = isOnSkin(item) || getWearsLeft(suitcase, item) < 1;
    if (usedUp.get(item.id) && needsWash && !needsDryCleaning(item)) {
      usedUp.delete(item.id);
      dryFrom.set(item.id, getDryAgainDay(item, day));
    }
  }
}

export function calculatePacking(
  state: State,
  trip: Trip,
  usedBefore: Map<string, Use>,
  fixes?: Fix[],
): Packing {
  const suitcase = emptySuitcase(state, trip, usedBefore);
  const { days, worn, stale, avail: availability, packed } = suitcase;
  const washDays = new Set(getTripWashDays(trip));
  for (let day = 0; day < trip.days; day++) {
    const context = getTripDayContext(suitcase, day);
    const outfit =
      chosenFor(suitcase, day, context, fixes) ?? getBestOutfit(suitcase, day, context);
    wear(suitcase, day, outfit);
    days.push({ d: day, occ: context.occ, at: trip.from + day * DAY, outfit });
    if (washDays.has(day)) {
      washOnTheWay(suitcase, day);
    }
  }
  const list = [...packed]
    .map(id => state.items.find(item => item.id === id)!)
    .sort((one, other) => SLOTS.indexOf(getSlot(one)) - SLOTS.indexOf(getSlot(other)));
  const wash = list.flatMap(item => {
    const { k, by: deadline } = availability.get(item.id)!;
    return k === 'wash' ? [{ i: item, by: deadline! }] : [];
  });
  return {
    days,
    list,
    worn,
    stale,
    wash,
    by: wash.length ? Math.min(...wash.map(({ by: deadline }) => deadline)) : null,
    basics: getBasics(trip, washDays),
  };
}

const known = new WeakMap<State, Map<Trip, Packing>>();
export const getCachedPacking = (state: State, trip: Trip) => known.get(state)?.get(trip);
/** The same, worked out once for each state. */
export function getPacking(state: State, trip: Trip, usedBefore: Map<string, Use>): Packing {
  let packings = known.get(state);
  if (!packings) {
    packings = new Map();
    known.set(state, packings);
  }
  let packing = packings.get(trip);
  if (!packing) {
    packing = calculatePacking(state, trip, usedBefore);
    packings.set(trip, packing);
  }
  return packing;
}
