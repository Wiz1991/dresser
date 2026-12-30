import { AppError } from '../../../domain/app-error.ts';
import { capitalise, getShortName } from '../../../domain/clothes/names.ts';
import type { Draft, Item } from '../../../domain/types.ts';
import { SERVICE_PROBLEMS } from '../../ai/failures.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import type { BroughtBack } from '../../database/store/store.ts';
import { Retry } from '../../jobs/jobs.ts';
import { isStorageUnavailable } from '../../storage/storage.ts';
import { canSearchBy, type LabelClues } from '../imports/product-finder/product-finder.agent.ts';
import { nameDraft } from '../wardrobe/wording.ts';
import { isEmpty, type LabelRead } from './check-label.ts';
import { measureGarment } from './cut-garment.ts';
import {
  addIdentified,
  getOwnPhoto,
  isMeasured,
  registerDraftCutouts,
  startCutout,
} from './draft-cutout.ts';
import { addLabel, getLabelPages, hasPages, readLabelPhotos } from './draft-label.ts';
import { NOT_FOUND, searchProduct } from './draft-product.ts';
import { mergeFacts } from './merge-facts.ts';

const changeDraft = (
  { store }: AppContext,
  id: string,
  change: (draft: Draft) => Partial<Draft>,
): Draft | undefined =>
  store.change(() => {
    const draft = store.get('draft', id);
    return draft && store.save('draft', { ...draft, ...change(draft) });
  }).data;

const sayStep = (context: AppContext, id: string, step: string | undefined) =>
  changeDraft(context, id, () => ({ step }));

const getNamed = (item: Partial<Item>): Partial<Item> =>
  item.name || !item.type
    ? item
    : {
        ...item,
        name: capitalise(getShortName(item as Item)),
        src: { ...item.src, name: 'guess' },
      };

const finishDraft = (context: AppContext, id: string, note?: string) =>
  changeDraft(context, id, draft => {
    const missing = (['type', 'name'] as const).filter(fact => !draft.item[fact]);

    return {
      item: getNamed(draft.item),
      state: 'ready',
      step: undefined,
      error: undefined,
      unsure: [...new Set([...draft.unsure, ...missing])],
      ...(note && { notes: [...new Set([...(draft.notes ?? []), note])] }),
    };
  });

const failDraft = (context: AppContext, id: string) =>
  changeDraft(context, id, draft =>
    draft.state === 'working'
      ? { state: 'failed', step: undefined, error: 'Couldn’t read the photos' }
      : { step: undefined },
  );

function identifyOrFinish(context: AppContext, id: string) {
  const { front, back, shop } = context.store.get('draft', id)?.item.photos ?? {};

  if ((front || back || shop) && hasAI(context)) {
    sayStep(context, id, 'Working out what it is');
    context.jobs.add('draft.identify', { id }, { key: 'identify:' + id });
  } else {
    finishDraft(context, id);
  }
}

export const RETAKE_LABEL = 'Retake the label, flat and close';
export const NO_LABEL_READER = 'This server can’t read labels. Enter material and care yourself.';

const AI_AT_ONCE = 4;

interface ById {
  id: string;
}

export function registerDraftJobs(context: AppContext) {
  const { jobs } = context;
  const failed = ({ id }: ById) => {
    failDraft(context, id);
  };

  jobs.on('draft.photos', ({ id }: ById) => readPhotos(context, id), {
    lane: 'cpu',
    tries: 2,
    dead: failed,
  });

  registerDraftCutouts(context);

  context.store.on('undone', (broughtBack: BroughtBack[]) => {
    for (const { kind, id } of broughtBack) {
      if (kind === 'draft') {
        goOnReading(context, id);
      }
    }
  });

  jobs.on('draft.read', ({ id }: ById) => readDraftLabel(context, id), {
    lane: 'label',
    tries: 2,
    dead: failed,
  });

  jobs.on('draft.product', ({ id, clues }: ProductJob) => findProduct(context, id, clues), {
    lane: 'ai',
    atOnce: AI_AT_ONCE,
    tries: 1,
    dead: ({ id }) => afterSearch(context, id),
  });

  jobs.on('draft.identify', ({ id }: ById, { tries }) => identifyDraft(context, id, tries), {
    lane: 'ai',
    atOnce: AI_AT_ONCE,
    tries: 3,
    dead: ({ id }) => {
      finishDraft(context, id);
    },
  });

  jobs.on('draft.label', (job: LabelJob) => readNewLabel(context, job), {
    lane: 'label',
    tries: 2,
    dead: failed,
  });
}

function goOnReading(context: AppContext, id: string) {
  const { store, jobs } = context;
  const draft = store.get('draft', id);
  if (draft?.from !== 'photos') {
    return;
  }

  const isUnderWay = jobs
    .getOpenJobs()
    .some(({ payload }) => payload?.id === id || payload?.draft === id);
  if (isUnderWay) {
    return;
  }

  const photo = getOwnPhoto(draft.item.photos);

  if (draft.state === 'working') {
    startReading(context, draft);
  } else if (photo && (isMeasured(draft.item) || !draft.item.colour)) {
    startCutout(context, id, photo);
  }
}

export function startReading(context: AppContext, { id, item }: Draft) {
  const { jobs } = context;
  const photo = getOwnPhoto(item.photos);
  const hasLabel = getLabelPages(item.photos).length > 0;

  if (photo && !hasLabel && hasAI(context)) {
    jobs.add('draft.identify', { id }, { key: 'identify:' + id });
    startCutout(context, id, photo);
    return;
  }

  jobs.add(photo ? 'draft.photos' : 'draft.read', { id }, { key: 'photos:' + id });
}

async function readPhotos(context: AppContext, id: string) {
  let draft = context.store.get('draft', id);
  if (draft?.state !== 'working') {
    return;
  }

  const photo = getOwnPhoto(draft.item.photos);

  if (photo && !isMeasured(draft.item)) {
    draft = await measureColour(context, id, photo);
  }
  if (!draft) {
    return;
  }

  if (getLabelPages(draft.item.photos).length) {
    sayStep(context, id, 'Reading the label');
    context.jobs.add('draft.read', { id }, { key: 'read:' + id });
  } else {
    identifyOrFinish(context, id);
  }
}

async function readDraftLabel(context: AppContext, id: string) {
  const draft = context.store.get('draft', id);
  if (draft?.state !== 'working') {
    return;
  }

  const pages = getLabelPages(draft.item.photos);

  if (pages.length) {
    sayStep(context, id, 'Reading the label');
    const { label, clues } = await readLabelPhotos(context, pages);
    if (!changeDraft(context, id, now => withLabel(context, now, label))) {
      return;
    }

    if (canSearchBy(clues)) {
      lookForProduct(context, id, clues);
      return;
    }
  }

  identifyOrFinish(context, id);
}

async function measureColour(context: AppContext, id: string, photo: string) {
  sayStep(context, id, 'Reading the colour');
  const { item: found, why } = await measureGarment(context, photo);

  return changeDraft(context, id, now => {
    const item = mergeFacts(now.item, found);

    return {
      item,
      unsure: [...now.unsure, ...(item.src?.colour === 'guess' ? ['colour'] : [])],
      ...(why && { notes: [...(now.notes ?? []), why] }),
    };
  });
}

interface LabelJob extends ById {
  media: string;
  searched?: string;
}

async function readNewLabel(context: AppContext, { id, media, searched }: LabelJob) {
  const photos = context.store.get('draft', id)?.item.photos;
  if (photos?.label !== media) {
    return;
  }

  const pages = getLabelPages(photos);
  const { label, clues } = await readLabelPhotos(context, pages);
  const isCurrent = ({ item }: Draft) =>
    item.photos?.label === media && hasPages(item.photos, pages);
  const draft = changeDraft(context, id, now =>
    isCurrent(now) ? withLabel(context, now, label) : {},
  );
  if (draft && !isCurrent(draft)) {
    return;
  }

  const isNewNumber = !searched || clues.style !== searched;

  if (draft && !draft.item.url && isNewNumber && canSearchBy(clues)) {
    lookForProduct(context, id, clues);
  } else {
    sayStep(context, id, undefined);
  }
}

function withLabel(context: AppContext, draft: Draft, label: LabelRead) {
  const unreadNote = hasAI(context) ? RETAKE_LABEL : NO_LABEL_READER;

  return addLabel(draft, label, {
    unread: label.problem ?? (isEmpty(label) ? unreadNote : undefined),
    settled: [RETAKE_LABEL, NO_LABEL_READER, NOT_FOUND, ...SERVICE_PROBLEMS],
  });
}

interface ProductJob extends ById {
  clues: LabelClues;
}

function lookForProduct(context: AppContext, id: string, clues: LabelClues) {
  sayStep(context, id, 'Looking for the product');
  context.jobs.add('draft.product', { id, clues }, { key: 'product:' + id });
}

async function findProduct(context: AppContext, id: string, clues: LabelClues) {
  const draft = context.store.get('draft', id);
  if (!draft) {
    return;
  }

  changeDraft(context, id, await searchProduct(context, draft, clues));
  await nameDraft(context, id);
  afterSearch(context, id);
}

function afterSearch(context: AppContext, id: string) {
  if (context.store.get('draft', id)?.state === 'working') {
    identifyOrFinish(context, id);
  } else {
    sayStep(context, id, undefined);
  }
}

const MOST_IDENTIFY_TRIES = 3;

async function identifyDraft(context: AppContext, id: string, tries: number) {
  const draft = context.store.get('draft', id);
  if (draft?.state !== 'working') {
    return;
  }

  sayStep(context, id, 'Working out what it is');
  let found: Partial<Draft> = {};
  let note: string | undefined;

  try {
    const { identifyGarment } = await import('./identify.ts');
    found = await identifyGarment(context, draft);
  } catch (error) {
    if (isStorageUnavailable(error)) {
      throw error;
    }

    if (error instanceof AppError && error.code === 'not_kept') {
      changeDraft(context, id, () => ({ state: 'failed', step: undefined, error: error.message }));
      return;
    }

    if (error instanceof AppError && error.code === 'ai_down' && tries < MOST_IDENTIFY_TRIES) {
      throw new Retry(error.message, 5000 * tries);
    }
    if (!(error instanceof AppError)) {
      context.log.error({ err: String((error as Error)?.message ?? error) }, 'identify failed');
    }

    note = error instanceof AppError ? error.message : 'Add type and name';
  }

  const identify = ({ item, unsure }: Draft) => ({
    item: found.item ? withTyped(found.item, draft.item, item) : item,
    unsure: (found.unsure ?? unsure).filter(fact => item.src?.[fact as 'name'] !== 'you'),
    ...(found.notes && { notes: found.notes }),
  });

  changeDraft(context, id, now => addIdentified(now, draft, identify));
  finishDraft(context, id, note);
  readLateLabel(context, id, draft);
}

function readLateLabel({ store, jobs }: AppContext, id: string, before: Draft) {
  const media = store.get('draft', id)?.item.photos?.label;

  if (media && media !== before.item.photos?.label) {
    jobs.add('draft.label', { id, media }, { key: `label:${id}:${media}` });
  }
}

function withTyped(found: Partial<Item>, before: Partial<Item>, now: Partial<Item>): Partial<Item> {
  const typed = (Object.keys(now) as (keyof Item)[]).filter(
    fact => JSON.stringify(now[fact]) !== JSON.stringify(before[fact]),
  );
  const typedSources = Object.entries(now.src ?? {}).filter(
    ([fact, source]) => source !== before.src?.[fact as 'name'],
  );

  return {
    ...found,
    ...Object.fromEntries(typed.map(fact => [fact, now[fact]])),
    src: { ...found.src, ...Object.fromEntries(typedSources) },
  };
}
