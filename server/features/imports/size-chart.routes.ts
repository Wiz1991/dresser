// What a garment measures in one size, from a pasted size chart or from the page of the product.
import { z } from 'zod';
import { TYPES } from '../../../domain/clothes/kinds.ts';
import { AppError } from '../../../domain/fail.ts';
import type { GarmentFit, GarmentType, ShopPage } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { PerUser } from '../../current-user.ts';
import { parseWebUrl } from '../../http/safe-fetch.ts';
import { parseGarmentWords } from '../wardrobe/garment-words.ts';
import { findType } from '../wardrobe/kind-words.ts';
import type { Found, Product } from './product/product-types.ts';
import { readProduct } from './product/read-product.ts';
import { downloadShopPicture } from './product/shop-pictures.ts';
import { LIMITED } from './request-limits.ts';
import { readSizeChart } from './size-chart.ts';

const KEEP_PAGE_FOR = 60_000;

const ChartBody = z.object({
  text: z.string().max(60_000).optional(),
  url: z.string().max(2000).optional(),
  type: z.enum(Object.keys(TYPES) as [GarmentType, ...GarmentType[]]).optional(),
  size: z.string().trim().max(40).optional(),
});
interface ChartAnswer {
  fit: GarmentFit;
  note?: string;
  type?: GarmentType;
  name?: string;
  sizes?: string[];
  about?: ShopPage;
}

export function sizeChartRoutes(context: AppContext) {
  const { app, store } = context;
  const openPage = pageKeeper(context);

  app.post('/api/fit/sizechart', LIMITED, async request => {
    const { text, url, type, size } = ChartBody.parse(request.body);
    const done = (data: ChartAnswer) => ({ ok: true, rev: store.getRevision(), data });
    const hasText = !!text?.trim();
    if (!hasText && !url) {
      throw new AppError(400, 'empty', 'Paste the size chart, or a link to the product.');
    }
    if (type && !size) {
      throw new AppError(400, 'invalid', 'Which size?');
    }
    if (!type && hasText) {
      throw new AppError(400, 'invalid', 'Which type?');
    }
    if (hasText) {
      const { fit, note } = await readSizeChart(context, text!, type!, size!);
      return done({ fit, note });
    }
    const address = parseWebUrl(url!).href;
    const page = await openPage(address);
    if (!type) {
      return done(await whatItIs(context, address, page)); // first of all: what is it?
    }
    if (page.state !== 'ok') {
      return done({ fit: {}, note: noteAbout(page) });
    }
    const { fit, note } = await readSizeChart(
      context,
      page.html ?? page.text,
      type,
      size!,
      !!page.html,
    );
    return done({ fit, note });
  });
}

/** One product is asked about once for what it is and once for every size, so its page is kept for a minute. */
function pageKeeper(context: AppContext) {
  const stored = new PerUser<{ url: string; page: Found } | null>(() => null);
  return async (url: string) => {
    const before = stored.value;
    if (before?.url === url) {
      return before.page;
    }
    const page = await readProduct(context, url, { web: false });
    if (page.state === 'ok') {
      const current = { url, page };
      stored.value = current;
      setTimeout(() => {
        if (stored.value === current) {
          stored.value = null;
        }
      }, KEEP_PAGE_FOR).unref();
    }
    return page;
  };
}

function noteAbout(page: Found) {
  if (page.state === 'ok') {
    return;
  }
  return page.state === 'blocked'
    ? 'This shop does not let the server read its pages. Open the size chart yourself, copy it and paste it here.'
    : page.message;
}

async function whatItIs(context: AppContext, url: string, page: Found): Promise<ChartAnswer> {
  if (page.state !== 'ok') {
    return { fit: {}, note: noteAbout(page), type: typeInAddress(url) };
  }
  const { product } = page;
  return {
    fit: {},
    type: findType(product.name) ?? typeInAddress(url),
    name: product.name,
    sizes: [...new Set(product.sizes.map(({ size }) => size))],
    about: await getShopPage(context, product),
  };
}

/** What the words in a web address say when the page itself says nothing: /men/trousers/pleated-wool-trousers-p0754.html */
function typeInAddress(url: string): GarmentType | undefined {
  let path = new URL(url).pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* as it is */
  }
  const types = path
    .split('/')
    .reverse()
    .map(part => findType(part.replace(/\.\w+$/, '').replace(/[-_+.]+/g, ' ')));
  return types.find(Boolean) ?? undefined;
}

async function getShopPage(context: AppContext, product: Product): Promise<ShopPage> {
  const { name, brand, colour, comp, shop, price, currency, images } = product;
  const image = await downloadShopPicture(context, images, { max: 1000 }).catch(() => null);
  return {
    shop,
    price,
    currency,
    ...(image && { image }),
    item: { ...parseGarmentWords(name, colour), name, ...(brand && { brand }), comp },
  };
}
