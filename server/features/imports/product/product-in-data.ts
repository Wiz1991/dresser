// The product that the schema.org data of a page describes: in the colour of this address, with the sizes and the stock of that colour.
import { parseFibres } from '../../wardrobe/fabric-words.ts';
import { cleanSize, isSize } from '../../wardrobe/size-words.ts';
import {
  getPictureUrls,
  getStock,
  isA,
  listOf,
  type PageNode,
  toPrice,
  toText,
} from './page-values.ts';
import type { Product, Size } from './product-types.ts';

/** What one source on a page says about the product. */
export type PageFacts = Partial<Product> & { about?: string };

const MOST_PICTURES = 12;

export function parseProductData(nodes: PageNode[], url: string): PageFacts | null {
  const products = nodes.filter(
    node =>
      isA(node, /^(?:Product|ProductGroup|ProductModel|IndividualProduct)$/i) && toText(node.name),
  );
  if (!products.length) {
    return null;
  }
  const closeness = closenessTo(url);
  const base = mainProduct(products, closeness);
  const variants = getVariants(base, products);
  const closest = [...variants].sort((a, b) => closeness(b) - closeness(a))[0];
  /** the variant this address is about, when it says so */
  const shown = closest && closeness(closest) ? closest : undefined;
  const colour = (shown && toText(shown.color)) ?? toText(base.color) ?? getOnlyColour(variants);
  const inColour = colour
    ? variants.filter(variant => !toText(variant.color) || toText(variant.color) === colour)
    : variants;

  const sizes = getSizes(base, inColour);
  const offers = [
    ...listOf(shown?.offers),
    ...listOf(base.offers),
    ...inColour.flatMap(variant => listOf(variant.offers)),
  ];
  const available = offers.filter(offer => getStock(offer));
  const about = toText(base.description);
  return {
    name: toText(base.name),
    brand: toText(base.brand) ?? toText(base.manufacturer) ?? toText(closest?.brand),
    colour,
    ...getPayment(available.length ? available : offers),
    sizes,
    inStock: isInStock(sizes, offers),
    comp: parseFibres(`${getMaterial([base, ...inColour])} `),
    images: [
      ...new Set([
        ...getPictureUrls(shown?.image, url),
        ...getPictureUrls(base.image, url),
        ...(listOf(base.image).length ? [] : getPictureUrls(closest?.image, url)),
      ]),
    ].slice(0, MOST_PICTURES),
    code:
      toText(base.mpn) ?? toText(base.productGroupID) ?? toText(base.sku) ?? toText(closest?.sku),
    ...(about && { about }),
  };
}

type Closeness = (node: PageNode) => number;

/** How sure it is that a product is the one of this address: 3 and 2 by its own address, 1 by its number, 0 not at all. */
function closenessTo(url: string): Closeness {
  const page = new URL(url);
  const flatUrl = url.replace(/\W/g, '');
  const hasNumberInUrl = (value: unknown) => {
    const number = toText(value)?.replace(/\W/g, '');
    return !!number && number.length > 5 && flatUrl.includes(number);
  };
  return node => {
    for (const address of [toText(node.url), toText(listOf(node.offers)[0]?.url)]) {
      if (!address || !URL.canParse(address, url)) {
        continue;
      }
      const own = new URL(address, url);
      if (own.pathname === page.pathname) {
        return own.search && own.search === page.search ? 3 : 2;
      }
    }
    return [node.sku, node.productID, node.mpn].some(hasNumberInUrl) ? 1 : 0;
  };
}

const mainProduct = (products: PageNode[], closeness: Closeness) =>
  products.find(node => isA(node, /Group/i)) ??
  [...products].sort(
    (a, b) => closeness(b) - closeness(a) || Number(!!b.offers) - Number(!!a.offers),
  )[0];

/** Colours and sizes come as hasVariant, or as several products with one name. */
function getVariants(base: PageNode, products: PageNode[]) {
  const listed = listOf<PageNode>(base.hasVariant);
  return listed.length
    ? listed.filter(variant => variant && typeof variant === 'object')
    : products.filter(node => toText(node.name) === toText(base.name));
}

function getOnlyColour(variants: PageNode[]) {
  const colours = new Set(variants.map(variant => toText(variant.color)).filter(Boolean));
  return colours.size === 1 ? [...colours][0] : undefined;
}

function getSizes(base: PageNode, variants: PageNode[]): Size[] {
  const sizes: Size[] = [];
  const add = (value: unknown, offer: any) => {
    const text = toText(value);
    if (!text || text.length > 24 || sizes.some(({ size }) => size === cleanSize(text))) {
      return;
    }
    const { price } = getPayment(offer);
    const inStock = getStock(offer);
    sizes.push({
      size: cleanSize(text),
      ...(inStock !== undefined && { inStock }),
      ...(price && { price }),
    });
  };
  for (const variant of variants) {
    add(variant.size, variant.offers);
  }
  if (!sizes.length) {
    const offers = listOf<any>(base.offers);
    for (const offer of [...offers, ...offers.flatMap(one => listOf<any>(one?.offers))]) {
      const sizeAsName = isSize(toText(offer?.name) ?? '') ? offer.name : undefined;
      add(offer?.itemOffered?.size ?? offer?.size ?? sizeAsName, offer);
    }
  }
  return sizes;
}

function isInStock(sizes: Size[], offers: any[]) {
  if (!sizes.length) {
    return getStock(offers.flatMap(offer => [offer, ...listOf<any>(offer?.offers)]));
  }
  if (sizes.some(size => size.inStock)) {
    return true;
  }
  return sizes.every(size => size.inStock === false) ? false : undefined;
}

const OLD_PRICE = /strike|list|srp|msrp/i;
const isOldPrice = (details: any) => OLD_PRICE.test(String(details?.priceType ?? ''));

/** What the first offer with a price asks, and what it asked before. */
function getPayment(offers: any): { price?: number; currency?: string; was?: number } {
  for (const offer of listOf(offers)) {
    const details = listOf(offer?.priceSpecification);
    const current = details.find(one => !isOldPrice(one)) ?? details[0];
    const price =
      toPrice(offer?.price) ??
      toPrice(offer?.lowPrice) ??
      toPrice(current?.price) ??
      getPayment(offer?.offers).price;
    if (price) {
      return {
        price,
        currency:
          toText(offer.priceCurrency) ??
          toText(current?.priceCurrency) ??
          getPayment(offer?.offers).currency,
        was: toPrice(details.find(isOldPrice)?.price),
      };
    }
  }
  return {};
}

const getMaterial = (nodes: PageNode[]) =>
  nodes
    .flatMap(node => [
      toText(node.material),
      ...listOf(node.additionalProperty).map(property =>
        /material|composition|fabric|fibre|fiber|sk[łl]ad|materia[łl]|tkanina/i.test(
          toText(property?.name) ?? '',
        )
          ? toText(property.value)
          : undefined,
      ),
    ])
    .filter(Boolean)
    .join('; ');
