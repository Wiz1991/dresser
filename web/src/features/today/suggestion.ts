// What to wear. Which style is asked for, which clothes can be chosen, and which outfit is shown.

import { getStatusAfterWearing } from '../../../../domain/clothes/cloth.ts';
import { getSlot, SLOTS } from '../../../../domain/clothes/kinds.ts';
import { OCCASIONS } from '../../../../domain/clothes/occasions.ts';
import { checkAvailability } from '../../../../domain/laundry/availability.ts';
import type { OutfitContext } from '../../../../domain/outfits/context.ts';
import {
  createOutfit,
  getLookKey,
  getPieces,
  getRestingOutfits,
  getUpperPiece,
  type Outfit,
  type Scored,
} from '../../../../domain/outfits/outfit.ts';
import { type OutfitSuggestion, suggestOutfit } from '../../../../domain/outfits/suggest-outfit.ts';
import type { TripDay } from '../../../../domain/planning/packing.ts';
import type { Planned } from '../../../../domain/planning/planned-use.ts';
import { getOutfitContext, getWeatherAt } from '../../../../domain/planning/weather.ts';
import { DAY, getWardrobeDay, HOUR } from '../../../../domain/time.ts';
import type { Item, Occasion, Plan, Slot, State, Trip } from '../../../../domain/types.ts';
import { findCurrentTrip, findTripDay } from '../planning/current-trip.ts';
import type { Session, SlotIds } from './suggestion-session.ts';

export interface Suggestion {
  outfit: Outfit | null;
  context: OutfitContext;
  isWeatherKnown: boolean;
  /** Everything that could be chosen from, on a trip as it is in the suitcase. */
  items: Item[];
  ready: Scored[];
  answer: OutfitSuggestion;
  /** Pieces promised to a plan, by id. */
  kept: Map<string, Plan>;
  planned: Planned | null;
  plansToday: Planned[];
  trip: Trip | null;
  /** What the trip has for today. */
  tripDay: TripDay | null;
  /** Pieces the person chose. */
  locked: Item[];
  /** Pieces of the outfit that cannot be worn yet. */
  needs: Item[];
}

const OUTFITS_ASKED = 12;
/** A plan this close decides what is suggested. */
const PLAN_AHEAD = 4 * HOUR;
/** Clothes are kept for the plans of the next days. */
const KEEP_AHEAD = 4 * DAY;
/** Warmer or colder than this is other weather. */
const SAME_WEATHER = 3;

/** What this weekday usually is, from what was worn on it. Only a clear habit counts. */
export function findUsualOccasion(log: State['log'], at: number): Occasion {
  const weekday = new Date(at).getDay();
  const sameDays = log.filter(entry => new Date(entry.at).getDay() === weekday);
  const count = (occasion: Occasion) => sameDays.filter(entry => entry.occ === occasion).length;
  const [top] = [...OCCASIONS].sort((one, other) => count(other) - count(one));
  return count(top) >= 2 && count(top) > sameDays.length / 2 ? top : 'casual';
}

/** On a trip only the suitcase counts. */
const lookInSuitcase = (items: Item[], trip: Trip) =>
  items.map((item): Item => {
    if (!trip.packed.includes(item.id)) {
      return { ...item, status: 'away' };
    }
    return item.status === 'packed' ? { ...item, status: 'ready' } : item;
  });

/** Pieces promised to a plan soon, which one more wear would use up. */
export function findKeptForPlans(state: State, coming: Planned[], until: number, except?: string) {
  const stored = new Map<string, Plan>();
  const soon = coming.filter(
    ({ plan }) => plan.id !== except && plan.at > state.now && plan.at < until + KEEP_AHEAD,
  );
  for (const { plan, reserve } of soon) {
    for (const id of reserve) {
      if (!stored.has(id)) {
        stored.set(id, plan);
      }
    }
  }
  return stored;
}

/** What is on now was worn today. What goes to the laundry after it is no choice for a second outfit, unless it was marked to wear again. */
function countWornNow(state: State, items: Item[]) {
  const { wearing } = state;
  if (!wearing) {
    return { spent: new Set<string>(), items, log: state.log };
  }
  const worn = new Set(wearing.ids.filter(id => !state.again.includes(id)));
  const spent = items.filter(
    item => worn.has(item.id) && getStatusAfterWearing(item) === 'laundry',
  );
  return {
    spent: new Set(spent.map(item => item.id)),
    items: items.map(item => (worn.has(item.id) ? { ...item, last: wearing.since } : item)),
    log: [...state.log, { id: 'now', at: wearing.since, ids: wearing.ids, occ: wearing.occ }],
  };
}

/** The plan that is asked about: the one that was tapped, else the next one today. */
function choosePlan(plansToday: Planned[], session: Session, now: number) {
  if (session.occ) {
    return null;
  }
  const plan = session.planId
    ? plansToday.find(planned => planned.plan.id === session.planId)
    : plansToday.find(planned => planned.plan.at < now + PLAN_AHEAD);
  return plan ?? null;
}

function chooseOccasion(
  state: State,
  { session, planned, tripDay }: Pick<Suggestion, 'planned' | 'tripDay'> & { session: Session },
): Occasion {
  return (
    session.occ ?? planned?.plan.occ ?? tripDay?.occ ?? findUsualOccasion(state.log, state.now)
  );
}

type Lock = Partial<Record<Slot, Item | null>>;
type CanWear = (item?: Item | null) => item is Item;

/** The pieces that were chosen, without those that cannot be worn any more. */
function readLock(ids: SlotIds, byId: Map<string, Item>, canWear: CanWear): Lock {
  const lock: Lock = {};
  for (const [place, id] of Object.entries(ids) as [Slot, string | null][]) {
    const item = id ? byId.get(id) : null;
    if (id === null) {
      lock[place] = null;
    } else if (canWear(item)) {
      lock[place] = item;
    }
  }
  return lock;
}

/** Outfits for a plan, the one that was picked for it first. */
function answerPlan(planned: Planned, canWear: CanWear): OutfitSuggestion {
  const { pick, answer: planAnswer } = planned;
  if (!pick || !getPieces(pick.o).every(canWear)) {
    return planAnswer;
  }
  const others = planAnswer.ready.filter(
    ({ o: outfit }) => getLookKey(outfit) !== getLookKey(pick.o),
  );
  return { ...planAnswer, ready: [pick, ...others] };
}

/** The outfit that the trip shows for today comes first, as long as it can be worn. */
function startWithPacked(
  found: OutfitSuggestion,
  { outfit }: TripDay,
  { byId, canWear }: { byId: Map<string, Item>; canWear: CanWear },
): OutfitSuggestion {
  // in the suitcase the pieces are packed, here they are there to be worn
  const packed = outfit?.ids.map(id => byId.get(id)) ?? [];
  if (!outfit || !packed.every(canWear)) {
    return found;
  }
  const first = { ...outfit, o: createOutfit(packed) };
  const others = found.ready.filter(({ o: other }) => getLookKey(other) !== getLookKey(first.o));
  return { ...found, ready: [first, ...others] };
}

interface Choices {
  items: Item[];
  kept: Map<string, Plan>;
  spent: Set<string>;
  locked: Item[];
}

/** Outfits from what is free. Better a piece kept for a plan than nothing, and then better one that was worn today. */
function answerFromFree(
  { items, kept: stored, spent, locked }: Choices,
  context: OutfitContext,
  options: { n: number; lock: Lock },
): OutfitSuggestion {
  const leaveOut = (...taken: { has(id: string): boolean }[]) =>
    items.filter(item => locked.includes(item) || !taken.some(ids => ids.has(item.id)));
  let found = suggestOutfit(leaveOut(stored, spent), context, options);
  if (!found.ready.length && stored.size) {
    found = suggestOutfit(leaveOut(spent), context, options);
  }
  if (!found.ready.length && spent.size) {
    found = suggestOutfit(items, context, options);
  }
  return found;
}

/** Without what was passed over before, unless nothing else is left. */
function leaveOutRefused(found: OutfitSuggestion, state: State): OutfitSuggestion {
  const isRefused = getRestingOutfits(state);
  const others = found.ready.filter(scored => !isRefused(scored.o));
  return others.length && others.length < found.ready.length ? { ...found, ready: others } : found;
}

/** The outfit that is on, as `look` names it. */
function nameWornLook({ wearing }: State, byId: Map<string, Item>) {
  if (!wearing) {
    return '';
  }
  const worn = wearing.ids.map(id => byId.get(id)).filter(item => !!item);
  return getLookKey(Object.fromEntries(worn.map(item => [getSlot(item), item])));
}

/** What is on screen, unless a piece of it cannot be worn any more. */
function readPinned(ids: SlotIds, byId: Map<string, Item>, canWear: CanWear): Outfit | null {
  const outfit: Outfit = {};
  for (const [place, id] of Object.entries(ids) as [Slot, string | null][]) {
    if (!id) {
      continue;
    }
    const item = byId.get(id);
    if (!canWear(item)) {
      return null;
    }
    outfit[place] = item;
  }
  return getUpperPiece(outfit) ? outfit : null;
}

const isSameWeather = (pin: NonNullable<Session['pin']>, context: OutfitContext) =>
  Math.abs(pin.temp - context.temp) < SAME_WEATHER && pin.rain === context.rain;

export const listSlotIds = (outfit: Outfit): SlotIds =>
  Object.fromEntries(SLOTS.filter(place => outfit[place]).map(place => [place, outfit[place]!.id]));

export function getSuggestion(state: State, coming: Planned[], session: Session): Suggestion {
  const trip = findCurrentTrip(state);
  const owned = trip ? lookInSuitcase(state.items, trip) : state.items;
  const { items, spent, log } = countWornNow(state, owned);
  const byId = new Map(items.map(item => [item.id, item]));

  const plansToday = coming.filter(
    ({ plan }) => getWardrobeDay(plan.at) === getWardrobeDay(state.now),
  );
  const planned = choosePlan(plansToday, session, state.now);
  const tripDay = findTripDay(state);
  const occasion = chooseOccasion(state, { session, planned, tripDay });
  const laterAt = planned && planned.plan.at > state.now ? planned.plan.at : undefined;
  const at = laterAt ?? state.now;
  const place = planned?.plan ?? trip ?? undefined;
  const context = { ...getOutfitContext(state, occasion, laterAt, place), log };

  const canWear = (item?: Item | null): item is Item =>
    !!item && checkAvailability(item, at, state.now, state.settings).k === 'yes';
  const lock = readLock(session.lock, byId, canWear);
  const locked = Object.values(lock).filter(item => !!item);
  const hasLock = Object.keys(lock).length > 0;
  const stored = trip
    ? new Map<string, Plan>()
    : findKeptForPlans(state, coming, at, planned?.plan.id);

  const found =
    planned && !trip && !hasLock
      ? answerPlan(planned, canWear)
      : answerFromFree({ items, kept: stored, spent, locked }, context, { n: OUTFITS_ASKED, lock });
  const isForTripDay = !!tripDay && !hasLock && occasion === tripDay.occ;
  const forToday = isForTripDay ? startWithPacked(found, tripDay, { byId, canWear }) : found;
  const answered = hasLock ? found : leaveOutRefused(forToday, state);

  // keep what is on screen unless a piece went into the wash or the weather really changed
  const wornLook = nameWornLook(state, byId);
  const canStay = !!session.pin && (hasLock || isSameWeather(session.pin, context));
  const pinned = canStay ? readPinned(session.pin!.o, byId, canWear) : null;
  const shown = pinned && (hasLock || getLookKey(pinned) !== wornLook) ? pinned : null;
  // going out again: not the outfit that is on already
  const seen = wornLook ? [...session.seen, wornLook] : session.seen;
  const next = answered.ready.find(({ o: outfit }) => !seen.includes(getLookKey(outfit)));
  const best = next ?? answered.ready[0];
  const outfit = shown ?? best?.o ?? answered.wash?.outfit.o ?? null;
  return {
    outfit,
    context,
    isWeatherKnown: getWeatherAt(state, at, place).known,
    items,
    ready: answered.ready,
    answer: answered,
    kept: stored,
    planned,
    plansToday,
    trip,
    tripDay,
    locked,
    needs: outfit ? getPieces(outfit).filter(item => !canWear(item)) : [],
  };
}
