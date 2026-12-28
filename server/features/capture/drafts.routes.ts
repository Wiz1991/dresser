// Drafts: garments that are being read, corrected by the person, and then added or joined to one that is there.
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import type { Draft, Item, ItemPhotos } from '../../../domain/types.ts';
import { hasPictures } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import { optionalField } from '../wardrobe/garment-fields.ts';
import { addLabelPages, getLabelPages, removeDraftLabelPage } from './draft-label.ts';
import { applyEdits, hasValue, mergeFacts, SHOTS } from './merge-facts.ts';
import { drawIfNeeded } from './order-product-picture.ts';
import { mediaId, requirePicture } from './require-picture.ts';
import { deletePicturesLater } from './unused-pictures.ts';

type ById = { Params: { id: string } };
type ByPage = { Params: { id: string; media: string } };

const NewDraft = z.object({
  photos: z
    .object({
      front: mediaId,
      back: mediaId,
      texture: mediaId,
      label: mediaId,
      /** the other parts of the label */
      labelMore: z.array(mediaId).max(5),
      /** other photos of the front, the back and the fabric */
      more: z.array(mediaId).max(12),
    })
    .partial()
    .refine(photos => SHOTS.some(shot => photos[shot]), 'Take a photo first'),
});
const Correction = z.object({
  item: z.unknown().optional(),
  candidates: z.null().optional(),
});
const Acceptance = z.object({
  item: z.unknown().optional(),
  into: z.string().max(60).optional(),
});

export function draftRoutes(context: AppContext) {
  const { app, store } = context;
  app.post('/api/drafts', async req => startDraft(context, NewDraft.parse(req.body).photos));
  app.patch<ById>('/api/drafts/:id', async req =>
    correctDraft(context, req.params.id, Correction.parse(req.body)),
  );
  app.delete<ById>('/api/drafts/:id', async req => {
    const draft = store.getOrFail('draft', req.params.id);
    const removed = store.change(() => {
      store.delete('draft', draft.id);
    }, 'Removed');
    deletePicturesLater(context, draft.item.photos);
    return removed;
  });
  app.delete<ByPage>('/api/drafts/:id/label/:media', async req =>
    deletePage(context, req.params.id, req.params.media),
  );
  app.post<ById>('/api/drafts/:id/accept', async req =>
    acceptDraft(context, req.params.id, Acceptance.parse(req.body ?? {})),
  );
}

export function startDraft(context: AppContext, photos: ItemPhotos) {
  const { labelMore = [], more = [] } = photos;
  for (const photo of [...SHOTS.map(shot => photos[shot]), ...labelMore, ...more]) {
    if (photo) {
      requirePicture(context, photo);
    }
  }
  const draft: Draft = {
    id: createId('d'),
    from: 'photos',
    state: 'working',
    step: 'Waiting to start',
    item: { photos },
    unsure: [],
    created: Date.now(),
  };
  const stored = context.store.change(() => context.store.save('draft', draft));
  context.jobs.add('draft.photos', { id: draft.id }, { key: 'photos:' + draft.id });
  return stored;
}

function correctDraft(
  context: AppContext,
  draftId: string,
  { item, candidates }: z.infer<typeof Correction>,
) {
  const { store } = context;
  const before = store.getOrFail('draft', draftId);
  const photosBefore = before.item.photos;
  const { photos } = applyEdits(before.item, item);
  for (const kind of [...SHOTS, 'cut', 'shop'] as const) {
    const photo = photos?.[kind];
    if (photo && photo !== photosBefore?.[kind]) {
      requirePicture(context, photo);
    }
  }
  const newLabel = photos?.label !== photosBefore?.label ? photos?.label : undefined;
  const pagesBefore = getLabelPages(photosBefore);
  const newPages = newLabel
    ? getLabelPages(photos).filter(page => page === newLabel || !pagesBefore.includes(page))
    : [];
  newPages.forEach(page => requirePicture(context, page));
  // while it is being read anyway, the label is read along with the other photos
  const readsLabel = !!newLabel && before.state !== 'working';
  const stored = store.change(() => {
    const draft = store.getOrFail('draft', draftId);
    const corrected = applyEdits(draft.item, item);
    if (newLabel) {
      const { label, labelMore } = draft.item.photos ?? {};
      const withOldLabel = { ...corrected.photos, label, labelMore };
      corrected.photos = addLabelPages({ photos: withOldLabel }, newPages);
    }
    const isSettled = (fact: string) =>
      corrected.src?.[fact as 'name'] === 'you' && hasValue(corrected[fact as 'name']);
    return store.save('draft', {
      ...draft,
      item: corrected,
      ...(candidates === null && { candidates: undefined }),
      unsure: draft.unsure.filter(fact => !isSettled(fact)),
      ...(readsLabel && { step: 'Reading the label' }),
    });
  });
  if (readsLabel) {
    const key = `label:${before.id}:${newLabel}`;
    context.jobs.add('draft.label', { id: before.id, media: newLabel }, { key });
  }
  return stored;
}

/** What is left of the label is read again. */
function deletePage(context: AppContext, draftId: string, page: string) {
  const { store } = context;
  const before = store.getOrFail('draft', draftId);
  if (before.state === 'working') {
    throw new AppError(409, 'still_working', 'Still being read, wait a moment');
  }
  if (!getLabelPages(before.item.photos).includes(page)) {
    throw new AppError(404, 'not_found', 'That is not here any more.');
  }
  const stored = store.change(() => {
    const draft = removeDraftLabelPage(store.getOrFail('draft', draftId), page);
    const step = draft.item.photos?.label ? 'Reading the label' : undefined;
    return store.save('draft', { ...draft, step });
  }, 'Photo deleted');
  const { label: media } = stored.data!.item.photos ?? {};
  if (media) {
    const job = { id: draftId, media, searched: before.item.code };
    context.jobs.add('draft.label', job, { key: `label:${draftId}:without:${page}` });
  }
  deletePicturesLater(context, { label: page });
  return stored;
}

function acceptDraft(
  context: AppContext,
  draftId: string,
  { item, into }: z.infer<typeof Acceptance>,
) {
  const { store } = context;
  const draft = store.getOrFail('draft', draftId);
  if (draft.state === 'working') {
    throw new AppError(409, 'still_working', 'Still being read, wait a moment');
  }
  const garment = applyEdits(draft.item, item);
  if (draft.orderedAt && !garment.bought) {
    garment.bought = draft.orderedAt;
  }
  if (into) {
    store.getOrFail('item', into);
  } else if (!garment.type || !garment.name) {
    throw new AppError(400, 'invalid', 'Give it a name and type');
  }
  const stored = store.change(
    () => {
      const now = Date.now();
      const kept = into
        ? mergeFacts(store.getOrFail('item', into), garment)
        : newItem(garment, now);
      store.delete('draft', draft.id);
      return store.save('item', { ...kept, updated: now });
    },
    into ? 'Joined' : 'Added',
  );
  const kept = stored.data!;
  // joined to a garment that has a front photo of its own: its pictures are settled
  const hasOwnPhoto = !!into && draft.item.photos?.front !== kept.photos.front;
  if (!hasOwnPhoto) {
    drawIfNeeded(context, kept);
  }
  liftFromShopPicture(context, kept);
  return stored;
}

function newItem(garment: Partial<Item>, now: number): Item {
  const known = Object.entries(garment).filter(([, value]) => value !== undefined);
  return { ...optionalField(now), ...Object.fromEntries(known) } as Item;
}

/** The shop only shows it on somebody: now that it is kept, the garment by itself is made. */
function liftFromShopPicture({ store, jobs }: AppContext, { id: itemId, photos }: Item) {
  const { worn, shop, front, flat } = photos;
  if (worn !== 'later' || !shop) {
    return;
  }
  const isMade = hasPictures() && !front && !flat;
  store.change(() =>
    store.save('item', {
      ...store.getOrFail('item', itemId),
      photos: { ...photos, worn: isMade ? 'busy' : 'done' },
    }),
  );
  if (isMade) {
    jobs.add('draft.lift', { shop }, { key: 'lift:' + shop });
  }
}
