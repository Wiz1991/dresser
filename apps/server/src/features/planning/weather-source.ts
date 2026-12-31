import * as metNorway from './met-norway.ts';
import { fetchStationPast } from './meteostat.ts';
import * as openMeteo from './open-meteo.ts';
import { prepareTowns, searchTowns } from './towns.ts';

export const getWeatherSource = () =>
  process.env.WEATHER?.trim() === 'met-norway' ? 'met-norway' : 'open-meteo';

const isMetNorway = () => getWeatherSource() === 'met-norway';

export async function prepareWeather(storage: DurableObjectStorage) {
  if (isMetNorway()) {
    await prepareTowns(storage);
  }
}

export const getForecastDays = () => (isMetNorway() ? 9 : 16);

export const fetchForecast: typeof openMeteo.fetchForecast = (...request) =>
  isMetNorway() ? metNorway.fetchForecast(...request) : openMeteo.fetchForecast(...request);

export const getTemperature: typeof openMeteo.getTemperature = place =>
  isMetNorway() ? metNorway.getTemperature(place) : openMeteo.getTemperature(place);

export const fetchPast: typeof openMeteo.fetchPast = (...request) =>
  isMetNorway() ? fetchStationPast(...request) : openMeteo.fetchPast(...request);

export const searchPlaces: typeof openMeteo.searchPlaces = query =>
  isMetNorway() ? searchTowns(query) : openMeteo.searchPlaces(query);
