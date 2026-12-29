import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { MOST_ZONES, timeZone } from './input.ts';

const Moved = z.object({ zone: timeZone });

export function addZoneRoutes({ app, store }: AppContext) {
  app.post('/api/zone', async request => {
    const { zone } = Moved.parse(request.body);
    const zones = store.getZones();
    if (zones.at(-1)?.zone === zone) {
      return { ok: true, rev: store.getRevision() };
    }

    const next = [...zones, { zone, from: store.now() }].slice(-MOST_ZONES);
    const saved = store.change(() => store.setZones(next));
    app.server.emit('dresser:zone');
    return saved;
  });
}
