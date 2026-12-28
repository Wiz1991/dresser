// Flat lays: a clean picture of a garment, made from its photo or from the shop's pictures of somebody wearing it.
import { z } from 'zod';
import { hasShopPicture } from '../../../domain/clothes/names.ts';
import { AppError } from '../../../domain/fail.ts';
import type { FlatLay, Item } from '../../../domain/types.ts';
import { toPublicFlatLay } from '../../ai/abilities.ts';
import { NOT_HERE } from '../../ai/failures.ts';
import { CANCELLED, getProductModel, hasPictures, type Model } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import { liftGarment } from './lift.ts';
import { getFinalError, type PictureOrders } from './picture-orders.ts';
import { drawProductPicture, GOOD } from './product-picture.ts';
import { prepareReferencePhoto } from './reference-photo.ts';
import { createTile } from './tile.ts';

type Payload = { itemId: string };
type ById = { Params: { id: string } };

const noPhoto = () =>
  new AppError(422, 'no_picture', 'There is no photo of this item to work from. Add one first.');

export function registerFlatLays(context: AppContext, orders: PictureOrders) {
  const { store, jobs } = context;
  jobs.on(
    'flatlay',
    orders.guard<Payload>(
      ({ itemId }, tries) => recordFor(context, itemId, tries),
      key => makeFlatLay(context, orders, key),
    ),
    {
      tries: 20,
      lane: 'img',
      dead: ({ itemId }: Payload, error) => {
        const record = workingOn(context, itemId);
        if (record && error !== CANCELLED) {
          orders.finish(record.id, { state: 'failed', error: getFinalError(error) });
        }
      },
    },
  );
  context.app.post<ById>('/api/items/:id/flatlay', async req => {
    const item = store.getOrFail('item', req.params.id);
    return { data: toPublicFlatLay(await orderFlatLay(context, item)) };
  });
  context.app.post<ById>('/api/flatlays/:id/choose', async req => {
    const { media } = z.object({ media: z.string().max(40).nullable() }).parse(req.body);
    return choosePicture(context, store.getOrFail('flatlay', req.params.id), media);
  });
  context.app.delete<ById>('/api/flatlays/:id', async req => {
    const flatLay = store.getOrFail('flatlay', req.params.id);
    return store.change(
      () => {
        store.delete('flatlay', flatLay.id);
      },
      flatLay.state === 'working' ? undefined : 'Discarded',
    );
  });
}

/* ---------- the record ---------- */
const workingOn = ({ store }: AppContext, itemId: string) =>
  store.getAll('flatlay').find(flatLay => flatLay.itemId === itemId && flatLay.state === 'working');

/** A new one takes the place of any other of the same garment. */
const begin = ({ store }: AppContext, itemId: string) =>
  store.change(() => {
    for (const old of store.getAll('flatlay')) {
      if (old.itemId === itemId) {
        store.delete('flatlay', old.id);
      }
    }
    return store.save('flatlay', {
      id: createId('f'),
      itemId,
      state: 'working',
      step: 'Waiting to start',
      candidates: [],
      created: Date.now(),
    });
  }).data!;

/** The record a job works on. When another part of the app asked for it, it is made here. */
function recordFor(context: AppContext, itemId: string, tries: number): string | null {
  const record = workingOn(context, itemId);
  if (record) {
    return record.id;
  }
  if (!context.store.get('item', itemId)) {
    return null;
  }
  // after a restart a finished one means the work was already done and paid
  const isDone =
    tries > 1 && context.store.getAll('flatlay').some(flatLay => flatLay.itemId === itemId);
  return isDone ? null : begin(context, itemId).id;
}

/* ---------- making it ---------- */
async function makeFlatLay(context: AppContext, orders: PictureOrders, key: string) {
  const { store } = context;
  const flatLay = store.getOrFail('flatlay', key);
  const item = store.get('item', flatLay.itemId);
  // the shop's picture may have been found after this was asked for; what is already ordered is still collected
  if (!item || (hasShopPicture(item) && !flatLay.calls?.length)) {
    store.change(() => store.delete('flatlay', key));
    return;
  }
  const { cut, front, shop } = item.photos;
  if (!cut && !front && shop) {
    return fromShopPictures(context, orders, key, item);
  }
  const photo = cut ?? front;
  if (!photo) {
    throw noPhoto();
  }
  const picture = await context.media.read(photo);
  return fromOwnPhoto(
    context,
    orders,
    key,
    item,
    cut ? picture : await createTile(picture),
    getProductModel(),
  );
}

/** The shop only shows it on somebody. */
async function fromShopPictures(
  context: AppContext,
  orders: PictureOrders,
  key: string,
  item: Item,
) {
  const { shop, more = [] } = item.photos;
  const shots: Buffer[] = [];
  for (const media of [shop!, ...more].slice(0, 4)) {
    if (context.media.getRow(media)) {
      shots.push(await context.media.read(media));
    }
  }
  const made = await liftGarment(context, item, shots, {
    book: orders.book(key),
    key: 'lift',
    tell: text => orders.step(key, text),
  });
  orders.finish(
    key,
    made
      ? { state: 'ready', candidates: [made], error: undefined }
      : { state: 'failed', error: 'No picture came close enough to the shop photo.' },
  );
}

async function fromOwnPhoto(
  context: AppContext,
  orders: PictureOrders,
  key: string,
  item: Item,
  real: Buffer,
  model: Model,
) {
  const { candidates, problem } = await drawProductPicture(context, {
    item,
    real,
    closeup: await extraPicture(context, item.photos.texture),
    back: await extraPicture(context, item.photos.back),
    model,
    book: orders.book(key),
    tell: text => orders.step(key, text),
  });
  const error = `No version came close enough to your photo. ${problem}`.trim();
  orders.finish(
    key,
    candidates.length
      ? { state: 'ready', candidates, error: undefined }
      : { state: 'failed', error },
  );
  const [best] = candidates;
  if (best && best.score >= GOOD) {
    showInstead(context, item, best.media);
  }
}

/** A faithful one becomes the main picture by itself. The photos stay, and one of them can be made the main picture again. */
function showInstead(
  { store }: AppContext,
  { id: itemId, photos: drawnFrom }: Item,
  media: string,
) {
  store.change(() => {
    const item = store.get('item', itemId);
    const isSettled = !item || !!item.photos.flat || hasShopPicture(item);
    if (isSettled || item.photos.front !== drawnFrom.front || item.photos.cut !== drawnFrom.cut) {
      return; // something better or newer came in the meantime, so it is only offered
    }
    const photos: Item['photos'] = { ...item.photos, flat: media, shown: 'flat' };
    store.save('item', { ...item, photos, updated: Date.now() });
  });
}

async function extraPicture({ media }: AppContext, photo: string | undefined) {
  if (!photo || !(await media.exists(photo))) {
    return null;
  }
  return prepareReferencePhoto(await media.read(photo));
}

/* ---------- asked for by the person ---------- */
async function orderFlatLay(context: AppContext, item: Item): Promise<FlatLay> {
  if (!hasPictures()) {
    throw new AppError(409, 'no_images', NOT_HERE);
  }
  const { cut, front, shop } = item.photos ?? {};
  if (!cut && !front && !shop) {
    throw noPhoto();
  }
  if (hasShopPicture(item)) {
    throw new AppError(409, 'shop_picture', 'There is a shop picture of this already.');
  }
  const underWay = workingOn(context, item.id);
  if (underWay) {
    return underWay;
  }
  const flatLay = begin(context, item.id);
  // by its own id: one that was thrown away may still be drawn, and must not hold this one up
  context.jobs.add('flatlay', { itemId: item.id }, { key: 'flatlay:' + flatLay.id });
  return flatLay;
}

/** `chosen` null keeps the real photo. */
function choosePicture({ store }: AppContext, flatLay: FlatLay, chosen: string | null) {
  if (chosen && !flatLay.candidates.some(({ media }) => media === chosen)) {
    throw new AppError(404, 'not_found', 'That picture is not one of these.');
  }
  return store.change(
    () => {
      const item = store.getOrFail('item', flatLay.itemId);
      const photos: Item['photos'] = chosen
        ? { ...item.photos, flat: chosen, shown: 'flat' }
        : withoutFlatLay(item.photos);
      store.delete('flatlay', flatLay.id);
      return store.save('item', { ...item, photos, updated: Date.now() });
    },
    chosen ? 'Picture changed' : 'Real photo kept',
  );
}

function withoutFlatLay({ flat: _, ...photos }: Item['photos']): Item['photos'] {
  return { ...photos, shown: photos.front ? 'front' : undefined };
}
