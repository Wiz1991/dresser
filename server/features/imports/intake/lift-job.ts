import type { Item, ItemPhotos, PictureCall } from '../../../../domain/types.ts';
import { hasSearch } from '../../../ai/language.ts';
import { hasPictures } from '../../../ai/picture-models.ts';
import type { AppContext } from '../../../context.ts';
import { isStorageUnavailable } from '../../../storage/storage.ts';
import { labToHex } from '../../capture/colour-space.ts';
import { chooseShade } from '../../capture/shade.ts';
import { liftGarment } from '../../pictures/lift.ts';
import { findElsewhere, findGarmentPictureElsewhere } from '../other-shops.ts';
import type { GarmentPictures } from '../product/garment-pictures.ts';
import type { Product } from '../product/product-types.ts';
import { READY, updateDraft } from './drafts.ts';

interface LiftJob {
  shop: string;
  views?: string[];
  tint?: [number, number, number];
  searched?: boolean;
}

const NOT_ALONE = 'No good picture of the clothing alone could be made, so this is the shop photo.';
const MOST_VIEWS = 4;

const ordersKey = (shop: string) => 'lift:' + shop;
const getFoundKey = (shop: string) => 'elsewhere:' + shop;

export function showWorn(
  context: AppContext,
  draftId: string,
  pictures: GarmentPictures,
  worn: 'busy' | 'later' | 'done',
  searched = false,
) {
  const canMake = hasPictures();
  const { shop } = pictures.photos;
  const { views, tint } = pictures.lift!;
  const hex = tint && labToHex(tint);

  updateDraft(context, draftId, ({ item }) => ({
    ...READY,
    item: {
      ...item,
      photos: { ...item.photos, worn: canMake ? worn : 'done' },
      ...(hex && { hex: chooseShade(item.colour, { hex, name: '' }).hex }),
    },
  }));

  if (canMake && worn === 'busy') {
    context.jobs.add('draft.lift', { shop, views, tint, searched }, { key: 'lift:' + shop });
  }
}

interface Holder {
  id: string;
  item: Partial<Item>;
  setPhotos: (photos: Partial<ItemPhotos>, notes?: string[]) => void;
}

function getHolder(context: AppContext, shop: string): Holder | null {
  const { store } = context;
  const draft = store.getAll('draft').find(one => one.item.photos?.shop === shop);

  if (draft) {
    return {
      id: draft.id,
      item: draft.item,
      setPhotos: (photos, notes) => {
        updateDraft(context, draft.id, current => ({
          item: { ...current.item, photos: { ...current.item.photos, ...photos } },
          ...(notes && { notes: [...(current.notes ?? []), ...notes] }),
        }));
      },
    };
  }

  const item = store.getAll('item').find(one => one.photos.shop === shop);
  if (!item) {
    return null;
  }

  return {
    id: item.id,
    item,
    setPhotos: photos => {
      store.change(() => {
        const current = store.get('item', item.id);

        if (current) {
          store.save('item', {
            ...current,
            photos: { ...current.photos, ...photos },
            updated: Date.now(),
          });
        }
      });
    },
  };
}

export async function runLift(
  context: AppContext,
  { shop, views, tint, searched }: LiftJob,
): Promise<void> {
  const { store } = context;
  const holder = getHolder(context, shop);

  if (!holder) {
    store.change(() => {
      store.setValue(ordersKey(shop), null);
      store.setValue(getFoundKey(shop), null);
    });

    return;
  }

  const { type } = holder.item;

  if (!type) {
    holder.setPhotos({ worn: 'done' });
    return;
  }

  const mayLookElsewhere = !searched && !store.getValue(ordersKey(shop));
  if (mayLookElsewhere && (await useOtherShop(context, shop, holder.item))) {
    return;
  }

  const pictures = await readViews(context, [shop, ...(views ?? holder.item.photos?.more ?? [])]);

  const made = await liftGarment(context, { ...holder.item, type }, pictures, {
    key: 'lift',
    tint,
    book: orderBook(context, shop),
  });

  const current = getHolder(context, shop);

  store.change(() => {
    store.setValue(ordersKey(shop), null);

    current?.setPhotos(
      { worn: 'done', ...(made && { flat: made.media }) },
      made ? undefined : [NOT_ALONE],
    );
  });
}

async function readViews({ media }: AppContext, ids: string[]) {
  const pictures: Buffer[] = [];

  for (const id of ids.slice(0, MOST_VIEWS)) {
    if (media.getRow(id)) {
      pictures.push(await media.read(id));
    }
  }

  return pictures;
}

function orderBook(context: AppContext, shop: string) {
  const calls = () => context.store.getValue<PictureCall[]>(ordersKey(shop)) ?? [];

  return {
    calls,
    save: (call: PictureCall) => {
      const others = calls().filter(
        one => one.key !== call.key || (one.state === 'failed' && one.at !== call.at),
      );

      context.store.setValue(ordersKey(shop), [...others, call]);
    },
    alive: () => !!getHolder(context, shop),
  };
}

async function useOtherShop(
  context: AppContext,
  shop: string,
  item: Partial<Item>,
): Promise<boolean> {
  if (!hasSearch()) {
    return false;
  }

  const alone = await getPictureElsewhere(context, shop, item).catch(error => {
    if (isStorageUnavailable(error)) {
      throw error;
    }

    context.log.info({ code: error?.code }, 'other shops not looked at');
    return null;
  });

  context.store.setValue(getFoundKey(shop), null);
  const holder = alone && getHolder(context, shop);
  if (!holder) {
    return false;
  }

  const more = [...(holder.item.photos?.more ?? []), shop];
  holder.setPhotos({ shop: alone, more, worn: undefined });
  context.jobs.add('draft.cut', { draft: holder.id, shop: alone });
  return true;
}

async function getPictureElsewhere(context: AppContext, shop: string, item: Partial<Item>) {
  let products = context.store.getValue<Product[]>(getFoundKey(shop));

  if (!products) {
    products = await findElsewhere(context, item);
    context.store.setValue(getFoundKey(shop), products);
  }

  return findGarmentPictureElsewhere(context, products, item);
}

export const handleLiftFailure = (context: AppContext, { shop }: LiftJob) => {
  context.store.setValue(ordersKey(shop), null);
  context.store.setValue(getFoundKey(shop), null);
  getHolder(context, shop)?.setPhotos({ worn: 'done' }, [NOT_ALONE]);
};
