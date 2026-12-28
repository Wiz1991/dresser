// Lines of an order as Dresser goes on with them: only things to wear, with names in sentence case.
import { isNotClothing } from '../wardrobe/kind-words.ts';
import type { Line } from './order-types.ts';
import { cleanProductName } from './product/names.ts';
import { findShopByName } from './product/shops.ts';

export interface OrderShop {
  name: string;
  /** it sells its own brand */
  own: boolean;
}

/** Only letters and digits, to compare words however they are written. */
export const toComparableText = (text = '') => text.toLowerCase().replace(/[^\p{L}\d]/gu, '');

export const isWearable = (lines: Line[], shop: OrderShop) =>
  lines.filter(line => !isNotClothing(line.name)).map(line => cleanOrder(line, shop));

/** Lines as they go on: only things to wear, names in sentence case. */
export const cleanLines = (lines: Line[], shop = '') =>
  isWearable(lines, { name: shop, own: !!findShopByName(shop)?.own });

export function cleanOrder(line: Line, shop: OrderShop): Line {
  const brand = line.brand ?? (shop.own ? shop.name : undefined) ?? brandInName(line.name);
  let name = cleanProductName(line.name, brand, shop.name, line.colour);
  if (line.colour) {
    const colour = line.colour.replace(/[^\p{L}\d ]/gu, '.');
    name = name.replace(new RegExp(`\\s+(?:in|-|–)\\s+${colour}$`, 'i'), '');
  }
  return {
    ...line,
    name,
    ...(brand && { brand }),
    ...(!isAddress(line.image) && { image: undefined }),
    ...(!isAddress(line.url) && { url: undefined }),
    ...(line.currency && { currency: line.currency.toUpperCase().slice(0, 3) }),
  };
}

function brandInName(name: string) {
  const asosLine = /^(ASOS (?:DESIGN|EDITION|LUXE|4505|WEEKEND COLLECTIVE))\b/i.exec(name)?.[1];
  if (asosLine) {
    return asosLine;
  }
  const shop = findShopByName(name);
  return shop?.own ? shop.name : undefined;
}
const isAddress = (text?: string) => !!text && /^(?:https?|cid):/i.test(text);
