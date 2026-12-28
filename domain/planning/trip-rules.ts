// Wearing things again on a trip. The numbers only decide how much goes in the suitcase and are never shown.
import { getStatusAfterWearing, isWool } from '../clothes/cloth.ts';
import { getSlot } from '../clothes/kinds.ts';
import { getDryHours } from '../laundry/wash-time.ts';
import { DAY, daysBetween } from '../time.ts';
import type { Item, Trip, TripSky } from '../types.ts';

/** Left, and not over for more than a day. A trip that nobody finished does not go on for ever. */
export const isOnTrip = (trip: Trip, now: number) =>
  trip.state === 'away' && now < trip.from + (trip.days + 1) * DAY;
/** The last day has passed. */
export const isTripOver = (trip: Trip, now: number) => daysBetween(trip.from, now) >= trip.days;

/** Worn against the skin. */
export const isOnSkin = (item: Item) =>
  ['top', 'full', 'base'].includes(getSlot(item)) || item.type === 'leggings';

/** How many ordinary days a piece does before it needs a wash. Merino keeps fresh longest, sports cloth is made to dry. A piece the person washes after every wear is washed after every wear here too. */
export function getWearDays(item: Item): number {
  if (getStatusAfterWearing(item) === 'wardrobe') {
    return Infinity;
  }
  if (item.after === 'laundry' || getSlot(item) === 'base') {
    return 1;
  }
  if (!isOnSkin(item)) {
    return 4;
  }
  if (isWool(item)) {
    return 3;
  }
  return item.sport || getStatusAfterWearing(item) === 'worn' ? 2 : 1;
}
/** What a day takes out of it. Sweat goes into what is worn on the skin; a lot of it goes through everything but the coat and the shoes. */
export function getWearCost(item: Item, sweat: number): number {
  const days = getWearDays(item);
  if (days === Infinity) {
    return 0;
  }
  if (sweat > 1) {
    return days;
  }
  return sweat && isOnSkin(item) ? Math.min(2, days) : 1;
}
/** The same in words, for a model that picks clothes. */
export const describeWearDays = (item: Item) => {
  const days = getWearDays(item);
  if (days === Infinity) {
    return 'every day';
  }
  if (days > 3) {
    return 'several days';
  }
  return days > 1 ? 'more than one day, one if sweaty' : 'one day';
};

export const getSweatLevel = (trip: Trip, day: number): 0 | 1 | 2 =>
  trip.how?.sweat?.[day] ?? (trip.acts[day] === 'sporty' ? 1 : 0);

/** The evening of every seventh day. */
const onceAWeek = (days: number) =>
  Array.from({ length: Math.floor((days - 1) / 7) }, (_, week) => week * 7 + 6);
/** The days on whose evening clothes are washed on the way. On the last one it is too late. */
export const getTripWashDays = (trip: Trip): number[] =>
  (trip.how?.wash ?? (trip.laundry && trip.days > 7 ? onceAWeek(trip.days) : []))
    .filter(day => day >= 0 && day < trip.days - 1)
    .sort((one, other) => one - other);
/** Hung up in the evening: the first morning on which it is dry. */
export const getDryAgainDay = (item: Item, washDay: number) =>
  washDay + 1 + Math.max(0, Math.ceil((getDryHours(item) - 13) / 24));

export const getSkyKey = (trip: Pick<Trip, 'lat' | 'lon' | 'from' | 'days'>) =>
  [trip.lat, trip.lon, trip.from, trip.days].join();
/** The forecast for one day of a trip, unless the person said what the weather will be. */
export const getSkyOnDay = (trip: Trip, day: number): TripSky | null =>
  trip.how?.sky?.key === getSkyKey(trip) && !trip.weather?.set?.temp
    ? (trip.how.sky.days[day] ?? null)
    : null;

/** Left at home: this piece, or its whole kind unless "+id" makes an exception for it. */
export const isLeftAtHome = (item: Item, leftOut: string[]) =>
  leftOut.includes(item.id) || (leftOut.includes(item.type) && !leftOut.includes(`+${item.id}`));
