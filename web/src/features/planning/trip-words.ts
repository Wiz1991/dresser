import { OCCASION_INFO } from '../../../../domain/clothes/occasions.ts';
import type { TripDay } from '../../../../domain/planning/packing.ts';
import type { Trip } from '../../../../domain/types.ts';
import { formatWeather } from './plan-words.ts';

export const formatRange = ({ min, max }: { min: number; max: number }) =>
  min === max ? `${min}°` : `${min}° to ${max}°`;

export const nameTripDay = (trip: Trip, day: TripDay) =>
  trip.how?.what?.[day.d] ?? OCCASION_INFO[day.occ].label;

export function describeTripWeather({ weather, temp, rain }: Trip) {
  if (weather && weather.temp === temp && !!weather.rain === !!rain) {
    const usually = weather.kind === 'usual' ? 'Usually ' : '';
    return `${usually}${formatRange(weather)}${weather.rain ? ', rain' : ''}`;
  }

  return temp === undefined ? '' : formatWeather({ temp, rain });
}
