import { LRUCache } from 'lru-cache';
import * as SunCalc from 'suncalc';
import { AppError } from '../../../domain/app-error.ts';
import { DAY, HOUR } from '../../../domain/time.ts';
import type { Forecast, Hour, Sky } from '../../../domain/types.ts';
import { getApparent, getVapour } from './apparent.ts';
import { getLocalTime } from './dates.ts';
import { findNearestTown } from './towns.ts';
import { createWeatherDownError, type Place, request, roundCoordinate } from './weather-request.ts';

type Details = Record<string, number | undefined>;

interface Period {
  summary?: { symbol_code?: string };
  details?: Details;
}

interface Step {
  time: string;
  data: {
    instant: { details: Details };
    next_1_hours?: Period;
    next_6_hours?: Period;
  };
}

interface Answer {
  steps: Step[];
  earlier: Step[];
  expires: number;
  lastModified: string | null;
}

type Spot = Pick<Place, 'lat' | 'lon'>;

const RAINING_MM = 0.3;
const KMH_IN_MS = 3.6;
const LEAST_HOURS = 20;

const answers = new LRUCache<string, Answer>({ max: 500 });
const running = new Map<string, Promise<Answer>>();

const getTime = (step: Step) => Date.parse(step.time);

function getAnswer({ lat, lon }: Spot, now: number): Promise<Answer> {
  const query = `lat=${roundCoordinate(lat)}&lon=${roundCoordinate(lon)}`;
  const known = answers.get(query);
  if (known && now < known.expires) {
    return Promise.resolve(known);
  }

  const asked = running.get(query) ?? ask(query, now, known).finally(() => running.delete(query));
  running.set(query, asked);
  return asked;
}

async function ask(query: string, now: number, known?: Answer): Promise<Answer> {
  const base = (process.env.MET_NORWAY_BASE_URL || 'https://api.met.no').replace(/\/$/, '');

  const response = await request(`${base}/weatherapi/locationforecast/2.0/complete?${query}`, {
    accept: 'application/json',
    'user-agent': `Komoda (${process.env.WEATHER_CONTACT?.trim()})`,
    ...(known?.lastModified && { 'if-modified-since': known.lastModified }),
  });

  const expires = Date.parse(response.headers.get('expires') ?? '') || now + HOUR / 2;

  if (known && response.status === 304) {
    return keepAnswer(query, { ...known, expires });
  }

  if (response.status === 403) {
    throw new AppError(
      502,
      'weather_refused',
      'MET Norway refuses this server. Check WEATHER_CONTACT in its settings.',
    );
  }

  const body = (await response.json().catch(() => null)) as {
    properties?: { timeseries?: Step[] };
  } | null;
  const steps = body?.properties?.timeseries;
  if (!response.ok || !steps?.length) {
    throw createWeatherDownError();
  }

  return keepAnswer(query, {
    steps,
    earlier: known ? getEarlierSteps(known, getTime(steps[0])) : [],
    expires,
    lastModified: response.headers.get('last-modified'),
  });
}

function keepAnswer(query: string, answer: Answer) {
  answers.set(query, answer);
  return answer;
}

const getEarlierSteps = ({ earlier, steps }: Answer, start: number) =>
  [...earlier, ...steps].filter(step => getTime(step) < start && getTime(step) > start - DAY);

const findStepAt = (steps: Step[], now: number) =>
  steps.findLast(step => getTime(step) <= now) ?? steps[0];

export async function getTemperature(spot: Spot) {
  const now = Date.now();
  const { steps } = await getAnswer(spot, now);
  return findStepAt(steps, now).data.instant.details.air_temperature;
}

export async function fetchForecast(
  lat: number,
  lon: number,
  place: string,
  days = 9,
  now = Date.now(),
): Promise<Forecast & { tz: string }> {
  const spot = { lat, lon };

  const [{ steps, earlier }, town] = await Promise.all([
    getAnswer(spot, now),
    findNearestTown(spot),
  ]);

  const tz = town?.zone ?? 'UTC';
  const hours = readHours([...earlier, ...steps], spot);
  const thisHour = hours.findLast(hour => hour.at <= now) ?? hours[0];
  if (!thisHour) {
    throw createWeatherDownError();
  }

  const { rain, at: _, ...air } = thisHour;
  const humidity = findStepAt(steps, now).data.instant.details.relative_humidity;

  return {
    source: 'met-norway',
    place,
    fetched: now,
    tz,
    hours,
    now: {
      ...air,
      rain: rain >= RAINING_MM,
      ...(humidity !== undefined && { humidity: Math.round(humidity) }),
    },
    days: readDays(hours, spot, tz, now).slice(0, days),
  };
}

const roundTo = (value: number, digits: number) => +value.toFixed(digits);

function readHours(steps: Step[], { lat, lon }: Spot): Hour[] {
  return steps.slice(0, -1).flatMap((step, index) => {
    const next = steps[index + 1];
    const start = getTime(step);
    const length = Math.round((getTime(next) - start) / HOUR);
    const isHourly = length === 1;
    const period = isHourly ? step.data.next_1_hours : step.data.next_6_hours;
    const rain = (period?.details?.precipitation_amount ?? 0) / (isHourly ? 1 : 6);

    return Array.from({ length }, (_, hour) => {
      const at = start + hour * HOUR;
      const isDark = SunCalc.getPosition(new Date(at), lat, lon).altitude < 0;
      const air = getAirBetween(step, next, hour / length);

      return {
        at,
        temp: roundTo(air.temp, 1),
        feels: roundTo(getApparent(air, isDark ? 'night' : 'day'), 1),
        rain: roundTo(rain, 2),
        wind: Math.round(air.wind * KMH_IN_MS),
        ...readSky(period),
        ...(isDark && { night: true }),
      };
    }).filter(hour => Number.isFinite(hour.temp));
  });
}

function getAirBetween(step: Step, next: Step, share: number) {
  const from = step.data.instant.details;
  const to = next.data.instant.details;

  const getBetween = (name: string, usual: number) => {
    const start = from[name] ?? usual;
    return start + ((to[name] ?? start) - start) * share;
  };

  const swing = share ? getSwing(step, next) * (1 - Math.abs(share * 2 - 1)) : 0;

  const temp = getBetween('air_temperature', Number.NaN) + swing;

  return {
    temp,
    vapour: getVapour(temp, getBetween('relative_humidity', 70)),
    wind: getBetween('wind_speed', 0),
  };
}

function getSwing(step: Step, next: Step) {
  const from = step.data.instant.details.air_temperature ?? 0;
  const to = next.data.instant.details.air_temperature ?? from;
  const { air_temperature_max: high = from, air_temperature_min: low = from } =
    step.data.next_6_hours?.details ?? {};

  const above = high - Math.max(from, to);
  const below = Math.min(from, to) - low;
  if (Math.max(above, below) <= 0) {
    return 0;
  }

  return (above >= below ? high : low) - (from + to) / 2;
}

const CODES: [pattern: RegExp, code: number][] = [
  [/thunder/, 95],
  [/^lightsleet/, 68],
  [/sleet/, 69],
  [/^lightsnowshowers/, 85],
  [/snowshowers/, 86],
  [/^lightsnow/, 71],
  [/^heavysnow/, 75],
  [/snow/, 73],
  [/^lightrainshowers/, 80],
  [/^heavyrainshowers/, 82],
  [/rainshowers/, 81],
  [/^lightrain/, 61],
  [/^heavyrain/, 65],
  [/rain/, 63],
  [/^fog/, 45],
  [/^cloudy/, 3],
  [/^partlycloudy/, 2],
  [/^fair/, 1],
  [/^clearsky/, 0],
];

function readSky(period?: Period): Sky {
  const symbol = period?.summary?.symbol_code ?? '';
  const code = CODES.find(([pattern]) => pattern.test(symbol))?.[1];
  const chance = period?.details?.probability_of_precipitation;

  return {
    ...(code !== undefined && { code }),
    ...(chance !== undefined && { chance: Math.round(chance) }),
  };
}

function readDays(hours: Hour[], spot: Spot, tz: string, now: number): Forecast['days'] {
  const { dateOf } = getLocalTime(tz);
  const today = dateOf(now);
  const byDate = Map.groupBy(hours, hour => dateOf(hour.at));

  return [...byDate]
    .filter(([date, all]) => date === today || (date > today && all.length >= LEAST_HOURS))
    .map(([date, all]) => ({
      date,
      ...summariseDay(all),
      ...getSun(all[0].at, spot, date, dateOf),
    }));
}

function summariseDay(hours: Hour[]) {
  const temperatures = hours.map(hour => hour.temp);
  const codes = hours.flatMap(hour => hour.code ?? []);
  const chances = hours.flatMap(hour => hour.chance ?? []);

  return {
    min: Math.min(...temperatures),
    max: Math.max(...temperatures),
    rain: roundTo(
      hours.reduce((sum, hour) => sum + hour.rain, 0),
      1,
    ),
    wind: Math.max(...hours.map(hour => hour.wind ?? 0)),
    ...(codes.length > 0 && { code: Math.max(...codes) }),
    ...(chances.length > 0 && { chance: Math.max(...chances) }),
  };
}

function getSun(at: number, { lat, lon }: Spot, date: string, dateOf: (time: number) => string) {
  const suns = [at, at + DAY / 2, at + DAY].map(time => SunCalc.getTimes(new Date(time), lat, lon));

  const findOn = (name: 'sunrise' | 'sunset') =>
    suns
      .flatMap(sun => sun[name]?.getTime() ?? [])
      .find(time => Number.isFinite(time) && dateOf(time) === date);

  const sunrise = findOn('sunrise');
  const sunset = findOn('sunset');

  return { ...(sunrise && { sunrise }), ...(sunset && { sunset }) };
}
