// A stain on a garment: what to do before the wash, and that no dryer sets it.
import { describe, expect, it } from 'vitest';
import {
  getStain,
  getStainTreatment,
  type Stain,
  setStainTag,
} from '../../../domain/laundry/stains.ts';
import { getDryingSteps } from '../../../domain/laundry/wash-words.ts';
import { sortIntoWashes } from '../../../domain/laundry/washes.ts';
import type { Item } from '../../../domain/types.ts';
import { MACHINE } from '../../fakes/machine.ts';
import { getMade, inBasket, WITH_DRYER } from '../../fixtures/laundry.ts';
import { aCareLabel } from '../../fixtures/wardrobe.ts';

const forDryer = aCareLabel({ mild: false, tumble: true, heat: 2 });
const stained = (stain: Stain, details: Partial<Item> = {}) =>
  inBasket({ tags: setStainTag([], stain), care: forDryer, ...details });

describe('the tag', () => {
  it('another stain takes the place of the first, and other tags stay', () => {
    const tags = setStainTag(setStainTag(['holiday'], 'grease'), 'blood');

    expect(tags).toEqual(['holiday', 'stain: blood']);
    expect(setStainTag(tags)).toEqual(['holiday']);
  });

  it("a tag in the person's own words names no kind", () => {
    expect(
      getStain(inBasket({ tags: ['stain: toString', 'Stain on the collar'] })),
    ).toBeUndefined();
  });
});

describe('the treatment', () => {
  it.each<[string, Stain, Partial<Item>, string]>([
    ['cotton', 'grass', { comp: getMade('cotton') }, 'Stain remover on it, 10 min'],
    ['wool gets no enzymes', 'grass', { comp: getMade('wool') }, 'Dab with wool detergent'],
    ['silk is not soaked', 'blood', { comp: getMade('silk') }, 'Dab with cold water'],
    ['acetate gets no alcohol', 'ink', { comp: getMade('acetate') }, 'Ask a cleaner'],
    [
      'for the cleaner',
      'grease',
      { care: aCareLabel({ wash: 'dryclean' }) },
      'Show it to the cleaner',
    ],
  ])('%s', (_, stain, details, text) => {
    expect(getStainTreatment(stained(stain, details), stain)).toBe(text);
  });

  it('comes first in the load, once for pieces that need the same', () => {
    const items = [stained('drink'), { ...stained('blood'), id: 'second' }];

    const [wash] = sortIntoWashes(items, MACHINE, WITH_DRYER);

    expect(wash.tips[0]).toEqual({
      text: 'Soak in cold water, 30 min',
      ids: [items[0].id, 'second'],
    });
    expect(wash.tips.map(tip => tip.text)).not.toContain('Treat stain');
  });
});

it('a stained piece hangs, and the others go in the dryer', () => {
  const clean = { ...stained('grease'), id: 'clean', tags: [] };

  const [wash] = sortIntoWashes([stained('grease'), clean], MACHINE, WITH_DRYER);

  expect(wash.tumble.flatMap(turn => turn.items.map(item => item.id))).toEqual(['clean']);
  expect(getDryingSteps(wash)).toContain('Hang 1');
});
