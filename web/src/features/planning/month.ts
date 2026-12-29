import { getWardrobeDay } from '../../../../domain/time.ts';
import type { Item, State } from '../../../../domain/types.ts';

const getNoonOf = (year: number, month: number, date: number) =>
  new Date(year, month, date, 12).getTime();

const getNoonOfDay = (at: number) => new Date(getWardrobeDay(at)).setHours(12, 0, 0, 0);

export function getMonthDays(now: number, offset = 0): number[] {
  const today = new Date(getWardrobeDay(now));
  const [year, month] = [today.getFullYear(), today.getMonth() + offset];
  const count = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: count }, (_, index) => getNoonOf(year, month, index + 1));
}

export function countMonthsTo(now: number, at: number): number {
  const [today, day] = [new Date(getWardrobeDay(now)), new Date(at)];

  return (day.getFullYear() - today.getFullYear()) * 12 + day.getMonth() - today.getMonth();
}

export const countDaysBefore = (firstDay: number) => (new Date(firstDay).getDay() + 6) % 7;

export interface WornItem {
  item: Item;
  days: number;
}

export interface MonthUse {
  worn: WornItem[];
  unworn: Item[];
}

export function countWearing(state: State, days: number[]): MonthUse {
  const start = new Date(days[0]).setHours(0, 0, 0, 0);
  const end = new Date(days.at(-1)!).setHours(24, 0, 0, 0);
  const isInMonth = (noon: number) => noon >= start && noon < end;
  const daysOf = new Map<string, Set<string>>();

  for (const { at, ids } of [...state.log, ...state.day]) {
    const noon = getNoonOfDay(at);

    if (!isInMonth(noon)) {
      continue;
    }

    for (const id of ids) {
      daysOf.set(id, (daysOf.get(id) ?? new Set()).add(new Date(noon).toDateString()));
    }
  }

  const owned = state.items.filter(item => (item.bought ?? item.created) < end);
  const wasLastWornHere = ({ last }: Item) => !!last && isInMonth(getNoonOfDay(last));

  const countDays = (item: Item) => daysOf.get(item.id)?.size ?? (wasLastWornHere(item) ? 1 : 0);

  const counted = owned.map((item): WornItem => ({ item, days: countDays(item) }));

  return {
    worn: counted
      .filter(({ days: count }) => count > 0)
      .sort((one, other) => other.days - one.days || one.item.name.localeCompare(other.item.name)),
    unworn: counted.filter(({ item, days: count }) => !count && !item.home).map(({ item }) => item),
  };
}
