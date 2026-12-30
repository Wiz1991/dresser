import { getSkyKey } from '../../../domain/planning/trip-rules.ts';
import { addDays, DAY, HOUR, toDayKey } from '../../../domain/time.ts';
import type { Forecast, Trip, TripSky } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { getLocalTime, isDaytime } from './dates.ts';
import { hasCoordinates } from './trip-temperature.ts';
import { fetchForecast, getForecastDays } from './weather-source.ts';

export async function getDailyWeather(
  lat: number,
  lon: number,
  from: number,
  days: number,
  now = Date.now(),
): Promise<(TripSky | null)[]> {
  if (from - now > (getForecastDays() - 1) * DAY || from + days * DAY < now) {
    return [];
  }

  const forecast = await fetchForecast(lat, lon, '', getForecastDays(), now);
  const feelsByDate = getDaytimeFeels(forecast);

  return Array.from({ length: days }, (_, index) => {
    const date = toDayKey(addDays(from, index));
    const day = forecast.days.find(one => one.date === date);
    const feels = feelsByDate.get(date);
    if (!day || !feels?.length) {
      return null;
    }

    const { date: _date, min, max, rain, sunrise: _sunrise, sunset: _sunset, ...sky } = day;

    return {
      ...sky,
      temp: Math.round(feels.reduce((sum, value) => sum + value, 0) / feels.length),
      min: Math.round(min),
      max: Math.round(max),
      rain: rain >= 1,
    };
  });
}

function getDaytimeFeels(forecast: Forecast & { tz: string }) {
  const { dateOf, hourOf } = getLocalTime(forecast.tz);
  const byDate = new Map<string, number[]>();

  for (const hour of forecast.hours) {
    if (!isDaytime(hourOf(hour.at))) {
      continue;
    }

    const date = dateOf(hour.at);
    const feels = byDate.get(date) ?? [];
    feels.push(hour.feels);
    byDate.set(date, feels);
  }

  return byDate;
}

const isNearEnough = (trip: Trip, now: number) =>
  trip.state !== 'done' &&
  trip.from + trip.days * DAY > now &&
  trip.from - now < (getForecastDays() - 1) * DAY;

export async function updateTripForecasts(
  { store, log }: AppContext,
  onlyNew = false,
  now = Date.now(),
) {
  for (const trip of store.getAll('trip')) {
    const key = getSkyKey(trip);
    const known = trip.how?.sky?.key === key ? trip.how.sky : undefined;
    const isUpToDate = !!known && (onlyNew || now - known.at < 3 * HOUR);
    if (!hasCoordinates(trip) || !isNearEnough(trip, now) || isUpToDate) {
      continue;
    }

    let days: (TripSky | null)[];

    try {
      days = await getDailyWeather(trip.lat, trip.lon, trip.from, trip.days, now);
    } catch (error) {
      log.warn({ err: (error as Error).message }, 'trip weather');
      continue;
    }

    const tripNow = store.get('trip', trip.id);
    if (!tripNow || getSkyKey(tripNow) !== key || !days.some(Boolean)) {
      continue;
    }

    const next: Trip = { ...tripNow, how: { ...tripNow.how, sky: { key, at: now, days } } };

    if (known && JSON.stringify(known.days) === JSON.stringify(days)) {
      store.save('trip', next);
    } else {
      store.change(() => store.save('trip', next));
    }
  }
}
