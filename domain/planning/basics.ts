import type { Trip } from '../types.ts';

export interface Basic {
  what: string;
  n: number;
}

const UNDERWEAR = 'Underwear and socks';
const SLEEPWEAR = 'Sleepwear';
const MOST_SETS = 8;
const SWIM = /\b(beach|swim|pool|surf|snorkel|div(e|ing)|sauna|spa)/i;

function getLongestStretch(days: number, washDays: Set<number>) {
  let longest = 0;
  let stretch = 0;

  for (let day = 0; day < days; day++) {
    longest = Math.max(longest, ++stretch);

    if (washDays.has(day)) {
      stretch = 0;
    }
  }

  return longest;
}

export function getBasics(trip: Trip, washDays: Set<number>): Basic[] {
  const longest = getLongestStretch(trip.days, washDays);
  const swims = Object.values(trip.how?.what ?? {}).some(what => SWIM.test(what));

  return [
    { what: UNDERWEAR, n: washDays.size ? Math.min(MOST_SETS, longest + 1) : trip.days },
    { what: SLEEPWEAR, n: Math.max(1, Math.ceil(longest / 5)) },
    ...(swims ? [{ what: 'Swimwear', n: 1 }] : []),
  ];
}

export function formatBasic({ what, n }: Basic) {
  if (what === UNDERWEAR) {
    return `${n} underwear, ${n} ${n === 1 ? 'pair' : 'pairs'} of socks`;
  }
  if (what === SLEEPWEAR) {
    return n === 1 ? 'pyjamas' : `${n} pairs of pyjamas`;
  }

  return n === 1 ? what.toLowerCase() : `${n} ${what.toLowerCase()}`;
}
