// Reading the photos of a draft, step by step: cut out, label, product, what it is.

import { capitalise, getShortName } from '../../../domain/clothes/names.ts';
import { AppError } from '../../../domain/fail.ts';
import type { Draft, Item } from '../../../domain/types.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { Retry } from '../../jobs/jobs.ts';
import { isStorageUnavailable } from '../../storage/storage.ts';
import { canSearchBy, type LabelClues } from '../imports/product-finder/product-finder.agent.ts';
import { nameDraft } from '../wardrobe/wording.ts';
import { isEmpty, type LabelRead } from './check-label.ts';
import { cutGarment } from './cut-garment.ts';
import { addLabel, getLabelPages, hasPages, readLabelPhotos } from './draft-label.ts';
import { NOT_FOUND, searchProduct } from './draft-product.ts';
import { mergeFacts } from './merge-facts.ts';
import { deletePicturesLater } from './unused-pictures.ts';

// Changing a draft while jobs work on it and the person may be typing.

/** Changes a draft, or does nothing when it has been thrown away or added in the meantime. */
const changeDraft = (
  { store }: AppContext,
  id: string,
  change: (draft: Draft) => Partial<Draft>,
): Draft | undefined =>
  store.change(() => {
    const draft = store.get('draft', id);
    return draft && store.save('draft', { ...draft, ...change(draft) });
  }).data;

/** Says what is happening now, or nothing any more. */
const sayStep = (context: AppContext, id: string, step: string | undefined) =>
  changeDraft(context, id, () => ({ step }));

/** Without any other name it is called what it is: "Navy shirt". */
const named = (item: Partial<Item>): Partial<Item> =>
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
      item: named(draft.item),
      state: 'ready',
      step: undefined,
      error: undefined,
      unsure: [...new Set([...draft.unsure, ...missing])],
      ...(note && { notes: [...(draft.notes ?? []), note] }),
    };
  });

const failDraft = (context: AppContext, id: string) =>
  changeDraft(context, id, draft =>
    draft.state === 'working'
      ? { state: 'failed', step: undefined, error: 'Photos could not be read' }
      : { step: undefined },
  );

/** A label alone has no picture to look at. */
function identifyOrFinish(context: AppContext, id: string) {
  const { front, back, shop } = context.store.get('draft', id)?.item.photos ?? {};
  if ((front || back || shop) && hasAI()) {
    sayStep(context, id, 'Working out what it is');
    context.jobs.add('draft.identify', { id }, { key: 'identify:' + id });
  } else {
    finishDraft(context, id);
  }
}

export const RETAKE_LABEL = 'Retake the label, flat and close';
export const NO_LABEL_READER = 'Labels are not read on this server. Enter fibres and care by hand.';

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
  jobs.on('draft.product', ({ id, clues }: ProductJob) => findProduct(context, id, clues), {
    lane: 'ai',
    // every try is paid for, and the garment can be added without it
    tries: 1,
    dead: ({ id }) => afterSearch(context, id),
  });
  jobs.on('draft.identify', ({ id }: ById, { tries }) => identifyDraft(context, id, tries), {
    lane: 'ai',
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

/* ---------- photos ---------- */
/** Every part is stored as soon as it is known, so a restart goes on where it stopped. */
async function readPhotos(context: AppContext, id: string) {
  let draft = context.store.get('draft', id);
  if (draft?.state !== 'working') {
    return;
  }
  const { front, back, cut } = draft.item.photos ?? {};
  const photo = front ?? back;
  if (photo && !cut) {
    draft = await cutOut(context, id, photo);
    if (!draft) {
      return;
    }
  }
  const pages = getLabelPages(draft.item.photos);
  if (pages.length) {
    sayStep(context, id, 'Reading the label');
    const { label, clues } = await readLabelPhotos(context, pages);
    if (!changeDraft(context, id, now => withLabel(now, label))) {
      return;
    }
    if (canSearchBy(clues)) {
      lookForProduct(context, id, clues);
      return;
    }
  }
  identifyOrFinish(context, id);
}

/** Undefined when the draft is gone by the time it is cut out. */
async function cutOut(context: AppContext, id: string, photo: string) {
  sayStep(context, id, 'Reading the colour');
  const { item: found, why } = await cutGarment(context, photo);
  const draft = changeDraft(context, id, now => {
    const item = mergeFacts(now.item, found);
    return {
      item,
      unsure: [...now.unsure, ...(item.src?.colour === 'guess' ? ['colour'] : [])],
      ...(why && { notes: [...(now.notes ?? []), why] }),
    };
  });
  if (!draft) {
    deletePicturesLater(context, found.photos);
  }
  return draft;
}

/* ---------- the label ---------- */
interface LabelJob extends ById {
  media: string;
  /** The number that was looked for already. The same one is not paid for twice. */
  searched?: string;
}
/** A label that was added after the photos were read. */
async function readNewLabel(context: AppContext, { id, media, searched }: LabelJob) {
  const photos = context.store.get('draft', id)?.item.photos;
  if (photos?.label !== media) {
    return;
  }
  const pages = getLabelPages(photos);
  const { label, clues } = await readLabelPhotos(context, pages);
  const isCurrent = ({ item }: Draft) =>
    item.photos?.label === media && hasPages(item.photos, pages);
  const draft = changeDraft(context, id, now => (isCurrent(now) ? withLabel(now, label) : {}));
  if (draft && !isCurrent(draft)) {
    return; // another reading is on its way
  }
  const isNewNumber = !searched || clues.style !== searched;
  if (draft && !draft.item.url && isNewNumber && canSearchBy(clues)) {
    lookForProduct(context, id, clues);
  } else {
    sayStep(context, id, undefined);
  }
}

function withLabel(draft: Draft, label: LabelRead) {
  const unreadNote = hasAI() ? RETAKE_LABEL : NO_LABEL_READER;

  return addLabel(draft, label, {
    unread: isEmpty(label) ? unreadNote : undefined,
    settled: [RETAKE_LABEL, NO_LABEL_READER, NOT_FOUND],
  });
}

/* ---------- the product ---------- */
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

/** Goes on with what comes after the search, whether it found something or not. */
function afterSearch(context: AppContext, id: string) {
  if (context.store.get('draft', id)?.state === 'working') {
    identifyOrFinish(context, id);
  } else {
    sayStep(context, id, undefined);
  }
}

/* ---------- what it is ---------- */
const MOST_IDENTIFY_TRIES = 3;

async function identifyDraft(context: AppContext, id: string, tries: number) {
  const draft = context.store.get('draft', id);
  if (draft?.state !== 'working') {
    return;
  }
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
  changeDraft(context, id, now => ({
    ...(found.item && { item: withTyped(found.item, draft.item, now.item) }),
    ...(found.unsure && {
      unsure: found.unsure.filter(fact => now.item.src?.[fact as 'name'] !== 'you'),
    }),
    ...(found.notes && { notes: found.notes }),
  }));
  finishDraft(context, id, note);
}

/** The person may have typed something while the model was looking: that stays. */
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
