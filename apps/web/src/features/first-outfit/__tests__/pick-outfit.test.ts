import { createSampleWardrobe } from '@komoda/domain/sample.ts';
import type { GarmentType } from '@komoda/domain/types.ts';
import { describe, expect, it } from 'vitest';
import { canMakeOutfit, describeMissing, describeOutfit, pickOutfit } from '../pick-outfit.ts';

const { items } = createSampleWardrobe(new Date(2026, 11, 29, 10).getTime());
const listOf = (...types: GarmentType[]) => types.map(type => ({ ...items[0], id: type, type }));
const pick = (...types: GarmentType[]) => pickOutfit(listOf(...types)).map(({ id }) => id);

describe('the first outfit', () => {
  it('needs a top with trousers or a skirt', () => {
    expect(canMakeOutfit([])).toBe(false);
    expect(canMakeOutfit(listOf('tee', 'sneaker'))).toBe(false);
    expect(canMakeOutfit(listOf('coat', 'jeans'))).toBe(false);
    expect(canMakeOutfit(listOf('skirt', 'knit'))).toBe(true);
  });

  it('is ready with only a dress', () => {
    expect(canMakeOutfit(listOf('dress'))).toBe(true);
    expect(pick('boot', 'dress')).toEqual(['dress', 'boot']);
  });

  it('is put together from clothes in any order', () => {
    expect(pick('sneaker', 'skirt', 'tee', 'jeans')).toEqual(['tee', 'skirt', 'sneaker']);
  });

  it('never puts trousers under a dress', () => {
    expect(pick('jeans', 'dress')).toEqual(['dress']);
    expect(pick('jeans', 'dress', 'tee')).toEqual(['tee', 'jeans']);
  });

  it('shows what is there until it is complete', () => {
    expect(pick()).toEqual([]);
    expect(pick('jeans')).toEqual(['jeans']);
    expect(pick('coat')).toEqual(['coat']);
  });

  it('says what goes with the first item', () => {
    expect(describeMissing([]).title).toBe('Add clothes you wear');

    expect(describeMissing(listOf('tee'))).toEqual({
      title: 'Add something to wear with this T-shirt',
      line: 'Trousers, shorts or a skirt, for example.',
    });

    expect(describeMissing(listOf('jeans'))).toEqual({
      title: 'Add something to wear with these jeans',
      line: 'A T-shirt, a shirt or a jumper, for example.',
    });

    expect(describeMissing(listOf('boot')).line).toBe(
      'A dress, or a top with trousers or a skirt.',
    );
  });

  it('offers shoes without asking for them', () => {
    expect(describeOutfit(listOf('dress')).more).toBe('Add shoes or more');
    expect(describeOutfit(listOf('dress', 'heel')).more).toBe('Add more');
  });
});
