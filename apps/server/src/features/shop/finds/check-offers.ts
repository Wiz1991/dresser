import {
  getCodeFromUrl,
  removeTrackingParameters,
} from '@komoda/documents/product-pages/product-address.ts';
import { type Product } from '@komoda/documents/product-pages/product-types.ts';
import { getShopByUrl } from '@komoda/documents/product-pages/shops.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { createItem } from '@komoda/domain/clothes/item-from.ts';
import { getDressiness, getSlot, TYPES } from '@komoda/domain/clothes/kinds.ts';
import { findGaps, isSimilar } from '@komoda/domain/outfits/gaps.ts';
import { getMainReasons, judgePiece } from '@komoda/domain/stylist/judge.ts';
import type { Person } from '@komoda/domain/stylist/person.ts';
import { getCut } from '@komoda/domain/stylist/rules.ts';
import { getColourDistance, getTone } from '@komoda/domain/stylist/tones.ts';
import type { Deal, Item, Settings } from '@komoda/domain/types.ts';
import { getColourHex } from '@komoda/domain/words/colour-words.ts';
import { parseGarmentWords } from '@komoda/domain/words/garment-words.ts';
import pMap from 'p-map';
import type { AppContext } from '../../../context.ts';
import { createId } from '../../../database/store/id.ts';
import { cutOutShopPicture, getPicturesOfColour } from '../../imports/product/garment-pictures.ts';
import {
  copyPicture,
  deletePicture,
  isProductUrl,
  type ProductPage,
  readProductPage,
} from '../product-page.ts';
import type { Offer } from './finds.schema.ts';
import { getProductKey, goesAgainst, type Lesson } from './lessons.ts';
import type { Want } from './search-ideas.ts';

type Known = Partial<Pick<Product, 'brand' | 'colour' | 'comp'>> & { name: string };

function toItem(requested: Item, known: Known, size?: string, measuredHex?: string): Item {
  const words = parseGarmentWords(known.name, known.colour);
  const type = words.type ?? requested.type;
  const hex = words.hex ?? measuredHex ?? requested.hex;
  const isColourKnown = !!(words.hex || measuredHex);

  const item = createItem(
    {
      id: 'find',
      type,
      name: known.name.slice(0, 120),
      brand: known.brand ?? '',
      colour: words.colour ?? (isColourKnown ? '' : requested.colour),
      hex,
      pattern: words.pattern ?? 'plain',
      texture: words.texture ?? requested.texture,
      size: size ?? '',
      comp: known.comp ?? [],
      f: type === requested.type ? getDressiness(requested) : TYPES[type].f,
      ...(words.rain && { rain: true }),
    },
    Date.now(),
  );

  const cut = getCut(item);
  return { ...item, art: { type, color: hex, ...(cut && { cut }) } };
}

function getFacts(item: Item): Partial<Item> {
  const { type, name, brand, colour, hex, pattern, texture, size, comp, f, rain, art } = item;

  return {
    type,
    name,
    brand,
    colour,
    hex,
    pattern,
    texture,
    size,
    comp,
    f,
    ...(rain && { rain }),
    art,
  };
}

function getClosestColour(product: Product, wantedHex: string): string | undefined {
  return (product.colours ?? [])
    .flatMap(({ name }) => {
      const hex = getColourHex(name);
      return hex ? [{ name, far: getColourDistance(hex, wantedHex) }] : [];
    })
    .sort((a, b) => a.far - b.far)[0]?.name;
}

const MOST_OFFERS = 14;
const AT_ONCE = 4;
const NEW_OUTFITS = 3;
const OVER_USUAL = 1.5;
const CLOSED_PAGE = ['blocked', 'other'];

export interface Checking {
  dresser: AppContext;
  settings: Settings;
  items: Item[];
  who: Person;
  wants: Want[];
  lessons: Lesson[];
  refused: Set<string>;
  listed: Set<string>;
  known: Set<string>;
}

export interface Candidate {
  deal: Deal;
  isUnwanted: boolean;
  addresses: string[];
}

const isKnown = ({ dresser: context, known }: Checking, url: string) =>
  known.has(url) || context.store.isHandled(`deal:${url}`);

function getNewAddress(checking: Checking, address: string): string | null {
  try {
    const url = removeTrackingParameters(address);
    const isFrontPage = new URL(url).pathname.length < 2;
    return isFrontPage || isKnown(checking, url) ? null : url;
  } catch {
    return null;
  }
}

function getHighestPrice(settings: Settings, items: Item[], type: Item['type']) {
  if (settings.budget) {
    return settings.budget;
  }

  const paid = items
    .filter(item => item.type === type && item.price && item.currency === settings.currency)
    .map(item => item.price!)
    .sort((a, b) => a - b);

  return paid.length ? paid[Math.floor(paid.length / 2)] * OVER_USUAL : Number.POSITIVE_INFINITY;
}

function getReasonsFor(checking: Checking, want: Want, thing: Item): string[] | null {
  const { items, settings, who } = checking;

  if (getSlot(thing) !== getSlot(want.item)) {
    return null;
  }
  if (items.some(item => item.id !== want.replaces && isSimilar(item, thing))) {
    return null;
  }

  const judged = judgePiece(thing, who, { owned: !!want.replaces });
  if (judged.no) {
    return null;
  }

  const candidate = { ...thing, id: 'advice-find' };
  const outfits = findGaps({ items, settings }, [candidate]).ideas[0]?.total ?? 0;
  const fewest = Math.min(NEW_OUTFITS, want.outfits ?? NEW_OUTFITS);
  if (!want.replaces && outfits < fewest) {
    return null;
  }

  const isSameThing =
    thing.type === want.item.type && getTone(thing.hex) === getTone(want.item.hex);

  return [...new Set([...(isSameThing ? want.reasons : []), ...getMainReasons(judged, 2)])].slice(
    0,
    3,
  );
}

interface Facts {
  url: string;
  want: Want;
  thing: Item;
  title: string;
  price: number;
}

function judgeFind(checking: Checking, { url, want, thing, title, price }: Facts) {
  const { settings, items, refused, lessons } = checking;
  const shop = getShopByUrl(new URL(url).hostname).name;

  if (
    price > getHighestPrice(settings, items, thing.type) ||
    refused.has(getProductKey(shop, title, thing.colour))
  ) {
    return null;
  }

  const reasons = getReasonsFor(checking, want, thing);
  if (!reasons) {
    return null;
  }

  const now = Date.now();

  const deal = {
    id: createId('d'),
    url,
    shop,
    title,
    price,
    currency: settings.currency,
    size: want.size,
    why: want.why,
    forGap: want.gap,
    with: want.with,
    state: 'new' as const,
    found: now,
    checked: now,
    item: getFacts(thing),
    reasons,
  };

  return { deal, isUnwanted: lessons.some(lesson => goesAgainst(lesson, thing, price)) };
}

function fromSearchAlone(checking: Checking, want: Want, url: string, offer: Offer) {
  const { settings, listed } = checking;
  const title = offer.title.replace(/\s+/g, ' ').trim().slice(0, 120);
  const isInCurrency = offer.currency?.toUpperCase() === settings.currency;

  if (
    !isProductUrl(url) ||
    (listed.size && !listed.has(url)) ||
    !title ||
    !isInCurrency ||
    !offer.price ||
    offer.price <= 0
  ) {
    return null;
  }

  const thing = toItem(want.item, { name: title }, want.size);
  const judged = judgeFind(checking, { url, want, thing, title, price: offer.price });

  return (
    judged && {
      deal: { ...judged.deal, verified: false, priceConfirmed: false },
      isUnwanted: judged.isUnwanted,
      addresses: [url],
    }
  );
}

const canBeTakenFromSearch = (error: unknown, url: string) =>
  error instanceof AppError &&
  CLOSED_PAGE.includes(error.code) &&
  (error.code !== 'other' || !!getCodeFromUrl(url));

function getPrice(page: ProductPage, offer: Offer, currency: string): number | undefined {
  if (page.price !== undefined) {
    return page.currency === currency ? page.price : undefined;
  }

  return offer.currency?.toUpperCase() === currency ? (offer.price ?? undefined) : undefined;
}

async function lookAtProduct(context: AppContext, page: ProductPage, want: Want) {
  const colour = page.colour ?? getClosestColour(page.product, want.item.hex);
  const ofColour = colour !== page.colour ? getPicturesOfColour(page.product, colour) : [];
  const image = await copyPicture(context, ofColour.length ? ofColour : page.images);
  let hex: string | undefined;

  if (image && !parseGarmentWords(page.title, colour).hex) {
    const cutout = await cutOutShopPicture(context, image);
    hex = cutout.colour?.hex;
    deletePicture(context, { image: cutout.cut });
  }

  const known = { ...page.product, name: page.title, colour };
  return { image, thing: toItem(want.item, known, want.size, hex) };
}

async function fromPage(
  checking: Checking,
  want: Want,
  url: string,
  offer: Offer,
  page: ProductPage,
): Promise<Candidate | null> {
  const { dresser: context, settings, known } = checking;
  const realUrl = page.product.url;

  if (realUrl !== url) {
    if (isKnown(checking, realUrl)) {
      return null;
    }

    known.add(realUrl);
  }

  const price = getPrice(page, offer, settings.currency);
  if (!price || page.inStock === false) {
    return null;
  }

  const { image, thing } = await lookAtProduct(context, page, want);
  const title = page.title.slice(0, 120);
  const judged = judgeFind(checking, { url, want, thing, title, price });

  if (!judged) {
    deletePicture(context, { image });
    return null;
  }

  const priceConfirmed = page.price !== undefined;

  const deal: Deal = {
    ...judged.deal,
    inStock: page.inStock,
    priceConfirmed,
    verified: priceConfirmed && page.inStock === true,
    ...(priceConfirmed && page.was && page.was > price && { was: page.was }),
    ...(image && { image }),
  };

  return { deal, isUnwanted: judged.isUnwanted, addresses: [url, realUrl] };
}

async function checkOffer(checking: Checking, offer: Offer): Promise<Candidate | null> {
  const want = checking.wants[offer.want];
  const url = want && getNewAddress(checking, offer.url);
  if (!url) {
    return null;
  }

  checking.known.add(url);
  let page: ProductPage;

  try {
    page = await readProductPage(checking.dresser, url, want.size);
  } catch (error) {
    return canBeTakenFromSearch(error, url) ? fromSearchAlone(checking, want, url, offer) : null;
  }

  return fromPage(checking, want, url, offer, page);
}

export async function checkOffers(checking: Checking, offers: Offer[]): Promise<Candidate[]> {
  const checked = await pMap(offers.slice(0, MOST_OFFERS), offer => checkOffer(checking, offer), {
    concurrency: AT_ONCE,
  });

  return checked.filter(candidate => candidate !== null);
}
