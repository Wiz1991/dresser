import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Day, getDay } from '../../../domain/day/day.ts';
import { isOutingOn } from '../../../domain/day/outings.ts';
import { getUsesToday } from '../../../domain/planning/planned-use.ts';
import { applyChanges } from '../../../web/src/lib/offline/everyday-changes.ts';
import { type TestDresser } from '../../fixtures/dresser.ts';
import { CLOTHES, startWithNothingOn } from '../../fixtures/nothing-on.ts';

const { whiteTee, stripedTee, indigoJeans, sweatpants, oldTee } = CLOTHES;
const at = (date: number, hour: number, minute = 0) =>
  new Date(2027, 0, date, hour, minute).getTime();

let dresser: TestDresser;
let day: Day;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: at(12, 18) });
  dresser = await startWithNothingOn();
  day = getDay(dresser.server.store);
  await dresser.post('/api/home', { ids: [sweatpants, oldTee] });
});

afterEach(async () => {
  await dresser.close();
  vi.useRealTimers();
});

const wearAt = (time: number, ...ids: string[]) => {
  vi.setSystemTime(time);
  return dresser.post('/api/wear', { ids });
};

const turnAt = (time: number) => {
  vi.setSystemTime(time);
  day.turn();
};

const wornNow = async () => (await dresser.state()).wearing?.ids;
const isHomeOnly = async () => (await dresser.state()).day.map(outing => !!outing.home);

describe('an outfit put on shortly before four', () => {
  it('stays on until the day turns again', async () => {
    const { total } = await dresser.item(whiteTee);
    await wearAt(at(13, 3, 40), whiteTee, indigoJeans);

    turnAt(at(13, 4, 6));
    expect(await wornNow()).toEqual([whiteTee, indigoJeans]);
    expect(await isHomeOnly()).toEqual([false]);

    turnAt(at(14, 3, 59));
    expect(await wornNow()).toEqual([whiteTee, indigoJeans]);

    turnAt(at(14, 4, 1));
    expect(await wornNow()).toBeUndefined();
    expect(await isHomeOnly()).toEqual([true]);
    expect(await dresser.item(whiteTee)).toMatchObject({ status: 'basket', total: total + 1 });
  });

  it('is put away at four when it was put on two hours before', async () => {
    await wearAt(at(13, 2), whiteTee, indigoJeans);

    turnAt(at(13, 4, 1));

    expect(await wornNow()).toBeUndefined();
  });

  it('is put away at four when somebody came home before', async () => {
    await wearAt(at(13, 2, 30), whiteTee, indigoJeans);
    vi.setSystemTime(at(13, 3));
    await dresser.post('/api/return', {});

    turnAt(at(13, 4, 1));

    expect(await isHomeOnly()).toEqual([true]);
  });

  it('lets the outfit of the evening before be put away', async () => {
    await wearAt(at(12, 19), stripedTee, indigoJeans);
    await wearAt(at(13, 3, 40), whiteTee, indigoJeans);

    turnAt(at(13, 4, 6));

    const state = await dresser.state();
    expect(state.day.map(outing => outing.ids)).toEqual([[whiteTee, indigoJeans]]);
    expect((await dresser.item(stripedTee)).status).toBe('basket');
    expect((await dresser.item(indigoJeans)).status).toBe('ready');
  });

  it('waits to be put away when another one is put on in the morning', async () => {
    await wearAt(at(13, 3, 40), whiteTee, indigoJeans);
    await wearAt(at(13, 10), stripedTee, indigoJeans);

    turnAt(at(13, 10, 5));

    const { day: outings, now } = await dresser.state();
    expect(outings.map(outing => outing.ids[0])).toEqual([whiteTee, stripedTee]);
    expect(outings.every(outing => isOutingOn(outing, now))).toBe(true);
  });

  it('is worn until the next turn for the plans, and in the copy of the browser', async () => {
    await wearAt(at(13, 3, 40), whiteTee, indigoJeans);
    const state = await dresser.state();

    expect(getUsesToday(state).find(use => use.at === at(13, 3, 40))?.end).toBe(at(14, 4));

    const offline = applyChanges(state, [
      { key: 'k', at: at(13, 5), method: 'POST', url: '/api/wear', body: { ids: [stripedTee] } },
    ]);

    expect(offline.day.map(outing => outing.ids[0])).toEqual([whiteTee, stripedTee]);
  });
});
