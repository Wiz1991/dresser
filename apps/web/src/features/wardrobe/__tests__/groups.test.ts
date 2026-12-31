import { expect, it, vi } from 'vitest';
import { anItem } from '../../../../../../tests/fixtures/wardrobe.ts';

vi.stubGlobal('addEventListener', vi.fn());
vi.stubGlobal('localStorage', { getItem: () => null });
const { FRESH_VIEW, filterClothes, listGroups, listSearchWords } = await import(
  '../clothes-view.ts'
);

const items = [
  anItem({ id: 'shirt', tags: ['Work'] }),
  anItem({ id: 'jeans', tags: ['work', 'summer'] }),
  anItem({ id: 'boots', tags: [] }),
];

it('has one button for a tag written with and without a capital, and it finds both', () => {
  const [work, ...others] = listGroups(items);
  const words = new Map(items.map(item => [item.id, listSearchWords(item)]));
  const wardrobe = { items, now: 0 } as unknown as Parameters<typeof filterClothes>[0];
  const found = filterClothes(wardrobe, { ...FRESH_VIEW, tags: [work] }, words);

  expect(others).toEqual(['summer']);
  expect(found.map(({ id }) => id)).toEqual(['shirt', 'jeans']);
});
