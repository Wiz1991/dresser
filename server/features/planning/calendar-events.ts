import { createHash } from 'node:crypto';
import ical, { type VEvent } from 'node-ical';
import { toDayKey } from '../../../domain/time.ts';
import type { GoogleEvent } from '../session/google.ts';

export interface CalendarEvent {
  uid: string;
  title: string;
  at: number;
  end: number;
  allDay: boolean;
  where?: string;
}

const getText = (value: unknown): string =>
  String(typeof value === 'object' && value && 'val' in value ? value.val : (value ?? ''))
    .replace(/\s+/g, ' ')
    .trim();

const ONLINE = /^https?:|zoom|teams|meet\.google|webex/i;

const getPlace = (location: unknown): { where?: string } => {
  const where = getText(location)
    .split(/[,;\n]/)[0]
    .trim();

  return where && !ONLINE.test(where) ? { where: where.slice(0, 80) } : {};
};

const byStart = (one: CalendarEvent, other: CalendarEvent) => one.at - other.at;

const TOO_OFTEN = /FREQ=(?:SECONDLY|MINUTELY)|BY(?:SECOND|MINUTE)=[^;\s]*,/i;
type Occurrence = ReturnType<typeof ical.expandRecurringEvent>[number];

export function readCalendar(ics: string, from: number, to: number): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const timesSeen = new Map<string, number>();

  for (const component of Object.values(ical.sync.parseICS(ics))) {
    if (component?.type !== 'VEVENT') {
      continue;
    }

    const event = component as VEvent;

    for (const occurrence of getOccurrences(event, from, to)) {
      const title = getText(occurrence.summary);
      const start = +occurrence.start;
      if (occurrence.event.status === 'CANCELLED' || !title || !Number.isFinite(start)) {
        continue;
      }

      const key = getOccurrenceKey(event, occurrence, title);
      const count = (timesSeen.get(key) ?? 0) + 1;
      timesSeen.set(key, count);

      events.push({
        uid: count > 1 ? `${key}#${count}` : key,
        title: title.slice(0, 200),
        at: start,
        end: Math.max(+occurrence.end || 0, start),
        allDay: occurrence.isFullDay,
        ...getPlace(occurrence.event.location),
      });
    }
  }

  return events.sort(byStart);
}

function getOccurrences(event: VEvent, from: number, to: number): Occurrence[] {
  if (!event.start || event.status === 'CANCELLED' || TOO_OFTEN.test(String(event.rrule ?? ''))) {
    return [];
  }

  try {
    return ical.expandRecurringEvent(event, {
      from: new Date(from),
      to: new Date(to),
      expandOngoing: true,
    });
  } catch {
    return [];
  }
}

function getOccurrenceKey(event: VEvent, occurrence: Occurrence, title: string) {
  const uid = event.uid || createHash('sha256').update(title).digest('hex').slice(0, 16);

  if (!occurrence.isRecurring) {
    return uid;
  }

  const { recurrenceid } = occurrence.event;
  return `${uid}|${toDayKey(occurrence.isOverride && recurrenceid ? recurrenceid : occurrence.start)}`;
}

const NOT_AN_EVENT = ['workingLocation', 'focusTime', 'outOfOffice', 'birthday'];
const startOfDay = (date: string) => new Date(date + 'T00:00').getTime();

export function readGoogle(events: GoogleEvent[]): CalendarEvent[] {
  return events.flatMap(event => readGoogleEvent(event) ?? []).sort(byStart);
}

function readGoogleEvent(event: GoogleEvent): CalendarEvent | null {
  const title = getText(event.summary);
  const firstDate = event.start?.date;
  const at = firstDate ? startOfDay(firstDate) : Date.parse(event.start?.dateTime ?? '');
  const end = firstDate
    ? startOfDay(event.end?.date ?? firstDate)
    : Date.parse(event.end?.dateTime ?? '');
  const isDeclined = event.attendees?.some(
    guest => guest.self && guest.responseStatus === 'declined',
  );

  if (
    event.status === 'cancelled' ||
    !title ||
    !Number.isFinite(at) ||
    NOT_AN_EVENT.includes(event.eventType ?? '') ||
    isDeclined
  ) {
    return null;
  }

  return {
    uid: 'g:' + getGoogleKey(event, at),
    title: title.slice(0, 200),
    at,
    end: Math.max(Number.isFinite(end) ? end : at, at),
    allDay: !!firstDate,
    ...getPlace(event.location),
  };
}

function getGoogleKey({ id, recurringEventId, originalStartTime }: GoogleEvent, at: number) {
  if (!recurringEventId) {
    return id;
  }

  return `${recurringEventId}|${toDayKey(getMeantFor(originalStartTime) ?? at)}`;
}

function getMeantFor(original: GoogleEvent['originalStartTime']): number | Date | undefined {
  if (original?.date) {
    return startOfDay(original.date);
  }

  return original?.dateTime ? new Date(original.dateTime) : undefined;
}
