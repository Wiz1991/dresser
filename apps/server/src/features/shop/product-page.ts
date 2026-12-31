import { getCodeFromUrl } from '@komoda/documents/product-pages/product-address.ts';
import type { Product } from '@komoda/documents/product-pages/product-types.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { cleanSize } from '@komoda/domain/words/size-words.ts';
import type { AppContext } from '../../context.ts';
import { readProduct } from '../imports/product/read-product.ts';
import { downloadShopPicture } from '../imports/product/shop-pictures.ts';

export const formatPrice = (amount: number, currency = '') => {
  try {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency,
      minimumFractionDigits: amount % 1 ? 2 : 0,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`.trim();
  }
};

const getPlainSize = (size: string) =>
  cleanSize(size)
    .toUpperCase()
    .replace(/^(EU|EUR|W)\s?(?=\d)/, '')
    .replace(/\s/g, '');

export const isSameSize = (one: string, other: string) => getPlainSize(one) === getPlainSize(other);

const getWaist = (size: string) => /^(\d{2})(?:\/(\d{2}))?$/.exec(cleanSize(size));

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

export interface ProductPage {
  title: string;
  price?: number;
  currency?: string;
  was?: number;
  colour?: string;
  images: string[];
  inStock?: boolean;
  product: Product;
}

const PROBLEM = {
  blocked: 'The shop doesn’t let Komoda read this page.',
  gone: 'The shop no longer has this page.',
  other: 'No single product found on this page.',
  down: 'The shop didn’t answer.',
};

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

export const copyPicture = async (context: AppContext, urls: string[]) =>
  (await downloadShopPicture(context, urls, { max: 1000 }).catch(() => null)) ?? undefined;

export const deletePicture = (context: AppContext, holder: { image?: string }) => {
  const isTriedOn = context.store
    .getAll('tryon')
    .some(({ product }) => product && product.photos?.shop === holder.image);

  if (holder.image && !isTriedOn) {
    context.media.remove(holder.image).catch(() => {});
  }
};
