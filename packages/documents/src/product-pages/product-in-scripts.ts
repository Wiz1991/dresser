import { parseCare } from '@komoda/domain/words/care-words.ts';
import { findType } from '@komoda/domain/words/kind-words.ts';
import { parseAmount } from '@komoda/domain/words/price-words.ts';
import { cleanSize, isSize } from '@komoda/domain/words/size-words.ts';
import type { CheerioAPI } from 'cheerio';
import { getColourFromUrl, getColourPictures, getColours } from './colours-in-scripts.ts';
import { parseScriptData } from './page-scripts.ts';
import { findField, listOf, type PageNode, toPrice, toText } from './page-values.ts';
import type { Product, Size } from './product-types.ts';

export type ScriptFacts = Partial<Product> & {
  words: string;
  fabric?: string;
  washing?: string;
};

const NAME = /^(?:name|title|productName|displayName|product_name)$/;
const PRICE = /^(?:currentPrice|finalPrice|salePrice|price|prices)$/i;

const flattenText = (text: string) => text.replace(/\W/g, '').toLowerCase();

export function findProductInScripts(
  $: CheerioAPI,
  url: string,
  shownPrices: number[],
): ScriptFacts | null {
  const { product, words, live } = searchScripts($, url);
  if (!product) {
    return words ? { words } : null;
  }

  const current = live.get(String(product.id ?? '')) ?? getLiveByAddress(live, url);
  const payment = getPayment(product, current);
  const price = payment.price ?? getProvenPrice(product, shownPrices);
  const colours = getColours(product, url);
  const colour = getColourFromUrl(colours, url);

  const colourField = findField(
    product,
    /^(?:colou?r|colou?rName|colou?rDescription|colou?rLabel)$/i,
  );

  const brandField = findField(product, /^(?:brand|brandName|vendor)$/i);
  const fabric = getFabric(product);
  const washing = getWashing(product);

  return {
    name: toText(product[findField(product, NAME)!]),
    brand: brandField && toText(product[brandField]),
    colour: colour?.name ?? (colourField && toText(product[colourField])),
    ...(!colour &&
      colours.length > 1 && {
        colours: colours.map(({ name, image }) => ({ name, ...(image && { image }) })),
      }),
    price,
    ...(payment.currency && { currency: payment.currency }),
    ...(payment.was && payment.price && payment.was > payment.price && { was: payment.was }),
    sizes: getSizes(product, current),
    ...(fabric && { fabric }),
    ...(washing && { washing }),
    images: colour?.image ? [colour.image] : getColourPictures(product, url),
    words,
  };
}

const DEEPEST = 16;
const MOST_NODES = 8e4;
const ENOUGH = 5;

function searchScripts($: CheerioAPI, url: string) {
  const flatUrl = flattenText(url);
  const words: string[] = [];
  const best: { node?: PageNode; score: number } = { score: 0 };
  let seen = 0;

  const walk = (value: any, depth: number) => {
    if (!value || typeof value !== 'object' || depth > DEEPEST || seen++ > MOST_NODES) {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach(one => walk(one, depth + 1));
      return;
    }

    const fields = Object.values(value);

    for (const field of fields) {
      if (isAboutPercentages(field)) {
        words.push(field);
      }
    }

    const score = getLikeness(value, flatUrl);
    if (score >= ENOUGH && score > best.score) {
      Object.assign(best, { node: value, score });
    }

    for (const field of fields) {
      walk(field, depth + 1);
    }
  };

  const live = new Map<string, any>();

  for (const data of parseScriptData($)) {
    if (Array.isArray(data) && data[0]?.productPrice && data[0]?.productId) {
      for (const one of data) {
        live.set(String(one.productId), one);
      }
    }

    walk(data, 0);
  }

  return { product: best.node, words: words.join('\n'), live };
}

const isAboutPercentages = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length < 3000 &&
  /\d\s?%/.test(value) &&
  /[a-z]{4}/i.test(value);

function getLikeness(node: PageNode, flatUrl: string) {
  const nameField = findField(node, NAME);
  const name = nameField && typeof node[nameField] === 'string' ? node[nameField] : '';
  if (name.length <= 2 || name.length >= 140) {
    return 0;
  }

  const idField = findField(
    node,
    /^(?:id|code|sku|reference|articleCode|productId|product_id|l1Id|styleColor|displayReference)$/i,
  );

  const id = idField ? flattenText(String(node[idField])) : '';

  const signs: [isThere: unknown, points: number][] = [
    [findField(node, /^(?:price|prices|currentPrice|finalPrice|salePrice)$/i), 2],
    [findField(node, /^(?:images?|media|gallery|pictures|xmedia)$/i), 1],
    [findField(node, /colou?r/i), 1],
    [findField(node, /^(?:sizes|variants|skus|detail)$/i), 2],
    [findField(node, /composition|material|fabric/i), 2],
    [findField(node, /description/i), 1],
    [id.length > 4 && flatUrl.includes(id), 4],
    [findType(name), 1],
  ];

  return signs.reduce((sum, [isThere, points]) => sum + (isThere ? points : 0), 0);
}

function getLiveByAddress(live: Map<string, any>, url: string) {
  const flatUrl = flattenText(url);
  return [...live].find(([id]) => flatUrl.includes(id))?.[1];
}

interface Payment {
  price?: number;
  currency?: string;
  was?: number;
}

function getPayment(product: PageNode, live: any): Payment {
  if (live) {
    return {
      price: toPrice(live.productPrice.current?.value),
      currency: toText(live.productPrice.currency),
      was: toPrice(live.productPrice.previous?.value),
    };
  }

  const priceField = findField(product, PRICE);
  const prices = priceField ? product[priceField] : null;

  const full =
    getPriceWithCurrency(prices) ??
    getPriceWithCurrency(prices?.base) ??
    getPriceWithCurrency(prices?.current) ??
    getPriceWithCurrency(prices?.regular);

  const reduced = getPriceWithCurrency(prices?.promo) ?? getPriceWithCurrency(prices?.sale);
  if (reduced && full && reduced.price < full.price) {
    return { ...reduced, was: full.price };
  }

  return full ?? reduced ?? {};
}

const getPriceWithCurrency = (price: any) =>
  typeof price?.value === 'number' && price.value > 0 && price.currency
    ? {
        price: price.value as number,
        currency: toText(price.currency.code ?? price.currency),
      }
    : undefined;

function getProvenPrice(product: PageNode, shownPrices: number[]): number | undefined {
  const priceField = findField(product, PRICE);
  if (!priceField) {
    return;
  }

  return numbersIn(product[priceField])
    .map(price => [price, price / 100].find(one => shownPrices.includes(one)))
    .filter(price => price !== undefined)
    .sort((a, b) => a - b)[0];
}

function numbersIn(value: any, depth = 0): number[] {
  if (typeof value === 'number') {
    return [value];
  }
  if (typeof value === 'string' && /^[^\d]{0,4}\d[\d.,]*[^\d]{0,4}$/.test(value)) {
    return [parseAmount(value)];
  }

  return value && typeof value === 'object' && depth < 4
    ? Object.values(value).flatMap(one => numbersIn(one, depth + 1))
    : [];
}

function getSizes(product: PageNode, live: any): Size[] {
  const liveStock = new Map<string, boolean>(
    listOf<any>(live?.variants).map(variant => [String(variant.id), !!variant.isInStock]),
  );
  const field = findField(product, /^(?:sizes|variants|skus)$/i) ?? '';
  const sizes = new Map<string, Size>();

  for (const variant of listOf<any>(product[field])) {
    const size = getSize(variant);

    if (size) {
      const inStock =
        liveStock.get(String(variant?.variantId ?? variant?.id)) ?? getStatedStock(variant);

      sizes.set(size, { size, ...(inStock !== undefined && { inStock }) });
    }
  }

  return [...sizes.values()];
}

function getSize(variant: any) {
  const text = toText(
    variant?.brandSize ??
      variant?.size ??
      variant?.name ??
      variant?.title ??
      variant?.label ??
      variant,
  );

  const size = text && !isSize(text) ? text.split(/\s+-\s+/)[0] : text;
  return size && isSize(size) ? cleanSize(size) : undefined;
}

function getStatedStock(variant: any): boolean | undefined {
  const stock =
    variant?.available ??
    variant?.inStock ??
    variant?.isInStock ??
    variant?.availability ??
    variant?.stock;

  switch (typeof stock) {
    case 'boolean':
      return stock;
    case 'number':
      return stock > 0;
    case 'string':
      return !/out|sold|unavail|coming/i.test(stock);
  }
}

const getFabric = (product: PageNode) =>
  Object.entries(product)
    .filter(([field]) => /^(?:material|fabric)s?$|composition$/i.test(field))
    .flatMap(([, value]) =>
      typeof value === 'string'
        ? [value]
        : Object.entries(value ?? {}).map(([part, fibres]) =>
            typeof fibres === 'string' ? `${part}: ${fibres}` : '',
          ),
    )
    .filter(isAboutPercentages)
    .join('\n');

const getWashing = (product: PageNode) =>
  Object.entries(product)
    .filter(([field]) => /^(?:washing|care|laundry)|instructions?$/i.test(field))
    .map(([, value]) => getSentencesIn(value).join('. '))
    .find(words => !!parseCare(words));

function getSentencesIn(value: unknown, depth = 0): string[] {
  if (typeof value === 'string') {
    return /\s/.test(value.trim()) ? [value] : [];
  }

  return value && typeof value === 'object' && depth < 5
    ? Object.values(value).flatMap(one => getSentencesIn(one, depth + 1))
    : [];
}
