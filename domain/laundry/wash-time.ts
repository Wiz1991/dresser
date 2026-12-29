import { isSynth, isWipedClean } from '../clothes/cloth.ts';
import { getTypeInfo } from '../clothes/kinds.ts';
import { DAY, getDaysBetween, getLocalDate, HOUR } from '../time.ts';
import type { Item, Settings } from '../types.ts';
import { needsDryCleaning } from './care.ts';
import { getMaxDryerHeat, getTumbleProgramme } from './dryer.ts';

export type Dry = Pick<Settings, 'dryer' | 'dries'>;

const WASH = 2 * HOUR;
const CLEANER = 4 * DAY;

export function getWashEnd(item: Item, now = Date.now()) {
  const start = item.washAt ?? now;

  if (needsDryCleaning(item)) {
    return start + CLEANER;
  }

  return start + (typeof item.washMin === 'number' ? item.washMin * 6e4 : WASH);
}

export function getDryHours(item: Item, dryer?: Dry) {
  if (isWipedClean(item)) {
    return 12;
  }

  const programme = dryer?.dryer && getMaxDryerHeat(item) ? getTumbleProgramme(item, dryer) : null;
  if (!programme) {
    return Math.round(getTypeInfo(item).dry * (isSynth(item) ? 0.6 : 1));
  }

  return programme === true || !programme.minutes ? 2 : programme.minutes / 60 + 0.5;
}

export const getTurnaroundHours = (item: Item, dryer?: Dry) =>
  needsDryCleaning(item) ? CLEANER : WASH + getDryHours(item, dryer) * HOUR + HOUR;

export function avoidNight(time: number) {
  const date = getLocalDate(time);
  const hour = date.getHours();

  if (hour < 8) {
    date.setDate(date.getDate() - 1);
    date.setHours(21, 0, 0, 0);
  } else if (hour >= 22) {
    date.setHours(21, 0, 0, 0);
  } else {
    date.setMinutes(0, 0, 0);
  }

  return date.getTime();
}

export function getWashStart(
  deadline: number,
  now: number,
  washDays: number[] = [],
): number | undefined {
  if (!washDays.length) {
    return;
  }

  const nine = getLocalDate(deadline);
  nine.setHours(9, 0, 0, 0);

  for (; nine.getTime() > now; nine.setDate(nine.getDate() - 1)) {
    const time = nine.getTime();
    const isEarlyEnough = time + 3 * HOUR <= deadline;
    if (washDays.includes(nine.getDay()) && isEarlyEnough && getDaysBetween(now, time) > 0) {
      return time;
    }
  }

  return now;
}
