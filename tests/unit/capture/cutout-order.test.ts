import { expect, it } from 'vitest';
import type { Draft } from '../../../domain/types.ts';
import { addIdentified } from '../../../server/features/capture/draft-cutout.ts';

const before: Draft = {
  id: 'd1',
  from: 'photos',
  state: 'working',
  item: { photos: { front: 'mfront00' } },
  unsure: [],
  created: 1,
};

const now: Draft = {
  ...before,
  item: {
    photos: { front: 'mfront00', cut: 'mcut0000' },
    colour: 'Blue',
    hex: '#26304f',
    src: { colour: 'photo' },
  },
};

it('a cut-out that arrives while the garment is identified gives the shade, not the name', () => {
  const { item } = addIdentified(now, before, ({ item }) => ({
    item: { ...item, type: 'tee', colour: 'Navy', hex: '#101a80', src: { colour: 'photo' } },
  }));

  expect(item).toMatchObject({ type: 'tee', colour: 'Navy', hex: '#26304f' });
  expect(item?.photos?.cut).toBe('mcut0000');
});

it('its name for the colour stays when nobody else gives one', () => {
  const { item, unsure } = addIdentified(now, before, ({ item }) => ({ item, unsure: ['colour'] }));

  expect(item).toMatchObject({ colour: 'Blue', hex: '#26304f' });
  expect(unsure).toEqual([]);
});
