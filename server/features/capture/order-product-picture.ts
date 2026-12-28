import type { Item, ItemPhotos } from '../../../domain/types.ts';
import { hasPictures } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';

export function needsDrawing({ flat, shop, worn, cut, front }: ItemPhotos): boolean {
  const hasShopPicture = !!shop && !worn;
  const hasOwnPhoto = !!front || (!!cut && !shop);
  return !flat && !hasShopPicture && hasOwnPhoto;
}

export function drawIfNeeded({ store, jobs }: AppContext, { id, photos }: Item) {
  if (needsDrawing(photos) && store.getSettings().flatAuto && hasPictures()) {
    jobs.add('flatlay', { itemId: id }, { key: 'flatlay:' + id });
  }
}
