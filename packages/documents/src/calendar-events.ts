import { createHash } from 'node:crypto';
import { createLocalTime, getDeviceZone, getMidnightIn } from '@komoda/domain/time.ts';
import ical, { type VEvent } from 'node-ical';

interface When {
  date?: string;
  dateTime?: string;
}

export interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  eventType?: string;
  recurringEventId?: string;
  originalStartTime?: When;
  start?: When;
  end?: When;
  attendees?: { self?: boolean; responseStatus?: string }[];
}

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

const WITHOUT_ZONE =
  /^((?:DTSTART|DTEND|RECURRENCE-ID|EXDATE|RDATE)(?![^:\r\n]*(?:TZID|VALUE=DATE(?!-)))[^:\r\n]*):(?=[\dT,]+\r?$)/gim;

const TOO_OFTEN = /FREQ=(?:SECONDLY|MINUTELY)|BY(?:SECOND|MINUTE)=[^;\s]*,/i;
type Occurrence = ReturnType<typeof ical.expandRecurringEvent>[number];

export function readCalendar(
  ics: string,
  from: number,
  to: number,
  zoneOfKeys = getDeviceZone(),
  zone?: string,
): CalendarEvent[] {
  const text = zone ? ics.replace(WITHOUT_ZONE, `$1;TZID=${zone}:`) : ics;
  const events: CalendarEvent[] = [];
  const timesSeen = new Map<string, number>();

  for (const component of Object.values(ical.sync.parseICS(text))) {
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

      const key = getOccurrenceKey(event, occurrence, title, zoneOfKeys);
      const count = (timesSeen.get(key) ?? 0) + 1;
      timesSeen.set(key, count);

      events.push({
        uid: count > 1 ? `${key}#${count}` : key,
        title: title.slice(0, 200),
        ...getTimes(occurrence, zone),
        allDay: occurrence.isFullDay,
        ...getPlace(occurrence.event.location),
      });
    }
  }

  return events.sort(byStart);
}

function getTimes({ start, end, isFullDay }: Occurrence, zone?: string) {
  const at = +start;
  const until = Math.max(+end || 0, at);

  return isFullDay && zone
    ? { at: getSameDayIn(zone, at), end: getSameDayIn(zone, until) }
    : { at, end: until };
}

function getSameDayIn(zone: string, time: number) {
  const day = new Date(time);
  return getMidnightIn(zone, day.getFullYear(), day.getMonth(), day.getDate());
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

const getDayIn = (zone: string, time: Date) => time.toLocaleDateString('sv', { timeZone: zone });

function getOccurrenceKey(
  event: VEvent,
  occurrence: Occurrence,
  title: string,
  zoneOfKeys: string,
) {
  const uid = event.uid || createHash('sha256').update(title).digest('hex').slice(0, 16);

  if (!occurrence.isRecurring) {
    return uid;
  }

  const { recurrenceid } = occurrence.event;
  const meantFor = occurrence.isOverride && recurrenceid ? recurrenceid : occurrence.start;
  const hasZone = !occurrence.isFullDay && !!event.start.tz;
  return `${uid}|${getDayIn(hasZone ? zoneOfKeys : getDeviceZone(), meantFor)}`;
}

const NOT_AN_EVENT = ['workingLocation', 'focusTime', 'outOfOffice', 'birthday'];
function startOfDay(text: string) {
  const [year, month, date] = text.split('-').map(Number);
  return createLocalTime(year, month - 1, date);
}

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

function getGoogleKey(event: GoogleEvent, at: number) {
  const { id, recurringEventId, originalStartTime } = event;

  if (!recurringEventId) {
    return id;
  }

  const day = originalStartTime?.date ?? event.start?.date;
  const time = new Date(originalStartTime?.dateTime ?? at);
  return `${recurringEventId}|${day ?? getDayIn(getDeviceZone(), time)}`;
}
