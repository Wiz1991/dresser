import { type Availability, formatDryTime } from '../../../../domain/laundry/availability.ts';
import { needsDryCleaning } from '../../../../domain/laundry/care.ts';
import { getLoad } from '../../../../domain/laundry/loads.ts';
import { addDays, DAY, getDayName, getLocalDate } from '../../../../domain/time.ts';
import type { Item } from '../../../../domain/types.ts';
import { formatSoon } from '../../lib/words.ts';

const PROPER_NAME =
  /^(oxford|breton|chelsea|cuban|harris|aran|harrington|fair isle|bermuda|panama|derby|chesterfield)\b/i;

const STAYS_CAPITAL = /^(T-|[A-Z]{2}|[A-Z]\d)/;

function lowercaseFirst(text: string) {
  if (!text || PROPER_NAME.test(text) || STAYS_CAPITAL.test(text)) {
    return text;
  }

  return text[0].toLowerCase() + text.slice(1);
}

export function nameInSentence(item: Item) {
  const colour = (item.colour ?? '').trim().toLowerCase();
  const name = item.name || 'item';
  const isColourKnown = !colour || name.toLowerCase().includes(colour);
  return isColourKnown ? lowercaseFirst(name) : `${colour} ${lowercaseFirst(name)}`;
}

function formatDay(day: Date, hasMonth: boolean) {
  const options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric' };

  if (hasMonth) {
    options.month = 'short';
  }

  return day.toLocaleDateString('en-GB', options).replace(',', '');
}

export function formatDateSpan(from: number, days: number) {
  const first = getLocalDate(from);
  const last = getLocalDate(addDays(from, days - 1));

  if (days === 1) {
    return formatDay(first, true);
  }

  return `${formatDay(first, first.getMonth() !== last.getMonth())} – ${formatDay(last, true)}`;
}

export function toTimeValue(at: number) {
  const date = getLocalDate(at);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export const formatWeather = (weather: { temp: number; rain?: boolean }) =>
  `${Math.round(weather.temp)}°${weather.rain ? ', rain' : ''}`;

export const isDueSoon = (at: number, now: number) => at < now + DAY;

const CLEANING: Partial<Record<string, string>> = { clean: 'Dry clean', wipe: 'Wipe clean' };

export const describeWashBy = (item: Item, deadline: number) =>
  `${CLEANING[getLoad(item)] ?? 'Wash'} by ${formatSoon(deadline)}`;

export function describeAvailability(availability: Availability, item: Item) {
  const { k: answer, by: deadline, from } = availability;
  if (answer === 'wash') {
    return describeWashBy(item, deadline!);
  }
  if (answer === 'no') {
    return from ? 'Not ready' : 'Away';
  }
  if (!from) {
    return '';
  }

  return needsDryCleaning(item) ? `Back ${getDayName(from)}` : `Dry ${formatDryTime(from)}`;
}
