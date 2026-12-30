import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDay } from '../../../domain/day/day.ts';
import type { DayStore } from '../../../domain/day/day-store.ts';
import { HOUR } from '../../../domain/time.ts';
import type { State } from '../../../domain/types.ts';
import { runAsUser } from '../../../server/current-user.ts';
import { parseTime } from '../../../server/features/assistant/turn.ts';
import { isNight } from '../../../server/features/notifications/notifications.ts';
import { syncCalendar } from '../../../server/features/planning/calendar.ts';
import { updateReminders } from '../../../server/features/planning/reminders.ts';
import { setClock } from '../../fixtures/december.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { type Household, type Person, startHousehold } from '../../fixtures/household.ts';
import { startHttpServer } from '../../fixtures/http-server.ts';
import { anItem, aTrip } from '../../fixtures/wardrobe.ts';

vi.mock('web-push', async () =>
  (await import('../../fixtures/web-push.ts')).webPushWithoutSending(),
);

const usualZone = process.env.TZ;
const at = (iso: string) => Date.parse(iso);
const NOON_IN_PARIS = at('2027-01-05T11:00:00Z');

let household: Household;
let ann: Person;
let ben: Person;

beforeEach(async () => {
  process.env.TZ = 'Europe/Paris';
  setClock(NOON_IN_PARIS);
  household = await startHousehold();
  ann = await household.enterOwner();
  ben = await household.letIn('ben@example.com');
});

afterEach(async () => {
  await household.close();

  if (usualZone === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = usualZone;
  }
});

const moveTo = (person: Person, zone: string) => person.request('POST', '/api/zone', { zone });

const stateOf = async (person: Person): Promise<State> =>
  JSON.parse((await person.request('GET', '/api/state')).text);

const as = <T>(person: Person, work: () => T) => runAsUser(person.id, work);

describe('the zone of a device', () => {
  it('is kept with the moment it changed, for that person only', async () => {
    await moveTo(ben, 'Asia/Tokyo');
    setClock(NOON_IN_PARIS + 1000);
    await moveTo(ben, 'Asia/Tokyo');
    await moveTo(ben, 'America/New_York');

    expect((await stateOf(ben)).zones).toEqual([
      { zone: 'Asia/Tokyo', from: NOON_IN_PARIS },
      { zone: 'America/New_York', from: NOON_IN_PARIS + 1000 },
    ]);

    expect((await stateOf(ann)).zones).toBeUndefined();
  });

  it('is known after a restart', async () => {
    await moveTo(ben, 'Asia/Tokyo');
    await household.restart();

    expect((await stateOf(ben)).zones).toEqual([{ zone: 'Asia/Tokyo', from: NOON_IN_PARIS }]);
  });

  it.each(['', 'Mars/Olympus', 5])('is refused when it is %j', async zone => {
    expect((await ben.request('POST', '/api/zone', { zone })).status).toBe(400);
  });
});

describe('a person who moves', () => {
  const wear = (person: Person) => person.request('POST', '/api/wear', { ids: ['tee'] });

  const turnDay = (person: Person) =>
    as(person, () => getDay(household.server.store as DayStore).turn());

  beforeEach(() => as(ben, () => household.server.store.save('item', anItem({ id: 'tee' }))));

  it('keeps an outfit on after landing on the day before', async () => {
    await moveTo(ben, 'Pacific/Apia');
    const morning = at('2027-01-06T08:00:00+13:00');
    setClock(morning);
    await wear(ben);

    setClock(morning + 4 * HOUR);
    await moveTo(ben, 'Pacific/Pago_Pago');
    turnDay(ben);
    expect((await stateOf(ben)).wearing?.ids).toEqual(['tee']);

    setClock(at('2027-01-07T05:00:00-11:00'));
    turnDay(ben);
    expect((await stateOf(ben)).wearing).toBeNull();
  });

  it('was there since the device noticed, not since it had a connection', async () => {
    await moveTo(ben, 'Europe/Paris');
    setClock(NOON_IN_PARIS + 20 * HOUR);
    await ben.request('POST', '/api/zone', { zone: 'Asia/Tokyo', ago: 12 * HOUR });

    setClock(NOON_IN_PARIS + 21 * HOUR);
    await ben.request('POST', '/api/zone', { zone: 'Asia/Seoul', ago: 48 * HOUR });

    expect((await stateOf(ben)).zones).toEqual([
      { zone: 'Europe/Paris', from: NOON_IN_PARIS },
      { zone: 'Asia/Tokyo', from: NOON_IN_PARIS + 8 * HOUR },
      { zone: 'Asia/Seoul', from: NOON_IN_PARIS + 8 * HOUR },
    ]);
  });

  it('has not moved when another browser has an older name for the zone', async () => {
    await moveTo(ben, 'Asia/Calcutta');
    await moveTo(ben, 'Asia/Kolkata');

    expect((await stateOf(ben)).zones).toEqual([{ zone: 'Asia/Calcutta', from: NOON_IN_PARIS }]);
  });

  it('stays where they were when a change with a move fails', async () => {
    await moveTo(ben, 'Asia/Tokyo');

    as(ben, () => {
      const { store } = household.server;

      expect(() =>
        store.change(() => {
          store.setZones([{ zone: 'America/New_York', from: 0 }]);
          throw new Error('disk full');
        }),
      ).toThrow('disk full');
    });

    expect((await stateOf(ben)).zones).toEqual([{ zone: 'Asia/Tokyo', from: NOON_IN_PARIS }]);
  });
});

describe('two people on one server', () => {
  beforeEach(() => moveTo(ben, 'America/Los_Angeles'));

  it('have their own night', () => {
    const tenInParis = at('2027-01-05T09:00:00Z');

    expect(as(ann, () => isNight(tenInParis))).toBe(false);
    expect(as(ben, () => isNight(tenInParis))).toBe(true);
  });

  it('mean their own eight in the morning', () => {
    expect(as(ann, () => parseTime('2027-01-08'))).toBe(at('2027-01-08T07:00:00Z'));
    expect(as(ben, () => parseTime('2027-01-08'))).toBe(at('2027-01-08T16:00:00Z'));
    expect(as(ben, () => parseTime('2027-02-30'))).toBeNaN();
  });

  it('are told to pack on their own evening, with their own hour', async () => {
    const leaves = at('2027-01-08T16:00:00Z');

    for (const person of [ann, ben]) {
      as(person, () => {
        const { store } = household.server;
        store.save('item', anItem({ id: 'tee' }));
        store.save('item', anItem({ id: 'chinos', type: 'chinos', name: 'Chinos' }));
        store.save('item', anItem({ id: 'shoes', type: 'sneaker', name: 'Trainers' }));
        store.save('trip', aTrip({ id: `trip-${person.id}`, from: leaves, days: 2 }));
      });
    }

    const getPacking = async (person: Person, now: string) => {
      setClock(at(now));
      await as(person, () => updateReminders(household.server));
      return (await stateOf(person)).notices.find(({ key }) => key.startsWith('pack:'));
    };

    expect((await getPacking(ann, '2027-01-07T17:05:00Z'))?.body).toContain('at 17:00');
    expect(await getPacking(ben, '2027-01-07T17:05:00Z')).toBeUndefined();
    expect((await getPacking(ben, '2027-01-08T02:05:00Z'))?.body).toContain('at 08:00');
  });

  it('have an event of a whole day on their own day, and one without a zone at its hour', async () => {
    const event = (uid: string, title: string, ...lines: string[]) =>
      ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`, ...lines, 'END:VEVENT'].join('\r\n');

    const calendar = await startHttpServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/calendar' });

      response.end(
        [
          'BEGIN:VCALENDAR',
          'VERSION:2.0',
          event('wed', 'Wedding of Jo', 'DTSTART;VALUE=DATE:20270109', 'DTEND;VALUE=DATE:20270110'),
          event('din', 'Dinner', 'DTSTART:20270110T190000', 'DTEND:20270110T210000'),
          event('fix', 'Interview', 'DTSTART:20270111T190000Z', 'DTEND:20270111T200000Z'),
          'END:VCALENDAR',
        ].join('\r\n'),
      );
    });

    withEnv({ DRESSER_ALLOW_PRIVATE_FETCH: '1' });

    const getPlans = (person: Person) =>
      as(person, async () => {
        const { store } = household.server;
        store.change(() => store.setSettings({ calendars: [`${calendar.url}/a.ics`] }));
        await syncCalendar(household.server);
        const plans = store.getAll('plan').sort((one, other) => one.at - other.at);
        return plans.map(plan => new Date(plan.at).toISOString().slice(0, 16));
      });

    expect(await getPlans(ann)).toEqual([
      '2027-01-09T11:00',
      '2027-01-10T18:00',
      '2027-01-11T19:00',
    ]);

    expect(await getPlans(ben)).toEqual([
      '2027-01-09T20:00',
      '2027-01-11T03:00',
      '2027-01-11T19:00',
    ]);

    const before = as(ben, () => household.server.store.getAll('plan').map(({ id }) => id));
    await moveTo(ben, 'Asia/Tokyo');

    expect((await getPlans(ben))[1]).toBe('2027-01-10T10:00');

    expect(as(ben, () => household.server.store.getAll('plan').map(({ id }) => id))).toEqual(
      before,
    );

    await calendar.close();
  });

  it('get no plan for an event of two days over the night the clocks change', async () => {
    setClock(at('2027-03-20T11:00:00Z'));

    const calendar = await startHttpServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/calendar' });

      const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'BEGIN:VEVENT',
        'UID:two',
        'SUMMARY:Wedding of Jo',
        'DTSTART;VALUE=DATE:20270327',
        'DTEND;VALUE=DATE:20270329',
        'END:VEVENT',
        'END:VCALENDAR',
      ];

      response.end(lines.join('\r\n'));
    });

    withEnv({ DRESSER_ALLOW_PRIVATE_FETCH: '1' });

    await as(ann, async () => {
      const { store } = household.server;
      store.change(() => store.setSettings({ calendars: [`${calendar.url}/a.ics`] }));
      await syncCalendar(household.server);
      expect(store.getAll('plan')).toEqual([]);
    });

    await calendar.close();
  });
});
