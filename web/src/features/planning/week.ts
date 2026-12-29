import { OCCASION_INFO } from '../../../../domain/clothes/occasions.ts';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import type { Planned } from '../../../../domain/planning/planned-use.ts';
import { isOnTrip } from '../../../../domain/planning/trip-rules.ts';
import { DAY, getWardrobeDay } from '../../../../domain/time.ts';
import type { Item, Occasion, State, Trip } from '../../../../domain/types.ts';

export interface DayOutfit {
  key: string;
  kind: 'past' | 'earlier' | 'now' | 'plan' | 'trip';
  title: string;
  at?: number;
  note?: string;
  occ: Occasion;
  items: Item[];
  isHome?: boolean;
  planned?: Planned;
  tripId?: string;
}

const getNoon = (at: number, plus = 0) => {
  const date = new Date(at);
  date.setDate(date.getDate() + plus);
  return date.setHours(12, 0, 0, 0);
};

const getDayAt = (now: number) => getNoon(new Date(getWardrobeDay(now)).getTime());

export function getWeekDays(now: number, offset = 0): number[] {
  const today = getDayAt(now);
  return Array.from({ length: 7 }, (_, index) => getNoon(today, offset * 7 + index));
}

export const countWeeksTo = (now: number, at: number) =>
  Math.floor(Math.round((getNoon(at) - getDayAt(now)) / DAY) / 7);

export const isSameDay = (one: number, other: number) =>
  new Date(one).toDateString() === new Date(other).toDateString();

export const isToday = (day: number, now: number) => isSameDay(day, getDayAt(now));

export const findOffset = (
  days: number[],
  now: number,
  countSpans: (now: number, at: number) => number,
) => (days.some(day => isToday(day, now)) ? 0 : countSpans(now, days[0]));

export function formatWeek(days: number[]): string {
  const [first, last] = [new Date(days[0]), new Date(days[6])];
  const month = (date: Date) => date.toLocaleDateString('en-GB', { month: 'short' });
  const start = month(first) === month(last) ? '' : ` ${month(first)}`;
  return `${first.getDate()}${start} to ${last.getDate()} ${month(last)}`;
}

export interface WeekSource {
  state: State;
  upcoming: Planned[];
  home: Item[];
  tripDays: (trip: Trip) => { at: number; occ: Occasion; items: Item[]; what: string }[];
}

const findItems = (state: State, ids: string[]) =>
  ids.flatMap(id => state.items.find(item => item.id === id) ?? []);

export function listOutfitsOn(day: number, source: WeekSource): DayOutfit[] {
  const { state, home } = source;
  const isNow = isToday(day, state.now);
  if (!isNow && day < state.now) {
    return listWornOn(day, state);
  }

  const isAway = state.trips.some(trip => isOnTrip(trip, state.now));
  const worn = isNow ? listWornToday(state, home) : [];

  return [
    ...worn.filter(outfit => !(outfit.isHome && isAway)),
    ...listTripOutfitsOn(day, source),
    ...listPlansOn(day, source),
  ];
}

function listWornOn(day: number, state: State): DayOutfit[] {
  return state.log
    .filter(entry => isToday(day, entry.at))
    .sort((one, other) => one.at - other.at)
    .map(
      (entry): DayOutfit => ({
        key: entry.id,
        kind: 'past',
        title: OCCASION_INFO[entry.occ].label,
        occ: entry.occ,
        items: findItems(state, entry.ids),
      }),
    )
    .filter(outfit => outfit.items.length > 0);
}

function listWornToday(state: State, home: Item[]): DayOutfit[] {
  const outings = state.day.filter(outing => !outing.home);
  const on = outings.findLast(outing => !outing.end);

  const outfits = outings.map(
    (outing): DayOutfit => ({
      key: outing.id,
      kind: outing === on ? 'now' : 'earlier',
      title:
        state.plans.find(plan => plan.id === outing.planId)?.title ??
        OCCASION_INFO[outing.occ].label,
      at: outing.at,
      occ: outing.occ,
      items: findItems(state, outing.ids),
    }),
  );

  if (!on && home.length) {
    outfits.push({
      key: 'home',
      kind: 'now',
      title: 'Home',
      occ: 'casual',
      items: home,
      isHome: true,
    });
  }

  return outfits;
}

function listTripOutfitsOn(day: number, { state, tripDays }: WeekSource): DayOutfit[] {
  const isDressed = isToday(day, state.now) && !!state.wearing;
  if (isDressed) {
    return [];
  }

  return state.trips
    .filter(trip => trip.state !== 'done')
    .flatMap(trip =>
      tripDays(trip)
        .filter(entry => isSameDay(entry.at, day))
        .map(
          (entry): DayOutfit => ({
            key: `${trip.id}/${entry.at}`,
            kind: 'trip',
            title: trip.place,
            note: entry.what,
            occ: entry.occ,
            items: entry.items,
            tripId: trip.id,
          }),
        ),
    );
}

function listPlansOn(day: number, { state, upcoming }: WeekSource): DayOutfit[] {
  const wornPlans = new Set(isToday(day, state.now) ? state.day.map(outing => outing.planId) : []);

  return upcoming
    .filter(({ plan }) => isSameDay(plan.at, day) && !wornPlans.has(plan.id))
    .map(
      (planned): DayOutfit => ({
        key: planned.plan.id,
        kind: 'plan',
        title: planned.plan.title,
        at: planned.plan.at,
        occ: planned.plan.occ,
        items: planned.pick ? getPieces(planned.pick.o) : [],
        planned,
      }),
    );
}

export const findChosenOutfit = (outfits: DayOutfit[], key?: string) =>
  outfits.find(outfit => outfit.key === key) ??
  outfits.find(outfit => outfit.kind === 'now') ??
  outfits[0];

const getTimeOn = (day: number, hour: number) => new Date(day).setHours(hour, 0, 0, 0);

export function chooseTimeFor(day: number, now: number, hasOutfit: boolean): number {
  const isAfterMidnight = isToday(day, now) && !isSameDay(day, now);
  if (isAfterMidnight) {
    return getTimeOn(now, 19);
  }

  const usual = getTimeOn(day, hasOutfit || isToday(day, now) ? 19 : 9);
  if (usual > now) {
    return usual;
  }

  const next = new Date(now + 60 * 60_000).setMinutes(0, 0, 0);
  return isSameDay(next, day) ? next : getTimeOn(day, 23);
}
