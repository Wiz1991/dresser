// Work that follows a change of the data: a few seconds after the last one, so that several changes in a row are handled together.
import type { AppContext } from '../context.ts';
import { PerUser } from '../current-user.ts';

const HOUR = 36e5;
const WAIT = 2500;

/** Queues the job `name` when `isNeeded`, after changes and every six hours. `pause` leaves it alone for an hour. */
export function runAfterChanges(
  { app, store, jobs }: AppContext,
  name: string,
  isNeeded: () => boolean,
): { pause: () => void } {
  const perPerson = new PerUser(() => ({
    timer: undefined as NodeJS.Timeout | undefined,
    pausedUntil: 0,
  }));
  const timers = new Set<NodeJS.Timeout>();

  const start = () => {
    if (isNeeded()) {
      jobs.add(name, {}, { key: name });
    }
  };
  jobs.schedule(6 * HOUR, start, 20_000);

  const startSoon = () => {
    const person = perPerson.value;
    if (person.timer || person.pausedUntil > Date.now()) {
      return;
    }
    const timer = setTimeout(() => {
      timers.delete(timer);
      person.timer = undefined;
      start();
    }, WAIT).unref();
    timers.add(timer);
    person.timer = timer;
  };
  store.on('change', startSoon);
  app.addHook('onClose', async () => {
    store.off('change', startSoon);
    for (const timer of timers) {
      clearTimeout(timer);
    }
  });
  return {
    pause: () => {
      perPerson.value.pausedUntil = Date.now() + HOUR;
    },
  };
}
