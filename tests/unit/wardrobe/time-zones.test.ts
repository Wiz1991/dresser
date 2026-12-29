import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addDays,
  createLocalTime,
  followZones,
  formatClock,
  getDayEnd,
  getDaysBetween,
  getWardrobeDay,
  getWardrobeNoon,
  toDayKey,
} from '../../../domain/time.ts';
import type { ZoneChange } from '../../../domain/types.ts';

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
});

function dateBefore(time: number, days: number): [number, number, number] {
  const [year, month, date] = toDayKey(time).split('-').map(Number);
  return [year, month - 1, date - days];
}
