// Reading the product at an address: the page itself first. When the shop does not let servers in, a product service is asked, then a web search by a model.

import { AppError } from '../../../../domain/fail.ts';
import { hasSearch } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import { parseWebUrl, safeFetch } from '../../../http/safe-fetch.ts';
import { runInChildProcess } from '../../../jobs/child-process.ts';
import { cleanSize } from '../../wardrobe/size-words.ts';
import { searchProductAt } from './ask-product.ts';
import { cleanColourName } from './names.ts';
import { getPictureUrls, listOf, type PageNode, toText } from './page-values.ts';
import { removeTrackingParameters } from './product-address.ts';
import { lookUpProduct } from './product-lookup.ts';
import type { Found, FoundPage, MissedPage, Product } from './product-types.ts';
import { getShopByUrl } from './shops.ts';
import { getZaraPictures } from './zara-pictures.ts';

// Shopify shops publish every size and its stock beside the page.

const MOST_PICTURES = 16;

/** Adds them to the product, when the page is from such a shop and did not say everything itself. */
async function addShopifyData(product: Product, html: string, url: string) {
  const path = /\/products\/[^/?#]+/.exec(new URL(url).pathname)?.[0];
  const isShopify = /cdn\.shopify\.com|Shopify\.(?:theme|shop)/.test(html);
  const isComplete =
    product.sizes.some(size => size.inStock !== undefined) && product.images.length > 2;
  if (!path || !isShopify || isComplete) {
    return;
  }
  try {
    const response = await safeFetch(new URL(`${path}.js`, url).href, {
      accept: 'application/json',
      timeout: 8000,
      max: 2 ** 21,
    });
    if (response.status === 200) {
      const data = JSON.parse(response.body.toString('utf8')) as PageNode;
      addVariants(product, data, new URL(url).searchParams.get('variant'));
      addPictures(product, data, url);
    }
  } catch {
    /* the page itself was enough */
  }
}

/** Prices are in cents. */
function addVariants(product: Product, data: PageNode, requested: string | null) {
  const options = listOf<any>(data.options).map(option => toText(option) ?? '');
  const sizeAt = options.findIndex(name => /size|größe|taille/i.test(name));
  const colourAt = options.findIndex(name => /colou?r|farbe|couleur/i.test(name));
  const variants = listOf<any>(data.variants);
  const shown =
    variants.find(variant => String(variant.id) === requested) ??
    variants.find(variant => variant.available) ??
    variants[0];
  const colour = colourAt >= 0 ? shown?.options?.[colourAt] : undefined;
  if (colour && !product.colour) {
    product.colour = cleanColourName(colour);
  }
  if (sizeAt >= 0) {
    product.sizes = variants
      .filter(variant => colourAt < 0 || variant.options?.[colourAt] === colour)
      .map(variant => ({
        size: cleanSize(String(variant.options[sizeAt])),
        inStock: !!variant.available,
        price: variant.price / 100,
      }));
  }
  product.inStock = product.sizes.length
    ? product.sizes.some(size => size.inStock)
    : !!shown?.available;
  if (shown?.price) {
    product.price = shown.price / 100;
  }
  if (shown?.compare_at_price > shown?.price) {
    product.was = shown.compare_at_price / 100;
  }
}

function addPictures(product: Product, data: PageNode, url: string) {
  const addresses = [
    ...listOf<any>(data.media)
      .filter(medium => medium?.media_type === 'image')
      .map(medium => medium.src),
    ...listOf<any>(data.images),
  ];
  const withoutSize = (address: string) => address.split('?')[0];
  const known = product.images.map(withoutSize);
  const others = getPictureUrls(addresses, url).filter(
    address => !known.includes(withoutSize(address)),
  );
  if (others.length) {
    product.more = [...new Set([...others, ...(product.more ?? [])])].slice(0, MOST_PICTURES);
  }
}

const LARGEST_PAGE = 12 * 2 ** 20;
/** Walls in front of a page are smaller than this. */
const SMALL_PAGE = 60_000;

/** `web: false` never pays for a search. Private or malformed addresses throw. */
export async function readProduct(
  context: AppContext,
  address: string,
  options: { web?: boolean } = {},
): Promise<Found> {
  const url = removeTrackingParameters(address);
  const page = await openPage(address, url);
  if (page.state === 'blocked') {
    const product = await lookUpProduct(context, url);
    if (product) {
      return withPictures(product);
    }
  }
  const isWorthASearch = page.state !== 'ok' && page.state !== 'gone';
  if (!isWorthASearch || options.web === false || !hasSearch()) {
    return page;
  }
  return searchInstead(context, page);
}

/** Neither the service nor a search has a picture of everything. */
async function withPictures(product: Product): Promise<FoundPage> {
  const images = product.images.length ? product.images : await getZaraPictures(product.url);
  return { state: 'ok', product: { ...product, images }, text: '' };
}

async function openPage(address: string, url: string): Promise<Found> {
  const shop = getShopByUrl(parseWebUrl(url).hostname).name;
  try {
    const response = await safeFetch(address.trim(), {
      accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      max: LARGEST_PAGE,
    });
    const { status, type, body } = response;
    if (status === 404 || status === 410) {
      return { state: 'gone', message: `${shop} no longer has this page.`, url };
    }
    const html = decoded(body, type);
    const { parsed, isWall } = await runInChildProcess(
      'page',
      html,
      response.url,
      status < 400 && /html|xml|^$/i.test(type),
      body.length < SMALL_PAGE,
    );
    if (parsed && !(isWall && !parsed.product.price)) {
      const { product, text } = parsed;
      await addShopifyData(product, html, response.url);
      return { state: 'ok', product, html, text };
    }
    return missedPage(shop, url, status, isWall);
  } catch (error) {
    if (!(error instanceof AppError) || ['bad_url', 'private_url'].includes(error.code)) {
      throw error;
    }
    return { state: 'down', message: error.message, url };
  }
}

function decoded(body: Buffer, type: string) {
  const start = body.subarray(0, 2000).toString('latin1');
  const isLatin = /charset=["']?(?:iso-8859-1|windows-1252|latin1)/i.test(type + start);
  return body.toString(isLatin ? 'latin1' : 'utf8');
}

function missedPage(shop: string, url: string, status: number, isWall: boolean): MissedPage {
  if (status >= 500 && !isWall) {
    return { state: 'down', message: `${shop} is not answering right now.`, url };
  }
  if (status >= 400 || isWall) {
    return {
      state: 'blocked',
      message: `${shop} does not let this server read its pages. The link is kept. Open the page yourself, copy its text and paste it here, or send a screenshot.`,
      url,
    };
  }
  return {
    state: 'other',
    message:
      'No single product was found on that page. Open the product itself and share that link.',
    url,
  };
}

async function searchInstead(context: AppContext, missed: MissedPage): Promise<Found> {
  try {
    const product = await searchProductAt(context, missed.url);
    return product ? await withPictures(product) : missed;
  } catch (error) {
    if (!(error instanceof AppError)) {
      throw error;
    }
    context.log.info({ code: error.code }, 'product search failed');
    return error.code === 'ai_used_up'
      ? { ...missed, message: `${missed.message} ${error.message}` }
      : missed;
  }
}
