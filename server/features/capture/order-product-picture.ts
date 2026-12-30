import type { Item, ItemPhotos } from '../../../domain/types.ts';
import { hasPictures } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';

export function needsDrawing({ flat, shop, worn, cut, front, back }: ItemPhotos): boolean {
  const hasShopPicture = !!shop && !worn;
  const hasOwnPhoto = !!front || ((!!back || !!cut) && !shop);
  return !flat && !hasShopPicture && hasOwnPhoto;
}

export function drawIfNeeded(context: AppContext, { id, photos }: Item) {
  const { store, jobs } = context;

  if (needsDrawing(photos) && store.getSettings().flatAuto && hasPictures(context)) {
    jobs.add('flatlay', { itemId: id }, { key: 'flatlay:' + id });
  }
}
