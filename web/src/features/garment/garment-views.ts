import type { Item, ItemPhotos } from '../../../../domain/types.ts';

export interface GarmentView {
  kind: string;
  id: string;
  name: string;
  hasBackground: boolean;
  shownAs?: ItemPhotos['shown'];
}

export function listViews({ photos }: Pick<Item, 'photos'>): GarmentView[] {
  const views: (Omit<GarmentView, 'id'> & { id?: string })[] = [
    {
      kind: 'flat',
      id: photos.flat,
      name: 'Product picture',
      hasBackground: false,
      shownAs: 'flat',
    },
    { kind: 'front', id: photos.front, name: 'Photo', hasBackground: true, shownAs: 'front' },
    { kind: 'back', id: photos.back, name: 'Back', hasBackground: true },
    { kind: 'texture', id: photos.texture, name: 'Close-up', hasBackground: true },
    { kind: 'label', id: photos.label, name: 'Label', hasBackground: true },
    ...(photos.labelMore ?? []).map((id, index) => ({
      kind: `label${index + 2}`,
      id,
      name: `Label ${index + 2}`,
      hasBackground: true,
    })),
    { kind: 'shop', id: photos.shop, name: 'Shop', hasBackground: true, shownAs: 'shop' },
    ...(photos.more ?? []).map((id, index) => ({
      kind: `more${index}`,
      id,
      name: `${photos.worn ? 'Shop' : 'Photo'} ${index + 2}`,
      hasBackground: true,
    })),
  ];

  return views.filter((view): view is GarmentView => !!view.id);
}
