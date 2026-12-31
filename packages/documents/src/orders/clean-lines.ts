import { isNotClothing } from '@komoda/domain/words/kind-words.ts';
import { findCurrency, HIGHEST_PRICE } from '@komoda/domain/words/price-words.ts';
import { cleanProductName } from '../product-pages/names.ts';
import { findShopByName } from '../product-pages/shops.ts';
import type { Line } from './order-types.ts';

export interface OrderShop {
  name: string;
  own: boolean;
}

export const toComparableText = (text = '') => text.toLowerCase().replace(/[^\p{L}\d]/gu, '');

export const isWearable = (lines: Line[], shop: OrderShop) =>
  lines.filter(line => !isNotClothing(line.name)).map(line => cleanOrder(line, shop));

export const cleanLines = (lines: Line[], shop = '') =>
  isWearable(lines, { name: shop, own: !!findShopByName(shop)?.own });

export function cleanOrder(line: Line, shop: OrderShop): Line {
  const { currency: _written, price, ...withoutPrice } = line;
  const currency = findCurrency(line.currency);
  const brand = line.brand ?? (shop.own ? shop.name : undefined) ?? getBrandInName(line.name);
  let name = cleanProductName(line.name, brand, shop.name, line.colour);

  if (line.colour) {
    const colour = line.colour.replace(/[^\p{L}\d ]/gu, '.');
    name = name.replace(new RegExp(`\\s+(?:in|-|–)\\s+${colour}$`, 'i'), '');
  }

  return {
    ...withoutPrice,
    name,
    ...(brand && { brand }),
    ...(!isAddress(line.image) && { image: undefined }),
    ...(!isAddress(line.url) && { url: undefined }),
    ...(price !== undefined && price <= HIGHEST_PRICE && { price }),
    ...(currency && { currency }),
  };
}

function getBrandInName(name: string) {
  const asosLine = /^(ASOS (?:DESIGN|EDITION|LUXE|4505|WEEKEND COLLECTIVE))\b/i.exec(name)?.[1];
  if (asosLine) {
    return asosLine;
  }

  const shop = findShopByName(name);
  return shop?.own ? shop.name : undefined;
}

const isAddress = (text?: string) => !!text && /^(?:https?|cid):/i.test(text);
