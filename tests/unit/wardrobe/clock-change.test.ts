import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDayEnd, getWardrobeDay } from '../../../domain/time.ts';

const usualZone = process.env.TZ;

beforeEach(() => {
  process.env.TZ = 'Europe/Belgrade';
});

afterEach(() => {
  if (usualZone === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = usualZone;
  }
});

describe('the night the clocks change', () => {
  it.each([
    ['spring', 2, 28],
    ['autumn', 9, 31],
  ])('still turns the day at four in %s', (_, month, date) => {
    const evening = new Date(2027, month, date - 1, 20).getTime();
    const beforeFour = new Date(2027, month, date, 3, 59).getTime();
    const four = new Date(2027, month, date, 4).getTime();

    expect(new Date(evening).getTimezoneOffset()).not.toBe(new Date(four).getTimezoneOffset());
    expect(getWardrobeDay(beforeFour)).toBe(getWardrobeDay(evening));
    expect(getWardrobeDay(four)).not.toBe(getWardrobeDay(evening));
    expect(getDayEnd(evening)).toBe(four);
    expect(getDayEnd(beforeFour)).toBe(four);
  });
});
