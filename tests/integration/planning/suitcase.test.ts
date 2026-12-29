import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { planTripOutfits } from '../../../domain/planning/trips.ts';
import { HOUR } from '../../../domain/time.ts';
import type { ItemStatus, Trip } from '../../../domain/types.ts';
import type { TestDresser } from '../../fixtures/dresser.ts';
import { CLOTHES, startWithNothingOn } from '../../fixtures/nothing-on.ts';

const { whiteTee, stripedTee, indigoJeans, trainers } = CLOTHES;

let dresser: TestDresser;
let tripId: string;

const packed = [whiteTee, stripedTee, indigoJeans, trainers, 'basic:Toiletries'];
const swaps = {
  0: [whiteTee, indigoJeans, trainers],
  1: [stripedTee, indigoJeans, trainers],
};

beforeEach(async () => {
  dresser = await startWithNothingOn();

  for (const { id } of (await dresser.state()).trips) {
    await dresser.delete(`/api/trips/${id}`);
  }

  for (const id of [whiteTee, stripedTee, indigoJeans, trainers]) {
    await dresser.patch(`/api/items/${id}`, { status: 'ready' });
  }

  const from = Date.now() + HOUR;
  const { body } = await dresser.post('/api/trips', { place: 'Oslo', from, days: 2, temp: 20 });
  tripId = body.data.id;
  await changeTrip({ packed, swaps });
});

afterEach(() => dresser.close());

const changeTrip = (change: Partial<Trip>) => dresser.patch(`/api/trips/${tripId}`, change);
const getTrip = async () => (await dresser.state()).trips.find(trip => trip.id === tripId)!;
const statusOf = async (id: string) => (await dresser.item(id)).status;

const getDays = async () => {
  const state = await dresser.state();
  return planTripOutfits(state, state.trips.find(trip => trip.id === tripId)!).days;
};

describe('a piece that was ticked', () => {
  it('is no longer ticked once it is in the laundry, until that is undone', async () => {
    const { body } = await dresser.post('/api/laundry/basket', { ids: [whiteTee], on: true });
    expect((await getTrip()).packed).toEqual(packed.filter(id => id !== whiteTee));

    await dresser.post(`/api/undo/${body.undo}`);
    expect((await getTrip()).packed).toEqual(packed);
  });

  it.each<ItemStatus>(['basket', 'away', 'repair'])(
    'does not travel while it is %s',
    async status => {
      await dresser.patch(`/api/items/${whiteTee}`, { status });

      await changeTrip({ state: 'away', packed });

      expect(await statusOf(whiteTee)).toBe(status);
      expect(await statusOf(stripedTee)).toBe('packed');
      expect((await getTrip()).packed).toEqual(packed.filter(id => id !== whiteTee));
      expect((await getDays())[0].outfit!.ids).not.toContain(whiteTee);
    },
  );
});

describe('nothing stays packed', () => {
  beforeEach(() => changeTrip({ state: 'away' }));

  it('when it is taken off the list on the way', async () => {
    await changeTrip({ packed: packed.filter(id => id !== whiteTee) });
    expect(await statusOf(whiteTee)).toBe('ready');

    await changeTrip({ state: 'done' });
    expect(await statusOf(stripedTee)).toBe('basket');
  });

  it('when the list is shorter as the trip is finished', async () => {
    await changeTrip({ state: 'done', packed: [stripedTee] });

    expect(await statusOf(whiteTee)).toBe('ready');
    expect(await statusOf(stripedTee)).toBe('basket');
  });

  it('when you did not leave after all', async () => {
    await changeTrip({ state: 'planned' });

    expect(await statusOf(whiteTee)).toBe('ready');
    expect(await statusOf(stripedTee)).toBe('ready');
  });
});

it('a piece that is added on the way is packed', async () => {
  await changeTrip({ state: 'away', packed: [whiteTee] });
  await changeTrip({ packed: [whiteTee, stripedTee] });

  expect(await statusOf(stripedTee)).toBe('packed');
});

it('getting dressed on the way leaves the other days their outfits', async () => {
  await changeTrip({ state: 'away', swaps: null as never });

  await dresser.post('/api/wear', { ids: [whiteTee, indigoJeans, trainers] });

  for (const { outfit } of await getDays()) {
    expect(outfit!.ids).toEqual(expect.arrayContaining([indigoJeans, trainers]));
  }
});

it('an outfit taken back on the way is in the suitcase again', async () => {
  await changeTrip({ state: 'away' });
  await dresser.post('/api/wear', { ids: [whiteTee, indigoJeans, trainers] });

  await dresser.post('/api/wear/cancel');

  expect(await statusOf(whiteTee)).toBe('packed');
});

it('a day whose top is deleted gets another one and keeps the rest', async () => {
  await dresser.delete(`/api/items/${whiteTee}`);

  const [first, second] = await getDays();

  expect(first.outfit!.o.top).toBeDefined();
  expect(first.outfit!.ids).toEqual(expect.arrayContaining([indigoJeans, trainers]));
  expect(second.outfit!.ids.toSorted()).toEqual(swaps[1].toSorted());
});
