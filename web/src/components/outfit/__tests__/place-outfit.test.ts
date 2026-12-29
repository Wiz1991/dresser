import { describe, expect, it } from 'vitest';
import type { GarmentType } from '../../../../../domain/types.ts';
import { anItem } from '../../../../../tests/fixtures/wardrobe.ts';
import { placeOutfit } from '../place-outfit.ts';

const wear = (...types: GarmentType[]) => types.map(type => anItem({ id: type, type }));

describe('an outfit as one picture', () => {
  it.each(['wide', 'tall'] as const)(
    'has a place for every piece inside the picture (%s)',
    shape => {
      const items = wear('coat', 'knit', 'tee', 'jeans', 'boot', 'scarf', 'beanie');

      const placed = placeOutfit(items, shape);

      expect(placed.map(({ item }) => item.id).sort()).toEqual(items.map(({ id }) => id).sort());

      for (const { place } of placed) {
        const [left, top, width, height] = place;
        expect(left + width).toBeLessThanOrEqual(100);
        expect(top + height).toBeLessThanOrEqual(100);
      }
    },
  );

  it('puts the jumper over the trousers, and lets shoes stand', () => {
    const placed = placeOutfit(wear('jeans', 'knit', 'boot'), 'wide');
    const find = (id: string) => placed.find(({ item }) => item.id === id)!;

    expect(find('knit').layer).toBeGreaterThan(find('jeans').layer);
    expect(find('boot').isStanding).toBe(true);
    expect(find('knit').isStanding).toBe(false);
  });
});
