// What the web app loads after every change, and taking a change back.

import { getAbilities, toPublicFlatLay, toPublicTryOn } from '../../ai/abilities.ts';
import type { AppContext } from '../../context.ts';
import { ALSO_TABLETS } from '../../http/route-options.ts';

export function addStateRoutes({ app, store, people }: AppContext) {
  app.get('/healthz', { config: { open: true } }, async () => {
    store.db.$client.prepare('select 1').get();
    return { ok: true };
  });
  app.get('/api/state', ALSO_TABLETS, async request => {
    const state = store.getState(request.role!);
    return {
      ...state,
      flatlays: state.flatlays.map(toPublicFlatLay),
      tryons: state.tryons.map(toPublicTryOn),
      can: getAbilities(),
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
