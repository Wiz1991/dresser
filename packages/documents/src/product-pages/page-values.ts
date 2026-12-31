import { HIGHEST_PRICE, parseAmount } from '@komoda/domain/words/price-words.ts';
import { load } from 'cheerio';

export type PageNode = Record<string, any>;

export const listOf = <T>(value: T | T[] | null | undefined): T[] => {
  if (value === null || value === undefined) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
};

export const toText = (value: unknown): string | undefined => {
  if (typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return toText(value[0]);
  }

  if (value && typeof value === 'object') {
    const node = value as PageNode;
    return toText(node.name ?? node['@value'] ?? node.value);
  }

  if (typeof value !== 'string') {
    return;
  }

  const hasMarkup = /[<&]/.test(value);
  const text = (hasMarkup ? load(value).text() : value).replace(/\s+/g, ' ').trim();
  return text || undefined;
};

export const toPrice = (value: unknown) => {
  const price = typeof value === 'string' ? parseAmount(value) : value;
  return typeof price === 'number' && price > 0 && price <= HIGHEST_PRICE ? price : undefined;
};

export const isA = (node: PageNode, type: RegExp) =>
  listOf(node['@type']).some(name => type.test(String(name).replace(/^.*[/#]/, '')));

export const getPictureUrls = (value: any, base: string): string[] =>
  listOf(value)
    .map(picture =>
      typeof picture === 'string' ? picture : (picture?.contentUrl ?? picture?.url ?? picture?.src),
    )
    .flatMap(address => {
      try {
        const url = new URL(String(address ?? '').replaceAll('&amp;', '&'), base);
        return address && /^https?:$/.test(url.protocol) ? [url.href] : [];
      } catch {
        return [];
      }
    });

export const getStock = (offers: any): boolean | undefined => {
  const words = listOf(offers)
    .map(offer => String(offer?.availability ?? ''))
    .join(' ');
  if (/in_?stock|limited|pre_?order|backorder|onlineonly|low.?stock/i.test(words)) {
    return true;
  }

  return /out_?of_?stock|sold_?out|discontinued/i.test(words) ? false : undefined;
};

export const findField = (node: PageNode, name: RegExp) =>
  Object.keys(node).find(
    key => name.test(key) && node[key] !== null && node[key] !== '' && node[key] !== undefined,
  );
