import { AppError } from '../../../domain/app-error.ts';
import { DAY } from '../../../domain/time.ts';
import type { Integration } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { safeFetch, sendTo } from '../../http/safe-fetch.ts';
import { getGmailAddress, hasGmail } from '../imports/gmail.ts';
import { checkMailbox, type MailLogin } from '../imports/mailbox.ts';
import { sendTestMessage } from '../notifications/delivery.ts';
import { getTemperature } from '../planning/weather-source.ts';
import { getGoogleEvents, isConnected } from '../session/google.ts';

export const CONNECTIONS = ['mail', 'calendar', 'weather', 'push', 'ntfy'] as const;

type Result = { state: Integration['state']; detail: string };
const on = (detail: string): Result => ({ state: 'on', detail });
const isOff = (detail: string): Result => ({ state: 'off', detail });
const getFailure = (detail: string): Result => ({ state: 'error', detail });

export const CONNECTION_TESTS: Record<
  (typeof CONNECTIONS)[number],
  (context: AppContext) => Promise<Result>
> = {
  mail: testMailbox,
  calendar: testCalendars,
  weather: testWeather,
  push: testPush,
  ntfy: testNtfy,
};

async function testMailbox(context: AppContext): Promise<Result> {
  const login = context.secrets.json<Omit<MailLogin, 'tls'> & { tls?: boolean }>('mail');

  if (hasGmail(context)) {
    try {
      return on(`Reads ${(await getGmailAddress(context)).emailAddress}.`);
    } catch (error) {
      return getFailure((error as AppError).message);
    }
  }

  if (!login) {
    return isOff('Connect a mailbox first.');
  }

  try {
    await checkMailbox({ ...login, tls: login.tls !== false });
    return on(`Signed in as ${login.user}.`);
  } catch (error) {
    return getFailure((error as AppError).message);
  }
}

async function testCalendars(context: AppContext): Promise<Result> {
  const addresses = context.store.getSettings().calendars;
  const hasGoogleCalendar = isConnected(context, 'calendar');
  if (!addresses.length && !hasGoogleCalendar) {
    return isOff('Connect a calendar first.');
  }

  let events = 0;

  if (hasGoogleCalendar) {
    try {
      events += (await getGoogleEvents(context, Date.now(), Date.now() + 21 * DAY)).length;
    } catch (error) {
      return getFailure((error as AppError).message);
    }
  }

  for (const address of addresses) {
    try {
      events += await countEvents(address);
    } catch (error) {
      return getFailure(
        error instanceof AppError
          ? error.message
          : 'The calendar didn’t answer. Check its address.',
      );
    }
  }

  return on(events === 1 ? 'Found 1 event.' : `Found ${events} events.`);
}

async function countEvents(address: string): Promise<number> {
  const response = await safeFetch(address.replace(/^webcal:/i, 'https:'), {
    max: 20 * 2 ** 20,
    timeout: 15_000,
  });

  const text = response.body.toString('utf8');

  if (response.status >= 400) {
    throw createNotACalendarError(
      'The calendar address was refused. Copy the private iCal address again.',
    );
  }

  if (!/BEGIN:VCALENDAR/.test(text)) {
    throw createNotACalendarError(
      'This address is a web page, not a calendar. Copy the one that ends in .ics.',
    );
  }

  return text.split('BEGIN:VEVENT').length - 1;
}

const createNotACalendarError = (sentence: string) => new AppError(400, 'bad_calendar', sentence);

async function testWeather({ store }: AppContext): Promise<Result> {
  const { place } = store.getSettings();
  if (!place) {
    return isOff('Choose your town first.');
  }

  const temperature = await getTemperature(place).catch(() => undefined);

  return typeof temperature === 'number'
    ? on(`${Math.round(temperature)}° in ${place.name} now.`)
    : getFailure('The weather service didn’t answer. Komoda tries again by itself.');
}

async function testPush(context: AppContext): Promise<Result> {
  try {
    await sendTestMessage(context);
    return on('A test alert is on its way.');
  } catch (error) {
    return error instanceof AppError && error.status < 500
      ? isOff(error.message)
      : getFailure('Couldn’t send the alert. Turn alerts off and on again on this device.');
  }
}

async function testNtfy({ store }: AppContext): Promise<Result> {
  const { ntfy } = store.getSettings();
  if (!ntfy) {
    return isOff('Add an ntfy address first.');
  }

  const address = new URL(ntfy);
  const authorization = address.username && getBasicAuth(address);
  address.username = '';
  address.password = '';

  if (address.pathname.length < 2) {
    return getFailure('The address must end with a topic, like https://ntfy.sh/my-topic.');
  }

  try {
    const response = await sendTo(address, {
      method: 'POST',
      body: 'Alerts from your wardrobe arrive here.',
      headers: { title: 'Komoda', ...(authorization && { authorization }) },
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    });

    await response.body?.cancel();
    return ntfyAnswered(response);
  } catch (error) {
    return getFailure(
      error instanceof AppError
        ? error.message
        : 'This ntfy address didn’t answer. Check it and try again.',
    );
  }
}

const getBasicAuth = ({ username, password }: URL) =>
  'Basic ' +
  Buffer.from(`${decodeURIComponent(username)}:${decodeURIComponent(password)}`).toString('base64');

function ntfyAnswered({ ok, status }: { ok: boolean; status: number }): Result {
  if (ok) {
    return on('A test alert was sent.');
  }

  if (status === 401 || status === 403) {
    return getFailure(
      'This ntfy topic needs a sign-in. Put it in the address: https://user:password@server/topic.',
    );
  }

  return getFailure('ntfy refused the message. Check the address.');
}
