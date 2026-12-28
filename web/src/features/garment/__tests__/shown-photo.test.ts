import { describe, expect, it } from 'vitest';
import type { ItemPhotos } from '../../../../../domain/types.ts';
import { findShownPhoto } from '../../../lib/garment.ts';
import { listViews, splitViews } from '../garment-views.ts';

describe('the picture of a garment', () => {
  it.each<[string, ItemPhotos, string]>([
    ['the product picture', { flat: 'flat', cut: 'cut', front: 'front' }, 'flat'],
    ['the shop picture before a photo', { shop: 'shop', cut: 'cut', front: 'front' }, 'shop'],
    ['the plain photo, not its cut-out', { cut: 'cut', front: 'front' }, 'front'],
    [
      'the plain photo, also when the cut-out was chosen once',
      { cut: 'cut', front: 'front', shown: 'cut' },
      'front',
    ],
    ['the only side that was photographed', { cut: 'cut', back: 'back' }, 'back'],
    [
      'the photo, when the shop only shows it on somebody',
      { shop: 'shop', worn: 'done', front: 'front' },
      'front',
    ],
    ['what the person chose', { flat: 'flat', front: 'front', shown: 'front' }, 'front'],
  ])('is %s', (_, photos, expected) => {
    expect(findShownPhoto({ photos })?.id).toBe(expected);
  });

  it('is the drawing when there is nothing but a cut-out', () => {
    expect(findShownPhoto({ photos: { cut: 'cut' } })).toBeNull();
  });

  it('never has the cut-out beside it', () => {
    const views = listViews({ photos: { cut: 'cut', front: 'front' } });

    expect(views.map(({ kind }) => kind)).toEqual(['front']);
  });

  it('has the photos of the person beside it as long as there is no product picture', () => {
    const { views, ownPhotos } = splitViews({ photos: { front: 'front', label: 'label' } });

    expect(views.map(({ kind }) => kind)).toEqual(['front', 'label']);
    expect(ownPhotos).toEqual([]);
  });

  it('keeps the photos of the person apart from a product picture and the shop', () => {
    const photos = {
      flat: 'flat',
      shop: 'shop',
      front: 'front',
      label: 'label',
      labelMore: ['page'],
      more: ['model', 'sleeve'],
    };

    const { views, ownPhotos } = splitViews({ photos }, ['model']);

    expect(views.map(({ id }) => id)).toEqual(['flat', 'shop', 'model']);
    expect(ownPhotos.map(({ name }) => name)).toEqual(['Photo', 'Label', 'Label 2', 'Photo 2']);
  });

  it('stays in sight when the person chose their own photo', () => {
    const photos = { flat: 'flat', front: 'front', label: 'label', shown: 'front' } as const;
    const { views, ownPhotos } = splitViews({ photos });

    expect(views.map(({ id }) => id)).toEqual(['flat', 'front']);
    expect(ownPhotos.map(({ id }) => id)).toEqual(['label']);
  });
});
