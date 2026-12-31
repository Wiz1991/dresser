import { removeTrackingParameters } from '@komoda/documents/product-pages/product-address.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { getKindName } from '@komoda/domain/clothes/names.ts';
import { isStudioPhoto, type StudioPose } from '@komoda/domain/photos/studio.ts';
import { PRODUCT_ID } from '@komoda/domain/photos/tried-product.ts';
import type { BodyPhoto, TryOn } from '@komoda/domain/types.ts';
import { type Item } from '@komoda/domain/types.ts';
import { openImage } from '@komoda/images/open-image.ts';
import { z } from 'zod';
import { toPublicTryOn } from '../../ai/abilities.ts';
import { hasTryOns } from '../../ai/language.ts';
import { requireUsesLeft } from '../../ai/person-uses.ts';
import { createPicture, type Model } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import { rateLimit } from '../../http/route-options.ts';
import { type Media } from '../../storage/media.ts';
import { getWholeCutout } from '../capture/whole-cutout.ts';
import { itemPatch, pictureId, webAddress } from '../wardrobe/garment-fields.ts';
import { addBackground, getBackgroundColour } from './ground.ts';
import { getFinalError, type PictureOrders } from './picture-orders.ts';
import { prepareReferencePhoto } from './reference-photo.ts';
import { makeStudioPhoto } from './studio-photo.ts';
import { getBestPhoto } from './try-on/body-photo.ts';
import { getDrift } from './try-on/check-result.ts';
import { hasRelief } from './try-on/cloth-words.ts';
import { getGarmentPicture, getRefusal, getWornItems } from './try-on/outfit.ts';
import { framePhoto } from './try-on/person-photo.ts';
import { tryPrompt } from './try-on/try-on.prompt.ts';
import { NOT_YET, requireAdult } from './try-on.ts';
import { pickModel } from './try-on-model.ts';
import { checkWornColours, getVisibleGarments } from './worn-colour.ts';

const LEAST_WIDTH = 500;

export async function getClothCloseup(
  media: Media,
  item: Item,
  garment: { buf: Buffer; plain: boolean },
): Promise<Buffer | null> {
  const { texture } = item.photos;
  if (texture && (await media.exists(texture))) {
    return prepareReferencePhoto(await media.read(texture));
  }

  return garment.plain && hasRelief(item) ? getPiece(garment.buf, item.hex) : null;
}

async function getPiece(picture: Buffer, hex: string): Promise<Buffer | null> {
  const { data, info } = await openImage(picture)
    .trim()
    .png()
    .toBuffer({ resolveWithObject: true });
  if (info.width < LEAST_WIDTH) {
    return null;
  }

  const side = Math.round(Math.min(info.width, info.height) * 0.4);
  const top = Math.min(info.height - side, Math.round(info.height * 0.35));

  return openImage(data)
    .extract({ left: Math.round((info.width - side) / 2), top, width: side, height: side })
    .flatten({ background: getBackgroundColour(hex) })
    .jpeg({ quality: 93 })
    .toBuffer();
}

interface WornGarment {
  item: Item;
  buf: Buffer;
  plain: boolean;
}

interface Dressing {
  model: Model;
  photo: BodyPhoto;
  person: Buffer;
  garments: WornGarment[];
  isQuick: boolean;
}

async function tryRequest(context: AppContext, dressing: Dressing) {
  const { model, photo, person, garments, isQuick } = dressing;
  const items = garments.map(garment => garment.item);
  const room = model.refs - items.length - 1;
  const face = room > 0 && photo.kind !== 'back' ? await getFaceCloseup(context) : null;
  const cloths = isQuick
    ? []
    : (await getClothCloseups(context, garments)).slice(0, room - (face ? 1 : 0));
  const clothes = await Promise.all(garments.map(({ buf, item }) => addBackground(buf, item.hex)));
  const settings = context.store.getSettings();
  const firstCloth = items.length + 2;

  return {
    what: 'tryon' as const,
    prompt: tryPrompt(items, settings.body ?? {}, {
      sizes: settings.sizes,
      cloths: cloths.map(({ item }, index) => ({ item, picture: firstCloth + index })),
      face: face ? firstCloth + cloths.length : undefined,
    }),
    images: [person, ...clothes, ...cloths.map(cloth => cloth.picture), ...(face ? [face] : [])],
  };
}

async function getFaceCloseup({ store, media }: AppContext) {
  const face = store.getAll('bodyphoto').find(({ kind }) => kind === 'face');
  return face ? prepareReferencePhoto(await media.read(face.id)) : null;
}

async function getClothCloseups({ media }: AppContext, garments: WornGarment[]) {
  const visible = getVisibleGarments(garments.map(garment => garment.item));

  const closeups = await Promise.all(
    garments
      .filter(({ item }) => visible.includes(item))
      .map(async garment => ({
        item: garment.item,
        picture: await getClothCloseup(media, garment.item, garment),
      })),
  );

  return closeups.flatMap(({ item, picture }) => (picture ? [{ item, picture }] : []));
}

type ById = { Params: { id: string } };

interface Payload {
  id: string;
  auto?: boolean;
  pose?: StudioPose;
}

const cutText = (longest: number) => z.string().transform(text => text.trim().slice(0, longest));

const Product = itemPatch
  .pick({
    hex: true,
    pattern: true,
    texture: true,
    comp: true,
    fit: true,
    rain: true,
  })
  .extend({
    name: cutText(120),
    brand: cutText(60).optional(),
    colour: cutText(60).optional(),
    size: cutText(40).optional(),
    url: webAddress.transform(url => url && removeTrackingParameters(url)).optional(),
    type: itemPatch.shape.type.unwrap(),
    fit: itemPatch.shape.fit.transform(fit => fit ?? undefined),
    photos: z.object({ shop: pictureId }),
  });

const Order = z
  .object({
    ids: z.array(z.string().max(60)).max(8, 'Try at most eight items at once.'),
    photo: z.string().max(60).optional(),
    product: Product.optional(),
  })
  .refine(({ ids, product }) => ids.length || product, 'Pick something to try on.');

export function registerTryOns(context: AppContext, orders: PictureOrders) {
  const { app, store, jobs } = context;

  jobs.on(
    'tryon',
    orders.guard<Payload>(
      ({ id: key }) => (store.get('tryon', key)?.state === 'working' ? key : null),
      (key, { pose }) => dress(context, orders, key, pose),
    ),
    {
      tries: 20,
      lane: 'img',
      dead: ({ id: key, auto }: Payload, error) => {
        const tryOn = store.get('tryon', key);

        if (tryOn && auto && !tryOn.calls?.length) {
          store.change(() => store.delete('tryon', key));
        } else {
          orders.finish(key, { state: 'failed', error: getFinalError(error) });
        }
      },
    },
  );

  app.post('/api/tryon', rateLimit(30, 10), async req => ({
    data: toPublicTryOn(await orderTryOn(context, Order.parse(req.body))),
  }));

  app.patch<ById>('/api/tryon/:id', async req => {
    const { keep } = z.object({ keep: z.boolean() }).parse(req.body);

    return store.change(() =>
      toPublicTryOn(store.save('tryon', { ...store.getOrFail('tryon', req.params.id), keep })),
    );
  });

  app.delete<ById>('/api/tryon/:id', async req => {
    const tryOn = store.getOrFail('tryon', req.params.id);

    return store.change(
      () => {
        store.delete('tryon', tryOn.id);
      },
      tryOn.state === 'working' ? undefined : 'Try-on deleted',
    );
  });
}

async function orderTryOn(context: AppContext, order: z.infer<typeof Order>): Promise<TryOn> {
  const { store } = context;
  requireAdult(context);
  const { product } = order;
  const ids = [...new Set(order.ids)];
  const items = getWornItems(context, { ids, product });
  const no = getRefusal(items);
  if (no) {
    throw no;
  }
  if (!hasTryOns(context)) {
    throw NOT_YET.key();
  }

  requireUsesLeft(store, 'tryons');

  const photo =
    (order.photo && store.get('bodyphoto', order.photo)) || getBestPhoto(store.getAll('bodyphoto'));
  if (!photo || photo.kind === 'face') {
    throw NOT_YET.photo();
  }

  if (product && !(await context.media.exists(product.photos.shop))) {
    throw new AppError(
      409,
      'no_picture',
      'The picture from the shop is gone. Check the link again.',
    );
  }

  const isSame = (tryOn: TryOn) =>
    tryOn.state === 'working' &&
    tryOn.photo === photo.id &&
    tryOn.product?.photos?.shop === product?.photos.shop &&
    [...tryOn.ids].sort().join() === [...ids].sort().join();

  const same = store.getAll('tryon').find(isSame);
  if (same) {
    return same;
  }

  const tryOn = store.change(() =>
    store.save('tryon', {
      id: createId('t'),
      ids: items.filter(item => item.id !== PRODUCT_ID).map(item => item.id),
      photo: photo.id,
      ...(product && { product }),
      state: 'working',
      step: 'Waiting to start',
      model: pickModel(context, items, { photo: photo.id, product }).id,
      created: Date.now(),
    }),
  ).data!;

  context.jobs.add('tryon', { id: tryOn.id }, { key: 'tryon:' + tryOn.id, at: 1 });
  return tryOn;
}

async function dress(context: AppContext, orders: PictureOrders, key: string, pose?: StudioPose) {
  const { store, media } = context;
  const tryOn = store.getOrFail('tryon', key);

  if (isStudioPhoto(tryOn)) {
    await makeStudioPhoto(context, orders, tryOn, pose);
    return;
  }

  const items = getWornItems(context, tryOn);
  const no = getRefusal(items);
  if (no) {
    throw no;
  }

  requireAdult(context);
  const photo = store.get('bodyphoto', tryOn.photo);
  if (!photo) {
    throw new AppError(409, 'no_photo', 'The photo of you is gone. Add one, then try again.');
  }

  const model = pickModel(context, items, tryOn);
  orders.step(key, items.length > 1 ? 'Trying on the outfit' : 'Trying it on');
  const { image: person, ratio } = await framePhoto(await media.read(tryOn.photo));

  const garments = await Promise.all(
    items.map(async (item): Promise<WornGarment> => {
      const cut = await getWholeCutout(context, item);

      const { id: picture, plain } = getGarmentPicture({
        ...item,
        photos: { ...item.photos, cut },
      })!;

      return { item, buf: await media.read(picture), plain };
    }),
  );

  const request = await tryRequest(context, {
    model,
    photo,
    person,
    garments,
    isQuick: !!tryOn.product,
  });

  const made = await createPicture(context, model, { ...request, ratio }, orders.book(key), 'try');
  orders.step(key, 'Checking that only the clothes changed');
  const checks = await checkResult(person, await media.read(made), garments, photo.kind);
  orders.finish(key, { state: 'ready', media: made, model: model.id, checks });
}

async function checkResult(
  person: Buffer,
  result: Buffer,
  garments: WornGarment[],
  kind: BodyPhoto['kind'],
) {
  const items = garments.map(garment => garment.item);
  const visible = getVisibleGarments(items);
  const measured = garments
    .filter(({ plain, item }) => plain && visible.includes(item))
    .map(({ item, buf }) => ({ name: getKindName(item), picture: buf }));
  const hat = items.some(item => item.type === 'cap' || item.type === 'beanie');

  const [colour, stored] = await Promise.all([
    checkWornColours(person, result, measured).catch(() => null),
    getDrift(person, result, { hat, kind }).catch(() => []),
  ]);

  return colour ? [colour, ...stored] : stored;
}
