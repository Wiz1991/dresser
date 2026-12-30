import type { Item } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { isStorageUnavailable } from '../../storage/storage.ts';
import { cutGarment } from './cut-garment.ts';
import { getOwnPhoto } from './draft-cutout.ts';
import { deletePicturesLater } from './unused-pictures.ts';

export async function getWholeCutout(
  context: AppContext,
  { id, photos = {} }: Pick<Item, 'id'> & Partial<Pick<Item, 'photos'>>,
): Promise<string | undefined> {
  const photo = getOwnPhoto(photos);
  const isShownByShop = !photos.front && !!photos.shop;
  if (photos.cut || !photo || isShownByShop) {
    return photos.cut;
  }

  const cut = await cutOrGiveUp(context, photo);
  if (cut && !keepCutout(context, id, photo, cut)) {
    deletePicturesLater(context, { cut });
  }

  return cut;
}

async function cutOrGiveUp(context: AppContext, photo: string) {
  try {
    return await cutGarment(context, photo);
  } catch (error) {
    if (isStorageUnavailable(error)) {
      throw error;
    }

    context.log.warn({ err: String((error as Error)?.message ?? error) }, 'no cut-out');
    return undefined;
  }
}

const keepCutout = ({ store }: AppContext, id: string, photo: string, cut: string) =>
  store.change(() => {
    const item = store.get('item', id);
    if (!item || getOwnPhoto(item.photos) !== photo) {
      return false;
    }

    store.save('item', { ...item, photos: { ...item.photos, cut } });
    return true;
  }).data;
