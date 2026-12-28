// What somebody plans to do, and what to wear for it.

import { z } from 'zod';
import { applyPatch, removeEmptyFields } from '../../../domain/day/patch.ts';
import type { AppContext } from '../../context.ts';
import { ALSO_TABLETS } from '../../http/route-options.ts';
import { type ById, itemIds, number, occasion, textField } from './input.ts';

const planPatch = z
  .object({
    title: textField(80).min(1),
    occ: occasion,
    at: number,
    place: textField(80),
    temp: number.min(-40).max(50).nullable(),
    rain: z.boolean().nullable(),
    ids: itemIds(12).nullable(),
    skip: z.number().int().min(0).max(50),
    hidden: z.boolean(),
  })
  .partial();
const newPlan = planPatch.required({ title: true, occ: true, at: true });

export function addPlanRoutes({ app, store }: AppContext) {
  app.post('/api/plans', async request => {
    const fields = newPlan.parse(request.body);
    return store.change(
      () =>
        store.save('plan', { id: store.newId('p'), source: 'you', ...removeEmptyFields(fields) }),
      'Added to the plan',
    );
  });
  app.patch<ById>('/api/plans/:id', ALSO_TABLETS, async request => {
    const patch = planPatch.parse(request.body);
    return store.change(() => {
      const plan = store.getOrFail('plan', request.params.id);
      return store.save('plan', applyPatch(plan, patch));
    }, 'Changed');
  });
  app.delete<ById>('/api/plans/:id', async request =>
    store.change(() => {
      const plan = store.getOrFail('plan', request.params.id);
      if (plan.source === 'calendar') {
        // deleted, it would come back with the next look at the calendar
        store.save('plan', { ...plan, hidden: true });
      } else {
        store.delete('plan', plan.id);
      }
    }, 'Removed'),
  );
}
