import { z } from 'zod';
import { DAY } from '../../../domain/time.ts';
import type { AppContext } from '../../context.ts';
import { addZone, timeZone } from './input.ts';

const LONGEST_AGO = 60 * DAY;
const Moved = z.object({ zone: timeZone, ago: z.number().min(0).catch(0) });

export function addZoneRoutes({ app, store }: AppContext) {
  app.post('/api/zone', async request => {
    const { zone, ago } = Moved.parse(request.body);
    const zones = store.getZones();
    const now = store.now();
    const since = zones.findLast(({ from }) => from <= now)?.from ?? 0;
    const next = addZone(zones, zone, Math.max(since, now - Math.min(ago, LONGEST_AGO)));

    if (next === zones) {
      return { ok: true, rev: store.getRevision() };
    }

    const saved = store.change(() => store.setZones(next));
    app.server.emit('dresser:zone');
    return saved;
  });
}
