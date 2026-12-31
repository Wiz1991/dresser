import { cleanColourName, cleanProductName } from '@komoda/documents/product-pages/names.ts';
import { findCare, findFibres } from '@komoda/documents/product-pages/page-text.ts';
import { getCodeFromUrl, isWebAddress } from '@komoda/documents/product-pages/product-address.ts';
import type { Product } from '@komoda/documents/product-pages/product-types.ts';
import { getShopByUrl, type Shop } from '@komoda/documents/product-pages/shops.ts';
import { parseCare } from '@komoda/domain/words/care-words.ts';
import { findPrices } from '@komoda/domain/words/price-words.ts';
import { cleanSize, isSize } from '@komoda/domain/words/size-words.ts';
import { z } from 'zod';
import { askAI } from '../../../ai/ask.ts';
import { quoteUntrustedText } from '../../../ai/attachments.ts';
import type { AppContext } from '../../../context.ts';

const Facts = z.object({
  found: z.boolean(),
  name: z.string().max(200).nullable(),
  brand: z.string().max(80).nullable(),
  colour: z.string().max(60).nullable(),
  price: z.number().nullable(),
  currency: z.string().max(3).nullable(),
  composition: z.string().max(600).nullable(),
  care: z.string().max(600).nullable(),
  code: z.string().max(40).nullable(),
  sizes: z.array(z.string().max(20)).max(40),
  images: z.array(z.string()).max(6),
});

type Facts = z.infer<typeof Facts>;

const HOW =
  'name: the product name without the brand. composition: the exact words about fibres and percentages, copied, outer fabric first. care: the exact care words, copied. colour: the colour of this exact version. images: full addresses of product pictures that you saw, never made up.';

export async function searchProductAt(context: AppContext, url: string): Promise<Product | null> {
  const { hostname } = new URL(url);
  const code = getCodeFromUrl(url);

  const facts = await askAI(context, {
    what: 'link:product',
    system: `Find the facts of one product for sale. ${HOW} found: false when you cannot find this exact product.`,
    text: `The product at this address: ${quoteUntrustedText('address', url)}${code ? ` Its product code is ${code}.` : ''}\nThe shop does not answer automated requests, so use web search to find what is known about exactly this product.`,
    schema: Facts,
    web: {
      maxUses: 4,
      country: context.store.getSettings().country,
      domains: [hostname.replace(/^www\d?\./, '')],
    },
  });

  return getProductFrom(facts, url, getShopByUrl(hostname), 'search');
}

export async function askAboutText(
  context: AppContext,
  text: string,
  url: string,
  shop: Shop,
): Promise<Product | null> {
  const facts = await askAI(context, {
    what: 'link:product',
    job: 'words',
    system: `Read one product from the text of a shop page. ${HOW} The page also lists other products: ignore them. found: false when the text is not about a garment, shoes or an accessory.`,
    text: quoteUntrustedText('page', text.slice(0, 40_000)),
    schema: Facts,
  });

  const product = getProductFrom(facts, url, shop, 'text');
  if (!product) {
    return null;
  }

  const isWritten = (words: string) => toComparableText(text).includes(toComparableText(words));
  const isNamed = (words: string) => words.split(/\s+/).every(isWritten);

  product.doubts = (['name', 'brand', 'colour', 'code'] as const).filter(fact => {
    const said = facts[fact];
    return !!said && !isNamed(said);
  });

  if (facts.composition && !isWritten(facts.composition)) {
    product.comp = findFibres(text);
  }
  if (facts.care && !isWritten(facts.care)) {
    product.care = findCare(text);
  }
  if (product.price && !findPrices(text).some(({ price }) => price === product.price)) {
    delete product.price;
  }

  return product;
}

const toComparableText = (text: string) => text.toLowerCase().replace(/[^\p{L}\d%]/gu, '');

function getProductFrom(
  facts: Facts,
  url: string,
  shop: Shop,
  how: Product['how'],
): Product | null {
  if (!facts.found || !facts.name) {
    return null;
  }

  const { colour, price, currency } = facts;
  const brand = facts.brand ?? (shop.own ? shop.name : undefined);
  const code = (isWebAddress(url) ? getCodeFromUrl(url) : undefined) ?? facts.code;
  const care = parseCare(facts.care ?? '');

  return {
    name: cleanProductName(facts.name, brand, shop.name, colour ?? undefined),
    ...(brand && { brand }),
    ...(colour && { colour: cleanColourName(colour) }),
    ...(price && price > 0 && { price }),
    ...(currency && /^[a-z]{3}$/i.test(currency) && { currency: currency.toUpperCase() }),
    sizes: facts.sizes.filter(isSize).map(size => ({ size: cleanSize(size) })),
    comp: findFibres(facts.composition ?? ''),
    ...(care && { care }),
    images: facts.images.filter(isWebAddress),
    ...(code && { code }),
    url,
    shop: shop.name,
    how,
  };
}
