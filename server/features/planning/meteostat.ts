import { gunzipSync } from 'node:zlib';
import { DAY } from '../../../domain/time.ts';
import { getApparent, getVapour } from './apparent.ts';
import { findNearestTown, findStations, getDistance, type Station } from './towns.ts';
import {
  createWeatherDownError,
  PAST,
  type PastWeather,
  request,
  roundCoordinate,
} from './weather-request.ts';

type Span = [start: string, end: string];
type Measured = Partial<Record<'temp' | 'tmin' | 'tmax' | 'rhum' | 'prcp' | 'wspd', number>>;

const STATIONS_TRIED = 5;
const ENOUGH_DAYS = 0.6;
const METRES_LIKE_ONE_KM = 10;
const COOLER_PER_METRE = 0.0065;
const KMH_IN_MS = 3.6;

export async function fetchStationPast(
  lat: number,
  lon: number,
  spans: Span[],
): Promise<PastWeather> {
  const spot = { lat: roundCoordinate(lat), lon: roundCoordinate(lon) };
  const elevation = (await findNearestTown(spot))?.elevation;
  const heightAbove = (station: Station) => (elevation ?? station.elevation) - station.elevation;

  const farness = (station: Station) =>
    getDistance(spot, station) + Math.abs(heightAbove(station)) / METRES_LIKE_ONE_KM;

  const stations = (await findStations(spot)).sort((one, other) => farness(one) - farness(other));
  const dates = spans.flatMap(listDates);
  const past = Object.fromEntries(PAST.map(name => [name, []])) as unknown as PastWeather;

  for (const station of stations.slice(0, STATIONS_TRIED)) {
    const days = await getMeasuredDays(station, dates);
    const isEnough = (values: number[]) => values.length >= dates.length * ENOUGH_DAYS;
    const rain = days.flatMap(day => day.prcp ?? []);

    if (!past.precipitation_sum.length && isEnough(rain)) {
      past.precipitation_sum = rain;
    }

    if (!past.temperature_2m_max.length) {
      const temperatures = getTemperatures(days, heightAbove(station) * COOLER_PER_METRE);

      if (isEnough(temperatures.temperature_2m_max)) {
        Object.assign(past, temperatures);
      }
    }

    if (past.temperature_2m_max.length && past.precipitation_sum.length) {
      break;
    }
  }

  return past;
}

function getTemperatures(days: Measured[], cooler: number) {
  const complete = days.flatMap(({ tmax, tmin, ...day }) =>
    tmax === undefined || tmin === undefined
      ? []
      : [{ ...day, high: tmax - cooler, low: tmin - cooler }],
  );

  const felt = complete.flatMap(({ temp, high, rhum, wspd }) => {
    if (temp === undefined || rhum === undefined || wspd === undefined) {
      return [];
    }

    const mean = temp - cooler;
    const wind = wspd / KMH_IN_MS;
    const vapour = getVapour(mean, rhum);

    return [
      {
        high: getApparent({ temp: high, vapour, wind }, 'day'),
        mean: getApparent({ temp: mean, vapour, wind }, 'both'),
      },
    ];
  });

  return {
    temperature_2m_max: complete.map(day => day.high),
    temperature_2m_min: complete.map(day => day.low),
    apparent_temperature_max: felt.map(day => day.high),
    apparent_temperature_mean: felt.map(day => day.mean),
  };
}

function listDates([start, end]: Span) {
  const first = Date.parse(start);
  const count = Math.round((Date.parse(end) - first) / DAY) + 1;

  return Array.from({ length: count }, (_, index) =>
    new Date(first + index * DAY).toISOString().slice(0, 10),
  );
}

async function getMeasuredDays({ id }: Station, dates: string[]): Promise<Measured[]> {
  const years = [...new Set(dates.map(date => date.slice(0, 4)))];
  const files = await Promise.all(years.map(year => getYear(id, year)));
  const byDate = new Map(files.flat());
  return dates.flatMap(date => byDate.get(date) ?? []);
}

async function getYear(id: string, year: string): Promise<[date: string, day: Measured][]> {
  const base = (process.env.METEOSTAT_BASE_URL || 'https://data.meteostat.net').replace(/\/$/, '');
  const response = await request(`${base}/daily/${year}/${id}.csv.gz`);
  if (response.status === 404) {
    return [];
  }
  if (!response.ok) {
    throw createWeatherDownError();
  }

  const text = gunzipSync(Buffer.from(await response.arrayBuffer())).toString();
  const [head, ...rows] = text.trim().split('\n');
  const names = head.split(',');

  return rows.map(row => {
    const day = Object.fromEntries(row.split(',').map((cell, column) => [names[column], cell]));
    const date = [day.year, day.month.padStart(2, '0'), day.day.padStart(2, '0')].join('-');
    return [date, readNumbers(day)];
  });
}

const readNumbers = (day: Record<string, string>): Measured =>
  Object.fromEntries(
    ['temp', 'tmin', 'tmax', 'rhum', 'prcp', 'wspd']
      .filter(name => day[name])
      .map(name => [name, Number(day[name])]),
  );
