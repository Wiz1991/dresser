import { TZDate } from '@date-fns/tz';
import type { ZoneChange } from './types.ts';

export const HOUR = 36e5;
export const DAY = 864e5;

const NO_ZONE = 'Etc/Unknown';

export function getDeviceZone(): string {
  const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
  return !timeZone || timeZone === NO_ZONE ? 'UTC' : timeZone;
}

let getZones: () => ZoneChange[] = () => [];
let deviceZone = '';

export function followZones(read: typeof getZones) {
  getZones = read;
  deviceZone = getDeviceZone();
}

export function getZoneAt(time: number): string | undefined {
  const zones = getZones();
  return (zones.findLast(({ from }) => from <= time) ?? zones[0])?.zone;
}

const isDeviceZone = (zone: string | undefined) => !zone || zone === deviceZone;

export function getLocalDate(time: number | Date, zoneAt = +time): Date {
  const zone = getZoneAt(zoneAt);
  return isDeviceZone(zone) ? new Date(time) : new TZDate(+time, zone);
}

type DateParts = [
  year: number,
  month: number,
  date: number,
  hours: number,
  minutes: number,
  seconds: number,
  milliseconds: number,
];

const getTimeIn = (zone: string | undefined, parts: DateParts) =>
  isDeviceZone(zone) ? new Date(...parts).getTime() : new TZDate(...parts, zone!).getTime();

const LONGEST_BEHIND_UTC = 12 * HOUR;
const getDateNumber = (time: number) => getLocalDate(time).getDate();

function toTime(parts: DateParts) {
  const zones = getZones();
  const wanted = Date.UTC(...parts);
  const last = zones.findLastIndex(({ from }) => from <= wanted + LONGEST_BEHIND_UTC);

  for (let index = last; index > 0; index--) {
    const { zone, from } = zones[index]!;
    const time = getTimeIn(zone, parts);

    if (time >= from) {
      return leaveOutSkipped(time, wanted, zones[index + 1]);
    }
  }

  return leaveOutSkipped(getTimeIn(zones[0]?.zone, parts), wanted, zones[1]);
}

function leaveOutSkipped(time: number, wanted: number, next?: ZoneChange) {
  if (!next || time < next.from) {
    return time;
  }

  const isDayOfArrival = getDateNumber(next.from) === new Date(wanted).getUTCDate();
  return isDayOfArrival ? next.from : next.from - 1;
}

export const createLocalTime = (
  year: number,
  month: number,
  date: number,
  hours = 0,
  minutes = 0,
) => toTime([year, month, date, hours, minutes, 0, 0]);

export const getMidnightIn = (zone: string, year: number, month: number, date: number) =>
  new TZDate(year, month, date, zone).getTime();

export function setClock(time: number, hours: number, minutes = 0) {
  const date = getLocalDate(time);
  return createLocalTime(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
}

const getDayNumber = (time: number) => {
  const date = getLocalDate(time);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
};

export const getDaysBetween = (from: number, time: number) =>
  getDayNumber(time) - getDayNumber(from);

export const addDays = (time: number, days: number) => {
  const date = getLocalDate(time);

  return toTime([
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  ]);
};

export const getDayName = (time: number, now = Date.now()) => {
  const daysAhead = getDaysBetween(now, time);
  if (daysAhead <= 0) {
    return 'today';
  }
  if (daysAhead === 1) {
    return 'tomorrow';
  }

  return getLocalDate(time)
    .toLocaleDateString('en-GB', {
      weekday: 'short',
      ...(daysAhead > 6 && { day: 'numeric', month: 'short' }),
    })
    .replace(',', '');
};

export const toDayKey = (time: number | Date = Date.now()) => {
  const date = getLocalDate(time);
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
};

export const formatClock = (time: number) =>
  getLocalDate(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

const DAY_STARTS_AT = 4;

const getWardrobeDate = (time: number, zoneAt = time) => {
  const date = getLocalDate(time, zoneAt);
  date.setHours(date.getHours() - DAY_STARTS_AT);
  return date;
};

export const getWardrobeDay = (time: number, zoneAt = time) =>
  getWardrobeDate(time, zoneAt).toDateString();

export const getWardrobeNoon = (time: number) => {
  const day = getWardrobeDate(time);
  return createLocalTime(day.getFullYear(), day.getMonth(), day.getDate(), 12);
};

export const getDayEnd = (time: number) => {
  const day = getWardrobeDate(time);
  return createLocalTime(day.getFullYear(), day.getMonth(), day.getDate() + 1, DAY_STARTS_AT);
};
