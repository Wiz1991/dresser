import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addDays,
  createLocalTime,
  followZones,
  formatClock,
  getDayEnd,
  getDaysBetween,
  getDeviceZone,
  getWardrobeDay,
  getWardrobeNoon,
  HOUR,
  setClock,
  toDayKey,
} from '../../../domain/time.ts';
import type { ZoneChange } from '../../../domain/types.ts';
import { getMonthDays } from '../../../web/src/features/planning/month.ts';
import { countWeeksTo, getWeekDays, isToday } from '../../../web/src/features/planning/week.ts';

const usualZone = process.env.TZ;
const at = (iso: string) => Date.parse(iso);

const liveIn = (...zones: ZoneChange[]) => followZones(() => zones);

beforeEach(() => {
  process.env.TZ = 'Europe/Paris';
});

afterEach(() => {
  if (usualZone === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = usualZone;
  }

  followZones(() => []);
});

describe('a device that does not know its zone', () => {
  it.each(['', 'Belgrade'])('counts as UTC with TZ=%j', zone => {
    process.env.TZ = zone;

    expect(getDeviceZone()).toBe('UTC');
  });
});

describe('somebody far from the server', () => {
  it.each([
    ['America/Los_Angeles', '2027-01-06T11:59:00Z', '2027-01-06T12:00:00Z'],
    ['Asia/Kolkata', '2027-01-05T22:29:00Z', '2027-01-05T22:30:00Z'],
    ['Pacific/Auckland', '2027-01-05T14:59:00Z', '2027-01-05T15:00:00Z'],
  ])('starts a day at four in %s', (zone, beforeFour, four) => {
    liveIn({ zone, from: 0 });

    expect(formatClock(at(four))).toBe('04:00');
    expect(getWardrobeDay(at(beforeFour))).not.toBe(getWardrobeDay(at(four)));
    expect(getDayEnd(at(beforeFour))).toBe(at(four));
  });

  it('keeps four in the morning when the clocks change there', () => {
    liveIn({ zone: 'America/New_York', from: 0 });
    const evening = at('2027-03-14T01:00:00Z');

    expect(formatClock(evening)).toBe('20:00');
    expect(getDayEnd(evening)).toBe(at('2027-03-14T08:00:00Z'));
    expect(formatClock(addDays(evening, 1))).toBe('20:00');
  });
});

describe('somebody who travels', () => {
  const landed = at('2027-01-06T20:00:00Z');
  const wornAtEight = at('2027-01-05T07:00:00Z');

  it.each(['America/New_York', 'Asia/Tokyo', 'Pacific/Auckland', 'Pacific/Honolulu'])(
    'finds the days before on the same date in %s',
    zone => {
      liveIn({ zone: 'Europe/Paris', from: 0 });
      const day = getWardrobeDay(wornAtEight);
      const noon = getWardrobeNoon(wornAtEight);

      liveIn({ zone: 'Europe/Paris', from: 0 }, { zone, from: landed });

      expect(getWardrobeDay(wornAtEight)).toBe(day);
      expect(getWardrobeNoon(wornAtEight)).toBe(noon);

      expect(toDayKey(addDays(landed + 1, -2))).toBe(
        toDayKey(createLocalTime(...dateBefore(landed + 1, 2), 12)),
      );
    },
  );

  it('counts the days of a trip on the calendar of the place', () => {
    liveIn({ zone: 'Europe/Paris', from: 0 }, { zone: 'America/Los_Angeles', from: landed });
    const left = at('2027-01-06T07:00:00Z');
    const third = addDays(left, 2);

    expect(toDayKey(left)).toBe('2027-01-06');
    expect(toDayKey(third)).toBe('2027-01-08');
    expect(formatClock(third)).toBe('08:00');
    expect(getDaysBetween(left, third)).toBe(2);
    expect(addDays(left, 0)).toBe(left);
  });

  it('ends the day of the flight at four of the new place', () => {
    liveIn({ zone: 'Europe/Paris', from: 0 }, { zone: 'America/New_York', from: landed });

    expect(getDayEnd(at('2027-01-06T07:00:00Z'))).toBe(at('2027-01-07T09:00:00Z'));
  });

  it('is on the day of arrival after landing in the evening in the east', () => {
    const arrival = at('2027-01-06T09:00:00Z');
    const now = at('2027-01-06T11:00:00Z');
    liveIn({ zone: 'America/New_York', from: 0 }, { zone: 'Asia/Tokyo', from: arrival });

    expect(toDayKey(now)).toBe('2027-01-06');
    expect(toDayKey(getWardrobeNoon(now))).toBe('2027-01-06');
    expect(getWeekDays(now).map(day => toDayKey(day))).toEqual(datesFrom(6, 7));
    expect(isToday(getWeekDays(now)[0]!, now)).toBe(true);
    expect(countWeeksTo(now, at('2027-01-13T01:00:00Z'))).toBe(1);
  });

  it.each([
    ['America/New_York', 'Asia/Tokyo'],
    ['Asia/Tokyo', 'America/New_York'],
    ['Pacific/Honolulu', 'Asia/Kathmandu'],
    ['Pacific/Kiritimati', 'Pacific/Pago_Pago'],
  ])('has every date once in the month of a flight from %s to %s', (before, after) => {
    for (let hour = 0; hour < 24; hour++) {
      const arrival = at('2027-01-05T00:20:00Z') + hour * HOUR;
      liveIn({ zone: before, from: 0 }, { zone: after, from: arrival });

      expect(getMonthDays(arrival + HOUR).map(day => toDayKey(day))).toEqual(datesFrom(1, 31));
    }
  });

  it('means the hour of the new place after a flight to the west', () => {
    const arrival = at('2027-01-05T15:00:00Z');
    liveIn({ zone: 'Asia/Tokyo', from: 0 }, { zone: 'America/New_York', from: arrival });

    expect(createLocalTime(2027, 0, 5, 12)).toBe(at('2027-01-05T17:00:00Z'));
    expect(setClock(arrival, 11, 30)).toBe(at('2027-01-05T16:30:00Z'));
    expect(createLocalTime(2027, 0, 5, 9)).toBe(at('2027-01-05T00:00:00Z'));
  });
});

const datesFrom = (first: number, count: number) =>
  Array.from({ length: count }, (_, index) => `2027-01-${String(first + index).padStart(2, '0')}`);

function dateBefore(time: number, days: number): [number, number, number] {
  const [year, month, date] = toDayKey(time).split('-').map(Number);
  return [year, month - 1, date - days];
}
