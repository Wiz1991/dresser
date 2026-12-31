import type { Found, Product } from '@komoda/documents/product-pages/product-types.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { TYPES } from '@komoda/domain/clothes/kinds.ts';
import type { BodyChart, GarmentFit, GarmentType, ShopPage } from '@komoda/domain/types.ts';
import { parseWebUrl } from '@komoda/domain/web-address.ts';
import { parseGarmentWords } from '@komoda/domain/words/garment-words.ts';
import { findType } from '@komoda/domain/words/kind-words.ts';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { PerUser } from '../../current-user.ts';
import { readProduct } from './product/read-product.ts';
import { downloadShopPicture } from './product/shop-pictures.ts';
import { LIMITED } from './request-limits.ts';
import { readSizeChart } from './size-chart.ts';
import { createGuideReader, getProductDepartment, type SizeGuide } from './size-guide.ts';

const KEEP_PAGE_FOR = 60_000;

const ChartBody = z.object({
  text: z.string().max(60_000).optional(),
  url: z.string().max(2000).optional(),
  type: z.enum(Object.keys(TYPES) as [GarmentType, ...GarmentType[]]).optional(),
  size: z.string().trim().max(40).optional(),
  elsewhere: z.boolean().optional(),
});

interface ChartAnswer {
  fit: GarmentFit;
  body?: BodyChart;
  guide?: SizeGuide;
  note?: string;
  type?: GarmentType;
  name?: string;
  sizes?: string[];
  about?: ShopPage;
}

export function sizeChartRoutes(context: AppContext) {
  const { app, store } = context;
  const openPage = getPageKeeper(context);
  const readGuide = createGuideReader(context);

  app.post('/api/fit/sizechart', LIMITED, async request => {
    const { text, url, type, size, elsewhere } = ChartBody.parse(request.body);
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
      const { fit, body, note } = await readSizeChart(context, text!, type!, size!);
      return done({ fit, body, note });
    }

    const address = parseWebUrl(url!).href;
    const page = await openPage(address);

    if (!type) {
      return done(await describeKind(context, address, page));
    }

    const inPage =
      page.state === 'ok'
        ? await readSizeChart(
            context,
            page.html ?? page.text,
            type,
            size!,
            !!page.html,
            await getProductDepartment(context, address, page),
          )
        : { fit: {}, body: undefined, note: noteAbout(page) };

    const isFound = Object.keys(inPage.fit).length > 0 || !!inPage.body;
    const found =
      elsewhere && !isFound ? await readGuide(address, page, { type, size: size! }) : null;

    if (found) {
      const { fit, body, note } = found.chart;
      return done({ fit, body, note, guide: found.guide });
    }

    return done({ fit: inPage.fit, body: inPage.body, note: inPage.note });
  });
}

function getPageKeeper(context: AppContext) {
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
    ? 'This shop blocks this server. Open the size chart yourself, then copy it and paste it here.'
    : page.message;
}

async function describeKind(context: AppContext, url: string, page: Found): Promise<ChartAnswer> {
  if (page.state !== 'ok') {
    return { fit: {}, note: noteAbout(page), type: getTypeInAddress(url) };
  }

  const { product } = page;

  return {
    fit: {},
    type: findType(product.name) ?? getTypeInAddress(url),
    name: product.name,
    sizes: [...new Set(product.sizes.map(({ size }) => size))],
    about: await getShopPage(context, product),
  };
}

function getTypeInAddress(url: string): GarmentType | undefined {
  let path = new URL(url).pathname;

  try {
    path = decodeURIComponent(path);
  } catch {}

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
