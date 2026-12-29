import { getStatusAfterWearing, isWool } from '../clothes/cloth.ts';
import { getSlot } from '../clothes/kinds.ts';
import { getLocation } from '../laundry/availability.ts';
import { type Dry, getDryHours } from '../laundry/wash-time.ts';
import { addDays, getDaysBetween } from '../time.ts';
import type { Item, Trip, TripSky } from '../types.ts';

export const isOnTrip = (trip: Trip, now: number) =>
  trip.state === 'away' && now < addDays(trip.from, trip.days + 1);

export const isTripOver = (trip: Trip, now: number) => getDaysBetween(trip.from, now) >= trip.days;

export const canBePacked = (item: Item, now: number, dryer?: Dry) =>
  ['ready', 'drying'].includes(getLocation(item, now, dryer).k);

export const isInSuitcase = (trip: Trip, item: Item, now: number, dryer?: Dry) =>
  trip.packed.includes(item.id) &&
  (item.status === 'packed' || getLocation(item, now, dryer).k === 'ready');

export const isOnSkin = (item: Item) =>
  ['top', 'full', 'base'].includes(getSlot(item)) || item.type === 'leggings';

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

const getWeeklyDays = (days: number) =>
  Array.from({ length: Math.floor((days - 1) / 7) }, (_, week) => week * 7 + 6);

export const getTripWashDays = (trip: Trip): number[] =>
  (trip.how?.wash ?? (trip.laundry && trip.days > 7 ? getWeeklyDays(trip.days) : []))
    .filter(day => day >= 0 && day < trip.days - 1)
    .sort((one, other) => one - other);

export const getDryAgainDay = (item: Item, washDay: number) =>
  washDay + 1 + Math.max(0, Math.ceil((getDryHours(item) - 13) / 24));

export const getSkyKey = (trip: Pick<Trip, 'lat' | 'lon' | 'from' | 'days'>) =>
  [trip.lat, trip.lon, trip.from, trip.days].join();

export const getSkyOnDay = (trip: Trip, day: number): TripSky | null =>
  trip.how?.sky?.key === getSkyKey(trip) && !trip.weather?.set?.temp
    ? (trip.how.sky.days[day] ?? null)
    : null;

export const isLeftAtHome = (item: Item, leftOut: string[]) =>
  leftOut.includes(item.id) || (leftOut.includes(item.type) && !leftOut.includes(`+${item.id}`));
