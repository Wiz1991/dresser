import { waitForMemory } from '@komoda/server/worker/wait-for-memory.ts';
import { expect, it } from 'vitest';

const MB = 2 ** 20;

it('lets uploads in while there is room, and always lets one in', async () => {
  const order: string[] = [];
  const { promise: gate, resolve: open } = Promise.withResolvers<void>();

  const upload = (name: string, size: number) =>
    waitForMemory(size, async () => {
      order.push(name);
      await gate;
    });

  const all = [upload('huge', 40 * MB), upload('small', MB), upload('other', MB)];
  await Promise.resolve();
  expect(order).toEqual(['huge']);
  open();
  await Promise.all(all);
  expect(order).toEqual(['huge', 'small', 'other']);
});
