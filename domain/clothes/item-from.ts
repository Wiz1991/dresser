import type { Item } from '../types.ts';

export const createItem = (known: Partial<Item>, now = 0): Item => ({
  id: '',
  type: 'tee',
  name: '',
  brand: '',
  colour: '',
  hex: '#8a8d94',
  pattern: 'plain',
  texture: 'jersey',
  size: '',
  comp: [],
  tags: [],
  status: 'ready',
  wears: 0,
  total: 0,
  photos: {},
  src: {},
  created: now,
  updated: now,
  ...known,
});
