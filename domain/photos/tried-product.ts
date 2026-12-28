import { createItem } from '../clothes/item-from.ts';
import type { Item } from '../types.ts';

export const PRODUCT_ID = 'product';

export const createProductItem = (product: Partial<Item>): Item =>
  createItem({ ...product, id: PRODUCT_ID });
