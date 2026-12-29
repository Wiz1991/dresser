import { z } from 'zod';
import { getDay } from '../../../domain/day/day.ts';
import { removeEmptyFields } from '../../../domain/day/patch.ts';
import { changeTrip, deleteTrip } from '../../../domain/day/trips.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import { type ById, itemIds, MOST_PIECES, number, occasion, textField } from './input.ts';

const tripPatch = z
  .object({
    place: textField(80).min(1),
    lat: number.nullable(),
    lon: number.nullable(),
    from: number,
    days: z.number().int().min(1).max(60),
    temp: number.min(-40).max(50).nullable(),
    rain: z.boolean().nullable(),
    acts: z.array(occasion).max(60),
    packed: itemIds(MOST_PIECES),
    swaps: z.record(z.string(), itemIds(12)).nullable(),
    laundry: z.boolean(),
    state: z.enum(['planned', 'away', 'done']),
  })
  .partial();

const tripChange = tripPatch.extend({
  ticks: z.object({ ids: itemIds(MOST_PIECES), on: z.boolean() }).optional(),
});

const newTrip = tripPatch.required({ place: true, from: true, days: true });
const SAID = { planned: 'Changed', away: 'Have a good trip', done: 'Welcome back' };

export function addTripRoutes({ app, store }: AppContext) {
  const day = getDay(store);

  app.post('/api/trips', async request => {
    const fields = newTrip.parse(request.body);

    return store.change(
      () =>
        store.save('trip', {
          id: createId('t'),
          acts: [],
          packed: [],
          state: 'planned',
          ...removeEmptyFields(fields),
        }),
      'Trip added',
    );
  });

  app.patch<ById>('/api/trips/:id', async request => {
    const patch = tripChange.parse(request.body);
    const { id } = request.params;

    return store.change(
      () => changeTrip(store, day, id, store.withoutOvertaken('trip', id, patch)),
      patch.state ? SAID[patch.state] : 'Changed',
    );
  });

  app.delete<ById>('/api/trips/:id', async request =>
    store.change(() => deleteTrip(store, day, request.params.id), 'Removed'),
  );
}
