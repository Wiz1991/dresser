import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import type { Item } from '../../../domain/types.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { toItem } from '../imports/product/to-item.ts';
import { canSearchBy, type LabelClues } from '../imports/product-finder/product-finder.agent.ts';
import { isEmpty, type LabelRead } from './check-label.ts';
import { cutGarment, reportNotInstalled } from './cut-garment.ts';
import { hasModel } from './cutout/model.ts';
import { NO_LABEL_READER, RETAKE_LABEL } from './draft-jobs.ts';
import {
  addLabelPages,
  getLabelFacts,
  getLabelPages,
  hasPages,
  mergeLabel,
  readLabelPhotos,
  removeLabelPage,
} from './draft-label.ts';
import { getProductOnLabel } from './draft-product.ts';
import { mergeFacts } from './merge-facts.ts';
import { drawIfNeeded } from './order-product-picture.ts';
import { mediaId, requirePicture } from './require-picture.ts';
import { deletePicturesLater } from './unused-pictures.ts';

interface ItemAnswer {
  undo?: string;
  rev: number;
  ok: true;
  data?: Item;
}

type Outcome = ItemAnswer | AppError;

const LONGEST = 25_000;

class HeldRequests {
  #waiting = new Map<string, (outcome: Outcome) => void>();

  async hold(key: string, late: Outcome, start: () => void): Promise<ItemAnswer> {
    let timer: NodeJS.Timeout | undefined;

    const outcome = await new Promise<Outcome>(resolve => {
      this.#waiting.set(key, resolve);
      timer = setTimeout(() => resolve(late), LONGEST).unref();
      start();
    });

    clearTimeout(timer);
    this.#waiting.delete(key);

    if (outcome instanceof AppError) {
      throw outcome;
    }

    return outcome;
  }

  find(key: string) {
    return this.#waiting.get(key);
  }
}

type ById = { Params: { id: string } };

interface LabelJob {
  id: string;
  media: string;
  searched?: string;
}

const NewPages = z.object({
  media: mediaId.optional(),
  more: z.array(mediaId).max(5).default([]),
});

interface ProductJob {
  id: string;
  clues: LabelClues;
}

const MOST_PHOTOS = 3;

const getLabelKey = ({ id, media }: LabelJob) => `label:${id}:${media}`;
const getCutoutKey = (id: string) => 'cutout:' + id;
const isGone = () => new AppError(404, 'not_found', 'That is not here any more.');

export function itemPhotoRoutes(context: AppContext) {
  const { app, store, jobs } = context;
  const held = new HeldRequests();

  app.post<ById>('/api/items/:id/label', async req => {
    const { media, more } = NewPages.parse(req.body ?? {});
    const job = startLabel(context, req.params.id, media, more);

    if (!hasAI(context)) {
      throw new AppError(409, 'no_reader', NO_LABEL_READER);
    }

    const key = getLabelKey(job);

    return held.hold(key, new AppError(503, 'still_reading', 'Still reading the label'), () =>
      jobs.add('item.label', job, { key }),
    );
  });

  app.delete<{ Params: { id: string; media: string } }>('/api/items/:id/label/:media', async req =>
    deletePage(context, req.params.id, req.params.media),
  );

  const unread = () => new AppError(422, 'unreadable', RETAKE_LABEL);

  jobs.on(
    'item.label',
    async (job: LabelJob) => {
      const answer = held.find(getLabelKey(job));
      const outcome = await readItemLabel(context, job);
      answer?.(outcome ?? unread());
    },
    { lane: 'label', tries: 2, dead: (job: LabelJob) => held.find(getLabelKey(job))?.(unread()) },
  );

  jobs.on('item.product', ({ id, clues }: ProductJob) => findItemProduct(context, id, clues), {
    lane: 'ai',
    tries: 1,
  });

  app.post<ById>('/api/items/:id/cutout', async req => {
    const item = store.getOrFail('item', req.params.id);
    const photo = photoToCut(item);
    if (!photo) {
      throw new AppError(400, 'no_picture', 'Add a front photo first');
    }

    requirePicture(context, photo);
    const key = getCutoutKey(item.id);

    return held.hold(key, { ok: true, rev: store.getRevision(), data: item }, () =>
      jobs.add('item.cutout', { id: item.id }, { key }),
    );
  });

  jobs.on(
    'item.cutout',
    async ({ id }: { id: string }) => {
      for (let round = 0; round < MOST_PHOTOS; round++) {
        const answer = held.find(getCutoutKey(id));
        const outcome = await cutItem(context, id);

        if (outcome) {
          answer?.(outcome);
          const item = store.get('item', id);
          if (item) {
            drawIfNeeded(context, item);
          }

          return;
        }
      }
    },
    {
      lane: 'cpu',
      tries: 2,
      dead: ({ id }) =>
        held.find(getCutoutKey(id))?.(new AppError(422, 'unreadable', 'Add a sharper photo')),
    },
  );
}

function startLabel(
  context: AppContext,
  id: string,
  media: string | undefined,
  more: string[],
): LabelJob {
  const { store } = context;
  const item = store.getOrFail('item', id);
  const photo = media ?? item.photos.label;
  if (!photo) {
    throw new AppError(400, 'no_picture', 'Take a label photo first');
  }

  const added = [photo, ...(media ? more : [])];
  added.forEach(page => requirePicture(context, page));
  const isNew = item.photos.label !== photo || added.length > 1;

  if (isNew) {
    store.change(() => {
      const now = store.getOrFail('item', id);
      store.save('item', { ...now, photos: addLabelPages(now, added), updated: Date.now() });
    });
  }

  return { id, media: photo };
}

function deletePage(context: AppContext, id: string, page: string) {
  const { store } = context;
  const before = store.getOrFail('item', id);
  if (!getLabelPages(before.photos).includes(page)) {
    throw isGone();
  }

  const stored = store.change(() => {
    const item = removeLabelPage(store.getOrFail('item', id), page);
    return store.save('item', { ...item, updated: Date.now() });
  }, 'Photo deleted');

  const { label: media } = stored.data!.photos;

  if (media) {
    const job = { id, media, searched: before.code };
    context.jobs.add('item.label', job, { key: `label:${id}:without:${page}` });
  }

  deletePicturesLater(context, { label: page });
  return stored;
}

async function readItemLabel(
  context: AppContext,
  { id, media, searched }: LabelJob,
): Promise<ItemAnswer | AppError | undefined> {
  const { store } = context;
  const item = store.get('item', id);
  if (!item) {
    return isGone();
  }

  const pages = getLabelPages(item.photos);
  if (!pages.includes(media)) {
    return isGone();
  }

  const { label, clues } = await readLabelPhotos(context, pages);
  if (isEmpty(label)) {
    return label.problem ? new AppError(422, 'not_read', label.problem) : undefined;
  }

  const facts = getFactsWithDoubts(label);

  if (!hasPages(store.get('item', id)?.photos, pages)) {
    return isGone();
  }

  const isNewNumber = !searched || clues.style !== searched;
  if (!item.url && isNewNumber && canSearchBy(clues)) {
    context.jobs.add('item.product', { id, clues }, { key: 'product:' + id });
  }

  return store.change(() => {
    const now = store.get('item', id);
    if (!now) {
      return;
    }

    const underItsName: Item = { ...now, src: { ...now.src, name: 'you' } };
    const joined = mergeLabel(underItsName, facts);

    return store.save('item', {
      ...joined,
      src: { ...joined.src, name: now.src?.name },
      updated: Date.now(),
    });
  }, 'Label read') as ItemAnswer;
}

async function findItemProduct(context: AppContext, id: string, clues: LabelClues) {
  const { store } = context;
  const item = store.get('item', id);
  if (!item || item.url) {
    return;
  }

  const { exact } = await getProductOnLabel(context, item, clues);
  if (!exact) {
    return;
  }

  const { product, photos, number } = exact;
  const { item: facts } = toItem(product);

  if (number) {
    facts.code = number;
  }

  store.change(() => {
    const now = store.get('item', id);
    if (!now || now.url) {
      return;
    }

    const settled = { type: 'you', name: 'you', colour: 'you' } as const;
    const joined = mergeFacts({ ...now, src: { ...now.src, ...settled } }, { ...facts, photos });
    const { type, name, colour } = now.src;
    const hasNewPicture = !now.photos.shop && !!joined.photos.shop;
    const isChosen = !!now.photos.shown || !!now.photos.flat;

    store.save('item', {
      ...joined,
      src: { ...joined.src, type, name, colour },
      photos: {
        ...joined.photos,
        ...(hasNewPicture && !isChosen && photos.shown && { shown: photos.shown }),
      },
      updated: Date.now(),
    });
  }, 'Found in a shop');
}

function getFactsWithDoubts(label: LabelRead): Partial<Item> {
  const facts = getLabelFacts(label);
  const doubts = Object.fromEntries(label.unsure.map(fact => [fact, 'guess' as const]));
  return { ...facts, src: { ...facts.src, ...doubts } };
}

const photoToCut = ({ photos }: Item) => photos.front ?? photos.shop;

async function cutItem(
  context: AppContext,
  id: string,
): Promise<ItemAnswer | AppError | undefined> {
  const { store } = context;
  const item = store.get('item', id);
  const photo = item && photoToCut(item);
  if (!photo) {
    return isGone();
  }

  const { item: found, ok } = await cutGarment(context, photo);

  if (!ok && !hasModel()) {
    deletePicturesLater(context, found.photos);
    return new AppError(409, 'no_cutter', reportNotInstalled(context));
  }

  if (!found.photos?.cut) {
    return new AppError(422, 'no_garment', 'Use a plain background');
  }
  if (storeCutout(context, id, photo, found)) {
    return { ok: true, rev: store.getRevision(), data: store.get('item', id) };
  }

  deletePicturesLater(context, found.photos);
}

function storeCutout({ store }: AppContext, id: string, photo: string, found: Partial<Item>) {
  return store.change(() => {
    const item = store.get('item', id);
    if (!item || photoToCut(item) !== photo) {
      return false;
    }

    const isMeasured = item.src.colour === 'photo' || item.src.colour === 'guess';
    const base: Item = isMeasured
      ? { ...item, src: { ...item.src, colour: undefined }, colour: '' }
      : item;

    store.save('item', {
      ...mergeFacts(base, found),
      photos: { ...item.photos, cut: found.photos?.cut },
      updated: Date.now(),
    });

    return true;
  }).data;
}
