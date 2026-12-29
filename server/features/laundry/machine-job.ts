import { AppError } from '../../../domain/app-error.ts';
import type { Machine } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { safeFetch } from '../../http/safe-fetch.ts';
import { runInChildProcess } from '../../jobs/child-process.ts';
import {
  getMachine,
  getManualFile,
  getNewManualFile,
  type MachineKind,
  updateMachine,
} from './machine.ts';
import { findManuals } from './manual-finder.agent.ts';
import { flattenText } from './manual-links.ts';
import { readManual } from './manual-reader/manual-reader.agent.ts';
import { isSame } from './manual-reader/merge-readings.ts';

const BIG = 60 * 1024 * 1024;

const isPdf = (b: Buffer) => b.subarray(0, 1024).includes('%PDF-');

async function fetchManual(url: string, model: string): Promise<{ pdf: Buffer; url: string }> {
  const o = { max: BIG, timeout: 60_000, accept: 'application/pdf,text/html;q=0.9,*/*;q=0.5' };
  const first = await safeFetch(url, o);
  if (first.status >= 400) {
    throw new AppError(502, 'gone', 'That manual is not there any more');
  }
  if (isPdf(first.body)) {
    return { pdf: first.body, url: first.url };
  }
  if (!/html/i.test(first.type)) {
    throw new AppError(415, 'no_pdf', 'That address is not a PDF');
  }

  const page = first.body.toString('utf8');

  for (const link of await runInChildProcess('manuals', page, first.url, model)) {
    try {
      const x = await safeFetch(link, o);
      if (x.status < 400 && isPdf(x.body)) {
        return { pdf: x.body, url: x.url };
      }
    } catch {}
  }

  throw new AppError(415, 'no_pdf', 'No PDF on that page');
}

export function mentionsModel(pages: string[], model: string): 'yes' | 'family' | 'no' | 'unknown' {
  const all = flattenText(pages.join(' '));
  const m = flattenText(model.split('/')[0]);

  if (all.length < 400) {
    return 'unknown';
  }
  if (m.length > 2 && all.includes(m)) {
    return 'yes';
  }

  for (let n = m.length - 1; n >= Math.max(5, Math.ceil(m.length * 0.6)); n--) {
    if (all.includes(m.slice(0, n))) {
      return 'family';
    }
  }

  return 'no';
}

export interface ReadingJob {
  at: number;
  of?: MachineKind;
  from: 'find' | 'url' | 'file' | 'photos';
  url?: string;
  title?: string;
  media?: string[];
}

interface Reading {
  dresser: AppContext;
  job: ReadingJob;
  which: MachineKind;
  machine: Machine;
  step: (text: string) => void;
}

interface Manual {
  pdf?: Buffer;
  photos?: Buffer[];
  url?: string;
  title: string;
  isOther?: boolean;
}

export async function setUpMachine(context: AppContext, job: ReadingJob) {
  const which = job.of ?? 'machine';
  const isCurrent = () => getMachine(context, which)?.at === job.at;
  const before = getMachine(context, which);
  if (!before || !isCurrent()) {
    return;
  }

  const step = (text: string) => {
    if (isCurrent()) {
      updateMachine(context, which, { step: text });
    }
  };

  const reading: Reading = { dresser: context, job, which, machine: before, step };
  const manual = await getManual(reading);
  step('Reading');
  const { pdf, photos } = manual;
  const { brand, model } = before;

  const { count: pages, ...read } = await readManual(
    context,
    { pdf, photos, brand, model, of: which },
    step,
  );

  if (!isCurrent()) {
    return;
  }

  const isKept = !!pdf && (await keepManual(context, which, pdf));

  updateMachine(context, which, {
    ...read,
    kg: read.kg ?? before.kg,
    sample: undefined,
    programmes: [...read.programmes, ...getTypedIn(getMachine(context, which), read.programmes)],
    manual: {
      title: manual.title,
      ...(manual.url && { url: manual.url }),
      ...(pages && { pages }),
      ...(isKept && { file: true }),
      ...(manual.isOther && { other: true }),
      at: Date.now(),
    },
    state: 'ready',
    step: undefined,
    error: undefined,
    found: undefined,
  });
}

async function keepManual(context: AppContext, which: MachineKind, pdf: Buffer): Promise<boolean> {
  try {
    await context.media.files.put(getManualFile(context, which), pdf);
    return true;
  } catch (error) {
    context.log.error(error);
    return false;
  }
}

const getTypedIn = (now: Machine | null, read: Machine['programmes']) =>
  (now?.programmes ?? []).filter(
    programme =>
      programme.by === 'you' && !read.some(({ name }) => isSame(name) === isSame(programme.name)),
  );

async function getManual(reading: Reading): Promise<Manual> {
  const { dresser: context, job, which, machine: known, step } = reading;
  const title = job.title ?? `${known.brand} ${known.model}`.trim();

  if (job.from === 'find') {
    return findManual(reading);
  }

  if (job.from === 'photos') {
    const photos = await Promise.all((job.media ?? []).map(id => context.media.read(id)));
    return { photos, title };
  }

  if (job.from === 'url') {
    step('Downloading the manual');
    const { pdf, url } = await fetchManual(job.url!, known.model);
    return { pdf, url, title, isOther: (await namesModel(pdf, known.model)) === 'no' };
  }

  const pdf = await context.media.files.get(getNewManualFile(context, which));
  if (!pdf) {
    throw new AppError(404, 'no_manual', 'The manual is gone. Send it again');
  }

  return { pdf, title, isOther: (await namesModel(pdf, known.model)) === 'no' };
}

const namesModel = async (pdf: Buffer, model: string) =>
  mentionsModel(await runInChildProcess('pages', new Uint8Array(pdf)), model);

async function findManual({
  dresser: context,
  which,
  machine: known,
  step,
}: Reading): Promise<Manual> {
  step('Looking for the manual');
  const { manuals, models } = await findManuals(context, known.brand, known.model, which);

  updateMachine(context, which, {
    found: models.length ? [] : manuals,
    models: models.length ? models : undefined,
  });

  if (models.length) {
    throw new AppError(409, 'series', `${known.model} is a series. Which one is yours?`);
  }

  let problem = '';

  for (const found of manuals.slice(0, 5)) {
    step('Downloading the manual');

    try {
      const { pdf, url } = await fetchManual(found.url, known.model);
      const answer = await namesModel(pdf, known.model);

      if (answer === 'no' || (answer === 'unknown' && !found.exact)) {
        problem = 'other';
        continue;
      }

      return { pdf, url, title: found.title };
    } catch (error) {
      if (!(error instanceof AppError)) {
        throw error;
      }

      problem ||= error.code;
    }
  }

  throw new AppError(404, 'no_manual', getMissingReason(manuals.length, problem));
}

function getMissingReason(found: number, problem: string): string {
  if (!found) {
    return 'No manual found';
  }

  return problem === 'other'
    ? 'No manual for exactly this model'
    : 'The manual could not be downloaded';
}
