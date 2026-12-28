// Job draft.lift: a picture of only the garment, from another shop, or else made from the shop's pictures of somebody wearing it.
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
  /** other shops were looked at already */
  searched?: boolean;
}
const NOT_ALONE = 'No good picture of the clothing alone could be made, so this is the shop photo.';
const MOST_VIEWS = 4;

/** What was ordered from the picture service, so that a restart does not pay twice. */
const ordersKey = (shop: string) => 'lift:' + shop;
/** What the search at other shops found, so that a picture that can't be stored yet does not pay for it again. */
const foundKey = (shop: string) => 'elsewhere:' + shop;

/** The shop only shows it on somebody. The draft is ready with that picture; the garment by itself follows when it is made, now ('busy') or once it is kept ('later'). */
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

/** Whoever has this shop picture now: the draft, or the garment it has become. */
interface Holder {
  id: string;
  item: Partial<Item>;
  /** `notes` are for drafts; a garment has none */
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
      store.setValue(foundKey(shop), null);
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

/** The first few pictures, without those that are gone. */
async function readViews({ media }: AppContext, ids: string[]) {
  const pictures: Buffer[] = [];
  for (const id of ids.slice(0, MOST_VIEWS)) {
    if (media.getRow(id)) {
      pictures.push(await media.read(id));
    }
  }
  return pictures;
}

/** Writes down what was ordered from the picture service. */
function orderBook(context: AppContext, shop: string) {
  const calls = () => context.store.getValue<PictureCall[]>(ordersKey(shop)) ?? [];
  return {
    calls,
    save: (call: PictureCall) => {
      // a call replaces its earlier state; other tries that failed are kept
      const others = calls().filter(
        one => one.key !== call.key || (one.state === 'failed' && one.at !== call.at),
      );
      context.store.setValue(ordersKey(shop), [...others, call]);
    },
    alive: () => !!getHolder(context, shop),
  };
}

/** Puts the picture of another shop in the place of the one with somebody in it. */
async function useOtherShop(
  context: AppContext,
  shop: string,
  item: Partial<Item>,
): Promise<boolean> {
  if (!hasSearch()) {
    return false;
  }
  const alone = await pictureElsewhere(context, shop, item).catch(error => {
    if (isStorageUnavailable(error)) {
      throw error;
    }
    context.log.info({ code: error?.code }, 'other shops not looked at');
    return null;
  });
  context.store.setValue(foundKey(shop), null);
  const holder = alone && getHolder(context, shop);
  if (!holder) {
    return false;
  }
  const more = [...(holder.item.photos?.more ?? []), shop];
  holder.setPhotos({ shop: alone, more, worn: undefined });
  context.jobs.add('draft.cut', { draft: holder.id, shop: alone });
  return true;
}

async function pictureElsewhere(context: AppContext, shop: string, item: Partial<Item>) {
  let products = context.store.getValue<Product[]>(foundKey(shop));
  if (!products) {
    products = await findElsewhere(context, item);
    context.store.setValue(foundKey(shop), products);
  }
  return findGarmentPictureElsewhere(context, products, item);
}

/** The job was given up. */
export const handleLiftFailure = (context: AppContext, { shop }: LiftJob) => {
  context.store.setValue(ordersKey(shop), null);
  context.store.setValue(foundKey(shop), null);
  getHolder(context, shop)?.setPhotos({ worn: 'done' }, [NOT_ALONE]);
};
