import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getTripWeather } from '../../../server/features/planning/trip-temperature.ts';
import {
  fetchForecast,
  getForecastDays,
  searchPlaces,
} from '../../../server/features/planning/weather-source.ts';
import { checkServerSettings } from '../../../server/server-settings.ts';
import { startFakeMetNorway } from '../../fakes/met-norway.ts';
import { december, setClock } from '../../fixtures/december.ts';
import { startDresser } from '../../fixtures/dresser.ts';
import { withEnv } from '../../fixtures/environment.ts';

const HOUR = 36e5;

let weather: Awaited<ReturnType<typeof startFakeMetNorway>>;
let folder: string;
let latitude = 51;

beforeEach(async () => {
  setClock(december(22, 9));
  latitude += 0.05;
  folder = mkdtempSync(join(tmpdir(), 'dresser-towns-'));
  weather = await startFakeMetNorway();
  withEnv({ ...weather.env, DATA_DIR: folder });
});

afterEach(async () => {
  await weather.close();
  rmSync(folder, { recursive: true, force: true });
});

const getForecast = () => fetchForecast(latitude, -0.12, 'London');
const forecastRequests = () => weather.requests.filter(({ url }) => url.includes('forecast'));

describe('the forecast of MET Norway', () => {
  it('has the hours and nine days in the time of the place', async () => {
    const forecast = await getForecast();

    expect(forecast).toMatchObject({
      source: 'met-norway',
      tz: 'Europe/London',
      now: { temp: 7, wind: 18, humidity: 80, code: 3, rain: false },
    });

    expect(forecast.now.feels).toBeLessThan(7);
    expect(getForecastDays()).toBe(9);
    expect(forecast.days).toHaveLength(9);
    expect(forecast.days[0]).toMatchObject({ date: '2026-12-22', min: 7, max: 7 });
    expect(new Date(forecast.days[1].sunrise!).getUTCHours()).toBe(8);

    const gaps = forecast.hours.slice(1).map((hour, i) => hour.at - forecast.hours[i].at);

    expect(new Set(gaps), 'every hour, also where there is one step for six').toEqual(
      new Set([HOUR]),
    );
  });

  it('reaches the highest of six hours between the steps', async () => {
    const { days } = await getForecast();

    expect(days[5]).toMatchObject({ min: 7, max: 11 });
  });

  it('spreads the rain of six hours and gives the chance where it is known', async () => {
    weather.sky.rain = 0.5;
    weather.sky.symbol = 'heavyrainshowers_day';
    weather.sky.chance = 71.4;

    const { days, now } = await getForecast();

    expect(now).toMatchObject({ rain: true, code: 82, chance: 71 });
    expect(days[1].rain).toBe(12);
    expect(days[5].rain).toBe(12);
  });

  it.each([
    ['clearsky_night', 0],
    ['fair_day', 1],
    ['partlycloudy_day', 2],
    ['fog', 45],
    ['lightrain', 61],
    ['rainshowers_day', 81],
    ['heavysleetshowers_day', 69],
    ['lightsnow', 71],
    ['snowshowers_day', 86],
    ['lightssnowshowersandthunder_day', 95],
  ])('reads %s', async (symbol, code) => {
    weather.sky.symbol = symbol;

    expect((await getForecast()).now.code).toBe(code);
  });

  it('is asked for as MET Norway wants it', async () => {
    await getForecast();
    await getForecast();
    expect(forecastRequests(), 'not again before it expires').toHaveLength(1);
    expect(forecastRequests()[0].headers['user-agent']).toBe('Komoda (someone@home.test)');

    setClock(december(22, 10));
    await getForecast();
    expect(forecastRequests()[1].headers['if-modified-since']).toBeTruthy();
  });

  it('says what to do when the contact is refused', async () => {
    withEnv({ WEATHER_CONTACT: 'you@example.com' });

    await expect(getForecast()).rejects.toMatchObject({ code: 'weather_refused' });
  });

  it('keeps the hours of today that are over', async () => {
    await getForecast();
    weather.sky.temp = 12;
    setClock(december(22, 13));

    expect((await getForecast()).days[0]).toMatchObject({ min: 7, max: 12 });
  });
});

describe('the usual weather from weather stations', () => {
  it('comes from the nearest one with enough days, corrected for its height', async () => {
    const usual = await getTripWeather(null, 38.73, -9.15, december(22, 9) + 90 * 24 * HOUR, 5);

    expect(usual).toMatchObject({ kind: 'usual', min: 11, max: 21, rain: true });
    expect(weather.requests.some(({ url }) => url.includes('LISBON'))).toBe(true);
    expect(weather.requests.some(({ url }) => url.includes('FARAWAY'))).toBe(false);
  });

  it('says so where there is no station', async () => {
    const asked = getTripWeather(null, -50, 80, december(22, 9) + 90 * 24 * HOUR, 5);

    await expect(asked).rejects.toMatchObject({ code: 'weather_down' });
  });
});

describe('towns from the list on the server', () => {
  const findFirst = async (name: string) => (await searchPlaces(name))[0];

  it.each([
    ['Lisb', 'Lisbon', 'Portugal'],
    ['lisboa', 'Lisbon', 'Portugal'],
    ['York', 'York', 'United Kingdom'],
    ['lodz', 'Łódź', 'Poland'],
    ['Santorini', 'Santorini Island', 'Greece'],
    ['Tenerife', 'Tenerife', 'Spain'],
    ['Kopaonik', 'Kopaonik', 'Serbia'],
  ])('finds %s', async (typed, name, country) => {
    expect(await findFirst(typed)).toMatchObject({ name, country });
  });

  it('has the region, unless it is called the same', async () => {
    expect(await findFirst('London')).toMatchObject({ region: 'England', code: 'GB' });
    expect(await findFirst('Lisbon')).not.toHaveProperty('region');
  });

  it('is empty for one letter and for a town that does not exist', async () => {
    expect(await searchPlaces('x')).toEqual([]);
    expect(await searchPlaces('Qwertyville')).toEqual([]);
  });
});

describe('with WEATHER=met-norway', () => {
  it('Today and the settings show it', async () => {
    const dresser = await startDresser({ modules: ['planner', 'system'] });

    try {
      await dresser.patch('/api/settings', { place: { name: 'London', lat: latitude, lon: 0 } });
      await dresser.jobsDone();

      expect((await dresser.state()).forecast).toMatchObject({ source: 'met-norway' });
      expect((await dresser.get('/api/system')).body.data.weather).toBe('met-norway');
    } finally {
      await dresser.close();
    }
  });

  it.each([
    [{ WEATHER_CONTACT: '' }, /needs WEATHER_CONTACT/],
    [{ WEATHER: 'yr' }, /open-meteo or met-norway/],
  ])('does not start with %o', (settings, reason) => {
    withEnv(settings);

    expect(checkServerSettings).toThrow(reason);
  });
});
