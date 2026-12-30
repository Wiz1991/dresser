import { describe, expect, it } from 'vitest';
import { createSampleWardrobe } from '../../../../../domain/sample.ts';
import type { GarmentType } from '../../../../../domain/types.ts';
import {
  canMakeOutfit,
  describePlace,
  fillPlaces,
  findFirst,
  findNextPlace,
  listFirstOutfit,
} from '../places.ts';

const { items } = createSampleWardrobe(new Date(2026, 11, 29, 10).getTime());
const aPiece = (type: GarmentType) => ({ ...items[0], id: type, type });

describe('the first outfit', () => {
  it('needs something on top and something below', () => {
    expect(canMakeOutfit([])).toBe(false);
    expect(canMakeOutfit([aPiece('tee'), aPiece('sneaker')])).toBe(false);
    expect(canMakeOutfit([aPiece('knit'), aPiece('skirt')])).toBe(true);
  });

  it('is ready with a dress', () => {
    expect(canMakeOutfit([aPiece('dress')])).toBe(true);
  });

  it('asks for the piece that is missing', () => {
    const findNext = (types: GarmentType[]) => findNextPlace(fillPlaces(types.map(aPiece), []));

    expect(findNext([])).toBe('upper');
    expect(findNext(['tee'])).toBe('bottom');
    expect(findNext(['jeans'])).toBe('upper');
    expect(findNext(['dress'])).toBe('shoes');
    expect(findNext(['tee', 'jeans', 'boot'])).toBeUndefined();
  });

  it('announces only what is still missing', () => {
    const describe = (types: GarmentType[]) =>
      describePlace('upper', fillPlaces(types.map(aPiece), [])).line;

    expect(describe([])).toBe('Lay it flat and take a photo. Trousers and shoes come next.');
    expect(describe(['sneaker'])).toBe('Lay it flat and take a photo. Trousers come next.');
    expect(describe(['jeans'])).toBe('Lay it flat and take a photo. Shoes come next.');
    expect(describe(['jeans', 'boot'])).toBe('Lay it flat and take a photo.');
  });

  it('takes photos in the order it asked for them, until they are read', () => {
    const [first, second] = [{ id: 'one' }, { id: 'two' }];

    expect(fillPlaces([], [first, second])).toMatchObject({ upper: first, bottom: second });
  });

  it('moves a photo to its own place once it is read', () => {
    const shoes = { id: 'one', type: 'sneaker' as const };
    const unread = { id: 'two' };

    expect(fillPlaces([], [shoes, unread])).toMatchObject({ upper: unread, shoes });
    expect(findNextPlace(fillPlaces([], [shoes, unread]))).toBe('bottom');
  });

  it('shows a dress once', () => {
    const dress = aPiece('dress');
    const boots = aPiece('boot');
    expect(listFirstOutfit([boots, dress])).toEqual([dress, boots]);
  });

  it('shows the pieces that are there in their place', () => {
    const jeans = aPiece('jeans');

    expect(findFirst([aPiece('tee'), jeans], 'bottom')).toBe(jeans);
    expect(findFirst([jeans], 'shoes')).toBeUndefined();
  });
});
