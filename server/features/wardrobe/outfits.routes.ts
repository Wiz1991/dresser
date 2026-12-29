import { z } from 'zod';
import { getDay } from '../../../domain/day/day.ts';
import { changeOutfit, saveOutfit } from '../../../domain/day/outfits.ts';
import type { FeatureModule } from '../../context.ts';
import { ALSO_TABLETS } from '../../http/route-options.ts';

const itemIds = z.array(z.string()).max(12);

const savedOutfit = z.object({
  name: z.string().trim().min(1, 'Give it a name.').max(60),
  ids: itemIds.min(2, 'An outfit needs two pieces.'),
});

type ById = { Params: { id: string } };

export const outfitRoutes: FeatureModule = ({ app, store }) => {
  const day = getDay(store);

  app.post('/api/outfits', async request => {
    const outfit = savedOutfit.parse(request.body);
    return store.change(() => saveOutfit(store, outfit), 'Saved');
  });

  app.patch<ById>('/api/outfits/:id', async request => {
    const change = savedOutfit.partial().parse(request.body);
    const { id } = request.params;

    return store.change(
      () => changeOutfit(store, id, store.withoutOvertaken('outfit', id, change)),
      'Saved',
    );
  });

  app.delete<ById>('/api/outfits/:id', async request =>
    store.change(() => {
      const outfit = store.getOrFail('outfit', request.params.id);
      store.delete('outfit', outfit.id);
    }, 'Deleted'),
  );

  app.post('/api/skip', ALSO_TABLETS, async request => {
    const { ids } = z.object({ ids: itemIds.min(1) }).parse(request.body);
    return store.change(() => day.skip(ids));
  });
};
