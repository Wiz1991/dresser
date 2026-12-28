// Finds the shop page of a garment: from words, from a code on a tag, or from everything its care label says. A model searches the web, then every page it names is opened here, because a model can be wrong about what a page says.

import { z } from 'zod';
import type { ShopMatch } from '../../../../domain/types.ts';
import { askAI } from '../../../ai/ask.ts';
import { hasSearch } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import { cleanColourName, cleanProductName } from '../product/names.ts';
import { findFibres } from '../product/page-text.ts';
import {
  getCodeFromUrl,
  isWebAddress,
  removeTrackingParameters,
} from '../product/product-address.ts';
import type { Product } from '../product/product-types.ts';
import { readProduct } from '../product/read-product.ts';
import { downloadShopPicture } from '../product/shop-pictures.ts';
import { findShopByName, getShopByUrl } from '../product/shops.ts';
import { findInZaraLists } from '../product/zara-pictures.ts';
import type { Code } from '../product-code.ts';
import { getProductCode } from '../product-code.ts';
import { getArticle, getColourCode } from './article-number.ts';
import { findPrompt, findQuestion, labelPrompt, labelQuestion } from './product-finder.prompt.ts';

// Opens the page of a product straight from the number on its label, for shops whose addresses can be made from it. Quicker than a web search, and it costs nothing.

const MOST_NUMBERS = 4;

interface ByNumber {
  product: Product;
  /** as it is on the label */
  number: string;
}

async function findByNumber(
  context: AppContext,
  { style, numbers = [], brand, site, maker }: LabelClues,
): Promise<ByNumber | null> {
  const { country } = context.store.getSettings();
  const shop = findShopByName([brand, site, maker].filter(Boolean).join(' '))?.name;
  const printed = [style, ...numbers].filter(number => !!number) as string[];
  for (const number of printed.slice(0, MOST_NUMBERS)) {
    const code = getProductCode(number, country);
    const product = code && (await openByCode(context, code, { shop, brand, country }));
    if (product) {
      return { product, number };
    }
  }
  return null;
}

interface Whose {
  /** the known shop that the label names */
  shop?: string;
  brand?: string;
  country: string;
}

async function openByCode(context: AppContext, code: Code, { shop, brand, country }: Whose) {
  if (code.kind === 'zara') {
    // its sister brands number in the same way, so another name on the label rules it out
    return brand && shop !== 'Zara' ? null : openAtZara(context, code, country);
  }
  // six or ten digits alone could be anybody's
  if (!code.shop || code.shop !== shop) {
    return null;
  }
  for (const url of code.urls) {
    const page = await readProduct(context, url, { web: false }).catch(() => null);
    if (page?.state === 'ok') {
      return page.product;
    }
  }
  return null;
}

async function openAtZara(
  context: AppContext,
  code: Code,
  country: string,
): Promise<Product | null> {
  const colour = getColourCode(code);
  const listed = await findInZaraLists(code.code, country);
  if (!listed) {
    return null;
  }
  const { url, name, pictures, isColourShownFirst } = listed;
  const page = await readProduct(context, url, { web: false }).catch(() => null);
  const product: Product =
    page?.state === 'ok'
      ? page.product
      : { name, brand: 'Zara', sizes: [], comp: [], images: [], url, shop: 'Zara', how: 'search' };
  // the page is about the colour that is shown first, which need not be the one on the label
  const isOtherColour = !!colour && !isColourShownFirst;
  return {
    ...product,
    ...(isOtherColour && { colour: undefined, colours: undefined }),
    // none at all is better than one in another colour
    ...((pictures.length || isOtherColour) && { images: pictures, more: undefined }),
  };
}

// What the model that searches the web gives back.

const match = z.object({
  name: z.string().max(200),
  brand: z.string().max(80).nullable(),
  url: z.string(),
  image: z.string().nullable(),
  price: z.number().nullable(),
  currency: z.string().max(3).nullable(),
  colour: z.string().max(60).nullable(),
  code: z.string().max(40).nullable(),
  composition: z.string().max(600).nullable(),
  why: z.string().max(160),
});
type FoundMatch = z.infer<typeof match>;
const matches = z.object({ matches: z.array(match).max(8) });

/** What a label gives to search with. */
export interface LabelClues {
  brand?: string;
  /** the brand's website, from a QR code: "lee.com" */
  site?: string;
  product?: string;
  /** the style or article number */
  style?: string;
  /** other long numbers on it, not explained there */
  numbers?: string[];
  ean?: string;
  colour?: string;
  size?: string;
  /** the company printed on it, which is often not the brand */
  maker?: string;
}
/** A page that was named by the model and is really there. `product` is missing when the shop does not let this server read it. */
interface OpenedMatch {
  match: FoundMatch;
  url: string;
  product: Product | null;
  text: string;
}

/** Shop pages that may be the garment, best first, each checked and with its picture stored here. */
export async function findProducts(
  context: AppContext,
  text: string,
  code: Code | null,
): Promise<ShopMatch[]> {
  const settings = context.store.getSettings();
  const answer = await askAI(context, {
    what: 'link:search',
    job: 'search',
    system: findPrompt(code),
    text: findQuestion(text, code, settings),
    schema: matches,
    web: { maxUses: 5, country: settings.country, domains: code ? code.domains : sitesIn(text) },
  });
  const opened = await openAll(context, answer.matches);
  return Promise.all(opened.map(one => toShopMatch(context, one)));
}

/** A name alone fits too many things, and a number alone finds hardly anything unless the web knows it. */
export const canSearchBy = (clues: LabelClues) =>
  !!(
    clues.style ||
    clues.ean ||
    clues.numbers?.length ||
    (clues.product && (clues.brand || clues.site))
  );

interface LabelSearch {
  /** the very product: its page shows the number that is on the label */
  exact?: Product;
  /** the same product at other shops, for their pictures */
  others: Product[];
  /** the number of the label that its page shows */
  number?: string;
  /** pages that may be it, for the person to choose from */
  maybe: ShopMatch[];
}
export async function findByLabel(context: AppContext, clues: LabelClues): Promise<LabelSearch> {
  const known = await findByNumber(context, clues);
  if (known) {
    return { exact: known.product, number: known.number, others: [], maybe: [] };
  }
  if (!hasSearch()) {
    return { others: [], maybe: [] };
  }
  const settings = context.store.getSettings();
  const answer = await askAI(context, {
    what: 'find',
    job: 'search',
    system: labelPrompt,
    text: labelQuestion(clues, settings),
    schema: matches,
    web: { maxUses: 4, country: settings.country },
  });
  const opened = await openAll(context, answer.matches);
  const [best, ...rest] = opened.filter(one => numberOn(one, clues));
  if (best) {
    const others = rest.map(getProduct);
    return { exact: getProduct(best), others, number: numberOn(best, clues), maybe: [] };
  }
  return {
    others: [],
    maybe: await Promise.all(opened.slice(0, 4).map(one => toShopMatch(context, one))),
  };
}

/* ---------- opening what was found ---------- */
async function openAll(context: AppContext, found: FoundMatch[]): Promise<OpenedMatch[]> {
  const urls = new Map<string, FoundMatch>();
  for (const match of found) {
    const url = tidied(match.url);
    if (url && !urls.has(url)) {
      urls.set(url, match);
    }
  }
  const opened = await Promise.all(
    [...urls].slice(0, 6).map(([url, match]) => open(context, url, match)),
  );
  return opened.filter(one => !!one);
}

/** Null for an address that does not exist: it was made up, or is out of date. */
async function open(
  context: AppContext,
  url: string,
  match: FoundMatch,
): Promise<OpenedMatch | null> {
  const page = await readProduct(context, match.url, { web: false }).catch(() => null);
  if (!page || page.state === 'gone') {
    return null;
  }
  return page.state === 'ok'
    ? { match, url, product: page.product, text: page.text }
    : { match, url, product: null, text: '' };
}

const tidied = (url: string) => {
  try {
    return removeTrackingParameters(url);
  } catch {
    return null;
  }
};
const sitesIn = (text: string) => {
  const shop = findShopByName(text);
  const word = shop?.hosts.split('|')[0];
  return word ? [`${word}.com`] : undefined;
};

/* ---------- is it the one ---------- */
const flat = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** The number on the label that the opened page shows too. What the model says does not count, and neither does its address: a page that could not be read may not exist. */
function numberOn({ product, text }: OpenedMatch, clues: LabelClues): string | undefined {
  if (!product) {
    return;
  }
  const page = [product.url, product.code, product.name, text].map(part => flat(part ?? ''));
  return [clues.style, ...(clues.numbers ?? []), clues.ean].find(
    number =>
      number &&
      (isSameArticle(number, product) ||
        (isTelling(number) && page.some(part => part.includes(flat(number))))),
  );
}
/** Labels add the colour to the number of the article, "5755/403/717", and web addresses leave it out. */
const isSameArticle = (number: string, { url }: Product) => {
  const code = getCodeFromUrl(url);
  return !!code && getArticle(number) === code;
};
/** "501" is on many pages. */
const isTelling = (number: string) => number.length >= 6 && /\d{4}/.test(number);

/* ---------- into what the app keeps ---------- */
const getProduct = (opened: OpenedMatch) => opened.product ?? fromSearch(opened);
/** The product as the search results describe it, for a shop that keeps servers out. */
function fromSearch({ match, url }: OpenedMatch): Product {
  const shop = getShopByUrl(new URL(url).hostname);
  const code = getCodeFromUrl(url) ?? match.code ?? undefined;
  return {
    name: cleanProductName(
      match.name,
      match.brand ?? undefined,
      shop.name,
      match.colour ?? undefined,
    ),
    ...(match.brand && { brand: match.brand }),
    ...(match.colour && { colour: cleanColourName(match.colour) }),
    ...(match.price && { price: match.price }),
    ...(match.currency && { currency: match.currency }),
    sizes: [],
    comp: findFibres(match.composition ?? ''),
    images: match.image && isWebAddress(match.image) ? [match.image] : [],
    ...(code && { code }),
    url,
    shop: shop.name,
    how: 'search',
  };
}

async function toShopMatch(context: AppContext, opened: OpenedMatch): Promise<ShopMatch> {
  const { match, url } = opened;
  const product = getProduct(opened);
  const pictures = [
    ...product.images,
    ...(match.image && isWebAddress(match.image) ? [match.image] : []),
  ];
  const image = await downloadShopPicture(context, pictures.slice(0, 3), { max: 800 }).catch(
    () => null,
  );
  const brand = product.brand ?? match.brand;
  const price = product.price ?? match.price;
  const currency = product.currency ?? match.currency;
  const colour = product.colour ?? match.colour;
  const code = product.code ?? match.code;
  return {
    name: product.name,
    url: product.url || url,
    why: match.why,
    ...(brand && { brand }),
    ...(image && { image }),
    ...(price && { price }),
    ...(currency && { currency }),
    ...(colour && { colour }),
    ...(code && { code }),
  };
}
