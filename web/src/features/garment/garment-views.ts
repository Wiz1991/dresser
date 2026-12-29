import type { Item, ItemPhotos } from '../../../../domain/types.ts';
import { findShownPhoto, getAloneUrl, getMediaUrl } from '../../lib/garment.ts';

export interface GarmentView {
  kind: string;
  id: string;
  name: string;
  isOwn: boolean;
  shownAs?: ItemPhotos['shown'];
}

export const getViewUrl = ({ id, isOwn }: GarmentView, width: number) =>
  isOwn ? getMediaUrl(id, width) : getAloneUrl(id, width);

const nameNext = (name: string, index: number) => (index ? `${name} ${index + 1}` : name);

export function listViews(
  { photos }: Pick<Item, 'photos'>,
  shopPictures: string[] = [],
): GarmentView[] {
  const more = photos.more ?? [];
  const ofShop = more.filter(id => shopPictures.includes(id));
  const ofPerson = more.filter(id => !shopPictures.includes(id));
  const labels = [photos.label, ...(photos.labelMore ?? [])];

  const views: (Omit<GarmentView, 'id'> & { id?: string })[] = [
    { kind: 'flat', id: photos.flat, name: 'Product picture', isOwn: false, shownAs: 'flat' },
    { kind: 'shop', id: photos.shop, name: 'Shop', isOwn: false, shownAs: 'shop' },
    ...ofShop.map((id, index) => ({
      kind: `more-${id}`,
      id,
      name: nameNext('Shop', index + 1),
      isOwn: false,
    })),
    { kind: 'front', id: photos.front, name: 'Photo', isOwn: true, shownAs: 'front' },
    { kind: 'back', id: photos.back, name: 'Back', isOwn: true },
    { kind: 'texture', id: photos.texture, name: 'Close-up', isOwn: true },
    ...labels.map((id, index) => ({
      kind: nameNext('label', index),
      id,
      name: nameNext('Label', index),
      isOwn: true,
    })),
    ...ofPerson.map((id, index) => ({
      kind: `more-${id}`,
      id,
      name: nameNext('Photo', index + 1),
      isOwn: true,
    })),
  ];

  return views.filter((view): view is GarmentView => !!view.id);
}

export function splitViews(item: Pick<Item, 'photos'>, shopPictures?: string[]) {
  const views = listViews(item, shopPictures);
  if (views.every(({ isOwn }) => isOwn)) {
    return { views, ownPhotos: [] };
  }

  const shown = findShownPhoto(item)?.kind;
  const isBesideProduct = ({ isOwn, kind }: GarmentView) => !isOwn || kind === shown;

  return {
    views: views.filter(isBesideProduct),
    ownPhotos: views.filter(view => !isBesideProduct(view)),
  };
}
