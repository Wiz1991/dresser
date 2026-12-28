// What a shared text and a web address give away before anything is opened.

import { capitalise } from '../../../../domain/clothes/names.ts';
import type { Item } from '../../../../domain/types.ts';
import { decodeUrl } from '../../../http/decode-url.ts';
import { parseGarmentWords } from '../../wardrobe/garment-words.ts';
import { findType } from '../../wardrobe/kind-words.ts';
import { getCodeFromUrl, removeTrackingParameters } from '../product/product-address.ts';
import { getShopByUrl } from '../product/shops.ts';
import { getGuessedFields } from './drafts.ts';

/** Finds the web address in what a phone shares: "Look at this shirt https://…". */
export function findLink(text: string): string | null {
  const address = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0].replace(/[).,;!?]+$/, '');
  const isBareAddress = /^(?:[\w-]+\.)+[a-z]{2,}\/\S*$/i;
  const link = address ?? (isBareAddress.test(text.trim()) ? 'https://' + text.trim() : null);
  if (!link) {
    return null;
  }
  try {
    return removeTrackingParameters(link);
  } catch {
    return null;
  }
}

/** The words in the path of a web address. */
export const getPathWords = (url: string) =>
  decodeUrl(new URL(url).pathname)
    .split('/')
    .map(part =>
      part
        .replace(/\.html?$/, '')
        .replace(/-p\d{6,}$|\bprd\b|^\d+$|-?[A-Z]{0,2}\d{5,}.*$/g, '')
        .replace(/[-_+]+/g, ' ')
        .trim(),
    );

/** What a web address says by itself: the shop, the code, and often the name. */
export function getFactsFromUrl(url: string): Partial<Item> {
  const shop = getShopByUrl(new URL(url).hostname);
  const code = getCodeFromUrl(url);
  const words = getPathWords(url)
    .filter(part => findType(part))
    .sort((a, b) => b.length - a.length)[0];
  const name = words && words.length < 90 ? capitalise(words) : undefined;
  const described = name ? parseGarmentWords(name) : {};
  return {
    ...described,
    ...(name && { name }),
    url,
    store: shop.name,
    ...(shop.own && { brand: shop.name }),
    ...(code && { code }),
    src: {
      ...getGuessedFields({ ...described, name }),
      ...(shop.own && { brand: 'shop' }),
      ...(code && { code: 'shop' }),
    },
  };
}
