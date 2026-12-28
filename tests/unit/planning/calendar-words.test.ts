// What the words in a calendar mean: whether clothes matter, and whether it is a trip.
import { describe, expect, it } from 'vitest';
import { readCalendar } from '../../../server/features/planning/calendar-events.ts';
import { getOccasion } from '../../../server/features/planning/calendar-titles.ts';
import { getTripDestination } from '../../../server/features/planning/calendar-trips.ts';
import { december } from '../../fixtures/december.ts';

describe('the occasion in a title', () => {
  it.each([
    'Working from home',
    'Due date: tax return',
    'Zoom call with client',
    'Cancelled: dinner',
    'Smart meter reading',
    'Third-party review',
    'Walk the dog',
    'Bin collection',
  ])('is none for "%s", which only looks like one', title => {
    expect(getOccasion(title) || false).toBe(false);
  });

  it.each([
    ['Date night', 'smartcasual'],
    ["Tom's birthday", 'smartcasual'],
    ['Lunch with friends', 'casual'],
  ])('of "%s" is %s', (title, occasion) => {
    expect(getOccasion(title)).toBe(occasion);
  });

  it('is none for a birthday that is only a date in the calendar', () => {
    const isAllDay = true;

    expect(getOccasion("Tom's birthday", isAllDay)).toBe(false);
  });
});

describe('the place a trip goes to', () => {
  const anEvent = (
    title: string,
    { days = 3, allDay = true, where }: { days?: number; allDay?: boolean; where?: string } = {},
  ) => ({ title, at: december(26, 0), end: december(26 + days, 0), allDay, where });

  it('is read from the title, also in small letters', () => {
    expect(getTripDestination(anEvent('Flight to Porto'))).toBe('Porto');
    expect(getTripDestination(anEvent('trip to oslo'))).toBe('Oslo');
  });

  it('is read from the address when the title does not say', () => {
    expect(getTripDestination(anEvent('Hotel Sonne', { days: 2, where: 'Berlin, Germany' }))).toBe(
      'Berlin',
    );
  });

  it('is empty when nothing says where', () => {
    expect(getTripDestination(anEvent('Holiday'))).toBe('');
  });

  it.each(['Sprint 14', 'Easter', 'Georgia visiting', 'Annual planning'])(
    'is null for "%s", which is no trip',
    title => {
      expect(getTripDestination(anEvent(title))).toBeNull();
    },
  );

  it('is null for a single day, and for something with an hour', () => {
    expect(getTripDestination(anEvent('Lisbon', { days: 1 }))).toBeNull();
    expect(getTripDestination(anEvent('Lisbon', { allDay: false }))).toBeNull();
  });
});

describe('an empty calendar', () => {
  it('has no events', () => {
    const file = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR';

    expect(readCalendar(file, december(1, 0), december(30, 0))).toEqual([]);
  });
});
