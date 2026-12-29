import { TZDate } from '@date-fns/tz';
import type { ZoneChange } from './types.ts';

export const HOUR = 36e5;
export const DAY = 864e5;

export const getDeviceZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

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

export function getLocalDate(time: number | Date): Date {
  const zone = getZoneAt(+time);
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

function toTime(parts: DateParts, near: number) {
  const zone = getZoneAt(near);
  const time = getTimeIn(zone, parts);
  const zoneThen = getZoneAt(time);
  return zoneThen === zone ? time : getTimeIn(zoneThen, parts);
}

export const createLocalTime = (
  year: number,
  month: number,
  date: number,
  hours = 0,
  minutes = 0,
) => toTime([year, month, date, hours, minutes, 0, 0], Date.UTC(year, month, date, hours, minutes));

const getDayNumber = (time: number) => {
  const date = getLocalDate(time);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
};

export const getDaysBetween = (from: number, time: number) =>
  getDayNumber(time) - getDayNumber(from);

export const addDays = (time: number, days: number) => {
  const date = getLocalDate(time);

  return toTime(
    [
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + days,
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
      date.getMilliseconds(),
    ],
    time,
  );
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

const getWardrobeDate = (time: number) => {
  const date = getLocalDate(time);
  date.setHours(date.getHours() - DAY_STARTS_AT);
  return date;
};

export const getWardrobeDay = (time: number) => getWardrobeDate(time).toDateString();

export const getWardrobeNoon = (time: number) => {
  const day = getWardrobeDate(time);
  return toTime([day.getFullYear(), day.getMonth(), day.getDate(), 12, 0, 0, 0], time);
};

export const getDayEnd = (time: number) => {
  const day = getWardrobeDate(time);

  return toTime(
    [day.getFullYear(), day.getMonth(), day.getDate() + 1, DAY_STARTS_AT, 0, 0, 0],
    time,
  );
};
