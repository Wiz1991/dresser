import { cleanColourName, cleanProductName } from '@komoda/documents/product-pages/names.ts';
import { findCare, findFibres } from '@komoda/documents/product-pages/page-text.ts';
import { getCodeFromUrl } from '@komoda/documents/product-pages/product-address.ts';
import type { Product } from '@komoda/documents/product-pages/product-types.ts';
import { findShopByName, getShopByUrl, type Shop } from '@komoda/documents/product-pages/shops.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { findColour } from '@komoda/domain/words/colour-words.ts';
import { findType, isUntracked } from '@komoda/domain/words/kind-words.ts';
import { findPrices } from '@komoda/domain/words/price-words.ts';
import { hasAI } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import { askAboutText } from './ask-product.ts';

const LONGEST_NAME = 90;

export async function parseProductText(
  context: AppContext,
  text: string,
  url?: string,
): Promise<{ product: Product | null; sure: boolean }> {
  const shop = url
    ? getShopByUrl(new URL(url).hostname)
    : (findShopByName(text) ?? { name: '', own: false });

  if (hasAI(context)) {
    try {
      const product = await askAboutText(context, text, url ?? '', shop);
      if (product) {
        return { product, sure: true };
      }
    } catch (error) {
      if (!(error instanceof AppError)) {
        throw error;
      }
    }
  }

  return { product: getProductByRules(text, url, shop), sure: false };
}

function getProductByRules(text: string, url: string | undefined, shop: Shop): Product | null {
  const name = nameIn(text);
  if (!name) {
    return null;
  }

  const fromName = text.slice(Math.max(0, text.indexOf(name)));
  const money = findPrices(fromName)[0] ?? findPrices(text)[0];
  const colour = getColourInText(text) ?? findColour(name) ?? undefined;
  const care = findCare(text);
  const code = (url && getCodeFromUrl(url)) || getCodeInText(text);

  return {
    name: cleanProductName(name, undefined, shop.name, colour),
    ...(shop.own && { brand: shop.name }),
    ...(colour && { colour: cleanColourName(colour) }),
    ...(money && { price: money.price, currency: money.currency }),
    sizes: [],
    comp: findFibres(text),
    ...(care && { care }),
    images: [],
    ...(code && { code }),
    url: url ?? '',
    shop: shop.name,
    how: 'text',
  };
}

function nameIn(text: string) {
  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  const short = lines.filter(line => line.length < LONGEST_NAME);
  const top = lines
    .slice(0, 3)
    .find(line => line.length < LONGEST_NAME && (findType(line) || isUntracked(line)));
  if (top && isUntracked(top)) {
    return top;
  }

  const isPlain = (line: string) => line.length > 4 && !/[:?]|%|\.$/.test(line);
  return short.find(line => findType(line) && isPlain(line)) ?? short.find(line => findType(line));
}

const getColourInText = (text: string) =>
  /(?:colou?r|farbe|couleur|kolor)\s*:?\s*\n?\s*([\p{L}][\p{L} /-]{2,30})/iu.exec(text)?.[1];

const getCodeInText = (text: string) =>
  /(?:art(?:icle|ikel)?\.?\s*(?:no|nr|number|nummer)\.?|product (?:code|id|number)|ref(?:erence)?\.?|style|kod produktu|(?:nr|numer) (?:artykułu|produktu|katalogowy)|indeks)\s*:?\s*([A-Z\d][A-Z\d/.-]{4,20})/i.exec(
    text,
  )?.[1];
