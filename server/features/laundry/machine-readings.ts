// Reading the manual of a machine as a background job: starting it, what follows when it is done, and what is said when it fails.
import type { Machine } from '../../../domain/types.ts';
import { requireAI } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { addNotice, removeNotice } from '../notifications/notifications.ts';
import {
  getMachine,
  getNewManualFile,
  type MachineKind,
  saveMachine,
  updateMachine,
} from './machine.ts';
import { type ReadingJob, setUpMachine } from './machine-job.ts';

const JOBS: Record<MachineKind, string> = { machine: 'machine.read', dryer: 'dryer.read' };
const NAMES: Record<MachineKind, string> = { machine: 'Washing machine', dryer: 'Tumble dryer' };

export const createEmptyMachine = (): Machine => ({
  brand: '',
  model: '',
  spins: [],
  drawer: {},
  programmes: [],
  notes: [],
  state: 'ready',
  at: Date.now(),
});

/** One reading at a time. A new one replaces what waits. */
export function startReading(
  context: AppContext,
  which: MachineKind,
  source: Omit<ReadingJob, 'at' | 'of'>,
  changes: Partial<Machine> = {},
) {
  const { store, jobs } = context;
  requireAI();
  const at = Date.now();
  removeNotice(context, which);
  return store.change(() => {
    saveMachine(context, which, {
      ...createEmptyMachine(),
      ...getMachine(context, which),
      ...changes,
      at,
      state: 'working',
      step: 'Starting',
      error: undefined,
      models: undefined,
    });
    cancelReading(context, which);
    jobs.add(JOBS[which], { ...source, of: which, at });
    return getMachine(context, which);
  });
}
export const cancelReading = ({ jobs }: AppContext, which: MachineKind) => jobs.cancel(JOBS[which]);

export function handleReadings(context: AppContext) {
  for (const which of ['machine', 'dryer'] as const) {
    context.jobs.on(
      JOBS[which],
      async (job: ReadingJob) => finish(context, which, { ...job, of: which }),
      {
        tries: 3,
        retryOn: ['ai_down', 'timeout'],
        lane: 'machine',
        dead: (job: ReadingJob, reason) => {
          if (getMachine(context, which)?.at === job.at) {
            updateMachine(context, which, {
              state: 'failed',
              step: undefined,
              error: isSentence(reason) ? reason : 'The manual could not be read',
            });
          }
          void dropFiles(context, { ...job, of: which });
        },
      },
    );
  }
}
/** Not the message of a program, which nobody should have to read. */
const isSentence = (text: string) => /^[A-Z][^{}<>]*$/.test(text) && text.length < 160;

async function finish(context: AppContext, which: MachineKind, job: ReadingJob) {
  await setUpMachine(context, job);
  const now = getMachine(context, which);
  if (now?.at === job.at && now.state === 'ready') {
    await sayReady(context, which, now);
  }
  await dropFiles(context, job);
}
function sayReady(context: AppContext, which: MachineKind, { programmes }: Machine) {
  const unsure = programmes.filter(programme => programme.unsure.length).length;
  return addNotice(context, {
    key: which,
    kind: 'job',
    title: `${NAMES[which]} ready`,
    body: `${programmes.length} programmes${unsure ? `, ${unsure} to check` : ''}`,
    link: '#laundry-' + which,
  });
}
/** Takes away what was sent for the reading. Never throws: a reading that is done must not start again because of a file. */
async function dropFiles(context: AppContext, job: ReadingJob) {
  const { media, log } = context;
  try {
    await media.files.remove([getNewManualFile(context, job.of)]);
    for (const id of job.media ?? []) {
      await media.remove(id);
    }
  } catch (error) {
    log.error(error);
  }
}
