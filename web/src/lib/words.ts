import { getStatusAfterWearing } from '../../../domain/clothes/cloth.ts';
import { capitalise } from '../../../domain/clothes/names.ts';
import { getDryingText, getLocation, isWorn } from '../../../domain/laundry/availability.ts';
import { getCareRules, needsDryCleaning } from '../../../domain/laundry/care.ts';
import { getMaxDryerHeat } from '../../../domain/laundry/dryer.ts';
import { getDaysBetween, getLocalDate } from '../../../domain/time.ts';
import type { Care, Item, Settings, State } from '../../../domain/types.ts';

export { capitalise };

const format = (time: number, options: Intl.DateTimeFormatOptions) =>
  getLocalDate(time).toLocaleString('en-GB', options);

export const getDaysUntil = (time: number) => getDaysBetween(Date.now(), time);

export const formatTimeOfDay = (time: number) =>
  format(time, { hour: '2-digit', minute: '2-digit' });

export function formatDay(time: number) {
  const daysUntil = getDaysUntil(time);

  if (daysUntil === 0) {
    return 'today';
  }
  if (daysUntil === 1) {
    return 'tomorrow';
  }
  if (daysUntil === -1) {
    return 'yesterday';
  }
  if (daysUntil > 1 && daysUntil < 7) {
    return format(time, { weekday: 'long' });
  }

  return format(time, { weekday: 'short', day: 'numeric', month: 'short' });
}

export const formatDayAndTime = (time: number) => `${formatDay(time)} at ${formatTimeOfDay(time)}`;

export function formatSoon(time: number) {
  const daysUntil = getDaysUntil(time);

  if (daysUntil <= 0) {
    return formatTimeOfDay(time);
  }
  if (daysUntil < 7) {
    return format(time, { weekday: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  }

  return formatDay(time);
}

export function formatFullDate(time: number) {
  const daysUntil = getDaysUntil(time);

  if (daysUntil === 0) {
    return 'Today';
  }
  if (daysUntil === 1) {
    return 'Tomorrow';
  }

  return format(time, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
}

export const formatCount = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

export function formatMoney(amount: number | undefined, currency = '') {
  if (amount === undefined) {
    return '';
  }

  if (!/^[A-Z]{3}$/i.test(currency)) {
    return `${amount} ${currency}`.trim();
  }

  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    minimumFractionDigits: amount % 1 ? 2 : 0,
  }).format(amount);
}

function describeWash(care: Care) {
  const temperature = care.temp ?? 30;

  switch (care.wash) {
    case 'dryclean':
      return 'Dry clean only';
    case 'wipe':
      return 'Wipe clean, do not wash';
    case 'wool':
      return `Wool wash at ${temperature}°`;
    case 'hand':
      return 'Hand wash';
    default:
      return `Machine wash at ${temperature}°${care.mild ? ', gentle' : ''}`;
  }
}

function describeDrying(item: Item, care: Care) {
  if (getMaxDryerHeat(item)) {
    return care.heat === 2 ? 'Tumble dry' : 'Tumble dry low';
  }
  if (item.careRules?.some(rule => rule === 'dry-flat' || rule === 'line-dry')) {
    return '';
  }

  return care.wash === 'wool' ? 'Dry flat' : 'Line dry';
}

export function getCareText(item: Item) {
  const care = getCareRules(item);
  const lines = [describeWash(care)];

  if (care.wash !== 'wipe' && care.wash !== 'dryclean') {
    lines.push(describeDrying(item, care));
  }
  if (care.iron) {
    lines.push(care.iron > 1 ? 'Iron on medium' : 'Iron cool');
  }
  if (!care.bleach && care.wash !== 'wipe') {
    lines.push('Do not bleach');
  }

  return lines.filter(Boolean);
}

function getShortWashText(care: Care) {
  const temperature = `${care.temp ?? 30}°`;

  if (care.wash === 'hand') {
    return 'Hand wash';
  }
  if (care.wash === 'wool') {
    return `${temperature} wool`;
  }

  return care.mild ? `${temperature} gentle` : temperature;
}

function getShortDryingText(care: Care) {
  if (care.tumble) {
    return 'tumble dry';
  }

  return care.wash === 'wool' ? 'dry flat' : 'line dry';
}

export function getShortCareText(item: Item) {
  const care = getCareRules(item);

  if (care.wash === 'dryclean') {
    return 'Dry clean';
  }
  if (care.wash === 'wipe') {
    return 'Wipe clean';
  }

  return `${getShortWashText(care)}, ${getShortDryingText(care)}`;
}

function getAwayText(item: Item) {
  if (item.status === 'packed') {
    return 'Packed';
  }

  return item.status === 'repair' ? 'Repair' : 'Away';
}

export function getStatusText(item: Item, settings?: Settings) {
  const now = Date.now();
  const location = getLocation(item, now, settings);

  switch (location.k) {
    case 'washing':
    case 'drying': {
      const dryingText = getDryingText([item], now, settings);
      return needsDryCleaning(item) ? `Cleaner, b${dryingText.slice(1)}` : dryingText;
    }
    case 'basket':
      return 'Laundry';
    case 'away':
      return getAwayText(item);
  }

  if (getStatusAfterWearing(item) === 'wardrobe') {
    return '';
  }

  return isWorn(item, now, settings) ? 'Worn' : 'Clean';
}

export const getWornNote = (item: Item, state: Pick<State, 'now' | 'settings'>) =>
  isWorn(item, state.now, state.settings) ? `Worn ${item.wears}×` : '';

export const getCostPerWear = (item: Item) =>
  item.price === undefined ? undefined : item.price / Math.max(1, item.total);

export const hasAbility = (state: State, ability: keyof NonNullable<State['can']>) =>
  !!state.can?.[ability];

export const isSwitchedOff = (
  { can }: Pick<State, 'can'>,
  service: 'assistant' | 'gmail' | 'googleCalendar' | 'pinterest',
) => can?.[service] === false;
