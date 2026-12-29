import { describe, expect, it } from 'vitest';
import { createSampleWardrobe } from '../../../../../domain/sample.ts';
import type { GarmentType } from '../../../../../domain/types.ts';
import { canMakeOutfit, describeNextPiece, findFirst } from '../first-outfit.ts';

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
    expect(describeNextPiece([]).title).toContain('wearing now');
    expect(describeNextPiece([aPiece('tee')]).title).toContain('trousers or a skirt');
    expect(describeNextPiece([aPiece('jeans')]).title).toContain('a top');
  });

  it('shows the pieces that are there in their place', () => {
    const jeans = aPiece('jeans');

    expect(findFirst([aPiece('tee'), jeans], 'bottom')).toBe(jeans);
    expect(findFirst([jeans], 'shoes')).toBeUndefined();
  });
});
