import { AppError } from '@komoda/domain/app-error.ts';
import { hasShopPicture } from '@komoda/domain/clothes/names.ts';
import type { FlatLay, Item } from '@komoda/domain/types.ts';
import { z } from 'zod';
import { toPublicFlatLay } from '../../ai/abilities.ts';
import { NOT_HERE } from '../../ai/failures.ts';
import { hasPictures } from '../../ai/language.ts';
import { requireUsesLeft } from '../../ai/person-uses.ts';
import { CANCELLED, getProductModel, type Model } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import { getOwnPhoto } from '../capture/draft-cutout.ts';
import { getWholeCutout } from '../capture/whole-cutout.ts';
import { noteDetails } from './details.ts';
import { getGarmentName } from './garment-name.ts';
import { liftGarment } from './lift.ts';
import { getFinalError, type PictureOrders } from './picture-orders.ts';
import { drawProductPicture, GOOD } from './product-picture.ts';
import { isRedrawn } from './redraw-once.ts';
import { prepareReferencePhoto } from './reference-photo.ts';
import { createTile } from './tile.ts';
import { isWornInPhoto } from './worn-photo.ts';

type Payload = { itemId: string };
type ById = { Params: { id: string } };

const createNoPhotoError = () => new AppError(422, 'no_picture', 'Add a photo of this item first.');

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
        const record = getWorkingOn(context, itemId);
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
      flatLay.state === 'working' ? undefined : 'Deleted',
    );
  });
}

const getWorkingOn = ({ store }: AppContext, itemId: string) =>
  store.getAll('flatlay').find(flatLay => flatLay.itemId === itemId && flatLay.state === 'working');

const startFlatLay = ({ store }: AppContext, itemId: string) =>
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

function recordFor(context: AppContext, itemId: string, tries: number): string | null {
  const record = getWorkingOn(context, itemId);
  if (record) {
    return record.id;
  }
  if (!context.store.get('item', itemId)) {
    return null;
  }

  const isDone =
    tries > 1 && context.store.getAll('flatlay').some(flatLay => flatLay.itemId === itemId);

  return isDone ? null : startFlatLay(context, itemId).id;
}

async function makeFlatLay(context: AppContext, orders: PictureOrders, key: string) {
  const { store } = context;
  const flatLay = store.getOrFail('flatlay', key);
  const item = store.get('item', flatLay.itemId);

  if (!item || (hasShopPicture(item) && !flatLay.calls?.length)) {
    store.change(() => store.delete('flatlay', key));
    return;
  }

  const { cut, front, shop } = item.photos;
  if (!cut && !front && shop) {
    return fromShopPictures(context, orders, key, item);
  }

  const ownPhoto = getOwnPhoto(item.photos);
  if (!cut && !ownPhoto) {
    throw createNoPhotoError();
  }

  if (ownPhoto && (await isWorn(context, flatLay, ownPhoto))) {
    return fromWornPhotos(context, orders, key, item);
  }

  orders.step(key, 'Cutting it out');
  const whole = await getWholeCutout(context, item);
  const picture = await context.media.read((whole ?? ownPhoto)!);

  return fromOwnPhoto(
    context,
    orders,
    key,
    item,
    whole ? picture : await createTile(picture),
    getProductModel(),
  );
}

const WORN = 'worn';

async function isWorn(context: AppContext, { calls }: FlatLay, photo: string): Promise<boolean> {
  if (calls?.length) {
    return calls.some(call => call.key.startsWith(WORN));
  }

  return isWornInPhoto(context, await context.media.read(photo));
}

async function fromWornPhotos(context: AppContext, orders: PictureOrders, key: string, item: Item) {
  const { front, back, texture } = item.photos;

  const made = await liftGarment(context, item, await readKept(context, [front, back, texture]), {
    book: orders.book(key),
    key: WORN,
    source: 'home',
    tell: text => orders.step(key, text),
  });

  orders.finish(
    key,
    made
      ? { state: 'ready', candidates: [made], error: undefined }
      : {
          state: 'failed',
          error:
            'No picture matched your photo closely enough. Take one of it laid flat or on a hanger.',
        },
  );

  const isCompared = !!made?.checks?.length;
  if (isCompared && made.score >= GOOD) {
    showInstead(context, item, made.media);
  }
}

async function readKept({ media }: AppContext, photos: (string | undefined)[]): Promise<Buffer[]> {
  const kept = photos.filter(photo => !!photo && !!media.getRow(photo)) as string[];
  return Promise.all(kept.map(photo => media.read(photo)));
}

async function fromShopPictures(
  context: AppContext,
  orders: PictureOrders,
  key: string,
  item: Item,
) {
  const { shop, more = [] } = item.photos;
  const shots = await readKept(context, [shop, ...more].slice(0, 4));

  const made = await liftGarment(context, item, shots, {
    book: orders.book(key),
    key: 'lift',
    tell: text => orders.step(key, text),
  });

  orders.finish(
    key,
    made
      ? { state: 'ready', candidates: [made], error: undefined }
      : { state: 'failed', error: 'No picture matched the shop photo closely enough.' },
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
  const closeup = await getExtraPicture(context, item.photos.texture);

  const { candidates, problem } = await drawProductPicture(context, {
    item,
    real,
    closeup,
    details: await noteDetails(context, getGarmentName(item), closeup ? [real, closeup] : [real]),
    back: await getExtraPicture(context, item.photos.back),
    model,
    book: orders.book(key),
    tell: text => orders.step(key, text),
  });

  const error = `No picture matched your photo closely enough. ${problem}`.trim();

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

function showInstead(
  { store }: AppContext,
  { id: itemId, photos: drawnFrom }: Item,
  media: string,
) {
  store.change(() => {
    const item = store.get('item', itemId);
    const isKept = !!item?.photos.flat && !isRedrawn(store, itemId);
    const isSettled = !item || isKept || hasShopPicture(item);
    const hasNewCutout = !!drawnFrom.cut && item?.photos.cut !== drawnFrom.cut;
    const hasNewPhoto = getOwnPhoto(item?.photos) !== getOwnPhoto(drawnFrom);
    if (isSettled || hasNewPhoto || hasNewCutout) {
      return;
    }

    const photos: Item['photos'] = { ...item.photos, flat: media, shown: 'flat' };
    store.save('item', { ...item, photos, updated: Date.now() });
  });
}

async function getExtraPicture({ media }: AppContext, photo: string | undefined) {
  if (!photo || !(await media.exists(photo))) {
    return null;
  }

  return prepareReferencePhoto(await media.read(photo));
}

async function orderFlatLay(context: AppContext, item: Item): Promise<FlatLay> {
  if (!hasPictures(context)) {
    throw new AppError(409, 'no_images', NOT_HERE);
  }

  requireUsesLeft(context.store, 'pictures');
  const { cut, front, back, shop } = item.photos ?? {};
  if (!cut && !front && !back && !shop) {
    throw createNoPhotoError();
  }
  if (hasShopPicture(item)) {
    throw new AppError(409, 'shop_picture', 'There is a shop picture of this already.');
  }

  const underWay = getWorkingOn(context, item.id);
  if (underWay) {
    return underWay;
  }

  const flatLay = startFlatLay(context, item.id);
  context.jobs.add('flatlay', { itemId: item.id }, { key: 'flatlay:' + flatLay.id });
  return flatLay;
}

function choosePicture({ store }: AppContext, flatLay: FlatLay, chosen: string | null) {
  if (chosen && !flatLay.candidates.some(({ media }) => media === chosen)) {
    throw new AppError(404, 'not_found', 'This picture no longer exists.');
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
