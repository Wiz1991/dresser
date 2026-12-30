import { AppError } from '../../../domain/app-error.ts';
import {
  createLocalTime,
  DAY,
  getDaysBetween,
  getLocalDate,
  HOUR,
  toDayKey,
} from '../../../domain/time.ts';
import type { Trip } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { getLocalTime, isDaytime } from './dates.ts';
import { roundCoordinate } from './weather-request.ts';
import { fetchForecast, fetchPast, getForecastDays } from './weather-source.ts';

const YEARS_AVERAGED = 5;
const WET_DAY = 1;
const RAINY_SHARE = 0.25;

export interface TripWeather {
  temp: number;
  min: number;
  max: number;
  rain: boolean;
  kind: 'forecast' | 'usual';
}

type Stay = Record<'lat' | 'lon' | 'from' | 'days', number>;
type LocatedTrip = Trip & Stay;

export const hasCoordinates = (trip: Trip): trip is LocatedTrip =>
  trip.lat !== undefined && trip.lon !== undefined;

const getMean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

const isRainy = (rainByDay: number[]) =>
  rainByDay.filter(rain => rain >= WET_DAY).length / Math.max(1, rainByDay.length) >= RAINY_SHARE;

const stayKey = ({ lat, lon, from, days }: Stay) =>
  [roundCoordinate(lat), roundCoordinate(lon), getLocalDate(from).toDateString(), days].join();

const shown = new Map<string, TripWeather>();

export async function getTripWeather(
  context: AppContext | null,
  lat: number,
  lon: number,
  from: number,
  days: number,
  now = Date.now(),
): Promise<TripWeather> {
  const stay = { lat, lon, from, days };
  const weather = await lookUp(context, stay, now);
  shown.set(stayKey(stay), weather);

  if (shown.size > 200) {
    shown.delete(shown.keys().next().value!);
  }

  return weather;
}

const lookUp = async (context: AppContext | null, stay: Stay, now = Date.now()) =>
  (await getForecastFor(stay, now)) ?? (await getUsualFor(context, stay, now));

async function getForecastFor(stay: Stay, now: number): Promise<TripWeather | null> {
  const start = Math.max(stay.from, now);
  const daysAhead = getDaysBetween(now, start);
  const daysGone = Math.max(0, Math.floor((now - stay.from) / DAY));
  const daysLeft = Math.max(1, stay.days - daysGone);
  const daysCovered = Math.min(daysLeft, getForecastDays() - daysAhead);
  if (daysCovered <= 0 || daysCovered < daysLeft / 2) {
    return null;
  }

  const forecast = await fetchForecast(stay.lat, stay.lon, '', getForecastDays(), now);
  const { dateOf, hourOf } = getLocalTime(forecast.tz);
  const firstDate = dateOf(start);
  const firstIndex = forecast.days.findIndex(day => day.date === firstDate);
  const days = firstIndex < 0 ? [] : forecast.days.slice(firstIndex, firstIndex + daysLeft);
  if (days.length < daysLeft / 2) {
    return null;
  }

  const dates = new Set(days.map(day => day.date));
  const daytime = forecast.hours.filter(
    hour => dates.has(dateOf(hour.at)) && isDaytime(hourOf(hour.at)),
  );

  return {
    temp: Math.round(getMean(daytime.map(hour => hour.feels))),
    min: Math.round(Math.min(...days.map(day => day.min))),
    max: Math.round(Math.max(...days.map(day => day.max))),
    rain: isRainy(days.map(day => day.rain)),
    kind: 'forecast',
  };
}

async function getUsualFor(
  context: AppContext | null,
  stay: Stay,
  now: number,
): Promise<TripWeather> {
  const { lat, lon, days } = stay;
  const start = getLocalDate(stay.from);
  const key = `${roundCoordinate(lat)},${roundCoordinate(lon)},${start.getMonth() + 1}-${start.getDate()},${days}`;
  const stored =
    context?.store.getValue<Record<string, TripWeather & { at: number }>>('usual') ?? {};
  const known = stored[key];

  if (known && now - known.at < 60 * DAY) {
    const { at: _, ...weather } = known;
    return weather;
  }

  const past = await fetchPast(lat, lon, getSameDatesInPastYears(start, days, now));
  const highs = past.temperature_2m_max;
  const lows = past.temperature_2m_min;

  if (!highs.length || !lows.length) {
    throw new AppError(
      502,
      'weather_down',
      'The weather service didn’t answer. Try again in a moment, or set the temperature yourself.',
    );
  }

  const feltHighs = past.apparent_temperature_max;
  const feltMeans = past.apparent_temperature_mean;

  const weather: TripWeather = {
    temp: Math.round(
      feltHighs.length && feltMeans.length
        ? (getMean(feltHighs) + getMean(feltMeans)) / 2
        : getMean(highs) * 0.75 + getMean(lows) * 0.25,
    ),
    min: Math.round(getMean(lows)),
    max: Math.round(getMean(highs)),
    rain: isRainy(past.precipitation_sum),
    kind: 'usual',
  };

  context?.store.setValue(
    'usual',
    Object.fromEntries([...Object.entries(stored).slice(-40), [key, { ...weather, at: now }]]),
  );

  return weather;
}

function getSameDatesInPastYears(start: Date, days: number, now: number) {
  const getNoon = (yearsBack: number, dayOffset: number) =>
    createLocalTime(
      start.getFullYear() - yearsBack,
      start.getMonth(),
      start.getDate() + dayOffset,
      12,
    );

  const spans: [start: string, end: string][] = [];

  for (let yearsBack = 1; spans.length < YEARS_AVERAGED; yearsBack++) {
    const end = getNoon(yearsBack, days + 2);
    if (end < now - 7 * DAY) {
      spans.push([toDayKey(getNoon(yearsBack, -3)), toDayKey(end)]);
    }
  }

  return spans;
}

export function keepLookedUpWeather({ store }: AppContext) {
  for (const trip of store.getAll('trip')) {
    if (!hasCoordinates(trip)) {
      continue;
    }

    const key = stayKey(trip);
    if (trip.weather?.key === key && !trip.weather.set) {
      continue;
    }

    const weather = shown.get(key);

    if (weather && trip.temp === weather.temp && !!trip.rain === weather.rain) {
      store.change(() =>
        store.save('trip', {
          ...trip,
          rain: weather.rain,
          weather: { ...weather, key, at: Date.now() },
        }),
      );
    }
  }
}

const getTypedByPerson = ({ temp, rain, weather }: Trip) => ({
  temp: temp !== undefined && (!!weather?.set?.temp || temp !== weather?.temp),
  rain: rain !== undefined && (!!weather?.set?.rain || rain !== weather?.rain),
});

const tripsToFill = ({ store }: AppContext, now = Date.now()) =>
  store
    .getAll('trip')
    .filter(hasCoordinates)
    .filter(trip => {
      if (trip.state === 'done' || trip.from + trip.days * DAY <= now) {
        return false;
      }

      const typed = getTypedByPerson(trip);
      return !typed.temp || !typed.rain;
    });

const isFilled = (trip: LocatedTrip) =>
  trip.temp !== undefined && trip.rain !== undefined && trip.weather?.key === stayKey(trip);

export const needsFill = (context: AppContext) =>
  tripsToFill(context).some(trip => !isFilled(trip));

export async function updateTripTemperatures(context: AppContext, onlyNew = false) {
  keepLookedUpWeather(context);

  for (const trip of tripsToFill(context)) {
    if (isFilled(trip) && (onlyNew || Date.now() - trip.weather!.at < 3 * HOUR)) {
      continue;
    }

    let weather: TripWeather;

    try {
      weather = await lookUp(context, trip);
    } catch (error) {
      context.log.warn({ err: (error as Error).message }, 'trip weather');
      continue;
    }

    const tripNow = context.store.get('trip', trip.id);
    if (!tripNow || !hasCoordinates(tripNow) || stayKey(tripNow) !== stayKey(trip)) {
      continue;
    }

    saveWeather(context, tripNow, weather);
  }
}

function saveWeather({ store }: AppContext, trip: LocatedTrip, weather: TripWeather) {
  const key = stayKey(trip);
  const typed = getTypedByPerson(trip);

  const next: Trip = {
    ...trip,
    temp: typed.temp ? trip.temp : weather.temp,
    rain: typed.rain ? trip.rain : weather.rain,
    weather: {
      ...weather,
      key,
      at: Date.now(),
      ...((typed.temp || typed.rain) && { set: typed }),
    },
  };

  const isSame =
    trip.temp === next.temp &&
    trip.rain === next.rain &&
    trip.weather?.key === key &&
    trip.weather.kind === weather.kind &&
    trip.weather.min === weather.min &&
    trip.weather.max === weather.max;

  if (isSame) {
    store.save('trip', next);
  } else {
    store.change(() => store.save('trip', next));
  }
}
