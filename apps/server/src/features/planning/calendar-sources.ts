import { createHash } from 'node:crypto';
import {
  type CalendarEvent,
  type GoogleEvent,
  readGoogle,
} from '@komoda/documents/calendar-events.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { getDeviceZone } from '@komoda/domain/time.ts';
import type { AppContext } from '../../context.ts';
import { safeFetch } from '../../http/safe-fetch.ts';
import { readDocument } from '../../jobs/read-document.ts';
import { getGoogleEvents, isConnected } from '../session/google.ts';

export interface FetchedCalendar {
  key: string;
  events: CalendarEvent[] | null;
  error: string;
}

export const createShortHash = (text: string) =>
  createHash('sha256').update(text).digest('hex').slice(0, 12);

export const getCalendars = (context: AppContext) => ({
  addresses: context.store.getSettings().calendars,
  google: isConnected(context, 'calendar'),
});

export async function fetchCalendars(
  context: AppContext,
  { addresses, google }: ReturnType<typeof getCalendars>,
  from: number,
  to: number,
): Promise<FetchedCalendar[]> {
  const fetched = await Promise.all(addresses.map(address => fetchAddress(address, from, to)));

  if (google) {
    fetched.push(await fetchGoogle(context, from, to));
  }

  return fetched;
}

async function fetchAddress(address: string, from: number, to: number): Promise<FetchedCalendar> {
  const key = createShortHash(address);

  try {
    return { key, events: await readAddress(address, from, to), error: '' };
  } catch (error) {
    return { key, events: null, error: getSentenceFor(error) };
  }
}

function getSentenceFor(error: unknown) {
  if (!(error instanceof AppError)) {
    return 'Couldn’t read a calendar.';
  }

  const isAway = error.code === 'unreachable' || error.code === 'timeout';
  return isAway ? 'Couldn’t reach a calendar.' : error.message;
}

async function readAddress(address: string, from: number, to: number) {
  const { status, body } = await safeFetch(address.trim().replace(/^webcals?:/i, 'https:'), {
    max: 20 * 1024 * 1024,
    timeout: 25_000,
    accept: 'text/calendar, text/plain;q=0.8, */*;q=0.5',
  });

  if ([401, 403, 404, 410].includes(status)) {
    throw new AppError(
      422,
      'calendar_gone',
      'A calendar address no longer works. Copy its private address again.',
    );
  }

  if (status >= 400) {
    throw new AppError(502, 'calendar_down', `The calendar service answered ${status}.`);
  }

  const text = body.toString('utf8');

  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) {
    throw new AppError(
      422,
      'not_calendar',
      'This address is a web page, not a calendar. Use the private address in iCal format.',
    );
  }

  return readDocument('calendar', text, from, to, getDeviceZone());
}

async function fetchGoogle(
  context: AppContext,
  from: number,
  to: number,
): Promise<FetchedCalendar> {
  let events: GoogleEvent[];

  try {
    events = await getGoogleEvents(context, from, to);
  } catch (error) {
    return {
      key: 'google',
      events: null,
      error: error instanceof AppError ? error.message : 'Couldn’t read the calendar.',
    };
  }

  return { key: 'google', events: readGoogle(events), error: '' };
}
