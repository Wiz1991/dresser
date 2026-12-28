// People in one home share a machine: whoever comes later takes over what is already read. Only the machine, never who it belongs to.
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import type { Machine } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { getCurrentUserId, runAsUser } from '../../current-user.ts';
import { getMachine, getManualFile, type MachineKind, saveMachine } from './machine.ts';
import { getMachineKind, SLOW_ROUTE } from './machine-query.ts';

const Chosen = z.object({ brand: z.string().max(60), model: z.string().max(80) });

export function sharedMachineRoutes(context: AppContext) {
  const { app, store, media } = context;

  app.get('/api/machine/home', async request => ({
    data: machinesOfOthers(context, getMachineKind(request)).map(
      ({ machine: { brand, model } }) => ({
        brand,
        model,
      }),
    ),
  }));

  app.post('/api/machine/home', SLOW_ROUTE, async request => {
    const { brand, model } = Chosen.parse(request.body);
    const which = getMachineKind(request);
    const chosen = machinesOfOthers(context, which).find(
      other => other.machine.brand === brand && other.machine.model === model,
    );
    if (!chosen) {
      throw new AppError(404, 'not_found', 'That machine is not here any more');
    }
    const theirManual = runAsUser(chosen.owner, () => getManualFile(context, which));
    const hasManual = !!(await media.files.head(theirManual));
    if (hasManual) {
      await media.files.copy(theirManual, getManualFile(context, which));
    }
    const { manual } = chosen.machine;
    return store.change(() => {
      saveMachine(context, which, {
        ...chosen.machine,
        at: Date.now(),
        state: 'ready',
        step: undefined,
        error: undefined,
        found: undefined,
        ...(manual && { manual: { ...manual, file: hasManual } }),
      });
      return getMachine(context, which);
    }, 'Machine added');
  });
}

/** Each model once, and only those with programmes on file. */
function machinesOfOthers(
  context: AppContext,
  which: MachineKind,
): { owner: string; machine: Machine }[] {
  const seen = new Set<string>();
  return context.people
    .getAll()
    .filter(({ id }) => id !== getCurrentUserId())
    .flatMap(({ id }) => {
      const theirs = runAsUser(id, () => getMachine(context, which));
      return theirs && isWorthTaking(theirs) ? [{ owner: id, machine: theirs }] : [];
    })
    .filter(({ machine: { brand, model } }) => {
      const name = `${brand} ${model}`.toLowerCase();
      const isNew = !seen.has(name);
      seen.add(name);
      return isNew;
    });
}
const isWorthTaking = ({ sample, state, programmes }: Machine) =>
  !sample && state !== 'working' && programmes.length > 0;
