import { afterEach, beforeEach, expect, it } from 'vitest';
import type { ItemStatus } from '../../../domain/types.ts';
import type { TestDresser } from '../../fixtures/dresser.ts';
import { CLOTHES, startWithNothingOn } from '../../fixtures/nothing-on.ts';

const { whiteTee, stripedTee } = CLOTHES;

let dresser: TestDresser;

beforeEach(async () => {
  dresser = await startWithNothingOn();
});

afterEach(() => dresser.close());

const startWash = (...ids: string[]) => dresser.post('/api/laundry/start', { ids });
const statusOf = async (id: string) => (await dresser.item(id)).status;

it.each<ItemStatus>(['away', 'repair'])(
  'a piece that is %s stays out of the wash',
  async status => {
    await dresser.patch(`/api/items/${whiteTee}`, { status });

    await startWash(whiteTee, stripedTee);

    expect(await statusOf(whiteTee)).toBe(status);
    expect(await statusOf(stripedTee)).toBe('washing');
    expect((await startWash(whiteTee)).status).toBe(409);
  },
);
