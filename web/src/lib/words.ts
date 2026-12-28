import { getStatusAfterWearing } from '../../../domain/clothes/cloth.ts';
import { capitalise } from '../../../domain/clothes/names.ts';
import { getDryingText, getLocation, isWorn } from '../../../domain/laundry/availability.ts';
import { getCareRules, needsDryCleaning } from '../../../domain/laundry/care.ts';
import { getMaxDryerHeat } from '../../../domain/laundry/dryer.ts';
import { daysBetween } from '../../../domain/time.ts';
import type { Item, Settings, State } from '../../../domain/types.ts';

export const formatDaysTo = (t: number) => daysBetween(Date.now(), t);
const F = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleString('en-GB', o);
export const formatTimeOfDay = (t: number) => F(t, { hour: '2-digit', minute: '2-digit' });
export const formatDay = (t: number) => {
  const g = formatDaysTo(t);
  return g === 0
    ? 'today'
    : g === 1
      ? 'tomorrow'
      : g === -1
        ? 'yesterday'
        : g > 1 && g < 7
          ? F(t, { weekday: 'long' })
          : F(t, { weekday: 'short', day: 'numeric', month: 'short' });
};
export const formatDayAndTime = (t: number) => `${formatDay(t)} at ${formatTimeOfDay(t)}`;
export const formatCount = (k: number, one: string, many = one + 's') =>
  `${k} ${k === 1 ? one : many}`;
export const formatMoney = (v: number | undefined, c = 'GBP') =>
  v === undefined
    ? ''
    : new Intl.NumberFormat('en-GB', {
        style: 'currency',
        currency: c,
        minimumFractionDigits: v % 1 ? 2 : 0,
      }).format(v);
export function getCareText(i: Item) {
  const care = getCareRules(i);
  const out: string[] = [];
  out.push(
    care.wash === 'dryclean'
      ? 'Dry clean only'
      : care.wash === 'wipe'
        ? 'Wipe clean, do not wash'
        : care.wash === 'wool'
          ? `Wool wash at ${care.temp ?? 30}°`
          : care.wash === 'hand'
            ? 'Hand wash'
            : `Machine wash at ${care.temp ?? 30}°${care.mild ? ', gentle' : ''}`,
  );
  if (care.wash !== 'wipe' && care.wash !== 'dryclean') {
    out.push(
      getMaxDryerHeat(i)
        ? care.heat === 2
          ? 'Tumble dry'
          : 'Tumble dry low'
        : i.careRules?.some(rule => rule === 'dry-flat' || rule === 'line-dry')
          ? ''
          : care.wash === 'wool'
            ? 'Dry flat'
            : 'Line dry',
    );
  }
  if (care.iron) {
    out.push(care.iron > 1 ? 'Iron on medium' : 'Iron cool');
  }
  if (!care.bleach && care.wash !== 'wipe') {
    out.push('Do not bleach');
  }
  return out.filter(Boolean);
}
/** "14:00" today, "Thu 14:00" after that. */
export const formatSoon = (t: number) =>
  formatDaysTo(t) <= 0
    ? formatTimeOfDay(t)
    : formatDaysTo(t) < 7
      ? F(t, { weekday: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '')
      : formatDay(t);
export const formatFullDate = (t: number) => {
  const g = formatDaysTo(t);
  return g === 0
    ? 'Today'
    : g === 1
      ? 'Tomorrow'
      : F(t, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
};
export function getStatusText(i: Item, settings?: Settings) {
  const location = getLocation(i, Date.now(), settings);
  if (location.k === 'washing' || location.k === 'drying') {
    return needsDryCleaning(i)
      ? 'Cleaner, b' + getDryingText([i], Date.now(), settings).slice(1)
      : getDryingText([i], Date.now(), settings);
  }
  if (location.k === 'basket') {
    return 'Laundry';
  }
  if (location.k === 'away') {
    return i.status === 'packed' ? 'Packed' : i.status === 'repair' ? 'Repair' : 'Away';
  }
  return getStatusAfterWearing(i) === 'wardrobe'
    ? ''
    : isWorn(i, Date.now(), settings)
      ? 'Worn'
      : 'Clean';
}
/** Said under a piece of an outfit only when it says something: how often it was worn since the last wash. */
export const getWornNote = (i: Item, s: Pick<State, 'now' | 'settings'>) =>
  isWorn(i, s.now, s.settings) ? `Worn ${i.wears}×` : '';
/** Price divided by times worn. Undefined while the price is unknown. */
export const getCostPerWear = (i: Item) =>
  i.price === undefined ? undefined : i.price / Math.max(1, i.total);
export { capitalise };
/** What this server can do with AI. A control for something it cannot do is left out. */
export const hasAbility = (state: State, k: keyof NonNullable<State['can']>) => !!state.can?.[k];
/** The care label in a few words: "30°, tumble dry". */
export function getShortCareText(i: Item): string {
  const care = getCareRules(i);
  if (care.wash === 'dryclean') {
    return 'Dry clean';
  }
  if (care.wash === 'wipe') {
    return 'Wipe clean';
  }
  const wash =
    care.wash === 'hand'
      ? 'Hand wash'
      : `${care.temp ?? 30}°${care.wash === 'wool' ? ' wool' : care.mild ? ' gentle' : ''}`;
  return `${wash}, ${care.tumble ? 'tumble dry' : care.wash === 'wool' ? 'dry flat' : 'line dry'}`;
}
