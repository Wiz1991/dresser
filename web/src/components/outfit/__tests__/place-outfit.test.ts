import { describe, expect, it } from 'vitest';
import type { GarmentType } from '../../../../../domain/types.ts';
import { anItem } from '../../../../../tests/fixtures/wardrobe.ts';
import { placeOutfit } from '../place-outfit.ts';

const wear = (...types: GarmentType[]) => types.map(type => anItem({ id: type, type }));

describe('an outfit as one picture', () => {
  const outfits: GarmentType[][] = [
    ['coat', 'knit', 'tee', 'jeans', 'boot', 'scarf', 'beanie'],
    ['skirt', 'leggings', 'tee', 'boot'],
    ['tee', 'shirt', 'knit', 'jeans'],
    ['dress', 'tee', 'cardigan', 'knit', 'heel'],
    ['dress', 'jumpsuit', 'sleepwear'],
    ['jeans', 'cap', 'scarf', 'gloves', 'belt', 'bag'],
    ['coat', 'jacket', 'shell', 'boot', 'sneaker', 'cap', 'scarf', 'bag'],
    ['tee', 'shirt', 'polo', 'knit', 'hoodie', 'jeans', 'sweats', 'shorts', 'boot', 'heel', 'cap'],
  ];

  it.each(outfits.flatMap(types => [['wide', types] as const, ['tall', types] as const]))(
    'has a place for every piece inside the picture (%s, %j)',
    (shape, types) => {
      const items = wear(...types);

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
