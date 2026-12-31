import type { Deal } from '@komoda/domain/types.ts';
import { anItem, NOW } from './wardrobe.ts';

let count = 0;

export const aFind = (details: Partial<Deal> = {}): Deal => {
  const id = `find${++count}`;

  return {
    id,
    title: 'Wool overshirt',
    shop: 'Arket',
    url: `https://shop.example/products/${id}`,
    price: 60,
    currency: 'GBP',
    size: 'M',
    inStock: true,
    verified: true,
    priceConfirmed: true,
    checked: NOW,
    found: NOW,
    why: 'Goes with your navy chinos.',
    state: 'new',
    item: anItem({ type: 'overshirt', name: 'Wool overshirt' }),
    ...details,
  };
};
