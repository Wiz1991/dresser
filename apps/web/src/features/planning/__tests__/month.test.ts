import { describe, expect, it } from 'vitest';
import { aState } from '../../../../../../tests/fixtures/state.ts';
import { anItem } from '../../../../../../tests/fixtures/wardrobe.ts';
import { countDaysBefore, countMonthsTo, countWearing, getMonthDays } from '../month.ts';
import { findOffset, getWeekDays } from '../week.ts';

const at = (month: number, date: number, hour = 12) =>
  new Date(2026, month - 1, date, hour).getTime();
const NOW = at(12, 29, 15);

describe('the days of a month', () => {
  it('are all days of the calendar month, also the one before and after', () => {
    expect(getMonthDays(NOW)).toHaveLength(31);
    expect(getMonthDays(NOW, -1)).toHaveLength(30);
    expect(new Date(getMonthDays(NOW, 2)[0]).toDateString()).toBe('Mon Feb 01 2027');
  });

  it('start in the column of their weekday, Monday first', () => {
    expect(countDaysBefore(at(12, 1))).toBe(1);
    expect(countDaysBefore(at(11, 1))).toBe(6);
  });

  it('are counted across a new year', () => {
    expect(countMonthsTo(NOW, new Date(2027, 1, 3).getTime())).toBe(2);
    expect(countMonthsTo(NOW, at(11, 30))).toBe(-1);
  });
});

describe('changing between week and month', () => {
  it('stays at today in the first night of a month', () => {
    const night = at(12, 1, 2);

    expect(findOffset(getWeekDays(night), night, countMonthsTo)).toBe(0);
    expect(findOffset(getWeekDays(night, 1), night, countMonthsTo)).toBe(1);
  });
});

describe('what was worn in a month', () => {
  const jeans = anItem({ id: 'jeans', name: 'Jeans', created: 1, last: undefined });
  const tee = anItem({ id: 'tee', name: 'Tee', created: 1, last: at(12, 3) });
  const coat = anItem({ id: 'coat', name: 'Coat', created: 1, last: at(11, 3) });
  const pyjamas = anItem({ id: 'pyjamas', name: 'Pyjamas', created: 1, home: true });

  const wear = (id: string, day: number, ids: string[]) => ({
    id,
    at: day,
    ids,
    occ: 'casual' as const,
  });

  const state = aState({
    now: NOW,
    items: [jeans, tee, coat, pyjamas],
    log: [
      wear('a', at(12, 1, 9), ['jeans']),
      wear('b', at(12, 1, 19), ['jeans']),
      wear('c', at(12, 9), ['jeans']),
      wear('d', at(11, 30), ['coat']),
    ],
  });

  const { worn, unworn } = countWearing(state, getMonthDays(NOW));

  it('counts days, not outfits, most first', () => {
    expect(worn.map(({ item, days }) => [item.id, days])).toEqual([
      ['jeans', 2],
      ['tee', 1],
    ]);
  });

  it('lists what was not worn, without the clothes for at home', () => {
    expect(unworn.map(({ id }) => id)).toEqual(['coat']);
  });

  it('counts a night that goes on after midnight for the evening before', () => {
    const night = at(12, 1, 1);
    const worn = { ...tee, last: night };
    const log = [{ id: 'w', at: night, ids: ['tee'], occ: 'casual' as const }];
    const state = aState({ now: NOW, items: [worn], log });

    expect(countWearing(state, getMonthDays(NOW, -1)).worn.map(({ days }) => days)).toEqual([1]);
    expect(countWearing(state, getMonthDays(NOW)).worn).toEqual([]);
  });
});
