// What the day asks for: weather, calendar, and the reminders that follow from them.

import { z } from 'zod';
import type { Forecast, Settings } from '../../../domain/types.ts';
import type { AppContext, FeatureModule } from '../../context.ts';
import { PerUser } from '../../current-user.ts';
import { ALSO_TABLETS, rateLimit } from '../../http/route-options.ts';
import { setIntegrationStatus } from '../../integrations.ts';
import { sendTestMessage } from '../notifications/delivery.ts';
import { addSubscription, getPushKeys, removeSubscription } from '../notifications/phones.ts';
import { disconnectGoogle, isConnected } from '../session/google.ts';
import { syncCalendar } from './calendar.ts';
import { fetchForecast, roundCoordinate, searchPlaces } from './open-meteo.ts';
import { needsRates, refreshRates } from './rates.ts';
import { updateReminders } from './reminders.ts';
import { keepLookedUpWeather, needsFill, updateTripTemperatures } from './trip-temperature.ts';
import { updateTripForecasts } from './trip-weather.ts';

const placeKey = ({ lat, lon }: NonNullable<Settings['place']>) =>
  `${roundCoordinate(lat)},${roundCoordinate(lon)}`;

/** Fetch the forecast for home. Keeps the last good one when the service is down, but never the weather of another town. */
async function refreshWeather(context: AppContext) {
  const { store } = context;
  const place = store.getSettings().place;
  const key = place ? placeKey(place) : '';
  if (store.getValue('forecast') && store.getValue('forecast:for') !== key) {
    store.change(() => {
      store.setValue('forecast', null);
      store.setValue('forecast:for', null);
    });
  }
  if (!place) {
    return setIntegrationStatus(context, 'weather', 'off', 'Choose where you live in Settings.');
  }
  try {
    const { tz: _, ...forecast } = await fetchForecast(place.lat, place.lon, place.name);
    const placeNow = store.getSettings().place;
    if (!placeNow || placeKey(placeNow) !== key) {
      return; // moved while waiting, another refresh is on its way
    }
    store.change(() => {
      store.setValue('forecast', forecast satisfies Forecast);
      store.setValue('forecast:for', key);
    });
    setIntegrationStatus(context, 'weather', 'on', place.name);
  } catch (error) {
    setIntegrationStatus(context, 'weather', 'error', (error as Error).message);
    throw error;
  }
}

// What happens in the background: weather, rates, calendars and reminders, by the clock and after changes.

const SECOND = 1000;
const MINUTE = 60 * SECOND;

type JobName = 'weather' | 'rates' | 'calendar' | 'reminders';
/** Queues a job, unless it is waiting or running already. */
const queueOnce = ({ jobs }: AppContext, name: JobName) => jobs.add(name, {}, { key: name });

function addPlanningJobs(context: AppContext) {
  handleJobs(context);
  repeatJobs(context);
  followSettings(context);
  followChanges(context);
}

function handleJobs(context: AppContext) {
  const { jobs } = context;
  jobs.on(
    'weather',
    async () => {
      try {
        await refreshWeather(context);
      } finally {
        await updateTripTemperatures(context);
        await updateTripForecasts(context);
      }
    },
    { lane: 'net' },
  );
  jobs.on(
    'weather.trips',
    async () => {
      await updateTripTemperatures(context, true);
      await updateTripForecasts(context, true);
    },
    { lane: 'net', tries: 1 },
  );
  jobs.on('rates', () => refreshRates(context), { lane: 'net', tries: 2 });
  jobs.on(
    'calendar',
    async () => {
      await syncCalendar(context);
    },
    { lane: 'net', tries: 2 },
  );
  jobs.on('reminders', () => updateReminders(context), { tries: 1 });
}

function repeatJobs(context: AppContext) {
  const { jobs, store } = context;
  const every = (interval: number, first: number, name: JobName, isNeeded: () => boolean) =>
    jobs.schedule(
      interval,
      () => {
        if (isNeeded()) {
          queueOnce(context, name);
        }
      },
      first,
    );
  const needsWeather = () => !!store.getSettings().place || needsFill(context);
  const needsCalendar = () =>
    store.getSettings().calendars.length > 0 ||
    isConnected(context, 'calendar') ||
    !!store.getValue('calendar:kept');
  every(60 * MINUTE, 2 * SECOND, 'weather', needsWeather);
  every(60 * MINUTE, 3 * SECOND, 'rates', () => needsRates(context));
  every(30 * MINUTE, 4 * SECOND, 'calendar', needsCalendar);
  every(10 * MINUTE, 8 * SECOND, 'reminders', () => true);
}

function followSettings(context: AppContext) {
  const { app, jobs, store } = context;
  // Each change gets its own job: one that is already running may have read the old value.
  app.server.on('dresser:settings', (changes: Record<string, unknown>) => {
    if ('place' in changes) {
      jobs.add('weather');
    }
    if ('calendars' in changes) {
      jobs.add('calendar');
    }
    if ('ntfy' in changes) {
      setIntegrationStatus(context, 'ntfy', store.getSettings().ntfy ? 'on' : 'off');
    }
  });
  app.server.on('dresser:google', (part: string) => {
    if (part === 'calendar') {
      queueOnce(context, 'calendar');
    }
  });
}

/** After any change: give new trips their weather, and take back reminders that were just dealt with. */
function followChanges(context: AppContext) {
  const { app, jobs, log, store } = context;
  const { after, stopTimers } = startTimers();
  const eachPerson = new PerUser(() => ({
    checkTimer: undefined as NodeJS.Timeout | undefined,
    askLaterTimer: undefined as NodeJS.Timeout | undefined,
    askedAt: 0,
  }));

  const onChange = () => {
    eachPerson.value.checkTimer ??= after(700, check);
  };
  const check = () => {
    eachPerson.value.checkTimer = undefined;
    keepLookedUpWeather(context);
    if (needsFill(context)) {
      askForTripWeather();
    }
    if (needsRates(context)) {
      queueOnce(context, 'rates');
    }
    updateReminders(context, true).catch(error => log.error(error));
  };
  // asked for at most every 20 seconds; a trip added in between gets its turn when that time is up, not at the next change
  const askForTripWeather = () => {
    const person = eachPerson.value;
    const wait = person.askedAt + 20 * SECOND - Date.now();
    if (wait > 0) {
      person.askLaterTimer ??= after(wait, () => {
        person.askLaterTimer = undefined;
        onChange();
      });
    } else {
      person.askedAt = Date.now();
      jobs.add('weather.trips');
    }
  };

  store.on('change', onChange);
  app.addHook('onClose', async () => {
    store.off('change', onChange);
    stopTimers();
  });
}
/** Timers that can all be stopped at once. */
function startTimers() {
  const timers = new Set<NodeJS.Timeout>();
  return {
    after: (ms: number, run: () => void) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        run();
      }, ms).unref();
      timers.add(timer);
      return timer;
    },
    stopTimers: () => timers.forEach(timer => clearTimeout(timer)),
  };
}

const done = ({ store }: AppContext) => ({ ok: true as const, rev: store.getRevision() });

export const planningRoutes: FeatureModule = context => {
  addPlanningJobs(context);
  addWeatherRoutes(context);
  addCalendarRoutes(context);
  addNoticeRoutes(context);
};

const PlaceQuery = z.object({ q: z.string().trim().max(80).default('') });
function addWeatherRoutes(context: AppContext) {
  const { app } = context;
  app.get('/api/places', async request => ({
    data: await searchPlaces(PlaceQuery.parse(request.query).q),
  }));
  app.post('/api/weather/refresh', ALSO_TABLETS, async () => {
    queueOnce(context, 'weather');
    return done(context);
  });
}

function addCalendarRoutes(context: AppContext) {
  const { app, jobs } = context;
  app.delete('/api/google/calendar', async () => {
    await disconnectGoogle(context, 'calendar');
    queueOnce(context, 'calendar');
    return done(context);
  });
  app.post('/api/calendar/sync', async () => {
    jobs.add('calendar');
    return done(context);
  });
}

const base64url = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .regex(/^[\w-]+=*$/);
const Subscription = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: base64url(80, 120), auth: base64url(16, 40) }),
});
const SubscribeBody = z.union([
  Subscription,
  z.object({ subscription: Subscription }).transform(body => body.subscription),
]);
const UnsubscribeBody = z.object({ endpoint: z.string().max(1000) });
/** Notices and phones. */
function addNoticeRoutes(context: AppContext) {
  const { app } = context;
  app.get('/api/push/key', async () => {
    const key = getPushKeys(context).publicKey;
    return { key, data: { key } };
  });
  app.post('/api/push/subscribe', async request => {
    addSubscription(context, SubscribeBody.parse(request.body), request.headers.origin);
    return done(context);
  });
  app.delete('/api/push/subscribe', async request => {
    removeSubscription(context, UnsubscribeBody.parse(request.body ?? request.query).endpoint);
    return done(context);
  });
  app.post('/api/push/test', rateLimit(10), async () => {
    const before = done(context);
    return { ...before, data: await sendTestMessage(context) };
  });
}
