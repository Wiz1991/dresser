import { parseGarmentWords } from '@komoda/domain/words/garment-words.ts';
import { getAbilities, toPublicFlatLay, toPublicTryOn } from '../../ai/abilities.ts';
import type { AppContext } from '../../context.ts';
import { ALSO_TABLETS } from '../../http/route-options.ts';

export function addStateRoutes({ app, store, people }: AppContext) {
  app.get('/healthz', { config: { open: true } }, async () => {
    store.db.$client.sql.exec('select 1').one();
    return { ok: true };
  });

  app.get('/api/state', ALSO_TABLETS, async request => {
    const state = store.getState(request.role!);

    return {
      ...state,
      flatlays: state.flatlays.map(toPublicFlatLay),
      watches: state.watches.map(watch => ({ ...watch, item: parseGarmentWords(watch.title) })),
      tryons: state.tryons.map(toPublicTryOn),
      can: getAbilities({ store }),
      ...people.getProfile(request.wall),
    };
  });

  app.post<{ Params: { token: string } }>('/api/undo/:token', ALSO_TABLETS, async request =>
    store.undo(request.params.token),
  );

  app.post<{ Params: { key: string } }>('/api/undo/change/:key', ALSO_TABLETS, async request =>
    store.undoSentChange(request.params.key),
  );
}
