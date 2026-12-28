// Fetches the calendars of a person: private iCal addresses and Google. The address is as good as a password, so it never reaches a log or an error message.
import { createHash } from 'node:crypto';
import { AppError } from '../../../domain/fail.ts';
import type { AppContext } from '../../context.ts';
import { safeFetch } from '../../http/safe-fetch.ts';
import { runInChildProcess } from '../../jobs/child-process.ts';
import { type GoogleEvent, getGoogleEvents, isConnected } from '../session/google.ts';
import { type CalendarEvent, readGoogle } from './calendar-events.ts';

export interface FetchedCalendar {
  key: string;
  /** null when it could not be read */
  events: CalendarEvent[] | null;
  error: string;
}
export const createShortHash = (text: string) =>
  createHash('sha256').update(text).digest('hex').slice(0, 12);

/** The calendars somebody has set up now. */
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
    return { key, events: null, error: sentenceFor(error) };
  }
}
function sentenceFor(error: unknown) {
  if (!(error instanceof AppError)) {
    return 'A calendar could not be read.';
  }
  const isAway = error.code === 'unreachable' || error.code === 'timeout';
  return isAway ? 'A calendar could not be reached.' : error.message;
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
      'That address is a web page, not a calendar. Use the private address in iCal format.',
    );
  }
  return runInChildProcess('calendar', text, from, to);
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
      error: error instanceof AppError ? error.message : 'The calendar could not be read.',
    };
  }
  return { key: 'google', events: readGoogle(events), error: '' };
}
