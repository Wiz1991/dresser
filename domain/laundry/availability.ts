// Where a piece is now, when it is dry, and whether it can be worn at a given time.
import { getStatusAfterWearing } from '../clothes/cloth.ts';
import { daysBetween, getDayName, HOUR } from '../time.ts';
import type { Item } from '../types.ts';
import { needsDryCleaning } from './care.ts';
import { setStainTag } from './stains.ts';
import { avoidNight, type Dry, getDryHours, getTurnaroundHours, getWashEnd } from './wash-time.ts';

interface Location {
  k: 'ready' | 'washing' | 'drying' | 'basket' | 'away';
  until?: number;
  ready?: number;
  fresh?: boolean;
}
/** Where an item is right now. Washing and drying advance by the clock; nobody has to tick them off. */
export function getLocation(item: Item, now = Date.now(), dryer?: Dry): Location {
  switch (item.status) {
    case 'washing':
      return whereInTheWash(item, now, dryer);
    case 'basket':
      return { k: 'basket' };
    case 'away':
    case 'repair':
    case 'packed':
      return { k: 'away' };
    default:
      return { k: 'ready' };
  }
}
function whereInTheWash(item: Item, now: number, dryer?: Dry): Location {
  const washed = getWashEnd(item, now);
  const dry = needsDryCleaning(item) ? washed : washed + getDryHours(item, dryer) * HOUR;
  if (now < washed) {
    return { k: 'washing', until: washed, ready: dry };
  }
  return now < dry ? { k: 'drying', until: dry, ready: dry } : { k: 'ready', fresh: true };
}

/** The clock has made it clean, so its stain is gone too, also before anything saves the piece again. */
export const removeOldStain = (item: Item, now = Date.now(), dryer?: Dry): Item =>
  getLocation(item, now, dryer).fresh ? { ...item, tags: setStainTag(item.tags) } : item;

function partOfDay(hour: number) {
  if (hour < 12) {
    return 'morning';
  }
  return hour < 17 ? 'afternoon' : 'evening';
}
/** When a wash is dry, in the words people use. It is an estimate: the part of the day, never the minute. */
export function formatDryTime(time: number, now = Date.now()) {
  const part = partOfDay(new Date(time).getHours());
  if (daysBetween(now, time) > 0) {
    return `${getDayName(time, now)} ${part}`;
  }
  return part === 'evening' ? 'tonight' : `this ${part}`;
}
/** The one text about drying, for a piece and for everything washed together: "Dry Thu morning". "All dry" when some of it is dry sooner. From the cleaner it comes back. */
export function getDryingText(items: Item[], now = Date.now(), dryer?: Dry): string {
  const washedHere = items.filter(item => !needsDryCleaning(item));
  const counted = washedHere.length ? washedHere : items;
  const times = counted.map(item => getLocation(item, now, dryer).ready ?? now);
  const last = Math.max(now, ...times);
  if (!washedHere.length) {
    return last <= now ? 'Back today' : `Back ${getDayName(last, now)}`;
  }
  if (last <= now) {
    return 'Dry now';
  }
  const text = formatDryTime(last, now);
  const isSomeSooner = times.some(time => formatDryTime(time, now) !== text);
  return (isSomeSooner ? 'All dry ' : 'Dry ') + text;
}

/** Worn since the last wash and good for another day. */
export const isWorn = (item: Item, now = Date.now(), dryer?: Dry) => {
  const place = getLocation(item, now, dryer);
  return (
    place.k === 'ready' &&
    !place.fresh &&
    item.wears > 0 &&
    getStatusAfterWearing(item) !== 'wardrobe'
  );
};

export interface Availability {
  k: 'yes' | 'wash' | 'no';
  by?: number;
  from?: number;
}
/** Can it be worn at a given time? 'wash' means yes, if it goes in the machine by `by`. `used`: something before it wears it, and from then on it is in the laundry. */
export function checkAvailability(
  item: Item,
  at: number,
  now = Date.now(),
  dryer?: Dry,
  used?: number,
): Availability {
  const place = getLocation(item, now, dryer);
  if (used !== undefined && used <= at && place.k !== 'away') {
    return afterAWash(item, at, Math.max(now, used), dryer);
  }
  switch (place.k) {
    case 'ready':
      return { k: 'yes' };
    case 'away':
      return { k: 'no' };
    case 'basket':
      return afterAWash(item, at, now, dryer);
    default:
      return { k: place.ready! <= at ? 'yes' : 'no', from: place.ready };
  }
}
/** It has to be washed first, and that cannot start before `from`. */
function afterAWash(item: Item, at: number, from: number, dryer?: Dry): Availability {
  const time = getTurnaroundHours(item, dryer);
  const deadline = avoidNight(at - time);
  return deadline > from ? { k: 'wash', by: deadline } : { k: 'no', from: from + time };
}
