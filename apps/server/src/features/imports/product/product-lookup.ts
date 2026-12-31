import { cleanColourName, cleanProductName } from '@komoda/documents/product-pages/names.ts';
import { findFibres } from '@komoda/documents/product-pages/page-text.ts';
import { getCodeFromUrl } from '@komoda/documents/product-pages/product-address.ts';
import type { Product, Size } from '@komoda/documents/product-pages/product-types.ts';
import { getShopByUrl } from '@komoda/documents/product-pages/shops.ts';
import { findColour, getColourHex } from '@komoda/domain/words/colour-words.ts';
import { cleanSize } from '@komoda/domain/words/size-words.ts';
import { z } from 'zod';
import type { AppContext } from '../../../context.ts';

const getMonth = (add = 0) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + add, 1).getTime();
};

const TIMEOUT = 45_000;
const FREE_LOOKUPS = 1000;
const COUNT = 'lookups';
const PLAIN_VIEWS = ['hero', 'flat_lay'];

const Stock = z.enum(['InStock', 'OutOfStock']).nullish().catch(null);

const Found = z.object({
  title: z.string().min(1).max(400),
  brands: z.array(z.object({ name: z.string() })).catch([]),
  images: z.array(z.object({ url: z.string(), shot_type: z.string().nullish() })).catch([]),
  materials: z.array(z.string()).nullish().catch(null),
  offers: z
    .array(
      z.object({
        domain: z.string(),
        price: z
          .object({
            price: z.number().positive(),
            compare_at_price: z.number().nullish(),
            currency: z.string().length(3),
          })
          .nullish(),
        availability: Stock,
      }),
    )
    .catch([]),
  variants: z
    .object({
      options: z.array(
        z.object({
          name: z.string(),
          values: z.array(
            z.object({ label: z.string(), exists: z.boolean().nullish(), available: Stock }),
          ),
        }),
      ),
      selected: z.array(z.object({ name: z.string(), label: z.string() })).catch([]),
    })
    .nullish()
    .catch(null),
});

type Found = z.infer<typeof Found>;

const getKeyOnServer = () => process.env.CHANNEL3_API_KEY?.trim() || undefined;

interface Lookups {
  month: number;
  count: number;
}

const getMostLookups = () => {
  const requested = Number(process.env.CHANNEL3_MONTHLY_LOOKUPS || FREE_LOOKUPS);
  return Number.isFinite(requested) && requested >= 0 ? requested : FREE_LOOKUPS;
};

function mayLookUp({ people, store, log }: AppContext): boolean {
  const now = getMonth();
  const everybodys = people
    .getStoredValues<Lookups>(COUNT)
    .filter(lookups => lookups.month === now);

  if (everybodys.reduce((sum, { count }) => sum + count, 0) >= getMostLookups()) {
    log.warn({ limit: getMostLookups() }, 'CHANNEL3_MONTHLY_LOOKUPS is used up');
    return false;
  }

  const mine = store.getValue<Lookups>(COUNT);
  const count = mine?.month === now ? mine.count : 0;
  store.setValue(COUNT, { month: now, count: count + 1 } satisfies Lookups);
  return true;
}

const FOR_THE_OWNER: Record<number, string> = {
  401: 'Channel3 does not accept CHANNEL3_API_KEY',
  402: 'Channel3 wants to be paid: the free lookups of this month are used up',
};

export async function lookUpProduct(context: AppContext, url: string): Promise<Product | null> {
  const key = getKeyOnServer();
  if (!key || !mayLookUp(context)) {
    return null;
  }

  try {
    const service = (process.env.CHANNEL3_BASE_URL || 'https://api.trychannel3.com').replace(
      /\/+$/,
      '',
    );

    const response = await fetch(`${service}/v1/lookup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(TIMEOUT),
      redirect: 'error',
    });

    if (!response.ok) {
      await response.body?.cancel();
      const forTheOwner = FOR_THE_OWNER[response.status];

      context.log[forTheOwner ? 'warn' : 'info'](
        { status: response.status, shop: new URL(url).hostname },
        forTheOwner ?? 'Channel3 has no such product',
      );

      return null;
    }

    const answer = z.object({ product: Found }).safeParse(await response.json());
    return answer.success ? getProductFrom(answer.data.product, url) : null;
  } catch (error) {
    context.log.info({ err: String(error).slice(0, 120) }, 'Channel3 did not answer');
    return null;
  }
}

const getOptionNamed = (words: RegExp) => (option: { name: string }) => words.test(option.name);
const isSize = getOptionNamed(/size|rozmiar|größe|grösse|taille|talla|taglia|maat/i);
const isColour = getOptionNamed(/colou?r|kolor|farbe|couleur|colore|kleur/i);

const getInStock = (stock: z.infer<typeof Stock>) => (stock ? stock === 'InStock' : undefined);

const getSizes = ({ variants }: Found): Size[] =>
  (variants?.options.find(isSize)?.values ?? [])
    .filter(({ exists }) => exists !== false)
    .map(({ label, available }) => ({ size: cleanSize(label), inStock: getInStock(available) }));

function getColour({ title, variants }: Found): string | undefined {
  const chosen = variants?.selected.find(isColour)?.label;
  if (chosen) {
    return cleanColourName(chosen);
  }

  const lastPart = title.split(/\s[-–—]\s/).at(-1)!;
  const isColourName = lastPart !== title && (getColourHex(lastPart) || findColour(lastPart));
  return isColourName ? cleanColourName(lastPart) : undefined;
}

const getOffer = ({ offers }: Found, host: string) =>
  offers.find(({ domain }) => host === domain || host.endsWith(`.${domain}`));

function getProductFrom(found: Found, url: string): Product | null {
  const host = new URL(url).hostname;
  const shop = getShopByUrl(host);
  const offer = getOffer(found, host);
  if (!offer) {
    return null;
  }

  const { price } = offer;
  const named = found.brands[0]?.name;
  const brand = named && (shop.own || named !== shop.name) ? named : undefined;
  const colour = getColour(found);
  const isPlain = ({ shot_type }: Found['images'][number]) => PLAIN_VIEWS.includes(shot_type ?? '');
  const images = [...found.images.filter(isPlain), ...found.images.filter(x => !isPlain(x))];
  const was = price?.compare_at_price;

  return {
    name: cleanProductName(found.title.replace(/^[\s–—-]+/, ''), brand, shop.name, colour),
    brand: brand ?? (shop.own ? shop.name : undefined),
    colour,
    ...(price && { price: price.price, currency: price.currency.toUpperCase() }),
    ...(price && was && was > price.price && { was }),
    sizes: getSizes(found),
    inStock: getInStock(offer.availability),
    comp: findFibres((found.materials ?? []).join(', ')),
    images: images.map(image => image.url),
    code: getCodeFromUrl(url),
    url,
    shop: shop.name,
    how: 'lookup',
  };
}
