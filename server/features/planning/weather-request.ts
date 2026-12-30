import { AppError } from '../../../domain/app-error.ts';

export interface Place {
  name: string;
  lat: number;
  lon: number;
  country: string;
  region?: string;
  code?: string;
}

export const PAST = [
  'temperature_2m_max',
  'temperature_2m_min',
  'apparent_temperature_max',
  'apparent_temperature_mean',
  'precipitation_sum',
] as const;

export type PastWeather = Record<(typeof PAST)[number], number[]>;

export const roundCoordinate = (degrees: number) => +degrees.toFixed(2);

export const createWeatherDownError = () =>
  new AppError(
    502,
    'weather_down',
    'The weather service didn’t answer. You see the last forecast.',
  );

export async function request(url: string, headers: Record<string, string> = {}) {
  try {
    return await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      headers: { 'user-agent': 'dresser', ...headers },
    });
  } catch {
    throw createWeatherDownError();
  }
}

export async function getJson<T>(url: string): Promise<T> {
  const response = await request(url, { accept: 'application/json' });
  const answer = (await response.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (!response.ok || !answer || answer.error) {
    throw createWeatherDownError();
  }

  return answer;
}
