// A trip as the model hears about it: only what is so, and what the rules changed.

import { getStatusAfterWearing } from '../../../../domain/clothes/cloth.ts';
import { OCCASION_INFO } from '../../../../domain/clothes/occasions.ts';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import { formatBasic } from '../../../../domain/planning/basics.ts';
import type { Packing } from '../../../../domain/planning/packing.ts';
import type { Fix } from '../../../../domain/planning/repair-trip.ts';
import {
  getSkyKey,
  getSweatLevel,
  getTripWashDays,
} from '../../../../domain/planning/trip-rules.ts';
import { listOf } from '../../../../domain/text.ts';
import { toDayKey } from '../../../../domain/time.ts';
import type { Trip } from '../../../../domain/types.ts';
import { formatShortDate } from '../turn.ts';
import type { SavedTrip } from './save-trip.ts';
import { addDays } from './trip-dates.ts';

const dayName = (day: number) => `day ${day + 1}`;

export function describeTrip({ trip, packing, fixes, state }: SavedTrip) {
  const alreadyPacked = trip.packed.filter(packed => !packed.startsWith('basic:')).length;
  return {
    id: trip.id,
    place: trip.place,
    from: toDayKey(trip.from),
    to: toDayKey(addDays(trip.from, trip.days - 1)),
    days: packing.days.map(day => describeDay(trip, day)),
    ...describeWeather(trip),
    changed_by_the_rules: fixes.map(describeFix),
    worn_more_than_once: wornAgain(packing).map(item => {
      const days = packing.days.filter(day => day.outfit?.ids.includes(item.id));
      return `${item.name}: ${listOf(days.map(day => dayName(day.d)))}`;
    }),
    worn_although_not_fresh: packing.stale.map(
      ({ item, d }) => `${item.name} on ${dayName(d)}, nothing else is left`,
    ),
    wash_on_the_way: getTripWashDays(trip).map(dayName),
    wash_before_leaving: packing.wash.map(
      ({ i: item, by: deadline }) => `${item.name} by ${formatShortDate(deadline)}`,
    ),
    hand_luggage: trip.how?.bag === 'hand',
    also_packed: packing.basics.map(formatBasic),
    ...(trip.packed.length && { already_in_the_suitcase: alreadyPacked }),
    ...(state.items.length < 5 && {
      note: 'There are hardly any clothes in the wardrobe yet.',
    }),
  };
}

function describeDay(trip: Trip, { d: day, at, occ: occasion, outfit }: Packing['days'][number]) {
  const sky = trip.how?.sky;
  const weather = sky?.key === getSkyKey(trip) ? sky.days[day] : null;
  const sweat = getSweatLevel(trip, day);
  return {
    day: day + 1,
    date: formatShortDate(at),
    what: trip.how?.what?.[day] ?? OCCASION_INFO[occasion].label,
    ...(weather && {
      weather: `${weather.min} to ${weather.max} °C${weather.rain ? ', rain' : ''}`,
    }),
    ...(sweat && { sweat: sweat > 1 ? 'a lot' : 'some' }),
    pieces: outfit
      ? getPieces(outfit.o).map(item => item.name)
      : 'nothing suitable in the wardrobe',
  };
}

function describeWeather({ weather, temp }: Trip) {
  if (!weather) {
    return temp === undefined ? { weather: 'unknown' } : {};
  }
  const kind = weather.kind === 'usual' ? 'usually' : 'forecast';
  const rain = weather.rain ? ', rain' : '';
  return {
    weather_usually_or_forecast: `${kind} ${weather.min} to ${weather.max} °C${rain}`,
  };
}

const REASONS: Record<Fix['why'], string> = {
  worn: 'needs a wash by then',
  wet: 'would still be drying',
  away: 'is not at home or not clean in time',
  left: 'was to stay at home',
  bare: 'was missing',
};
function describeFix({ d: day, why, item, to: instead }: Fix) {
  if (why === 'bare') {
    return `${dayName(day)}: ${instead!.name} was added`;
  }
  const result = instead ? `${instead.name} instead` : 'left out';
  return `${dayName(day)}: ${item!.name} ${REASONS[why]}, ${result}`;
}

/** Shoes, coats and accessories aside: nobody wonders about those. */
const wornAgain = (packing: Packing) =>
  packing.list.filter(
    item => packing.worn[item.id] > 1 && getStatusAfterWearing(item) !== 'wardrobe',
  );
