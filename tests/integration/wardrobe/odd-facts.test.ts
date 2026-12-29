import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Item } from '../../../domain/types.ts';
import { runAsUser } from '../../../server/current-user.ts';
import { startDresser, type TestDresser } from '../../fixtures/dresser.ts';

let dresser: TestDresser;
let garment: Item;

beforeEach(async () => {
  dresser = await startDresser();
  const added = await dresser.post('/api/items', { type: 'shirt', name: 'Shirt', price: 80 });
  garment = added.body.data;

  const { store } = dresser.server;

  runAsUser('owner', () =>
    store.change(() => store.save('item', { ...garment, price: 1e12, currency: '€' })),
  );
});

afterEach(() => dresser.close());

it('corrects a price that an older version kept with a sign for its currency', async () => {
  const saved = await dresser.patch(`/api/items/${garment.id}`, { price: 90, currency: '€' });

  expect(saved.status).toBe(200);
  expect(saved.body.data).toMatchObject({ price: 90, currency: 'EUR' });
});

it('changes other facts and leaves the odd ones', async () => {
  const saved = await dresser.patch(`/api/items/${garment.id}`, { name: 'Blue shirt' });

  expect(saved.body.data).toMatchObject({ name: 'Blue shirt', price: 1e12 });
});

it('still refuses a currency that is none', async () => {
  const refused = await dresser.patch(`/api/items/${garment.id}`, { currency: '?' });

  expect(refused.status).toBe(400);
});
