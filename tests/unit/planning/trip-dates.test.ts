import { afterAll, beforeAll, expect, it } from 'vitest';
import { planTripOutfits } from '../../../domain/planning/trips.ts';
import { aState } from '../../fixtures/state.ts';
import { aTrip } from '../../fixtures/wardrobe.ts';

const timeZone = process.env.TZ;

beforeAll(() => {
  process.env.TZ = 'Europe/Belgrade';
});

afterAll(() => {
  if (timeZone === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = timeZone;
  }
});

it.each([
  ['winter time', [2026, 9, 24, 0, 30], [24, 25, 26, 27]],
  ['summer time', [2027, 2, 27, 23, 30], [27, 28, 29, 30]],
] as const)('a trip over the change to %s has each day once', (_, [y, m, d, h, min], dates) => {
  const from = new Date(y, m, d, h, min).getTime();
  const state = aState({ now: from - 864e5 });

  const { days } = planTripOutfits(state, aTrip({ from, days: 4 }));

  expect(days.map(({ at }) => new Date(at).getDate())).toEqual(dates);
  expect(new Set(days.map(({ at }) => new Date(at).getHours()))).toEqual(new Set([h]));
});
