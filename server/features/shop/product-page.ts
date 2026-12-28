// What the page of a shop says about one product: price, the wanted size, pictures. Whatever a search claims, this has the last word.

import { AppError } from '../../../domain/fail.ts';
import type { AppContext } from '../../context.ts';
import { getCodeFromUrl } from '../imports/product/product-address.ts';
import type { Product } from '../imports/product/product-types.ts';
import { readProduct } from '../imports/product/read-product.ts';
import { downloadShopPicture } from '../imports/product/shop-pictures.ts';
import { cleanSize } from '../wardrobe/size-words.ts';

export const formatPrice = (amount: number, currency = 'GBP') => {
  try {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency,
      minimumFractionDigits: amount % 1 ? 2 : 0,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
};

/* ---------- sizes ---------- */
const plainSize = (size: string) =>
  cleanSize(size)
    .toUpperCase()
    .replace(/^(EU|EUR|W)\s?(?=\d)/, '')
    .replace(/\s/g, '');
export const isSameSize = (one: string, other: string) => plainSize(one) === plainSize(other);

const getWaist = (size: string) => /^(\d{2})(?:\/(\d{2}))?$/.exec(cleanSize(size));

/** The wanted size in the list of a shop. Trousers come as 32 in one shop and as 32/32 in the next: where only waists are sold the waist decides, and somebody who wants a waist takes any length, rather one that is there. */
export function findSize<T extends { size: string; inStock?: boolean }>(
  offered: T[],
  requested: string,
): T | undefined {
  const same = offered.find(x => isSameSize(x.size, requested));
  const waist = getWaist(requested);
  if (same || !waist) {
    return same;
  }
  if (waist[2] && offered.some(x => getWaist(x.size)?.[2])) {
    return undefined;
  }
  const fitting = offered.filter(x => getWaist(x.size)?.[1] === waist[1]);
  return fitting.find(x => x.inStock !== false) ?? fitting[0];
}

/** A size that is missing from a full list is not for sale. A page without a list says nothing about sizes. */
function isInStock(product: Product, requested?: string): boolean | undefined {
  if (!requested) {
    return product.inStock;
  }
  const size = findSize(product.sizes, requested);
  if (size) {
    return size.inStock ?? (product.inStock === false ? false : undefined);
  }
  if (product.sizes.length > 1 || product.inStock === false) {
    return false;
  }
  return /^one size$/i.test(requested) ? product.inStock : undefined;
}

/* ---------- the page ---------- */
export interface ProductPage {
  title: string;
  price?: number;
  currency?: string;
  was?: number;
  colour?: string;
  images: string[];
  /** The wanted size, or the product itself when none is wanted. Undefined when the page does not say. */
  inStock?: boolean;
  product: Product;
}
const PROBLEM = {
  blocked: 'The shop does not let Komoda read this page.',
  gone: 'The shop no longer has this page.',
  other: 'There is no single product on this page.',
  down: 'The shop did not answer.',
};

/** Reads the page itself, or asks a product service that does. Never a search: its price can be weeks old. */
export async function readProductPage(
  context: AppContext,
  url: string,
  size?: string,
): Promise<ProductPage> {
  const found = await readProduct(context, url, { web: false });
  if (found.state !== 'ok') {
    throw new AppError(422, found.state, PROBLEM[found.state]);
  }
  const { product } = found;
  const offered = size ? findSize(product.sizes, size) : undefined;
  return {
    title: product.name,
    price: offered?.price ?? product.price,
    currency: product.currency,
    was: product.was,
    colour: product.colour,
    images: product.images,
    inStock: isInStock(product, size),
    product,
  };
}
export const isGone = (error: unknown) => error instanceof AppError && error.code === 'gone';

const LISTING =
  /(?:^|\/)(?:search|suche|recherche|category|categories|kategorie|collections?|brands?|sale|new-?in|shop-all|all)(?:\/|$)/i;
const SEARCH_FIELDS = ['q', 'query', 'search', 's', 'k'];

/** Does this address lead to one product? Asked only when the page itself stays closed. */
export function isProductUrl(address: string): boolean {
  if (getCodeFromUrl(address)) {
    return true;
  }
  const url = new URL(address);
  if (SEARCH_FIELDS.some(field => url.searchParams.has(field))) {
    return false;
  }
  if (LISTING.test(url.pathname) && !/\/products?\//i.test(url.pathname)) {
    return false;
  }
  const parts = url.pathname.split('/').filter(Boolean);
  const last = parts.at(-1) ?? '';
  return parts.length > 1 || /\d/.test(last) || last.split('-').length > 3;
}

/* ---------- its picture ---------- */
/** A small copy of the picture: pages of this app never load anything from a shop. */
export const copyPicture = async (context: AppContext, urls: string[]) =>
  (await downloadShopPicture(context, urls, { max: 1000 }).catch(() => null)) ?? undefined;

export const deletePicture = (context: AppContext, holder: { image?: string }) => {
  if (holder.image) {
    context.media.remove(holder.image).catch(() => {});
  }
};
