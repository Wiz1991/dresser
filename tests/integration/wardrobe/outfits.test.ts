import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDay } from '../../../domain/day/day.ts';
import { createOutfit, getLookKey, getRestingOutfits } from '../../../domain/outfits/outfit.ts';
import { DAY } from '../../../domain/time.ts';
import type { State } from '../../../domain/types.ts';
import { runAsUser } from '../../../server/current-user.ts';
import { startDresser, type TestDresser } from '../../fixtures/dresser.ts';

const OFFICE = ['s12', 's6', 's16', 's19'];
let dresser: TestDresser;
const state = () => dresser.state();

const outfitFrom = (s: State, ids: string[]) =>
  createOutfit(s.items.filter(item => ids.includes(item.id)));

beforeEach(async () => {
  dresser = await startDresser({ modules: ['outfits'], sample: true });
});

afterEach(() => dresser.close());

describe('saved outfits', () => {
  it('can be saved, renamed and deleted, and undo brings one back', async () => {
    const saved = (await dresser.call('POST', '/api/outfits', { name: 'Friday', ids: OFFICE })).body
      .data;

    await dresser.call('PATCH', `/api/outfits/${saved.id}`, { name: 'Friday office' });
    expect((await state()).outfits[0]).toMatchObject({ name: 'Friday office', ids: OFFICE });

    const { undo } = (await dresser.call('DELETE', `/api/outfits/${saved.id}`)).body;
    expect((await state()).outfits.some(outfit => outfit.id === saved.id)).toBe(false);

    await dresser.call('POST', `/api/undo/${undo}`);
    expect((await state()).outfits.some(outfit => outfit.id === saved.id)).toBe(true);
  });

  it('refuses one piece alone, no name, and pieces that are not there', async () => {
    const save = async (name: string, ids: string[]) =>
      (await dresser.call('POST', '/api/outfits', { name, ids })).status;

    expect(await save('One', ['s6'])).toBe(400);
    expect(await save('  ', OFFICE)).toBe(400);
    expect(await save('Gone', ['s6', 'nothing'])).toBe(404);
  });

  it('loses a deleted garment, and goes when fewer than two are left', async () => {
    const pair = (await dresser.call('POST', '/api/outfits', { name: 'Pair', ids: ['s6', 's16'] }))
      .body.data;

    const { undo } = (await dresser.call('DELETE', '/api/items/s6')).body;

    const { outfits } = await state();
    expect(outfits.find(outfit => outfit.name === 'Office')!.ids).toEqual(['s12', 's16', 's19']);
    expect(outfits.some(outfit => outfit.id === pair.id)).toBe(false);
    await dresser.call('POST', `/api/undo/${undo}`);
    expect((await state()).outfits.find(outfit => outfit.id === pair.id)?.ids).toEqual(pair.ids);
  });

  it('of the sample wardrobe leave with it', async () => {
    await dresser.call('DELETE', '/api/sample');

    expect((await state()).outfits).toEqual([]);
  });
});

describe('outfits that were passed over', () => {
  it('rest after the second day, not after two taps on the same day', async () => {
    await dresser.call('POST', '/api/skip', { ids: OFFICE });
    await dresser.call('POST', '/api/skip', { ids: OFFICE });
    const once = await state();
    expect(getRestingOutfits(once)(outfitFrom(once, OFFICE))).toBe(false);

    const user = once.who!;

    runAsUser(user, () =>
      dresser.server.store.change(() =>
        getDay(dresser.server.store).skip(OFFICE, Date.now() + 3 * DAY),
      ),
    );

    const twice = { ...(await state()), now: Date.now() + 4 * DAY };
    expect(getRestingOutfits(twice)(outfitFrom(twice, OFFICE))).toBe(true);

    expect(
      getRestingOutfits({ ...twice, now: twice.now + 30 * DAY })(outfitFrom(twice, OFFICE)),
    ).toBe(false);
  });

  it('count from the start again once worn', async () => {
    await dresser.call('POST', '/api/skip', { ids: OFFICE });
    const before = await state();
    expect(Object.keys(before.skips!)).toEqual([getLookKey(outfitFrom(before, OFFICE))]);

    await dresser.call('POST', '/api/wear', { ids: OFFICE, occ: 'smartcasual' });

    expect((await state()).skips).toEqual({});
  });
});
