// The product in page text that somebody copied by hand, because the shop keeps servers out.

import { AppError } from '../../../../domain/fail.ts';
import { hasAI } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import { findColour } from '../../wardrobe/colour-words.ts';
import { findType, isUntracked } from '../../wardrobe/kind-words.ts';
import { findPrices } from '../../wardrobe/price-words.ts';
import { askAboutText } from './ask-product.ts';
import { cleanColourName, cleanProductName } from './names.ts';
import { findCare, findFibres } from './page-text.ts';
import { getCodeFromUrl } from './product-address.ts';
import type { Product } from './product-types.ts';
import { findShopByName, getShopByUrl, type Shop } from './shops.ts';

const LONGEST_NAME = 90;

/** `sure`: a model has read it. The rules alone may be wrong about more. */
export async function parseProductText(
  context: AppContext,
  text: string,
  url?: string,
): Promise<{ product: Product | null; sure: boolean }> {
  const shop = url
    ? getShopByUrl(new URL(url).hostname)
    : (findShopByName(text) ?? { name: '', own: false });
  if (hasAI()) {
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
  return { product: productByRules(text, url, shop), sure: false };
}

function productByRules(text: string, url: string | undefined, shop: Shop): Product | null {
  const name = nameIn(text);
  if (!name) {
    return null;
  }
  const fromName = text.slice(Math.max(0, text.indexOf(name)));
  const money = findPrices(fromName)[0] ?? findPrices(text)[0];
  const colour = colourInText(text) ?? findColour(name) ?? undefined;
  const care = findCare(text);
  const code = (url && getCodeFromUrl(url)) || codeInText(text);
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

/** The first line that names a garment. Something that Dresser does not keep counts when it stands at the top, so that it can be refused. */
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
const colourInText = (text: string) =>
  /(?:colou?r|farbe|couleur|kolor)\s*:?\s*\n?\s*([\p{L}][\p{L} /-]{2,30})/iu.exec(text)?.[1];
const codeInText = (text: string) =>
  /(?:art(?:icle|ikel)?\.?\s*(?:no|nr|number|nummer)\.?|product (?:code|id|number)|ref(?:erence)?\.?|style|kod produktu|(?:nr|numer) (?:artykułu|produktu|katalogowy)|indeks)\s*:?\s*([A-Z\d][A-Z\d/.-]{4,20})/i.exec(
    text,
  )?.[1];
