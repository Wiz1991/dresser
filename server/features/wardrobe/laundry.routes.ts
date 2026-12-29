import { z } from 'zod';
import { getDay } from '../../../domain/day/day.ts';
import {
  emptyMachine,
  markClean,
  setBasket,
  setStain,
  startWash,
} from '../../../domain/day/laundry.ts';
import { STAIN_NAMES } from '../../../domain/laundry/stains.ts';
import type { AppContext } from '../../context.ts';
import { ALSO_TABLETS } from '../../http/route-options.ts';
import { itemIds, MOST_PIECES, number } from './input.ts';

const basketChange = z.object({ ids: itemIds(MOST_PIECES).min(1), on: z.boolean() });

const stainChange = z.object({
  id: z.string(),
  stain: z.enum(STAIN_NAMES).nullable(),
  basket: z.boolean().optional(),
});

const washStart = z.object({
  load: z.enum(['dark', 'light', 'delicate', 'wool', 'hand', 'clean', 'wipe']).optional(),
  ids: itemIds(MOST_PIECES).optional(),
  minutesAgo: number.min(0).max(1440).default(0),
  minutes: number.min(5).max(600).optional(),
});

export function addLaundryRoutes({ app, store }: AppContext) {
  const day = getDay(store);
  const withoutMoved = (ids: string[]) =>
    ids.filter(itemId => !store.isOvertaken('item', itemId, 'status'));

  app.post('/api/laundry/basket', ALSO_TABLETS, async request => {
    const change = basketChange.parse(request.body);

    return store.change(
      () => setBasket(store, day, { ...change, ids: withoutMoved(change.ids) }),
      change.on ? 'In the wash basket' : 'Out of the basket',
    );
  });

  app.post('/api/laundry/stain', ALSO_TABLETS, async request => {
    const change = stainChange.parse(request.body);
    return store.change(() => setStain(store, day, change), change.stain ? 'Stain' : 'Stain gone');
  });

  app.post('/api/laundry/start', ALSO_TABLETS, async request => {
    const wash = washStart.parse(request.body);
    return store.change(() => startWash(store, day, wash), 'Wash started');
  });

  app.post('/api/laundry/empty', ALSO_TABLETS, async request => {
    const run = z.object({ load: z.string().max(60) }).parse(request.body);
    return store.change(() => emptyMachine(store, day, run), 'Emptied');
  });

  app.post('/api/laundry/dry', ALSO_TABLETS, async request => {
    const pieces = z.object({ ids: itemIds(MOST_PIECES).min(1) }).parse(request.body);

    return store.change(
      () => markClean(store, day, { ids: withoutMoved(pieces.ids) }),
      'Clean and put away',
    );
  });
}
