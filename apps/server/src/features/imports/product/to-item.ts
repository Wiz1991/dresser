import type { Product } from '@komoda/documents/product-pages/product-types.ts';
import type { Item } from '@komoda/domain/types.ts';
import { parseGarmentWords } from '@komoda/domain/words/garment-words.ts';

type Fact = 'name' | 'brand' | 'colour' | 'comp' | 'care' | 'price' | 'code';
const BELIEVED_OVER_SHOPS = ['you', 'label', 'order', 'receipt'];

export function toItem(
  product: Product,
  known: Partial<Item> = {},
): { item: Partial<Item>; unsure: string[] } {
  const src: NonNullable<Partial<Item>['src']> = { ...known.src };
  const item: Partial<Item> = { ...parseGarmentWords(product.name, product.colour), ...known };
  const unsure = new Set<string>();

  const put = <Key extends Fact>(key: Key, value: Item[Key] | undefined, isDoubtful = false) => {
    const isNothing = value === undefined || (Array.isArray(value) && !value.length);
    const isKnownBetter = BELIEVED_OVER_SHOPS.includes(src[key] ?? '') && item[key];
    if (isNothing || isKnownBetter) {
      return;
    }

    item[key] = value;
    src[key] = isDoubtful ? 'guess' : 'shop';

    if (isDoubtful) {
      unsure.add(key);
    }
  };

  const isFromSearch = product.how === 'search';
  const isDoubted = (fact: Fact) => !!product.doubts?.some(doubt => doubt === fact);
  put('name', product.name, isDoubted('name'));
  put('brand', product.brand, isDoubted('brand'));
  put('colour', product.colour, isDoubted('colour'));
  put('comp', product.comp, isFromSearch || product.how === 'lookup');
  put('care', product.care, isFromSearch);
  put('price', product.price, isFromSearch || !product.currency);
  put('code', product.code, isDoubted('code'));

  if (item.type && !src.type) {
    src.type = isDoubted('name') ? 'guess' : 'shop';
  }
  if (item.price === product.price && product.currency) {
    item.currency = product.currency;
  }
  if (product.url) {
    item.url = product.url;
  }
  if (product.shop && !item.store) {
    item.store = product.shop;
  }

  if (product.sizes.length === 1 && !item.size) {
    item.size = product.sizes[0].size;
    src.size = 'shop';
  }

  return {
    item: { ...item, src },
    unsure: [...new Set([...unsure, ...getMissingIn(item, product)])],
  };
}

function getMissingIn(item: Partial<Item>, product: Product) {
  const missing = {
    type: !item.type,
    colour: !item.colour,
    brand: product.how !== 'page' && !product.brand,
    size: !item.size,
  };

  return Object.entries(missing)
    .filter(([, isMissing]) => isMissing)
    .map(([fact]) => fact);
}
