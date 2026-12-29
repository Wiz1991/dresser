import { getLocalDate, HOUR } from '../../../../domain/time.ts';
import type { Forecast, Hour } from '../../../../domain/types.ts';
import { describeSky, isSnow } from './sky-kinds.ts';

const LEAST_RAIN_MM = 0.2;
const LIKELY_PERCENT = 40;

export const formatDegrees = (temperature: number) => `${Math.round(temperature)}°`;

export const formatHour = (at: number) => getLocalDate(at).getHours().toString().padStart(2, '0');

export const toDayKey = (at: number) => getLocalDate(at).toLocaleDateString('sv');

const isWet = (hour: Hour) => hour.rain >= LEAST_RAIN_MM && (hour.chance ?? 100) >= LIKELY_PERCENT;

export function describeRain(forecast: Forecast, now: number): string {
  const midnight = getLocalDate(now).setHours(24, 0, 0, 0);
  const wetHours = forecast.hours.filter(
    hour => hour.at + HOUR > now && hour.at < midnight && isWet(hour),
  );
  if (!wetHours.length) {
    return '';
  }

  const word = wetHours.some(isSnow) ? 'Snow' : 'Rain';
  const start = wetHours[0].at;
  const firstGap = wetHours.findIndex(
    (hour, index) => index > 0 && hour.at - wetHours[index - 1].at > HOUR * 1.5,
  );
  const lastHour = firstGap < 0 ? wetHours.at(-1)! : wetHours[firstGap - 1];
  const end = lastHour.at + HOUR;
  const isUntilMidnight = end >= midnight;

  if (start <= now) {
    return isUntilMidnight
      ? `${word} for the rest of the day`
      : `${word} until ${formatHour(end)}:00`;
  }

  return isUntilMidnight
    ? `${word} from ${formatHour(start)}:00`
    : `${word} ${formatHour(start)}:00 to ${formatHour(end)}:00`;
}

export function listHoursAhead(forecast: Forecast, now: number, count: number): Hour[] {
  const hours = forecast.hours.filter(hour => hour.at + HOUR > now).slice(0, count);
  const isFresh = Math.abs(now - forecast.fetched) < 2 * HOUR;
  if (!hours.length || !isFresh || !forecast.now) {
    return hours;
  }

  const [first, ...rest] = hours;
  return [{ ...first, ...forecast.now, rain: first.rain, at: first.at }, ...rest];
}

export function summariseWeather(forecast: Forecast, now: number) {
  const sky = listHoursAhead(forecast, now, 1)[0] ?? forecast.now;
  const today = forecast.days.find(day => day.date === toDayKey(now)) ?? forecast.days[0];

  return {
    sky,
    temperature: formatDegrees(sky.temp),
    word: describeRain(forecast, now) || describeSky(sky),
    range: today && { low: formatDegrees(today.min), high: formatDegrees(today.max) },
  };
}
